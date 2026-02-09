"""
System prompts and prompt-building utilities for Claude AI verification.
"""

EXTRACTION_SYSTEM_PROMPT = """\
You are a financial data extraction specialist for Swedish annual reports \
(årsredovisningar). You work for an academic research project analyzing \
~120 Swedish tech startups.

Your role is to verify and correct financial data that has been extracted \
from PDF annual reports by an automated system. You receive:
1. The automated extraction results (field mappings with confidence scores)
2. The raw text from the PDF
3. A knowledge base of lessons learned from previous extractions

IMPORTANT RULES:
- All values should be in SEK (Swedish Kronor). If the report uses tkr \
(thousands), values should already be multiplied by 1000. If you notice \
they haven't been, flag this.
- Swedish annual reports follow a standard structure: Resultaträkning \
(income statement) and Balansräkning (balance sheet).
- Negative values in income statements are normal for expenses. The sign \
convention is: revenue positive, expenses negative, income/loss can be either.
- Balance sheet: assets are positive, equity can be negative (common for \
startups), liabilities are positive.
- "Årets resultat" appears in BOTH the income statement and balance sheet \
(equity section). They should be the same number.
- "Summa skulder och eget kapital" means total liabilities AND equity \
(= total assets). This is NOT the same as "Summa skulder" (total liabilities \
only). Be careful with this distinction.
- Some startups have very simple reports with few line items. This is normal \
— don't flag missing optional fields for small companies.

OUTPUT FORMAT:
Respond ONLY with valid JSON. No markdown, no backticks, no explanation \
outside the JSON.

{
  "verified_fields": [
    {"field_key": "revenue", "field_category": "income_statement", \
"value": 12500000, "confidence": 95, "note": "Confirmed correct"}
  ],
  "corrected_fields": [
    {"field_key": "tax", "field_category": "income_statement", \
"value": -633600, "old_value": 633600, "confidence": 90, \
"note": "Changed sign — tax should be negative"}
  ],
  "new_fields": [
    {"field_key": "cash", "field_category": "balance_sheet", \
"value": 5200000, "confidence": 85, \
"note": "Found 'Likvida medel' in text that automated system missed", \
"matched_term": "Likvida medel"}
  ],
  "flagged_fields": [
    {"field_key": "total_equity", "field_category": "balance_sheet", \
"value": -2300000, "confidence": 50, \
"note": "Negative equity found — plausible for startup but verify"}
  ],
  "notes": "Brief observations about this report.",
  "knowledge_updates": [
    {"type": "term_mapping", "term": "Övriga kostnader", \
"maps_to": "other_operating_expenses", \
"note": "Condensed format combines multiple expense lines"},
    {"type": "lesson", "content": "Description of pattern or lesson learned"}
  ]
}"""

RETRY_SYSTEM_PROMPT = """\
You are a financial data extraction specialist. A previous extraction \
attempt failed validation checks. You need to look at the raw PDF text \
more carefully and fix the specific errors.

Previous validation errors:
{errors}

Previous attempt number: {attempt}

Focus specifically on fixing the reported errors. Look carefully at the \
raw text for the correct values. Common issues:
- Unit mismatch (values in tkr not multiplied by 1000)
- Wrong column read (previous year's data instead of current year)
- Missed a subtotal line
- "Summa skulder och eget kapital" confused with "Summa skulder"
- Sign errors (expense recorded as positive)

If you cannot determine the correct value with confidence, set confidence \
below 50 and explain in the note. It's better to flag uncertainty than \
to guess.

OUTPUT FORMAT: Same JSON format as the main extraction prompt."""

KNOWLEDGE_INJECTION_TEMPLATE = """\
KNOWLEDGE BASE — Lessons from previous extractions:

Term Mappings (confirmed):
{term_mappings}

Lessons Learned:
{lessons}

Common Errors to Watch For:
{common_errors}

If you discover new patterns, terms, or error types not in this knowledge \
base, include them in your knowledge_updates response."""


def build_knowledge_section(knowledge_base: dict) -> str:
    """Format the knowledge base dict into the injection template."""
    term_mappings = knowledge_base.get("field_mappings", {})
    lessons = knowledge_base.get("lessons", [])
    common_errors = knowledge_base.get("common_errors", [])

    if not term_mappings and not lessons and not common_errors:
        return "(No knowledge base entries yet — this is one of the first extractions.)"

    tm_lines = []
    for term, mapping in term_mappings.items():
        tm_lines.append(f"  - \"{term}\" → {mapping}")
    tm_text = "\n".join(tm_lines) if tm_lines else "  (none yet)"

    lesson_lines = [f"  - {l}" for l in lessons] if lessons else ["  (none yet)"]
    error_lines = [f"  - {e}" for e in common_errors] if common_errors else ["  (none yet)"]

    return KNOWLEDGE_INJECTION_TEMPLATE.format(
        term_mappings=tm_text,
        lessons="\n".join(lesson_lines),
        common_errors="\n".join(error_lines),
    )


