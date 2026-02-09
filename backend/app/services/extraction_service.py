"""
Table extraction engine for Swedish annual report PDFs.

Pure rule-based extraction using pdfplumber. No AI calls.
Extracts financial tables, identifies income statements and balance sheets,
maps rows to the standardized financial schema, and parses Swedish number formats.
"""

import logging
import re
import unicodedata
import uuid
from datetime import datetime, timezone

import pdfplumber

from app.core.database import get_db
from app.core.financial_schema import (
    BALANCE_SHEET_FIELDS,
    INCOME_STATEMENT_FIELDS,
    TERM_INDEX,
)

logger = logging.getLogger(__name__)


# ── Swedish number parsing ────────────────────────────────────────────────────

def parse_swedish_number(text: str | None) -> float | None:
    """
    Parse a Swedish-formatted number string.

    Handles space-separated thousands, parentheses negation, comma decimals,
    and various "no value" markers common in Swedish annual reports.
    """
    if text is None:
        return None

    text = text.strip()

    # No-value markers
    if not text or text in ("-", "—", "–", "*", "**", "***", "–"):
        return None

    # If text contains letters (besides 'e'/'E' for scientific notation),
    # it's not a number — catches "Not 3" footnote references, headers, etc.
    stripped_for_letter_check = text.replace(" ", "").replace("\u00a0", "")
    if re.search(r"[a-df-zA-DF-Z]", stripped_for_letter_check):
        return None

    # Parentheses mean negative: "(1 234)" → -1234
    negative = False
    if text.startswith("(") and text.endswith(")"):
        negative = True
        text = text[1:-1].strip()

    # Normalize all whitespace (including non-breaking space) — these are thousands separators
    text = re.sub(r"[\s\u00a0]+", "", text)

    # Handle "1.234,56" format (dot as thousands, comma as decimal)
    if "." in text and "," in text:
        text = text.replace(".", "")
        text = text.replace(",", ".")
    # Handle "1234,5" format (comma as decimal, no dot)
    elif "," in text:
        text = text.replace(",", ".")
    # "1234" or "1234.56" — already fine

    try:
        value = float(text)
    except ValueError:
        return None

    return -value if negative else value


# ── Text normalization ────────────────────────────────────────────────────────

def _normalize(text: str) -> str:
    """Normalize a string for matching: strip, collapse whitespace, NFKC, lowercase."""
    text = unicodedata.normalize("NFKC", text)
    text = re.sub(r"\s+", " ", text).strip().lower()
    return text


# ── Unit multiplier detection ─────────────────────────────────────────────────

_UNIT_PATTERNS = [
    (re.compile(r"\b(?:mkr|miljoner\s*kronor)\b", re.IGNORECASE), 1_000_000),
    (re.compile(r"\b(?:tkr|kkr|tusentals?\s*kronor)\b", re.IGNORECASE), 1_000),
    (re.compile(r"\bbelopp\s+i\s+mkr\b", re.IGNORECASE), 1_000_000),
    (re.compile(r"\bbelopp\s+i\s+(?:tkr|kkr)\b", re.IGNORECASE), 1_000),
]


def detect_unit_multiplier(tables: list[dict], pdf_text: str) -> int:
    """
    Detect if values are in tkr, mkr, etc.

    Checks text near tables and full-page text for unit indicators.
    Returns 1, 1_000, or 1_000_000.
    """
    # Check text above tables first — most reliable location
    for table in tables:
        above = table.get("raw_text_above_table", "")
        for pattern, multiplier in _UNIT_PATTERNS:
            if pattern.search(above):
                logger.info("Detected unit multiplier %d from text above table (page %d)", multiplier, table["page"])
                return multiplier

    # Fall back to full page text
    for pattern, multiplier in _UNIT_PATTERNS:
        if pattern.search(pdf_text):
            logger.info("Detected unit multiplier %d from page text", multiplier)
            return multiplier

    logger.info("No unit multiplier detected, defaulting to 1 (SEK)")
    return 1


# ── Year column detection ────────────────────────────────────────────────────

_YEAR_RE = re.compile(r"((?:19|20)\d{2})")


