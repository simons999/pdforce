from fastapi import APIRouter, HTTPException

from app.models.schemas import SectorCreate, SectorResponse
from app.services import sector_service

router = APIRouter()


@router.get("/sectors", response_model=list[SectorResponse])
async def list_sectors():
    """List all available sectors."""
    return await sector_service.list_sectors()


@router.post("/sectors", response_model=SectorResponse, status_code=201)
async def create_sector(data: SectorCreate):
    """Create a new sector."""
    try:
        return await sector_service.create_sector(data)
    except Exception as exc:
        if "UNIQUE constraint" in str(exc):
            raise HTTPException(
                status_code=409,
                detail=f"A sector with slug '{data.slug}' already exists",
            )
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/sectors/{sector_id}", status_code=204)
async def delete_sector(sector_id: str):
    """Delete a sector. Returns 409 if the sector is still in use by companies."""
    result = await sector_service.delete_sector(sector_id)
    if result is False:
        raise HTTPException(status_code=404, detail="Sector not found")
    if isinstance(result, str):
        raise HTTPException(status_code=409, detail=result)
