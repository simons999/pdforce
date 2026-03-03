"""Review queue routes — surfaces PDFs that need manual review."""

from fastapi import APIRouter, HTTPException

from app.core.database import get_db
from app.core.financial_schema import _CATEGORY_FIELD_DICTS

router = APIRouter()


_ALL_SCHEMA_DICTS = {cat: fields for cat, fields in _CATEGORY_FIELD_DICTS}


def _build_label(field_key: str, category: str) -> str:
    """Build a display label like 'Nettoomsättning (Revenue)' from the schema."""
    schema = _ALL_SCHEMA_DICTS.get(category, {})
    defn = schema.get(field_key)
    if defn:
        return f"{defn['swedish_terms'][0]} ({defn['description']})"
    return field_key.replace("_", " ").title()


def _field_status(confidence: float) -> str:
    """Determine field status based on confidence score."""
    if confidence >= 70:
        return "passed"
    if confidence > 0:
        return "warning"
    return "missing"


@router.get("/review/queue")
async def get_review_queue():
    """Get all PDFs that need manual review, with extracted data and validation results."""
    db = await get_db()

    # Fetch PDFs with status failed or manual_review, joined with company info
    pdfs = await db.fetch_all(
        """SELECT p.id AS pdf_id, p.company_id, p.filename, p.original_filename,
                  p.fiscal_year, p.page_count, p.attempt_count, p.quality_score,
                  p.status,
                  c.name AS company_name, c.sector AS company_sector
           FROM pdfs p
           JOIN companies c ON p.company_id = c.id
           WHERE p.status IN ('failed', 'manual_review')
           ORDER BY p.updated_at DESC"""
    )

    if not pdfs:
        return {"items": []}

    items = []
    for pdf in pdfs:
        pdf_id = pdf["pdf_id"]

        # Fetch extracted data for this PDF
        extracted = await db.fetch_all(
            """SELECT field_key, field_category, field_value, confidence_score, source_page
               FROM extracted_data
               WHERE pdf_id = ?
               ORDER BY field_category, field_key""",
            (pdf_id,),
        )

        # Fetch validation results (failed checks)
        validations = await db.fetch_all(
            """SELECT check_name, passed, detail
               FROM validation_results
               WHERE pdf_id = ?
               ORDER BY passed ASC, created_at DESC""",
            (pdf_id,),
        )

        # Build validation_checks list
        validation_checks = []
        for v in validations:
            if not v["passed"]:
                validation_checks.append({
                    "type": "error",
                    "message": v["detail"] or v["check_name"],
                })
            else:
                # Include passed checks as info but don't show them as errors
                pass

        # Build extracted field maps
        extracted_map = {}
        for row in extracted:
            key = (row["field_category"], row["field_key"])
            extracted_map[key] = row

        # Build fields for all 4 categories from schema definitions
        category_fields: dict[str, list] = {}
        included_keys: set[tuple[str, str]] = set()

        for category, field_dict in _CATEGORY_FIELD_DICTS:
            fields_list = []
            for field_key, defn in field_dict.items():
                data = extracted_map.get((category, field_key))
                if data:
                    fields_list.append({
                        "field_path": field_key,
                        "label": _build_label(field_key, category),
                        "value": data["field_value"],
                        "raw_text": str(data["field_value"]) if data["field_value"] is not None else "",
                        "confidence": int(data["confidence_score"] or 0),
                        "status": _field_status(data["confidence_score"] or 0),
                        "source_page": data["source_page"] or 0,
                    })
                    included_keys.add((category, field_key))
                elif defn["required"]:
                    fields_list.append({
                        "field_path": field_key,
                        "label": _build_label(field_key, category),
                        "value": None,
                        "raw_text": "",
                        "confidence": 0,
                        "status": "missing",
                        "source_page": 0,
                    })
                    included_keys.add((category, field_key))
            category_fields[category] = fields_list

        # Add any dynamic (AI-discovered) fields not in the schema
        for (cat, fkey), data in extracted_map.items():
            if (cat, fkey) in included_keys:
                continue
            target_cat = cat if cat in category_fields else "other"
            category_fields.setdefault(target_cat, []).append({
                "field_path": fkey,
                "label": _build_label(fkey, cat),
                "value": data["field_value"],
                "raw_text": str(data["field_value"]) if data["field_value"] is not None else "",
                "confidence": int(data["confidence_score"] or 0),
                "status": _field_status(data["confidence_score"] or 0),
                "source_page": data["source_page"] or 0,
            })

        # Determine source_page from most common page in extracted data
        pages = [r["source_page"] for r in extracted if r["source_page"]]
        source_page = max(set(pages), key=pages.count) if pages else 1

        items.append({
            "pdf_id": pdf_id,
            "company_id": pdf["company_id"],
            "company_name": pdf["company_name"],
            "company_sector": pdf["company_sector"] or "",
            "year": pdf["fiscal_year"] or 0,
            "filename": pdf["original_filename"] or pdf["filename"],
            "quality_score": pdf["quality_score"] or 0,
            "attempt_count": pdf["attempt_count"] or 0,
            "validation_checks": validation_checks,
            "income_statement": category_fields.get("income_statement", []),
            "balance_sheet": category_fields.get("balance_sheet", []),
            "cashflow_statement": category_fields.get("cashflow_statement", []),
            "other": category_fields.get("other", []),
            "source_page": source_page,
            "total_pages": pdf["page_count"] or 1,
            "status": "pending",
        })

    return {"items": items}


@router.post("/review/{pdf_id}/approve")
async def approve_review_item(pdf_id: str):
    """Approve a PDF — sets its status to 'passed'."""
    db = await get_db()
    row = await db.fetch_one("SELECT id, status FROM pdfs WHERE id = ?", (pdf_id,))
    if not row:
        raise HTTPException(status_code=404, detail="PDF not found")

    await db.execute(
        "UPDATE pdfs SET status = 'passed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (pdf_id,),
    )
    await db.commit()
    return {"message": "PDF approved", "pdf_id": pdf_id}


@router.post("/review/{pdf_id}/reprocess")
async def reprocess_review_item(pdf_id: str):
    """Send a PDF back for reprocessing — resets status to 'queued'."""
    db = await get_db()
    row = await db.fetch_one("SELECT id, status FROM pdfs WHERE id = ?", (pdf_id,))
    if not row:
        raise HTTPException(status_code=404, detail="PDF not found")

    await db.execute(
        "UPDATE pdfs SET status = 'queued', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (pdf_id,),
    )
    await db.commit()
    return {"message": "PDF queued for reprocessing", "pdf_id": pdf_id}


@router.put("/review/{pdf_id}/field")
async def update_review_field(
    pdf_id: str,
    field_key: str,
    field_category: str,
    value: float,
):
    """Manually update a single extracted field value."""
    db = await get_db()

    # Verify PDF exists
    row = await db.fetch_one("SELECT id FROM pdfs WHERE id = ?", (pdf_id,))
    if not row:
        raise HTTPException(status_code=404, detail="PDF not found")

    # Update the field value
    result = await db.execute(
        """UPDATE extracted_data
           SET field_value = ?, confidence_score = 100, source = 'manual',
               created_at = CURRENT_TIMESTAMP
           WHERE pdf_id = ? AND field_key = ? AND field_category = ?""",
        (value, pdf_id, field_key, field_category),
    )
    await db.commit()

    return {"message": "Field updated", "pdf_id": pdf_id, "field_key": field_key}
