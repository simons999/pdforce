"""AI assistant chat endpoint."""

import logging

from fastapi import APIRouter

from app.models.schemas import AssistantChatRequest
from app.services.assistant_service import assistant_service

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/assistant/chat")
async def assistant_chat(body: AssistantChatRequest):
    """Send a message to the AI assistant and get a response."""
    try:
        result = await assistant_service.chat(
            message=body.message,
            context=body.context,
            history=[h.model_dump() for h in body.history],
        )
        return result
    except Exception as exc:
        logger.error("Assistant error: %s", exc)
        return {
            "reply": (
                f"I ran into an issue: {exc}. "
                "You can try rephrasing your question or check the "
                "Activity Log for more details."
            ),
            "data_sources_used": [],
        }
