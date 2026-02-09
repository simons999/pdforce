"""
Seed the database with realistic test data for development and demos.

Usage:
    cd backend
    python -m scripts.seed_test_data
"""

import asyncio
import random
import uuid
from datetime import datetime, timezone

from app.core.database import init_db, get_db, close_db
from app.services.file_service import init_directories, ensure_company_dirs


def _id(prefix: str) -> str:
    return f"{prefix}{uuid.uuid4().hex[:8]}"


# ---------------------------------------------------------------------------
# Company definitions
# ---------------------------------------------------------------------------

COMPANIES = [
    ("Klarna Payments AB", "5591091345", "fintech"),
    ("Northmill Bank AB", "5568870985", "fintech"),
    ("Tink AB", "5568756689", "fintech"),
    ("Teamtailor AB", "5569049092", "hr_tech"),
    ("Alva Labs AB", "5591382306", "hr_tech"),
    ("Sana Labs AB", "5591042447", "hr_tech"),
    ("Grafana Labs AB", "5591429453", "developer_tools"),
    ("Normative AB", "5591092780", "developer_tools"),
    ("Metadev Systems AB", "5569871214", "ecommerce_saas"),
    ("Centra Commerce AB", "5591201635", "ecommerce_saas"),
]

YEARS = [2021, 2022, 2023]

# 9 validation checks that match what validation_service produces
VALIDATION_CHECKS = [
    ("balance_sheet_identity", "critical", "Assets = Equity + Liabilities: OK"),
    ("income_consistency_operating", "critical", "Operating income consistent with revenue"),
    ("income_consistency_pretax", "critical", "Pre-tax income consistent with operating + financial"),
    ("income_consistency_net", "critical", "Net income = pre-tax + tax: OK"),
    ("net_income_crosscheck", "critical", "IS net_income matches BS net_income_equity"),
    ("required_fields", "critical", "All 7 required fields present"),
    ("sign_convention", "warning", "Sign conventions OK"),
    ("range_checks", "warning", "All ratios within expected ranges"),
    ("confidence", "info", "Average confidence: 92%"),
]


