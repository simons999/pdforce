"""
Claude AI verification service for extraction results.

Uses the locally-installed `claude` CLI which authenticates via the user's
Claude Max/Pro subscription (OAuth). No API key required.
"""

import asyncio
import json
import logging
import os
import re
import shutil
import subprocess
import time

from app.core.ai_prompts import (
    EXTRACTION_SYSTEM_PROMPT,
    build_retry_prompt,
    build_verification_prompt,
)
from app.core.database import get_db

logger = logging.getLogger(__name__)

# Rate-limit backoff schedule (seconds) for 429 responses
_BACKOFF_SCHEDULE = [5, 15, 30]

# Request timeout in seconds (CLI can be slow)
_CLI_TIMEOUT = 120


def _find_claude_binary() -> str:
    """Find the claude CLI binary. Checks common install locations."""
    # Check PATH first
    found = shutil.which("claude")
    if found:
        return found

    # Common macOS/Linux locations
    candidates = [
        "/opt/homebrew/bin/claude",
        "/usr/local/bin/claude",
        os.path.expanduser("~/.npm-global/bin/claude"),
    ]
    # Also check nvm node versions
    nvm_dir = os.path.expanduser("~/.nvm/versions/node")
    if os.path.isdir(nvm_dir):
        for entry in os.listdir(nvm_dir):
            candidates.append(os.path.join(nvm_dir, entry, "bin", "claude"))

    for path in candidates:
        if os.path.isfile(path) and os.access(path, os.X_OK):
            return path

    raise FileNotFoundError(
        "Could not find 'claude' CLI. Install it with: npm install -g @anthropic-ai/claude-code"
    )


async def _read_setting(key: str) -> str:
    """Read a single setting value from the database."""
    db = await get_db()
    row = await db.fetch_one("SELECT value FROM settings WHERE key = ?", (key,))
    return row["value"] if row else ""


