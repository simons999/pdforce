"""
Knowledge base service — the AI's persistent memory that improves over time.

Stores term mappings, template fingerprints, lessons learned, common errors,
and processing stats as JSON files on disk.
"""

import asyncio
import json
import logging
import uuid
from datetime import date, datetime, timezone
from pathlib import Path

from app.core.config import KNOWLEDGE_BASE_DIR
from app.core.financial_schema import (
    BALANCE_SHEET_FIELDS,
    INCOME_STATEMENT_FIELDS,
)

logger = logging.getLogger(__name__)

_lock = asyncio.Lock()

_FILES = {
    "terms": "term_mappings.json",
    "templates": "template_fingerprints.json",
    "lessons": "lessons_learned.json",
    "errors": "common_errors.json",
    "stats": "processing_stats.json",
}


def _today() -> str:
    return date.today().isoformat()


# ── File helpers ──────────────────────────────────────────────────────────────

def _read_json(name: str) -> dict | list:
    path = KNOWLEDGE_BASE_DIR / _FILES[name]
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            logger.warning("Corrupt KB file %s, returning default", path)
    # Return correct empty type
    if name in ("lessons", "errors"):
        return []
    return {}


def _write_json(name: str, data: dict | list) -> None:
    path = KNOWLEDGE_BASE_DIR / _FILES[name]
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


# ── Seed data builders ───────────────────────────────────────────────────────

def _build_default_term_mappings() -> dict:
    """Build default term mappings from the financial schema."""
    confirmed: dict[str, dict] = {}
    for field_key, defn in INCOME_STATEMENT_FIELDS.items():
        for term in defn["swedish_terms"]:
            confirmed[term] = {
                "maps_to": field_key,
                "category": "income_statement",
                "confidence": 1.0,
                "source": "default",
                "times_seen": 0,
                "last_seen": None,
            }
    for field_key, defn in BALANCE_SHEET_FIELDS.items():
        for term in defn["swedish_terms"]:
            confirmed[term] = {
                "maps_to": field_key,
                "category": "balance_sheet",
                "confidence": 1.0,
                "source": "default",
                "times_seen": 0,
                "last_seen": None,
            }
    return {"confirmed": confirmed, "learned": {}}


_DEFAULT_LESSONS = [
    {
        "id": "lesson_default_001",
        "date": "2025-01-01",
        "category": "term_mapping",
        "issue": "'Summa skulder och eget kapital' can be confused with 'Summa skulder'",
        "solution": (
            "'Summa skulder och eget kapital' means total liabilities PLUS equity "
            "(equals total assets). 'Summa skulder' means total liabilities only. "
            "Map carefully."
        ),
        "usefulness_rating": "confirmed_useful",
        "times_referenced": 0,
        "last_referenced": None,
        "source": "default",
    },
    {
        "id": "lesson_default_002",
        "date": "2025-01-01",
        "category": "unit",
        "issue": "Unit notation may differ between tables in the same report",
        "solution": (
            "Always check the unit notation (tkr, mkr, SEK) per table, not per "
            "document. Some reports use tkr for income statement and SEK for "
            "balance sheet."
        ),
        "usefulness_rating": "confirmed_useful",
        "times_referenced": 0,
        "last_referenced": None,
        "source": "default",
    },
    {
        "id": "lesson_default_003",
        "date": "2025-01-01",
        "category": "validation",
        "issue": "Negative equity is common in Swedish startups",
        "solution": (
            "Startups burning through capital often have negative equity. This is "
            "not a data error — don't automatically flag it as wrong."
        ),
        "usefulness_rating": "confirmed_useful",
        "times_referenced": 0,
        "last_referenced": None,
        "source": "default",
    },
    {
        "id": "lesson_default_004",
        "date": "2025-01-01",
        "category": "format",
        "issue": "'Obeskattade reserver' sits between equity and liabilities in Swedish accounting",
        "solution": (
            "The balance sheet identity in Swedish GAAP is: Assets = Equity + "
            "Untaxed Reserves + Provisions + Liabilities. If the simple A = E + L "
            "check fails, try including obeskattade reserver and avsättningar."
        ),
        "usefulness_rating": "confirmed_useful",
        "times_referenced": 0,
        "last_referenced": None,
        "source": "default",
    },
]

