import json

from fastapi import APIRouter, HTTPException

from app.core.config import KNOWLEDGE_BASE_DIR
from app.core.database import get_db
from app.models.schemas import (
    AIVerificationResponse,
    ExtractionResultResponse,
    PdfDataResponse,
    PdfValidationResponse,
)
from app.services.ai_service import AIService
from app.services.extraction_service import ExtractionService, extract_tables_from_pdf
from app.services.validation_service import ValidationService

router = APIRouter()

_extraction_service = ExtractionService()
_ai_service = AIService()
_validation_service = ValidationService()


def _load_knowledge_base() -> dict:
    """Load the knowledge base JSON file."""
    kb_path = KNOWLEDGE_BASE_DIR / "knowledge_base.json"
    if kb_path.exists():
        try:
            return json.loads(kb_path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            pass
    return {"field_mappings": {}, "validation_rules": {}, "extraction_patterns": {}}


async def _get_pdf_row(pdf_id: str):
    """Fetch a PDF row or raise 404."""
    db = await get_db()
    cursor = await db.execute("SELECT * FROM pdfs WHERE id = ?", (pdf_id,))
    row = await cursor.fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="PDF not found")
    return row


def _require_fiscal_year(pdf_row):
    """Raise 400 if fiscal_year is not set."""
    if pdf_row["fiscal_year"] is None:
        raise HTTPException(
            status_code=400,
            detail="PDF has no fiscal_year set — cannot determine which column to extract",
        )
    return pdf_row["fiscal_year"]


@router.post(
    "/pdfs/{pdf_id}/extract-test",
    response_model=ExtractionResultResponse,
)
async def extract_test(pdf_id: str):
    """
    Run the extraction engine on a single PDF without saving results.

    Returns the full extraction result including mapped fields, unmapped rows,
    and warnings. Useful for testing and debugging extraction quality.
    """
    pdf_row = await _get_pdf_row(pdf_id)
    fiscal_year = _require_fiscal_year(pdf_row)
    result = await _extraction_service.extract_financial_data(pdf_row["file_path"], fiscal_year)
    return result


@router.post(
    "/pdfs/{pdf_id}/extract",
    response_model=ExtractionResultResponse,
)
async def extract_and_save(pdf_id: str):
    """
    Run the extraction engine on a single PDF and save results to the database.

    Clears any previous extraction data for this PDF before saving.
    """
    pdf_row = await _get_pdf_row(pdf_id)
    fiscal_year = _require_fiscal_year(pdf_row)
    company_id = pdf_row["company_id"]

    result = await _extraction_service.extract_financial_data(pdf_row["file_path"], fiscal_year)

    if result["success"]:
        await _extraction_service.save_extraction_results(
            pdf_id=pdf_id,
            company_id=company_id,
            fiscal_year=fiscal_year,
            results=result,
        )

    return result


@router.post(
    "/pdfs/{pdf_id}/verify",
    response_model=AIVerificationResponse,
)
async def verify_extraction(pdf_id: str):
    """
    Run AI verification on a PDF's extraction results.

    First runs the rule-based extraction (or uses existing results),
    then sends them to Claude for verification and correction.
    """
    pdf_row = await _get_pdf_row(pdf_id)
    fiscal_year = _require_fiscal_year(pdf_row)
    file_path = pdf_row["file_path"]

    # Get company name for context
    db = await get_db()
    cursor = await db.execute(
        "SELECT name FROM companies WHERE id = ?", (pdf_row["company_id"],)
    )
    company_row = await cursor.fetchone()
    company_name = company_row["name"] if company_row else "Unknown"

    # Run rule-based extraction
    extraction_results = await _extraction_service.extract_financial_data(file_path, fiscal_year)

    # Get raw PDF text for the AI
    _, full_text = extract_tables_from_pdf(file_path)

    # Load knowledge base
    knowledge_base = _load_knowledge_base()

    # Call AI verification
    ai_result = await _ai_service.verify_extraction(
        extraction_results=extraction_results,
        raw_pdf_text=full_text,
        fiscal_year=fiscal_year,
        company_name=company_name,
        knowledge_base=knowledge_base,
        pdf_id=pdf_id,
    )

    return AIVerificationResponse(**ai_result)


