"""
Combined export engine — merges financial extraction data with funding round data
into analysis-ready files for thesis survival analysis.

Generates:
- Merged dataset (XLSX + CSV) with financial fields, ratios, and survival variables
- Survival analysis dataset formatted for R's survival package
- Funding rounds CSV
- R script template for DuPont decomposition & Cox PH analysis
- Extended data dictionary
"""

import csv
import io
import json
import logging
import math
import uuid
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path

import openpyxl
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from app.core.config import EXPORT_DIR
from app.core.database import get_db
from app.services.export_service import (
    ExportService,
    IS_FIELD_ORDER,
    BS_FIELD_ORDER,
    _HEADER_FONT,
    _THIN_BORDER,
    _FILL_META,
    _FILL_INCOME,
    _FILL_BALANCE,
    _FILL_RATIOS,
    _FMT_SEK,
    _FMT_PCT,
    _FMT_RATIO,
    _auto_width,
    _safe_div,
)
from app.services.funding_service import ROUND_TYPE_LABELS

logger = logging.getLogger(__name__)

# Survival-specific fills
_FILL_SURVIVAL = PatternFill(start_color="FDDCB5", end_color="FDDCB5", fill_type="solid")  # light orange
_FILL_FUNDING = PatternFill(start_color="B5D8F7", end_color="B5D8F7", fill_type="solid")  # light blue


def _uid(prefix: str = "exp") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


# ── R Script Template ──────────────────────────────────────────────────────

R_SCRIPT_TEMPLATE = '''
# ============================================================
# PDForce + FundFlow - Thesis Analysis Script
# Research: DuPont Decomposition & Survival Analysis
# Generated: {date}
# ============================================================

# --- Setup ---
# install.packages(c("tidyverse", "survival", "survminer", "stargazer", "corrplot"))

library(tidyverse)
library(survival)
library(survminer)

# --- Load Data ---
# Set working directory to your export folder
# setwd("path/to/your/export/folder")

survival_data <- read.csv("survival_analysis.csv", stringsAsFactors = FALSE)
financial_wide <- read.csv("financial_data_wide.csv", stringsAsFactors = FALSE)
funding_rounds <- read.csv("funding_rounds.csv", stringsAsFactors = FALSE)
merged <- read.csv("merged_dataset.csv", stringsAsFactors = FALSE)
metadata <- read.csv("company_metadata.csv", stringsAsFactors = FALSE)

# Convert sector to factor
survival_data$sector <- as.factor(survival_data$sector)

cat("Dataset loaded:\\n")
cat(sprintf("  Observations: %d\\n", nrow(survival_data)))
cat(sprintf("  Companies: %d\\n", length(unique(survival_data$id))))
cat(sprintf("  Events (raised next round): %d\\n", sum(survival_data$event)))
cat(sprintf("  Censored: %d\\n", sum(1 - survival_data$event)))

# --- Descriptive Statistics ---
cat("\\n--- Descriptive Statistics by Sector ---\\n")
survival_data %>%
  group_by(sector) %>%
  summarise(
    n = n(),
    events = sum(event),
    median_time = median(time),
    mean_op_margin = mean(operating_margin, na.rm = TRUE),
    mean_roe = mean(roe, na.rm = TRUE),
    mean_growth_gap = mean(growth_gap, na.rm = TRUE)
  ) %>%
  print()

# --- Research Question 1 ---
# Which profitability components are associated with faster funding?
cat("\\n--- RQ1: DuPont Components & Funding Speed ---\\n")

# Kaplan-Meier by sector
km_sector <- survfit(Surv(time, event) ~ sector, data = survival_data)
ggsurvplot(km_sector,
           data = survival_data,
           title = "Kaplan-Meier: Time to Next Funding Round by Sector",
           xlab = "Days from Fiscal Year End",
           ylab = "Probability (No Subsequent Round Yet)",
           risk.table = TRUE,
           pval = TRUE,
           conf.int = TRUE)

# Cox PH: DuPont components
cox_dupont <- coxph(
  Surv(time, event) ~ tax_burden + interest_burden + operating_margin +
                       asset_turnover + equity_multiplier + sector,
  data = survival_data
)
summary(cox_dupont)

# Check proportional hazards assumption
cat("\\nSchoenfeld residuals test (PH assumption):\\n")
ph_test <- cox.zph(cox_dupont)
print(ph_test)

# If PH assumption violated, consider:
# - Time-varying coefficients
# - Stratification: strata(sector)
# - Restricted mean survival time (RMST) as alternative

# --- Research Question 2 ---
# Do startups growing beyond SGR raise faster?
cat("\\n--- RQ2: Growth Gap & Funding Speed ---\\n")

# Create binary variable: outgrowing SGR or not
survival_data$outgrowing_sgr <- ifelse(survival_data$growth_gap > 0, 1, 0)

km_growth <- survfit(Surv(time, event) ~ outgrowing_sgr, data = survival_data)
ggsurvplot(km_growth,
           data = survival_data,
           title = "Time to Next Round: Outgrowing SGR vs Not",
           legend.labs = c("Below SGR", "Above SGR"),
           pval = TRUE)

cox_growth <- coxph(
  Surv(time, event) ~ growth_gap + sgr + log_revenue + sector,
  data = survival_data
)
summary(cox_growth)

# --- Research Question 3 ---
# Do relationships differ across sectors?
cat("\\n--- RQ3: Sector Differences ---\\n")

# Interaction model
cox_interaction <- coxph(
  Surv(time, event) ~ operating_margin * sector + growth_gap * sector,
  data = survival_data
)
summary(cox_interaction)

# Stratified model (separate baseline hazards per sector)
cox_stratified <- coxph(
  Surv(time, event) ~ operating_margin + growth_gap + tax_burden +
                       asset_turnover + strata(sector),
  data = survival_data
)
summary(cox_stratified)

# --- Robustness Checks ---
cat("\\n--- Robustness: Panel Data Checks ---\\n")

# Note: For panel data robustness checks mentioned in the thesis,
# consider using the plm package:
# library(plm)
# panel <- pdata.frame(merged, index = c("company_id", "fiscal_year"))
# fe_model <- plm(days_to_next ~ operating_margin + growth_gap + sector,
#                  data = panel, model = "within")
# re_model <- plm(days_to_next ~ operating_margin + growth_gap + sector,
#                  data = panel, model = "random")
# phtest(fe_model, re_model)  # Hausman test

# --- Correlation Matrix ---
numeric_vars <- survival_data %>%
  select(tax_burden, interest_burden, operating_margin,
         asset_turnover, equity_multiplier, roe, growth_gap, sgr) %>%
  drop_na()

cat("\\nCorrelation matrix of key variables:\\n")
cor_matrix <- cor(numeric_vars)
print(round(cor_matrix, 2))

# corrplot(cor_matrix, method = "color", type = "upper",
#          title = "Correlation: DuPont Components & Growth")

cat("\\n--- Analysis Complete ---\\n")
cat("Remember to check:\\n")
cat("  1. Proportional hazards assumption (Schoenfeld residuals)\\n")
cat("  2. Multicollinearity (VIF > 5 is concerning)\\n")
cat("  3. Influential observations (dfbeta residuals)\\n")
cat("  4. Functional form of covariates (Martingale residuals)\\n")
'''


