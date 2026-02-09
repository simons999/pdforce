"""Export API routes."""

from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.models.schemas import ExportRequest
from app.services.export_service import export_service

router = APIRouter()

# Content-type mapping
_CONTENT_TYPES = {
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".csv": "text/csv; charset=utf-8",
    ".xml": "application/xml",
    ".md": "text/markdown; charset=utf-8",
    ".zip": "application/zip",
}


@router.post("/export")
async def create_export(body: ExportRequest):
    """Generate export files in requested formats."""
    valid_formats = {"xlsx", "csv", "xml"}
    invalid = set(body.formats) - valid_formats
    if invalid:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid formats: {invalid}. Valid: {valid_formats}",
        )

    result = await export_service.create_export(
        formats=body.formats,
        company_ids=body.company_ids,
        include_validation_log=body.include_validation_log,
        include_data_dictionary=body.include_data_dictionary,
        csv_format=body.csv_format,
    )
    return result


@router.get("/export/history")
async def get_export_history():
    """List all previous exports."""
    from app.core.database import get_db

    db = await get_db()
    rows = await db.execute(
        "SELECT id, status, formats, company_count, file_count, total_size_bytes, created_at "
        "FROM exports ORDER BY created_at DESC"
    )
    return [dict(r) for r in await rows.fetchall()]


@router.get("/export/{export_id}")
async def get_export(export_id: str):
    """Get export manifest and file list."""
    from app.core.database import get_db

    db = await get_db()
    cursor = await db.execute("SELECT * FROM exports WHERE id = ?", (export_id,))
    export_row = await cursor.fetchone()
    if not export_row:
        raise HTTPException(status_code=404, detail="Export not found")

    file_rows = await db.execute(
        "SELECT filename, format, size_bytes, file_path FROM export_files WHERE export_id = ?",
        (export_id,),
    )
    files = [
        {
            "name": r["filename"],
            "format": r["format"],
            "size_bytes": r["size_bytes"],
            "path": r["file_path"],
        }
        for r in await file_rows.fetchall()
    ]

    return {
        "export_id": export_row["id"],
        "status": export_row["status"],
        "created_at": export_row["created_at"],
        "company_count": export_row["company_count"],
        "file_count": export_row["file_count"],
        "total_size_bytes": export_row["total_size_bytes"],
        "files": files,
    }


@router.get("/export/{export_id}/download/{filename}")
async def download_export_file(export_id: str, filename: str):
    """Download a specific export file."""
    from app.core.database import get_db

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
        raise HTTPException(status_code=404, detail="File missing from disk")

    suffix = path.suffix.lower()
    media_type = _CONTENT_TYPES.get(suffix, "application/octet-stream")

    return FileResponse(
        path=str(path),
        media_type=media_type,
        filename=filename,
    )


@router.delete("/export/{export_id}")
async def delete_export(export_id: str):
    """Delete an export and all its files."""
    deleted = await export_service.delete_export(export_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Export not found")
    return {"deleted": export_id}


@router.post("/export/download-all/{export_id}")
async def download_all(export_id: str):
    """Download all export files as a ZIP archive."""
    from app.core.database import get_db

    db = await get_db()
    cursor = await db.execute("SELECT id FROM exports WHERE id = ?", (export_id,))
    if not await cursor.fetchone():
        raise HTTPException(status_code=404, detail="Export not found")

    try:
        zip_path = await export_service.create_zip(export_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="No files found for this export")

    return FileResponse(
        path=str(zip_path),
        media_type="application/zip",
        filename=zip_path.name,
    )