def identify_year_columns(table: dict, target_year: int) -> dict:
    """
    Figure out which column indices correspond to which fiscal year.

    Swedish reports typically show current + previous year side by side.
    Headers might be ["", "2021", "2020"] or ["Resultaträkning", "Not", "2021-12-31", "2020-12-31"].
    """
    headers = table.get("headers", [])
    year_map: dict[int, int] = {}  # year → column index

    for col_idx, header in enumerate(headers):
        if header is None:
            continue
        m = _YEAR_RE.search(str(header))
        if m:
            year_map[int(m.group(1))] = col_idx

    # Also scan first data row if headers didn't have years
    if not year_map and table["rows"]:
        first_row = table["rows"][0]
        for col_idx, cell in enumerate(first_row):
            if cell is None:
                continue
            m = _YEAR_RE.search(str(cell))
            if m:
                year_map[int(m.group(1))] = col_idx

    target_col = year_map.get(target_year)
    comparison_year = None
    comparison_col = None

    # Find the comparison year (the other year in the table)
    for year, col in year_map.items():
        if year != target_year:
            comparison_year = year
            comparison_col = col
            break

    # If we couldn't find the target year explicitly, guess based on column position.
    # In most Swedish reports, the first numeric column is the current year.
    if target_col is None and not year_map:
        # Assume first column is label, second is target year
        if len(headers) >= 2:
            target_col = 1
            if len(headers) >= 3:
                comparison_col = 2

    return {
        "target_year_column": target_col,
        "comparison_year_column": comparison_col,
        "target_year": target_year,
        "comparison_year": comparison_year,
    }


# ── Table identification (income statement vs balance sheet) ──────────────────

_IS_KEYWORDS = {"resultaträkning"}
_BS_KEYWORDS = {"balansräkning"}

_IS_FIELD_TERMS = {t.lower() for defn in INCOME_STATEMENT_FIELDS.values() for t in defn["swedish_terms"]}
_BS_FIELD_TERMS = {t.lower() for defn in BALANCE_SHEET_FIELDS.values() for t in defn["swedish_terms"]}


def _table_text_blob(table: dict) -> str:
    """Combine all table text into a single lowercase string for keyword search."""
    parts = [table.get("raw_text_above_table", "")]
    for row in table.get("rows", []):
        for cell in row:
            if cell:
                parts.append(str(cell))
    for h in table.get("headers", []):
        if h:
            parts.append(str(h))
    return " ".join(parts).lower()


def _count_term_hits(table: dict, terms: set[str]) -> int:
    """Count how many known financial terms appear in the table rows."""
    hits = 0
    for row in table.get("rows", []):
        if not row or not row[0]:
            continue
        label = _normalize(str(row[0]))
        for term in terms:
            if term in label:
                hits += 1
                break
    return hits


def identify_financial_tables(tables: list[dict]) -> dict:
    """
    Classify extracted tables as income_statement, balance_sheet, or unidentified.

    Strategy:
    1. Check raw_text_above_table for explicit keywords
    2. Check table content for characteristic field names
    3. Use overlap counting as tiebreaker
    """
    result: dict = {
        "income_statement": None,
        "balance_sheet": None,
        "unidentified": [],
    }

    is_candidates: list[tuple[int, dict]] = []
    bs_candidates: list[tuple[int, dict]] = []

    for table in tables:
        blob = _table_text_blob(table)
        above = _normalize(table.get("raw_text_above_table", ""))

        # Strategy 1: explicit keyword in text above table
        is_keyword_hit = any(kw in above for kw in _IS_KEYWORDS)
        bs_keyword_hit = any(kw in above for kw in _BS_KEYWORDS)

        if is_keyword_hit and not bs_keyword_hit:
            is_candidates.append((100, table))
            continue
        if bs_keyword_hit and not is_keyword_hit:
            bs_candidates.append((100, table))
            continue

        # Strategy 2: check for characteristic fields
        is_hits = _count_term_hits(table, _IS_FIELD_TERMS)
        bs_hits = _count_term_hits(table, _BS_FIELD_TERMS)

        if is_hits > bs_hits and is_hits >= 2:
            is_candidates.append((is_hits, table))
        elif bs_hits > is_hits and bs_hits >= 2:
            bs_candidates.append((bs_hits, table))
        elif is_hits >= 2 or bs_hits >= 2:
            # Both have hits — classify by which has more
            if is_hits >= bs_hits:
                is_candidates.append((is_hits, table))
            else:
                bs_candidates.append((bs_hits, table))
        else:
            result["unidentified"].append(table)

    # Pick the best candidate for each
    if is_candidates:
        is_candidates.sort(key=lambda x: x[0], reverse=True)
        result["income_statement"] = is_candidates[0][1]
        # Put remaining IS candidates in unidentified
        for _, t in is_candidates[1:]:
            result["unidentified"].append(t)

    if bs_candidates:
        bs_candidates.sort(key=lambda x: x[0], reverse=True)
        best_bs = bs_candidates[0][1]
        # Try to merge split balance sheets (assets on page N, equity+liabilities on page N+1)
        if len(bs_candidates) > 1:
            merged = _try_merge_balance_sheets(bs_candidates)
            if merged:
                result["balance_sheet"] = merged
                # Don't add merged tables to unidentified
            else:
                result["balance_sheet"] = best_bs
                for _, t in bs_candidates[1:]:
                    result["unidentified"].append(t)
        else:
            result["balance_sheet"] = best_bs

    return result


