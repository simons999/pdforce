"""
Export engine — generates XLSX, CSV, XML, and Markdown from extracted financial data.

Supports:
- Multi-sheet Excel with professional formatting
- Tidy + wide CSV (UTF-8 BOM)
- Structured XML via lxml
- Thesis-ready data dictionary markdown
"""

import csv
import io
import json
import logging
import os
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import openpyxl
from lxml import etree
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side, numbers
from openpyxl.utils import get_column_letter

from app.core.config import EXPORT_DIR
from app.core.database import get_db
from app.core.financial_schema import (
    BALANCE_SHEET_FIELDS,
    INCOME_STATEMENT_FIELDS,
)

logger = logging.getLogger(__name__)

# ── Column ordering ──────────────────────────────────────────────────────────

IS_FIELD_ORDER = [
    "revenue",
    "other_operating_income",
    "total_operating_income",
    "raw_materials",
    "personnel_costs",
    "depreciation",
    "other_operating_expenses",
    "operating_income",
    "financial_income",
    "financial_expenses",
    "income_before_tax",
    "appropriations",
    "tax",
    "net_income",
]

BS_FIELD_ORDER = [
    "intangible_assets",
    "tangible_assets",
    "financial_fixed_assets",
    "non_current_assets",
    "inventories",
    "accounts_receivable",
    "other_receivables",
    "prepaid_expenses",
    "cash",
    "current_assets",
    "total_assets",
    "share_capital",
    "retained_earnings",
    "net_income_equity",
    "total_equity",
    "untaxed_reserves",
    "provisions",
    "non_current_liabilities",
    "accounts_payable",
    "other_current_liabilities",
    "accrued_expenses",
    "current_liabilities",
    "total_liabilities",
]

ALL_FIELDS = IS_FIELD_ORDER + BS_FIELD_ORDER

# ── Excel styles ─────────────────────────────────────────────────────────────

_HEADER_FONT = Font(bold=True, size=11)
_FILL_META = PatternFill(start_color="D6E4F0", end_color="D6E4F0", fill_type="solid")
_FILL_INCOME = PatternFill(start_color="D5E8D4", end_color="D5E8D4", fill_type="solid")
_FILL_BALANCE = PatternFill(start_color="FFF2CC", end_color="FFF2CC", fill_type="solid")
_FILL_RATIOS = PatternFill(start_color="E1D5E7", end_color="E1D5E7", fill_type="solid")
_FILL_GREEN = PatternFill(start_color="C6EFCE", end_color="C6EFCE", fill_type="solid")
_FILL_RED = PatternFill(start_color="FFC7CE", end_color="FFC7CE", fill_type="solid")
_FILL_YELLOW = PatternFill(start_color="FFEB9C", end_color="FFEB9C", fill_type="solid")
_THIN_BORDER = Border(
    bottom=Side(style="thin", color="D0D0D0"),
)
_FMT_SEK = "#,##0"
_FMT_PCT = "0.0%"
_FMT_RATIO = "0.00"


def _uid(prefix: str = "exp") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


def _auto_width(ws):
    """Set column widths based on content (capped at 30)."""
    for col_cells in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col_cells[0].column)
        for cell in col_cells:
            val = str(cell.value) if cell.value is not None else ""
            max_len = max(max_len, len(val))
        ws.column_dimensions[col_letter].width = min(max_len + 2, 30)


def _safe_div(numerator, denominator):
    """Divide safely — return None if either operand is None or denominator is 0."""
    if numerator is None or denominator is None or denominator == 0:
        return None
    return numerator / denominator


# ── Export Service ────────────────────────────────────────────────────────────


