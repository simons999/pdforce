"""
Pipeline orchestrator — processes queued PDFs through extraction, AI verification,
and validation. Manages state machine (idle/running/paused/cancelling) and
broadcasts real-time events via WebSocket.
"""

import asyncio
import json
import logging
import time
import uuid
from datetime import datetime, timezone

from app.core.database import get_db
from app.core.events import (
    AI_VERIFICATION_COMPLETE,
    AUTH_ERROR,
    COMPANY_COMPLETE,
    ERROR,
    EXTRACTION_COMPLETE,
    LOG,
    PDF_STATUS_CHANGE,
    PIPELINE_CANCELLED,
    PIPELINE_COMPLETE,
    PIPELINE_PAUSED,
    PIPELINE_RESUMED,
    PIPELINE_STARTED,
    RETRY_STARTED,
    VALIDATION_RESULT,
    create_event,
)
from app.core.websocket_manager import ws_manager
from app.services.ai_service import AIService
from app.services.extraction_service import ExtractionService, extract_tables_from_pdf
from app.services.knowledge_service import knowledge_service
from app.services.validation_service import ValidationService

logger = logging.getLogger(__name__)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class PipelineService:
    """Orchestrates the full extraction pipeline for all queued PDFs."""

    def __init__(self):
        self.state = "idle"  # idle | running | paused | cancelling
        self.current_pdf_id: str | None = None
        self.current_run_id: str | None = None
        self.should_pause = False
        self.should_cancel = False
        self.started_at: float | None = None
        self._completed = 0
        self._total = 0
        self._passed = 0
        self._failed = 0
        self._manual_review = 0
        self._durations: list[float] = []

        self.extraction_service = ExtractionService()
        self.ai_service = AIService()
        self.validation_service = ValidationService()

    # ── Queue building ────────────────────────────────────────────────────────

    async def queue_pdfs(
        self,
        company_ids: list[str] | None,
        mode: str,
    ) -> int:
        """Mark PDFs as queued and return count. Does NOT start processing."""
        db = await get_db()
        if mode == "retry_failed_only":
            where = "status IN ('failed', 'manual_review')"
        else:
            where = "status IN ('uploaded', 'queued')"

        if company_ids:
            placeholders = ",".join("?" for _ in company_ids)
            where += f" AND company_id IN ({placeholders})"
            params = company_ids
        else:
            params = []

        # Count first
        cursor = await db.execute(
            f"SELECT COUNT(*) FROM pdfs WHERE {where} AND fiscal_year IS NOT NULL",
            params,
        )
        count = (await cursor.fetchone())[0]

        # Set to queued and reset attempt_count for retry mode
        if mode == "retry_failed_only":
            await db.execute(
                f"UPDATE pdfs SET status = 'queued', attempt_count = 0, updated_at = ? "
                f"WHERE {where} AND fiscal_year IS NOT NULL",
                [_now_iso()] + params,
            )
        else:
            await db.execute(
                f"UPDATE pdfs SET status = 'queued', updated_at = ? WHERE {where} AND fiscal_year IS NOT NULL",
                [_now_iso()] + params,
            )
        await db.commit()
        return count

    async def _build_queue(
        self,
        company_ids: list[str] | None,
        mode: str,
    ) -> list[dict]:
        """Fetch the ordered queue of PDFs to process."""
        db = await get_db()
        query = """
            SELECT p.id, p.company_id, p.fiscal_year, p.file_path, p.attempt_count,
                   c.name AS company_name
            FROM pdfs p
            JOIN companies c ON p.company_id = c.id
            WHERE p.status = 'queued' AND p.fiscal_year IS NOT NULL
        """
        params: list = []
        if company_ids:
            placeholders = ",".join("?" for _ in company_ids)
            query += f" AND p.company_id IN ({placeholders})"
            params = list(company_ids)

        query += " ORDER BY c.name, p.fiscal_year"
        cursor = await db.execute(query, params)
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]

    # ── Settings helpers ──────────────────────────────────────────────────────

    async def _get_setting(self, key: str, default: float = 0) -> float:
        db = await get_db()
        cursor = await db.execute("SELECT value FROM settings WHERE key = ?", (key,))
        row = await cursor.fetchone()
        try:
            return float(row["value"]) if row else default
        except (ValueError, TypeError):
            return default

    async def _get_setting_str(self, key: str, default: str = "") -> str:
        db = await get_db()
        cursor = await db.execute("SELECT value FROM settings WHERE key = ?", (key,))
        row = await cursor.fetchone()
        return row["value"] if row else default

    # ── Status helpers ────────────────────────────────────────────────────────

    async def _set_pdf_status(
        self, pdf_id: str, status: str, *, message: str = ""
    ) -> None:
        db = await get_db()
        now = _now_iso()
        extra_sets = "updated_at = ?"
        extra_vals: list = [now]

        if status == "extracting":
            extra_sets += ", processing_started_at = ?"
            extra_vals.append(now)
        elif status in ("passed", "failed", "manual_review"):
            extra_sets += ", processing_completed_at = ?"
            extra_vals.append(now)

        await db.execute(
            f"UPDATE pdfs SET status = ?, {extra_sets} WHERE id = ?",
            [status] + extra_vals + [pdf_id],
        )
        await db.commit()

    async def _log_event(
        self, pdf_id: str | None, company_id: str | None, event_type: str, message: str
    ) -> None:
        try:
            db = await get_db()
            await db.execute(
                "INSERT INTO processing_log (pdf_id, company_id, event_type, message) VALUES (?, ?, ?, ?)",
                (pdf_id, company_id, event_type, message),
            )
            await db.commit()
        except Exception as exc:
            logger.error("Failed to write processing log: %s", exc)

    # ── Company tracking ──────────────────────────────────────────────────────

    async def _get_company_queued_count(self, company_id: str) -> int:
        db = await get_db()
        cursor = await db.execute(
            "SELECT COUNT(*) FROM pdfs WHERE company_id = ? AND status IN ('queued','extracting','extracted','validating','passed','failed','manual_review')",
            (company_id,),
        )
        return (await cursor.fetchone())[0]

    # ── Knowledge base ────────────────────────────────────────────────────────

    async def _apply_knowledge_updates(
        self, ai_result: dict, company_id: str | None = None, fiscal_year: int | None = None
    ) -> None:
        """Persist knowledge_updates from AI response via the knowledge service."""
        updates = ai_result.get("knowledge_updates")
        if not updates:
            return
        try:
            for update in updates:
                utype = update.get("type", "")
                if utype == "term_mapping" and update.get("term") and update.get("maps_to"):
                    await knowledge_service.add_term_mapping(
                        term=update["term"],
                        maps_to=update["maps_to"],
                        category=update.get("category", "income_statement"),
                        note=update.get("note", ""),
                        company_id=company_id,
                    )
                elif utype == "lesson":
                    await knowledge_service.add_lesson(
                        category=update.get("category", "general"),
                        issue=update.get("issue", update.get("content", "")),
                        solution=update.get("solution", update.get("content", "")),
                        company_id=company_id,
                        fiscal_year=fiscal_year,
                    )
                elif utype == "common_error" and update.get("pattern"):
                    await knowledge_service.add_common_error(
                        pattern=update["pattern"],
                        fix=update.get("fix", ""),
                    )
        except Exception as exc:
            logger.error("Failed to update knowledge base: %s", exc)

    # ── Single-PDF processing ─────────────────────────────────────────────────

    async def process_single_pdf(self, pdf_id: str) -> str:
        """Process one PDF through extraction → AI verification → validation."""
        db = await get_db()
        cursor = await db.execute(
            """SELECT p.*, c.name AS company_name
               FROM pdfs p JOIN companies c ON p.company_id = c.id
               WHERE p.id = ?""",
            (pdf_id,),
        )
        pdf_row = await cursor.fetchone()
        if pdf_row is None:
            return "failed"

        company_id = pdf_row["company_id"]
        company_name = pdf_row["company_name"]
        fiscal_year = pdf_row["fiscal_year"]
        file_path = pdf_row["file_path"]

        # ── Step 1: Extracting ────────────────────────────────────────────────
        await self._set_pdf_status(pdf_id, "extracting")
        await ws_manager.broadcast(create_event(PDF_STATUS_CHANGE, {
            "pdf_id": pdf_id, "company_id": company_id,
            "company_name": company_name, "year": fiscal_year,
            "old_status": "queued", "new_status": "extracting",
            "message": "Starting rule-based extraction...",
        }))

        try:
            extraction_results = await self.extraction_service.extract_financial_data(
                file_path, fiscal_year,
            )
        except Exception as exc:
            msg = f"Extraction failed: {exc}"
            logger.error("PDF %s: %s", pdf_id, msg)
            await self._set_pdf_status(pdf_id, "failed")
            await self._log_event(pdf_id, company_id, "extraction_error", msg)
            await ws_manager.broadcast(create_event(ERROR, {
                "pdf_id": pdf_id, "company_name": company_name,
                "year": fiscal_year, "message": msg,
            }))
            return "failed"

        field_count = len(extraction_results.get("fields", []))
        warnings = extraction_results.get("warnings", [])

        if not extraction_results["success"]:
            await self._set_pdf_status(pdf_id, "failed")
            msg = f"No data extracted ({'; '.join(warnings) if warnings else 'no tables found'})"
            await self._log_event(pdf_id, company_id, "extraction_failed", msg)
            await ws_manager.broadcast(create_event(EXTRACTION_COMPLETE, {
                "pdf_id": pdf_id, "company_name": company_name,
                "year": fiscal_year, "fields_extracted": 0,
                "fields_total": 0, "confidence_avg": 0, "warnings": warnings,
            }))
            return "failed"

        avg_conf = (
            sum(f["confidence"] for f in extraction_results["fields"]) / field_count
            if field_count else 0
        )
        await ws_manager.broadcast(create_event(EXTRACTION_COMPLETE, {
            "pdf_id": pdf_id, "company_name": company_name,
            "year": fiscal_year, "fields_extracted": field_count,
            "fields_total": field_count, "confidence_avg": round(avg_conf, 1),
            "warnings": warnings,
        }))
        await self._log_event(
            pdf_id, company_id, "extraction_complete",
            f"Extracted {field_count} fields (avg conf {avg_conf:.0f}%)",
        )

        # ── Step 2: AI verification ──────────────────────────────────────────
        oauth_token = await self._get_setting_str("oauth_token")
        final_fields = extraction_results["fields"]

        if oauth_token:
            try:
                _, full_text = extract_tables_from_pdf(file_path)
                knowledge_base = await knowledge_service.build_knowledge_injection()

                ai_result = await self.ai_service.verify_extraction(
                    extraction_results=extraction_results,
                    raw_pdf_text=full_text,
                    fiscal_year=fiscal_year,
                    company_name=company_name,
                    knowledge_base=knowledge_base,
                    pdf_id=pdf_id,
                )

                if "error" not in ai_result:
                    final_fields = await self.ai_service.merge_results(
                        extraction_results, ai_result,
                    )
                    extraction_results["fields"] = final_fields

                    n_verified = len(ai_result.get("verified_fields", []))
                    n_corrected = len(ai_result.get("corrected_fields", []))
                    n_new = len(ai_result.get("new_fields", []))
                    n_flagged = len(ai_result.get("flagged_fields", []))
                    n_kb = len(ai_result.get("knowledge_updates", []))

                    await ws_manager.broadcast(create_event(AI_VERIFICATION_COMPLETE, {
                        "pdf_id": pdf_id, "verified": n_verified,
                        "corrected": n_corrected, "new_fields": n_new,
                        "flagged": n_flagged, "knowledge_updates": n_kb,
                    }))
                    await self._log_event(
                        pdf_id, company_id, "ai_verification_complete",
                        f"AI: verified={n_verified} corrected={n_corrected} new={n_new} flagged={n_flagged}",
                    )

                    # Persist knowledge updates
                    await self._apply_knowledge_updates(ai_result, company_id, fiscal_year)
                else:
                    error_msg = ai_result["error"]
                    await self._log_event(
                        pdf_id, company_id, "ai_verification_failed", error_msg,
                    )
                    if "Authentication failed" in error_msg:
                        await ws_manager.broadcast(create_event(AUTH_ERROR, {
                            "message": "OAuth token expired. Please refresh your token.",
                        }))
                        # Continue with rule-based results only — don't pause the whole pipeline
            except Exception as exc:
                logger.error("AI verification failed for %s: %s", pdf_id, exc)
                await self._log_event(
                    pdf_id, company_id, "ai_verification_error", str(exc),
                )
        else:
            await ws_manager.broadcast(create_event(LOG, {
                "message": f"AI verification skipped for {company_name} {fiscal_year} — no OAuth token",
                "level": "warning",
            }))

        # ── Step 3: Save extraction results ──────────────────────────────────
        await self.extraction_service.save_extraction_results(
            pdf_id=pdf_id,
            company_id=company_id,
            fiscal_year=fiscal_year,
            results=extraction_results,
        )

        # ── Step 4: Validation ───────────────────────────────────────────────
        await self._set_pdf_status(pdf_id, "validating")
        await ws_manager.broadcast(create_event(PDF_STATUS_CHANGE, {
            "pdf_id": pdf_id, "company_id": company_id,
            "company_name": company_name, "year": fiscal_year,
            "old_status": "extracted", "new_status": "validating",
            "message": "Running validation checks...",
        }))

        try:
            val_result = await self.validation_service.validate_extraction(
                pdf_id, company_id, fiscal_year,
            )
        except Exception as exc:
            logger.error("Validation error for %s: %s", pdf_id, exc)
            val_result = {"passed": False, "checks": [
                {"name": "validation_error", "passed": False, "detail": str(exc)},
            ]}

        await ws_manager.broadcast(create_event(VALIDATION_RESULT, {
            "pdf_id": pdf_id, "company_name": company_name,
            "year": fiscal_year, "passed": val_result["passed"],
            "score": val_result.get("score", 0),
            "checks": val_result["checks"],
        }))
        await self._log_event(
            pdf_id, company_id,
            f"validation_{'passed' if val_result['passed'] else 'failed'}",
            "; ".join(c["detail"] for c in val_result["checks"]),
        )

        if val_result["passed"]:
            await self._set_pdf_status(pdf_id, "passed")
            return "passed"

        # ── Step 5: Retry loop if validation failed ──────────────────────────
        return await self.run_retry_loop(
            pdf_id, company_id, company_name, fiscal_year, file_path, val_result,
        )

    # ── Retry loop ─────────────────────────────────────────────────────────────

    async def _get_current_extraction(self, pdf_id: str) -> dict:
        """Load the current extraction results from DB as the dict merge_results expects."""
        db = await get_db()
        cursor = await db.execute(
            "SELECT field_key, field_category, field_value, confidence_score, source_page "
            "FROM extracted_data WHERE pdf_id = ?",
            (pdf_id,),
        )
        rows = await cursor.fetchall()
        fields = []
        for r in rows:
            fields.append({
                "field_key": r["field_key"],
                "field_category": r["field_category"],
                "value": r["field_value"],
                "confidence": r["confidence_score"],
                "source_page": r["source_page"] or 0,
                "matched_term": "",
                "match_type": "db",
                "raw_text": "",
            })
        return {"fields": fields, "success": True}

    async def run_retry_loop(
        self,
        pdf_id: str,
        company_id: str,
        company_name: str,
        fiscal_year: int,
        file_path: str,
        validation_result: dict,
    ) -> str:
        """
        Retry loop for failed validations.

        Asks the AI to fix specific validation errors, re-saves, and re-validates.
        Returns the final status: "passed" or "manual_review".
        """
        max_retries = int(await self._get_setting("max_retries", 3))
        oauth_token = await self._get_setting_str("oauth_token")

        if not oauth_token:
            # Can't retry without AI — go straight to manual review
            await self._set_pdf_status(pdf_id, "manual_review")
            await self._log_event(
                pdf_id, company_id, "retry_skipped",
                "No OAuth token — cannot retry with AI, moved to manual review",
            )
            return "manual_review"

        # Get current attempt count
        db = await get_db()
        cursor = await db.execute(
            "SELECT attempt_count FROM pdfs WHERE id = ?", (pdf_id,),
        )
        row = await cursor.fetchone()
        current_attempt = row["attempt_count"] if row else 0

        for attempt in range(current_attempt + 1, max_retries + 1):
            # Update attempt count and status
            await db.execute(
                "UPDATE pdfs SET attempt_count = ?, status = 'retrying', updated_at = ? WHERE id = ?",
                (attempt, _now_iso(), pdf_id),
            )
            await db.commit()

            # Build error details — include ALL checks so AI knows what's correct too
            errors = [
                f"{c['name']}: {c['detail']}"
                for c in validation_result["checks"]
                if not c["passed"]
            ]

            await ws_manager.broadcast(create_event(RETRY_STARTED, {
                "pdf_id": pdf_id,
                "company_name": company_name,
                "year": fiscal_year,
                "attempt": attempt,
                "max_retries": max_retries,
                "errors": errors,
            }))
            await self._log_event(
                pdf_id, company_id, "retry_started",
                f"Retry {attempt}/{max_retries}: {'; '.join(errors[:3])}",
            )

            # Get raw PDF text for the AI
            try:
                _, full_text = extract_tables_from_pdf(file_path)
            except Exception as exc:
                logger.error("Failed to read PDF for retry %s: %s", pdf_id, exc)
                continue

            knowledge_base = await knowledge_service.build_knowledge_injection()

            # Ask AI to fix the specific errors
            ai_result = await self.ai_service.resolve_failed_extraction(
                pdf_text=full_text,
                fiscal_year=fiscal_year,
                company_name=company_name,
                previous_errors=errors,
                attempt_number=attempt,
                knowledge_base=knowledge_base,
                pdf_id=pdf_id,
            )

            if ai_result.get("error"):
                await self._log_event(
                    pdf_id, company_id, "retry_ai_failed",
                    f"Retry {attempt} AI failed: {ai_result['error']}",
                )
                await ws_manager.broadcast(create_event(LOG, {
                    "message": f"AI retry failed for {company_name} ({fiscal_year}): {ai_result['error']}",
                    "level": "error",
                }))
                continue

            # Merge AI corrections with existing data
            current_extraction = await self._get_current_extraction(pdf_id)
            merged_fields = await self.ai_service.merge_results(
                current_extraction, ai_result,
            )
            current_extraction["fields"] = merged_fields

            # Persist knowledge updates
            await self._apply_knowledge_updates(ai_result, company_id, fiscal_year)

            # Save updated extraction
            await self.extraction_service.save_extraction_results(
                pdf_id=pdf_id,
                company_id=company_id,
                fiscal_year=fiscal_year,
                results=current_extraction,
            )

            # Re-validate
            validation_result = await self.validation_service.validate_extraction(
                pdf_id, company_id, fiscal_year,
            )

            await ws_manager.broadcast(create_event(VALIDATION_RESULT, {
                "pdf_id": pdf_id, "company_name": company_name,
                "year": fiscal_year, "passed": validation_result["passed"],
                "score": validation_result.get("score", 0),
                "checks": validation_result["checks"],
                "attempt": attempt,
            }))

            if validation_result["passed"]:
                await self._set_pdf_status(pdf_id, "passed")
                await self._log_event(
                    pdf_id, company_id, "retry_passed",
                    f"Passed after retry {attempt}/{max_retries}",
                )
                await ws_manager.broadcast(create_event(LOG, {
                    "message": f"{company_name} ({fiscal_year}) passed after retry {attempt}",
                    "level": "success",
                }))
                return "passed"

            await ws_manager.broadcast(create_event(LOG, {
                "message": (
                    f"Retry {attempt}/{max_retries} for {company_name} ({fiscal_year}) — "
                    f"still failing: {errors[0] if errors else 'unknown'}"
                ),
                "level": "warning",
            }))

        # All retries exhausted
        await self._set_pdf_status(pdf_id, "manual_review")
        await self._log_event(
            pdf_id, company_id, "manual_review",
            f"Moved to manual review after {max_retries} retries",
        )
        await ws_manager.broadcast(create_event(LOG, {
            "message": f"{company_name} ({fiscal_year}) -> manual review after {max_retries} retries",
            "level": "warning",
        }))
        return "manual_review"

    # ── Main processing loop ──────────────────────────────────────────────────

    async def start(
        self,
        company_ids: list[str] | None = None,
        mode: str = "full",
    ) -> None:
        """Main entry point — runs the full pipeline loop."""
        self.state = "running"
        self.should_pause = False
        self.should_cancel = False
        self.started_at = time.monotonic()
        self._completed = 0
        self._passed = 0
        self._failed = 0
        self._manual_review = 0
        self._durations = []

        queue = await self._build_queue(company_ids, mode)
        self._total = len(queue)

        # Create pipeline_run record
        run_id = f"run_{uuid.uuid4().hex[:8]}"
        self.current_run_id = run_id
        db = await get_db()
        await db.execute(
            "INSERT INTO pipeline_runs (id, started_at, status, mode, total_pdfs, company_ids) "
            "VALUES (?, ?, 'running', ?, ?, ?)",
            (run_id, _now_iso(), mode, self._total,
             json.dumps(company_ids) if company_ids else None),
        )
        await db.commit()

        await ws_manager.broadcast(create_event(PIPELINE_STARTED, {
            "total": self._total, "mode": mode,
        }))
        await self._log_event(None, None, "pipeline_started",
                              f"Pipeline started: {self._total} PDFs, mode={mode}")

        # Track per-company completion
        company_tracker: dict[str, dict] = {}

        for pdf_record in queue:
            # ── Check cancel ──────────────────────────────────────────────
            if self.should_cancel:
                await self._handle_cancel()
                return

            # ── Check pause ───────────────────────────────────────────────
            if self.should_pause:
                self.state = "paused"
                await ws_manager.broadcast(create_event(PIPELINE_PAUSED, {
                    "completed": self._completed,
                    "remaining": self._total - self._completed,
                }))
                await self._log_event(None, None, "pipeline_paused", "Pipeline paused by user")
                while self.should_pause and not self.should_cancel:
                    await asyncio.sleep(0.5)
                if self.should_cancel:
                    await self._handle_cancel()
                    return
                self.state = "running"
                await ws_manager.broadcast(create_event(PIPELINE_RESUMED, {}))
                await self._log_event(None, None, "pipeline_resumed", "Pipeline resumed")

            # ── Process PDF ───────────────────────────────────────────────
            self.current_pdf_id = pdf_record["id"]
            pdf_start = time.monotonic()

            try:
                status = await self.process_single_pdf(pdf_record["id"])
            except Exception as exc:
                logger.error("Unexpected error processing %s: %s", pdf_record["id"], exc)
                status = "failed"
                try:
                    await self._set_pdf_status(pdf_record["id"], "failed")
                    await self._log_event(
                        pdf_record["id"], pdf_record["company_id"],
                        "unexpected_error", str(exc),
                    )
                except Exception:
                    pass

            pdf_duration = time.monotonic() - pdf_start
            self._durations.append(pdf_duration)
            self._completed += 1

            if status == "passed":
                self._passed += 1
            elif status == "failed":
                self._failed += 1
            elif status == "manual_review":
                self._manual_review += 1

            # ── Update KB stats ───────────────────────────────────────────
            try:
                await knowledge_service.update_stats({
                    "passed": status == "passed",
                    "field_count": 0,
                    "avg_confidence": 0,
                })
            except Exception:
                pass

            # ── Company completion tracking ───────────────────────────────
            cid = pdf_record["company_id"]
            cname = pdf_record["company_name"]
            if cid not in company_tracker:
                total_for_company = await self._get_company_queued_count(cid)
                company_tracker[cid] = {
                    "total": total_for_company, "done": 0,
                    "passed": 0, "failed": 0, "manual_review": 0,
                }
            ct = company_tracker[cid]
            ct["done"] += 1
            if status == "passed":
                ct["passed"] += 1
            elif status == "failed":
                ct["failed"] += 1
            elif status == "manual_review":
                ct["manual_review"] += 1

            if ct["done"] >= ct["total"]:
                await ws_manager.broadcast(create_event(COMPANY_COMPLETE, {
                    "company_id": cid, "company_name": cname,
                    "pdfs_passed": ct["passed"], "pdfs_failed": ct["failed"],
                    "pdfs_manual_review": ct["manual_review"],
                }))

            # ── Progress log ──────────────────────────────────────────────
            level = "info" if status == "passed" else "warning"
            await ws_manager.broadcast(create_event(LOG, {
                "message": f"[{self._completed}/{self._total}] {cname} {pdf_record['fiscal_year']}: {status} ({pdf_duration:.1f}s)",
                "level": level,
            }))

            # ── Delay between PDFs ────────────────────────────────────────
            ai_delay = await self._get_setting("ai_delay_seconds", 1.0)
            if ai_delay > 0:
                await asyncio.sleep(ai_delay)

        # ── Pipeline complete ─────────────────────────────────────────────────
        self.state = "idle"
        self.current_pdf_id = None

        total_duration = time.monotonic() - self.started_at if self.started_at else 0
        avg_per_pdf = total_duration / self._completed if self._completed else 0
        stats = {
            "total_processed": self._completed,
            "passed": self._passed,
            "failed": self._failed,
            "manual_review": self._manual_review,
            "duration_seconds": round(total_duration, 1),
            "avg_seconds_per_pdf": round(avg_per_pdf, 1),
        }
        await ws_manager.broadcast(create_event(PIPELINE_COMPLETE, stats))
        await self._log_event(None, None, "pipeline_complete",
                              f"Done: {self._passed} passed, {self._failed} failed in {total_duration:.0f}s")

        # Finalize pipeline_run record
        await self._finalize_run("completed", total_duration)

    async def _handle_cancel(self) -> None:
        """Reset queued PDFs back to uploaded and broadcast cancel event."""
        self.state = "idle"
        self.current_pdf_id = None
        self.should_cancel = False

        db = await get_db()
        await db.execute(
            "UPDATE pdfs SET status = 'uploaded', updated_at = ? WHERE status = 'queued'",
            (_now_iso(),),
        )
        await db.commit()

        await ws_manager.broadcast(create_event(PIPELINE_CANCELLED, {
            "completed": self._completed,
        }))
        await self._log_event(None, None, "pipeline_cancelled", "Pipeline cancelled by user")

        total_duration = time.monotonic() - self.started_at if self.started_at else 0
        await self._finalize_run("cancelled", total_duration)

    # ── Pipeline run tracking ─────────────────────────────────────────────────

    async def _finalize_run(self, status: str, duration: float) -> None:
        """Update the pipeline_run record with final stats."""
        if not self.current_run_id:
            return
        try:
            db = await get_db()
            await db.execute(
                "UPDATE pipeline_runs SET completed_at=?, status=?, passed=?, failed=?, "
                "manual_review=?, duration_seconds=? WHERE id=?",
                (_now_iso(), status, self._passed, self._failed,
                 self._manual_review, round(duration, 1), self.current_run_id),
            )
            await db.commit()
        except Exception as exc:
            logger.error("Failed to finalize pipeline run: %s", exc)
        self.current_run_id = None

    # ── Control methods ───────────────────────────────────────────────────────

    async def pause(self) -> None:
        """Signal the processing loop to pause after the current PDF."""
        self.should_pause = True

    async def resume(self) -> None:
        """Signal a paused pipeline to resume."""
        self.should_pause = False

    async def cancel(self) -> None:
        """Signal the pipeline to cancel after the current PDF."""
        self.should_cancel = True
        self.should_pause = False  # unblock if paused

    # ── Status ────────────────────────────────────────────────────────────────

    async def get_status(self) -> dict:
        """Get current pipeline status with progress info."""
        current_pdf = None
        if self.current_pdf_id and self.state == "running":
            db = await get_db()
            cursor = await db.execute(
                """SELECT p.id, p.fiscal_year, p.status, p.attempt_count,
                          c.name AS company_name
                   FROM pdfs p JOIN companies c ON p.company_id = c.id
                   WHERE p.id = ?""",
                (self.current_pdf_id,),
            )
            row = await cursor.fetchone()
            if row:
                current_pdf = {
                    "pdf_id": row["id"],
                    "company_name": row["company_name"],
                    "year": row["fiscal_year"],
                    "stage": row["status"],
                    "attempt": row["attempt_count"],
                }

        remaining = self._total - self._completed
        avg_per_pdf = (
            sum(self._durations) / len(self._durations) if self._durations else 0
        )
        estimated_minutes = (avg_per_pdf * remaining) / 60 if remaining else 0

        elapsed = time.monotonic() - self.started_at if self.started_at and self.state != "idle" else 0

        return {
            "state": self.state,
            "current_pdf": current_pdf,
            "progress": {
                "total": self._total,
                "completed": self._completed,
                "passed": self._passed,
                "failed": self._failed,
                "manual_review": self._manual_review,
                "remaining": remaining,
                "estimated_minutes_left": round(estimated_minutes, 1),
            },
            "started_at": datetime.fromtimestamp(
                time.time() - (time.monotonic() - self.started_at), tz=timezone.utc
            ).isoformat() if self.started_at and self.state != "idle" else None,
            "elapsed_seconds": round(elapsed, 1),
        }

    async def get_processing_log(
        self, limit: int = 100, pdf_id: str | None = None
    ) -> list[dict]:
        """Get recent processing log entries."""
        db = await get_db()
        if pdf_id:
            cursor = await db.execute(
                "SELECT * FROM processing_log WHERE pdf_id = ? ORDER BY created_at DESC LIMIT ?",
                (pdf_id, limit),
            )
        else:
            cursor = await db.execute(
                "SELECT * FROM processing_log ORDER BY created_at DESC LIMIT ?",
                (limit,),
            )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]


# Shared singleton
pipeline_service = PipelineService()
