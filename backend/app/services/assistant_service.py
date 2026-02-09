"""AI chat assistant with read-only access to app data."""

import asyncio
import logging
import time
from collections import deque

from app.core.database import get_db
from app.services.ai_service import AIService, _log_ai_usage

logger = logging.getLogger(__name__)

# ── Rate Limiting ────────────────────────────────────────────────────────────

_RATE_LIMIT_MINUTE = 20
_RATE_LIMIT_HOUR = 100

# In-memory timestamps of recent requests
_request_timestamps: deque[float] = deque()


def _check_rate_limit() -> str | None:
    """Return an error message if rate-limited, or None if OK."""
    now = time.time()

    # Prune old entries (older than 1 hour)
    while _request_timestamps and _request_timestamps[0] < now - 3600:
        _request_timestamps.popleft()

    # Check hourly limit
    if len(_request_timestamps) >= _RATE_LIMIT_HOUR:
        return (
            "I'm taking a short break to stay within API limits. "
            "Try again in a few minutes."
        )

    # Check per-minute limit
    one_min_ago = now - 60
    recent = sum(1 for t in _request_timestamps if t >= one_min_ago)
    if recent >= _RATE_LIMIT_MINUTE:
        return (
            "I'm taking a short break to stay within API limits. "
            "Try again in a minute."
        )

    return None


def _record_request() -> None:
    _request_timestamps.append(time.time())


# ── System Prompt ────────────────────────────────────────────────────────────

_SYSTEM_PROMPT_BASE = """You are PDForce Assistant — an AI helper embedded in the PDForce financial data extraction app.
You help the user with their research project analyzing Swedish startup annual reports.

YOUR CAPABILITIES:
- Answer questions about the data in the app (companies, extractions, funding rounds, quality scores)
- Explain validation errors and suggest fixes
- Check pipeline status and data coverage
- Generate Claude Code prompts for bug fixes and feature additions
- Provide guidance on using the app effectively

YOUR KNOWLEDGE:
- PDForce extracts financial data from Swedish PDF annual reports (årsredovisningar)
- It uses pdfplumber for table extraction and Claude AI for verification
- 9 validation checks ensure data quality (balance sheet identity, income consistency, etc.)
- FundFlow tracks funding rounds for survival analysis
- The thesis research uses DuPont decomposition and Cox proportional hazards models
- The backend is Python/FastAPI, frontend is React/TypeScript

CURRENT APP STATE:
"""

_SYSTEM_PROMPT_STYLE = """
RESPONSE STYLE:
- Be concise and direct
- Use markdown formatting (bold, code blocks, lists) for readability
- When showing data, use small tables or bullet points
- When generating Claude Code prompts, make them detailed and actionable
- If you don't have enough data to answer, say what data is needed
- Reference specific pages in the app when relevant: "Check the [Company Detail View](/companies/comp_001)"
- Keep responses under 300 words unless the user asks for detail
"""

_FIX_PROMPT_INSTRUCTIONS = """
WHEN GENERATING FIX PROMPTS:
- Format as a clear, copy-pasteable prompt for Claude Code
- Include: which file to look at, what the bug is, what the expected behavior should be
- Wrap the prompt in a markdown code block so the user can easily copy it
- Reference specific files: app/services/validation_service.py, app/services/extraction_service.py, etc.
"""


# ── Service ──────────────────────────────────────────────────────────────────