class CombinedExportService:
    """Generates merged datasets combining financial extractions with funding data."""

    def __init__(self):
        self._financial_export = ExportService()

    # ── Data Building ─────────────────────────────────────────────────────────

    async def _get_all_funding_rounds(self) -> list[dict]:
        """Get all funding rounds from the database."""
        db = await get_db()
        cursor = await db.execute(
            "SELECT f.*, c.name AS company_name, c.org_number, c.sector "
            "FROM funding_rounds f "
            "JOIN companies c ON f.company_id = c.id "
            "ORDER BY f.company_id, f.date"
        )
        return [dict(r) for r in await cursor.fetchall()]

    async def _get_censoring_date(self) -> str:
        """Get the date of the most recent funding round in the dataset."""
        db = await get_db()
        cursor = await db.execute(
            "SELECT MAX(date) AS max_date FROM funding_rounds"
        )
        row = await cursor.fetchone()
        if row and row["max_date"]:
            return row["max_date"]
        # Fallback: today
        return date.today().isoformat()

    def calculate_time_to_event(
        self,
        fiscal_year: int,
        company_rounds: list[dict],
        censoring_date: str,
    ) -> dict | None:
        """
        Calculate survival analysis variables for one company-year.

        Returns None if the observation should be excluded (time <= 0).
        """
        fiscal_year_end = date(fiscal_year, 12, 31)
        censor_dt = date.fromisoformat(censoring_date)

        # Find the first round AFTER fiscal year end
        next_round = None
        for r in company_rounds:
            try:
                round_dt = date.fromisoformat(r["date"])
            except (ValueError, TypeError):
                continue
            if round_dt > fiscal_year_end:
                next_round = r
                break

        if next_round:
            round_dt = date.fromisoformat(next_round["date"])
            time_days = (round_dt - fiscal_year_end).days
            if time_days <= 0:
                return None
            return {
                "time": time_days,
                "event": 1,
                "next_round_type": next_round["round_type"],
                "next_round_type_label": ROUND_TYPE_LABELS.get(
                    next_round["round_type"], next_round["round_type"]
                ),
                "next_round_amount_sek": next_round["amount_sek"],
                "next_round_date": next_round["date"],
            }
        else:
            time_days = (censor_dt - fiscal_year_end).days
            if time_days <= 0:
                return None
            return {
                "time": time_days,
                "event": 0,
                "next_round_type": None,
                "next_round_type_label": None,
                "next_round_amount_sek": None,
                "next_round_date": None,
            }

    async def build_merged_dataset(
        self,
        company_ids: list[str] | None = None,
        only_matched: bool = False,
    ) -> tuple[list[dict], str]:
        """
        Build the core merged dataset.

        Returns (rows, censoring_date) where each row is a dict with all fields.
        """
        financial_data = await self._financial_export.gather_export_data(company_ids)
        all_rounds = await self._get_all_funding_rounds()
        censoring_date = await self._get_censoring_date()

        # Group rounds by company
        rounds_by_company: dict[str, list[dict]] = {}
        for r in all_rounds:
            rounds_by_company.setdefault(r["company_id"], []).append(r)

        rows: list[dict] = []

        for comp in financial_data["companies"]:
            company_rounds = rounds_by_company.get(comp["id"], [])
            # Sort by date
            company_rounds.sort(key=lambda r: r.get("date", ""))

            has_funding = len(company_rounds) > 0
            if only_matched and not has_funding:
                continue

            sorted_years = sorted(comp["years"].keys())

            for yi, fy in enumerate(sorted_years):
                yd = comp["years"][fy]

                # Financial values
                row: dict = {
                    "company_id": comp["id"],
                    "company_name": comp["name"],
                    "org_number": comp["org_number"],
                    "sector": comp["sector"],
                    "fiscal_year": fy,
                    "status": yd["status"],
                    "quality_score": yd["quality_score"],
                }

                # All financial fields
                for fk in IS_FIELD_ORDER:
                    entry = yd["income_statement"].get(fk)
                    row[fk] = entry["value"] if entry and entry["value"] is not None else None

                for fk in BS_FIELD_ORDER:
                    entry = yd["balance_sheet"].get(fk)
                    row[fk] = entry["value"] if entry and entry["value"] is not None else None

                # Ratios
                ratios = self._financial_export.calculate_ratios(yd)
                for rk, rv in ratios.items():
                    row[rk] = rv

                # Growth rates (always include keys, even if None)
                growth = {
                    "revenue_growth_pct": None,
                    "asset_growth_pct": None,
                    "equity_growth_pct": None,
                }
                if yi > 0:
                    prev_yd = comp["years"][sorted_years[yi - 1]]
                    growth = self._financial_export.calculate_growth_rates(yd, prev_yd)
                for gk, gv in growth.items():
                    row[gk] = gv

                # SGR
                sgr = self._financial_export.calculate_sustainable_growth(ratios, growth)
                row["sustainable_growth_rate"] = sgr["sustainable_growth_rate"]
                row["growth_gap"] = sgr["growth_gap"]

                # Log transforms
                rev = row.get("revenue")
                ta = row.get("total_assets")
                row["log_revenue"] = math.log(rev) if rev and rev > 0 else None
                row["log_assets"] = math.log(ta) if ta and ta > 0 else None

                # Survival variables
                tte = self.calculate_time_to_event(fy, company_rounds, censoring_date)
                if tte is None:
                    # Exclude: fiscal year end is after censoring date
                    continue

                row.update(tte)
                rows.append(row)

        return rows, censoring_date

    async def build_survival_dataset(self, merged_data: list[dict]) -> list[dict]:
        """Format data specifically for R's survival package."""
        survival_rows = []
        for row in merged_data:
            # time and event must never be missing
            if row.get("time") is None or row.get("event") is None:
                continue

            survival_rows.append({
                "id": f"{row['company_id']}_{row['fiscal_year']}",
                "company_id": row["company_id"],
                "fiscal_year": row["fiscal_year"],
                "time": row["time"],
                "event": row["event"],
                "sector": row["sector"],
                # DuPont components
                "tax_burden": row.get("tax_burden"),
                "interest_burden": row.get("interest_burden"),
                "operating_margin": row.get("operating_margin"),
                "asset_turnover": row.get("asset_turnover"),
                "equity_multiplier": row.get("equity_multiplier"),
                # Other covariates
                "roe": row.get("roe"),
                "roa": row.get("roa"),
                "equity_ratio": row.get("equity_ratio"),
                "current_ratio": row.get("current_ratio"),
                "revenue_growth_pct": row.get("revenue_growth_pct"),
                "sgr": row.get("sustainable_growth_rate"),
                "growth_gap": row.get("growth_gap"),
                "log_revenue": row.get("log_revenue"),
                "log_assets": row.get("log_assets"),
            })

        return survival_rows

    # ── Coverage Stats (for preview) ──────────────────────────────────────────

    async def get_coverage_stats(
        self, company_ids: list[str] | None = None
    ) -> dict:
        """Calculate coverage stats from the database without full export."""
        db = await get_db()

        # Total companies
        if company_ids:
            ph = ",".join("?" for _ in company_ids)
            cursor = await db.execute(
                f"SELECT COUNT(*) FROM companies WHERE id IN ({ph})", company_ids
            )
        else:
            cursor = await db.execute("SELECT COUNT(*) FROM companies")
        total_companies = (await cursor.fetchone())[0]

        # Companies with financial data (passed/manual_review PDFs)
        if company_ids:
            cursor = await db.execute(
                f"SELECT COUNT(DISTINCT company_id) FROM pdfs "
                f"WHERE status IN ('passed', 'manual_review') AND company_id IN ({ph})",
                company_ids,
            )
        else:
            cursor = await db.execute(
                "SELECT COUNT(DISTINCT company_id) FROM pdfs "
                "WHERE status IN ('passed', 'manual_review')"
            )
        companies_with_financial = (await cursor.fetchone())[0]

        # Companies with funding data
        if company_ids:
            cursor = await db.execute(
                f"SELECT COUNT(DISTINCT company_id) FROM funding_rounds "
                f"WHERE company_id IN ({ph})",
                company_ids,
            )
        else:
            cursor = await db.execute(
                "SELECT COUNT(DISTINCT company_id) FROM funding_rounds"
            )
        companies_with_funding = (await cursor.fetchone())[0]

        # Companies with both
        if company_ids:
            cursor = await db.execute(
                f"SELECT COUNT(DISTINCT p.company_id) FROM pdfs p "
                f"JOIN funding_rounds f ON p.company_id = f.company_id "
                f"WHERE p.status IN ('passed', 'manual_review') "
                f"AND p.company_id IN ({ph})",
                company_ids,
            )
        else:
            cursor = await db.execute(
                "SELECT COUNT(DISTINCT p.company_id) FROM pdfs p "
                "JOIN funding_rounds f ON p.company_id = f.company_id "
                "WHERE p.status IN ('passed', 'manual_review')"
            )
        companies_with_both = (await cursor.fetchone())[0]

        # Mergeable company-years (exportable PDFs)
        if company_ids:
            cursor = await db.execute(
                f"SELECT COUNT(*) FROM pdfs "
                f"WHERE status IN ('passed', 'manual_review') AND fiscal_year IS NOT NULL "
                f"AND company_id IN ({ph})",
                company_ids,
            )
        else:
            cursor = await db.execute(
                "SELECT COUNT(*) FROM pdfs "
                "WHERE status IN ('passed', 'manual_review') AND fiscal_year IS NOT NULL"
            )
        mergeable_company_years = (await cursor.fetchone())[0]

        # To calculate events/censored we need the full build, but we can estimate
        # from funding rounds that occur after fiscal year ends
        # For the preview, we'll do a simpler estimate
        censoring_date = await self._get_censoring_date()

        # Count company-years that have a subsequent funding round
        if company_ids:
            cursor = await db.execute(
                f"SELECT p.company_id, p.fiscal_year FROM pdfs p "
                f"WHERE p.status IN ('passed', 'manual_review') AND p.fiscal_year IS NOT NULL "
                f"AND p.company_id IN ({ph})",
                company_ids,
            )
        else:
            cursor = await db.execute(
                "SELECT p.company_id, p.fiscal_year FROM pdfs p "
                "WHERE p.status IN ('passed', 'manual_review') AND p.fiscal_year IS NOT NULL"
            )
        pdf_rows = await cursor.fetchall()

        events = 0
        censored = 0
        excluded = 0
        for pr in pdf_rows:
            fy_end = date(pr["fiscal_year"], 12, 31)
            censor_dt = date.fromisoformat(censoring_date)
            if (censor_dt - fy_end).days <= 0:
                excluded += 1
                continue
            # Check if there's a round after this fiscal year end
            cursor2 = await db.execute(
                "SELECT id FROM funding_rounds WHERE company_id = ? AND date > ? LIMIT 1",
                (pr["company_id"], fy_end.isoformat()),
            )
            if await cursor2.fetchone():
                events += 1
            else:
                censored += 1

        return {
            "total_companies": total_companies,
            "companies_with_financial": companies_with_financial,
            "companies_with_funding": companies_with_funding,
            "companies_with_both": companies_with_both,
            "mergeable_company_years": mergeable_company_years,
            "events": events,
            "censored": censored,
            "excluded": excluded,
            "censoring_date": censoring_date,
        }

    # ── XLSX Generation ───────────────────────────────────────────────────────

    async def generate_xlsx(
        self,
        merged_data: list[dict],
        survival_data: list[dict],
        funding_rounds: list[dict],
        financial_data: dict,
        censoring_date: str,
        export_dir: Path,
        include_dictionary: bool = True,
    ) -> str:
        """Generate combined multi-sheet Excel workbook."""
        wb = openpyxl.Workbook()
        wb.remove(wb.active)

        self._create_merged_dataset_sheet(wb, merged_data)
        self._create_funding_rounds_sheet(wb, funding_rounds)
        self._create_survival_sheet(wb, survival_data)
        # Include standard financial sheets
        self._financial_export._create_key_ratios_sheet(wb, financial_data)
        self._financial_export._create_company_summary_sheet(wb, financial_data)
        self._financial_export._create_metadata_sheet(wb, financial_data)
        if include_dictionary:
            self._create_combined_dictionary_sheet(wb, censoring_date)

        filename = "combined_export.xlsx"
        path = export_dir / filename
        wb.save(str(path))
        return filename

    def _create_merged_dataset_sheet(self, wb, merged_data: list[dict]):
        """Sheet 1: Merged Dataset — one row per company-year with all columns."""
        ws = wb.create_sheet("Merged Dataset")

        if not merged_data:
            ws.cell(row=1, column=1, value="No merged data available")
            return

        # Define column groups for coloring
        meta_cols = [
            "company_id", "company_name", "org_number", "sector",
            "fiscal_year", "status", "quality_score",
        ]
        financial_cols = IS_FIELD_ORDER + BS_FIELD_ORDER
        ratio_cols = [
            "operating_margin", "net_margin", "roe", "roa",
            "tax_burden", "interest_burden", "dupont_operating_margin",
            "asset_turnover", "equity_multiplier",
            "equity_ratio", "debt_to_equity", "current_ratio",
            "revenue_growth_pct", "asset_growth_pct", "equity_growth_pct",
            "sustainable_growth_rate", "growth_gap",
            "log_revenue", "log_assets",
        ]
        survival_cols = [
            "time", "event", "next_round_type", "next_round_type_label",
            "next_round_amount_sek", "next_round_date",
        ]

        all_cols = meta_cols + financial_cols + ratio_cols + survival_cols

        # Headers
        for ci, col in enumerate(all_cols, 1):
            cell = ws.cell(row=1, column=ci, value=col)
            cell.font = _HEADER_FONT
            cell.border = _THIN_BORDER
            if ci <= len(meta_cols):
                cell.fill = _FILL_META
            elif ci <= len(meta_cols) + len(financial_cols):
                cell.fill = _FILL_INCOME
            elif ci <= len(meta_cols) + len(financial_cols) + len(ratio_cols):
                cell.fill = _FILL_RATIOS
            else:
                cell.fill = _FILL_SURVIVAL

        # Data rows
        for ri, row in enumerate(merged_data, 2):
            for ci, col in enumerate(all_cols, 1):
                val = row.get(col)
                if val is None:
                    continue
                cell = ws.cell(row=ri, column=ci, value=val)
                # Format financial columns as SEK
                if col in financial_cols and isinstance(val, (int, float)):
                    cell.number_format = _FMT_SEK
                elif col in ratio_cols and isinstance(val, float):
                    if col in ("log_revenue", "log_assets", "asset_turnover",
                               "equity_multiplier", "debt_to_equity", "current_ratio"):
                        cell.number_format = _FMT_RATIO
                    else:
                        cell.number_format = _FMT_PCT
                elif col == "next_round_amount_sek" and isinstance(val, (int, float)):
                    cell.number_format = _FMT_SEK

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        _auto_width(ws)

    def _create_funding_rounds_sheet(self, wb, funding_rounds: list[dict]):
        """Sheet 2: Funding Rounds — one row per funding round."""
        ws = wb.create_sheet("Funding Rounds")

        headers = [
            "company_name", "org_number", "sector", "round_type",
            "round_type_label", "date", "amount", "currency",
            "amount_sek", "valuation", "lead_investor", "other_investors",
            "days_since_previous", "source_url", "notes",
        ]

        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=1, column=ci, value=h)
            cell.font = _HEADER_FONT
            cell.fill = _FILL_FUNDING
            cell.border = _THIN_BORDER

        for ri, r in enumerate(funding_rounds, 2):
            vals = [
                r.get("company_name", ""),
                r.get("org_number", ""),
                r.get("sector", ""),
                r.get("round_type", ""),
                ROUND_TYPE_LABELS.get(r.get("round_type", ""), r.get("round_type", "")),
                r.get("date", ""),
                r.get("amount"),
                r.get("currency", ""),
                r.get("amount_sek"),
                r.get("valuation"),
                r.get("lead_investor", ""),
                r.get("other_investors", ""),
                r.get("days_since_previous"),
                r.get("source_url", ""),
                r.get("notes", ""),
            ]
            for ci, val in enumerate(vals, 1):
                if val is None:
                    continue
                cell = ws.cell(row=ri, column=ci, value=val)
                if ci in (7, 9, 10) and isinstance(val, (int, float)):
                    cell.number_format = _FMT_SEK

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        _auto_width(ws)

    def _create_survival_sheet(self, wb, survival_data: list[dict]):
        """Sheet 3: Survival Analysis — formatted for R."""
        ws = wb.create_sheet("Survival Analysis")

        if not survival_data:
            ws.cell(row=1, column=1, value="No survival data available")
            return

        headers = list(survival_data[0].keys())

        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=1, column=ci, value=h)
            cell.font = _HEADER_FONT
            cell.fill = _FILL_SURVIVAL
            cell.border = _THIN_BORDER

        for ri, row in enumerate(survival_data, 2):
            for ci, h in enumerate(headers, 1):
                val = row.get(h)
                if val is None:
                    continue
                cell = ws.cell(row=ri, column=ci, value=val)
                if isinstance(val, float):
                    cell.number_format = _FMT_RATIO

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        _auto_width(ws)

    def _create_combined_dictionary_sheet(self, wb, censoring_date: str):
        """Extended data dictionary including funding and survival fields."""
        ws = wb.create_sheet("Data Dictionary")

        headers = ["Sheet", "Column", "Description", "Type", "Unit", "Notes"]
        for ci, h in enumerate(headers, 1):
            cell = ws.cell(row=1, column=ci, value=h)
            cell.font = _HEADER_FONT
            cell.fill = _FILL_META

        row = 2

        # Survival analysis fields
        surv_defs = [
            ("Survival Analysis", "id", "Observation ID (company_id + fiscal_year)", "text", "", "Unique per observation"),
            ("Survival Analysis", "time", "Days to next funding round", "integer", "days", "Right-censored if no subsequent round"),
            ("Survival Analysis", "event", "Event indicator", "integer", "0/1", "1 = raised next round, 0 = censored"),
            ("Survival Analysis", "sector", "Industry sector", "text", "", "For stratification in Cox models"),
            ("Survival Analysis", "tax_burden", "NI / IBT (DuPont #1)", "decimal", "ratio", "Tax efficiency"),
            ("Survival Analysis", "interest_burden", "IBT / OI (DuPont #2)", "decimal", "ratio", "Interest cost impact"),
            ("Survival Analysis", "operating_margin", "OI / Revenue (DuPont #3)", "decimal", "ratio", "Operational efficiency"),
            ("Survival Analysis", "asset_turnover", "Revenue / TA (DuPont #4)", "decimal", "ratio", "Asset utilization"),
            ("Survival Analysis", "equity_multiplier", "TA / TE (DuPont #5)", "decimal", "ratio", "Financial leverage"),
            ("Survival Analysis", "roe", "Net Income / Total Equity", "decimal", "ratio", ""),
            ("Survival Analysis", "roa", "Net Income / Total Assets", "decimal", "ratio", ""),
            ("Survival Analysis", "equity_ratio", "Total Equity / Total Assets", "decimal", "ratio", "Solvency"),
            ("Survival Analysis", "current_ratio", "Current Assets / Current Liabilities", "decimal", "ratio", "Liquidity"),
            ("Survival Analysis", "revenue_growth_pct", "YoY revenue growth", "decimal", "ratio", "Requires previous year"),
            ("Survival Analysis", "sgr", "ROE * retention_ratio", "decimal", "ratio", "Sustainable growth rate"),
            ("Survival Analysis", "growth_gap", "Actual growth - SGR", "decimal", "ratio", "Positive = outgrowing SGR"),
            ("Survival Analysis", "log_revenue", "ln(revenue)", "decimal", "", "Natural log; NA if revenue <= 0"),
            ("Survival Analysis", "log_assets", "ln(total_assets)", "decimal", "", "Natural log; NA if assets <= 0"),
        ]

        fund_defs = [
            ("Funding Rounds", "round_type", "Funding round type slug", "text", "", "12 valid types"),
            ("Funding Rounds", "date", "Round date", "date", "ISO", "YYYY-MM-DD"),
            ("Funding Rounds", "amount_sek", "Round amount in SEK", "numeric", "SEK", "Converted from original currency"),
            ("Funding Rounds", "valuation", "Pre-money valuation in SEK", "numeric", "SEK", "Not always available"),
            ("Funding Rounds", "days_since_previous", "Days since previous round", "integer", "days", "First round = null"),
        ]

        merged_defs = [
            ("Merged Dataset", "time", "Days from fiscal year end to next round", "integer", "days", "Censored if no subsequent round"),
            ("Merged Dataset", "event", "1 if subsequent round exists, 0 if censored", "integer", "0/1", ""),
            ("Merged Dataset", "next_round_type", "Type of next funding round", "text", "", "null if censored"),
            ("Merged Dataset", "next_round_amount_sek", "Amount of next round in SEK", "numeric", "SEK", "null if censored"),
        ]

        censoring_def = [
            ("", "", "", "", "", ""),
            ("CENSORING", f"Censoring date: {censoring_date}", "", "", "", ""),
            ("", "Date of most recent funding round in dataset", "", "", "",
             "Observations where fiscal_year_end > censoring_date are excluded"),
        ]

        for defs in [surv_defs, fund_defs, merged_defs, censoring_def]:
            for vals in defs:
                for ci, val in enumerate(vals, 1):
                    ws.cell(row=row, column=ci, value=val)
                row += 1
            row += 1  # blank row between sections

        ws.freeze_panes = "A2"
        _auto_width(ws)

    # ── CSV Generation ────────────────────────────────────────────────────────

    async def generate_merged_csv(
        self, merged_data: list[dict], export_dir: Path
    ) -> str:
        """Merged dataset CSV — one row per company-year."""
        filename = "merged_dataset.csv"
        path = export_dir / filename

        if not merged_data:
            path.write_text("", encoding="utf-8-sig")
            return filename

        headers = list(merged_data[0].keys())
        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.DictWriter(f, fieldnames=headers, quoting=csv.QUOTE_NONNUMERIC)
            writer.writeheader()
            for row in merged_data:
                # Replace None with empty string for CSV
                writer.writerow({k: (v if v is not None else "") for k, v in row.items()})
        return filename

    async def generate_survival_csv(
        self, survival_data: list[dict], export_dir: Path
    ) -> str:
        """Survival analysis CSV — formatted for R."""
        filename = "survival_analysis.csv"
        path = export_dir / filename

        if not survival_data:
            path.write_text("", encoding="utf-8-sig")
            return filename

        headers = list(survival_data[0].keys())
        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.DictWriter(f, fieldnames=headers, quoting=csv.QUOTE_NONNUMERIC)
            writer.writeheader()
            for row in survival_data:
                # R reads empty cells as NA, which is what we want for None
                writer.writerow({k: (v if v is not None else "") for k, v in row.items()})
        return filename

    async def generate_funding_csv(
        self, funding_rounds: list[dict], export_dir: Path
    ) -> str:
        """Funding rounds CSV."""
        filename = "funding_rounds.csv"
        path = export_dir / filename

        headers = [
            "company_id", "company_name", "org_number", "sector",
            "round_type", "round_type_label", "date", "amount", "currency",
            "amount_sek", "valuation", "lead_investor", "other_investors",
            "days_since_previous", "source_url", "notes",
        ]

        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f, quoting=csv.QUOTE_NONNUMERIC)
            writer.writerow(headers)
            for r in funding_rounds:
                writer.writerow([
                    r.get("company_id", ""),
                    r.get("company_name", ""),
                    r.get("org_number", ""),
                    r.get("sector", ""),
                    r.get("round_type", ""),
                    ROUND_TYPE_LABELS.get(r.get("round_type", ""), ""),
                    r.get("date", ""),
                    r.get("amount", ""),
                    r.get("currency", ""),
                    r.get("amount_sek", ""),
                    r.get("valuation") if r.get("valuation") is not None else "",
                    r.get("lead_investor", ""),
                    r.get("other_investors", ""),
                    r.get("days_since_previous") if r.get("days_since_previous") is not None else "",
                    r.get("source_url", ""),
                    r.get("notes", ""),
                ])
        return filename

    async def generate_r_script(self, export_dir: Path) -> str:
        """Generate the R analysis script."""
        filename = "thesis_analysis.R"
        path = export_dir / filename
        content = R_SCRIPT_TEMPLATE.format(
            date=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        )
        path.write_text(content.lstrip("\n"), encoding="utf-8")
        return filename

    async def generate_data_dictionary_md(
        self, censoring_date: str, export_dir: Path
    ) -> str:
        """Generate extended data dictionary with funding + survival fields."""
        # Start with the financial data dictionary
        filename = await self._financial_export.generate_data_dictionary_md(export_dir)

        # Append combined/survival sections
        path = export_dir / filename
        additions = f"""

---

## 7. Funding Round Fields

| Field | Description | Source | Notes |
|-------|-------------|--------|-------|
| `round_type` | Type of funding round | FundFlow (Crunchbase) | Pre-seed through Series D+ |
| `date` | Date of funding round | FundFlow (Crunchbase) | ISO format |
| `amount_sek` | Round amount in SEK | FundFlow | Converted from original currency |
| `valuation` | Pre-money valuation in SEK | FundFlow | Not always available |
| `lead_investor` | Lead investor name | FundFlow | |
| `days_since_previous` | Days since previous round | Calculated | First round = null |

---

## 8. Survival Analysis Fields

| Field | Description | Formula | Notes |
|-------|-------------|---------|-------|
| `time` | Days to next funding round | next_round_date - fiscal_year_end | Right-censored if no subsequent round |
| `event` | Event indicator | 1 if subsequent round exists, 0 if censored | Binary |
| `id` | Observation ID | company_id + "_" + fiscal_year | Unique per observation |
| `log_revenue` | Natural log of revenue | ln(revenue) | Common in survival models; NA if revenue <= 0 |
| `log_assets` | Natural log of total assets | ln(total_assets) | NA if total_assets <= 0 |
| `sgr` | Sustainable growth rate | ROE * retention_ratio | Retention assumed 1.0 for startups |
| `growth_gap` | Actual growth - SGR | revenue_growth - sgr | Positive = outgrowing internal financing |

---

## 9. Censoring

Observations are right-censored if no subsequent funding round is observed after
the fiscal year end. The censoring date is **{censoring_date}** (date of the most
recent funding round in the dataset).

- Censored time = censoring_date - fiscal_year_end
- Observations where fiscal_year_end >= censoring_date are excluded entirely

---

## 10. How to Use in R

```r
library(survival)
data <- read.csv("survival_analysis.csv")
surv_obj <- Surv(time = data$time, event = data$event)

# Kaplan-Meier
km_fit <- survfit(surv_obj ~ sector, data = data)
plot(km_fit)

# Cox PH with DuPont components
cox_model <- coxph(surv_obj ~ operating_margin + tax_burden +
                    asset_turnover + growth_gap + sector, data = data)
summary(cox_model)
```
"""
        with open(path, "a", encoding="utf-8") as f:
            f.write(additions)

        return filename

    # ── Orchestrator ──────────────────────────────────────────────────────────

    async def create_combined_export(
        self,
        formats: list[str],
        company_ids: list[str] | None = None,
        include_r_script: bool = True,
        include_data_dictionary: bool = True,
        only_matched: bool = False,
    ) -> dict:
        """Main export method for the combined dataset."""
        export_id = _uid("cex")
        export_dir = EXPORT_DIR / export_id
        export_dir.mkdir(parents=True, exist_ok=True)

        db = await get_db()

        # Record export in DB
        await db.execute(
            "INSERT INTO exports (id, type, status, formats) VALUES (?, 'combined', 'generating', ?)",
            (export_id, json.dumps(formats)),
        )
        await db.commit()

        try:
            # Build core datasets
            merged_data, censoring_date = await self.build_merged_dataset(
                company_ids, only_matched
            )
            survival_data = await self.build_survival_dataset(merged_data)
            funding_rounds = await self._get_all_funding_rounds()
            financial_data = await self._financial_export.gather_export_data(company_ids)

            # Add calculated fields to funding rounds (days_since_previous, labels)
            from app.services.funding_service import _add_calculated_fields
            rounds_by_company: dict[str, list[dict]] = {}
            for r in funding_rounds:
                rounds_by_company.setdefault(r["company_id"], []).append(r)
            enriched_rounds: list[dict] = []
            for company_rounds in rounds_by_company.values():
                enriched_rounds.extend(_add_calculated_fields(company_rounds))

            files: list[dict] = []

            if "xlsx" in formats:
                fname = await self.generate_xlsx(
                    merged_data, survival_data, enriched_rounds,
                    financial_data, censoring_date, export_dir,
                    include_data_dictionary,
                )
                files.append(self._file_info(fname, "xlsx", export_dir))

            if "csv" in formats:
                # Core CSVs
                fname = await self.generate_merged_csv(merged_data, export_dir)
                files.append(self._file_info(fname, "csv", export_dir))

                fname = await self.generate_survival_csv(survival_data, export_dir)
                files.append(self._file_info(fname, "csv", export_dir))

                fname = await self.generate_funding_csv(enriched_rounds, export_dir)
                files.append(self._file_info(fname, "csv", export_dir))

                # Reuse financial CSVs
                fname = await self._financial_export.generate_csv_wide(
                    financial_data, export_dir
                )
                files.append(self._file_info(fname, "csv", export_dir))

                fname = await self._financial_export.generate_csv_metadata(
                    financial_data, export_dir
                )
                files.append(self._file_info(fname, "csv", export_dir))

                fname = await self._financial_export.generate_csv_ratios(
                    financial_data, export_dir
                )
                files.append(self._file_info(fname, "csv", export_dir))

            if "xml" in formats:
                fname = await self._financial_export.generate_xml(
                    financial_data, export_dir
                )
                files.append(self._file_info(fname, "xml", export_dir))

            if include_r_script:
                fname = await self.generate_r_script(export_dir)
                files.append(self._file_info(fname, "r", export_dir))

            if include_data_dictionary:
                fname = await self.generate_data_dictionary_md(
                    censoring_date, export_dir
                )
                files.append(self._file_info(fname, "md", export_dir))

            total_size = sum(f["size_bytes"] for f in files)

            # Save file records
            for fi in files:
                fid = _uid("exf")
                await db.execute(
                    "INSERT INTO export_files (id, export_id, filename, format, "
                    "size_bytes, file_path) VALUES (?, ?, ?, ?, ?, ?)",
                    (fid, export_id, fi["name"], fi["format"],
                     fi["size_bytes"], fi["path"]),
                )

            company_count = len(set(r["company_id"] for r in merged_data)) if merged_data else 0
            await db.execute(
                "UPDATE exports SET status='ready', company_count=?, file_count=?, "
                "total_size_bytes=? WHERE id=?",
                (company_count, len(files), total_size, export_id),
            )
            await db.commit()

            logger.info(
                "Combined export %s ready: %d files, %d companies, %d obs, %d events",
                export_id, len(files), company_count,
                len(survival_data),
                sum(1 for s in survival_data if s["event"] == 1),
            )

            return {
                "export_id": export_id,
                "status": "ready",
                "type": "combined",
                "created_at": datetime.now(timezone.utc).isoformat(),
                "company_count": company_count,
                "observation_count": len(survival_data),
                "events": sum(1 for s in survival_data if s["event"] == 1),
                "censored": sum(1 for s in survival_data if s["event"] == 0),
                "censoring_date": censoring_date,
                "files": files,
            }

        except Exception as exc:
            logger.error("Combined export %s failed: %s", export_id, exc)
            await db.execute(
                "UPDATE exports SET status='failed' WHERE id=?", (export_id,)
            )
            await db.commit()
            raise

    def _file_info(self, filename: str, fmt: str, export_dir: Path) -> dict:
        path = export_dir / filename
        return {
            "name": filename,
            "format": fmt,
            "size_bytes": path.stat().st_size,
            "path": str(path),
        }

    async def create_zip(self, export_id: str) -> Path:
        """Create a ZIP of all files for a combined export."""
        db = await get_db()
        rows = await db.execute(
            "SELECT filename, file_path FROM export_files WHERE export_id = ?",
            (export_id,),
        )
        files = await rows.fetchall()
        if not files:
            raise FileNotFoundError(f"No files found for export {export_id}")

        zip_path = EXPORT_DIR / export_id / f"combined_export_{export_id}.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for row in files:
                zf.write(row["file_path"], row["filename"])
        return zip_path

    async def delete_export(self, export_id: str) -> bool:
        """Delete a combined export and its files."""
        db = await get_db()
        cursor = await db.execute(
            "SELECT id FROM exports WHERE id = ?", (export_id,)
        )
        if not await cursor.fetchone():
            return False

        export_dir = EXPORT_DIR / export_id
        if export_dir.exists():
            import shutil
            shutil.rmtree(export_dir)

        await db.execute("DELETE FROM exports WHERE id = ?", (export_id,))
        await db.commit()
        return True


combined_export_service = CombinedExportService()
