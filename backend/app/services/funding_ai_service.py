"""AI-assisted funding round extraction from raw text."""

import json
import logging
import re
from datetime import datetime

from app.core.database import get_db
from app.services.ai_service import AIService
from app.services.funding_service import VALID_ROUND_TYPES

logger = logging.getLogger(__name__)

# ── Prompts ───────────────────────────────────────────────────────────────────

FUNDING_EXTRACTION_SYSTEM_PROMPT = """You are a financial data extraction assistant.
You extract structured funding round data from raw text.

TASK: Extract funding rounds from the provided text. For each round, identify:
- Company name
- Round type (must be one of: pre_seed, seed, angel, series_a, series_b, series_c, series_d_plus, bridge, convertible_note, grant, debt, other)
- Date (as precise as possible — if only month/year, use the 1st of the month)
- Amount (numeric value)
- Currency (USD, SEK, EUR, GBP — infer from $ € £ kr symbols)
- Pre-money valuation (if mentioned)
- Lead investor (if mentioned)
- Other investors (comma-separated, if mentioned)

RULES:
- If the text mentions multiple companies, extract rounds for each separately.
- Map round names flexibly: "Series A", "Round A", "A-round" all → series_a
- "Seed", "Seed round", "Seed funding" → seed
- "Angel round", "Angel investment" → angel
- "Pre-seed", "Pre seed", "Incubator" → pre_seed
- "Growth round", "Late stage" → other (with note)
- For amounts: "$2M" = 2000000, "€10m" = 10000000, "SEK 15 million" = 15000000, "15 MSEK" = 15000000
- For dates: "January 2021" → "2021-01-01", "Q3 2020" → "2020-07-01", "2019" → "2019-06-15" (mid-year estimate)
- If exchange rate info is available in the text, calculate amount_sek. Otherwise leave amount_sek as null.
- Rate your confidence per round: 0.9+ if all fields are clearly stated, 0.7-0.9 if some inference needed, below 0.7 if uncertain.
- Include the source text snippet that each round was extracted from.

COMPANY MATCHING:
The user has these companies registered: {company_list}
Try to match detected company names to this list. Use fuzzy matching (e.g., "Klarna AB" matches "Klarna").
If target_company_id is provided, assign all rounds to that company.

OUTPUT FORMAT: Respond with ONLY valid JSON, no markdown, no explanation:
{{
    "companies_detected": [
        {{
            "name": "Company Name",
            "matched_to": "registered_company_name_or_null",
            "matched_company_id": "comp_001_or_null",
            "match_confidence": 0.95,
            "rounds": [
                {{
                    "round_type": "series_a",
                    "date": "2021-06-15",
                    "amount": 15000000,
                    "currency": "USD",
                    "amount_sek": null,
                    "valuation": 75000000,
                    "lead_investor": "Nordic Capital",
                    "other_investors": "Sequoia, Index",
                    "confidence": 0.92,
                    "source_text": "Series A - $15M - June 2021 - Led by Nordic Capital"
                }}
            ]
        }}
    ],
    "warnings": ["Could not determine exact date for round 3"],
    "unparsed_text": null
}}"""

FUNDING_EXTRACTION_USER_PROMPT = """Extract funding round data from this text:

---
{text}
---

{target_company_note}

Registered companies for matching:
{company_list}

Respond with ONLY valid JSON."""


# ── Service ───────────────────────────────────────────────────────────────────


