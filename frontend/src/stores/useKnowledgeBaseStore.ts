import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface TermMapping {
  id: string;
  term: string;
  maps_to: string;
  maps_to_label: string;
  category: 'income_statement' | 'balance_sheet';
  confidence: number;
  times_seen: number;
  source: 'default' | 'ai_learned' | 'manual';
  note?: string;
}

export interface Lesson {
  id: string;
  category: 'extraction' | 'validation' | 'term_mapping' | 'unit' | 'format' | 'general';
  issue: string;
  solution: string;
  source: 'ai' | 'manual' | 'default';
  discovered_at: string;
  company_name?: string;
  times_referenced: number;
  rating: 'useful' | 'unrated' | 'needs_revision';
}

export interface ErrorPattern {
  id: string;
  pattern: string;
  fix: string;
  occurrences: number;
  auto_fixable: boolean;
  last_seen: string;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  characteristics: string[];
  companies: string[];
  success_rate: number;
  total_uses: number;
}

interface KBStats {
  terms_learned: number;
  lessons_recorded: number;
  error_patterns: number;
  templates_identified: number;
  processing_accuracy: number;
}

interface KBState {
  terms: TermMapping[];
  lessons: Lesson[];
  errorPatterns: ErrorPattern[];
  templates: Template[];
  initialized: boolean;

  getStats: () => KBStats;
  getDefaultTerms: () => TermMapping[];
  getLearnedTerms: () => TermMapping[];

  addTerm: (data: { term: string; maps_to: string; maps_to_label: string; category: 'income_statement' | 'balance_sheet'; note?: string }) => void;
  updateTerm: (id: string, data: Partial<TermMapping>) => void;
  deleteTerm: (id: string) => void;

  addLesson: (data: { category: Lesson['category']; issue: string; solution: string }) => void;
  updateLesson: (id: string, data: Partial<Lesson>) => void;
  deleteLesson: (id: string) => void;
  rateLesson: (id: string, rating: Lesson['rating']) => void;

  addErrorPattern: (data: { pattern: string; fix: string; auto_fixable: boolean }) => void;
  deleteErrorPattern: (id: string) => void;

  resetToDefaults: () => void;
  initialize: () => void;
}

const FIELD_OPTIONS = [
  { value: 'revenue', label: 'Nettoomsättning (Revenue)' },
  { value: 'other_income', label: 'Övriga intäkter (Other Income)' },
  { value: 'raw_materials', label: 'Råvaror och förnödenheter' },
  { value: 'personnel_costs', label: 'Personalkostnader' },
  { value: 'depreciation', label: 'Avskrivningar' },
  { value: 'other_expenses', label: 'Övriga kostnader' },
  { value: 'operating_income', label: 'Rörelseresultat (EBIT)' },
  { value: 'financial_income', label: 'Finansiella intäkter' },
  { value: 'financial_expenses', label: 'Finansiella kostnader' },
  { value: 'net_income', label: 'Årets resultat (Net Income)' },
  { value: 'fixed_assets', label: 'Anläggningstillgångar' },
  { value: 'current_assets', label: 'Omsättningstillgångar' },
  { value: 'inventory', label: 'Varulager' },
  { value: 'receivables', label: 'Fordringar' },
  { value: 'cash', label: 'Kassa och bank' },
  { value: 'total_assets', label: 'Summa tillgångar' },
  { value: 'equity', label: 'Eget kapital' },
  { value: 'long_term_debt', label: 'Långfristiga skulder' },
  { value: 'short_term_debt', label: 'Kortfristiga skulder' },
  { value: 'total_equity_liabilities', label: 'Summa skulder och eget kapital' },
];

export { FIELD_OPTIONS };

function uid() { return crypto.randomUUID(); }

