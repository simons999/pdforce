"""
Raw table extraction — faithful PDF tables without AI interpretation.

Two extraction engines:
1. pdfplumber (primary) — default line-based + text strategy fallback
2. Camelot (fallback) — Lattice then Stream mode

Cell values are stored as STRINGS. Never parsed, never converted.
The AI only classifies tables (statement type, entity type) — it never sees numbers.
"""

import asyncio
import json
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path

import openpyxl
import pdfplumber
from openpyxl.styles import Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.core.ai_prompts import (
    TABLE_CLASSIFICATION_SYSTEM_PROMPT,
    build_classification_prompt,
)
from app.core.config import EXPORT_DIR
from app.core.database import get_db
from app.services.ai_service import AIService, _log_ai_usage, _parse_ai_response

logger = logging.getLogger(__name__)

# Try to import Camelot (optional fallback)
try:
    import camelot

    CAMELOT_AVAILABLE = True
except ImportError:
    CAMELOT_AVAILABLE = False
    logger.info("Camelot not available — install with: pip install camelot-py[base]")

_ai = AIService()

# Excel styles
_HEADER_FONT = Font(bold=True, size=11)
_META_FILL = PatternFill(start_color="D6E4F0", end_color="D6E4F0", fill_type="solid")
_COMPANY_HEADER_FONT = Font(bold=True, size=12, color="1F4E79")
_COMPANY_HEADER_FILL = PatternFill(
    start_color="BDD7EE", end_color="BDD7EE", fill_type="solid"
)
_TABLE_HEADER_FILL = PatternFill(
    start_color="E2EFDA", end_color="E2EFDA", fill_type="solid"
)
_THIN_BORDER = Border(bottom=Side(style="thin", color="D0D0D0"))

# Financial keywords for text-strategy filtering
_FINANCIAL_INDICATORS = [
    "nettoomsättning",
    "rörelseresultat",
    "resultaträkning",
    "balansräkning",
    "tillgångar",
    "eget kapital",
    "skulder",
    "kassaflöde",
    "tkr",
    "mkr",
    "msek",
    "ksek",
    "summa",
    "årets resultat",
    "omsättningstillgångar",
]


def _uid(prefix: str = "raw") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def _auto_width(ws, max_width: int = 40):
    """Set column widths based on content."""
    for col_cells in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col_cells[0].column)
        for cell in col_cells:
            val = str(cell.value) if cell.value is not None else ""
            max_len = max(max_len, len(val))
        ws.column_dimensions[col_letter].width = min(max_len + 2, max_width)


# ── Table Extraction Engines ─────────────────────────────────────────────────


def extract_tables_pdfplumber(pdf_path: str) -> list[dict]:
    """
    Extract all tables using pdfplumber's default (line-based) detection.

    Uses find_tables() + extract() for better bounding box context extraction.
    """
    tables = []

    with pdfplumber.open(pdf_path) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            page_text = page.extract_text() or ""
            page_tables = page.find_tables()

            for table_idx, table_obj in enumerate(page_tables):
                try:
                    table_data = table_obj.extract()
                    if not table_data or len(table_data) < 2:
                        continue

                    cleaned_rows = [
                        [str(c).strip() if c is not None else "" for c in row]
                        for row in table_data
                    ]

                    headers = cleaned_rows[0]
                    data_rows = cleaned_rows[1:]

                    # If all headers are empty, try the second row
                    if all(h == "" for h in headers) and data_rows:
                        headers = data_rows[0]
                        data_rows = data_rows[1:]

                    # Context: text above the table using bounding box
                    context_text = ""
                    try:
                        table_top = table_obj.bbox[1]
                        if table_top > 20:
                            above = page.crop(
                                (0, max(0, table_top - 200), page.width, table_top)
                            )
                            context_text = (above.extract_text() or "")[-300:]
                    except Exception:
                        context_text = page_text[:300]

                    col_count = max(
                        len(headers),
                        max((len(r) for r in data_rows), default=0),
                    )

                    tables.append(
                        {
                            "page_number": page_num,
                            "table_index": table_idx,
                            "headers": headers,
                            "rows": data_rows,
                            "context_text": context_text.strip(),
                            "row_count": len(data_rows),
                            "col_count": col_count,
                            "extraction_engine": "pdfplumber",
                        }
                    )
                except Exception as e:
                    logger.warning(
                        "Failed to extract table %d on page %d: %s",
                        table_idx,
                        page_num,
                        e,
                    )

    return tables


