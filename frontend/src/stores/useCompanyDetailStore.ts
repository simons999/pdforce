import { create } from 'zustand';

// Field definitions for Income Statement and Balance Sheet
export interface FieldDefinition {
  key: string;
  label: string;
  swedishTerm: string;
  category: 'income_statement' | 'balance_sheet';
  group?: string;
  required?: boolean; // required for DuPont
}

export const INCOME_STATEMENT_FIELDS: FieldDefinition[] = [
  { key: 'revenue', label: 'Revenue', swedishTerm: 'Nettoomsättning', category: 'income_statement', required: true },
  { key: 'other_operating_income', label: 'Other Operating Income', swedishTerm: 'Övriga rörelseintäkter', category: 'income_statement' },
  { key: 'operating_income', label: 'Operating Income', swedishTerm: 'Rörelseresultat', category: 'income_statement', required: true },
  { key: 'financial_income', label: 'Financial Income', swedishTerm: 'Finansiella intäkter', category: 'income_statement' },
  { key: 'financial_expenses', label: 'Financial Expenses', swedishTerm: 'Finansiella kostnader', category: 'income_statement' },
  { key: 'income_before_tax', label: 'Income Before Tax', swedishTerm: 'Resultat före skatt', category: 'income_statement', required: true },
  { key: 'tax', label: 'Tax', swedishTerm: 'Skatt', category: 'income_statement', required: true },
  { key: 'net_income', label: 'Net Income', swedishTerm: 'Årets resultat', category: 'income_statement', required: true },
];

export const BALANCE_SHEET_FIELDS: FieldDefinition[] = [
  // Assets
  { key: 'intangible_assets', label: 'Intangible Assets', swedishTerm: 'Immateriella anläggningstillgångar', category: 'balance_sheet', group: 'Non-Current Assets' },
  { key: 'tangible_assets', label: 'Tangible Assets', swedishTerm: 'Materiella anläggningstillgångar', category: 'balance_sheet', group: 'Non-Current Assets' },
  { key: 'financial_fixed_assets', label: 'Financial Fixed Assets', swedishTerm: 'Finansiella anläggningstillgångar', category: 'balance_sheet', group: 'Non-Current Assets' },
  { key: 'inventories', label: 'Inventories', swedishTerm: 'Varulager', category: 'balance_sheet', group: 'Current Assets' },
  { key: 'accounts_receivable', label: 'Accounts Receivable', swedishTerm: 'Kundfordringar', category: 'balance_sheet', group: 'Current Assets' },
  { key: 'other_receivables', label: 'Other Receivables', swedishTerm: 'Övriga fordringar', category: 'balance_sheet', group: 'Current Assets' },
  { key: 'cash', label: 'Cash & Equivalents', swedishTerm: 'Kassa och bank', category: 'balance_sheet', group: 'Current Assets' },
  { key: 'total_assets', label: 'Total Assets', swedishTerm: 'Summa tillgångar', category: 'balance_sheet', required: true },
  // Equity & Liabilities
  { key: 'share_capital', label: 'Share Capital', swedishTerm: 'Aktiekapital', category: 'balance_sheet', group: 'Equity' },
  { key: 'retained_earnings', label: 'Retained Earnings', swedishTerm: 'Balanserat resultat', category: 'balance_sheet', group: 'Equity' },
  { key: 'total_equity', label: 'Total Equity', swedishTerm: 'Summa eget kapital', category: 'balance_sheet', required: true },
  { key: 'long_term_debt', label: 'Long-Term Debt', swedishTerm: 'Långfristiga skulder', category: 'balance_sheet', group: 'Liabilities' },
  { key: 'accounts_payable', label: 'Accounts Payable', swedishTerm: 'Leverantörsskulder', category: 'balance_sheet', group: 'Liabilities' },
  { key: 'other_liabilities', label: 'Other Liabilities', swedishTerm: 'Övriga skulder', category: 'balance_sheet', group: 'Liabilities' },
  { key: 'total_equity_and_liabilities', label: 'Total Equity & Liabilities', swedishTerm: 'Summa eget kapital och skulder', category: 'balance_sheet' },
];

export type FieldSource = 'auto' | 'ai' | 'ai_corrected' | 'manual';