_DEFAULT_ERRORS = [
    {
        "id": "error_default_001",
        "pattern": "Parentheses used for negative numbers: (1 234) instead of -1 234",
        "fix": "Parse (N) as -N in number extraction",
        "occurrences": 0,
        "last_seen": None,
        "auto_fixable": True,
        "source": "default",
    },
]

_DEFAULT_STATS = {
    "total_pdfs_processed": 0,
    "total_fields_extracted": 0,
    "avg_confidence": 0.0,
    "avg_fields_per_pdf": 0,
    "pass_rate": 0.0,
    "most_common_missing_field": None,
    "most_corrected_field": None,
    "templates_identified": 0,
    "terms_learned": 0,
    "lessons_recorded": 4,
}


class KnowledgeService:
    """Manages the AI's persistent knowledge base."""

    async def initialize(self) -> None:
        """Create KB directory and seed default files if they don't exist."""
        KNOWLEDGE_BASE_DIR.mkdir(parents=True, exist_ok=True)

        async with _lock:
            # Term mappings
            terms_path = KNOWLEDGE_BASE_DIR / _FILES["terms"]
            if not terms_path.exists():
                _write_json("terms", _build_default_term_mappings())
                logger.info("Seeded default term mappings")

            # Lessons
            lessons_path = KNOWLEDGE_BASE_DIR / _FILES["lessons"]
            if not lessons_path.exists():
                _write_json("lessons", _DEFAULT_LESSONS)
                logger.info("Seeded default lessons")

            # Common errors
            errors_path = KNOWLEDGE_BASE_DIR / _FILES["errors"]
            if not errors_path.exists():
                _write_json("errors", _DEFAULT_ERRORS)
                logger.info("Seeded default common errors")

            # Template fingerprints
            templates_path = KNOWLEDGE_BASE_DIR / _FILES["templates"]
            if not templates_path.exists():
                _write_json("templates", {})

            # Processing stats
            stats_path = KNOWLEDGE_BASE_DIR / _FILES["stats"]
            if not stats_path.exists():
                _write_json("stats", _DEFAULT_STATS)

    # ── Term Mappings ─────────────────────────────────────────────────────────

    async def get_term_mappings(self) -> dict:
        """Get all term mappings (confirmed + learned)."""
        async with _lock:
            return _read_json("terms")

    async def add_term_mapping(
        self,
        term: str,
        maps_to: str,
        category: str,
        confidence: float = 0.8,
        source: str = "ai_learned",
        note: str = "",
        company_id: str | None = None,
    ) -> dict:
        """Add or update a term mapping."""
        async with _lock:
            data = _read_json("terms")
            section = "confirmed" if source == "manual" else "learned"

            existing = data.get("confirmed", {}).get(term) or data.get("learned", {}).get(term)

            if existing:
                existing["times_seen"] = existing.get("times_seen", 0) + 1
                existing["last_seen"] = _today()
                if confidence > existing.get("confidence", 0):
                    existing["confidence"] = confidence
                if source == "manual":
                    existing["source"] = "manual"
                    existing["confidence"] = 1.0
                    # Move to confirmed if it was in learned
                    if term in data.get("learned", {}):
                        data.setdefault("confirmed", {})[term] = existing
                        del data["learned"][term]
                if note:
                    existing["note"] = note
                mapping = existing
            else:
                mapping = {
                    "maps_to": maps_to,
                    "category": category,
                    "confidence": 1.0 if source == "manual" else confidence,
                    "source": source,
                    "times_seen": 1,
                    "last_seen": _today(),
                }
                if note:
                    mapping["note"] = note
                if company_id:
                    mapping["discovered_in"] = company_id
                data.setdefault(section, {})[term] = mapping

            _write_json("terms", data)
            return mapping

    async def update_term_confidence(self, term: str, used_successfully: bool) -> None:
        """Adjust confidence after a term mapping is used in extraction."""
        if not term:
            return
        async with _lock:
            data = _read_json("terms")
            for section in ("confirmed", "learned"):
                if term in data.get(section, {}):
                    entry = data[section][term]
                    if entry.get("source") == "default":
                        # Don't adjust default terms
                        entry["times_seen"] = entry.get("times_seen", 0) + 1
                        entry["last_seen"] = _today()
                    else:
                        entry["times_seen"] = entry.get("times_seen", 0) + 1
                        entry["last_seen"] = _today()
                        if used_successfully:
                            entry["confidence"] = min(1.0, entry.get("confidence", 0.8) + 0.02)
                        else:
                            entry["confidence"] = max(0.1, entry.get("confidence", 0.8) - 0.05)
                    _write_json("terms", data)
                    return

    async def delete_term_mapping(self, term: str) -> bool:
        """Delete a term mapping. Returns True if found and deleted."""
        async with _lock:
            data = _read_json("terms")
            for section in ("confirmed", "learned"):
                if term in data.get(section, {}):
                    if data[section][term].get("source") == "default":
                        return False  # Cannot delete defaults
                    del data[section][term]
                    _write_json("terms", data)
                    return True
            return False

    # ── Template Fingerprints ─────────────────────────────────────────────────

    async def get_template_fingerprints(self) -> dict:
        """Get all known PDF template patterns."""
        async with _lock:
            return _read_json("templates")

    async def identify_template(self, pdf_characteristics: dict) -> str | None:
        """Try to match a PDF against known templates."""
        async with _lock:
            templates = _read_json("templates")

        if not templates:
            return None

        best_match: str | None = None
        best_score = 0.0

        for tid, tmpl in templates.items():
            chars = tmpl.get("characteristics", {})
            score = 0.0
            checks = 0

            # Compare unit
            if "unit" in pdf_characteristics and "unit" in chars:
                checks += 1
                if pdf_characteristics["unit"] == chars["unit"]:
                    score += 1.0

            # Compare IS page
            if "income_statement_page" in pdf_characteristics and "income_statement_page" in chars:
                checks += 1
                if pdf_characteristics["income_statement_page"] == chars["income_statement_page"]:
                    score += 1.0

            # Compare BS page
            if "balance_sheet_page" in pdf_characteristics and "balance_sheet_page" in chars:
                checks += 1
                pdf_bs = pdf_characteristics["balance_sheet_page"]
                tmpl_bs = chars["balance_sheet_page"]
                if isinstance(tmpl_bs, list):
                    if isinstance(pdf_bs, list) and set(pdf_bs) == set(tmpl_bs):
                        score += 1.0
                    elif pdf_bs in tmpl_bs:
                        score += 0.5
                elif pdf_bs == tmpl_bs:
                    score += 1.0

            if checks > 0:
                similarity = score / checks
                if similarity > best_score and similarity >= 0.8:
                    best_score = similarity
                    best_match = tid

        return best_match

    async def create_or_update_template(
        self, pdf_characteristics: dict, company_id: str
    ) -> str:
        """Create a new template or update an existing one. Returns template_id."""
        # Try to match existing
        existing_id = await self.identify_template(pdf_characteristics)

        async with _lock:
            templates = _read_json("templates")

            if existing_id and existing_id in templates:
                tmpl = templates[existing_id]
                companies = tmpl.get("companies_using", [])
                if company_id not in companies:
                    companies.append(company_id)
                tmpl["companies_using"] = companies
                tmpl["total_uses"] = tmpl.get("total_uses", 0) + 1
                tmpl["last_used"] = _today()
            else:
                existing_id = f"template_{uuid.uuid4().hex[:6]}"
                templates[existing_id] = {
                    "name": f"Auto-detected template",
                    "description": "",
                    "characteristics": pdf_characteristics,
                    "companies_using": [company_id],
                    "success_rate": 1.0,
                    "total_uses": 1,
                    "last_used": _today(),
                }

            _write_json("templates", templates)
            return existing_id

    # ── Lessons Learned ───────────────────────────────────────────────────────

    async def get_lessons(self) -> list[dict]:
        """Get all lessons learned."""
        async with _lock:
            return _read_json("lessons")

    async def add_lesson(
        self,
        category: str,
        issue: str,
        solution: str,
        company_id: str | None = None,
        fiscal_year: int | None = None,
        source: str = "ai",
    ) -> dict:
        """Add a new lesson. Merges with existing if >60% word overlap."""
        async with _lock:
            lessons = _read_json("lessons")

            # Check for duplicates (>60% word overlap in issue)
            issue_words = set(issue.lower().split())
            for existing in lessons:
                existing_words = set(existing.get("issue", "").lower().split())
                if not issue_words or not existing_words:
                    continue
                overlap = len(issue_words & existing_words)
                max_len = max(len(issue_words), len(existing_words))
                if max_len > 0 and overlap / max_len > 0.6:
                    # Merge: update solution if longer, increment reference count
                    if len(solution) > len(existing.get("solution", "")):
                        existing["solution"] = solution
                    existing["times_referenced"] = existing.get("times_referenced", 0) + 1
                    existing["last_referenced"] = _today()
                    _write_json("lessons", lessons)
                    return existing

            lesson = {
                "id": f"lesson_{uuid.uuid4().hex[:6]}",
                "date": _today(),
                "category": category,
                "issue": issue,
                "solution": solution,
                "usefulness_rating": "unrated",
                "times_referenced": 0,
                "last_referenced": None,
                "source": source,
            }
            if company_id:
                lesson["discovered_in_company"] = company_id
            if fiscal_year:
                lesson["discovered_in_year"] = fiscal_year

            lessons.append(lesson)
            _write_json("lessons", lessons)
            return lesson

    async def rate_lesson(self, lesson_id: str, useful: bool) -> bool:
        """Rate a lesson. Returns True if found."""
        async with _lock:
            lessons = _read_json("lessons")
            for lesson in lessons:
                if lesson["id"] == lesson_id:
                    lesson["usefulness_rating"] = "confirmed_useful" if useful else "needs_revision"
                    if useful:
                        lesson["times_referenced"] = lesson.get("times_referenced", 0) + 1
                    lesson["last_referenced"] = _today()
                    _write_json("lessons", lessons)
                    return True
            return False

    async def update_lesson(self, lesson_id: str, updates: dict) -> dict | None:
        """Update a lesson's content. Returns updated lesson or None."""
        async with _lock:
            lessons = _read_json("lessons")
            for lesson in lessons:
                if lesson["id"] == lesson_id:
                    for key in ("category", "issue", "solution"):
                        if key in updates:
                            lesson[key] = updates[key]
                    _write_json("lessons", lessons)
                    return lesson
            return None

    async def delete_lesson(self, lesson_id: str) -> bool:
        """Delete a lesson. Returns True if found."""
        async with _lock:
            lessons = _read_json("lessons")
            original_len = len(lessons)
            lessons = [l for l in lessons if l["id"] != lesson_id]
            if len(lessons) < original_len:
                _write_json("lessons", lessons)
                return True
            return False

    # ── Common Errors ─────────────────────────────────────────────────────────

    async def get_common_errors(self) -> list[dict]:
        """Get known error patterns."""
        async with _lock:
            return _read_json("errors")

    async def add_common_error(
        self, pattern: str, fix: str, auto_fixable: bool = False
    ) -> dict:
        """Add a new common error pattern."""
        async with _lock:
            errors = _read_json("errors")

            # Check for duplicate pattern
            for existing in errors:
                pattern_words = set(pattern.lower().split())
                existing_words = set(existing.get("pattern", "").lower().split())
                if pattern_words and existing_words:
                    overlap = len(pattern_words & existing_words)
                    max_len = max(len(pattern_words), len(existing_words))
                    if max_len > 0 and overlap / max_len > 0.6:
                        existing["occurrences"] = existing.get("occurrences", 0) + 1
                        existing["last_seen"] = _today()
                        _write_json("errors", errors)
                        return existing

            error = {
                "id": f"error_{uuid.uuid4().hex[:6]}",
                "pattern": pattern,
                "fix": fix,
                "occurrences": 1,
                "last_seen": _today(),
                "auto_fixable": auto_fixable,
                "source": "ai_learned",
            }
            errors.append(error)
            _write_json("errors", errors)
            return error

    async def increment_error_occurrence(self, error_id: str) -> None:
        """Track that this error pattern was seen again."""
        async with _lock:
            errors = _read_json("errors")
            for error in errors:
                if error["id"] == error_id:
                    error["occurrences"] = error.get("occurrences", 0) + 1
                    error["last_seen"] = _today()
                    _write_json("errors", errors)
                    return

    # ── Processing Stats ──────────────────────────────────────────────────────

    async def get_stats(self) -> dict:
        """Get aggregate processing statistics."""
        async with _lock:
            stats = _read_json("stats")
        # Supplement with live counts
        terms = await self.get_term_mappings()
        lessons = await self.get_lessons()
        templates = await self.get_template_fingerprints()
        stats["terms_learned"] = len(terms.get("learned", {}))
        stats["lessons_recorded"] = len(lessons)
        stats["templates_identified"] = len(templates)
        return stats

    async def update_stats(self, pdf_result: dict) -> None:
        """Update stats after processing a PDF."""
        async with _lock:
            stats = _read_json("stats")
            n = stats.get("total_pdfs_processed", 0)
            fields_count = pdf_result.get("field_count", 0)
            avg_conf = pdf_result.get("avg_confidence", 0)
            passed = pdf_result.get("passed", False)

            # Running averages
            stats["total_pdfs_processed"] = n + 1
            stats["total_fields_extracted"] = stats.get("total_fields_extracted", 0) + fields_count
            if n > 0:
                stats["avg_confidence"] = round(
                    (stats.get("avg_confidence", 0) * n + avg_conf) / (n + 1), 1
                )
                stats["avg_fields_per_pdf"] = round(
                    stats["total_fields_extracted"] / (n + 1), 1
                )
            else:
                stats["avg_confidence"] = round(avg_conf, 1)
                stats["avg_fields_per_pdf"] = fields_count

            # Pass rate
            prev_passed = round(stats.get("pass_rate", 0) * n)
            stats["pass_rate"] = round((prev_passed + (1 if passed else 0)) / (n + 1), 3)

            _write_json("stats", stats)

    # ── Knowledge Injection for AI Prompts ────────────────────────────────────

    async def build_knowledge_injection(self) -> str:
        """Build the knowledge base text to inject into AI prompts (~800 words max)."""
        sections: list[str] = []

        # Learned term mappings (skip defaults — AI already knows them)
        terms = await self.get_term_mappings()
        learned = terms.get("learned", {})
        if learned:
            # Sort by times_seen descending, take top 20
            sorted_terms = sorted(
                learned.items(),
                key=lambda x: x[1].get("times_seen", 0),
                reverse=True,
            )[:20]
            lines = []
            for term, info in sorted_terms:
                conf = info.get("confidence", 0)
                seen = info.get("times_seen", 0)
                note = f" ({info['note']})" if info.get("note") else ""
                lines.append(
                    f'- "{term}" -> {info["maps_to"]} '
                    f"(seen {seen}x, confidence: {conf:.0%}){note}"
                )
            sections.append("=== LEARNED TERM MAPPINGS ===\n" + "\n".join(lines))

        # Template patterns
        templates = await self.get_template_fingerprints()
        if templates:
            lines = []
            for tid, tmpl in list(templates.items())[:5]:
                n_companies = len(tmpl.get("companies_using", []))
                chars = tmpl.get("characteristics", {})
                unit = chars.get("unit", "?")
                lines.append(
                    f"- {tmpl.get('name', tid)} (used by {n_companies} companies): "
                    f"unit={unit}"
                )
            sections.append("=== TEMPLATE PATTERNS ===\n" + "\n".join(lines))

        # Lessons (only confirmed_useful and unrated)
        lessons = await self.get_lessons()
        relevant = [
            l for l in lessons
            if l.get("usefulness_rating") in ("confirmed_useful", "unrated")
        ]
        # Sort: confirmed_useful first, then by times_referenced
        relevant.sort(
            key=lambda l: (
                0 if l.get("usefulness_rating") == "confirmed_useful" else 1,
                -l.get("times_referenced", 0),
            )
        )
        if relevant:
            lines = []
            for l in relevant[:15]:
                lines.append(f"- [{l['category']}] {l['issue']}: {l['solution']}")
            sections.append("=== LESSONS LEARNED ===\n" + "\n".join(lines))

        # Common errors
        errors = await self.get_common_errors()
        if errors:
            sorted_errors = sorted(
                errors, key=lambda e: e.get("occurrences", 0), reverse=True
            )[:10]
            lines = []
            for e in sorted_errors:
                lines.append(f"- {e['pattern']}: {e['fix']}")
            sections.append("=== COMMON ERROR PATTERNS ===\n" + "\n".join(lines))

        if not sections:
            return "(No knowledge base entries yet — this is one of the first extractions.)"

        full_text = (
            "KNOWLEDGE BASE — Lessons from previous extractions:\n\n"
            + "\n\n".join(sections)
        )

        # Trim to ~800 words
        words = full_text.split()
        if len(words) > 800:
            full_text = " ".join(words[:800]) + "\n\n[... truncated ...]"

        return full_text

    # ── Bulk Operations ───────────────────────────────────────────────────────

    async def reset_knowledge_base(self) -> None:
        """Reset KB to defaults. Clears learned data, keeps default entries."""
        async with _lock:
            _write_json("terms", _build_default_term_mappings())
            _write_json("templates", {})
            _write_json("lessons", _DEFAULT_LESSONS)
            _write_json("errors", _DEFAULT_ERRORS)
            _write_json("stats", _DEFAULT_STATS)
        logger.info("Knowledge base reset to defaults")

    async def export_knowledge_base(self) -> dict:
        """Export the entire knowledge base as a single JSON object."""
        async with _lock:
            return {
                "term_mappings": _read_json("terms"),
                "template_fingerprints": _read_json("templates"),
                "lessons_learned": _read_json("lessons"),
                "common_errors": _read_json("errors"),
                "processing_stats": _read_json("stats"),
                "exported_at": datetime.now(timezone.utc).isoformat(),
            }

    async def import_knowledge_base(self, data: dict) -> dict:
        """
        Import a knowledge base. Merges with existing data.
        Does not overwrite confirmed_useful lessons or default entries.
        Returns summary of what was imported.
        """
        summary = {"terms_added": 0, "lessons_added": 0, "errors_added": 0}

        async with _lock:
            # Merge term mappings
            if "term_mappings" in data:
                existing = _read_json("terms")
                imported = data["term_mappings"]
                for section in ("confirmed", "learned"):
                    for term, info in imported.get(section, {}).items():
                        if term not in existing.get("confirmed", {}) and \
                           term not in existing.get("learned", {}):
                            existing.setdefault(section, {})[term] = info
                            summary["terms_added"] += 1
                _write_json("terms", existing)

            # Merge lessons
            if "lessons_learned" in data:
                existing = _read_json("lessons")
                existing_ids = {l["id"] for l in existing}
                for lesson in data["lessons_learned"]:
                    if lesson["id"] not in existing_ids:
                        existing.append(lesson)
                        summary["lessons_added"] += 1
                _write_json("lessons", existing)

            # Merge errors
            if "common_errors" in data:
                existing = _read_json("errors")
                existing_ids = {e["id"] for e in existing}
                for error in data["common_errors"]:
                    if error["id"] not in existing_ids:
                        existing.append(error)
                        summary["errors_added"] += 1
                _write_json("errors", existing)

            # Templates: just overwrite if provided
            if "template_fingerprints" in data:
                _write_json("templates", data["template_fingerprints"])

            # Stats: keep existing (don't import stats)

        return summary


# Shared singleton
knowledge_service = KnowledgeService()
