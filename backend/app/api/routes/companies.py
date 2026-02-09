import uuid

from fastapi import APIRouter, HTTPException, UploadFile, File, Query

from app.core.database import get_db
from app.models.schemas import (
    CompanyCreate,
    CompanyUpdate,
    CompanyResponse,
    CompanyDataResponse,
    BulkImportSummary,
    FieldUpdateRequest,
)
from app.services import company_service
from app.services.validation_service import ValidationService

router = APIRouter()


@router.get("/companies", response_model=list[CompanyResponse])
async def list_companies(
    sector: str | None = Query(None, description="Filter by sector"),
    search: str | None = Query(None, description="Search by company name"),
):
    """List all companies with optional sector and name filters."""
    return await company_service.list_companies(sector=sector, search=search)


@router.post("/companies", response_model=CompanyResponse, status_code=201)
async def create_company(data: CompanyCreate):
    """Create a new company and its folders on disk."""
    try:
        return await company_service.create_company(data)
    except Exception as exc:
        if "UNIQUE constraint" in str(exc):
            raise HTTPException(
                status_code=409,
                detail=f"A company with org_number '{data.org_number}' already exists",
            )
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/companies/bulk", response_model=BulkImportSummary)
async def bulk_import_companies(file: UploadFile = File(...)):
    """Bulk-import companies from a CSV file (columns: name,org_number,sector,notes)."""
    if not file.filename or not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a .csv file")
    content = await file.read()
    return await company_service.bulk_import(content)


@router.get("/companies/{company_id}", response_model=CompanyResponse)
async def get_company(company_id: str):
    """Get a single company by ID, including PDF stats."""
    company = await company_service.get_company(company_id)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")
    return company


@router.put("/companies/{company_id}", response_model=CompanyResponse)
async def update_company(company_id: str, data: CompanyUpdate):
    """Update a company's details."""
    company = await company_service.update_company(company_id, data)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")
    return company


