"""Pipeline control routes and WebSocket endpoint."""

import asyncio

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, Query

from app.core.database import get_db
from app.core.websocket_manager import ws_manager
from app.models.schemas import (
    PipelineStartRequest,
    PipelineStatusResponse,
    ProcessingLogEntry,
    ValidationSummaryResponse,
)
from app.services.pipeline_service import pipeline_service

router = APIRouter()


@router.post("/pipeline/start", status_code=202)
async def start_pipeline(body: PipelineStartRequest):
    """Queue matching PDFs and start the pipeline as a background task."""
    if pipeline_service.state != "idle":
        raise HTTPException(
            status_code=409,
            detail=f"Pipeline is already {pipeline_service.state}",
        )

    queued = await pipeline_service.queue_pdfs(body.company_ids, body.mode)
    if queued == 0:
        raise HTTPException(status_code=400, detail="No PDFs matched the criteria")

    asyncio.create_task(pipeline_service.start(body.company_ids, body.mode))

    return {"queued": queued, "mode": body.mode}


@router.post("/pipeline/pause", status_code=200)
async def pause_pipeline():
    """Pause the pipeline after the current PDF finishes."""
    if pipeline_service.state != "running":
        raise HTTPException(
            status_code=409,
            detail=f"Cannot pause — pipeline is {pipeline_service.state}",
        )
    await pipeline_service.pause()
    return {"message": "Pipeline will pause after current PDF"}


@router.post("/pipeline/resume", status_code=200)
async def resume_pipeline():
    """Resume a paused pipeline."""
    if pipeline_service.state != "paused":
        raise HTTPException(
            status_code=409,
            detail=f"Cannot resume — pipeline is {pipeline_service.state}",
        )
    await pipeline_service.resume()
    return {"message": "Pipeline resuming"}


@router.post("/pipeline/cancel", status_code=200)
async def cancel_pipeline():
    """Cancel the pipeline after the current PDF finishes."""
    if pipeline_service.state not in ("running", "paused"):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot cancel — pipeline is {pipeline_service.state}",
        )
    await pipeline_service.cancel()
    return {"message": "Pipeline will cancel after current PDF"}


@router.get("/pipeline/status", response_model=PipelineStatusResponse)
async def get_pipeline_status():
    """Get current pipeline state, progress, and ETA."""
    return await pipeline_service.get_status()


@router.get("/pipeline/log", response_model=list[ProcessingLogEntry])
async def get_pipeline_log(
    limit: int = Query(100, ge=1, le=1000),
    pdf_id: str | None = Query(None),
):
    """Get recent processing log entries."""
    return await pipeline_service.get_processing_log(limit=limit, pdf_id=pdf_id)


@router.get("/validation/summary", response_model=ValidationSummaryResponse)
async def get_validation_summary():
    """Get an overview of validation results across all PDFs."""
    db = await get_db()

    # Count PDFs by status
    cursor = await db.execute(
        "SELECT status, COUNT(*) as cnt FROM pdfs GROUP BY status"
    )
    status_counts = {r["status"]: r["cnt"] for r in await cursor.fetchall()}

    passed = status_counts.get("passed", 0)
    failed = status_counts.get("failed", 0)
    manual_review = status_counts.get("manual_review", 0)
    not_processed = (
        status_counts.get("uploaded", 0)
        + status_counts.get("queued", 0)
    )
    total_pdfs = sum(status_counts.values())

    # Average quality score: compute from validation results
    # We approximate from check pass rates on processed PDFs
    cursor = await db.execute(
        """SELECT pdf_id,
                  SUM(CASE WHEN passed THEN 1 ELSE 0 END) as pass_count,
                  COUNT(*) as total_checks
           FROM validation_results
           GROUP BY pdf_id"""
    )
    pdf_scores = []
    for r in await cursor.fetchall():
        if r["total_checks"] > 0:
            pdf_scores.append(round(r["pass_count"] / r["total_checks"] * 100))
    avg_quality = round(sum(pdf_scores) / len(pdf_scores), 1) if pdf_scores else 0.0

    # Most common failures
    cursor = await db.execute(
        """SELECT check_name, COUNT(*) as cnt
           FROM validation_results
           WHERE passed = 0
           GROUP BY check_name
           ORDER BY cnt DESC
           LIMIT 10"""
    )
    most_common = [
        {"check": r["check_name"], "count": r["cnt"]}
        for r in await cursor.fetchall()
    ]

    return {
        "total_pdfs": total_pdfs,
        "passed": passed,
        "failed": failed,
        "manual_review": manual_review,
        "not_processed": not_processed,
        "avg_quality_score": avg_quality,
        "most_common_failures": most_common,
    }


