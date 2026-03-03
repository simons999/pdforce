"""Raw table extraction API routes."""

import logging

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.core.database import get_db
from app.models.schemas import (
    RawExportRequest,
    RawExtractionRequest,
    RawTableClassificationUpdate,
)
from app.services.raw_extraction_service import raw_extraction_service

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/raw-extraction/run")
async def run_raw_extraction(body: RawExtractionRequest):
    """
    Trigger raw table extraction for specified PDFs or companies.

    Extracts tables with pdfplumber (+ Camelot fallback), classifies with
    light AI, stores raw cell values in the database. Processes PDFs one
    at a time with a 2-second delay between calls.
    """
    db = await get_db()

    # Resolve PDF IDs
    pdf_ids: list[str] | None = None
    company_ids: list[str] | None = None

    if body.pdf_ids:
        pdf_ids = body.pdf_ids
    elif body.company_ids:
        company_ids = body.company_ids
    # else: run_pipeline handles "all PDFs" when both are None

    result = await raw_extraction_service.run_pipeline(
        pdf_ids=pdf_ids, company_ids=company_ids
    )

    return {
        "total": result["total"],
        "success": result["success"],
        "failed": result["failed"],
        "no_tables": result["no_tables"],
        "details": result["details"],
    }


@router.get("/raw-extraction/tables/{pdf_id}")
async def get_raw_tables(pdf_id: str):
    """Get all raw tables for a specific PDF."""
    db = await get_db()

    pdf = await db.fetch_one("SELECT id FROM pdfs WHERE id = ?", (pdf_id,))
    if not pdf:
        raise HTTPException(status_code=404, detail="PDF not found")

    rows = await db.fetch_all(
        """SELECT rt.*, c.name AS company_name
           FROM raw_tables rt
           JOIN companies c ON rt.company_id = c.id
           WHERE rt.pdf_id = ?
           ORDER BY rt.page_number, rt.table_index""",
        (pdf_id,),
    )

    return {
        "pdf_id": pdf_id,
        "table_count": len(rows),
        "tables": [dict(r) for r in rows],
    }


@router.patch("/raw-extraction/tables/{table_id}")
async def update_table_classification(
    table_id: str, body: RawTableClassificationUpdate
):
    """Manually fix a table's classification (statement type, entity type, label)."""
    db = await get_db()

    row = await db.fetch_one("SELECT id FROM raw_tables WHERE id = ?", (table_id,))
    if not row:
        raise HTTPException(status_code=404, detail="Table not found")

    updates = []
    params = []

    if body.statement_type is not None:
        updates.append("statement_type = ?")
        params.append(body.statement_type)
    if body.entity_type is not None:
        updates.append("entity_type = ?")
        params.append(body.entity_type)
    if body.table_label is not None:
        updates.append("table_label = ?")
        params.append(body.table_label)

    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")

    params.append(table_id)
    await db.execute(
        f"UPDATE raw_tables SET {', '.join(updates)} WHERE id = ?",
        tuple(params),
    )
    await db.commit()

    updated = await db.fetch_one("SELECT * FROM raw_tables WHERE id = ?", (table_id,))
    return dict(updated)


@router.post("/raw-extraction/export")
async def export_raw_tables(body: RawExportRequest):
    """Export raw tables to Excel. Returns filename and download info."""
    try:
        path = await raw_extraction_service.export_to_excel(
            company_ids=body.company_ids,
            entity_filter=body.entity_filter,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    return {
        "filename": path.name,
        "path": str(path),
        "size_bytes": path.stat().st_size,
    }


@router.get("/raw-extraction/export/download/{filename}")
async def download_raw_export(filename: str):
    """Download a raw export Excel file."""
    from app.core.config import EXPORT_DIR

    path = EXPORT_DIR / "raw_exports" / filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="File not found")

    return FileResponse(
        path=str(path),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename=filename,
    )


@router.get("/raw-extraction/summary")
async def get_raw_extraction_summary():
    """Get a summary of all raw extractions across companies."""
    db = await get_db()

    total = await db.fetch_one("SELECT COUNT(*) AS cnt FROM raw_tables")
    by_type = await db.fetch_all(
        "SELECT statement_type, entity_type, COUNT(*) AS cnt "
        "FROM raw_tables GROUP BY statement_type, entity_type "
        "ORDER BY cnt DESC"
    )
    by_company = await db.fetch_all(
        """SELECT c.name, COUNT(*) AS table_count
           FROM raw_tables rt
           JOIN companies c ON rt.company_id = c.id
           GROUP BY c.name
           ORDER BY table_count DESC"""
    )

    return {
        "total_tables": total["cnt"] if total else 0,
        "by_type": [dict(r) for r in by_type],
        "by_company": [dict(r) for r in by_company],
    }
