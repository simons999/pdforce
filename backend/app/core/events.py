"""Pipeline event types and factory."""

from datetime import datetime, timezone

# ── Event type constants ──────────────────────────────────────────────────────

PIPELINE_STARTED = "pipeline_started"
PIPELINE_PAUSED = "pipeline_paused"
PIPELINE_RESUMED = "pipeline_resumed"
PIPELINE_CANCELLED = "pipeline_cancelled"
PIPELINE_COMPLETE = "pipeline_complete"

PDF_STATUS_CHANGE = "pdf_status_change"
EXTRACTION_COMPLETE = "extraction_complete"
AI_VERIFICATION_COMPLETE = "ai_verification_complete"
VALIDATION_RESULT = "validation_result"
RETRY_STARTED = "retry_started"

COMPANY_COMPLETE = "company_complete"

AUTH_ERROR = "auth_error"
ERROR = "error"
LOG = "log"

KNOWLEDGE_BASE_UPDATED = "knowledge_base_updated"


def create_event(event_type: str, data: dict) -> dict:
    """Create a timestamped event dict for WebSocket broadcast."""
    return {
        "event": event_type,
        "data": data,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