def _try_merge_balance_sheets(candidates: list[tuple[int, dict]]) -> dict | None:
    """
    Try to merge two balance sheet table fragments that span pages.

    If table A is on page N and only has asset terms, and table B on page N+1
    only has equity/liability terms, merge them into one.
    """
    if len(candidates) < 2:
        return None

    asset_terms = {"summa tillgångar", "summa anläggningstillgångar", "summa omsättningstillgångar",
                   "anläggningstillgångar", "omsättningstillgångar", "varulager", "kundfordringar",
                   "kassa och bank", "likvida medel"}
    equity_liability_terms = {"eget kapital", "summa eget kapital", "skulder", "summa skulder",
                              "långfristiga skulder", "kortfristiga skulder", "leverantörsskulder",
                              "aktiekapital", "obeskattade reserver"}

    tables = [t for _, t in candidates]

    for i, t1 in enumerate(tables):
        for j, t2 in enumerate(tables):
            if i == j:
                continue
            # Check if they're on consecutive pages
            if abs(t1["page"] - t2["page"]) > 1:
                continue

            t1_blob = _table_text_blob(t1)
            t2_blob = _table_text_blob(t2)

            t1_has_assets = any(term in t1_blob for term in asset_terms)
            t2_has_eq_liab = any(term in t2_blob for term in equity_liability_terms)
            t1_has_eq_liab = any(term in t1_blob for term in equity_liability_terms)
            t2_has_assets = any(term in t2_blob for term in asset_terms)

            # t1 = assets only, t2 = equity+liabilities only
            if t1_has_assets and not t1_has_eq_liab and t2_has_eq_liab and not t2_has_assets:
                first, second = (t1, t2) if t1["page"] <= t2["page"] else (t2, t1)
                return _merge_tables(first, second)
            # Reversed order
            if t2_has_assets and not t2_has_eq_liab and t1_has_eq_liab and not t1_has_assets:
                first, second = (t2, t1) if t2["page"] <= t1["page"] else (t1, t2)
                return _merge_tables(first, second)

    return None


def _merge_tables(t1: dict, t2: dict) -> dict:
    """Merge two tables by appending rows from t2 into t1."""
    logger.info("Merging balance sheet tables from pages %d and %d", t1["page"], t2["page"])
    return {
        "page": t1["page"],
        "table_index": t1["table_index"],
        "headers": t1["headers"],
        "rows": t1["rows"] + t2["rows"],
        "raw_text_above_table": t1.get("raw_text_above_table", ""),
    }


# ── Field mapping ─────────────────────────────────────────────────────────────

def _match_label(label: str, field_definitions: dict) -> tuple[str, str, str] | None:
    """
    Try to match a row label against the field definitions.

    Returns (field_key, matched_term, match_type) or None.
    Match priority: exact > starts_with > contains.
    """
    norm = _normalize(label)

    # Exact match
    for field_key, defn in field_definitions.items():
        for term in defn["swedish_terms"]:
            if _normalize(term) == norm:
                return (field_key, term, "exact")

    # Starts-with match (handles "Nettoomsättning *" footnote markers)
    for field_key, defn in field_definitions.items():
        for term in defn["swedish_terms"]:
            nt = _normalize(term)
            if norm.startswith(nt) and len(norm) - len(nt) <= 5:
                return (field_key, term, "starts_with")

    # Contains match (for abbreviated terms)
    for field_key, defn in field_definitions.items():
        for term in defn["swedish_terms"]:
            nt = _normalize(term)
            if len(nt) >= 6 and nt in norm:
                return (field_key, term, "contains")

    return None


def _confidence_score(match_type: str, clean_number: bool) -> int:
    """Calculate confidence score based on match quality and number cleanliness."""
    base = {"exact": 95, "starts_with": 85, "contains": 70}.get(match_type, 50)
    if not clean_number:
        base -= 15
    return max(0, min(100, base))