const DEFAULT_TERMS: TermMapping[] = [
  { id: 'dt-1', term: 'Nettoomsättning', maps_to: 'revenue', maps_to_label: 'Revenue', category: 'income_statement', confidence: 1, times_seen: 0, source: 'default' },
  { id: 'dt-2', term: 'Rörelseresultat', maps_to: 'operating_income', maps_to_label: 'Operating Income', category: 'income_statement', confidence: 1, times_seen: 0, source: 'default' },
  { id: 'dt-3', term: 'Personalkostnader', maps_to: 'personnel_costs', maps_to_label: 'Personnel Costs', category: 'income_statement', confidence: 1, times_seen: 0, source: 'default' },
  { id: 'dt-4', term: 'Avskrivningar', maps_to: 'depreciation', maps_to_label: 'Depreciation', category: 'income_statement', confidence: 1, times_seen: 0, source: 'default' },
  { id: 'dt-5', term: 'Årets resultat', maps_to: 'net_income', maps_to_label: 'Net Income', category: 'income_statement', confidence: 1, times_seen: 0, source: 'default' },
  { id: 'dt-6', term: 'Summa tillgångar', maps_to: 'total_assets', maps_to_label: 'Total Assets', category: 'balance_sheet', confidence: 1, times_seen: 0, source: 'default' },
  { id: 'dt-7', term: 'Eget kapital', maps_to: 'equity', maps_to_label: 'Equity', category: 'balance_sheet', confidence: 1, times_seen: 0, source: 'default' },
  { id: 'dt-8', term: 'Varulager', maps_to: 'inventory', maps_to_label: 'Inventory', category: 'balance_sheet', confidence: 1, times_seen: 0, source: 'default' },
  { id: 'dt-9', term: 'Kassa och bank', maps_to: 'cash', maps_to_label: 'Cash', category: 'balance_sheet', confidence: 1, times_seen: 0, source: 'default' },
  { id: 'dt-10', term: 'Kortfristiga skulder', maps_to: 'short_term_debt', maps_to_label: 'Short-term Debt', category: 'balance_sheet', confidence: 1, times_seen: 0, source: 'default' },
];

const MOCK_LEARNED_TERMS: TermMapping[] = [
  { id: uid(), term: 'Övriga rörelseintäkter', maps_to: 'other_income', maps_to_label: 'Other Income', category: 'income_statement', confidence: 0.92, times_seen: 14, source: 'ai_learned' },
  { id: uid(), term: 'Övriga externa kostnader', maps_to: 'other_expenses', maps_to_label: 'Other Expenses', category: 'income_statement', confidence: 0.85, times_seen: 8, source: 'ai_learned' },
  { id: uid(), term: 'Finansiella poster', maps_to: 'financial_income', maps_to_label: 'Financial Income', category: 'income_statement', confidence: 0.67, times_seen: 3, source: 'ai_learned' },
  { id: uid(), term: 'Anläggningstillgångar', maps_to: 'fixed_assets', maps_to_label: 'Fixed Assets', category: 'balance_sheet', confidence: 0.95, times_seen: 22, source: 'ai_learned' },
  { id: uid(), term: 'Långfristiga skulder', maps_to: 'long_term_debt', maps_to_label: 'Long-term Debt', category: 'balance_sheet', confidence: 0.88, times_seen: 11, source: 'ai_learned' },
];

const MOCK_LESSONS: Lesson[] = [
  { id: uid(), category: 'extraction', issue: 'Some reports split operating income across two rows with subtotals', solution: 'Sum the sub-rows when a "Summa" prefix is detected in the same section', source: 'ai', discovered_at: '2025-12-15T10:30:00Z', company_name: 'Klarna', times_referenced: 7, rating: 'useful' },
  { id: uid(), category: 'validation', issue: 'Balance sheet off by rounding errors in tkr (thousands SEK)', solution: 'Allow up to 2 tkr tolerance when comparing Assets vs Equity + Liabilities', source: 'ai', discovered_at: '2025-12-16T14:00:00Z', times_referenced: 12, rating: 'useful' },
  { id: uid(), category: 'term_mapping', issue: '"Övriga kostnader" sometimes refers to operating expenses, sometimes to financial expenses', solution: 'Use section context: if found under "Rörelseresultat" section, map to operating; if under "Finansiella poster", map to financial', source: 'ai', discovered_at: '2025-12-17T09:00:00Z', company_name: 'Spotify', times_referenced: 4, rating: 'unrated' },
  { id: uid(), category: 'unit', issue: 'Some reports use "mkr" (millions) instead of "tkr" (thousands)', solution: 'Detect unit header on the page (usually near page title) and multiply accordingly', source: 'manual', discovered_at: '2025-12-18T11:00:00Z', times_referenced: 9, rating: 'useful' },
  { id: uid(), category: 'format', issue: 'Negative numbers represented with parentheses instead of minus sign', solution: 'Parse (1 234) as -1234 during extraction', source: 'default', discovered_at: '2025-12-01T00:00:00Z', times_referenced: 20, rating: 'useful' },
];

const MOCK_ERROR_PATTERNS: ErrorPattern[] = [
  { id: uid(), pattern: 'Assets ≠ Equity + Liabilities due to rounding in tkr', fix: 'Apply 2 tkr tolerance', occurrences: 15, auto_fixable: true, last_seen: '2025-12-20' },
  { id: uid(), pattern: 'Missing "Varulager" field in service companies', fix: 'Skip inventory field for service sector companies', occurrences: 8, auto_fixable: true, last_seen: '2025-12-19' },
  { id: uid(), pattern: 'Duplicate table extraction from multi-column PDF layout', fix: 'Deduplicate tables by checking for identical row counts and values', occurrences: 4, auto_fixable: false, last_seen: '2025-12-18' },
];

