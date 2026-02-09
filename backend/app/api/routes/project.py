import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

from app.core.database import get_db
from app.models.schemas import ProjectCreate, ProjectResponse

router = APIRouter()


@router.post("/project", response_model=ProjectResponse)
async def create_or_update_project(data: ProjectCreate):
    """Create a project, or update the existing one (only one project is supported)."""
    db = await get_db()
    cursor = await db.execute("SELECT * FROM project LIMIT 1")
    existing = await cursor.fetchone()
    now = datetime.now(timezone.utc).isoformat()

    if existing:
        await db.execute(
            "UPDATE project SET name = ?, description = ?, updated_at = ? WHERE id = ?",
            (data.name, data.description, now, existing["id"]),
        )
        await db.commit()
        project_id = existing["id"]
    else:
        project_id = f"proj_{uuid.uuid4().hex[:8]}"
        await db.execute(
            "INSERT INTO project (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (project_id, data.name, data.description, now, now),
        )
        await db.commit()

    return await _get_project_response(project_id)


@router.get("/project", response_model=ProjectResponse)
async def get_project():
    """Get the current project with aggregate stats."""
    db = await get_db()
    cursor = await db.execute("SELECT * FROM project LIMIT 1")
    row = await cursor.fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="No project created yet")
    return await _get_project_response(row["id"])


async def _get_project_response(project_id: str) -> ProjectResponse:
    db = await get_db()
    cursor = await db.execute("SELECT * FROM project WHERE id = ?", (project_id,))
    row = await cursor.fetchone()

    total_companies = (await (await db.execute("SELECT COUNT(*) FROM companies")).fetchone())[0]
    total_pdfs = (await (await db.execute("SELECT COUNT(*) FROM pdfs")).fetchone())[0]
    total_extracted = (await (await db.execute("SELECT COUNT(DISTINCT pdf_id) FROM extracted_data")).fetchone())[0]

    return ProjectResponse(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        total_companies=total_companies,
        total_pdfs=total_pdfs,
        total_extracted=total_extracted,
    )