def _generate_financials(year: int, rng: random.Random):
    """Generate a full set of internally consistent financial fields."""

    # Income statement
    revenue = rng.uniform(5_000_000, 50_000_000)
    other_operating_income = round(revenue * rng.uniform(0.01, 0.05), 2)
    total_operating_income = round(revenue + other_operating_income, 2)

    raw_materials = -round(revenue * rng.uniform(0.10, 0.30), 2)
    personnel_costs = -round(revenue * rng.uniform(0.20, 0.40), 2)
    depreciation = -round(revenue * rng.uniform(0.03, 0.08), 2)
    other_operating_expenses = -round(revenue * rng.uniform(0.05, 0.15), 2)

    operating_income = round(
        total_operating_income + raw_materials + personnel_costs
        + depreciation + other_operating_expenses, 2
    )

    financial_income = round(rng.uniform(50_000, 500_000), 2)
    financial_expenses = -round(rng.uniform(100_000, 600_000), 2)

    income_before_tax = round(operating_income + financial_income + financial_expenses, 2)

    # Swedish corporate tax ~20.6%
    tax = -round(abs(income_before_tax) * 0.206, 2) if income_before_tax > 0 else round(abs(income_before_tax) * 0.206, 2)
    net_income = round(income_before_tax + tax, 2)

    # Balance sheet
    cash = round(rng.uniform(2_000_000, 15_000_000), 2)
    accounts_receivable = round(revenue * rng.uniform(0.08, 0.15), 2)
    other_receivables = round(rng.uniform(200_000, 1_000_000), 2)
    prepaid_expenses = round(rng.uniform(100_000, 500_000), 2)
    inventories = round(revenue * rng.uniform(0.0, 0.05), 2)
    current_assets = round(cash + accounts_receivable + other_receivables + prepaid_expenses + inventories, 2)

    intangible_assets = round(rng.uniform(1_000_000, 10_000_000), 2)
    tangible_assets = round(rng.uniform(500_000, 5_000_000), 2)
    financial_fixed_assets = round(rng.uniform(100_000, 2_000_000), 2)
    non_current_assets = round(intangible_assets + tangible_assets + financial_fixed_assets, 2)

    total_assets = round(current_assets + non_current_assets, 2)

    # Equity
    share_capital = round(rng.uniform(100_000, 1_000_000), 2)
    retained_earnings = round(rng.uniform(1_000_000, 20_000_000), 2)
    net_income_equity = net_income  # must match IS net_income for crosscheck
    total_equity = round(share_capital + retained_earnings + net_income_equity, 2)

    # Liabilities — force total_assets = total_equity + total_liabilities exactly
    total_liabilities = round(total_assets - total_equity, 2)

    # Split liabilities into sub-items that sum to total_liabilities
    non_current_liabilities = round(total_liabilities * rng.uniform(0.3, 0.5), 2)
    remaining = round(total_liabilities - non_current_liabilities, 2)
    accounts_payable = round(remaining * rng.uniform(0.2, 0.4), 2)
    other_current_liabilities = round(remaining * rng.uniform(0.2, 0.3), 2)
    accrued_expenses = round(remaining - accounts_payable - other_current_liabilities, 2)
    current_liabilities = round(remaining, 2)

    return [
        # Income statement
        ("income_statement", "revenue", round(revenue, 2)),
        ("income_statement", "other_operating_income", other_operating_income),
        ("income_statement", "total_operating_income", total_operating_income),
        ("income_statement", "raw_materials", raw_materials),
        ("income_statement", "personnel_costs", personnel_costs),
        ("income_statement", "depreciation", depreciation),
        ("income_statement", "other_operating_expenses", other_operating_expenses),
        ("income_statement", "operating_income", operating_income),
        ("income_statement", "financial_income", financial_income),
        ("income_statement", "financial_expenses", financial_expenses),
        ("income_statement", "income_before_tax", income_before_tax),
        ("income_statement", "tax", tax),
        ("income_statement", "net_income", net_income),
        # Balance sheet
        ("balance_sheet", "intangible_assets", intangible_assets),
        ("balance_sheet", "tangible_assets", tangible_assets),
        ("balance_sheet", "financial_fixed_assets", financial_fixed_assets),
        ("balance_sheet", "non_current_assets", non_current_assets),
        ("balance_sheet", "inventories", inventories),
        ("balance_sheet", "accounts_receivable", accounts_receivable),
        ("balance_sheet", "other_receivables", other_receivables),
        ("balance_sheet", "prepaid_expenses", prepaid_expenses),
        ("balance_sheet", "cash", cash),
        ("balance_sheet", "current_assets", current_assets),
        ("balance_sheet", "total_assets", total_assets),
        ("balance_sheet", "share_capital", share_capital),
        ("balance_sheet", "retained_earnings", retained_earnings),
        ("balance_sheet", "net_income_equity", net_income_equity),
        ("balance_sheet", "total_equity", total_equity),
        ("balance_sheet", "non_current_liabilities", non_current_liabilities),
        ("balance_sheet", "accounts_payable", accounts_payable),
        ("balance_sheet", "other_current_liabilities", other_current_liabilities),
        ("balance_sheet", "accrued_expenses", accrued_expenses),
        ("balance_sheet", "current_liabilities", current_liabilities),
        ("balance_sheet", "total_liabilities", total_liabilities),
    ]


