from datetime import datetime

from pydantic import BaseModel, Field


# ── Sector ────────────────────────────────────────────────────────────────────

class SectorCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    slug: str = Field(..., min_length=1, max_length=100)
    color: str = Field(..., min_length=4, max_length=9)


class SectorResponse(BaseModel):
    id: str
    name: str
    slug: str
    color: str
    created_at: datetime


# ── Project ────────────────────────────────────────────────────────────────────

class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: str | None = None


class ProjectResponse(BaseModel):
    id: str
    name: str
    description: str | None
    created_at: datetime
    updated_at: datetime
    total_companies: int = 0
    total_pdfs: int = 0
    total_extracted: int = 0


# ── Company ────────────────────────────────────────────────────────────────────

class CompanyCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=300)
    org_number: str = Field(..., min_length=1, max_length=20)
    sector: str = Field(..., min_length=1, max_length=100)
    notes: str = ""


class CompanyUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=300)
    org_number: str | None = Field(None, min_length=1, max_length=20)
    sector: str | None = None
    notes: str | None = None


class CompanyResponse(BaseModel):
    id: str
    name: str
    org_number: str
    sector: str
    notes: str
    created_at: datetime
    updated_at: datetime
    pdf_count: int = 0
    years_covered: list[int] = []
    extraction_status: dict[str, int] = {}


class BulkImportSummary(BaseModel):
    imported: int
    skipped: int
    errors: list[str]


# ── Settings ───────────────────────────────────────────────────────────────────

class SettingsResponse(BaseModel):
    oauth_token_set: bool
    max_retries: int
    confidence_threshold: int
    ai_model: str
    auto_learn: bool
    ai_mode: str
    ai_delay_seconds: float


class SettingsUpdate(BaseModel):
    oauth_token: str | None = None
    max_retries: int | None = Field(None, ge=1, le=10)
    confidence_threshold: int | None = Field(None, ge=0, le=100)
    ai_model: str | None = None
    auto_learn: bool | None = None
    ai_mode: str | None = Field(None, pattern="^(sdk|cli)$")
    ai_delay_seconds: float | None = Field(None, ge=0, le=30)


# ── Extraction ────────────────────────────────────────────────────────────────

class ExtractedFieldResponse(BaseModel):
    field_key: str
    field_category: str
    value: float
    confidence: int
    source_page: int
    matched_term: str
    match_type: str
    raw_text: str


class UnmappedRowResponse(BaseModel):
    page: int
    text: str
    value: str


class ExtractionResultResponse(BaseModel):
    success: bool
    fiscal_year: int
    unit_multiplier: int
    fields: list[ExtractedFieldResponse]
    unmapped_rows: list[UnmappedRowResponse]
    warnings: list[str]
    tables_found: int
    income_statement_found: bool
    balance_sheet_found: bool


# ── AI Verification ───────────────────────────────────────────────────────────

class AIConnectionTestResponse(BaseModel):
    success: bool
    mode: str
    model: str
    error: str | None = None


class AIVerifiedField(BaseModel):
    field_key: str
    field_category: str
    value: float
    confidence: int
    note: str = ""


class AICorrectedField(BaseModel):
    field_key: str
    field_category: str
    value: float
    old_value: float | None = None
    confidence: int
    note: str = ""


class AINewField(BaseModel):
    field_key: str
    field_category: str
    value: float
    confidence: int
    note: str = ""
    matched_term: str = ""


class AIFlaggedField(BaseModel):
    field_key: str
    field_category: str
    value: float
    confidence: int
    note: str = ""


class AIKnowledgeUpdate(BaseModel):
    type: str
    term: str | None = None
    maps_to: str | None = None
    content: str | None = None
    note: str | None = None


class AIVerificationResponse(BaseModel):
    verified_fields: list[AIVerifiedField] = []
    corrected_fields: list[AICorrectedField] = []
    new_fields: list[AINewField] = []
    flagged_fields: list[AIFlaggedField] = []
    notes: str = ""
    knowledge_updates: list[AIKnowledgeUpdate] = []
    error: str | None = None


# ── Health ─────────────────────────────────────────────────────────────────────

# ── Pipeline ──────────────────────────────────────────────────────────────────

class PipelineStartRequest(BaseModel):
    company_ids: list[str] | None = None
    mode: str = Field("full", pattern="^(full|retry_failed_only)$")


class PipelineCurrentPdf(BaseModel):
    pdf_id: str
    company_name: str
    year: int
    stage: str
    attempt: int


class PipelineProgress(BaseModel):
    total: int
    completed: int
    passed: int
    failed: int
    manual_review: int
    remaining: int
    estimated_minutes_left: float


class PipelineStatusResponse(BaseModel):
    state: str
    current_pdf: PipelineCurrentPdf | None
    progress: PipelineProgress
    started_at: str | None
    elapsed_seconds: float


class ProcessingLogEntry(BaseModel):
    id: int
    pdf_id: str | None
    company_id: str | None
    event_type: str
    message: str
    created_at: datetime


# ── Data Retrieval ────────────────────────────────────────────────────────────

class ExtractedDataRow(BaseModel):
    id: str
    pdf_id: str
    company_id: str
    fiscal_year: int
    field_category: str
    field_key: str
    field_value: float | None
    unit: str
    confidence_score: float
    source_page: int | None
    created_at: datetime