export interface FieldValue {
  value: number | null;
  confidence: number | null; // null for manual
  source: FieldSource;
  original_value?: number | null;
}

export interface YearData {
  year: number;
  status: 'passed' | 'failed' | 'review' | 'not_processed' | 'manual';
  quality: number | null;
  extracted_on?: string;
  retries?: number;
  has_pdf: boolean;
  fields: Record<string, FieldValue>;
}

export interface ValidationCheck {
  id: string;
  name: string;
  status: 'pass' | 'fail' | 'warn';
  detail: string;
}

interface CompanyDetailState {
  yearData: Record<string, YearData>; // keyed by companyId_year
  editingField: { companyId: string; year: number; fieldKey: string } | null;

  setYearData: (companyId: string, year: number, data: YearData) => void;
  getYearData: (companyId: string, year: number) => YearData | undefined;
  getAllYears: (companyId: string) => YearData[];
  updateField: (companyId: string, year: number, fieldKey: string, value: number | null, reason?: string) => void;
  addBlankYear: (companyId: string, year: number) => void;
  setEditingField: (editing: { companyId: string; year: number; fieldKey: string } | null) => void;
}

function generateMockYearData(year: number): YearData {
  const base = 8000000 + (year - 2019) * 3000000;
  const rand = (min: number, max: number) => Math.round(min + Math.random() * (max - min));
  const conf = () => rand(80, 99);

  const revenue = base + rand(-500000, 500000);
  const opIncome = Math.round(revenue * (0.15 + Math.random() * 0.15));
  const finExpenses = -rand(50000, 200000);
  const finIncome = rand(0, 50000);
  const ibt = opIncome + finIncome + finExpenses;
  const tax = Math.round(-ibt * 0.22);
  const netIncome = ibt + tax;
  const totalAssets = Math.round(revenue * (1.5 + Math.random() * 0.5));
  const totalEquity = Math.round(totalAssets * (0.3 + Math.random() * 0.2));

  const mkField = (v: number | null, src: FieldSource = 'auto'): FieldValue => ({
    value: v,
    confidence: src === 'manual' ? null : conf(),
    source: src,
  });

  return {
    year,
    status: 'passed',
    quality: rand(85, 98),
    extracted_on: `2024-0${rand(1, 9)}-${rand(10, 28)}`,
    retries: rand(0, 2),
    has_pdf: true,
    fields: {
      revenue: mkField(revenue),
      other_operating_income: mkField(rand(100000, 500000)),
      operating_income: mkField(opIncome),
      financial_income: mkField(finIncome),
      financial_expenses: mkField(finExpenses),
      income_before_tax: mkField(ibt),
      tax: mkField(tax),
      net_income: mkField(netIncome),
      intangible_assets: mkField(rand(100000, 1000000)),
      tangible_assets: mkField(rand(2000000, 8000000)),
      financial_fixed_assets: mkField(rand(50000, 500000)),
      inventories: mkField(rand(500000, 3000000)),
      accounts_receivable: mkField(rand(1000000, 4000000)),
      other_receivables: mkField(rand(100000, 500000)),
      cash: mkField(rand(500000, 3000000)),
      total_assets: mkField(totalAssets),
      share_capital: mkField(rand(100000, 500000)),
      retained_earnings: mkField(rand(1000000, 5000000)),
      total_equity: mkField(totalEquity),
      long_term_debt: mkField(rand(1000000, 5000000)),
      accounts_payable: mkField(rand(500000, 2000000)),
      other_liabilities: mkField(rand(500000, 3000000)),
      total_equity_and_liabilities: mkField(totalAssets),
    },
  };
}