def map_table_to_fields(
    table: dict,
    field_definitions: dict,
    category: str,
    year_info: dict,
) -> tuple[list[dict], list[dict]]:
    """
    Map rows in a table to financial field definitions.

    Returns (mapped_fields, unmapped_rows).
    """
    target_col = year_info.get("target_year_column")
    if target_col is None:
        logger.warning("Could not determine target year column, skipping table")
        return [], []

    mapped: list[dict] = []
    unmapped: list[dict] = []
    seen_keys: set[str] = set()

    for row in table.get("rows", []):
        if not row:
            continue

        # First cell is the label
        label = str(row[0] or "").strip()
        if not label:
            continue

        match = _match_label(label, field_definitions)
        if match is None:
            # Log unmapped row with its value
            value_text = str(row[target_col]) if target_col < len(row) and row[target_col] else ""
            if value_text and parse_swedish_number(value_text) is not None:
                unmapped.append({
                    "page": table["page"],
                    "text": label,
                    "value": value_text,
                })
            continue

        field_key, matched_term, match_type = match

        # Skip duplicates (first match wins)
        if field_key in seen_keys:
            continue
        seen_keys.add(field_key)

        # Extract numeric value from target year column
        if target_col >= len(row):
            continue
        raw_value = str(row[target_col] or "").strip()
        parsed = parse_swedish_number(raw_value)
        if parsed is None:
            continue

        clean_number = bool(raw_value and not re.search(r"[?*#]", raw_value))
        confidence = _confidence_score(match_type, clean_number)

        mapped.append({
            "field_key": field_key,
            "field_category": category,
            "value": parsed,
            "confidence": confidence,
            "source_page": table["page"],
            "matched_term": matched_term,
            "match_type": match_type,
            "raw_text": label,
        })
        logger.debug(
            "Mapped: %s → %s = %s (confidence=%d, match=%s)",
            label, field_key, parsed, confidence, match_type,
        )

    return mapped, unmapped


# ── PDF table extraction with pdfplumber ──────────────────────────────────────

def extract_tables_from_pdf(pdf_path: str) -> tuple[list[dict], str]:
    """
    Extract all tables from all pages of a PDF using pdfplumber.

    Returns (tables, full_pdf_text).
    Each table dict has: page, table_index, headers, rows, raw_text_above_table.
    """
    tables: list[dict] = []
    full_text_parts: list[str] = []

    with pdfplumber.open(pdf_path) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            page_text = page.extract_text() or ""
            full_text_parts.append(page_text)

            page_tables = page.extract_tables() or []
            for table_idx, raw_table in enumerate(page_tables):
                if not raw_table or len(raw_table) < 2:
                    continue

                # First row is typically headers
                headers = [str(c).strip() if c else "" for c in raw_table[0]]
                rows = []
                for raw_row in raw_table[1:]:
                    rows.append([str(c).strip() if c else "" for c in raw_row])

                # Extract text above the table for context (table title detection)
                raw_text_above = _extract_text_above_table(page, raw_table, page_text)

                tables.append({
                    "page": page_num,
                    "table_index": table_idx,
                    "headers": headers,
                    "rows": rows,
                    "raw_text_above_table": raw_text_above,
                })

    full_text = "\n".join(full_text_parts)
    logger.info("Extracted %d tables from %d pages", len(tables), len(full_text_parts))
    return tables, full_text


def _extract_text_above_table(page, raw_table, page_text: str) -> str:
    """
    Get text that appears above a table on the page.

    Uses a heuristic: split page text by lines, find lines that don't
    appear to be part of the table, and take the last few before the first
    table row content appears.
    """
    if not raw_table or not raw_table[0]:
        return ""

    # Find a distinctive cell from the first row of the table
    first_cells = [str(c).strip() for c in raw_table[0] if c and str(c).strip()]
    if not first_cells:
        return ""

    marker = first_cells[0]
    lines = page_text.split("\n")

    # Find the line that contains the first table cell
    marker_line_idx = None
    for i, line in enumerate(lines):
        if marker in line:
            marker_line_idx = i
            break

    if marker_line_idx is None or marker_line_idx == 0:
        return ""

    # Take up to 5 lines before the table
    start = max(0, marker_line_idx - 5)
    above_lines = lines[start:marker_line_idx]
    return "\n".join(above_lines).strip()


# ── Main orchestrator ─────────────────────────────────────────────────────────