async def _log_ai_usage(
    pdf_id: str | None,
    prompt_type: str,
    model: str,
    input_tokens: int | None,
    output_tokens: int | None,
    duration_seconds: float,
    success: bool,
    error: str | None = None,
) -> None:
    """Write a row to the ai_usage_log table."""
    db = await get_db()
    await db.execute(
        """INSERT INTO ai_usage_log
           (pdf_id, prompt_type, model, input_tokens, output_tokens,
            duration_seconds, success, error)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (pdf_id, prompt_type, model, input_tokens, output_tokens,
         duration_seconds, success, error),
    )
    await db.commit()


def _parse_ai_response(response_text: str) -> dict:
    """
    Parse the AI's JSON response.

    Handles markdown-wrapped JSON, leading/trailing text, and malformed output.
    Returns the parsed dict or {"error": "...", "raw_response": str}.
    """
    text = response_text.strip()

    # Strip markdown code fences
    if text.startswith("```"):
        # Remove opening fence (```json or ```)
        first_nl = text.index("\n") if "\n" in text else len(text)
        text = text[first_nl + 1:]
        if text.endswith("```"):
            text = text[:-3]
        text = text.strip()

    # Try direct parse first
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass

    # Try to extract the outermost JSON object
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        try:
            return json.loads(match.group())
        except json.JSONDecodeError:
            pass

    return {"error": "Could not parse AI response as JSON", "raw_response": response_text}


class AIService:
    """Handles all Claude AI interactions using the claude CLI."""

    def __init__(self) -> None:
        self._claude_bin: str | None = None

    def _get_claude(self) -> str:
        """Return the path to the claude binary (cached after first lookup)."""
        if self._claude_bin is None:
            self._claude_bin = _find_claude_binary()
        return self._claude_bin

    async def _get_config(self) -> tuple[str, float]:
        """Read AI config from settings. Returns (model, delay)."""
        model = await _read_setting("ai_model") or "claude-sonnet-4-5-20250929"
        delay = float(await _read_setting("ai_delay_seconds") or "1")
        return model, delay

    # ── CLI call ──────────────────────────────────────────────────────────────

    async def _call_cli(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str,
    ) -> str:
        """
        Call Claude via the locally-installed `claude` CLI.

        The CLI uses the user's authenticated Claude session (Max/Pro subscription).
        Returns the response text.
        """
        claude_bin = self._get_claude()
        full_prompt = f"{system_prompt}\n\n---\n\n{user_prompt}"

        def _sync_call():
            result = subprocess.run(
                [
                    claude_bin,
                    "--print",
                    "--model", model,
                    "--max-turns", "1",
                    "-p", full_prompt,
                ],
                capture_output=True,
                text=True,
                timeout=_CLI_TIMEOUT,
                stdin=subprocess.DEVNULL,
            )
            if result.returncode != 0:
                raise RuntimeError(
                    f"claude CLI failed (exit {result.returncode}): {result.stderr[:500]}"
                )
            return result.stdout

        return await asyncio.to_thread(_sync_call)

    # ── Unified call with retry/backoff ───────────────────────────────────────

    async def _call_ai(
        self,
        system_prompt: str,
        user_prompt: str,
        pdf_id: str | None,
        prompt_type: str,
    ) -> dict:
        """
        Call Claude via CLI with retry/backoff and logging.

        Returns the parsed JSON response dict.
        """
        model, delay = await self._get_config()

        start = time.monotonic()
        last_error: str | None = None

        for attempt_idx in range(len(_BACKOFF_SCHEDULE) + 1):
            try:
                text = await self._call_cli(system_prompt, user_prompt, model)

                elapsed = time.monotonic() - start
                await _log_ai_usage(
                    pdf_id, prompt_type, model, None, None,
                    elapsed, True,
                )
                logger.info(
                    "AI call succeeded (type=%s, %.1fs)", prompt_type, elapsed,
                )

                parsed = _parse_ai_response(text)

                # Rate-limit delay between calls
                if delay > 0:
                    await asyncio.sleep(delay)

                return parsed

            except Exception as exc:
                elapsed = time.monotonic() - start
                error_msg = f"{type(exc).__name__}: {exc}"
                last_error = error_msg

                # Retry on transient errors
                if attempt_idx < len(_BACKOFF_SCHEDULE):
                    wait = _BACKOFF_SCHEDULE[attempt_idx]
                    logger.warning(
                        "AI call failed (attempt %d), retrying in %ds: %s",
                        attempt_idx + 1, wait, error_msg,
                    )
                    await asyncio.sleep(wait)
                    continue

                logger.error("AI call failed after %d attempts: %s", attempt_idx + 1, error_msg)
                await _log_ai_usage(
                    pdf_id, prompt_type, model, None, None,
                    elapsed, False, error_msg,
                )
                return {"error": error_msg}

        return {"error": f"AI call failed after retries: {last_error}"}

    # ── Public API ────────────────────────────────────────────────────────────

    async def test_connection(self) -> dict:
        """
        Test if the claude CLI is available and authenticated.

        Returns {"success": bool, "mode": str, "model": str, "error": str | None}.
        """
        model, _ = await self._get_config()

        # Step 1: Check that the claude binary exists
        try:
            claude_bin = self._get_claude()
        except FileNotFoundError as exc:
            return {"success": False, "mode": "cli", "model": model, "error": str(exc)}

        # Step 2: Send a test prompt
        start = time.monotonic()
        try:
            text = await self._call_cli(
                "Respond with exactly: OK",
                "Test connection. Reply OK.",
                model,
            )

            elapsed = time.monotonic() - start
            await _log_ai_usage(None, "test_connection", model, None, None, elapsed, True)
            logger.info("AI connection test passed (model=%s, %.1fs)", model, elapsed)
            return {"success": True, "mode": "cli", "model": model, "error": None}

        except Exception as exc:
            elapsed = time.monotonic() - start
            error = f"{type(exc).__name__}: {exc}"
            await _log_ai_usage(None, "test_connection", model, None, None, elapsed, False, error)
            return {"success": False, "mode": "cli", "model": model, "error": error}

    async def verify_extraction(
        self,
        extraction_results: dict,
        raw_pdf_text: str,
        fiscal_year: int,
        company_name: str,
        knowledge_base: dict | str,
        pdf_id: str | None = None,
    ) -> dict:
        """
        Send extraction results + raw text to Claude for verification.

        Returns the AI's parsed JSON with verified_fields, corrected_fields,
        new_fields, flagged_fields, notes, and knowledge_updates.
        """
        user_prompt = build_verification_prompt(
            extraction_results, raw_pdf_text, fiscal_year, company_name, knowledge_base,
        )
        return await self._call_ai(
            EXTRACTION_SYSTEM_PROMPT, user_prompt, pdf_id, "verification",
        )

    async def resolve_failed_extraction(
        self,
        pdf_text: str,
        fiscal_year: int,
        company_name: str,
        previous_errors: list[str],
        attempt_number: int,
        knowledge_base: dict | str,
        pdf_id: str | None = None,
    ) -> dict:
        """
        Called when validation fails — AI tries to fix specific errors.

        Returns same structure as verify_extraction.
        """
        system_prompt, user_prompt = build_retry_prompt(
            pdf_text, fiscal_year, company_name,
            previous_errors, attempt_number, knowledge_base,
        )
        return await self._call_ai(
            system_prompt, user_prompt, pdf_id, "retry",
        )

    async def merge_results(
        self,
        rule_based_results: dict,
        ai_results: dict,
    ) -> list[dict]:
        """
        Merge rule-based extraction with AI verification.

        - verified_fields: keep original value, boost confidence
        - corrected_fields: use AI's value, use AI's confidence
        - new_fields: add with AI's confidence
        - flagged_fields: keep value, set low confidence

        Returns the final merged list of field dicts.
        """
        if "error" in ai_results:
            # AI failed — return rule-based results as-is
            logger.warning("AI verification had error, using rule-based results: %s", ai_results["error"])
            return rule_based_results.get("fields", [])

        # Index rule-based fields by key for quick lookup
        rb_by_key: dict[str, dict] = {}
        for f in rule_based_results.get("fields", []):
            rb_by_key[f["field_key"]] = f

        merged: dict[str, dict] = {}

        # Start with all rule-based fields
        for f in rule_based_results.get("fields", []):
            merged[f["field_key"]] = dict(f)

        # Apply verified fields — boost confidence
        for vf in ai_results.get("verified_fields", []):
            key = vf.get("field_key")
            if key and key in merged:
                merged[key]["confidence"] = min(99, max(merged[key]["confidence"], vf.get("confidence", 95)))

        # Apply corrected fields — use AI's value
        for cf in ai_results.get("corrected_fields", []):
            key = cf.get("field_key")
            if not key:
                continue
            if key in merged:
                merged[key]["value"] = cf["value"]
                merged[key]["confidence"] = cf.get("confidence", 85)
                merged[key]["match_type"] = "ai_corrected"
            else:
                # Correction for a field not in rule-based (shouldn't happen often)
                merged[key] = {
                    "field_key": key,
                    "field_category": cf.get("field_category", ""),
                    "value": cf["value"],
                    "confidence": cf.get("confidence", 85),
                    "source_page": 0,
                    "matched_term": cf.get("matched_term", ""),
                    "match_type": "ai_corrected",
                    "raw_text": "",
                }

        # Add new fields discovered by AI
        for nf in ai_results.get("new_fields", []):
            key = nf.get("field_key")
            if not key or key in merged:
                continue
            merged[key] = {
                "field_key": key,
                "field_category": nf.get("field_category", ""),
                "value": nf["value"],
                "confidence": nf.get("confidence", 80),
                "source_page": 0,
                "matched_term": nf.get("matched_term", ""),
                "match_type": "ai_new",
                "raw_text": "",
            }

        # Apply flagged fields — reduce confidence
        for ff in ai_results.get("flagged_fields", []):
            key = ff.get("field_key")
            if key and key in merged:
                merged[key]["confidence"] = min(merged[key]["confidence"], ff.get("confidence", 50))

        return list(merged.values())