@router.get("/pipeline/history")
async def get_pipeline_history():
    """Get the last 20 pipeline runs, newest first."""
    db = await get_db()
    cursor = await db.execute(
        "SELECT * FROM pipeline_runs ORDER BY started_at DESC LIMIT 20"
    )
    rows = await cursor.fetchall()
    return [dict(r) for r in rows]


@router.get("/pipeline/lowest-confidence")
async def get_lowest_confidence(limit: int = Query(10, ge=1, le=100)):
    """Get extracted fields with the lowest confidence scores across passed PDFs."""
    db = await get_db()
    cursor = await db.execute(
        """SELECT ed.field_key, ed.field_category, ed.field_value, ed.confidence_score,
                  ed.source_page, ed.fiscal_year,
                  c.name AS company_name, c.id AS company_id
           FROM extracted_data ed
           JOIN pdfs p ON ed.pdf_id = p.id
           JOIN companies c ON ed.company_id = c.id
           WHERE p.status IN ('passed', 'manual_review')
           ORDER BY ed.confidence_score ASC
           LIMIT ?""",
        (limit,),
    )
    rows = await cursor.fetchall()
    return {
        "items": [
            {
                "company_name": r["company_name"],
                "company_id": r["company_id"],
                "fiscal_year": r["fiscal_year"],
                "field_key": r["field_key"],
                "field_category": r["field_category"],
                "value": r["field_value"],
                "confidence": r["confidence_score"],
                "source_page": r["source_page"],
            }
            for r in rows
        ]
    }


@router.get("/pipeline/sector-breakdown")
async def get_sector_breakdown():
    """Get pass/fail/review counts grouped by sector."""
    db = await get_db()
    cursor = await db.execute(
        """SELECT c.sector,
                  COUNT(*) AS total,
                  SUM(CASE WHEN p.status = 'passed' THEN 1 ELSE 0 END) AS passed,
                  SUM(CASE WHEN p.status = 'failed' THEN 1 ELSE 0 END) AS failed,
                  SUM(CASE WHEN p.status = 'manual_review' THEN 1 ELSE 0 END) AS manual_review
           FROM pdfs p
           JOIN companies c ON p.company_id = c.id
           WHERE p.fiscal_year IS NOT NULL
           GROUP BY c.sector
           ORDER BY c.sector"""
    )
    rows = await cursor.fetchall()

    # Get sector labels from the sectors table
    label_cursor = await db.execute("SELECT slug, name FROM sectors")
    label_map = {r["slug"]: r["name"] for r in await label_cursor.fetchall()}

    return {
        "sectors": [
            {
                "sector": r["sector"],
                "sector_label": label_map.get(r["sector"], r["sector"]),
                "total": r["total"],
                "passed": r["passed"],
                "failed": r["failed"],
                "manual_review": r["manual_review"],
            }
            for r in rows
        ]
    }


@router.websocket("/ws/pipeline")
async def pipeline_websocket(websocket: WebSocket):
    """WebSocket endpoint for real-time pipeline events."""
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep the connection alive; client can send pings
            await websocket.receive_text()
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