@router.post(
    "/pdfs/{pdf_id}/extract-and-verify",
    response_model=ExtractionResultResponse,
)
async def extract_and_verify(pdf_id: str):
    """
    Full pipeline: rule-based extraction + AI verification + merge + save.

    Runs extraction, sends to AI for verification, merges results,
    and saves the final data to the database.
    """
    pdf_row = await _get_pdf_row(pdf_id)
    fiscal_year = _require_fiscal_year(pdf_row)
    file_path = pdf_row["file_path"]
    company_id = pdf_row["company_id"]

    # Get company name
    db = await get_db()
    cursor = await db.execute(
        "SELECT name FROM companies WHERE id = ?", (company_id,)
    )
    company_row = await cursor.fetchone()
    company_name = company_row["name"] if company_row else "Unknown"

    # 1. Rule-based extraction
    extraction_results = await _extraction_service.extract_financial_data(file_path, fiscal_year)

    if not extraction_results["success"]:
        return extraction_results

    # 2. AI verification
    _, full_text = extract_tables_from_pdf(file_path)
    knowledge_base = _load_knowledge_base()

    ai_result = await _ai_service.verify_extraction(
        extraction_results=extraction_results,
        raw_pdf_text=full_text,
        fiscal_year=fiscal_year,
        company_name=company_name,
        knowledge_base=knowledge_base,
        pdf_id=pdf_id,
    )

    # 3. Merge results
    merged_fields = await _ai_service.merge_results(extraction_results, ai_result)

    # Update the extraction results with merged fields
    extraction_results["fields"] = merged_fields

    # Add AI notes to warnings if present
    if ai_result.get("notes"):
        extraction_results["warnings"].append(f"AI notes: {ai_result['notes']}")

    # 4. Save to database
    await _extraction_service.save_extraction_results(
        pdf_id=pdf_id,
        company_id=company_id,
        fiscal_year=fiscal_year,
        results=extraction_results,
    )

    return extraction_results


@router.get(
    "/pdfs/{pdf_id}/extracted-data",
    response_model=PdfDataResponse,
)
async def get_pdf_extracted_data(pdf_id: str):
    """Get all extracted data and validation results for a single PDF."""
    pdf_row = await _get_pdf_row(pdf_id)
    db = await get_db()

    cursor = await db.execute(
        "SELECT * FROM extracted_data WHERE pdf_id = ? ORDER BY field_category, field_key",
        (pdf_id,),
    )
    extracted_rows = [dict(r) for r in await cursor.fetchall()]

    cursor = await db.execute(
        "SELECT * FROM validation_results WHERE pdf_id = ? ORDER BY created_at",
        (pdf_id,),
    )
    validation_rows = [dict(r) for r in await cursor.fetchall()]

    return {
        "pdf_id": pdf_id,
        "fiscal_year": pdf_row["fiscal_year"],
        "status": pdf_row["status"],
        "extracted_data": extracted_rows,
        "validation_results": validation_rows,
    }


@router.get(
    "/pdfs/{pdf_id}/validation",
    response_model=PdfValidationResponse,
)
async def get_pdf_validation(pdf_id: str):
    """
    Get detailed validation results for a specific PDF.

    Runs validation on-the-fly against the current extracted data.
    """
    pdf_row = await _get_pdf_row(pdf_id)
    fiscal_year = pdf_row["fiscal_year"]
    company_id = pdf_row["company_id"]

    if fiscal_year is None:
        raise HTTPException(status_code=400, detail="PDF has no fiscal_year set")

    val_result = await _validation_service.validate_extraction(
        pdf_id, company_id, fiscal_year,
    )

    return {
        "pdf_id": pdf_id,
        "overall_passed": val_result["passed"],
        "quality_score": val_result["score"],
        "checks": val_result["checks"],
        "required_missing": val_result["required_missing"],
        "field_count": val_result["field_count"],
        "attempts": pdf_row["attempt_count"] or 0,
    }
