import csv
import io
import uuid
from datetime import datetime, timezone

from app.core.database import get_db
from app.models.schemas import CompanyCreate, CompanyUpdate, CompanyResponse, BulkImportSummary
from app.services.file_service import ensure_company_dirs, remove_company_dirs
from app.services.sector_service import get_valid_slugs


def _new_id() -> str:
    return f"comp_{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _enrich_company(row) -> CompanyResponse:
    """Add pdf_count, years_covered, and extraction_status to a company row."""
    db = await get_db()
    company_id = row["id"]

    count_row = await db.fetch_one(
        "SELECT COUNT(*) FROM pdfs WHERE company_id = ?", (company_id,)
    )
    pdf_count = count_row[0]

    year_rows = await db.fetch_all(
        "SELECT DISTINCT fiscal_year FROM pdfs WHERE company_id = ? AND fiscal_year IS NOT NULL ORDER BY fiscal_year",
        (company_id,),
    )
    years_covered = [r[0] for r in year_rows]

    status_rows = await db.fetch_all(
        "SELECT status, COUNT(*) as cnt FROM pdfs WHERE company_id = ? GROUP BY status",
        (company_id,),
    )
    extraction_status = {r["status"]: r["cnt"] for r in status_rows}

    return CompanyResponse(
        id=row["id"],
        name=row["name"],
        org_number=row["org_number"],
        sector=row["sector"],
        notes=row["notes"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        pdf_count=pdf_count,
        years_covered=years_covered,
        extraction_status=extraction_status,
    )


async def list_companies(
    sector: str | None = None, search: str | None = None
) -> list[CompanyResponse]:
    """Return all companies, optionally filtered by sector and/or name search."""
    from app.core.config import IS_POSTGRES

    db = await get_db()
    query = "SELECT * FROM companies WHERE 1=1"
    params: list[str] = []

    if sector:
        query += " AND sector = ?"
        params.append(sector)
    if search:
        if IS_POSTGRES:
            query += " AND name ILIKE ?"
        else:
            query += " AND name LIKE ?"
        params.append(f"%{search}%")

    query += " ORDER BY name"
    rows = await db.fetch_all(query, params)
    return [await _enrich_company(r) for r in rows]


async def get_company(company_id: str) -> CompanyResponse | None:
    """Get a single company by ID."""
    db = await get_db()
    row = await db.fetch_one("SELECT * FROM companies WHERE id = ?", (company_id,))
    if row is None:
        return None
    return await _enrich_company(row)


async def create_company(data: CompanyCreate) -> CompanyResponse:
    """Insert a new company, create its folders, and return it."""
    valid = await get_valid_slugs()
    if data.sector not in valid:
        raise ValueError(f"Invalid sector '{data.sector}' — must be one of {sorted(valid)}")

    db = await get_db()
    company_id = _new_id()
    now = _now_iso()

    await db.execute(
        """INSERT INTO companies (id, name, org_number, sector, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (company_id, data.name, data.org_number, data.sector, data.notes, now, now),
    )
    await db.commit()

    ensure_company_dirs(data.org_number, data.name)

    return await get_company(company_id)  # type: ignore[return-value]


async def update_company(company_id: str, data: CompanyUpdate) -> CompanyResponse | None:
    """Update fields on an existing company."""
    if data.sector is not None:
        valid = await get_valid_slugs()
        if data.sector not in valid:
            raise ValueError(f"Invalid sector '{data.sector}' — must be one of {sorted(valid)}")

    db = await get_db()
    existing = await db.fetch_one("SELECT * FROM companies WHERE id = ?", (company_id,))
    if existing is None:
        return None

    fields: list[str] = []
    values: list[str] = []
    for field in ("name", "org_number", "sector", "notes"):
        val = getattr(data, field, None)
        if val is not None:
            fields.append(f"{field} = ?")
            values.append(val)

    if fields:
        fields.append("updated_at = ?")
        values.append(_now_iso())
        values.append(company_id)
        await db.execute(
            f"UPDATE companies SET {', '.join(fields)} WHERE id = ?", values
        )
        await db.commit()

    return await get_company(company_id)


async def delete_company(company_id: str) -> bool:
    """Delete a company and all associated data + folders. Returns True if found."""
    db = await get_db()
    row = await db.fetch_one("SELECT * FROM companies WHERE id = ?", (company_id,))
    if row is None:
        return False

    org_number = row["org_number"]
    name = row["name"]

    # Cascade is on in the schema, but we also delete processing_log explicitly
    # since it references company_id directly (not via cascade from pdfs).
    await db.execute("DELETE FROM processing_log WHERE company_id = ?", (company_id,))
    await db.execute("DELETE FROM companies WHERE id = ?", (company_id,))
    await db.commit()

    remove_company_dirs(org_number, name)
    return True


async def bulk_import(csv_bytes: bytes) -> BulkImportSummary:
    """Import companies from CSV content. Expects columns: name,org_number,sector,notes."""
    text = csv_bytes.decode("utf-8-sig")  # handle BOM
    reader = csv.DictReader(io.StringIO(text))

    valid_sectors = await get_valid_slugs()
    imported = 0
    skipped = 0
    errors: list[str] = []

    for i, row in enumerate(reader, start=2):  # row 1 is the header
        name = (row.get("name") or "").strip()
        org_number = (row.get("org_number") or "").strip()
        sector = (row.get("sector") or "").strip()
        notes = (row.get("notes") or "").strip()

        if not name or not org_number or not sector:
            errors.append(f"Row {i}: missing required field (name, org_number, or sector)")
            continue

        if sector not in valid_sectors:
            errors.append(f"Row {i}: invalid sector '{sector}' — must be one of {sorted(valid_sectors)}")
            continue

        # Check for duplicate org_number
        db = await get_db()
        existing = await db.fetch_one(
            "SELECT id FROM companies WHERE org_number = ?", (org_number,)
        )
        if existing:
            skipped += 1
            continue

        try:
            await create_company(CompanyCreate(
                name=name, org_number=org_number, sector=sector, notes=notes
            ))
            imported += 1
        except Exception as exc:
            errors.append(f"Row {i}: {exc}")

    return BulkImportSummary(imported=imported, skipped=skipped, errors=errors)
