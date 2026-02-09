import { useCompanyStore, Company } from '@/stores/useCompanyStore';
import { useFundingStore, FundingRound } from '@/stores/useFundingStore';
import { useCompanyDetailStore, calcRatios, calcGrowthRatios, YearData } from '@/stores/useCompanyDetailStore';

export interface MergedRow {
  company_id: string;
  company_name: string;
  org_number: string;
  sector: string;
  fiscal_year: number;
  revenue: number | null;
  operating_income: number | null;
  net_income: number | null;
  total_assets: number | null;
  total_equity: number | null;
  operating_margin: number | null;
  roe: number | null;
  roa: number | null;
  tax_burden: number | null;
  interest_burden: number | null;
  asset_turnover: number | null;
  equity_multiplier: number | null;
  equity_ratio: number | null;
  revenue_growth: number | null;
  sgr: number | null;
  growth_gap: number | null;
  time: number;
  event: 0 | 1;
  next_round_type: string | null;
  next_round_amount: number | null;
  next_round_date: string | null;
}

export interface SurvivalRow {
  id: string;
  time: number;
  event: 0 | 1;
  sector: string;
  operating_margin: number | null;
  roe: number | null;
  tax_burden: number | null;
  interest_burden: number | null;
  asset_turnover: number | null;
  equity_multiplier: number | null;
  sgr: number | null;
  growth_gap: number | null;
}

export function buildMergedDataset(
  companies: Company[],
  rounds: FundingRound[],
  detailStore: ReturnType<typeof useCompanyDetailStore.getState>,
  onlyWithBoth = false
): MergedRow[] {
  const merged: MergedRow[] = [];
  const now = Date.now();

  for (const company of companies) {
    const companyRounds = rounds
      .filter((r) => r.company_id === company.id)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    if (onlyWithBoth && companyRounds.length === 0) continue;

    const years = company.years_covered.length > 0 ? company.years_covered : [2019, 2020, 2021, 2022];
    const sortedYears = [...years].sort((a, b) => a - b);

    const yearDataMap: Record<number, YearData | undefined> = {};
    for (const y of sortedYears) {
      yearDataMap[y] = detailStore.getYearData(company.id, y);
    }

    for (const year of sortedYears) {
      const yd = yearDataMap[year];
      if (!yd) continue;

      const fiscalEnd = new Date(`${year}-12-31`).getTime();
      const nextRound = companyRounds.find((r) => new Date(r.date).getTime() > fiscalEnd);
      const daysToNext = nextRound
        ? Math.round((new Date(nextRound.date).getTime() - fiscalEnd) / 86400000)
        : Math.round((now - fiscalEnd) / 86400000);

      const ratios = calcRatios(yd.fields);
      const prevIdx = sortedYears.indexOf(year) - 1;
      const prevYd = prevIdx >= 0 ? yearDataMap[sortedYears[prevIdx]] : undefined;
      const growth = calcGrowthRatios(yd.fields, prevYd?.fields ?? null);

      merged.push({
        company_id: company.id,
        company_name: company.name,
        org_number: company.org_number,
        sector: company.sector,
        fiscal_year: year,
        revenue: yd.fields.revenue?.value ?? null,
        operating_income: yd.fields.operating_income?.value ?? null,
        net_income: yd.fields.net_income?.value ?? null,
        total_assets: yd.fields.total_assets?.value ?? null,
        total_equity: yd.fields.total_equity?.value ?? null,
        operating_margin: ratios.opMargin,
        roe: ratios.roe,
        roa: ratios.roa,
        tax_burden: ratios.taxBurden,
        interest_burden: ratios.interestBurden,
        asset_turnover: ratios.assetTurnover,
        equity_multiplier: ratios.eqMultiplier,
        equity_ratio: ratios.eqRatio,
        revenue_growth: growth.revenueGrowth,
        sgr: growth.sgr,
        growth_gap: growth.growthGap,
        time: daysToNext,
        event: nextRound ? 1 : 0,
        next_round_type: nextRound?.round_type ?? null,
        next_round_amount: nextRound?.amount_sek ?? null,
        next_round_date: nextRound?.date ?? null,
      });
    }
  }

  return merged;
}

export function toSurvivalRows(merged: MergedRow[]): SurvivalRow[] {
  return merged.map((r) => ({
    id: `${r.company_id.slice(0, 8)}_${r.fiscal_year}`,
    time: r.time,
    event: r.event,
    sector: r.sector,
    operating_margin: r.operating_margin,
    roe: r.roe,
    tax_burden: r.tax_burden,
    interest_burden: r.interest_burden,
    asset_turnover: r.asset_turnover,
    equity_multiplier: r.equity_multiplier,
    sgr: r.sgr,
    growth_gap: r.growth_gap,
  }));
}

