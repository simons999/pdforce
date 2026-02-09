"""Combined export routes — merged financial + funding data for thesis analysis."""

from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.core.database import get_db
from app.models.schemas import CombinedExportRequest
from app.services.combined_export_service import combined_export_service

router = APIRouter()


@router.get("/export/combined/preview")
async def preview_combined_export():
    """Preview coverage stats and first 10 rows of the merged dataset."""
    coverage = await combined_export_service.get_coverage_stats()

    # Build a small preview
    merged_data, censoring_date = await combined_export_service.build_merged_dataset()
    preview_rows = merged_data[:10]

    # Simplify preview rows (reduce to key columns)
    simplified = []
    for row in preview_rows:
        simplified.append({
            "company_name": row.get("company_name"),
            "sector": row.get("sector"),
            "fiscal_year": row.get("fiscal_year"),
            "revenue": row.get("revenue"),
            "operating_margin": row.get("operating_margin"),
            "roe": row.get("roe"),
            "growth_gap": row.get("growth_gap"),
            "time": row.get("time"),
            "event": row.get("event"),
            "next_round_type": row.get("next_round_type"),
            "next_round_amount_sek": row.get("next_round_amount_sek"),
        })

    return {
        "coverage": coverage,
        "preview_rows": simplified,
        "total_observations": len(merged_data),
    }


@router.post("/export/combined", status_code=201)
async def create_combined_export(body: CombinedExportRequest):
    """Generate a combined export with financial + funding data."""
    result = await combined_export_service.create_combined_export(
        formats=body.formats,
        company_ids=body.company_ids,
        include_r_script=body.include_r_script,
        include_data_dictionary=body.include_data_dictionary,
        only_matched=body.only_matched,
    )
    return result


@router.get("/export/combined/{export_id}")
async def get_combined_export(export_id: str):
    """Get status and file list for a combined export."""
    db = await get_db()

    cursor = await db.execute(
        "SELECT * FROM exports WHERE id = ? AND type = 'combined'", (export_id,)
    )
    export_row = await cursor.fetchone()
    if not export_row:
        raise HTTPException(status_code=404, detail="Combined export not found")

    cursor = await db.execute(
        "SELECT filename, format, size_bytes FROM export_files WHERE export_id = ?",
        (export_id,),
    )
    files = [dict(r) for r in await cursor.fetchall()]

    return {
        "export_id": export_row["id"],
        "type": export_row["type"],
        "status": export_row["status"],
        "formats": export_row["formats"],
        "company_count": export_row["company_count"],
        "file_count": export_row["file_count"],
        "total_size_bytes": export_row["total_size_bytes"],
        "created_at": export_row["created_at"],
        "files": files,
    }


@router.get("/export/combined/{export_id}/download/{filename}")
async def download_combined_file(export_id: str, filename: str):
    """Download a specific file from a combined export."""
    db = await get_db()
    cursor = await db.execute(
        "SELECT file_path FROM export_files WHERE export_id = ? AND filename = ?",
        (export_id, filename),
    )
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")

    path = Path(row["file_path"])
    if not path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    return FileResponse(
        path=str(path),
        filename=filename,
        media_type="application/octet-stream",
    )


@router.get("/export/combined/{export_id}/download-all")
async def download_combined_zip(export_id: str):
    """Download all files from a combined export as a ZIP."""
    try:
        zip_path = await combined_export_service.create_zip(export_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Export not found")

    return FileResponse(
        path=str(zip_path),
        filename=zip_path.name,
        media_type="application/zip",
    )
