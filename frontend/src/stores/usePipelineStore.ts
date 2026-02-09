import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PipelineState = 'idle' | 'running' | 'paused' | 'complete';
export type PDFProcessingStatus = 'queued' | 'processing' | 'passed' | 'failed' | 'review';

export type LogLevel = 'info' | 'success' | 'warning' | 'error' | 'ai' | 'learn';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  message: string;
}

export interface PipelinePDFStatus {
  pdf_id: string;
  company_id: string;
  year: number | null;
  filename: string;
  status: PDFProcessingStatus;
  confidence?: number;
  field_count?: number;
}

export interface CompanyProcessingStatus {
  company_id: string;
  total: number;
  processed: number;
  passed: number;
  failed: number;
  review: number;
  pdfs: PipelinePDFStatus[];
  complete: boolean;
}

interface PipelineStats {
  total: number;
  passed: number;
  failed: number;
  review: number;
  remaining: number;
}

interface PipelineStoreState {
  state: PipelineState;
  stats: PipelineStats;
  companies: CompanyProcessingStatus[];
  logs: LogEntry[];
  startedAt: string | null;
  completedAt: string | null;
  estimatedSecondsRemaining: number | null;
  avgSecondsPerPdf: number | null;
  wsConnected: boolean;

  // Actions
  setState: (s: PipelineState) => void;
  setStats: (stats: Partial<PipelineStats>) => void;
  setCompanies: (companies: CompanyProcessingStatus[]) => void;
  updateCompanyStatus: (companyId: string, data: Partial<CompanyProcessingStatus>) => void;
  updatePDFStatus: (companyId: string, pdfId: string, data: Partial<PipelinePDFStatus>) => void;
  addLog: (level: LogLevel, message: string) => void;
  clearLogs: () => void;
  setWsConnected: (connected: boolean) => void;
  resetPipeline: () => void;

  // Simulation helpers
  startSimulation: (companyData: Array<{ id: string; name: string; pdfs: Array<{ id: string; year: number | null; filename: string }> }>) => void;
}

let logCounter = 0;
function nextLogId() {
  return `log-${Date.now()}-${logCounter++}`;
}