class FundingAIService:
    """Uses Claude AI to extract structured funding data from raw text."""

    def __init__(self):
        self._ai = AIService()

    async def _get_registered_companies(self) -> list[dict]:
        """Fetch all companies from the database."""
        db = await get_db()
        cursor = await db.execute("SELECT id, name, org_number FROM companies ORDER BY name")
        return [dict(r) for r in await cursor.fetchall()]

    async def extract_from_text(
        self,
        text: str,
        registered_companies: list[dict] | None = None,
        target_company_id: str | None = None,
    ) -> dict:
        """
        Send raw text to Claude AI for structured funding extraction.

        Returns dict with companies_detected, warnings, unparsed_text (or error).
        """
        if registered_companies is None:
            registered_companies = await self._get_registered_companies()

        # Build company list for prompt
        if registered_companies:
            company_list = "\n".join(
                f"- {c['name']} (org: {c['org_number']}, id: {c['id']})"
                for c in registered_companies
            )
        else:
            company_list = "(No companies registered yet)"

        # Build target company note
        target_note = ""
        if target_company_id:
            target = next(
                (c for c in registered_companies if c["id"] == target_company_id),
                None,
            )
            if target:
                target_note = (
                    f"The user specified this text is about: {target['name']} "
                    f"(id: {target['id']}). Assign all rounds to this company."
                )

        # Truncate text to stay within token limits
        truncated = text[:8000]

        system_prompt = FUNDING_EXTRACTION_SYSTEM_PROMPT.format(
            company_list=company_list
        )
        user_prompt = FUNDING_EXTRACTION_USER_PROMPT.format(
            text=truncated,
            target_company_note=target_note,
            company_list=company_list,
        )

        result = await self._ai._call_ai(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            pdf_id=None,
            prompt_type="funding_extraction",
        )

        if "error" in result:
            return result

        # Post-process and validate
        return self._validate_result(result)

    def _validate_result(self, result: dict) -> dict:
        """Validate and clean up AI extraction results."""
        for company in result.get("companies_detected", []):
            for rd in company.get("rounds", []):
                # Ensure confidence is a float (do this first — other checks may modify it)
                try:
                    rd["confidence"] = float(rd.get("confidence", 0.5))
                except (ValueError, TypeError):
                    rd["confidence"] = 0.5

                # Validate round_type
                if rd.get("round_type") not in VALID_ROUND_TYPES:
                    rd["round_type"] = "other"

                # Validate date format
                raw_date = rd.get("date")
                if raw_date:
                    try:
                        datetime.strptime(raw_date, "%Y-%m-%d")
                    except (ValueError, TypeError):
                        rd["date"] = None
                        rd["confidence"] = min(rd["confidence"], 0.5)

                # Ensure numeric fields
                for field in ("amount", "amount_sek", "valuation"):
                    val = rd.get(field)
                    if val is not None:
                        try:
                            rd[field] = float(val)
                        except (ValueError, TypeError):
                            rd[field] = None

        return result

    async def extract_batch(
        self,
        text: str,
        registered_companies: list[dict] | None = None,
    ) -> dict:
        """
        For large text blocks with multiple companies.

        If text < 6000 chars: single AI call.
        If text > 6000 chars: try to split by company headers and merge.
        """
        if registered_companies is None:
            registered_companies = await self._get_registered_companies()

        if len(text) <= 6000:
            return await self.extract_from_text(text, registered_companies)

        # Try to split by company names (look for headers)
        chunks = self._split_by_company(text, registered_companies)

        if len(chunks) <= 1:
            # Couldn't split — send truncated
            return await self.extract_from_text(text, registered_companies)

        # Process each chunk
        all_companies: list[dict] = []
        all_warnings: list[str] = []

        for chunk_text, chunk_company_id in chunks:
            result = await self.extract_from_text(
                chunk_text, registered_companies, chunk_company_id
            )
            if "error" in result:
                all_warnings.append(f"Chunk failed: {result['error']}")
                continue
            all_companies.extend(result.get("companies_detected", []))
            all_warnings.extend(result.get("warnings", []))

        return {
            "companies_detected": all_companies,
            "warnings": all_warnings,
            "unparsed_text": None,
        }

    def _split_by_company(
        self, text: str, companies: list[dict]
    ) -> list[tuple[str, str | None]]:
        """
        Try to split text into per-company chunks based on company name headers.

        Returns list of (chunk_text, company_id_or_None).
        """
        # Build patterns from company names
        patterns: list[tuple[str, str]] = []  # (name, company_id)
        for c in companies:
            name = c["name"]
            # Create a pattern that matches the name (ignore AB/AS suffixes)
            base = re.sub(r"\s+(AB|AS|Inc|Ltd|GmbH|Oy)\.?$", "", name, flags=re.IGNORECASE)
            if len(base) >= 3:
                patterns.append((base, c["id"]))

        if not patterns:
            return [(text, None)]

        # Find positions of company name matches
        matches: list[tuple[int, str, str]] = []  # (position, name, company_id)
        for name, cid in patterns:
            # Look for company name at start of line or after blank lines
            for m in re.finditer(
                rf"(?:^|\n\n|\n)({re.escape(name)})",
                text,
                re.IGNORECASE,
            ):
                matches.append((m.start(), name, cid))

        if len(matches) < 2:
            return [(text, None)]

        # Sort by position
        matches.sort(key=lambda x: x[0])

        # Split text at each match position
        chunks: list[tuple[str, str | None]] = []
        for i, (pos, name, cid) in enumerate(matches):
            end = matches[i + 1][0] if i + 1 < len(matches) else len(text)
            chunk = text[pos:end].strip()
            if len(chunk) > 20:  # skip tiny fragments
                chunks.append((chunk, cid))

        return chunks if chunks else [(text, None)]


funding_ai_service = FundingAIService()
