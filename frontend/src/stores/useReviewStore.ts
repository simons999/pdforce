import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type FieldStatus = 'passed' | 'warning' | 'ai_corrected' | 'ai_added' | 'missing' | 'manually_corrected';

export interface ExtractedField {
  field_path: string;
  label: string;
  value: number | null;
  raw_text: string;
  confidence: number;
  status: FieldStatus;
  ai_original?: number;
  source_page?: number;
}

export interface ValidationCheck {
  type: 'error' | 'warning';
  message: string;
}

export interface ReviewItem {
  pdf_id: string;
  company_id: string;
  company_name: string;
  company_sector: string;
  year: number;
  filename: string;
  quality_score: number;
  attempt_count: number;
  validation_checks: ValidationCheck[];
  income_statement: ExtractedField[];
  balance_sheet: ExtractedField[];
  source_page: number;
  total_pages: number;
  status: 'pending' | 'approved' | 'reprocessing';
}

interface ReviewState {
  items: ReviewItem[];
  currentIndex: number;
  approvedThisSession: number;
  reprocessedThisSession: number;
  filterCompany: string;
  sortBy: 'recent' | 'company' | 'error_type';
  searchQuery: string;

  setItems: (items: ReviewItem[]) => void;
  setCurrentIndex: (i: number) => void;
  setFilterCompany: (c: string) => void;
  setSortBy: (s: 'recent' | 'company' | 'error_type') => void;
  setSearchQuery: (q: string) => void;
  approveItem: (pdfId: string) => void;
  reprocessItem: (pdfId: string) => void;
  updateFieldValue: (pdfId: string, section: 'income_statement' | 'balance_sheet', fieldPath: string, newValue: number) => void;
  getFilteredItems: () => ReviewItem[];
  getPendingItems: () => ReviewItem[];
  goToNext: () => void;
  goToPrev: () => void;
  generateMockData: (companies: Array<{ id: string; name: string; sector: string }>) => void;
}

const INCOME_FIELDS = [
  { field_path: 'revenue', label: 'Nettoomsättning (Revenue)' },
  { field_path: 'other_income', label: 'Övriga intäkter (Other Income)' },
  { field_path: 'raw_materials', label: 'Råvaror och förnödenheter' },
  { field_path: 'personnel_costs', label: 'Personalkostnader' },
  { field_path: 'depreciation', label: 'Avskrivningar' },
  { field_path: 'other_expenses', label: 'Övriga kostnader' },
  { field_path: 'operating_income', label: 'Rörelseresultat (EBIT)' },
  { field_path: 'financial_income', label: 'Finansiella intäkter' },
  { field_path: 'financial_expenses', label: 'Finansiella kostnader' },
  { field_path: 'net_income', label: 'Årets resultat (Net Income)' },
];

const BALANCE_FIELDS = [
  { field_path: 'fixed_assets', label: 'Anläggningstillgångar' },
  { field_path: 'current_assets', label: 'Omsättningstillgångar' },
  { field_path: 'inventory', label: 'Varulager' },
  { field_path: 'receivables', label: 'Fordringar' },
  { field_path: 'cash', label: 'Kassa och bank' },
  { field_path: 'total_assets', label: 'Summa tillgångar' },
  { field_path: 'equity', label: 'Eget kapital' },
  { field_path: 'long_term_debt', label: 'Långfristiga skulder' },
  { field_path: 'short_term_debt', label: 'Kortfristiga skulder' },
  { field_path: 'total_equity_liabilities', label: 'Summa skulder och eget kapital' },
];

function randInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generateFields(
  fields: Array<{ field_path: string; label: string }>,
  hasMissing: boolean
): ExtractedField[] {
  return fields.map((f, i) => {
    const isMissing = hasMissing && i === fields.length - 2 && Math.random() > 0.5;
    const isAiCorrected = !isMissing && Math.random() > 0.85;
    const isAiAdded = !isMissing && !isAiCorrected && Math.random() > 0.9;
    const isWarning = !isMissing && !isAiCorrected && !isAiAdded && Math.random() > 0.85;

    const value = isMissing ? null : randInt(100000, 50000000);
    let status: FieldStatus = 'passed';
    if (isMissing) status = 'missing';
    else if (isAiCorrected) status = 'ai_corrected';
    else if (isAiAdded) status = 'ai_added';
    else if (isWarning) status = 'warning';

    return {
      field_path: f.field_path,
      label: f.label,
      value,
      raw_text: value ? value.toLocaleString('sv-SE') : '',
      confidence: isMissing ? 0 : isWarning ? randInt(40, 65) : randInt(60, 99),
      status,
      ai_original: isAiCorrected ? randInt(100000, 50000000) : undefined,
      source_page: randInt(5, 20),
    };
  });
}