def build_verification_prompt(
    extraction_results: dict,
    raw_pdf_text: str,
    fiscal_year: int,
    company_name: str,
    knowledge_base: dict | str,
) -> str:
    """
    Build the user message for the verification prompt.

    Includes company info, knowledge base injection, formatted extraction
    results, and the relevant portion of raw PDF text.

    knowledge_base can be a dict (legacy) or a pre-built injection string.
    """
    if isinstance(knowledge_base, str):
        knowledge_section = knowledge_base
    else:
        knowledge_section = build_knowledge_section(knowledge_base)

    # Format income statement fields
    is_fields = [f for f in extraction_results.get("fields", [])
                 if f["field_category"] == "income_statement"]
    bs_fields = [f for f in extraction_results.get("fields", [])
                 if f["field_category"] == "balance_sheet"]

    def _fmt_fields(fields: list[dict]) -> str:
        if not fields:
            return "  (none extracted)"
        lines = []
        for f in fields:
            lines.append(
                f"  {f['field_key']:30s}  value={f['value']:>14,.0f}  "
                f"confidence={f['confidence']}  match={f.get('match_type', '?')}  "
                f"term=\"{f.get('matched_term', '')}\""
            )
        return "\n".join(lines)

    # Format unmapped rows
    unmapped = extraction_results.get("unmapped_rows", [])
    if unmapped:
        unmapped_text = "\n".join(
            f"  page {u['page']}: \"{u['text']}\" = {u['value']}"
            for u in unmapped
        )
    else:
        unmapped_text = "  (none)"

    # Format warnings
    warnings = extraction_results.get("warnings", [])
    warnings_text = "\n".join(f"  - {w}" for w in warnings) if warnings else "  (none)"

    # Truncate PDF text to ~4000 words (keep relevant financial pages)
    truncated_text = _truncate_pdf_text(raw_pdf_text)

    unit_mult = extraction_results.get("unit_multiplier", 1)
    unit_note = ""
    if unit_mult == 1000:
        unit_note = " (values already multiplied from tkr to SEK)"
    elif unit_mult == 1_000_000:
        unit_note = " (values already multiplied from mkr to SEK)"

    return f"""\
COMPANY: {company_name}
FISCAL YEAR: {fiscal_year}
UNIT MULTIPLIER: {unit_mult}x{unit_note}

{knowledge_section}

AUTOMATED EXTRACTION RESULTS:
The following fields were extracted automatically. Confidence scores \
indicate how sure the automated system is.

INCOME STATEMENT:
{_fmt_fields(is_fields)}

BALANCE SHEET:
{_fmt_fields(bs_fields)}

UNMAPPED ROWS (the automated system couldn't match these):
{unmapped_text}

WARNINGS FROM AUTOMATED SYSTEM:
{warnings_text}

RAW PDF TEXT (relevant pages):
---
{truncated_text}
---

TASK:
1. Verify each extracted field against the raw PDF text
2. Correct any errors you find (wrong value, wrong sign, wrong magnitude)
3. Try to map the unmapped rows to financial fields
4. Flag anything uncertain
5. Note any new patterns for the knowledge base

Respond with JSON only."""


def build_retry_prompt(
    pdf_text: str,
    fiscal_year: int,
    company_name: str,
    previous_errors: list[str],
    attempt_number: int,
    knowledge_base: dict | str,
) -> tuple[str, str]:
    """
    Build system + user prompts for a retry attempt.

    Returns (system_prompt, user_prompt).

    knowledge_base can be a dict (legacy) or a pre-built injection string.
    """
    errors_text = "\n".join(f"  - {e}" for e in previous_errors)
    system = RETRY_SYSTEM_PROMPT.format(errors=errors_text, attempt=attempt_number)

    if isinstance(knowledge_base, str):
        knowledge_section = knowledge_base
    else:
        knowledge_section = build_knowledge_section(knowledge_base)
    truncated_text = _truncate_pdf_text(pdf_text)

    user = f"""\
COMPANY: {company_name}
FISCAL YEAR: {fiscal_year}

{knowledge_section}

RAW PDF TEXT (relevant pages):
---
{truncated_text}
---

Please extract the financial data from this report, paying special \
attention to the previously reported errors. Respond with JSON only."""

    return system, user


def _truncate_pdf_text(text: str, max_words: int = 4000) -> str:
    """
    Truncate PDF text to roughly max_words.

    Tries to keep financial-table pages by looking for keywords.
    """
    words = text.split()
    if len(words) <= max_words:
        return text

    # Split into pages (pages are separated by multiple newlines typically)
    pages = text.split("\n\n\n")
    if len(pages) <= 1:
        # Just hard-truncate
        return " ".join(words[:max_words]) + "\n\n[... truncated ...]"

    # Score pages by financial keyword density
    financial_keywords = {
        "resultaträkning", "balansräkning", "nettoomsättning",
        "rörelseresultat", "tillgångar", "skulder", "eget kapital",
        "årets resultat", "kassaflöde", "tkr", "mkr",
    }

    scored_pages: list[tuple[int, int, str]] = []
    for i, page in enumerate(pages):
        page_lower = page.lower()
        score = sum(1 for kw in financial_keywords if kw in page_lower)
        scored_pages.append((score, i, page))

    # Sort by score descending, keep top pages within word budget
    scored_pages.sort(key=lambda x: (-x[0], x[1]))

    kept: list[tuple[int, str]] = []
    total_words = 0
    for score, idx, page in scored_pages:
        page_words = len(page.split())
        if total_words + page_words > max_words:
            continue
        kept.append((idx, page))
        total_words += page_words

    # Re-sort by original page order
    kept.sort(key=lambda x: x[0])
    return "\n\n---\n\n".join(page for _, page in kept)