export function generateRScript(date: string): string {
  return `# PDForce + FundFlow Analysis Script
# Generated: ${date}
# Research: DuPont Decomposition & Survival Analysis

library(tidyverse)
library(survival)
library(survminer)

# Load data
financial <- read.csv("financial_data_wide.csv")
funding <- read.csv("funding_rounds.csv")
merged <- read.csv("merged_dataset.csv")
survival_data <- read.csv("survival_analysis.csv")

# --- Kaplan-Meier Curves by Sector ---
km_fit <- survfit(Surv(time, event) ~ sector, data = survival_data)
ggsurvplot(km_fit, data = survival_data,
           title = "Time to Next Funding Round by Sector",
           xlab = "Days", ylab = "Probability of Not Yet Raised")

# --- Cox Proportional Hazards Model ---
# RQ1: Which profitability components predict faster funding?
cox_model <- coxph(
  Surv(time, event) ~ operating_margin + tax_burden + interest_burden +
    asset_turnover + equity_multiplier + sector,
  data = survival_data
)
summary(cox_model)

# RQ2: Does outgrowing SGR predict faster funding?
cox_growth <- coxph(
  Surv(time, event) ~ growth_gap + sector,
  data = survival_data
)
summary(cox_growth)

# RQ3: Do relationships differ by sector?
# Stratified model
cox_stratified <- coxph(
  Surv(time, event) ~ operating_margin + growth_gap + strata(sector),
  data = survival_data
)
summary(cox_stratified)

# Check proportional hazards assumption
cox.zph(cox_model)
`;
}

function toCsvString(headers: string[], rows: Record<string, any>[]): string {
  const escape = (v: any) => {
    if (v == null) return '';
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escape(row[h])).join(','));
  }
  return lines.join('\n');
}

export function mergedToCsv(rows: MergedRow[]): string {
  const headers = [
    'company_id', 'company_name', 'org_number', 'sector', 'fiscal_year',
    'revenue', 'operating_income', 'net_income', 'total_assets', 'total_equity',
    'operating_margin', 'roe', 'roa', 'tax_burden', 'interest_burden',
    'asset_turnover', 'equity_multiplier', 'equity_ratio', 'revenue_growth', 'sgr', 'growth_gap',
    'time', 'event', 'next_round_type', 'next_round_amount', 'next_round_date',
  ];
  return toCsvString(headers, rows);
}

export function survivalToCsv(rows: SurvivalRow[]): string {
  const headers = [
    'id', 'time', 'event', 'sector',
    'operating_margin', 'roe', 'tax_burden', 'interest_burden',
    'asset_turnover', 'equity_multiplier', 'sgr', 'growth_gap',
  ];
  return toCsvString(headers, rows);
}

export function fundingRoundsToCsv(rounds: FundingRound[]): string {
  const headers = [
    'id', 'company_id', 'round_type', 'date', 'amount', 'currency',
    'amount_sek', 'valuation', 'lead_investor', 'other_investors',
    'source_url', 'notes', 'days_since_previous',
  ];
  return toCsvString(headers, rounds);
}

export function generateDataDictionary(): string {
  return `# PDForce + FundFlow Data Dictionary

## merged_dataset.csv
| Column | Type | Description |
|--------|------|-------------|
| company_id | string | Unique company identifier |
| company_name | string | Company name |
| org_number | string | Swedish organization number (10 digits) |
| sector | string | Sector classification |
| fiscal_year | integer | Fiscal year |
| revenue | numeric | Revenue (Nettoomsättning) in SEK |
| operating_income | numeric | Operating income (Rörelseresultat) in SEK |
| net_income | numeric | Net income (Årets resultat) in SEK |
| total_assets | numeric | Total assets (Summa tillgångar) in SEK |
| total_equity | numeric | Total equity (Summa eget kapital) in SEK |
| operating_margin | numeric | Operating income / Revenue |
| roe | numeric | DuPont ROE (5-component decomposition) |
| roa | numeric | Return on Assets |
| tax_burden | numeric | Net Income / Income Before Tax |
| interest_burden | numeric | Income Before Tax / Operating Income |
| asset_turnover | numeric | Revenue / Total Assets |
| equity_multiplier | numeric | Total Assets / Total Equity |
| equity_ratio | numeric | Total Equity / Total Assets |
| revenue_growth | numeric | Year-over-year revenue growth rate |
| sgr | numeric | Sustainable Growth Rate (ROE × retention) |
| growth_gap | numeric | Revenue Growth − SGR |
| time | integer | Days to next funding round (or censoring date) |
| event | binary | 1 = subsequent round occurred, 0 = censored |
| next_round_type | string | Type of next round (if event=1) |
| next_round_amount | numeric | Amount of next round in SEK (if event=1) |
| next_round_date | date | Date of next round (if event=1) |

## survival_analysis.csv
Pre-formatted for R's \`survival\` package. Use with \`Surv(time, event)\`.

## funding_rounds.csv
All tracked funding rounds with amounts normalized to SEK.

## R Script
Starter script with Kaplan-Meier curves, Cox PH models for three research questions.
`;
}

export function downloadBlob(content: string, filename: string, mimeType = 'text/csv') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
