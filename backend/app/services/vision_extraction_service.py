"""
Vision-based table extraction.

Sends PDF page images to Claude vision. Claude LOOKS at the page
and transcribes any financial tables exactly as they appear.

This replaces both the AI interpretation pipeline and the raw
pdfplumber pipeline for table extraction accuracy.
"""

import asyncio
import json
import logging
import uuid

import httpx

from app.core.database import get_db
from app.services.ai_service import AIService, _log_ai_usage

logger = logging.getLogger(__name__)


# Live extraction status — polled by GET /vision-extraction/status
extraction_status: dict = {
    "running": False,
    "current_pdf": None,
    "current_company": None,
    "current_page": 0,
    "total_pages": 0,
    "tables_found": 0,
    "pdfs_completed": 0,
    "total_pdfs": 0,
    "log": [],
    "failed_pages": [],
    "complete": False,
    "results": None,
}

_MAX_LOG = 50


def _update_status(**kwargs):
    extraction_status.update(kwargs)


def _log_status(msg: str, level: str = "info"):
    extraction_status["log"] = (extraction_status["log"] + [{"msg": msg, "level": level}])[-_MAX_LOG:]


# The vision prompt — TRANSCRIBE, don't interpret.
VISION_EXTRACTION_PROMPT = """\
Look at this page from a Swedish annual report (årsredovisning).

If this page contains one or more FINANCIAL TABLES, transcribe each table \
exactly as it appears. Follow these rules strictly:

TRANSCRIPTION RULES:
1. Copy every number EXACTLY as shown. If it says "12 345" write "12 345". \
If it says "-1 234" write "-1 234". If it says "0" write "0". \
Do NOT add thousand separators, remove spaces, convert units, or change \
anything about the numbers.
2. Copy all Swedish text exactly. Do NOT translate. "Nettoomsättning" stays \
"Nettoomsättning", not "Net sales".
3. Keep the row labels exactly as printed. If a row says \
"Övriga rörelseintäkter" that is what you write.
4. If a cell is empty or has a dash, write "" (empty string) or \
"-" exactly as shown.
5. Preserve negative numbers exactly as shown: parentheses (1 234) or \
minus sign -1 234 — whatever the PDF shows.

FOR EACH TABLE ON THE PAGE, provide:
- statement_type: What type of financial statement is this?
  One of: "resultatrakning", "balansrakning", "kassaflodesanalys", \
"forandring_eget_kapital", "nyckeltal", "noter", "flerarsoversikt", "other"
- entity_type: Whose financials?
  One of: "koncern", "moderbolag", "unknown"
  Look at the heading above or near the table. "Koncernens" = koncern. \
"Moderbolagets" or "Moderföretaget" = moderbolag. If no indicator, "unknown".
- table_label: The heading/title of the table as printed in the PDF. \
Example: "Koncernens resultaträkning"
- column_years: What years do the columns represent? E.g., [2024, 2023]
- headers: The column headers as a list of strings.
- rows: Each row as a list of strings. First element = row label, \
rest = values for each year column.
- unit: Always set to null. Do not try to detect or guess units.

RESPOND WITH ONLY a JSON object, no markdown, no backticks, no explanation:
{
  "page_number": <from input>,
  "tables_found": <number of tables on this page>,
  "tables": [
    {
      "statement_type": "...",
      "entity_type": "...",
      "table_label": "...",
      "column_years": [...],
      "headers": ["", "2024", "2023"],
      "rows": [
        ["Nettoomsättning", "12 345", "11 234"],
        ["Kostnad sålda varor", "-8 765", "-7 654"]
      ]
    }
  ]
}

If there is NO financial table on this page, respond with:
{"page_number": <N>, "tables_found": 0, "tables": []}

CRITICAL: The numbers must match the PDF EXACTLY. A human will verify by \
comparing your output with the original PDF side by side. Any discrepancy \
means failure.\
"""

_ai = AIService()


def _uid() -> str:
    return f"vtbl_{uuid.uuid4().hex[:12]}"


