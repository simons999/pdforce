import uuid

from app.core.database import get_db
from app.models.schemas import SectorCreate, SectorResponse


def _new_id() -> str:
    return f"sect_{uuid.uuid4().hex[:8]}"


async def list_sectors() -> list[SectorResponse]:
    """Return all sectors ordered by name."""
    db = await get_db()
    cursor = await db.execute("SELECT * FROM sectors ORDER BY name")
    rows = await cursor.fetchall()
    return [
        SectorResponse(
            id=r["id"],
            name=r["name"],
            slug=r["slug"],
            color=r["color"],
            created_at=r["created_at"],
        )
        for r in rows
    ]


async def create_sector(data: SectorCreate) -> SectorResponse:
    """Insert a new sector and return it."""
    db = await get_db()
    sector_id = _new_id()
    await db.execute(
        "INSERT INTO sectors (id, name, slug, color) VALUES (?, ?, ?, ?)",
        (sector_id, data.name, data.slug, data.color),
    )
    await db.commit()

    cursor = await db.execute("SELECT * FROM sectors WHERE id = ?", (sector_id,))
    row = await cursor.fetchone()
    return SectorResponse(
        id=row["id"],
        name=row["name"],
        slug=row["slug"],
        color=row["color"],
        created_at=row["created_at"],
    )


async def delete_sector(sector_id: str) -> bool | str:
    """Delete a sector by id. Returns True on success, an error string if in use, or False if not found."""
    db = await get_db()
    cursor = await db.execute("SELECT * FROM sectors WHERE id = ?", (sector_id,))
    row = await cursor.fetchone()
    if row is None:
        return False

    # Check if any companies use this sector slug
    cursor = await db.execute(
        "SELECT COUNT(*) FROM companies WHERE sector = ?", (row["slug"],)
    )
    count = (await cursor.fetchone())[0]
    if count > 0:
        return f"Cannot delete sector '{row['name']}': {count} company(ies) still use it"

    await db.execute("DELETE FROM sectors WHERE id = ?", (sector_id,))
    await db.commit()
    return True


async def get_valid_slugs() -> set[str]:
    """Return set of all sector slugs for validation."""
    db = await get_db()
    cursor = await db.execute("SELECT slug FROM sectors")
    rows = await cursor.fetchall()
    return {r["slug"] for r in rows}