function timeStr() {
  return new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const usePipelineStore = create<PipelineStoreState>()(
  persist(
    (set, get) => ({
      state: 'idle',
      stats: { total: 0, passed: 0, failed: 0, review: 0, remaining: 0 },
      companies: [],
      logs: [],
      startedAt: null,
      completedAt: null,
      estimatedSecondsRemaining: null,
      avgSecondsPerPdf: null,
      wsConnected: false,

      setState: (s) => set({ state: s }),
      setStats: (partial) => set((prev) => ({ stats: { ...prev.stats, ...partial } })),
      setCompanies: (companies) => set({ companies }),
      updateCompanyStatus: (companyId, data) =>
        set((prev) => ({
          companies: prev.companies.map((c) =>
            c.company_id === companyId ? { ...c, ...data } : c
          ),
        })),
      updatePDFStatus: (companyId, pdfId, data) =>
        set((prev) => ({
          companies: prev.companies.map((c) => {
            if (c.company_id !== companyId) return c;
            return {
              ...c,
              pdfs: c.pdfs.map((p) =>
                p.pdf_id === pdfId ? { ...p, ...data } : p
              ),
            };
          }),
        })),
      addLog: (level, message) =>
        set((prev) => ({
          logs: [
            ...prev.logs,
            { id: nextLogId(), timestamp: timeStr(), level, message },
          ],
        })),
      clearLogs: () => set({ logs: [] }),
      setWsConnected: (connected) => set({ wsConnected: connected }),
      resetPipeline: () =>
        set({
          state: 'idle',
          stats: { total: 0, passed: 0, failed: 0, review: 0, remaining: 0 },
          companies: [],
          logs: [],
          startedAt: null,
          completedAt: null,
          estimatedSecondsRemaining: null,
          avgSecondsPerPdf: null,
        }),

      startSimulation: (companyData) => {
        const allPdfs: PipelinePDFStatus[] = [];
        const companiesStatus: CompanyProcessingStatus[] = companyData.map((c) => {
          const pdfs: PipelinePDFStatus[] = c.pdfs.map((p) => ({
            pdf_id: p.id,
            company_id: c.id,
            year: p.year,
            filename: p.filename,
            status: 'queued' as PDFProcessingStatus,
          }));
          allPdfs.push(...pdfs);
          return {
            company_id: c.id,
            total: pdfs.length,
            processed: 0,
            passed: 0,
            failed: 0,
            review: 0,
            pdfs,
            complete: false,
          };
        });

        const total = allPdfs.length;
        set({
          state: 'running',
          stats: { total, passed: 0, failed: 0, review: 0, remaining: total },
          companies: companiesStatus,
          startedAt: new Date().toISOString(),
          completedAt: null,
          estimatedSecondsRemaining: total * 3,
          avgSecondsPerPdf: null,
        });

        get().addLog('info', `Pipeline started — processing ${total} PDFs`);

        // Run simulation
        let index = 0;
        const startTime = Date.now();

        const processNext = () => {
          const store = get();
          if (store.state !== 'running') {
            if (store.state === 'paused') {
              const checkResume = setInterval(() => {
                if (get().state === 'running') {
                  clearInterval(checkResume);
                  processNext();
                }
              }, 500);
            }
            return;
          }

          if (index >= allPdfs.length) {
            // Complete
            const finalStore = get();
            set({
              state: 'complete',
              completedAt: new Date().toISOString(),
              estimatedSecondsRemaining: null,
            });
            get().addLog('success', `Pipeline complete — ${finalStore.stats.passed} passed, ${finalStore.stats.failed} failed, ${finalStore.stats.review} need review`);
            return;
          }

          const pdf = allPdfs[index];
          const company = companyData.find((c) => c.id === pdf.company_id);
          const companyName = company?.name || 'Unknown';
          const yearStr = pdf.year ? ` (${pdf.year})` : '';

          // Set to processing
          get().updatePDFStatus(pdf.company_id, pdf.pdf_id, { status: 'processing' });
          get().addLog('info', `[${index + 1}/${total}] Processing ${companyName}${yearStr}...`);

          // Simulate processing with random delays
          const delay = 1500 + Math.random() * 2000;

          setTimeout(() => {
            if (get().state !== 'running') {
              if (get().state === 'paused') {
                const checkResume = setInterval(() => {
                  if (get().state === 'running') {
                    clearInterval(checkResume);
                    finishPdf();
                  }
                }, 500);
              }
              return;
            }
            finishPdf();
          }, delay);

          const finishPdf = () => {
            const tables = Math.floor(Math.random() * 4) + 1;
            const pages = Math.floor(Math.random() * 40) + 10;
            get().addLog('info', `Extracted ${tables} tables from ${pages} pages`);

            const incomeFields = Math.floor(Math.random() * 3) + 7;
            const balanceFields = Math.floor(Math.random() * 3) + 7;
            get().addLog('success', `Mapped ${incomeFields}/10 income statement fields`);
            get().addLog('success', `Mapped ${balanceFields}/10 balance sheet fields`);

            const verified = Math.floor(Math.random() * 5) + 12;
            const corrected = Math.random() > 0.7 ? Math.floor(Math.random() * 3) + 1 : 0;
            const newFields = Math.random() > 0.8 ? Math.floor(Math.random() * 2) + 1 : 0;
            get().addLog('ai', `AI verification: ${verified} verified, ${corrected} corrected, ${newFields} new field${newFields !== 1 ? 's' : ''}`);

            // Determine result
            const roll = Math.random();
            let status: PDFProcessingStatus;
            let confidence: number;

            if (roll < 0.80) {
              status = 'passed';
              confidence = 85 + Math.floor(Math.random() * 15);
              get().addLog('success', `Validation passed (confidence: ${confidence}%)`);
              get().addLog('success', `${companyName}${yearStr} complete — PASSED`);
            } else if (roll < 0.92) {
              status = 'review';
              confidence = 55 + Math.floor(Math.random() * 20);
              get().addLog('warning', `Low confidence (${confidence}%) — queued for manual review`);
              get().addLog('warning', `${companyName}${yearStr} — queued for REVIEW`);
            } else {
              status = 'failed';
              confidence = 20 + Math.floor(Math.random() * 30);
              const reasons = [
                'Assets ≠ Equity + Liabilities',
                "Could not find 'Varulager' in tables",
                'Table extraction failed on page 12',
                'Fiscal year mismatch detected',
              ];
              const reason = reasons[Math.floor(Math.random() * reasons.length)];
              get().addLog('error', `Validation FAILED: ${reason} (off by ${Math.floor(Math.random() * 50000)} SEK)`);
              get().addLog('error', `${companyName}${yearStr} — FAILED`);
            }

            if (Math.random() > 0.85) {
              const terms = ['"Övriga kostnader"', '"Avskrivningar"', '"Summa tillgångar"', '"Eget kapital"'];
              get().addLog('learn', `Knowledge base updated: new term mapping ${terms[Math.floor(Math.random() * terms.length)]}`);
            }

            get().updatePDFStatus(pdf.company_id, pdf.pdf_id, {
              status,
              confidence,
              field_count: incomeFields + balanceFields,
            });

            // Update company stats
            const currentCompany = get().companies.find((c) => c.company_id === pdf.company_id);
            if (currentCompany) {
              const processed = currentCompany.processed + 1;
              const passed = currentCompany.passed + (status === 'passed' ? 1 : 0);
              const failed = currentCompany.failed + (status === 'failed' ? 1 : 0);
              const review = currentCompany.review + (status === 'review' ? 1 : 0);
              get().updateCompanyStatus(pdf.company_id, {
                processed,
                passed,
                failed,
                review,
                complete: processed >= currentCompany.total,
              });
            }

            // Update global stats
            const prevStats = get().stats;
            const newPassed = prevStats.passed + (status === 'passed' ? 1 : 0);
            const newFailed = prevStats.failed + (status === 'failed' ? 1 : 0);
            const newReview = prevStats.review + (status === 'review' ? 1 : 0);
            const newRemaining = prevStats.remaining - 1;
            const elapsed = (Date.now() - startTime) / 1000;
            const processedCount = index + 1;
            const avg = elapsed / processedCount;

            set({
              stats: {
                total: prevStats.total,
                passed: newPassed,
                failed: newFailed,
                review: newReview,
                remaining: newRemaining,
              },
              avgSecondsPerPdf: Math.round(avg * 10) / 10,
              estimatedSecondsRemaining: Math.round(avg * newRemaining),
            });

            index++;
            processNext();
          };
        };

        processNext();
      },
    }),
    {
      name: 'pdforce-pipeline',
      partialize: (state) => ({
        state: state.state,
        stats: state.stats,
        companies: state.companies,
        logs: state.logs.slice(-200),
        startedAt: state.startedAt,
        completedAt: state.completedAt,
      }),
    }
  )
);
