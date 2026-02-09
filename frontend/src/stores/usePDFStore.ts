import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PDFStatus = 'uploading' | 'uploaded' | 'queued' | 'processed' | 'failed' | 'review';

export const PDF_STATUS_CONFIG: Record<PDFStatus, { label: string; color: string }> = {
  uploading: { label: 'Uploading', color: 'bg-muted text-muted-foreground' },
  uploaded: { label: 'Uploaded', color: 'bg-primary/10 text-primary' },
  queued: { label: 'Queued', color: 'bg-muted text-muted-foreground' },
  processed: { label: 'Processed', color: 'bg-success/10 text-success' },
  failed: { label: 'Failed', color: 'bg-destructive/10 text-destructive' },
  review: { label: 'Review', color: 'bg-warning/10 text-warning' },
};

export interface PDFFile {
  id: string;
  company_id: string;
  filename: string;
  year: number | null;
  page_count: number;
  tables_detected: number;
  status: PDFStatus;
  uploaded_at: string;
}

export interface BulkMatch {
  pdf_id: string;
  filename: string;
  matched_company_id: string | null;
  confidence: number;
  detected_year: number | null;
  hints: string;
  confirmed: boolean;
}

interface PDFState {
  pdfs: PDFFile[];
  bulkMatches: BulkMatch[];
  lastSelectedCompanyId: string | null;

  setLastSelectedCompanyId: (id: string | null) => void;
  addPDF: (pdf: PDFFile) => void;
  updatePDF: (id: string, data: Partial<PDFFile>) => void;
  deletePDF: (id: string) => void;
  getCompanyPDFs: (companyId: string) => PDFFile[];
  getCompanyYears: (companyId: string) => number[];
  hasAnyPDFs: () => boolean;

  setBulkMatches: (matches: BulkMatch[]) => void;
  updateBulkMatch: (pdfId: string, data: Partial<BulkMatch>) => void;
  clearBulkMatches: () => void;
  confirmBulkMatches: () => number;
}

export const usePDFStore = create<PDFState>()(
  persist(
    (set, get) => ({
      pdfs: [],
      bulkMatches: [],
      lastSelectedCompanyId: null,

      setLastSelectedCompanyId: (id) => set({ lastSelectedCompanyId: id }),

      addPDF: (pdf) => set((s) => ({ pdfs: [...s.pdfs, pdf] })),

      updatePDF: (id, data) =>
        set((s) => ({
          pdfs: s.pdfs.map((p) => (p.id === id ? { ...p, ...data } : p)),
        })),

      deletePDF: (id) =>
        set((s) => ({ pdfs: s.pdfs.filter((p) => p.id !== id) })),

      getCompanyPDFs: (companyId) =>
        get().pdfs.filter((p) => p.company_id === companyId),

      getCompanyYears: (companyId) => {
        const years = get()
          .pdfs.filter((p) => p.company_id === companyId && p.year !== null)
          .map((p) => p.year as number);
        return [...new Set(years)].sort();
      },

      hasAnyPDFs: () => get().pdfs.length > 0,

      setBulkMatches: (matches) => set({ bulkMatches: matches }),

      updateBulkMatch: (pdfId, data) =>
        set((s) => ({
          bulkMatches: s.bulkMatches.map((m) =>
            m.pdf_id === pdfId ? { ...m, ...data } : m
          ),
        })),

      clearBulkMatches: () => set({ bulkMatches: [] }),

      confirmBulkMatches: (): number => {
        const { bulkMatches } = get();
        const toImport = bulkMatches.filter(
          (m) => m.matched_company_id && m.confirmed
        );
        const newPDFs: PDFFile[] = toImport.map((m) => ({
          id: m.pdf_id,
          company_id: m.matched_company_id!,
          filename: m.filename,
          year: m.detected_year,
          page_count: 0,
          tables_detected: 0,
          status: 'uploaded' as PDFStatus,
          uploaded_at: new Date().toISOString(),
        }));
        const count = newPDFs.length;
        set((s) => ({
          pdfs: [...s.pdfs, ...newPDFs],
          bulkMatches: [],
        }));
        return count;
      },
    }),
    { name: 'pdforce-pdfs' }
  )
);
