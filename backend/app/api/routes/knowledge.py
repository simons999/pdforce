"""Knowledge base API routes."""

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse

from app.models.schemas import (
    KBResetConfirm,
    LessonCreate,
    LessonRating,
    LessonUpdate,
    TermMappingCreate,
)
from app.services.knowledge_service import knowledge_service

router = APIRouter()


# ── Full KB ───────────────────────────────────────────────────────────────────

@router.get("/knowledge-base")
async def get_full_knowledge_base():
    """Get the full knowledge base (all sections)."""
    return await knowledge_service.export_knowledge_base()


# ── Term Mappings ─────────────────────────────────────────────────────────────

@router.get("/knowledge-base/terms")
async def get_term_mappings():
    """Get all term mappings (confirmed + learned)."""
    return await knowledge_service.get_term_mappings()


@router.post("/knowledge-base/terms", status_code=201)
async def add_term_mapping(body: TermMappingCreate):
    """Add a manual term mapping (confidence 1.0, source 'manual')."""
    result = await knowledge_service.add_term_mapping(
        term=body.term,
        maps_to=body.maps_to,
        category=body.category,
        confidence=1.0,
        source="manual",
        note=body.note,
    )
    return result


@router.delete("/knowledge-base/terms/{term}")
async def delete_term_mapping(term: str):
    """Delete a term mapping. Cannot delete default mappings."""
    deleted = await knowledge_service.delete_term_mapping(term)
    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Term not found or is a default mapping (cannot delete defaults)",
        )
    return {"deleted": term}


# ── Lessons Learned ───────────────────────────────────────────────────────────

@router.get("/knowledge-base/lessons")
async def get_lessons():
    """Get all lessons learned."""
    return await knowledge_service.get_lessons()


@router.post("/knowledge-base/lessons", status_code=201)
async def add_lesson(body: LessonCreate):
    """Add a manual lesson."""
    result = await knowledge_service.add_lesson(
        category=body.category,
        issue=body.issue,
        solution=body.solution,
        source="manual",
    )
    return result


@router.put("/knowledge-base/lessons/{lesson_id}")
async def update_lesson(lesson_id: str, body: LessonUpdate):
    """Update a lesson's content."""
    updates = body.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    result = await knowledge_service.update_lesson(lesson_id, updates)
    if result is None:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return result


@router.delete("/knowledge-base/lessons/{lesson_id}")
async def delete_lesson(lesson_id: str):
    """Delete a lesson."""
    deleted = await knowledge_service.delete_lesson(lesson_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return {"deleted": lesson_id}


@router.post("/knowledge-base/lessons/{lesson_id}/rate")
async def rate_lesson(lesson_id: str, body: LessonRating):
    """Rate a lesson as useful or needs revision."""
    found = await knowledge_service.rate_lesson(lesson_id, body.useful)
    if not found:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return {"rated": lesson_id, "useful": body.useful}


# ── Common Errors ─────────────────────────────────────────────────────────────

@router.get("/knowledge-base/errors")
async def get_common_errors():
    """Get known error patterns."""
    return await knowledge_service.get_common_errors()


# ── Processing Stats ──────────────────────────────────────────────────────────

@router.get("/knowledge-base/stats")
async def get_stats():
    """Get processing statistics."""
    return await knowledge_service.get_stats()


# ── Template Fingerprints ─────────────────────────────────────────────────────

@router.get("/knowledge-base/templates")
async def get_templates():
    """Get template fingerprints."""
    return await knowledge_service.get_template_fingerprints()


# ── Bulk Operations ───────────────────────────────────────────────────────────

@router.post("/knowledge-base/reset")
async def reset_knowledge_base(body: KBResetConfirm):
    """Reset the knowledge base to defaults. Requires confirmation."""
    if not body.confirm:
        raise HTTPException(status_code=400, detail="Set confirm: true to reset")
    await knowledge_service.reset_knowledge_base()
    return {"message": "Knowledge base reset to defaults"}


@router.post("/knowledge-base/export")
async def export_knowledge_base():
    """Export the entire knowledge base as JSON."""
    data = await knowledge_service.export_knowledge_base()
    return JSONResponse(content=data)


@router.post("/knowledge-base/import")
async def import_knowledge_base(data: dict):
    """Import a knowledge base JSON. Merges with existing data."""
    summary = await knowledge_service.import_knowledge_base(data)
    return {"message": "Import complete", "summary": summary}
