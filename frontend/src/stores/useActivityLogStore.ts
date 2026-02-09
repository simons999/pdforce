import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type LogActionType = 'upload' | 'extraction' | 'ai_verification' | 'validation' | 'manual_edit' | 'review' | 'export' | 'system';
export type LogStatus = 'success' | 'warning' | 'error' | 'info';

export interface LogEntry {
  id: string;
  timestamp: string; // ISO string
  type: LogActionType;
  companyId: string | null;
  companyName: string | null;
  year: number | null;
  action: string;
  status: LogStatus;
  detail: string;
  metadata?: Record<string, string>;
}

interface ActivityLogState {
  entries: LogEntry[];
  addEntry: (entry: Omit<LogEntry, 'id' | 'timestamp'>) => void;
  addEntries: (entries: Omit<LogEntry, 'id' | 'timestamp'>[]) => void;
}

function generateId() {
  return crypto.randomUUID();
}

// Generate realistic mock data
function generateMockEntries(): LogEntry[] {
  const companies = [
    { id: 'c1', name: 'Klarna' },
    { id: 'c2', name: 'Trustly' },
    { id: 'c3', name: 'Teamtailor' },
    { id: 'c4', name: 'Fortnox' },
    { id: 'c5', name: 'Planday' },
    { id: 'c6', name: 'Bambora' },
  ];
  const years = [2019, 2020, 2021, 2022];
  const entries: LogEntry[] = [];

  const now = new Date();

  const templates: { type: LogActionType; action: string; status: LogStatus; detail: string; metadata?: Record<string, string> }[] = [
    { type: 'upload', action: 'PDF uploaded', status: 'success', detail: '{year}-annual-report.pdf (24 pages)', metadata: { filename: '{year}-annual-report.pdf', pages: '24' } },
    { type: 'extraction', action: 'Table extraction', status: 'success', detail: 'Found 2 tables, mapped 17/20 fields', metadata: { tables_found: '2', fields_mapped: '17' } },
    { type: 'extraction', action: 'Table extraction', status: 'warning', detail: 'Found 1 table, mapped 12/20 fields — 8 fields need review', metadata: { tables_found: '1', fields_mapped: '12' } },
    { type: 'ai_verification', action: 'Verification complete', status: 'success', detail: '15 verified, 1 corrected, 1 new field', metadata: { verified: '15', corrected: '1', new_fields: '1' } },
    { type: 'ai_verification', action: 'Verification complete', status: 'warning', detail: '10 verified, 3 low confidence (<70%), 2 corrections', metadata: { verified: '10', low_confidence: '3' } },
    { type: 'validation', action: 'Validation passed', status: 'success', detail: 'All 9 validation checks passed' },
    { type: 'validation', action: 'Re-validation', status: 'error', detail: 'balance_sheet_identity: off by 500,000 SEK', metadata: { check: 'balance_sheet_identity', difference: '500000' } },
    { type: 'validation', action: 'Validation partial', status: 'warning', detail: '7/9 checks passed, 2 warnings: dupont_completeness, tax_sign' },
    { type: 'manual_edit', action: 'Field edited', status: 'info', detail: 'total_equity: 7,000,000 → 8,000,000', metadata: { field: 'total_equity', old_value: '7000000', new_value: '8000000', reason: 'Misread from PDF' } },
    { type: 'manual_edit', action: 'Field added', status: 'info', detail: 'financial_income: — → 125,000 (manual entry)', metadata: { field: 'financial_income', new_value: '125000' } },
    { type: 'review', action: 'Flagged item approved', status: 'success', detail: 'Approved revenue value: 12,500,000 SEK' },
    { type: 'review', action: 'Flagged item corrected', status: 'info', detail: 'Corrected operating_income from 2,500,000 to 2,950,000' },
    { type: 'export', action: 'Dataset exported', status: 'success', detail: 'Excel format — 4 companies, 16 company-years, 320 data points', metadata: { format: 'xlsx', companies: '4', data_points: '320' } },
    { type: 'system', action: 'Pipeline started', status: 'info', detail: 'Processing 6 PDFs across 4 companies' },
    { type: 'system', action: 'Pipeline completed', status: 'success', detail: 'Completed in 2m 34s — 5 passed, 1 needs review' },
    { type: 'system', action: 'Project created', status: 'info', detail: 'Project "Swedish SaaS Analysis" initialized' },
    { type: 'extraction', action: 'OCR fallback triggered', status: 'warning', detail: 'PDF text extraction failed, using OCR. Quality may be reduced.' },
  ];

  // Generate ~120 entries spread across last 30 days
  for (let i = 0; i < 120; i++) {
    const template = templates[Math.floor(Math.random() * templates.length)];
    const company = template.type === 'system' ? null : companies[Math.floor(Math.random() * companies.length)];
    const year = template.type === 'system' || template.type === 'export' ? null : years[Math.floor(Math.random() * years.length)];
    const daysAgo = Math.random() * 30;
    const ts = new Date(now.getTime() - daysAgo * 86400000);
    ts.setSeconds(Math.floor(Math.random() * 60));

    let detail = template.detail;
    if (year) detail = detail.replace('{year}', String(year));

    let metadata = template.metadata ? { ...template.metadata } : undefined;
    if (metadata && year) {
      Object.keys(metadata).forEach((k) => {
        metadata![k] = metadata![k].replace('{year}', String(year));
      });
    }

    entries.push({
      id: generateId(),
      timestamp: ts.toISOString(),
      type: template.type,
      companyId: company?.id ?? null,
      companyName: company?.name ?? null,
      year,
      action: template.action,
      status: template.status,
      detail,
      metadata,
    });
  }

  return entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

export const useActivityLogStore = create<ActivityLogState>()(
  persist(
    (set, get) => ({
      entries: generateMockEntries(),

      addEntry: (entry) => {
        const newEntry: LogEntry = {
          ...entry,
          id: generateId(),
          timestamp: new Date().toISOString(),
        };
        set((s) => ({ entries: [newEntry, ...s.entries] }));
      },

      addEntries: (newEntries) => {
        const entries = newEntries.map((e) => ({
          ...e,
          id: generateId(),
          timestamp: new Date().toISOString(),
        }));
        set((s) => ({ entries: [...entries, ...s.entries] }));
      },
    }),
    { name: 'pdforce-activity-log' }
  )
);

export const ACTION_TYPE_CONFIG: Record<LogActionType, { label: string; icon: string; colorClass: string }> = {
  upload: { label: 'Upload', icon: '📄', colorClass: 'bg-primary/10 text-primary' },
  extraction: { label: 'Extraction', icon: '⚙️', colorClass: 'bg-[hsl(226,70%,55%)]/10 text-[hsl(226,70%,55%)]' },
  ai_verification: { label: 'AI Verification', icon: '🤖', colorClass: 'bg-[hsl(280,60%,55%)]/10 text-[hsl(280,60%,55%)]' },
  validation: { label: 'Validation', icon: '✅', colorClass: 'bg-success/10 text-success' },
  manual_edit: { label: 'Manual Edit', icon: '✏️', colorClass: 'bg-warning/10 text-warning' },
  review: { label: 'Review', icon: '👁️', colorClass: 'bg-[hsl(45,90%,50%)]/10 text-[hsl(45,90%,50%)]' },
  export: { label: 'Export', icon: '📥', colorClass: 'bg-[hsl(160,60%,45%)]/10 text-[hsl(160,60%,45%)]' },
  system: { label: 'System', icon: '🔧', colorClass: 'bg-muted text-muted-foreground' },
};

export const STATUS_CONFIG: Record<LogStatus, { label: string; colorClass: string }> = {
  success: { label: 'Success', colorClass: 'bg-success/10 text-success border-success/30' },
  warning: { label: 'Warning', colorClass: 'bg-warning/10 text-warning border-warning/30' },
  error: { label: 'Error', colorClass: 'bg-destructive/10 text-destructive border-destructive/30' },
  info: { label: 'Info', colorClass: 'bg-primary/10 text-primary border-primary/30' },
};