export const useCompanyDetailStore = create<CompanyDetailState>()((set, get) => ({
  yearData: {},
  editingField: null,

  setYearData: (companyId, year, data) => {
    set((s) => ({
      yearData: { ...s.yearData, [`${companyId}_${year}`]: data },
    }));
  },

  getYearData: (companyId, year) => {
    const key = `${companyId}_${year}`;
    const data = get().yearData[key];
    if (!data) {
      // Generate mock data on first access
      const mock = generateMockYearData(year);
      set((s) => ({ yearData: { ...s.yearData, [key]: mock } }));
      return mock;
    }
    return data;
  },

  getAllYears: (companyId) => {
    const { yearData } = get();
    const prefix = `${companyId}_`;
    return Object.entries(yearData)
      .filter(([k]) => k.startsWith(prefix))
      .map(([, v]) => v)
      .sort((a, b) => a.year - b.year);
  },

  updateField: (companyId, year, fieldKey, value, reason) => {
    const key = `${companyId}_${year}`;
    const existing = get().yearData[key];
    if (!existing) return;

    const currentField = existing.fields[fieldKey];
    const updatedField: FieldValue = {
      value,
      confidence: null,
      source: 'manual',
      original_value: currentField?.value ?? null,
    };

    set((s) => ({
      yearData: {
        ...s.yearData,
        [key]: {
          ...existing,
          fields: { ...existing.fields, [fieldKey]: updatedField },
        },
      },
      editingField: null,
    }));
  },

  addBlankYear: (companyId, year) => {
    const key = `${companyId}_${year}`;
    const fields: Record<string, FieldValue> = {};
    [...INCOME_STATEMENT_FIELDS, ...BALANCE_SHEET_FIELDS].forEach((f) => {
      fields[f.key] = { value: null, confidence: null, source: 'manual' };
    });

    set((s) => ({
      yearData: {
        ...s.yearData,
        [key]: {
          year,
          status: 'manual',
          quality: null,
          has_pdf: false,
          fields,
        },
      },
    }));
  },

  setEditingField: (editing) => set({ editingField: editing }),
}));

// Ratio calculation helpers
export function calcRatios(fields: Record<string, FieldValue>) {
  const v = (key: string) => fields[key]?.value ?? null;

  const revenue = v('revenue');
  const opIncome = v('operating_income');
  const ibt = v('income_before_tax');
  const netIncome = v('net_income');
  const totalAssets = v('total_assets');
  const totalEquity = v('total_equity');

  const safe = (n: number | null, d: number | null) =>
    n != null && d != null && d !== 0 ? n / d : null;

  const taxBurden = safe(netIncome, ibt);
  const interestBurden = safe(ibt, opIncome);
  const opMargin = safe(opIncome, revenue);
  const assetTurnover = safe(revenue, totalAssets);
  const eqMultiplier = safe(totalAssets, totalEquity);
  const roe =
    taxBurden != null && interestBurden != null && opMargin != null && assetTurnover != null && eqMultiplier != null
      ? taxBurden * interestBurden * opMargin * assetTurnover * eqMultiplier
      : null;
  const netMargin = safe(netIncome, revenue);
  const roa = safe(netIncome, totalAssets);
  const eqRatio = safe(totalEquity, totalAssets);
  const debtToEquity = totalAssets != null && totalEquity != null && totalEquity !== 0
    ? (totalAssets - totalEquity) / totalEquity
    : null;

  return {
    taxBurden,
    interestBurden,
    opMargin,
    assetTurnover,
    eqMultiplier,
    roe,
    netMargin,
    roa,
    eqRatio,
    debtToEquity,
  };
}

export function calcGrowthRatios(
  currentFields: Record<string, FieldValue>,
  prevFields: Record<string, FieldValue> | null
) {
  const v = (f: Record<string, FieldValue>, key: string) => f[key]?.value ?? null;

  const curRevenue = v(currentFields, 'revenue');
  const prevRevenue = prevFields ? v(prevFields, 'revenue') : null;
  const revenueGrowth =
    curRevenue != null && prevRevenue != null && prevRevenue !== 0
      ? (curRevenue - prevRevenue) / prevRevenue
      : null;

  const curAssets = v(currentFields, 'total_assets');
  const prevAssets = prevFields ? v(prevFields, 'total_assets') : null;
  const assetGrowth =
    curAssets != null && prevAssets != null && prevAssets !== 0
      ? (curAssets - prevAssets) / prevAssets
      : null;

  const netIncome = v(currentFields, 'net_income');
  const totalEquity = v(currentFields, 'total_equity');
  const roe = netIncome != null && totalEquity != null && totalEquity !== 0 ? netIncome / totalEquity : null;
  // SGR = ROE * (1 - payout ratio), assume payout = 0 for Swedish private companies
  const sgr = roe;
  const growthGap = revenueGrowth != null && sgr != null ? revenueGrowth - sgr : null;

  return { revenueGrowth, assetGrowth, sgr, growthGap };
}
