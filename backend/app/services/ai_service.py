"""
Claude AI verification service for extraction results.

Supports two modes:
- "sdk": Anthropic Python SDK with OAuth token
- "cli": Subprocess call to `claude` CLI as fallback
"""

import asyncio
import json
import logging
import re
import subprocess
import time

import anthropic
import httpx

from app.core.ai_prompts import (
    EXTRACTION_SYSTEM_PROMPT,
    build_retry_prompt,
    build_verification_prompt,
)
from app.core.database import get_db

logger = logging.getLogger(__name__)

# Rate-limit backoff schedule (seconds) for 429 responses
_BACKOFF_SCHEDULE = [5, 15, 30]

# Maximum output tokens per AI request
_MAX_OUTPUT_TOKENS = 4096

# Request timeout in seconds
_REQUEST_TIMEOUT = 60.0

# Anthropic API endpoint
_ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages"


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
    """Handles all Claude AI interactions for extraction verification."""

    async def _get_config(self) -> tuple[str, str, str, float]:
        """Read AI config from settings. Returns (token, model, mode, delay)."""
        token = await _read_setting("oauth_token")
        model = await _read_setting("ai_model") or "claude-sonnet-4-5-20250929"
        mode = await _read_setting("ai_mode") or "sdk"
        delay = float(await _read_setting("ai_delay_seconds") or "1")
        return token, model, mode, delay

    # ── SDK call ──────────────────────────────────────────────────────────────

    async def _call_sdk(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str,
        token: str,
    ) -> tuple[str, int | None, int | None]:
        """
        Call Claude via the Anthropic API.

        Detects token type:
        - OAuth/setup-token (sk-ant-oat*): direct HTTP with Bearer auth
        - API key (sk-ant-api*): standard SDK with x-api-key

        Returns (response_text, input_tokens, output_tokens).
        Raises on auth or API errors.
        """
        is_oauth = token.startswith("sk-ant-oat")

        if is_oauth:
            return await self._call_oauth(system_prompt, user_prompt, model, token)

        # Standard API key path — use SDK normally
        client = anthropic.Anthropic(api_key=token)

        def _sync_call():
            return client.messages.create(
                model=model,
                max_tokens=_MAX_OUTPUT_TOKENS,
                system=system_prompt,
                messages=[{"role": "user", "content": user_prompt}],
                timeout=_REQUEST_TIMEOUT,
            )

        response = await asyncio.to_thread(_sync_call)

        text = response.content[0].text if response.content else ""
        input_tokens = getattr(response.usage, "input_tokens", None)
        output_tokens = getattr(response.usage, "output_tokens", None)
        return text, input_tokens, output_tokens

    async def _call_oauth(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str,
        token: str,
    ) -> tuple[str, int | None, int | None]:
        """
        Call Claude API using an OAuth setup-token with Bearer authentication.

        Makes a direct HTTP request to avoid SDK telemetry headers that may
        cause Anthropic to reject OAuth tokens from non-Claude-Code clients.
        """
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "anthropic-version": "2023-06-01",
        }
        payload = {
            "model": model,
            "max_tokens": _MAX_OUTPUT_TOKENS,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt}],
        }

        async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT) as client:
            resp = await client.post(_ANTHROPIC_API_URL, headers=headers, json=payload)

        if resp.status_code == 401:
            raise anthropic.AuthenticationError(
                message=f"Error code: {resp.status_code} - {resp.text}",
                response=resp,
                body=resp.json() if resp.headers.get("content-type", "").startswith("application/json") else None,
            )
        if resp.status_code == 429:
            raise anthropic.RateLimitError(
                message=f"Error code: {resp.status_code} - {resp.text}",
                response=resp,
                body=resp.json() if resp.headers.get("content-type", "").startswith("application/json") else None,
            )
        if resp.status_code >= 400:
            raise anthropic.APIError(
                message=f"Error code: {resp.status_code} - {resp.text}",
                request=resp.request,
                body=resp.json() if resp.headers.get("content-type", "").startswith("application/json") else None,
            )

        data = resp.json()
        text = data["content"][0]["text"] if data.get("content") else ""
        input_tokens = data.get("usage", {}).get("input_tokens")
        output_tokens = data.get("usage", {}).get("output_tokens")
        return text, input_tokens, output_tokens

    # ── CLI fallback ──────────────────────────────────────────────────────────

    async def _call_cli(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str,
    ) -> tuple[str, None, None]:
        """
        Call Claude via the `claude` CLI as a subprocess fallback.

        Returns (response_text, None, None) — CLI doesn't report token counts.
        """
        full_prompt = f"{system_prompt}\n\n---\n\n{user_prompt}"

        def _sync_call():
            result = subprocess.run(
                [
                    "claude",
                    "--print",
                    "--model", model,
                    "--max-turns", "1",
                    "-p", full_prompt,
                ],
                capture_output=True,
                text=True,
                timeout=120,
            )
            if result.returncode != 0:
                raise RuntimeError(f"claude CLI failed (exit {result.returncode}): {result.stderr[:500]}")
            return result.stdout

        text = await asyncio.to_thread(_sync_call)
        return text, None, None

    # ── Unified call with retry/backoff ───────────────────────────────────────

    async def _call_ai(
        self,
        system_prompt: str,
        user_prompt: str,
        pdf_id: str | None,
        prompt_type: str,
    ) -> dict:
        """
        Call the AI with automatic mode selection, rate-limit backoff, and logging.

        Returns the parsed JSON response dict.
        """
        token, model, mode, delay = await self._get_config()

        if not token and mode == "sdk":
            mode = "cli"
            logger.warning("No OAuth token set, falling back to CLI mode")

        start = time.monotonic()
        last_error: str | None = None

        for attempt_idx in range(len(_BACKOFF_SCHEDULE) + 1):
            try:
                if mode == "sdk":
                    text, in_tok, out_tok = await self._call_sdk(
                        system_prompt, user_prompt, model, token,
                    )
                else:
                    text, in_tok, out_tok = await self._call_cli(
                        system_prompt, user_prompt, model,
                    )

                elapsed = time.monotonic() - start
                await _log_ai_usage(
                    pdf_id, prompt_type, model, in_tok, out_tok,
                    elapsed, True,
                )
                logger.info(
                    "AI call succeeded (mode=%s, type=%s, %.1fs, in=%s, out=%s)",
                    mode, prompt_type, elapsed, in_tok, out_tok,
                )

                parsed = _parse_ai_response(text)

                # Rate-limit delay between calls
                if delay > 0:
                    await asyncio.sleep(delay)

                return parsed

            except anthropic.AuthenticationError as exc:
                elapsed = time.monotonic() - start
                error_msg = f"Authentication failed: {exc}. Refresh your OAuth token."
                await _log_ai_usage(
                    pdf_id, prompt_type, model, None, None,
                    elapsed, False, error_msg,
                )
                logger.error("AI auth error (sdk): %s", exc)

                # Try CLI fallback if we were on SDK
                if mode == "sdk":
                    logger.info("SDK auth failed, attempting CLI fallback")
                    mode = "cli"
                    continue

                return {"error": error_msg}

            except anthropic.RateLimitError as exc:
                if attempt_idx < len(_BACKOFF_SCHEDULE):
                    wait = _BACKOFF_SCHEDULE[attempt_idx]
                    logger.warning("Rate limited, backing off %ds (attempt %d)", wait, attempt_idx + 1)
                    await asyncio.sleep(wait)
                    last_error = str(exc)
                    continue
                else:
                    elapsed = time.monotonic() - start
                    error_msg = f"Rate limited after {len(_BACKOFF_SCHEDULE) + 1} attempts: {exc}"
                    await _log_ai_usage(
                        pdf_id, prompt_type, model, None, None,
                        elapsed, False, error_msg,
                    )
                    return {"error": error_msg}

            except Exception as exc:
                elapsed = time.monotonic() - start
                error_msg = f"{type(exc).__name__}: {exc}"
                logger.error("AI call failed (mode=%s): %s", mode, error_msg)

                # Try CLI fallback if SDK failed for a non-auth reason
                if mode == "sdk":
                    logger.info("SDK call failed, attempting CLI fallback")
                    mode = "cli"
                    last_error = error_msg
                    continue

                await _log_ai_usage(
                    pdf_id, prompt_type, model, None, None,
                    elapsed, False, error_msg,
                )
                return {"error": error_msg}

        # Should not reach here, but just in case
        return {"error": f"AI call failed after retries: {last_error}"}

    # ── Public API ────────────────────────────────────────────────────────────

    async def test_connection(self) -> dict:
        """
        Test if the AI connection works.

        Sends a trivial prompt and checks for a response.
        Returns {"success": bool, "mode": str, "model": str, "error": str | None}.
        """
        token, model, mode, _ = await self._get_config()

        if not token and mode == "sdk":
            mode = "cli"

        start = time.monotonic()

        try:
            if mode == "sdk":
                text, _, _ = await self._call_sdk(
                    "Respond with exactly: OK",
                    "Test connection. Reply OK.",
                    model,
                    token,
                )
            else:
                text, _, _ = await self._call_cli(
                    "Respond with exactly: OK",
                    "Test connection. Reply OK.",
                    model,
                )

            elapsed = time.monotonic() - start
            await _log_ai_usage(None, "test_connection", model, None, None, elapsed, True)
            logger.info("AI connection test passed (mode=%s, model=%s, %.1fs)", mode, model, elapsed)
            return {"success": True, "mode": mode, "model": model, "error": None}

        except anthropic.AuthenticationError as exc:
            elapsed = time.monotonic() - start
            error = f"Authentication failed: {exc}"
            await _log_ai_usage(None, "test_connection", model, None, None, elapsed, False, error)

            # Try CLI fallback
            if mode == "sdk":
                try:
                    text, _, _ = await self._call_cli(
                        "Respond with exactly: OK",
                        "Test connection. Reply OK.",
                        model,
                    )
                    elapsed = time.monotonic() - start
                    await _log_ai_usage(None, "test_connection", model, None, None, elapsed, True)
                    return {"success": True, "mode": "cli", "model": model, "error": None}
                except Exception as cli_exc:
                    elapsed = time.monotonic() - start
                    error = f"SDK auth failed ({exc}), CLI also failed ({cli_exc})"
                    await _log_ai_usage(None, "test_connection", model, None, None, elapsed, False, error)
                    return {"success": False, "mode": mode, "model": model, "error": error}

            return {"success": False, "mode": mode, "model": model, "error": error}

        except Exception as exc:
            elapsed = time.monotonic() - start
            error = f"{type(exc).__name__}: {exc}"
            await _log_ai_usage(None, "test_connection", model, None, None, elapsed, False, error)
            return {"success": False, "mode": mode, "model": model, "error": error}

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
