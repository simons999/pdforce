from fastapi import APIRouter, HTTPException

from app.core.database import get_db
from app.models.schemas import HealthResponse

router = APIRouter()


@router.get("/health", response_model=HealthResponse)
async def health_check():
    """Check that the API and database are alive."""
    try:
        db = await get_db()
        await db.execute("SELECT 1")
        return HealthResponse()
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Database unreachable: {exc}")