export const useReviewStore = create<ReviewState>()(
  persist(
    (set, get) => ({
      items: [],
      currentIndex: 0,
      approvedThisSession: 0,
      reprocessedThisSession: 0,
      filterCompany: 'all',
      sortBy: 'recent',
      searchQuery: '',

      setItems: (items) => set({ items, currentIndex: 0 }),
      setCurrentIndex: (i) => set({ currentIndex: i }),
      setFilterCompany: (c) => set({ filterCompany: c }),
      setSortBy: (s) => set({ sortBy: s }),
      setSearchQuery: (q) => set({ searchQuery: q }),

      approveItem: (pdfId) =>
        set((s) => {
          const items = s.items.map((item) =>
            item.pdf_id === pdfId ? { ...item, status: 'approved' as const } : item
          );
          const pending = items.filter((i) => i.status === 'pending');
          const newIndex = Math.min(s.currentIndex, Math.max(0, pending.length - 1));
          return { items, approvedThisSession: s.approvedThisSession + 1, currentIndex: newIndex };
        }),

      reprocessItem: (pdfId) =>
        set((s) => {
          const items = s.items.map((item) =>
            item.pdf_id === pdfId ? { ...item, status: 'reprocessing' as const } : item
          );
          const pending = items.filter((i) => i.status === 'pending');
          const newIndex = Math.min(s.currentIndex, Math.max(0, pending.length - 1));
          return { items, reprocessedThisSession: s.reprocessedThisSession + 1, currentIndex: newIndex };
        }),

      updateFieldValue: (pdfId, section, fieldPath, newValue) =>
        set((s) => ({
          items: s.items.map((item) => {
            if (item.pdf_id !== pdfId) return item;
            return {
              ...item,
              [section]: item[section].map((f) =>
                f.field_path === fieldPath
                  ? { ...f, value: newValue, status: 'manually_corrected' as FieldStatus }
                  : f
              ),
            };
          }),
        })),

      getFilteredItems: () => {
        const { items, filterCompany, sortBy, searchQuery } = get();
        let filtered = items.filter((i) => i.status === 'pending');

        if (filterCompany !== 'all') {
          filtered = filtered.filter((i) => i.company_id === filterCompany);
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          filtered = filtered.filter((i) => i.company_name.toLowerCase().includes(q));
        }

        if (sortBy === 'company') {
          filtered.sort((a, b) => a.company_name.localeCompare(b.company_name));
        } else if (sortBy === 'error_type') {
          filtered.sort((a, b) => b.validation_checks.length - a.validation_checks.length);
        }

        return filtered;
      },

      getPendingItems: () => get().items.filter((i) => i.status === 'pending'),

      goToNext: () => {
        const pending = get().getFilteredItems();
        const { currentIndex } = get();
        if (currentIndex < pending.length - 1) {
          set({ currentIndex: currentIndex + 1 });
        }
      },

      goToPrev: () => {
        const { currentIndex } = get();
        if (currentIndex > 0) {
          set({ currentIndex: currentIndex - 1 });
        }
      },

      generateMockData: (companies) => {
        if (companies.length === 0) return;

        const items: ReviewItem[] = [];
        const errorTemplates: ValidationCheck[][] = [
          [
            { type: 'error', message: 'Balance Sheet Identity: Assets (25 000 000) ≠ Equity (7 000 000) + Liabilities (17 000 000). Off by 1 000 000 SEK' },
            { type: 'warning', message: 'Sign Convention: personnel_costs is positive (expected negative)' },
          ],
          [
            { type: 'error', message: 'Required Field Missing: financial_expenses' },
          ],
          [
            { type: 'error', message: 'Income Statement: Operating income does not equal Revenue - Costs (off by 234 000 SEK)' },
            { type: 'error', message: 'Balance Sheet Identity: Total Assets ≠ Total Equity + Liabilities' },
            { type: 'warning', message: 'Unusual value: depreciation is 0' },
          ],
          [
            { type: 'warning', message: 'Low extraction confidence on page 14' },
            { type: 'error', message: 'Duplicate values detected: revenue and other_income are identical' },
          ],
        ];

        const years = [2019, 2020, 2021, 2022, 2023];
        const count = Math.min(companies.length * 2, 12);

        for (let i = 0; i < count; i++) {
          const company = companies[i % companies.length];
          const year = years[Math.floor(Math.random() * years.length)];
          const checks = errorTemplates[i % errorTemplates.length];

          items.push({
            pdf_id: `review-pdf-${i}`,
            company_id: company.id,
            company_name: company.name,
            company_sector: company.sector,
            year,
            filename: `${company.name.toLowerCase().replace(/\s+/g, '-')}-arsredovisning-${year}.pdf`,
            quality_score: randInt(25, 65),
            attempt_count: randInt(1, 3),
            validation_checks: checks,
            income_statement: generateFields(INCOME_FIELDS, true),
            balance_sheet: generateFields(BALANCE_FIELDS, true),
            source_page: randInt(8, 18),
            total_pages: randInt(20, 60),
            status: 'pending',
          });
        }

        set({ items, currentIndex: 0, approvedThisSession: 0, reprocessedThisSession: 0 });
      },
    }),
    {
      name: 'pdforce-review',
      partialize: (state) => ({
        items: state.items,
        currentIndex: state.currentIndex,
      }),
    }
  )
);