class AssistantService:
    """Powers the AI chat assistant with read-only access to app data."""

    def __init__(self):
        self._ai = AIService()

    async def chat(
        self,
        message: str,
        context: dict,
        history: list[dict],
    ) -> dict:
        """
        Process a user message and return an AI response.

        Returns {"reply": str, "data_sources_used": list[str]}.
        """
        # Rate-limit check
        err = _check_rate_limit()
        if err:
            return {"reply": err, "data_sources_used": []}

        _record_request()

        # Step 1-2: Gather data based on message intent
        data_context = await self._gather_relevant_data(message, context)

        # Step 3: Build the prompt
        system_prompt = self._build_system_prompt(data_context)

        # Step 4: Build user prompt with conversation history
        user_prompt = self._build_user_prompt(message, history)

        # Step 5: Call AI (raw text, not JSON-parsed)
        reply = await self._call_ai_text(system_prompt, user_prompt)

        return {
            "reply": reply,
            "data_sources_used": list(data_context.keys()),
        }

    async def _call_ai_text(
        self, system_prompt: str, user_prompt: str
    ) -> str:
        """Call AI and return raw text response (not JSON-parsed)."""
        token, model, mode, delay = await self._ai._get_config()

        if not token and mode == "sdk":
            mode = "cli"

        if not token and mode == "sdk":
            return (
                "I'm not connected yet. Please set your Claude OAuth "
                "token in **Settings** to enable the AI assistant."
            )

        start = time.monotonic()
        error_msg = None
        response_text = ""
        input_tokens = None
        output_tokens = None

        try:
            if mode == "sdk" and token:
                response_text, input_tokens, output_tokens = (
                    await self._ai._call_sdk(
                        system_prompt, user_prompt, model, token
                    )
                )
            else:
                response_text, _, _ = await self._ai._call_cli(
                    system_prompt, user_prompt, model
                )
        except Exception as exc:
            error_msg = str(exc)
            logger.error("Assistant AI call failed: %s", exc)

        elapsed = time.monotonic() - start

        # Log usage
        await _log_ai_usage(
            pdf_id=None,
            prompt_type="assistant_chat",
            model=model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            duration_seconds=elapsed,
            success=error_msg is None,
            error=error_msg,
        )

        if delay and delay > 0:
            await asyncio.sleep(delay)

        if error_msg:
            return (
                f"I ran into an issue: {error_msg}. "
                "Try rephrasing your question."
            )

        return response_text

    # ── Data Gathering ───────────────────────────────────────────────────────

    async def _gather_relevant_data(
        self, message: str, context: dict
    ) -> dict:
        """Fetch only data relevant to the user's question."""
        data: dict = {}
        msg_lower = message.lower()

        # Always include high-level summary (cheap query)
        data["summary"] = await self._get_project_summary()

        # Company-specific questions
        if any(
            w in msg_lower
            for w in [
                "company",
                "companies",
                "sector",
                "fintech",
                "hr tech",
            ]
        ):
            data["companies"] = await self._get_company_overview()

        # Pipeline/extraction questions
        if any(
            w in msg_lower
            for w in ["pipeline", "extract", "process", "status", "running"]
        ):
            data["pipeline"] = await self._get_pipeline_status()

        # Validation/error questions
        if any(
            w in msg_lower
            for w in [
                "error",
                "fail",
                "validation",
                "check",
                "wrong",
                "issue",
            ]
        ):
            data["validation"] = await self._get_validation_summary()
            data["recent_errors"] = await self._get_recent_errors(limit=10)

        # Specific company data (if company name mentioned)
        company_match = await self._detect_company_mention(message)
        if company_match:
            data["specific_company"] = await self._get_company_detail(
                company_match["id"]
            )

        # Funding questions
        if any(
            w in msg_lower
            for w in ["fund", "round", "invest", "raised", "funding"]
        ):
            data["funding"] = await self._get_funding_overview()

        # Data quality questions
        if any(
            w in msg_lower
            for w in [
                "quality",
                "confidence",
                "coverage",
                "missing",
                "incomplete",
            ]
        ):
            data["quality"] = await self._get_quality_overview()

        # Export questions
        if any(
            w in msg_lower
            for w in ["export", "download", "ready", "r script", "excel"]
        ):
            data["export_readiness"] = await self._get_export_readiness()

        # Fix prompt requests
        if any(
            w in msg_lower
            for w in ["fix", "prompt", "claude code", "debug", "code"]
        ):
            data["app_errors"] = context.get("recent_errors", [])
            data["include_fix_prompt_instructions"] = True

        return data

    # ── Query Helpers (all read-only) ────────────────────────────────────────

    async def _get_project_summary(self) -> dict:
        db = await get_db()
        cur = await db.execute("SELECT COUNT(*) as count FROM companies")
        row = await cur.fetchone()
        total_companies = row["count"] if row else 0

        cur = await db.execute(
            "SELECT status, COUNT(*) as count FROM pdfs GROUP BY status"
        )
        rows = await cur.fetchall()
        pdfs_by_status = {r["status"]: r["count"] for r in rows}

        return {
            "total_companies": total_companies,
            "pdfs_by_status": pdfs_by_status,
        }

    async def _get_company_overview(self) -> list[dict]:
        db = await get_db()
        cur = await db.execute("""
            SELECT c.id, c.name, c.org_number, c.sector,
                   COUNT(p.id) as pdf_count,
                   SUM(CASE WHEN p.status = 'passed' THEN 1 ELSE 0 END) as passed_count,
                   SUM(CASE WHEN p.status = 'failed' THEN 1 ELSE 0 END) as failed_count
            FROM companies c
            LEFT JOIN pdfs p ON c.id = p.company_id
            GROUP BY c.id
            ORDER BY c.sector, c.name
        """)
        return [dict(r) for r in await cur.fetchall()]

    async def _get_pipeline_status(self) -> dict:
        from app.services.pipeline_service import pipeline_service

        return await pipeline_service.get_status()

    async def _get_validation_summary(self) -> list[dict]:
        db = await get_db()
        cur = await db.execute("""
            SELECT vr.check_name,
                   SUM(CASE WHEN vr.passed THEN 1 ELSE 0 END) as pass_count,
                   SUM(CASE WHEN NOT vr.passed THEN 1 ELSE 0 END) as fail_count
            FROM validation_results vr
            GROUP BY vr.check_name
        """)
        return [dict(r) for r in await cur.fetchall()]

    async def _get_recent_errors(self, limit: int = 10) -> list[dict]:
        db = await get_db()
        cur = await db.execute(
            """
            SELECT pl.event_type, pl.message, pl.created_at,
                   c.name as company_name
            FROM processing_log pl
            LEFT JOIN companies c ON pl.company_id = c.id
            WHERE pl.event_type IN (
                'error', 'validation_failed', 'extraction_failed'
            )
            ORDER BY pl.created_at DESC
            LIMIT ?
            """,
            [limit],
        )
        return [dict(r) for r in await cur.fetchall()]

    async def _detect_company_mention(self, message: str) -> dict | None:
        import re

        db = await get_db()
        cur = await db.execute(
            "SELECT id, name, org_number FROM companies"
        )
        companies = [dict(r) for r in await cur.fetchall()]
        msg_lower = message.lower()
        for c in companies:
            name_lower = c["name"].lower()
            # Try full name first
            if name_lower in msg_lower:
                return c
            # Try without common suffixes (AB, AS, Inc, etc.)
            base = re.sub(
                r"\s+(ab|as|inc|ltd|gmbh|oy)\.?$", "", name_lower
            )
            if len(base) >= 3 and base in msg_lower:
                return c
            # Try org number
            if c["org_number"] in message:
                return c
        return None

    async def _get_company_detail(self, company_id: str) -> dict:
        db = await get_db()
        cur = await db.execute(
            "SELECT * FROM companies WHERE id = ?", [company_id]
        )
        row = await cur.fetchone()
        company = dict(row) if row else {}

        cur = await db.execute(
            """
            SELECT ed.fiscal_year, ed.field_category, ed.field_key,
                   ed.field_value, ed.confidence_score
            FROM extracted_data ed
            JOIN pdfs p ON ed.pdf_id = p.id
            WHERE ed.company_id = ? AND p.status IN ('passed', 'manual_review')
            ORDER BY ed.fiscal_year, ed.field_category
            """,
            [company_id],
        )
        extracted = [dict(r) for r in await cur.fetchall()]

        cur = await db.execute(
            "SELECT * FROM funding_rounds WHERE company_id = ? ORDER BY date",
            [company_id],
        )
        funding = [dict(r) for r in await cur.fetchall()]

        return {
            "company": company,
            "extracted_data": extracted[:50],  # cap to prevent prompt bloat
            "funding_rounds": funding,
        }

    async def _get_funding_overview(self) -> list[dict]:
        db = await get_db()
        cur = await db.execute("""
            SELECT c.name, c.sector,
                   COUNT(fr.id) as round_count,
                   SUM(fr.amount_sek) as total_raised
            FROM companies c
            LEFT JOIN funding_rounds fr ON c.id = fr.company_id
            GROUP BY c.id
            HAVING round_count > 0
            ORDER BY total_raised DESC
        """)
        return [dict(r) for r in await cur.fetchall()]

    async def _get_quality_overview(self) -> list[dict]:
        db = await get_db()
        cur = await db.execute("""
            SELECT c.name, c.id, c.sector,
                   p.fiscal_year, p.quality_score, p.status,
                   COUNT(ed.id) as field_count,
                   AVG(ed.confidence_score) as avg_confidence
            FROM pdfs p
            JOIN companies c ON p.company_id = c.id
            LEFT JOIN extracted_data ed ON p.id = ed.pdf_id
            GROUP BY p.id
            ORDER BY p.quality_score ASC
            LIMIT 30
        """)
        return [dict(r) for r in await cur.fetchall()]

    async def _get_export_readiness(self) -> dict:
        db = await get_db()

        async def _count(sql: str) -> int:
            cur = await db.execute(sql)
            row = await cur.fetchone()
            return row[0] if row else 0

        passed = await _count(
            "SELECT COUNT(*) FROM pdfs WHERE status = 'passed'"
        )
        review = await _count(
            "SELECT COUNT(*) FROM pdfs WHERE status = 'manual_review'"
        )
        failed = await _count(
            "SELECT COUNT(*) FROM pdfs WHERE status = 'failed'"
        )
        funding = await _count(
            "SELECT COUNT(DISTINCT company_id) FROM funding_rounds"
        )
        total = await _count("SELECT COUNT(*) FROM companies")

        return {
            "passed_pdfs": passed,
            "review_pdfs": review,
            "failed_pdfs": failed,
            "companies_with_funding": funding,
            "total_companies": total,
            "ready": failed == 0 and review == 0,
        }

    # ── Prompt Building ──────────────────────────────────────────────────────

    def _build_system_prompt(self, data_context: dict) -> str:
        prompt = _SYSTEM_PROMPT_BASE

        for key, value in data_context.items():
            if key == "include_fix_prompt_instructions":
                prompt += _FIX_PROMPT_INSTRUCTIONS
            else:
                value_str = str(value)
                if len(value_str) > 2000:
                    value_str = value_str[:2000] + "... [truncated]"
                prompt += f"\n{key}: {value_str}\n"

        prompt += _SYSTEM_PROMPT_STYLE
        return prompt

    def _build_user_prompt(
        self, message: str, history: list[dict]
    ) -> str:
        """Format conversation history + current message into a user prompt."""
        parts: list[str] = []

        # Include last 10 messages as conversation context
        recent = history[-10:] if history else []
        if recent:
            parts.append("Previous conversation:")
            for h in recent:
                role = h.get("role", "user").capitalize()
                content = h.get("content", "")
                # Truncate long messages in history
                if len(content) > 500:
                    content = content[:500] + "..."
                parts.append(f"{role}: {content}")
            parts.append("")

        parts.append(f"User: {message}")
        parts.append("")
        parts.append(
            "Respond naturally in markdown. Do NOT wrap your response in JSON."
        )

        return "\n".join(parts)


assistant_service = AssistantService()
