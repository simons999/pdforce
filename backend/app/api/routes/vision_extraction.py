"""API routes for vision-based table extraction."""

import json
import logging

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.services.vision_extraction_service import vision_extraction_service, extraction_status

logger = logging.getLogger(__name__)

router = APIRouter()


class VisionExtractionRequest(BaseModel):
    pdf_ids: list[str] | None = None
    company_ids: list[str] | None = None


class VisionExportRequest(BaseModel):
    company_ids: list[str] | None = None
    entity_filter: str | None = Field(
        None,
        pattern="^(koncern|moderbolag|unknown|all)$",
    )


@router.post("/vision-extraction/run")
async def run_vision_extraction(body: VisionExtractionRequest):
    """
    Run vision-based table extraction for specified PDFs or companies.

    Converts pages to images, sends to Claude vision, stores results.
    """
    result = await vision_extraction_service.run_pipeline(
        pdf_ids=body.pdf_ids,
        company_ids=body.company_ids,
    )

    return {
        "total": result["total"],
        "success": result["success"],
        "failed": result["failed"],
        "no_tables": result["no_tables"],
        "details": result["details"],
    }


@router.get("/vision-extraction/status")
async def get_extraction_status():
    """Live progress of a running extraction pipeline."""
    return dict(extraction_status)


@router.get("/vision-extraction/tables/{pdf_id}")
async def get_vision_tables(pdf_id: str):
    """Get vision-extracted tables for a specific PDF."""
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

    tables = []
    for row in rows:
        tables.append(
            {
                "id": row["id"],
                "page_number": row["page_number"],
                "statement_type": row["statement_type"],
                "entity_type": row["entity_type"],
                "table_label": row["table_label"],
                "unit": row["unit_detected"],
                "column_years": (
                    json.loads(row["column_years"]) if row["column_years"] else []
                ),
                "headers": json.loads(row["headers_json"]),
                "rows": json.loads(row["rows_json"]),
                "row_count": row["row_count"],
                "col_count": row["col_count"],
            }
        )

    return {"pdf_id": pdf_id, "table_count": len(tables), "tables": tables}


@router.post("/vision-extraction/export")
async def export_vision_tables(body: VisionExportRequest):
    """
    Export vision-extracted tables to Excel.

    Reuses the raw_extraction_service Excel export since both write
    to the same raw_tables database table.
    """
    from app.services.raw_extraction_service import raw_extraction_service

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


@router.get("/vision-extraction/export/download/{filename}")
async def download_vision_export(filename: str):
    """Download a vision export Excel file."""
    from app.core.config import EXPORT_DIR

    path = EXPORT_DIR / "raw_exports" / filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="File not found")

    return FileResponse(
        path=str(path),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename=filename,
    )


@router.get("/vision-extraction/summary")
async def get_vision_summary():
    """Overview stats of extracted tables."""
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
           ORDER BY c.name"""
    )

    return {
        "total_tables": total["cnt"] if total else 0,
        "by_type": [dict(r) for r in by_type],
        "by_company": [dict(r) for r in by_company],
    }