const MOCK_TEMPLATES: Template[] = [
  { id: uid(), name: 'Standard Format A', description: 'Most common layout: income statement on page 3, balance sheet on pages 4-5, notes starting page 6', characteristics: ['Income stmt: p.3', 'Balance sheet: p.4-5', 'Unit: tkr', 'Portrait layout'], companies: ['Klarna', 'Spotify', 'Telia', 'Volvo', 'IKEA'], success_rate: 94, total_uses: 45 },
  { id: uid(), name: 'Compact Format B', description: 'Single-page financial summary with both statements combined', characteristics: ['Combined: p.2', 'Unit: tkr', 'Landscape layout'], companies: ['Small AB', 'Micro AB'], success_rate: 78, total_uses: 12 },
  { id: uid(), name: 'Extended Format C', description: 'Large companies with detailed notes interspersed between statements', characteristics: ['Income stmt: p.5-6', 'Balance sheet: p.8-9', 'Unit: mkr', 'Multi-column'], companies: ['H&M', 'Ericsson', 'Atlas Copco'], success_rate: 85, total_uses: 18 },
];

export const useKnowledgeBaseStore = create<KBState>()(
  persist(
    (set, get) => ({
      terms: [],
      lessons: [],
      errorPatterns: [],
      templates: [],
      initialized: false,

      getStats: () => {
        const { terms, lessons, errorPatterns, templates } = get();
        const learned = terms.filter((t) => t.source !== 'default');
        return {
          terms_learned: learned.length,
          lessons_recorded: lessons.length,
          error_patterns: errorPatterns.length,
          templates_identified: templates.length,
          processing_accuracy: 87,
        };
      },

      getDefaultTerms: () => get().terms.filter((t) => t.source === 'default'),
      getLearnedTerms: () => get().terms.filter((t) => t.source !== 'default'),

      addTerm: (data) =>
        set((s) => ({
          terms: [...s.terms, {
            id: uid(),
            ...data,
            confidence: 1,
            times_seen: 0,
            source: 'manual' as const,
          }],
        })),

      updateTerm: (id, data) =>
        set((s) => ({
          terms: s.terms.map((t) => (t.id === id ? { ...t, ...data } : t)),
        })),

      deleteTerm: (id) =>
        set((s) => ({ terms: s.terms.filter((t) => t.id !== id) })),

      addLesson: (data) =>
        set((s) => ({
          lessons: [...s.lessons, {
            id: uid(),
            ...data,
            source: 'manual' as const,
            discovered_at: new Date().toISOString(),
            times_referenced: 0,
            rating: 'unrated' as const,
          }],
        })),

      updateLesson: (id, data) =>
        set((s) => ({
          lessons: s.lessons.map((l) => (l.id === id ? { ...l, ...data } : l)),
        })),

      deleteLesson: (id) =>
        set((s) => ({ lessons: s.lessons.filter((l) => l.id !== id) })),

      rateLesson: (id, rating) =>
        set((s) => ({
          lessons: s.lessons.map((l) => (l.id === id ? { ...l, rating } : l)),
        })),

      addErrorPattern: (data) =>
        set((s) => ({
          errorPatterns: [...s.errorPatterns, {
            id: uid(),
            ...data,
            occurrences: 0,
            last_seen: new Date().toISOString().slice(0, 10),
          }],
        })),

      deleteErrorPattern: (id) =>
        set((s) => ({ errorPatterns: s.errorPatterns.filter((e) => e.id !== id) })),

      resetToDefaults: () =>
        set({
          terms: [...DEFAULT_TERMS],
          lessons: MOCK_LESSONS.filter((l) => l.source === 'default'),
          errorPatterns: [],
          templates: [],
        }),

      initialize: () => {
        if (get().initialized) return;
        set({
          terms: [...DEFAULT_TERMS, ...MOCK_LEARNED_TERMS],
          lessons: [...MOCK_LESSONS],
          errorPatterns: [...MOCK_ERROR_PATTERNS],
          templates: [...MOCK_TEMPLATES],
          initialized: true,
        });
      },
    }),
    {
      name: 'pdforce-knowledge-base',
      partialize: (s) => ({
        terms: s.terms,
        lessons: s.lessons,
        errorPatterns: s.errorPatterns,
        templates: s.templates,
        initialized: s.initialized,
      }),
    }
  )
);
