from fastapi import APIRouter

from app.core.database import get_db
from app.models.schemas import AIConnectionTestResponse, SettingsResponse, SettingsUpdate
from app.services.ai_service import AIService

router = APIRouter()

_ai_service = AIService()


async def _read_settings() -> dict[str, str]:
    db = await get_db()
    rows = await db.fetch_all("SELECT key, value FROM settings")
    return {r["key"]: r["value"] for r in rows}


@router.get("/settings", response_model=SettingsResponse)
async def get_settings():
    """Get application settings. The OAuth token value is never returned."""
    raw = await _read_settings()
    return SettingsResponse(
        oauth_token_set=bool(raw.get("oauth_token", "")),
        max_retries=int(raw.get("max_retries", "3")),
        confidence_threshold=int(raw.get("confidence_threshold", "70")),
        ai_model=raw.get("ai_model", "claude-sonnet-4-5-20250929"),
        auto_learn=raw.get("auto_learn", "true").lower() == "true",
        ai_mode=raw.get("ai_mode", "sdk"),
        ai_delay_seconds=float(raw.get("ai_delay_seconds", "1")),
    )


@router.put("/settings", response_model=SettingsResponse)
async def update_settings(data: SettingsUpdate):
    """Update one or more application settings."""
    db = await get_db()
    updates: dict[str, str] = {}

    if data.oauth_token is not None:
        updates["oauth_token"] = data.oauth_token
    if data.max_retries is not None:
        updates["max_retries"] = str(data.max_retries)
    if data.confidence_threshold is not None:
        updates["confidence_threshold"] = str(data.confidence_threshold)
    if data.ai_model is not None:
        updates["ai_model"] = data.ai_model
    if data.auto_learn is not None:
        updates["auto_learn"] = str(data.auto_learn).lower()
    if data.ai_mode is not None:
        updates["ai_mode"] = data.ai_mode
    if data.ai_delay_seconds is not None:
        updates["ai_delay_seconds"] = str(data.ai_delay_seconds)

    for key, value in updates.items():
        await db.execute(
            "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
            (key, value),
        )
    await db.commit()

    return await get_settings()


@router.post("/settings/test-connection", response_model=AIConnectionTestResponse)
async def test_ai_connection():
    """Test the AI connection using the configured OAuth token and mode."""
    result = await _ai_service.test_connection()
    return AIConnectionTestResponse(**result)