class ValidationResultRow(BaseModel):
    id: str
    pdf_id: str
    check_name: str
    passed: bool
    detail: str | None
    created_at: datetime


class PdfDataResponse(BaseModel):
    pdf_id: str
    fiscal_year: int | None
    status: str
    extracted_data: list[ExtractedDataRow]
    validation_results: list[ValidationResultRow]


class CompanyDataResponse(BaseModel):
    company_id: str
    company_name: str
    pdfs: list[PdfDataResponse]


# ── Validation ────────────────────────────────────────────────────────────────

class ValidationCheckResult(BaseModel):
    name: str
    category: str
    passed: bool
    detail: str
    affected_fields: list[str] = []


class PdfValidationResponse(BaseModel):
    pdf_id: str
    overall_passed: bool
    quality_score: int
    checks: list[ValidationCheckResult]
    required_missing: list[str]
    field_count: int
    attempts: int


class CommonFailure(BaseModel):
    check: str
    count: int


class ValidationSummaryResponse(BaseModel):
    total_pdfs: int
    passed: int
    failed: int
    manual_review: int
    not_processed: int
    avg_quality_score: float
    most_common_failures: list[CommonFailure]


# ── Company Detail ────────────────────────────────────────────────────────────

class FieldUpdateRequest(BaseModel):
    field_key: str = Field(..., min_length=1)
    field_category: str = Field(..., pattern="^(income_statement|balance_sheet)$")
    value: float
    reason: str = ""


# ── Knowledge Base ────────────────────────────────────────────────────────────

class TermMappingCreate(BaseModel):
    term: str = Field(..., min_length=1)
    maps_to: str = Field(..., min_length=1)
    category: str = Field(..., pattern="^(income_statement|balance_sheet)$")
    note: str = ""


class LessonCreate(BaseModel):
    category: str = Field(
        ..., pattern="^(extraction|validation|term_mapping|unit|format|general)$"
    )
    issue: str = Field(..., min_length=1)
    solution: str = Field(..., min_length=1)


class LessonUpdate(BaseModel):
    category: str | None = None
    issue: str | None = None
    solution: str | None = None


class LessonRating(BaseModel):
    useful: bool


class KBResetConfirm(BaseModel):
    confirm: bool


# ── Health ─────────────────────────────────────────────────────────────────────

# ── Export ─────────────────────────────────────────────────────────────────────

class ExportRequest(BaseModel):
    formats: list[str] = Field(
        ..., min_length=1, description="Export formats: xlsx, csv, xml"
    )
    company_ids: list[str] | None = None
    include_validation_log: bool = True
    include_data_dictionary: bool = True
    csv_format: str = Field("both", pattern="^(tidy|wide|both)$")


class ExportFileInfo(BaseModel):
    name: str
    format: str
    size_bytes: int
    path: str


class ExportResponse(BaseModel):
    export_id: str
    status: str
    created_at: str
    company_count: int
    files: list[ExportFileInfo]


class ExportHistoryEntry(BaseModel):
    id: str
    status: str
    formats: str
    company_count: int | None
    file_count: int | None
    total_size_bytes: int | None
    created_at: str


# ── Combined Export ───────────────────────────────────────────────────────────

class CombinedExportRequest(BaseModel):
    formats: list[str] = Field(
        ..., min_length=1, description="Export formats: xlsx, csv, xml"
    )
    company_ids: list[str] | None = None
    include_r_script: bool = True
    include_data_dictionary: bool = True
    only_matched: bool = False


# ── Funding Rounds ────────────────────────────────────────────────────────────

class FundingRoundCreate(BaseModel):
    company_id: str = Field(..., min_length=1)
    round_type: str = Field(
        ...,
        pattern="^(pre_seed|seed|angel|series_a|series_b|series_c|"
        "series_d_plus|bridge|convertible_note|grant|debt|other)$",
    )
    date: str = Field(..., min_length=10, max_length=10)
    amount: float
    currency: str = "SEK"
    amount_sek: float | None = None
    valuation: float | None = None
    lead_investor: str | None = None
    other_investors: str | None = None
    source_url: str | None = None
    notes: str | None = None


class FundingRoundUpdate(BaseModel):
    round_type: str | None = None
    date: str | None = None
    amount: float | None = None
    currency: str | None = None
    amount_sek: float | None = None
    valuation: float | None = None
    lead_investor: str | None = None
    other_investors: str | None = None
    source_url: str | None = None
    notes: str | None = None


# ── Funding AI Extraction ─────────────────────────────────────────────────────

class FundingAIExtractRequest(BaseModel):
    text: str = Field(..., min_length=10)
    company_id: str | None = None


class FundingAIExtractAndImportRequest(BaseModel):
    text: str = Field(..., min_length=10)
    company_id: str | None = None
    min_confidence: float = Field(0.7, ge=0, le=1)


# ── AI Assistant ──────────────────────────────────────────────────────────────


class AssistantChatMessage(BaseModel):
    role: str = Field(..., pattern="^(user|assistant)$")
    content: str = Field(..., min_length=1)


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    context: dict = {}
    history: list[AssistantChatMessage] = []


class HealthResponse(BaseModel):
    status: str = "ok"
    database: str = "connected"
    version: str = "0.1.0"