def extract_tables_pdfplumber_text_strategy(pdf_path: str) -> list[dict]:
    """
    Fallback pdfplumber extraction using text-based strategy.

    Some Swedish annual reports have tables without visible borders.
    Only processes pages with financial keywords to avoid noise.
    """
    tables = []

    table_settings = {
        "vertical_strategy": "text",
        "horizontal_strategy": "text",
        "snap_x_tolerance": 5,
        "snap_y_tolerance": 5,
        "intersection_x_tolerance": 10,
        "intersection_y_tolerance": 10,
    }

    with pdfplumber.open(pdf_path) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            page_text = page.extract_text() or ""
            page_lower = page_text.lower()

            if not any(ind in page_lower for ind in _FINANCIAL_INDICATORS):
                continue

            try:
                page_tables = page.extract_tables(table_settings)

                for table_idx, table_data in enumerate(page_tables):
                    if not table_data or len(table_data) < 2:
                        continue

                    cleaned_rows = [
                        [str(c).strip() if c is not None else "" for c in row]
                        for row in table_data
                    ]

                    headers = cleaned_rows[0]
                    data_rows = cleaned_rows[1:]

                    if all(h == "" for h in headers) and data_rows:
                        headers = data_rows[0]
                        data_rows = data_rows[1:]

                    col_count = max(
                        len(headers),
                        max((len(r) for r in data_rows), default=0),
                    )

                    tables.append(
                        {
                            "page_number": page_num,
                            "table_index": table_idx,
                            "headers": headers,
                            "rows": data_rows,
                            "context_text": page_text[:300].strip(),
                            "row_count": len(data_rows),
                            "col_count": col_count,
                            "extraction_engine": "pdfplumber_text",
                        }
                    )
            except Exception as e:
                logger.warning("Text strategy failed on page %d: %s", page_num, e)

    return tables


def extract_tables_camelot(pdf_path: str) -> list[dict]:
    """
    Fallback extraction using Camelot.

    Tries Lattice mode first (tables with borders), then Stream mode.
    """
    if not CAMELOT_AVAILABLE:
        return []

    tables = []

    # Try Lattice mode first
    try:
        lattice_tables = camelot.read_pdf(
            pdf_path, pages="all", flavor="lattice", strip_text="\n"
        )
        for i, table in enumerate(lattice_tables):
            if table.shape[0] < 2:
                continue
            df = table.df
            headers = [str(c).strip() for c in df.iloc[0].tolist()]
            rows = [
                [str(c).strip() for c in row.tolist()]
                for _, row in df.iloc[1:].iterrows()
            ]
            tables.append(
                {
                    "page_number": table.page,
                    "table_index": i,
                    "headers": headers,
                    "rows": rows,
                    "context_text": "",
                    "row_count": len(rows),
                    "col_count": len(headers),
                    "extraction_engine": "camelot_lattice",
                }
            )
    except Exception as e:
        logger.warning("Camelot Lattice failed: %s", e)

    # If Lattice found nothing, try Stream
    if not tables:
        try:
            stream_tables = camelot.read_pdf(
                pdf_path, pages="all", flavor="stream", strip_text="\n"
            )
            for i, table in enumerate(stream_tables):
                if table.shape[0] < 2:
                    continue
                df = table.df
                headers = [str(c).strip() for c in df.iloc[0].tolist()]
                rows = [
                    [str(c).strip() for c in row.tolist()]
                    for _, row in df.iloc[1:].iterrows()
                ]
                tables.append(
                    {
                        "page_number": table.page,
                        "table_index": i,
                        "headers": headers,
                        "rows": rows,
                        "context_text": "",
                        "row_count": len(rows),
                        "col_count": len(headers),
                        "extraction_engine": "camelot_stream",
                    }
                )
        except Exception as e:
            logger.warning("Camelot Stream failed: %s", e)

    return tables