class ExtractionService:
    """Extracts financial data from Swedish annual report PDFs using pdfplumber."""

    async def extract_financial_data(self, pdf_path: str, fiscal_year: int) -> dict:
        """
        Run the full extraction pipeline on one PDF.

        Returns a structured result with all mapped fields, unmapped rows,
        warnings, and metadata.
        """
        warnings: list[str] = []

        # 1. Extract all tables
        tables, full_text = extract_tables_from_pdf(pdf_path)
        if not tables:
            return {
                "success": False,
                "fiscal_year": fiscal_year,
                "unit_multiplier": 1,
                "fields": [],
                "unmapped_rows": [],
                "warnings": ["No tables found in PDF"],
                "tables_found": 0,
                "income_statement_found": False,
                "balance_sheet_found": False,
            }

        # 2. Detect unit multiplier
        multiplier = detect_unit_multiplier(tables, full_text)

        # 3. Identify financial tables
        identified = identify_financial_tables(tables)
        is_table = identified["income_statement"]
        bs_table = identified["balance_sheet"]

        if is_table is None:
            warnings.append("Could not identify income statement table")
        if bs_table is None:
            warnings.append("Could not identify balance sheet table")

        all_fields: list[dict] = []
        all_unmapped: list[dict] = []

        # 4 & 5. Map income statement
        if is_table is not None:
            year_info = identify_year_columns(is_table, fiscal_year)
            if year_info["target_year_column"] is None:
                warnings.append(
                    f"Could not find column for fiscal year {fiscal_year} in income statement"
                )
            else:
                mapped, unmapped = map_table_to_fields(
                    is_table, INCOME_STATEMENT_FIELDS, "income_statement", year_info,
                )
                all_fields.extend(mapped)
                all_unmapped.extend(unmapped)

                # Check for missing required fields
                found_keys = {f["field_key"] for f in mapped}
                for key, defn in INCOME_STATEMENT_FIELDS.items():
                    if defn["required"] and key not in found_keys:
                        warnings.append(f"Missing required income statement field: {key} ({defn['description']})")

        # 6. Map balance sheet
        if bs_table is not None:
            year_info = identify_year_columns(bs_table, fiscal_year)
            if year_info["target_year_column"] is None:
                warnings.append(
                    f"Could not find column for fiscal year {fiscal_year} in balance sheet"
                )
            else:
                mapped, unmapped = map_table_to_fields(
                    bs_table, BALANCE_SHEET_FIELDS, "balance_sheet", year_info,
                )
                all_fields.extend(mapped)
                all_unmapped.extend(unmapped)

                # Check for missing required fields
                found_keys = {f["field_key"] for f in mapped}
                for key, defn in BALANCE_SHEET_FIELDS.items():
                    if defn["required"] and key not in found_keys:
                        warnings.append(f"Missing required balance sheet field: {key} ({defn['description']})")

        # 7. Apply unit multiplier
        if multiplier != 1:
            for field in all_fields:
                field["value"] *= multiplier

        success = len(all_fields) > 0

        return {
            "success": success,
            "fiscal_year": fiscal_year,
            "unit_multiplier": multiplier,
            "fields": all_fields,
            "unmapped_rows": all_unmapped,
            "warnings": warnings,
            "tables_found": len(tables),
            "income_statement_found": is_table is not None,
            "balance_sheet_found": bs_table is not None,
        }

    async def save_extraction_results(
        self,
        pdf_id: str,
        company_id: str,
        fiscal_year: int,
        results: dict,
    ) -> None:
        """Save extracted fields to the database."""
        db = await get_db()

        # Clear previous extraction for this PDF
        await db.execute("DELETE FROM extracted_data WHERE pdf_id = ?", (pdf_id,))

        # Insert each field
        for field in results.get("fields", []):
            row_id = f"ext_{uuid.uuid4().hex[:8]}"
            await db.execute(
                """INSERT INTO extracted_data
                   (id, pdf_id, company_id, fiscal_year, field_category,
                    field_key, field_value, unit, confidence_score, source_page)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    row_id,
                    pdf_id,
                    company_id,
                    fiscal_year,
                    field["field_category"],
                    field["field_key"],
                    field["value"],
                    "SEK",
                    field["confidence"],
                    field["source_page"],
                ),
            )

        # Update PDF status
        await db.execute(
            "UPDATE pdfs SET status = 'extracted', tables_detected = ?, updated_at = ? WHERE id = ?",
            (results["tables_found"], datetime.now(timezone.utc).isoformat(), pdf_id),
        )

        # Log the event
        field_count = len(results.get("fields", []))
        warning_count = len(results.get("warnings", []))
        await db.execute(
            """INSERT INTO processing_log (pdf_id, company_id, event_type, message)
               VALUES (?, ?, 'extraction_complete', ?)""",
            (
                pdf_id,
                company_id,
                f"Extracted {field_count} fields with {warning_count} warnings "
                f"(multiplier={results['unit_multiplier']}x)",
            ),
        )

        await db.commit()
        logger.info(
            "Saved %d extracted fields for pdf=%s company=%s",
            field_count, pdf_id, company_id,
        )