class ExportService:
    """Generates export files in multiple formats from extracted financial data."""

    # ── Data Gathering ───────────────────────────────────────────────────────

    async def gather_export_data(
        self, company_ids: list[str] | None = None
    ) -> dict:
        """
        Pull all data needed for export from the database.

        Only includes company-years with status 'passed' or 'manual_review'.
        """
        db = await get_db()

        # Fetch companies
        if company_ids:
            placeholders = ",".join("?" for _ in company_ids)
            rows = await db.execute(
                f"SELECT * FROM companies WHERE id IN ({placeholders})", company_ids
            )
        else:
            rows = await db.execute("SELECT * FROM companies ORDER BY name")
        companies_raw = [dict(r) for r in await rows.fetchall()]

        # Fetch PDFs with exportable status
        exportable = ("passed", "manual_review")
        companies_out: list[dict] = []

        for comp in companies_raw:
            pdf_rows = await db.execute(
                "SELECT * FROM pdfs WHERE company_id = ? AND status IN (?, ?) ORDER BY fiscal_year",
                (comp["id"], *exportable),
            )
            pdfs = [dict(r) for r in await pdf_rows.fetchall()]
            if not pdfs:
                continue  # skip companies with no exportable data

            years: dict[int, dict] = {}
            for pdf in pdfs:
                fy = pdf["fiscal_year"]
                if fy is None:
                    continue

                # Extracted data
                ed_rows = await db.execute(
                    "SELECT * FROM extracted_data WHERE pdf_id = ?", (pdf["id"],)
                )
                ed = [dict(r) for r in await ed_rows.fetchall()]

                is_data: dict[str, dict] = {}
                bs_data: dict[str, dict] = {}
                for row in ed:
                    entry = {
                        "value": row["field_value"],
                        "confidence": int(row["confidence_score"] or 0),
                    }
                    if row["field_category"] == "income_statement":
                        is_data[row["field_key"]] = entry
                    else:
                        bs_data[row["field_key"]] = entry

                # Validation results
                vr_rows = await db.execute(
                    "SELECT * FROM validation_results WHERE pdf_id = ?", (pdf["id"],)
                )
                vr = [dict(r) for r in await vr_rows.fetchall()]

                # Quality score — count critical failures
                critical_fails = sum(
                    1
                    for v in vr
                    if not v["passed"]
                    and v["check_name"]
                    in (
                        "balance_sheet_identity",
                        "income_consistency",
                        "net_income_crosscheck",
                        "required_fields",
                    )
                )
                warning_fails = sum(
                    1
                    for v in vr
                    if not v["passed"]
                    and v["check_name"]
                    not in (
                        "balance_sheet_identity",
                        "income_consistency",
                        "net_income_crosscheck",
                        "required_fields",
                        "confidence",
                    )
                )
                quality = max(0, 100 - critical_fails * 25 - warning_fails * 10)

                years[fy] = {
                    "pdf_id": pdf["id"],
                    "status": pdf["status"],
                    "attempt_count": pdf["attempt_count"],
                    "quality_score": quality,
                    "income_statement": is_data,
                    "balance_sheet": bs_data,
                    "validation_results": vr,
                }

            if years:
                companies_out.append(
                    {
                        "id": comp["id"],
                        "name": comp["name"],
                        "org_number": comp["org_number"],
                        "sector": comp["sector"],
                        "notes": comp["notes"] or "",
                        "years": years,
                    }
                )

        # Sort by company name
        companies_out.sort(key=lambda c: c["name"])

        return {"companies": companies_out}

    # ── Ratio Calculations ───────────────────────────────────────────────────

    def _get_val(self, year_data: dict, field_key: str) -> float | None:
        """Get a field value from a company-year, returning None if missing."""
        for cat in ("income_statement", "balance_sheet"):
            entry = year_data.get(cat, {}).get(field_key)
            if entry is not None:
                return entry["value"]
        return None

    def calculate_ratios(self, year_data: dict) -> dict:
        """Calculate all financial ratios for one company-year."""
        rev = self._get_val(year_data, "revenue")
        oi = self._get_val(year_data, "operating_income")
        ibt = self._get_val(year_data, "income_before_tax")
        ni = self._get_val(year_data, "net_income")
        tax = self._get_val(year_data, "tax")
        ta = self._get_val(year_data, "total_assets")
        te = self._get_val(year_data, "total_equity")
        ca = self._get_val(year_data, "current_assets")
        cl = self._get_val(year_data, "current_liabilities")
        tl = self._get_val(year_data, "total_liabilities")

        # Profitability
        operating_margin = _safe_div(oi, rev)
        net_margin = _safe_div(ni, rev)
        roe = _safe_div(ni, te)
        roa = _safe_div(ni, ta)

        # DuPont 5-component
        tax_burden = _safe_div(ni, ibt)
        interest_burden = _safe_div(ibt, oi)
        asset_turnover = _safe_div(rev, ta)
        equity_multiplier = _safe_div(ta, te)

        # Leverage & Liquidity
        equity_ratio = _safe_div(te, ta)
        debt_to_equity = _safe_div(tl, te)
        current_ratio = _safe_div(ca, cl)

        return {
            # Profitability
            "operating_margin": operating_margin,
            "net_margin": net_margin,
            "roe": roe,
            "roa": roa,
            # DuPont
            "tax_burden": tax_burden,
            "interest_burden": interest_burden,
            "dupont_operating_margin": operating_margin,
            "asset_turnover": asset_turnover,
            "equity_multiplier": equity_multiplier,
            # Leverage & Liquidity
            "equity_ratio": equity_ratio,
            "debt_to_equity": debt_to_equity,
            "current_ratio": current_ratio,
            # Flags
            "negative_equity": te is not None and te < 0,
        }

    def calculate_growth_rates(
        self, current_data: dict, previous_data: dict
    ) -> dict:
        """Calculate year-over-year growth rates."""

        def _growth(cur_key: str) -> float | None:
            cur = self._get_val(current_data, cur_key)
            prev = self._get_val(previous_data, cur_key)
            if cur is None or prev is None or prev == 0:
                return None
            return (cur - prev) / abs(prev)

        return {
            "revenue_growth_pct": _growth("revenue"),
            "asset_growth_pct": _growth("total_assets"),
            "equity_growth_pct": _growth("total_equity"),
        }

    def calculate_sustainable_growth(
        self, ratios: dict, growth_rates: dict
    ) -> dict:
        """
        Calculate SGR and growth gap.

        Assumes retention_ratio = 1.0 (startups don't pay dividends).
        """
        roe = ratios.get("roe")
        retention_ratio = 1.0  # assumed for startups
        sgr = roe * retention_ratio if roe is not None else None

        rev_growth = growth_rates.get("revenue_growth_pct")
        growth_gap = None
        if rev_growth is not None and sgr is not None:
            growth_gap = rev_growth - sgr

        return {
            "retention_ratio": retention_ratio,
            "sustainable_growth_rate": sgr,
            "growth_gap": growth_gap,
        }

    # ── XLSX Generation ──────────────────────────────────────────────────────

    async def generate_xlsx(
        self,
        data: dict,
        export_dir: Path,
        include_validation: bool,
        include_dictionary: bool,
    ) -> str:
        """Generate a multi-sheet Excel workbook. Returns the filename."""
        wb = openpyxl.Workbook()
        # Remove default sheet
        wb.remove(wb.active)

        self._create_raw_data_sheet(wb, data)
        self._create_by_category_sheet(wb, data)
        self._create_company_summary_sheet(wb, data)
        self._create_key_ratios_sheet(wb, data)
        if include_validation:
            self._create_validation_log_sheet(wb, data)
        self._create_metadata_sheet(wb, data)
        if include_dictionary:
            self._create_data_dictionary_sheet(wb)

        filename = "pdforce_export.xlsx"
        path = export_dir / filename
        wb.save(str(path))
        return filename

    def _create_raw_data_sheet(self, wb, data: dict):
        """Sheet 1: Financial Data — one row per company-year."""
        ws = wb.create_sheet("Financial Data")

        # Headers
        meta_headers = [
            "company_id",
            "company_name",
            "org_number",
            "sector",
            "fiscal_year",
            "status",
            "quality_score",
        ]
        all_headers = meta_headers + IS_FIELD_ORDER + BS_FIELD_ORDER

        for col_idx, header in enumerate(all_headers, 1):
            cell = ws.cell(row=1, column=col_idx, value=header)
            cell.font = _HEADER_FONT
            cell.border = _THIN_BORDER
            if col_idx <= len(meta_headers):
                cell.fill = _FILL_META
            elif col_idx <= len(meta_headers) + len(IS_FIELD_ORDER):
                cell.fill = _FILL_INCOME
            else:
                cell.fill = _FILL_BALANCE

        # Data rows
        row_idx = 2
        for comp in data["companies"]:
            for fy in sorted(comp["years"]):
                yd = comp["years"][fy]
                meta_vals = [
                    comp["id"],
                    comp["name"],
                    comp["org_number"],
                    comp["sector"],
                    fy,
                    yd["status"],
                    yd["quality_score"],
                ]
                for col_idx, val in enumerate(meta_vals, 1):
                    ws.cell(row=row_idx, column=col_idx, value=val)

                col_offset = len(meta_headers)
                for i, fk in enumerate(IS_FIELD_ORDER):
                    entry = yd["income_statement"].get(fk)
                    if entry is not None and entry["value"] is not None:
                        cell = ws.cell(
                            row=row_idx,
                            column=col_offset + i + 1,
                            value=entry["value"],
                        )
                        cell.number_format = _FMT_SEK

                col_offset += len(IS_FIELD_ORDER)
                for i, fk in enumerate(BS_FIELD_ORDER):
                    entry = yd["balance_sheet"].get(fk)
                    if entry is not None and entry["value"] is not None:
                        cell = ws.cell(
                            row=row_idx,
                            column=col_offset + i + 1,
                            value=entry["value"],
                        )
                        cell.number_format = _FMT_SEK

                row_idx += 1

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        _auto_width(ws)

    def _create_by_category_sheet(self, wb, data: dict):
        """Sheet 2: By Category — grouped by financial category."""
        ws = wb.create_sheet("By Category")

        # Collect all years across all companies
        all_years: set[int] = set()
        for comp in data["companies"]:
            all_years.update(comp["years"].keys())
        sorted_years = sorted(all_years)

        if not sorted_years:
            ws.cell(row=1, column=1, value="No data to export")
            return

        row = 1

        sections = [
            ("INCOME STATEMENT", IS_FIELD_ORDER, "income_statement", _FILL_INCOME),
            (
                "BALANCE SHEET — ASSETS",
                [f for f in BS_FIELD_ORDER if f in {
                    "intangible_assets", "tangible_assets", "financial_fixed_assets",
                    "non_current_assets", "inventories", "accounts_receivable",
                    "other_receivables", "prepaid_expenses", "cash",
                    "current_assets", "total_assets",
                }],
                "balance_sheet",
                _FILL_BALANCE,
            ),
            (
                "BALANCE SHEET — EQUITY & LIABILITIES",
                [f for f in BS_FIELD_ORDER if f in {
                    "share_capital", "retained_earnings", "net_income_equity",
                    "total_equity", "untaxed_reserves", "provisions",
                    "non_current_liabilities", "accounts_payable",
                    "other_current_liabilities", "accrued_expenses",
                    "current_liabilities", "total_liabilities",
                }],
                "balance_sheet",
                _FILL_RATIOS,
            ),
        ]

        for section_name, fields, category, fill in sections:
            # Section header
            cell = ws.cell(row=row, column=1, value=section_name)
            cell.font = Font(bold=True, size=13)
            row += 1

            # Sub-header: company | field | year1 | year2 | ...
            for ci, h in enumerate(["Company", "Field"] + [str(y) for y in sorted_years], 1):
                cell = ws.cell(row=row, column=ci, value=h)
                cell.font = _HEADER_FONT
                cell.fill = fill
            row += 1

            for comp in data["companies"]:
                for fk in fields:
                    ws.cell(row=row, column=1, value=comp["name"])
                    ws.cell(row=row, column=2, value=fk)
                    for yi, yr in enumerate(sorted_years):
                        yd = comp["years"].get(yr)
                        if yd:
                            entry = yd.get(category, {}).get(fk)
                            if entry and entry["value"] is not None:
                                c = ws.cell(row=row, column=3 + yi, value=entry["value"])
                                c.number_format = _FMT_SEK
                    row += 1

            row += 1  # blank row between sections

        ws.freeze_panes = "C1"
        _auto_width(ws)

    def _create_company_summary_sheet(self, wb, data: dict):
        """Sheet 3: Company Summary — one row per company with summary stats."""
        ws = wb.create_sheet("Company Summary")

        headers = [
            "company_name",
            "org_number",
            "sector",
            "years_covered",
            "report_count",
            "avg_quality_score",
            "latest_revenue",
            "latest_total_assets",
            "latest_total_equity",
            "latest_net_income",
            "revenue_cagr",
            "asset_cagr",
            "avg_operating_margin",
            "avg_equity_ratio",
            "all_years_passed",
            "notes",
        ]

        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=1, column=ci, value=h)
            cell.font = _HEADER_FONT
            cell.fill = _FILL_META

        for ri, comp in enumerate(data["companies"], 2):
            years_sorted = sorted(comp["years"].keys())
            if not years_sorted:
                continue
            yr_range = (
                f"{years_sorted[0]}-{years_sorted[-1]}"
                if len(years_sorted) > 1
                else str(years_sorted[0])
            )

            quality_scores = [comp["years"][y]["quality_score"] for y in years_sorted]
            avg_qs = sum(quality_scores) / len(quality_scores) if quality_scores else 0

            latest = comp["years"][years_sorted[-1]]
            latest_rev = self._get_val(latest, "revenue")
            latest_ta = self._get_val(latest, "total_assets")
            latest_te = self._get_val(latest, "total_equity")
            latest_ni = self._get_val(latest, "net_income")

            # CAGR
            rev_cagr = None
            asset_cagr = None
            if len(years_sorted) >= 2:
                first = comp["years"][years_sorted[0]]
                n = years_sorted[-1] - years_sorted[0]
                if n > 0:
                    rev_first = self._get_val(first, "revenue")
                    if rev_first and rev_first > 0 and latest_rev and latest_rev > 0:
                        rev_cagr = (latest_rev / rev_first) ** (1 / n) - 1
                    ta_first = self._get_val(first, "total_assets")
                    if ta_first and ta_first > 0 and latest_ta and latest_ta > 0:
                        asset_cagr = (latest_ta / ta_first) ** (1 / n) - 1

            # Averages
            op_margins = []
            eq_ratios = []
            for y in years_sorted:
                ratios = self.calculate_ratios(comp["years"][y])
                if ratios["operating_margin"] is not None:
                    op_margins.append(ratios["operating_margin"])
                if ratios["equity_ratio"] is not None:
                    eq_ratios.append(ratios["equity_ratio"])
            avg_om = sum(op_margins) / len(op_margins) if op_margins else None
            avg_er = sum(eq_ratios) / len(eq_ratios) if eq_ratios else None

            all_passed = all(
                comp["years"][y]["status"] == "passed" for y in years_sorted
            )

            values = [
                comp["name"],
                comp["org_number"],
                comp["sector"],
                yr_range,
                len(years_sorted),
                round(avg_qs, 1),
                latest_rev,
                latest_ta,
                latest_te,
                latest_ni,
                rev_cagr,
                asset_cagr,
                avg_om,
                avg_er,
                all_passed,
                comp["notes"],
            ]

            for ci, val in enumerate(values, 1):
                cell = ws.cell(row=ri, column=ci, value=val)
                # Formatting
                if ci in (7, 8, 9, 10):  # financial values
                    if val is not None:
                        cell.number_format = _FMT_SEK
                elif ci in (11, 12, 13, 14):  # percentage/ratio
                    if val is not None:
                        cell.number_format = _FMT_PCT

            # Conditional formatting on quality score
            qs_cell = ws.cell(row=ri, column=6)
            if avg_qs >= 90:
                qs_cell.fill = _FILL_GREEN
            elif avg_qs < 70:
                qs_cell.fill = _FILL_RED

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        _auto_width(ws)

    def _create_key_ratios_sheet(self, wb, data: dict):
        """Sheet 4: Key Ratios — pre-calculated DuPont, growth, SGR."""
        ws = wb.create_sheet("Key Ratios")

        headers = [
            # Meta
            "company_name",
            "org_number",
            "sector",
            "fiscal_year",
            # Profitability
            "operating_margin",
            "net_margin",
            "roe",
            "roa",
            # DuPont 5-component
            "tax_burden",
            "interest_burden",
            "dupont_operating_margin",
            "asset_turnover",
            "equity_multiplier",
            # Leverage & Liquidity
            "equity_ratio",
            "debt_to_equity",
            "current_ratio",
            # Growth
            "revenue_growth_pct",
            "asset_growth_pct",
            "equity_growth_pct",
            # Sustainable growth
            "retention_ratio",
            "sustainable_growth_rate",
            "growth_gap",
            # Flag
            "negative_equity",
        ]

        meta_count = 4
        pct_cols = {5, 6, 7, 8, 9, 10, 11, 14, 17, 18, 19, 21, 22}  # 1-indexed
        ratio_cols = {12, 13, 15, 16, 20}

        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=1, column=ci, value=h)
            cell.font = _HEADER_FONT
            if ci <= meta_count:
                cell.fill = _FILL_META
            elif ci <= 8:
                cell.fill = _FILL_INCOME  # profitability
            elif ci <= 13:
                cell.fill = _FILL_RATIOS  # DuPont
            elif ci <= 16:
                cell.fill = _FILL_BALANCE  # leverage
            else:
                cell.fill = _FILL_INCOME  # growth

        row_idx = 2
        for comp in data["companies"]:
            sorted_years = sorted(comp["years"].keys())
            for yi, fy in enumerate(sorted_years):
                yd = comp["years"][fy]
                ratios = self.calculate_ratios(yd)

                # Growth rates (need previous year)
                growth = {}
                if yi > 0:
                    prev_yd = comp["years"][sorted_years[yi - 1]]
                    growth = self.calculate_growth_rates(yd, prev_yd)

                sgr = self.calculate_sustainable_growth(ratios, growth)

                row_vals = [
                    comp["name"],
                    comp["org_number"],
                    comp["sector"],
                    fy,
                    ratios["operating_margin"],
                    ratios["net_margin"],
                    ratios["roe"],
                    ratios["roa"],
                    ratios["tax_burden"],
                    ratios["interest_burden"],
                    ratios["dupont_operating_margin"],
                    ratios["asset_turnover"],
                    ratios["equity_multiplier"],
                    ratios["equity_ratio"],
                    ratios["debt_to_equity"],
                    ratios["current_ratio"],
                    growth.get("revenue_growth_pct"),
                    growth.get("asset_growth_pct"),
                    growth.get("equity_growth_pct"),
                    sgr["retention_ratio"],
                    sgr["sustainable_growth_rate"],
                    sgr["growth_gap"],
                    ratios["negative_equity"],
                ]

                for ci, val in enumerate(row_vals, 1):
                    if val is None:
                        continue
                    cell = ws.cell(row=row_idx, column=ci, value=val)
                    if ci in pct_cols:
                        cell.number_format = _FMT_PCT
                    elif ci in ratio_cols:
                        cell.number_format = _FMT_RATIO

                    # Flag negative equity ROE
                    if ci == 7 and ratios.get("negative_equity"):
                        cell.fill = _FILL_YELLOW

                row_idx += 1

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        _auto_width(ws)

    def _create_validation_log_sheet(self, wb, data: dict):
        """Sheet 5: Validation Log — every check for every PDF."""
        ws = wb.create_sheet("Validation Log")

        headers = [
            "company_name",
            "org_number",
            "fiscal_year",
            "check_name",
            "category",
            "passed",
            "detail",
            "attempt_count",
            "final_status",
            "quality_score",
        ]

        critical_checks = {
            "balance_sheet_identity",
            "income_consistency",
            "net_income_crosscheck",
            "required_fields",
        }
        info_checks = {"confidence"}

        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=1, column=ci, value=h)
            cell.font = _HEADER_FONT
            cell.fill = _FILL_META

        row_idx = 2
        for comp in data["companies"]:
            for fy in sorted(comp["years"]):
                yd = comp["years"][fy]
                for vr in yd.get("validation_results", []):
                    check = vr["check_name"]
                    if check in critical_checks:
                        cat = "critical"
                    elif check in info_checks:
                        cat = "info"
                    else:
                        cat = "warning"

                    vals = [
                        comp["name"],
                        comp["org_number"],
                        fy,
                        check,
                        cat,
                        vr["passed"],
                        vr.get("detail", ""),
                        yd["attempt_count"],
                        yd["status"],
                        yd["quality_score"],
                    ]
                    for ci, val in enumerate(vals, 1):
                        cell = ws.cell(row=row_idx, column=ci, value=val)

                    # Conditional formatting
                    if not vr["passed"]:
                        fill = _FILL_RED if cat == "critical" else _FILL_YELLOW
                        for ci in range(1, len(headers) + 1):
                            ws.cell(row=row_idx, column=ci).fill = fill

                    row_idx += 1

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        _auto_width(ws)

    def _create_metadata_sheet(self, wb, data: dict):
        """Sheet 6: Metadata — company registry + export info."""
        ws = wb.create_sheet("Metadata")

        headers = [
            "company_id",
            "company_name",
            "org_number",
            "sector",
            "notes",
            "report_count",
            "years_covered",
            "statuses",
        ]

        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=1, column=ci, value=h)
            cell.font = _HEADER_FONT
            cell.fill = _FILL_META

        row_idx = 2
        total_cy = 0
        for comp in data["companies"]:
            sorted_years = sorted(comp["years"].keys())
            total_cy += len(sorted_years)
            yr_range = (
                f"{sorted_years[0]}-{sorted_years[-1]}"
                if len(sorted_years) > 1
                else str(sorted_years[0])
            ) if sorted_years else ""
            statuses = ", ".join(
                f"{y}:{comp['years'][y]['status']}" for y in sorted_years
            )
            vals = [
                comp["id"],
                comp["name"],
                comp["org_number"],
                comp["sector"],
                comp["notes"],
                len(sorted_years),
                yr_range,
                statuses,
            ]
            for ci, val in enumerate(vals, 1):
                ws.cell(row=row_idx, column=ci, value=val)
            row_idx += 1

        # Export metadata section
        row_idx += 2
        meta_items = [
            ("Export Date", datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")),
            ("Total Companies", len(data["companies"])),
            ("Total Company-Years", total_cy),
            ("PDForce Version", "0.1.0"),
        ]
        ws.cell(row=row_idx, column=1, value="EXPORT METADATA").font = Font(
            bold=True, size=12
        )
        row_idx += 1
        for label, value in meta_items:
            ws.cell(row=row_idx, column=1, value=label).font = Font(bold=True)
            ws.cell(row=row_idx, column=2, value=value)
            row_idx += 1

        _auto_width(ws)

    def _create_data_dictionary_sheet(self, wb):
        """Sheet 7: Data Dictionary — documents every column."""
        ws = wb.create_sheet("Data Dictionary")

        headers = [
            "Sheet",
            "Column",
            "Field Key",
            "Description",
            "Swedish Term(s)",
            "Data Type",
            "Unit",
            "Notes",
        ]
        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=1, column=ci, value=h)
            cell.font = _HEADER_FONT
            cell.fill = _FILL_META

        row_idx = 2

        # Financial Data sheet — meta columns
        meta_defs = [
            ("company_id", "Unique company identifier", "", "text", "", "Format: comp_{hex8}"),
            ("company_name", "Registered company name", "", "text", "", ""),
            ("org_number", "Swedish organization number", "", "text", "", "10-digit"),
            ("sector", "Industry sector classification", "", "text", "", "User-defined"),
            ("fiscal_year", "Fiscal year of the annual report", "", "integer", "year", ""),
            ("status", "Processing status (passed or manual_review)", "", "text", "", ""),
            ("quality_score", "Validation quality score 0-100", "", "integer", "points", "-25 per critical fail, -10 per warning"),
        ]
        for fk, desc, swe, dtype, unit, note in meta_defs:
            vals = ["Financial Data", "", fk, desc, swe, dtype, unit, note]
            for ci, val in enumerate(vals, 1):
                ws.cell(row=row_idx, column=ci, value=val)
            row_idx += 1

        # Income statement fields
        for fk in IS_FIELD_ORDER:
            defn = INCOME_STATEMENT_FIELDS.get(fk, {})
            swe = ", ".join(defn.get("swedish_terms", [])[:2])
            vals = [
                "Financial Data",
                "income_statement",
                fk,
                defn.get("description", ""),
                swe,
                "numeric",
                "SEK",
                f"Sign: {defn.get('typical_sign', 'any')}; Required: {defn.get('required', False)}",
            ]
            for ci, val in enumerate(vals, 1):
                ws.cell(row=row_idx, column=ci, value=val)
            row_idx += 1

        # Balance sheet fields
        for fk in BS_FIELD_ORDER:
            defn = BALANCE_SHEET_FIELDS.get(fk, {})
            swe = ", ".join(defn.get("swedish_terms", [])[:2])
            vals = [
                "Financial Data",
                "balance_sheet",
                fk,
                defn.get("description", ""),
                swe,
                "numeric",
                "SEK",
                f"Sign: {defn.get('typical_sign', 'any')}; Required: {defn.get('required', False)}",
            ]
            for ci, val in enumerate(vals, 1):
                ws.cell(row=row_idx, column=ci, value=val)
            row_idx += 1

        # Key Ratios sheet
        row_idx += 1
        ratio_defs = [
            ("operating_margin", "Operating income / Revenue", "percentage", "%", "Profitability"),
            ("net_margin", "Net income / Revenue", "percentage", "%", "Profitability"),
            ("roe", "Net income / Total equity", "percentage", "%", "Profitability; flagged if negative equity"),
            ("roa", "Net income / Total assets", "percentage", "%", "Profitability"),
            ("tax_burden", "Net income / Income before tax", "percentage", "%", "DuPont component 1"),
            ("interest_burden", "Income before tax / Operating income", "percentage", "%", "DuPont component 2"),
            ("dupont_operating_margin", "Operating income / Revenue", "percentage", "%", "DuPont component 3 (= operating_margin)"),
            ("asset_turnover", "Revenue / Total assets", "ratio", "x", "DuPont component 4"),
            ("equity_multiplier", "Total assets / Total equity", "ratio", "x", "DuPont component 5"),
            ("equity_ratio", "Total equity / Total assets", "percentage", "%", "Leverage"),
            ("debt_to_equity", "Total liabilities / Total equity", "ratio", "x", "Leverage"),
            ("current_ratio", "Current assets / Current liabilities", "ratio", "x", "Liquidity"),
            ("revenue_growth_pct", "(Revenue_t - Revenue_{t-1}) / |Revenue_{t-1}|", "percentage", "%", "Growth; None if no previous year"),
            ("asset_growth_pct", "(Total assets_t - Total assets_{t-1}) / |Total assets_{t-1}|", "percentage", "%", "Growth"),
            ("equity_growth_pct", "(Total equity_t - Total equity_{t-1}) / |Total equity_{t-1}|", "percentage", "%", "Growth"),
            ("retention_ratio", "1 - dividends/net_income (assumed 1.0 for startups)", "ratio", "", "SGR input"),
            ("sustainable_growth_rate", "ROE * retention_ratio", "percentage", "%", "SGR"),
            ("growth_gap", "Actual revenue growth - SGR", "percentage", "%", "Positive = growing faster than sustainable"),
        ]
        for fk, desc, dtype, unit, note in ratio_defs:
            vals = ["Key Ratios", "", fk, desc, "", dtype, unit, note]
            for ci, val in enumerate(vals, 1):
                ws.cell(row=row_idx, column=ci, value=val)
            row_idx += 1

        ws.freeze_panes = "A2"
        _auto_width(ws)

    # ── CSV Generation ───────────────────────────────────────────────────────

    async def generate_csv_tidy(self, data: dict, export_dir: Path) -> str:
        """Tidy-format CSV: one row per company-year-field."""
        filename = "financial_data_tidy.csv"
        path = export_dir / filename

        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f, quoting=csv.QUOTE_NONNUMERIC)
            writer.writerow([
                "company_id",
                "company_name",
                "org_number",
                "sector",
                "fiscal_year",
                "field_category",
                "field_key",
                "value",
                "confidence",
            ])
            for comp in data["companies"]:
                for fy in sorted(comp["years"]):
                    yd = comp["years"][fy]
                    for cat_key, cat_name in [
                        ("income_statement", "income_statement"),
                        ("balance_sheet", "balance_sheet"),
                    ]:
                        for fk, entry in yd.get(cat_key, {}).items():
                            writer.writerow([
                                comp["id"],
                                comp["name"],
                                comp["org_number"],
                                comp["sector"],
                                fy,
                                cat_name,
                                fk,
                                entry["value"] if entry["value"] is not None else "",
                                entry["confidence"],
                            ])
        return filename

    async def generate_csv_wide(self, data: dict, export_dir: Path) -> str:
        """Wide-format CSV: one row per company-year, all fields as columns."""
        filename = "financial_data_wide.csv"
        path = export_dir / filename

        headers = [
            "company_id",
            "company_name",
            "org_number",
            "sector",
            "fiscal_year",
            "status",
            "quality_score",
        ] + IS_FIELD_ORDER + BS_FIELD_ORDER

        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f, quoting=csv.QUOTE_NONNUMERIC)
            writer.writerow(headers)
            for comp in data["companies"]:
                for fy in sorted(comp["years"]):
                    yd = comp["years"][fy]
                    row = [
                        comp["id"],
                        comp["name"],
                        comp["org_number"],
                        comp["sector"],
                        fy,
                        yd["status"],
                        yd["quality_score"],
                    ]
                    for fk in IS_FIELD_ORDER:
                        entry = yd["income_statement"].get(fk)
                        row.append(
                            entry["value"]
                            if entry and entry["value"] is not None
                            else ""
                        )
                    for fk in BS_FIELD_ORDER:
                        entry = yd["balance_sheet"].get(fk)
                        row.append(
                            entry["value"]
                            if entry and entry["value"] is not None
                            else ""
                        )
                    writer.writerow(row)
        return filename

    async def generate_csv_ratios(self, data: dict, export_dir: Path) -> str:
        """Key ratios CSV."""
        filename = "key_ratios.csv"
        path = export_dir / filename

        headers = [
            "company_id",
            "company_name",
            "org_number",
            "sector",
            "fiscal_year",
            "operating_margin",
            "net_margin",
            "roe",
            "roa",
            "tax_burden",
            "interest_burden",
            "dupont_operating_margin",
            "asset_turnover",
            "equity_multiplier",
            "equity_ratio",
            "debt_to_equity",
            "current_ratio",
            "revenue_growth_pct",
            "asset_growth_pct",
            "equity_growth_pct",
            "retention_ratio",
            "sustainable_growth_rate",
            "growth_gap",
            "negative_equity",
        ]

        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f, quoting=csv.QUOTE_NONNUMERIC)
            writer.writerow(headers)
            for comp in data["companies"]:
                sorted_years = sorted(comp["years"].keys())
                for yi, fy in enumerate(sorted_years):
                    yd = comp["years"][fy]
                    ratios = self.calculate_ratios(yd)
                    growth = {}
                    if yi > 0:
                        prev_yd = comp["years"][sorted_years[yi - 1]]
                        growth = self.calculate_growth_rates(yd, prev_yd)
                    sgr = self.calculate_sustainable_growth(ratios, growth)

                    row = [
                        comp["id"],
                        comp["name"],
                        comp["org_number"],
                        comp["sector"],
                        fy,
                    ]
                    for key in headers[5:-1]:
                        val = ratios.get(key)
                        if val is None:
                            val = growth.get(key)
                        if val is None:
                            val = sgr.get(key)
                        row.append(val if val is not None else "")
                    row.append(ratios.get("negative_equity", False))
                    writer.writerow(row)
        return filename

    async def generate_csv_metadata(self, data: dict, export_dir: Path) -> str:
        """Company metadata CSV."""
        filename = "company_metadata.csv"
        path = export_dir / filename

        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f, quoting=csv.QUOTE_NONNUMERIC)
            writer.writerow([
                "company_id",
                "company_name",
                "org_number",
                "sector",
                "notes",
                "report_count",
                "years_covered",
            ])
            for comp in data["companies"]:
                sorted_years = sorted(comp["years"].keys())
                yr_range = (
                    f"{sorted_years[0]}-{sorted_years[-1]}"
                    if len(sorted_years) > 1
                    else str(sorted_years[0])
                ) if sorted_years else ""
                writer.writerow([
                    comp["id"],
                    comp["name"],
                    comp["org_number"],
                    comp["sector"],
                    comp["notes"],
                    len(sorted_years),
                    yr_range,
                ])
        return filename

    async def generate_csv_validation(self, data: dict, export_dir: Path) -> str:
        """Validation log CSV."""
        filename = "validation_log.csv"
        path = export_dir / filename

        critical_checks = {
            "balance_sheet_identity",
            "income_consistency",
            "net_income_crosscheck",
            "required_fields",
        }
        info_checks = {"confidence"}

        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f, quoting=csv.QUOTE_NONNUMERIC)
            writer.writerow([
                "company_name",
                "org_number",
                "fiscal_year",
                "check_name",
                "category",
                "passed",
                "detail",
                "attempt_count",
                "final_status",
                "quality_score",
            ])
            for comp in data["companies"]:
                for fy in sorted(comp["years"]):
                    yd = comp["years"][fy]
                    for vr in yd.get("validation_results", []):
                        check = vr["check_name"]
                        if check in critical_checks:
                            cat = "critical"
                        elif check in info_checks:
                            cat = "info"
                        else:
                            cat = "warning"
                        writer.writerow([
                            comp["name"],
                            comp["org_number"],
                            fy,
                            check,
                            cat,
                            vr["passed"],
                            vr.get("detail", ""),
                            yd["attempt_count"],
                            yd["status"],
                            yd["quality_score"],
                        ])
        return filename

    # ── XML Generation ───────────────────────────────────────────────────────

    async def generate_xml(self, data: dict, export_dir: Path) -> str:
        """Generate structured XML export."""
        filename = "pdforce_export.xml"
        path = export_dir / filename

        root = etree.Element("pdforce_export")

        # Metadata
        meta = etree.SubElement(root, "metadata")
        etree.SubElement(meta, "export_date").text = datetime.now(
            timezone.utc
        ).strftime("%Y-%m-%d")
        etree.SubElement(meta, "company_count").text = str(len(data["companies"]))
        total_cy = sum(len(c["years"]) for c in data["companies"])
        etree.SubElement(meta, "company_year_count").text = str(total_cy)
        etree.SubElement(meta, "pdforce_version").text = "0.1.0"

        companies_el = etree.SubElement(root, "companies")
        for comp in data["companies"]:
            comp_el = etree.SubElement(
                companies_el,
                "company",
                id=comp["id"],
                name=comp["name"],
                org_number=comp["org_number"],
                sector=comp["sector"],
            )
            for fy in sorted(comp["years"]):
                yd = comp["years"][fy]
                fy_el = etree.SubElement(
                    comp_el,
                    "fiscal_year",
                    year=str(fy),
                    status=yd["status"],
                    quality_score=str(yd["quality_score"]),
                )

                # Income statement
                is_el = etree.SubElement(fy_el, "income_statement")
                for fk in IS_FIELD_ORDER:
                    entry = yd["income_statement"].get(fk)
                    if entry and entry["value"] is not None:
                        field_el = etree.SubElement(
                            is_el, fk, confidence=str(entry["confidence"])
                        )
                        field_el.text = str(entry["value"])

                # Balance sheet
                bs_el = etree.SubElement(fy_el, "balance_sheet")
                for fk in BS_FIELD_ORDER:
                    entry = yd["balance_sheet"].get(fk)
                    if entry and entry["value"] is not None:
                        field_el = etree.SubElement(
                            bs_el, fk, confidence=str(entry["confidence"])
                        )
                        field_el.text = str(entry["value"])

                # Key ratios
                ratios = self.calculate_ratios(yd)
                ratios_el = etree.SubElement(fy_el, "key_ratios")
                for rk, rv in ratios.items():
                    if rv is not None and rk != "negative_equity":
                        rel = etree.SubElement(ratios_el, rk)
                        rel.text = f"{rv:.6f}"
                if ratios.get("negative_equity"):
                    etree.SubElement(ratios_el, "negative_equity").text = "true"

        tree = etree.ElementTree(root)
        tree.write(
            str(path),
            pretty_print=True,
            xml_declaration=True,
            encoding="UTF-8",
        )
        return filename

    # ── Data Dictionary Markdown ─────────────────────────────────────────────

    async def generate_data_dictionary_md(self, export_dir: Path) -> str:
        """Generate a thesis-quality data dictionary in Markdown."""
        filename = "data_dictionary.md"
        path = export_dir / filename

        lines = [
            "# Data Dictionary — PDForce Financial Data Export",
            "",
            "This document describes every variable in the exported dataset. "
            "All financial values are denominated in Swedish Kronor (SEK) "
            "unless otherwise noted.",
            "",
            "---",
            "",
            "## 1. Dataset Structure",
            "",
            "The primary dataset (`financial_data_wide.csv` / \"Financial Data\" sheet) "
            "contains one observation per company-year. Each row represents the "
            "financial data from one annual report (årsredovisning) for one company "
            "in one fiscal year.",
            "",
            "The tidy-format dataset (`financial_data_tidy.csv`) provides the same "
            "data in long format suitable for R/tidyverse analysis, with one row per "
            "company-year-field combination.",
            "",
            "---",
            "",
            "## 2. Identification Variables",
            "",
            "| Variable | Type | Description |",
            "|----------|------|-------------|",
            "| `company_id` | text | Unique identifier (format: `comp_{hex8}`) |",
            "| `company_name` | text | Registered company name |",
            "| `org_number` | text | Swedish organization number (10 digits) |",
            "| `sector` | text | Industry sector classification |",
            "| `fiscal_year` | integer | Fiscal year of the annual report |",
            "| `status` | text | `passed` (automated validation) or `manual_review` (human-approved) |",
            "| `quality_score` | integer | Validation quality score (0–100). Deductions: −25 per critical failure, −10 per warning. |",
            "",
            "---",
            "",
            "## 3. Income Statement Variables (Resultaträkning)",
            "",
            "| Variable | Swedish Term | Description | Sign Convention | Required |",
            "|----------|-------------|-------------|-----------------|----------|",
        ]

        for fk in IS_FIELD_ORDER:
            defn = INCOME_STATEMENT_FIELDS.get(fk, {})
            swe = defn.get("swedish_terms", [""])[0]
            desc = defn.get("description", "")
            sign = defn.get("typical_sign", "any")
            req = "Yes" if defn.get("required") else "No"
            lines.append(f"| `{fk}` | {swe} | {desc} | {sign} | {req} |")

        lines += [
            "",
            "---",
            "",
            "## 4. Balance Sheet Variables (Balansräkning)",
            "",
            "| Variable | Swedish Term | Description | Sign Convention | Required |",
            "|----------|-------------|-------------|-----------------|----------|",
        ]

        for fk in BS_FIELD_ORDER:
            defn = BALANCE_SHEET_FIELDS.get(fk, {})
            swe = defn.get("swedish_terms", [""])[0]
            desc = defn.get("description", "")
            sign = defn.get("typical_sign", "any")
            req = "Yes" if defn.get("required") else "No"
            lines.append(f"| `{fk}` | {swe} | {desc} | {sign} | {req} |")

        lines += [
            "",
            "---",
            "",
            "## 5. Key Financial Ratios",
            "",
            "All ratios are pre-calculated in the `key_ratios.csv` / \"Key Ratios\" sheet. "
            "Cells are left empty when a ratio cannot be computed (missing data or "
            "division by zero).",
            "",
            "### 5.1 Profitability Ratios",
            "",
            "| Variable | Formula | Unit | Notes |",
            "|----------|---------|------|-------|",
            "| `operating_margin` | Operating Income / Revenue | % | EBIT margin |",
            "| `net_margin` | Net Income / Revenue | % | |",
            "| `roe` | Net Income / Total Equity | % | Flagged if equity is negative |",
            "| `roa` | Net Income / Total Assets | % | |",
            "",
            "### 5.2 DuPont 5-Component Decomposition",
            "",
            "The DuPont identity decomposes Return on Equity into five factors:",
            "",
            "$$ROE = \\text{Tax Burden} \\times \\text{Interest Burden} \\times "
            "\\text{Operating Margin} \\times \\text{Asset Turnover} \\times "
            "\\text{Equity Multiplier}$$",
            "",
            "| Variable | Formula | Unit | Component |",
            "|----------|---------|------|-----------|",
            "| `tax_burden` | Net Income / Income Before Tax | % | Tax efficiency |",
            "| `interest_burden` | Income Before Tax / Operating Income | % | Interest cost impact |",
            "| `dupont_operating_margin` | Operating Income / Revenue | % | Operational efficiency |",
            "| `asset_turnover` | Revenue / Total Assets | ratio | Asset utilization |",
            "| `equity_multiplier` | Total Assets / Total Equity | ratio | Financial leverage |",
            "",
            "### 5.3 Leverage & Liquidity",
            "",
            "| Variable | Formula | Unit | Notes |",
            "|----------|---------|------|-------|",
            "| `equity_ratio` | Total Equity / Total Assets | % | Solvency measure |",
            "| `debt_to_equity` | Total Liabilities / Total Equity | ratio | Leverage |",
            "| `current_ratio` | Current Assets / Current Liabilities | ratio | Short-term liquidity |",
            "",
            "### 5.4 Growth Metrics",
            "",
            "| Variable | Formula | Unit | Notes |",
            "|----------|---------|------|-------|",
            "| `revenue_growth_pct` | (Revenue_t − Revenue_{t−1}) / |Revenue_{t−1}| | % | Requires previous year data |",
            "| `asset_growth_pct` | (Assets_t − Assets_{t−1}) / |Assets_{t−1}| | % | |",
            "| `equity_growth_pct` | (Equity_t − Equity_{t−1}) / |Equity_{t−1}| | % | |",
            "",
            "### 5.5 Sustainable Growth Analysis",
            "",
            "| Variable | Formula | Unit | Notes |",
            "|----------|---------|------|-------|",
            "| `retention_ratio` | 1 − dividends/net_income | ratio | Assumed 1.0 (startups rarely pay dividends) |",
            "| `sustainable_growth_rate` | ROE × retention_ratio | % | Maximum growth rate financeable from internal resources |",
            "| `growth_gap` | Actual revenue growth − SGR | % | Positive = outgrowing internal financing capacity |",
            "",
            "**Interpretation:** A positive growth gap indicates the company is growing "
            "faster than its internal financing permits, suggesting a need for external "
            "funding. This metric is central to the thesis research question on startup "
            "financing patterns.",
            "",
            "---",
            "",
            "## 6. Data Quality",
            "",
            "### Validation Checks Applied",
            "",
            "| Check | Category | Description |",
            "|-------|----------|-------------|",
            "| `balance_sheet_identity` | Critical | Assets = Equity + Liabilities (tolerance: max(1 SEK, 0.01% of total assets)) |",
            "| `income_consistency` | Critical | Operating income, pretax income, and net income are internally consistent |",
            "| `net_income_crosscheck` | Critical | Net income on income statement matches equity section |",
            "| `required_fields` | Critical | Key DuPont fields are present |",
            "| `sign_convention` | Warning | Revenue positive, expenses negative, assets positive, etc. |",
            "| `range_checks` | Warning | Ratios within plausible ranges |",
            "| `yoy_sanity` | Warning | Year-over-year changes are not extreme (>1000%) |",
            "| `subtotal_consistency` | Warning | Sub-items sum to their totals |",
            "| `confidence` | Info | Average extraction confidence score |",
            "",
            "### Processing Pipeline",
            "",
            "1. PDF text extraction (pdfplumber)",
            "2. Rule-based financial table parsing",
            "3. AI verification (Claude) — corrects errors, fills gaps",
            "4. Validation (9 checks, quality score)",
            "5. Retry loop (AI fixes validation failures, up to 3 attempts)",
            "6. Export (this dataset)",
            "",
            "Only data that passed validation or was manually reviewed and approved "
            "is included in this export.",
            "",
            "---",
            "",
            f"*Generated by PDForce v0.1.0 on "
            f"{datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}*",
        ]

        path.write_text("\n".join(lines), encoding="utf-8")
        return filename

    # ── Orchestrator ─────────────────────────────────────────────────────────

    async def create_export(
        self,
        formats: list[str],
        company_ids: list[str] | None = None,
        include_validation_log: bool = True,
        include_data_dictionary: bool = True,
        csv_format: str = "both",
    ) -> dict:
        """
        Main export method. Creates all requested files.

        Returns export manifest dict.
        """
        export_id = _uid("exp")
        export_dir = EXPORT_DIR / export_id
        export_dir.mkdir(parents=True, exist_ok=True)

        db = await get_db()

        # Record export in DB
        await db.execute(
            "INSERT INTO exports (id, status, formats) VALUES (?, 'generating', ?)",
            (export_id, json.dumps(formats)),
        )
        await db.commit()

        try:
            data = await self.gather_export_data(company_ids)
            files: list[dict] = []

            if "xlsx" in formats:
                fname = await self.generate_xlsx(
                    data, export_dir, include_validation_log, include_data_dictionary
                )
                files.append(self._file_info(fname, "xlsx", export_dir))

            if "csv" in formats:
                if csv_format in ("tidy", "both"):
                    fname = await self.generate_csv_tidy(data, export_dir)
                    files.append(self._file_info(fname, "csv", export_dir))
                if csv_format in ("wide", "both"):
                    fname = await self.generate_csv_wide(data, export_dir)
                    files.append(self._file_info(fname, "csv", export_dir))

                fname = await self.generate_csv_ratios(data, export_dir)
                files.append(self._file_info(fname, "csv", export_dir))
                fname = await self.generate_csv_metadata(data, export_dir)
                files.append(self._file_info(fname, "csv", export_dir))

                if include_validation_log:
                    fname = await self.generate_csv_validation(data, export_dir)
                    files.append(self._file_info(fname, "csv", export_dir))

            if "xml" in formats:
                fname = await self.generate_xml(data, export_dir)
                files.append(self._file_info(fname, "xml", export_dir))

            if include_data_dictionary:
                fname = await self.generate_data_dictionary_md(export_dir)
                files.append(self._file_info(fname, "md", export_dir))

            total_size = sum(f["size_bytes"] for f in files)

            # Save file records to DB
            for fi in files:
                fid = _uid("exf")
                await db.execute(
                    "INSERT INTO export_files (id, export_id, filename, format, size_bytes, file_path) "
                    "VALUES (?, ?, ?, ?, ?, ?)",
                    (
                        fid,
                        export_id,
                        fi["name"],
                        fi["format"],
                        fi["size_bytes"],
                        fi["path"],
                    ),
                )

            # Update export record
            await db.execute(
                "UPDATE exports SET status='ready', company_count=?, file_count=?, total_size_bytes=? WHERE id=?",
                (len(data["companies"]), len(files), total_size, export_id),
            )
            await db.commit()

            logger.info(
                "Export %s ready: %d files, %d companies, %d bytes",
                export_id,
                len(files),
                len(data["companies"]),
                total_size,
            )

            return {
                "export_id": export_id,
                "status": "ready",
                "created_at": datetime.now(timezone.utc).isoformat(),
                "company_count": len(data["companies"]),
                "files": files,
            }

        except Exception as exc:
            logger.error("Export %s failed: %s", export_id, exc)
            await db.execute(
                "UPDATE exports SET status='failed' WHERE id=?", (export_id,)
            )
            await db.commit()
            raise

    def _file_info(self, filename: str, fmt: str, export_dir: Path) -> dict:
        """Build a file info dict."""
        path = export_dir / filename
        return {
            "name": filename,
            "format": fmt,
            "size_bytes": path.stat().st_size,
            "path": str(path),
        }

    # ── ZIP Download ─────────────────────────────────────────────────────────

    async def create_zip(self, export_id: str) -> Path:
        """Create a ZIP file containing all files for an export."""
        db = await get_db()
        rows = await db.execute(
            "SELECT filename, file_path FROM export_files WHERE export_id = ?",
            (export_id,),
        )
        files = await rows.fetchall()
        if not files:
            raise FileNotFoundError(f"No files found for export {export_id}")

        zip_path = EXPORT_DIR / export_id / f"pdforce_export_{export_id}.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for row in files:
                zf.write(row["file_path"], row["filename"])

        return zip_path

    # ── Cleanup ──────────────────────────────────────────────────────────────

    async def delete_export(self, export_id: str) -> bool:
        """Delete an export and its files from disk and DB."""
        db = await get_db()
        cursor = await db.execute(
            "SELECT id FROM exports WHERE id = ?", (export_id,)
        )
        if not await cursor.fetchone():
            return False

        # Remove directory
        export_dir = EXPORT_DIR / export_id
        if export_dir.exists():
            import shutil

            shutil.rmtree(export_dir)

        # Remove DB records (CASCADE handles export_files)
        await db.execute("DELETE FROM exports WHERE id = ?", (export_id,))
        await db.commit()
        return True


export_service = ExportService()