def extract_all_tables(pdf_path: str) -> list[dict]:
    """
    Main extraction function. Tries engines in order:

    1. pdfplumber default (line-based detection)
    2. pdfplumber text strategy (for borderless tables) — if < 3 found
    3. Camelot Lattice then Stream — if still < 3 found

    Returns the best result (most tables).
    """
    # Engine 1
    tables = extract_tables_pdfplumber(pdf_path)
    logger.info("pdfplumber (default): found %d tables", len(tables))

    if len(tables) >= 3:
        return tables

    # Engine 2
    text_tables = extract_tables_pdfplumber_text_strategy(pdf_path)
    logger.info("pdfplumber (text strategy): found %d tables", len(text_tables))

    if len(text_tables) > len(tables):
        tables = text_tables

    if len(tables) >= 3:
        return tables

    # Engine 3
    camelot_tables = extract_tables_camelot(pdf_path)
    logger.info("Camelot: found %d tables", len(camelot_tables))

    if len(camelot_tables) > len(tables):
        tables = camelot_tables

    if not tables:
        logger.warning("No tables found in %s with any engine", pdf_path)

    return tables


# ── Raw Extraction Service ───────────────────────────────────────────────────


class RawExtractionService:
    """Extract raw tables from PDFs and classify them with light AI."""

    async def extract_and_classify(self, pdf_id: str) -> dict:
        """
        Full pipeline for one PDF:
        1. Load PDF path from DB
        2. OCR if scanned
        3. Extract tables (pdfplumber → text strategy → Camelot)
        4. Classify with AI (Opus, never sees numbers)
        5. Save to raw_tables
        """
        db = await get_db()

        # Load PDF info
        pdf = await db.fetch_one(
            "SELECT p.id, p.file_path, p.filename, p.company_id, p.fiscal_year, "
            "c.name AS company_name "
            "FROM pdfs p JOIN companies c ON p.company_id = c.id "
            "WHERE p.id = ?",
            (pdf_id,),
        )
        if not pdf:
            raise ValueError(f"PDF {pdf_id} not found")

        pdf_path = pdf["file_path"]
        company_id = pdf["company_id"]
        fiscal_year = pdf["fiscal_year"]
        company_name = pdf["company_name"]

        # Step 0: OCR if scanned
        from app.services.ocr_service import ensure_searchable

        searchable_path = ensure_searchable(pdf_path)
        if searchable_path != pdf_path:
            await self._log(
                db,
                pdf_id,
                company_id,
                "ocr_completed",
                f"Created OCR version: {searchable_path}",
            )

        # Step 1: Extract tables
        tables = extract_all_tables(searchable_path)

        if not tables:
            await self._log(
                db,
                pdf_id,
                company_id,
                "no_tables_found",
                f"No tables found in {pdf['filename']} with any extraction engine",
            )
            await db.commit()
            return {"pdf_id": pdf_id, "table_count": 0, "tables": []}

        await self._log(
            db,
            pdf_id,
            company_id,
            "tables_extracted",
            f"Found {len(tables)} tables via {tables[0].get('extraction_engine', '?')}",
        )

        # Step 2: Classify with AI (Opus, zero temperature)
        classifications = await self._classify_tables(tables, company_name, pdf_id)

        # Step 3: Save to database
        saved = await self._save_raw_tables(
            pdf_id, company_id, fiscal_year, tables, classifications
        )

        await self._log(
            db,
            pdf_id,
            company_id,
            "raw_extraction_complete",
            f"Saved {len(saved)} classified tables",
        )
        await db.commit()

        return {"pdf_id": pdf_id, "table_count": len(saved), "tables": saved}

    async def run_pipeline(
        self,
        pdf_ids: list[str] | None = None,
        company_ids: list[str] | None = None,
    ) -> dict:
        """
        Run raw extraction on multiple PDFs with rate-limit delay.

        Returns summary: {total, success, failed, no_tables, details}.
        """
        db = await get_db()

        # Resolve PDFs
        if pdf_ids:
            all_pdf_ids = pdf_ids
        elif company_ids:
            placeholders = ", ".join("?" for _ in company_ids)
            rows = await db.fetch_all(
                f"SELECT id FROM pdfs WHERE company_id IN ({placeholders})",
                tuple(company_ids),
            )
            all_pdf_ids = [r["id"] for r in rows]
        else:
            rows = await db.fetch_all("SELECT id FROM pdfs")
            all_pdf_ids = [r["id"] for r in rows]

        total = len(all_pdf_ids)
        results = {
            "total": total,
            "success": 0,
            "failed": 0,
            "no_tables": 0,
            "details": [],
        }

        for i, pid in enumerate(all_pdf_ids):
            try:
                result = await self.extract_and_classify(pid)
                if result["table_count"] == 0:
                    results["no_tables"] += 1
                else:
                    results["success"] += 1
                results["details"].append(result)
            except Exception as e:
                results["failed"] += 1
                results["details"].append({"pdf_id": pid, "error": str(e)})
                logger.error("Raw extraction failed for %s: %s", pid, e)

            # Rate-limit delay between PDFs
            if i + 1 < total:
                await asyncio.sleep(2)

        return results

    async def _classify_tables(
        self,
        tables: list[dict],
        company_name: str,
        pdf_id: str | None = None,
    ) -> list[dict]:
        """
        Call AI (Opus) to classify tables. Never sends numeric values.

        Falls back to empty classifications if AI is unavailable.
        """
        if not tables:
            return []

        user_prompt = build_classification_prompt(tables, company_name)

        import time

        start = time.monotonic()

        try:
            # Ensure proxy is available
            if _ai._available is None:
                await _ai._check_proxy()
            if not _ai._available:
                logger.warning("AI proxy not available, skipping classification")
                return []

            _model = "claude-opus-4-6"
            _, delay = await _ai._get_config()

            text, in_tok, out_tok = await _ai._call_proxy(
                TABLE_CLASSIFICATION_SYSTEM_PROMPT,
                user_prompt,
                model=_model,
                max_tokens=4000,
                temperature=0.0,
            )

            elapsed = time.monotonic() - start
            await _log_ai_usage(
                pdf_id,
                "raw_classification",
                _model,
                in_tok,
                out_tok,
                elapsed,
                True,
            )
            logger.info(
                "Classification done (%.1fs, in=%s out=%s)", elapsed, in_tok, out_tok
            )

            parsed = _parse_ai_response(text)

            if delay > 0:
                await asyncio.sleep(delay)

            # Handle response: should be a list
            if isinstance(parsed, list):
                return parsed
            if isinstance(parsed, dict):
                for key in ("tables", "classifications", "results"):
                    if key in parsed and isinstance(parsed[key], list):
                        return parsed[key]
                if "statement_type" in parsed:
                    return [parsed]

            logger.warning(
                "AI classification returned unexpected format: %s", type(parsed)
            )
            return []

        except Exception as exc:
            elapsed = time.monotonic() - start
            logger.error("AI classification failed (%.1fs): %s", elapsed, exc)
            await _log_ai_usage(
                pdf_id,
                "raw_classification",
                "unknown",
                None,
                None,
                elapsed,
                False,
                str(exc),
            )
            return []

    async def _save_raw_tables(
        self,
        pdf_id: str,
        company_id: str,
        fiscal_year: int | None,
        tables: list[dict],
        classifications: list[dict],
    ) -> list[dict]:
        """
        Merge pdfplumber data + AI classifications → INSERT into raw_tables.

        Values stored as JSON strings — NEVER parsed to numbers.
        """
        db = await get_db()

        # Clear previous raw tables for this PDF
        await db.execute("DELETE FROM raw_tables WHERE pdf_id = ?", (pdf_id,))

        # Build classification lookup by table_index
        class_map: dict[int, dict] = {}
        for i, c in enumerate(classifications):
            idx = c.get("table_index", i)
            class_map[idx] = c

        saved = []
        for i, t in enumerate(tables):
            cls = class_map.get(i, {})

            table_id = _uid("rtbl")
            column_years = cls.get("column_years")
            column_years_json = json.dumps(column_years) if column_years else None

            # Detect fiscal_year from column_years if not set
            detected_year = fiscal_year
            if not detected_year and column_years:
                detected_year = max(column_years)

            headers = t.get("headers", [])
            rows = t.get("rows", [])

            await db.execute(
                """INSERT INTO raw_tables
                   (id, pdf_id, company_id, fiscal_year, page_number, table_index,
                    statement_type, entity_type, table_label, classification_confidence,
                    headers_json, rows_json, context_text, column_years,
                    row_count, col_count, unit_detected)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    table_id,
                    pdf_id,
                    company_id,
                    detected_year,
                    t.get("page_number", 0),
                    i,
                    cls.get("statement_type", "unclassified"),
                    cls.get("entity_type", "unknown"),
                    cls.get("table_label"),
                    cls.get("confidence", 0),
                    json.dumps(headers, ensure_ascii=False),
                    json.dumps(rows, ensure_ascii=False),
                    t.get("context_text", ""),
                    column_years_json,
                    len(rows),
                    len(headers),
                    cls.get("unit_detected"),
                ),
            )

            saved.append(
                {
                    "id": table_id,
                    "pdf_id": pdf_id,
                    "page_number": t.get("page_number", 0),
                    "table_index": i,
                    "statement_type": cls.get("statement_type", "unclassified"),
                    "entity_type": cls.get("entity_type", "unknown"),
                    "table_label": cls.get("table_label"),
                    "confidence": cls.get("confidence", 0),
                    "row_count": len(rows),
                    "col_count": len(headers),
                    "column_years": column_years,
                    "unit_detected": cls.get("unit_detected"),
                    "extraction_engine": t.get("extraction_engine", ""),
                }
            )

        await db.commit()
        logger.info("Saved %d raw tables for pdf=%s", len(saved), pdf_id)
        return saved

    async def export_to_excel(
        self,
        company_ids: list[str] | None = None,
        entity_filter: str | None = None,
    ) -> Path:
        """
        Export raw tables to an Excel workbook.

        Sheets organized by (entity_type, statement_type).
        Values are pdfplumber's raw output — never touched by AI.
        """
        db = await get_db()

        # Build query
        conditions = []
        params: list = []

        if company_ids:
            placeholders = ", ".join("?" for _ in company_ids)
            conditions.append(f"rt.company_id IN ({placeholders})")
            params.extend(company_ids)

        if entity_filter and entity_filter != "all":
            conditions.append("rt.entity_type = ?")
            params.append(entity_filter)

        where = f"WHERE {' AND '.join(conditions)}" if conditions else ""

        rows = await db.fetch_all(
            f"""SELECT rt.*, c.name AS company_name
                FROM raw_tables rt
                JOIN companies c ON rt.company_id = c.id
                {where}
                ORDER BY c.name, rt.fiscal_year, rt.page_number, rt.table_index""",
            tuple(params),
        )

        if not rows:
            raise ValueError("No raw tables found matching the criteria")

        # Group tables by (entity_type, statement_type)
        grouped: dict[tuple[str, str], list[dict]] = {}
        all_tables: list[dict] = []

        for r in rows:
            row_dict = dict(r)
            all_tables.append(row_dict)
            key = (row_dict["entity_type"], row_dict["statement_type"])
            grouped.setdefault(key, []).append(row_dict)

        # Create workbook
        wb = openpyxl.Workbook()
        wb.remove(wb.active)

        # Index sheet
        self._create_index_sheet(wb, all_tables)

        # One sheet per (entity_type, statement_type) combo
        _ENTITY_LABELS = {
            "koncern": "Koncern",
            "moderbolag": "Moderbolag",
            "unknown": "Företag",
        }
        _TYPE_LABELS = {
            "resultatrakning": "Resultaträkning",
            "balansrakning_tillgangar": "BR Tillgångar",
            "balansrakning_eget_kapital_skulder": "BR EK & Skulder",
            "balansrakning_full": "Balansräkning",
            "kassaflodesanalys": "Kassaflödesanalys",
            "forandring_eget_kapital": "Förändring EK",
            "nyckeltal": "Nyckeltal",
            "noter": "Noter",
            "flerarsoversikt": "Flerårsöversikt",
            "other": "Övrigt",
            "unclassified": "Oklassificerad",
            # Legacy names (in case DB has old data)
            "income_statement": "Resultaträkning",
            "balance_sheet": "Balansräkning",
            "cashflow_statement": "Kassaflöde",
            "equity_changes": "Eget Kapital",
            "key_ratios": "Nyckeltal",
        }

        for (entity, stmt_type), group_tables in sorted(grouped.items()):
            entity_label = _ENTITY_LABELS.get(entity, entity)
            type_label = _TYPE_LABELS.get(stmt_type, stmt_type)
            sheet_name = f"{entity_label} - {type_label}"[:31]
            self._create_statement_sheet(wb, sheet_name, group_tables)

        # Save
        export_dir = EXPORT_DIR / "raw_exports"
        export_dir.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        filename = f"raw_tables_{timestamp}.xlsx"
        path = export_dir / filename
        wb.save(str(path))

        logger.info(
            "Raw export: %d tables across %d sheets -> %s",
            len(all_tables),
            len(grouped),
            path,
        )
        return path

    # ── Excel sheet builders ─────────────────────────────────────────────────

    def _create_index_sheet(self, wb, tables: list[dict]):
        """Index sheet listing all extracted tables."""
        ws = wb.create_sheet("Index")

        headers = [
            "Company",
            "Year",
            "Page",
            "Table #",
            "Statement Type",
            "Entity Type",
            "Label",
            "Confidence",
            "Rows",
            "Cols",
            "Years Detected",
            "Unit",
        ]
        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=1, column=ci, value=h)
            cell.font = _HEADER_FONT
            cell.fill = _META_FILL
            cell.border = _THIN_BORDER

        for ri, t in enumerate(tables, 2):
            col_years = t.get("column_years")
            if isinstance(col_years, str):
                try:
                    col_years = json.loads(col_years)
                except (json.JSONDecodeError, TypeError):
                    pass

            vals = [
                t.get("company_name", ""),
                t.get("fiscal_year"),
                t.get("page_number"),
                t.get("table_index"),
                t.get("statement_type", ""),
                t.get("entity_type", ""),
                t.get("table_label", ""),
                t.get("classification_confidence", 0),
                t.get("row_count", 0),
                t.get("col_count", 0),
                str(col_years) if col_years else "",
                t.get("unit_detected", ""),
            ]
            for ci, val in enumerate(vals, 1):
                cell = ws.cell(row=ri, column=ci, value=val)
                cell.number_format = "@"

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        _auto_width(ws)

    def _create_statement_sheet(self, wb, sheet_name: str, tables: list[dict]):
        """
        Sheet with raw table data for one (entity, statement_type) combo.

        Each table has a company/year header row, then the raw data as-is.
        """
        ws = wb.create_sheet(sheet_name)
        row = 1

        for t in tables:
            company_name = t.get("company_name", "")
            fiscal_year = t.get("fiscal_year", "")
            unit = t.get("unit_detected", "")
            label = t.get("table_label", "")
            page = t.get("page_number", "")

            # Company header row
            header_text = f"{company_name} — {fiscal_year}"
            if unit:
                header_text += f" ({unit})"
            if label:
                header_text += f" — {label}"
            header_text += f" — Page {page}"

            cell = ws.cell(row=row, column=1, value=header_text)
            cell.font = _COMPANY_HEADER_FONT
            cell.fill = _COMPANY_HEADER_FILL
            row += 1

            # Parse headers and rows from JSON
            try:
                headers = json.loads(t["headers_json"])
            except (json.JSONDecodeError, TypeError):
                headers = []
            try:
                rows_data = json.loads(t["rows_json"])
            except (json.JSONDecodeError, TypeError):
                rows_data = []

            # Write table headers
            for ci, h in enumerate(headers, 1):
                cell = ws.cell(row=row, column=ci, value=h)
                cell.font = _HEADER_FONT
                cell.fill = _TABLE_HEADER_FILL
                cell.border = _THIN_BORDER
            row += 1

            # Write table rows — WRITTEN AS STRINGS (raw output, never parsed)
            for data_row in rows_data:
                for ci, val in enumerate(data_row, 1):
                    cell = ws.cell(row=row, column=ci, value=val)
                    cell.number_format = "@"  # Force text — prevents "12 345" → 12345
                row += 1

            # Blank separator row
            row += 1

        _auto_width(ws)

    # ── Helpers ──────────────────────────────────────────────────────────────

    async def _log(
        self,
        db,
        pdf_id: str,
        company_id: str,
        event_type: str,
        message: str,
    ):
        """Write a processing_log entry."""
        await db.execute(
            """INSERT INTO processing_log (pdf_id, company_id, event_type, message)
               VALUES (?, ?, ?, ?)""",
            (pdf_id, company_id, event_type, message),
        )


raw_extraction_service = RawExtractionService()