@router.delete("/companies/{company_id}", status_code=204)
async def delete_company(company_id: str):
    """Delete a company and all associated data, PDFs, and folders."""
    deleted = await company_service.delete_company(company_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Company not found")


@router.get("/companies/{company_id}/data", response_model=CompanyDataResponse)
async def get_company_data(company_id: str):
    """Get all extracted data for a company, grouped by PDF."""
    company = await company_service.get_company(company_id)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")

    db = await get_db()

    # Get all PDFs for this company
    cursor = await db.execute(
        "SELECT id, fiscal_year, status FROM pdfs WHERE company_id = ? ORDER BY fiscal_year",
        (company_id,),
    )
    pdf_rows = await cursor.fetchall()

    pdfs = []
    for pdf_row in pdf_rows:
        pid = pdf_row["id"]

        cursor = await db.execute(
            "SELECT * FROM extracted_data WHERE pdf_id = ? ORDER BY field_category, field_key",
            (pid,),
        )
        extracted = [dict(r) for r in await cursor.fetchall()]

        cursor = await db.execute(
            "SELECT * FROM validation_results WHERE pdf_id = ? ORDER BY created_at",
            (pid,),
        )
        validations = [dict(r) for r in await cursor.fetchall()]

        pdfs.append({
            "pdf_id": pid,
            "fiscal_year": pdf_row["fiscal_year"],
            "status": pdf_row["status"],
            "extracted_data": extracted,
            "validation_results": validations,
        })

    return {
        "company_id": company_id,
        "company_name": company["name"],
        "pdfs": pdfs,
    }


# ── Helper: resolve pdf_id for a company+year ────────────────────────────────

async def _resolve_pdf_id(company_id: str, year: int) -> str | None:
    """Find the pdf_id for a company+year. Returns None if not found."""
    db = await get_db()
    cursor = await db.execute(
        "SELECT id FROM pdfs WHERE company_id = ? AND fiscal_year = ? LIMIT 1",
        (company_id, year),
    )
    row = await cursor.fetchone()
    return row["id"] if row else None


# ── Company Detail View endpoints ─────────────────────────────────────────────

@router.get("/companies/quality-matrix")
async def get_quality_matrix():
    """Get the full company × year quality score matrix for the heatmap."""
    db = await get_db()

    # All companies ordered by sector, then name
    cursor = await db.execute(
        "SELECT id, name, org_number, sector FROM companies ORDER BY sector, name"
    )
    companies_raw = [dict(r) for r in await cursor.fetchall()]

    # All unique fiscal years
    cursor = await db.execute(
        "SELECT DISTINCT fiscal_year FROM pdfs WHERE fiscal_year IS NOT NULL ORDER BY fiscal_year"
    )
    all_years = [r["fiscal_year"] for r in await cursor.fetchall()]

    # Build per-company year data
    companies_out = []
    sector_groups: dict[str, list[str]] = {}

    for comp in companies_raw:
        cursor = await db.execute(
            "SELECT id, fiscal_year, status, quality_score FROM pdfs "
            "WHERE company_id = ? AND fiscal_year IS NOT NULL",
            (comp["id"],),
        )
        pdf_rows = await cursor.fetchall()

        years: dict[str, dict | None] = {}
        for yr in all_years:
            years[str(yr)] = None  # default: no data

        for pr in pdf_rows:
            fy = pr["fiscal_year"]
            # Count extracted fields
            cursor2 = await db.execute(
                "SELECT COUNT(*) FROM extracted_data WHERE pdf_id = ?", (pr["id"],)
            )
            field_count = (await cursor2.fetchone())[0]
            years[str(fy)] = {
                "quality_score": pr["quality_score"] or 0,
                "status": pr["status"],
                "field_count": field_count,
            }

        companies_out.append({
            "company_id": comp["id"],
            "company_name": comp["name"],
            "org_number": comp["org_number"],
            "sector": comp["sector"],
            "years": years,
        })

        sector_groups.setdefault(comp["sector"], []).append(comp["id"])

    return {
        "companies": companies_out,
        "all_years": all_years,
        "sector_groups": sector_groups,
    }


@router.put("/companies/{company_id}/data/{year}")
async def update_field(company_id: str, year: int, body: FieldUpdateRequest):
    """Update or insert a single extracted field value for a company-year."""
    company = await company_service.get_company(company_id)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")

    db = await get_db()
    pdf_id = await _resolve_pdf_id(company_id, year)

    if pdf_id is None:
        # No PDF for this year — create a virtual one
        pdf_id = f"manual_{company_id}_{year}"
        await db.execute(
            "INSERT OR IGNORE INTO pdfs (id, company_id, filename, original_filename, "
            "fiscal_year, file_path, status) VALUES (?, ?, ?, ?, ?, ?, 'manual_entry')",
            (pdf_id, company_id, f"manual-entry-{year}", f"manual-entry-{year}",
             year, ""),
        )
        await db.commit()

    # Check if field already exists
    cursor = await db.execute(
        "SELECT id, field_value FROM extracted_data WHERE pdf_id = ? AND field_key = ?",
        (pdf_id, body.field_key),
    )
    existing = await cursor.fetchone()

    old_value = None
    if existing:
        old_value = existing["field_value"]
        await db.execute(
            "UPDATE extracted_data SET field_value = ?, confidence_score = 100, "
            "source = 'manual' WHERE id = ?",
            (body.value, existing["id"]),
        )
    else:
        eid = f"ed_{uuid.uuid4().hex[:8]}"
        await db.execute(
            "INSERT INTO extracted_data (id, pdf_id, company_id, fiscal_year, "
            "field_category, field_key, field_value, confidence_score, source) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, 100, 'manual')",
            (eid, pdf_id, company_id, year, body.field_category,
             body.field_key, body.value),
        )

    # Log the change
    reason = body.reason or "Manual edit"
    msg = f"Field {body.field_key}: {old_value} → {body.value} ({reason})"
    await db.execute(
        "INSERT INTO processing_log (pdf_id, company_id, event_type, message) "
        "VALUES (?, ?, 'manual_edit', ?)",
        (pdf_id, company_id, msg),
    )
    await db.commit()

    return {
        "pdf_id": pdf_id,
        "field_key": body.field_key,
        "old_value": old_value,
        "new_value": body.value,
        "source": "manual",
    }


@router.post("/companies/{company_id}/data/{year}/create", status_code=201)
async def create_blank_year(company_id: str, year: int):
    """Create a blank year for manual data entry (virtual PDF, no extracted data)."""
    company = await company_service.get_company(company_id)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")

    # Check if a PDF already exists for this year
    existing_pdf_id = await _resolve_pdf_id(company_id, year)
    if existing_pdf_id:
        raise HTTPException(
            status_code=409,
            detail=f"Data already exists for {year} (pdf_id: {existing_pdf_id})",
        )

    db = await get_db()
    pdf_id = f"manual_{company_id}_{year}"
    await db.execute(
        "INSERT INTO pdfs (id, company_id, filename, original_filename, "
        "fiscal_year, file_path, status) VALUES (?, ?, ?, ?, ?, ?, 'manual_entry')",
        (pdf_id, company_id, f"manual-entry-{year}", f"manual-entry-{year}",
         year, ""),
    )
    await db.commit()

    return {
        "pdf_id": pdf_id,
        "year": year,
        "status": "manual_entry",
        "fields_entered": 0,
    }


@router.post("/companies/{company_id}/data/{year}/revalidate")
async def revalidate_year(company_id: str, year: int):
    """Re-run the full validation suite on a company-year's extracted data."""
    company = await company_service.get_company(company_id)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")

    pdf_id = await _resolve_pdf_id(company_id, year)
    if pdf_id is None:
        raise HTTPException(status_code=404, detail=f"No data for year {year}")

    validator = ValidationService()
    result = await validator.validate_extraction(pdf_id, company_id, year)

    # Update PDF status based on validation
    db = await get_db()
    new_status = "passed" if result["passed"] else "failed"
    await db.execute(
        "UPDATE pdfs SET status = ?, quality_score = ? WHERE id = ?",
        (new_status, result["score"], pdf_id),
    )
    await db.commit()

    return {
        "pdf_id": pdf_id,
        "overall_passed": result["passed"],
        "quality_score": result["score"],
        "checks": result["checks"],
        "required_missing": result["required_missing"],
        "field_count": result["field_count"],
    }