async def seed():
    """Populate the database with realistic test data."""
    init_directories()
    await init_db()
    db = await get_db()

    # Skip if already seeded
    row = await db.fetch_one("SELECT COUNT(*) FROM companies")
    if row[0] > 0:
        print(f"Database already has {row[0]} companies — skipping seed.")
        await close_db()
        return

    rng = random.Random(42)  # deterministic for reproducibility
    now = datetime.now(timezone.utc).isoformat()

    companies_created = 0
    pdfs_created = 0
    extracted_rows = 0
    funding_created = 0
    validation_created = 0

    for name, org_number, sector in COMPANIES:
        company_id = _id("comp_")

        await db.execute(
            "INSERT INTO companies (id, name, org_number, sector, notes, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (company_id, name, org_number, sector, "", now, now),
        )
        companies_created += 1

        # Create company directories on disk
        ensure_company_dirs(org_number, name)

        for year in YEARS:
            pdf_id = _id("pdf_")
            filename = f"{org_number}-arsredovisning-{year}.pdf"

            await db.execute(
                "INSERT INTO pdfs (id, company_id, filename, original_filename, "
                "fiscal_year, file_path, status, quality_score, attempt_count, "
                "processing_started_at, processing_completed_at, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, 'passed', ?, 1, ?, ?, ?, ?)",
                (
                    pdf_id, company_id, filename, filename,
                    year, f"pdfs/{org_number}/{filename}", 85 + rng.randint(0, 14),
                    now, now, now, now,
                ),
            )
            pdfs_created += 1

            # Financial data
            fields = _generate_financials(year, rng)
            for field_category, field_key, field_value in fields:
                await db.execute(
                    "INSERT INTO extracted_data "
                    "(id, pdf_id, company_id, fiscal_year, field_category, "
                    "field_key, field_value, unit, confidence_score, source_page) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, 'SEK', ?, ?)",
                    (
                        _id("ext_"), pdf_id, company_id, year,
                        field_category, field_key, field_value,
                        round(rng.uniform(85, 99), 1),
                        rng.randint(1, 5),
                    ),
                )
                extracted_rows += 1

            # Validation results — all 9 checks passing
            for check_name, _category, detail in VALIDATION_CHECKS:
                await db.execute(
                    "INSERT INTO validation_results (id, pdf_id, check_name, passed, detail) "
                    "VALUES (?, ?, ?, ?, ?)",
                    (_id("val_"), pdf_id, check_name, True, detail),
                )
                validation_created += 1

        # Funding rounds: seed + series_a
        seed_date = f"20{rng.randint(18, 20)}-{rng.randint(1,12):02d}-{rng.randint(1,28):02d}"
        seed_amount = round(rng.uniform(2_000_000, 15_000_000), 2)
        await db.execute(
            "INSERT INTO funding_rounds "
            "(id, company_id, round_type, date, amount, currency, amount_sek, "
            "valuation, lead_investor, other_investors, source_url, notes) "
            "VALUES (?, ?, 'seed', ?, ?, 'SEK', ?, ?, ?, '', '', '')",
            (
                _id("fund_"), company_id, seed_date,
                seed_amount, seed_amount,
                round(seed_amount * rng.uniform(3, 6), 2),
                rng.choice(["EQT Ventures", "Creandum", "Northzone", "Verdane", "Kinnevik"]),
            ),
        )
        funding_created += 1

        series_a_date = f"20{rng.randint(21, 23)}-{rng.randint(1,12):02d}-{rng.randint(1,28):02d}"
        series_a_amount = round(rng.uniform(20_000_000, 80_000_000), 2)
        await db.execute(
            "INSERT INTO funding_rounds "
            "(id, company_id, round_type, date, amount, currency, amount_sek, "
            "valuation, lead_investor, other_investors, source_url, notes) "
            "VALUES (?, ?, 'series_a', ?, ?, 'SEK', ?, ?, ?, '', '', '')",
            (
                _id("fund_"), company_id, series_a_date,
                series_a_amount, series_a_amount,
                round(series_a_amount * rng.uniform(4, 8), 2),
                rng.choice(["Sequoia Capital", "Accel", "Index Ventures", "Atomico", "General Atlantic"]),
            ),
        )
        funding_created += 1

    await db.commit()
    await close_db()

    print(f"Seed complete!")
    print(f"  Companies:          {companies_created}")
    print(f"  PDFs:               {pdfs_created}")
    print(f"  Extracted data:     {extracted_rows}")
    print(f"  Funding rounds:     {funding_created}")
    print(f"  Validation results: {validation_created}")


if __name__ == "__main__":
    asyncio.run(seed())
