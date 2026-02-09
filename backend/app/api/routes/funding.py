"""Funding round CRUD routes for the FundFlow module."""

from fastapi import APIRouter, HTTPException, UploadFile, File, Query

from app.models.schemas import (
    FundingRoundCreate,
    FundingRoundUpdate,
    FundingAIExtractRequest,
    FundingAIExtractAndImportRequest,
)
from app.services.funding_service import funding_service
from app.services.funding_ai_service import funding_ai_service

router = APIRouter()


@router.get("/funding/rounds")
async def list_rounds(
    company_id: str | None = Query(None),
    sector: str | None = Query(None),
):
    """Get all funding rounds, optionally filtered by company or sector."""
    return await funding_service.get_all_rounds(
        company_id=company_id, sector=sector
    )


@router.get("/funding/overview")
async def get_funding_overview():
    """Get aggregate funding stats across all companies."""
    return await funding_service.get_funding_overview()


# ── AI Extraction (before path-param routes) ─────────────────────────────────

@router.post("/funding/ai-extract")
async def ai_extract_funding(body: FundingAIExtractRequest):
    """Extract structured funding rounds from raw text using AI."""
    result = await funding_ai_service.extract_from_text(
        text=body.text,
        target_company_id=body.company_id,
    )
    return result


@router.post("/funding/ai-extract-and-import")
async def ai_extract_and_import(body: FundingAIExtractAndImportRequest):
    """Extract funding rounds from text and auto-import above confidence threshold."""
    # Extract
    result = await funding_ai_service.extract_from_text(
        text=body.text,
        target_company_id=body.company_id,
    )

    if "error" in result:
        return result

    # Auto-import rounds above confidence threshold
    imported = 0
    skipped_low_confidence = 0
    skipped_no_match = 0
    skipped_no_date = 0
    import_errors: list[str] = []

    for company in result.get("companies_detected", []):
        company_id = company.get("matched_company_id")
        if not company_id:
            skipped_no_match += len(company.get("rounds", []))
            continue

        for rd in company.get("rounds", []):
            confidence = rd.get("confidence", 0)
            if confidence < body.min_confidence:
                skipped_low_confidence += 1
                continue

            if not rd.get("date"):
                skipped_no_date += 1
                continue

            try:
                amount = rd.get("amount", 0)
                amount_sek = rd.get("amount_sek")
                if amount_sek is None:
                    amount_sek = amount  # fallback

                await funding_service.add_round({
                    "company_id": company_id,
                    "round_type": rd.get("round_type", "other"),
                    "date": rd["date"],
                    "amount": amount,
                    "currency": rd.get("currency", "SEK"),
                    "amount_sek": amount_sek,
                    "valuation": rd.get("valuation"),
                    "lead_investor": rd.get("lead_investor"),
                    "other_investors": rd.get("other_investors"),
                    "source_url": None,
                    "notes": f"AI-extracted (confidence: {confidence:.0%})",
                })
                imported += 1
            except Exception as exc:
                import_errors.append(
                    f"{company.get('name', '?')} {rd.get('round_type', '?')}: {exc}"
                )

    result["import_results"] = {
        "imported": imported,
        "skipped_low_confidence": skipped_low_confidence,
        "skipped_no_match": skipped_no_match,
        "skipped_no_date": skipped_no_date,
        "errors": import_errors,
    }

    return result


@router.get("/funding/rounds/{company_id}")
async def get_company_rounds(company_id: str):
    """Get all funding rounds for a specific company."""
    return await funding_service.get_company_rounds(company_id)


@router.get("/funding/rounds/{company_id}/summary")
async def get_company_funding_summary(company_id: str):
    """Get funding summary stats for one company."""
    return await funding_service.get_company_funding_summary(company_id)


@router.post("/funding/rounds", status_code=201)
async def add_round(body: FundingRoundCreate):
    """Add a new funding round."""
    try:
        return await funding_service.add_round(body.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.put("/funding/rounds/{round_id}")
async def update_round(round_id: str, body: FundingRoundUpdate):
    """Update a funding round."""
    result = await funding_service.update_round(
        round_id, body.model_dump(exclude_unset=True)
    )
    if result is None:
        raise HTTPException(status_code=404, detail="Funding round not found")
    return result


@router.delete("/funding/rounds/{round_id}", status_code=204)
async def delete_round(round_id: str):
    """Delete a funding round."""
    deleted = await funding_service.delete_round(round_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Funding round not found")


@router.post("/funding/rounds/bulk-import")
async def bulk_import_rounds(file: UploadFile = File(...)):
    """Bulk import funding rounds from a CSV file."""
    if not file.filename or not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a .csv file")
    content = await file.read()
    return await funding_service.bulk_import(content)