class VisionExtractionService:
    """
    Extracts financial tables from PDFs by sending page images
    to Claude's vision capability.
    """

    def _parse_json_response(
        self, text: str, page_num: int, pdf_filename: str, company_name: str,
    ) -> tuple[dict, bool]:
        """
        Parse JSON from Claude's response, handling trailing text and
        minor malformation.

        Returns (result_dict, parsed_successfully).
        """
        log_prefix = f"[{company_name} | {pdf_filename}]"
        fallback = {"page_number": page_num, "tables_found": 0, "tables": []}

        text = text.strip()

        # Remove markdown code fences
        if text.startswith("```"):
            first_nl = text.find("\n")
            if first_nl != -1:
                text = text[first_nl + 1:]
            else:
                text = text[3:]
        if text.endswith("```"):
            text = text[:-3]
        text = text.strip()

        # Fast path: try direct parse
        try:
            return json.loads(text), True
        except json.JSONDecodeError:
            pass

        # Find the first '{' and its matching '}', respecting string literals
        start = text.find("{")
        if start == -1:
            logger.error(
                "%s Page %d — ERROR: No JSON object found in response",
                log_prefix, page_num,
            )
            return fallback, False

        depth = 0
        in_string = False
        escape = False
        end = -1

        for i in range(start, len(text)):
            ch = text[i]
            if escape:
                escape = False
                continue
            if ch == '\\' and in_string:
                escape = True
                continue
            if ch == '"':
                in_string = not in_string
                continue
            if in_string:
                continue
            if ch == '{':
                depth += 1
            elif ch == '}':
                depth -= 1
                if depth == 0:
                    end = i
                    break

        if end == -1:
            logger.error(
                "%s Page %d — ERROR: Could not find matching brace in response",
                log_prefix, page_num,
            )
            return fallback, False

        try:
            return json.loads(text[start:end + 1]), True
        except json.JSONDecodeError as e:
            logger.error(
                "%s Page %d — ERROR: Failed to parse JSON: %s",
                log_prefix, page_num, e,
            )
            return fallback, False

    async def extract_pdf(self, pdf_id: str) -> dict:
        """Full extraction pipeline for one PDF."""
        from app.services.pdf_to_images import pdf_to_page_images

        db = await get_db()

        # Load PDF record
        pdf = await db.fetch_one(
            "SELECT p.id, p.file_path, p.filename, p.company_id, p.fiscal_year, "
            "c.name AS company_name "
            "FROM pdfs p JOIN companies c ON p.company_id = c.id "
            "WHERE p.id = ?",
            (pdf_id,),
        )
        if not pdf:
            raise ValueError(f"PDF not found: {pdf_id}")

        pdf_path = pdf["file_path"]
        pdf_filename = pdf["filename"]
        company_name = pdf["company_name"]
        company_id = pdf["company_id"]
        fiscal_year = pdf["fiscal_year"]
        log_prefix = f"[{company_name} | {pdf_filename}]"

        logger.info("%s Starting vision extraction", log_prefix)
        _update_status(current_pdf=pdf_filename, current_company=company_name)
        _log_status(f"Starting: {pdf_filename} ({company_name})")

        # Step 1: Convert financial pages to images
        page_images = pdf_to_page_images(pdf_path, dpi=200, financial_pages_only=True)

        if not page_images:
            logger.info(
                "%s No financial pages detected by text scan, trying all pages",
                log_prefix,
            )
            page_images = pdf_to_page_images(pdf_path, dpi=200, financial_pages_only=False)

        if not page_images:
            return {
                "pdf_id": pdf_id,
                "company": company_name,
                "filename": pdf_filename,
                "pages_processed": 0,
                "table_count": 0,
                "tables": [],
                "total_pages_processed": 0,
                "total_pages_failed": 0,
                "failed_pages": [],
            }

        total_pages = len(page_images)
        logger.info("%s Processing %d pages", log_prefix, total_pages)
        _update_status(total_pages=total_pages, current_page=0)

        # Step 2: Send each page to Claude vision
        all_tables = []
        failed_pages = []

        for i, page_info in enumerate(page_images):
            page_num = page_info["page_number"]
            _update_status(current_page=i + 1)

            try:
                result = await self._extract_page(
                    page_info, company_name, pdf_id, pdf_filename, total_pages,
                )

                if result and result.get("tables_found", 0) > 0:
                    for table in result["tables"]:
                        table["page_number"] = page_num
                        all_tables.append(table)
                    tables_so_far = extraction_status["tables_found"] + result["tables_found"]
                    _update_status(tables_found=tables_so_far)
                    _log_status(f"Page {page_num}/{total_pages} — {result['tables_found']} table(s)")
                    logger.info(
                        "%s Page %d/%d — Found %d table(s)",
                        log_prefix, page_num, total_pages, result["tables_found"],
                    )
                else:
                    _log_status(f"Page {page_num}/{total_pages} — no tables")
                    logger.info(
                        "%s Page %d/%d — No tables",
                        log_prefix, page_num, total_pages,
                    )

            except Exception as e:
                logger.error(
                    "%s Page %d/%d — ERROR: %s",
                    log_prefix, page_num, total_pages, e,
                )
                failed_pages.append({
                    "pdf": pdf_filename, "page": page_num, "error": str(e),
                })
                _log_status(f"Page {page_num}/{total_pages} — ERROR: {e}", level="error")
                continue

            # Brief delay between pages to respect rate limits
            if i + 1 < total_pages:
                await asyncio.sleep(1)

        # Step 3: Save to database
        saved_count = await self._save_tables(
            pdf_id=pdf_id,
            company_id=company_id,
            company_name=company_name,
            fiscal_year=fiscal_year,
            tables=all_tables,
        )

        logger.info(
            "%s Extraction complete — %d tables saved from %d pages (%d failed)",
            log_prefix, saved_count, total_pages, len(failed_pages),
        )

        return {
            "pdf_id": pdf_id,
            "company": company_name,
            "filename": pdf_filename,
            "pages_processed": total_pages,
            "table_count": saved_count,
            "tables": all_tables,
            "total_pages_processed": total_pages,
            "total_pages_failed": len(failed_pages),
            "failed_pages": failed_pages,
        }

    async def _extract_page(
        self,
        page_info: dict,
        company_name: str,
        pdf_id: str | None = None,
        pdf_filename: str = "",
        total_pages: int = 0,
    ) -> dict:
        """Send one page image to Claude and get table data back."""
        import time

        page_num = page_info["page_number"]
        image_b64 = page_info["image_base64"]
        text_hint = page_info.get("text_hint", "")
        log_prefix = f"[{company_name} | {pdf_filename}]"

        user_content = f"Page {page_num} of annual report for: {company_name}"
        if text_hint:
            user_content += f"\n(Text hint from this page: {text_hint[:150]})"

        # Safety check: reject images that exceed Claude's 5 MB limit
        image_bytes = len(image_b64) * 3 // 4  # Approximate decoded size
        if image_bytes > 5_000_000:
            error_msg = f"image exceeds 5 MB ({image_bytes} bytes)"
            logger.error(
                "%s Page %d/%d — ERROR: %s",
                log_prefix, page_num, total_pages, error_msg,
            )
            return {"page_number": page_num, "tables_found": 0, "tables": []}

        start = time.monotonic()

        try:
            response = await _ai.call_ai_with_image(
                system_prompt=VISION_EXTRACTION_PROMPT,
                user_text=user_content,
                image_base64=image_b64,
                image_media_type="image/png",
                max_tokens=8000,
                temperature=0.0,
            )

            elapsed = time.monotonic() - start
            await _log_ai_usage(
                pdf_id, "vision_extraction", "claude-opus-4-6",
                None, None, elapsed, True,
            )

            # Parse JSON response using forgiving parser
            result, parsed_ok = self._parse_json_response(
                response, page_num, pdf_filename, company_name,
            )

            # Retry once on parse failure if response was substantial
            if not parsed_ok and response and len(response.strip()) > 50:
                logger.info(
                    "%s Page %d/%d — Retrying (JSON parse failed on non-empty response)",
                    log_prefix, page_num, total_pages,
                )
                retry_start = time.monotonic()
                try:
                    retry_response = await _ai.call_ai_with_image(
                        system_prompt=VISION_EXTRACTION_PROMPT,
                        user_text=user_content,
                        image_base64=image_b64,
                        image_media_type="image/png",
                        max_tokens=8000,
                        temperature=0.0,
                    )
                    retry_elapsed = time.monotonic() - retry_start
                    await _log_ai_usage(
                        pdf_id, "vision_extraction", "claude-opus-4-6",
                        None, None, retry_elapsed, True,
                    )
                    retry_result, retry_ok = self._parse_json_response(
                        retry_response, page_num, pdf_filename, company_name,
                    )
                    if retry_ok:
                        result = retry_result
                except Exception as retry_err:
                    logger.warning(
                        "%s Page %d/%d — Retry failed: %s",
                        log_prefix, page_num, total_pages, retry_err,
                    )

            return result

        except httpx.TimeoutException:
            elapsed = time.monotonic() - start
            logger.error(
                "%s Page %d/%d — ERROR: API timeout after %.1fs",
                log_prefix, page_num, total_pages, elapsed,
            )
            await _log_ai_usage(
                pdf_id, "vision_extraction", "claude-opus-4-6",
                None, None, elapsed, False, "Timeout",
            )
            return {"page_number": page_num, "tables_found": 0, "tables": []}

        except Exception as e:
            elapsed = time.monotonic() - start
            await _log_ai_usage(
                pdf_id, "vision_extraction", "claude-opus-4-6",
                None, None, elapsed, False, str(e),
            )
            raise

    async def _save_tables(
        self,
        pdf_id: str,
        company_id: str,
        company_name: str,
        fiscal_year: int | None,
        tables: list[dict],
    ) -> int:
        """Save vision-extracted tables to the raw_tables database table."""
        db = await get_db()

        # Clear previous extraction for this PDF
        await db.execute("DELETE FROM raw_tables WHERE pdf_id = ?", (pdf_id,))

        saved = 0
        for i, table in enumerate(tables):
            table_id = _uid()

            column_years = table.get("column_years", [])
            detected_year = fiscal_year
            if not detected_year and column_years:
                detected_year = max(column_years)

            headers = table.get("headers", [])
            rows = table.get("rows", [])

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
                    table.get("page_number", 0),
                    i,
                    table.get("statement_type", "other"),
                    table.get("entity_type", "unknown"),
                    table.get("table_label", ""),
                    95,  # Vision extraction is high confidence
                    json.dumps(headers, ensure_ascii=False),
                    json.dumps(rows, ensure_ascii=False),
                    "",  # No context_text needed — Claude saw the whole page
                    json.dumps(column_years),
                    len(rows),
                    len(headers),
                    None,  # unit — always null, do not detect
                ),
            )
            saved += 1

        await db.commit()
        logger.info("Saved %d vision tables for pdf=%s", saved, pdf_id)
        return saved

    async def run_pipeline(
        self,
        pdf_ids: list[str] | None = None,
        company_ids: list[str] | None = None,
    ) -> dict:
        """Run vision extraction on multiple PDFs."""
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

        # Load PDF info for logging
        pdf_info = {}
        for pid in all_pdf_ids:
            row = await db.fetch_one(
                "SELECT p.filename, c.name AS company_name "
                "FROM pdfs p JOIN companies c ON p.company_id = c.id "
                "WHERE p.id = ?",
                (pid,),
            )
            if row:
                pdf_info[pid] = row

        total = len(all_pdf_ids)

        # Reset live status
        _update_status(
            running=True, complete=False, results=None,
            total_pdfs=total, pdfs_completed=0,
            tables_found=0, current_pdf=None, current_company=None,
            current_page=0, total_pages=0,
            failed_pages=[], log=[],
        )
        _log_status(f"Starting extraction pipeline — {total} PDF(s)")

        results = {
            "total": total,
            "success": 0,
            "failed": 0,
            "no_tables": 0,
            "total_tables": 0,
            "total_pages_failed": 0,
            "failed_pages": [],
            "details": [],
        }

        for i, pid in enumerate(all_pdf_ids):
            info = pdf_info.get(pid)
            fname = info["filename"] if info else pid
            cname = info["company_name"] if info else "Unknown"

            try:
                logger.info(
                    "[%d/%d] Starting: %s (%s)", i + 1, total, fname, cname,
                )
                result = await self.extract_pdf(pid)

                pages_failed = result.get("total_pages_failed", 0)
                logger.info(
                    "[%d/%d] Complete: %s — %d tables from %d pages (%d pages failed)",
                    i + 1, total, fname,
                    result["table_count"], result["pages_processed"], pages_failed,
                )

                if result["table_count"] == 0:
                    results["no_tables"] += 1
                else:
                    results["success"] += 1
                    results["total_tables"] += result["table_count"]

                # Aggregate failed pages
                results["total_pages_failed"] += pages_failed
                results["failed_pages"].extend(result.get("failed_pages", []))
                results["details"].append(result)

                _update_status(
                    pdfs_completed=i + 1,
                    failed_pages=results["failed_pages"],
                )
                _log_status(f"Completed [{i+1}/{total}]: {fname} — {result['table_count']} tables")

            except Exception as e:
                results["failed"] += 1
                results["details"].append({"pdf_id": pid, "error": str(e)})
                logger.error("[%d/%d] Failed: %s: %s", i + 1, total, fname, e)
                _update_status(pdfs_completed=i + 1, failed_pages=results["failed_pages"])
                _log_status(f"FAILED [{i+1}/{total}]: {fname} — {e}", level="error")

            # Delay between PDFs
            if i + 1 < total:
                await asyncio.sleep(3)

        logger.info(
            "Pipeline complete: %d/%d PDFs, %d tables extracted, %d pages failed",
            results["success"], total,
            results["total_tables"], results["total_pages_failed"],
        )

        _update_status(
            running=False, complete=True,
            current_pdf=None, current_company=None,
            results=results,
        )
        _log_status(
            f"Pipeline complete — {results['success']}/{total} PDFs, "
            f"{results['total_tables']} tables"
        )

        return results


vision_extraction_service = VisionExtractionService()
