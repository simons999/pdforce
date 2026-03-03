import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Play, Loader2, ChevronDown, Table2, CheckCircle, XCircle, AlertTriangle, ChevronRight } from 'lucide-react';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { usePDFStore } from '@/stores/usePDFStore';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/lib/api';
import { useState, useEffect, useRef, useCallback } from 'react';

interface ExtractionDetail {
  pdf_id: string;
  company: string;
  year: number | null;
  status: string;
  table_count?: number;
  pages_processed?: number;
  error?: string;
}

interface ExtractionStatus {
  running: boolean;
  current_pdf: string | null;
  current_company: string | null;
  current_page: number;
  total_pages: number;
  tables_found: number;
  pdfs_completed: number;
  total_pdfs: number;
  log: Array<{ msg: string; level: string }>;
  failed_pages: Array<{ pdf: string; page: number; error: string }>;
  complete: boolean;
}

export function RawExtractionPanel() {
  const companies = useCompanyStore((s) => s.companies);
  const pdfs = usePDFStore((s) => s.pdfs);
  const { toast } = useToast();

  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<{
    total: number;
    success: number;
    failed: number;
    no_tables: number;
    details: ExtractionDetail[];
  } | null>(null);
  const [summary, setSummary] = useState<{ total_tables: number; by_company: any[] } | null>(null);
  const [selectModalOpen, setSelectModalOpen] = useState(false);
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<ExtractionStatus | null>(null);
  const [failedExpanded, setFailedExpanded] = useState(false);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  const companiesWithPdfs = companies.filter((c) =>
    pdfs.some((p) => p.company_id === c.id)
  );

  const refreshSummary = () => {
    api.getExtractionSummary()
      .then((s) => setSummary(s))
      .catch(() => {});
  };

  useEffect(() => {
    refreshSummary();
  }, []);

  // Auto-scroll log feed
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [status?.log?.length]);

  const stopPolling = useCallback(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    pollingRef.current = setInterval(async () => {
      try {
        const s = await api.getExtractionStatus();
        setStatus(s);
        if (!s.running && s.complete) {
          stopPolling();
        }
      } catch {
        // ignore polling errors
      }
    }, 2500);
  }, [stopPolling]);

  // Cleanup on unmount
  useEffect(() => stopPolling, [stopPolling]);

  const handleRun = async (companyIds?: string[]) => {
    setIsRunning(true);
    setResult(null);
    setStatus(null);
    setFailedExpanded(false);

    // Start polling immediately
    startPolling();

    try {
      const res = await api.runExtraction({
        company_ids: companyIds,
      });
      setResult(res);
      refreshSummary();
      toast({
        title: 'Extraction complete',
        description: `${res.success} of ${res.total} PDFs processed`,
      });
    } catch (err: any) {
      toast({ title: 'Extraction failed', description: err.message, variant: 'destructive' });
    } finally {
      setIsRunning(false);
      stopPolling();
      // Final status fetch
      try {
        const finalStatus = await api.getExtractionStatus();
        setStatus(finalStatus);
      } catch {}
    }
  };

  const handleSelectConfirm = () => {
    handleRun([...selectedCompanyIds]);
    setSelectModalOpen(false);
  };

  const toggleCompany = (id: string) => {
    setSelectedCompanyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedCompanyIds.size === companiesWithPdfs.length) {
      setSelectedCompanyIds(new Set());
    } else {
      setSelectedCompanyIds(new Set(companiesWithPdfs.map((c) => c.id)));
    }
  };

  const totalPdfs = pdfs.length;
  const hasTables = summary !== null && summary.total_tables > 0;
  const failedPages = status?.failed_pages ?? result?.details?.flatMap((d: any) => d.failed_pages ?? []) ?? [];

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Table2 className="w-4 h-4 text-muted-foreground" />
              <CardTitle className="text-base">Extract Tables</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              {hasTables && (
                <Badge variant="secondary">{summary.total_tables} tables extracted</Badge>
              )}
              {!isRunning ? (
                <div className="flex items-center">
                  <Button
                    size="sm"
                    onClick={() => handleRun()}
                    disabled={totalPdfs === 0 || isRunning}
                    className="rounded-r-none"
                  >
                    <Play className="w-3.5 h-3.5 mr-1" />
                    {hasTables ? 'Re-extract' : 'Extract Tables'}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" className="rounded-l-none border-l border-primary-foreground/20 px-1.5" disabled={totalPdfs === 0}>
                        <ChevronDown className="w-3.5 h-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleRun()}>Extract All PDFs</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => {
                        setSelectedCompanyIds(new Set(companiesWithPdfs.map(c => c.id)));
                        setSelectModalOpen(true);
                      }}>
                        Select Companies...
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              ) : (
                <Button size="sm" disabled>
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                  Extracting...
                </Button>
              )}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Extracts financial tables from uploaded PDFs. Numbers are transcribed exactly as shown.
          </p>
        </CardHeader>

        {(isRunning || result || hasTables) && (
          <CardContent className="space-y-3">
            {/* Live progress while running */}
            {isRunning && status && status.running && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                  <span className="font-medium">
                    [{status.pdfs_completed + 1}/{status.total_pdfs}]
                  </span>
                  <span className="truncate">
                    {status.current_pdf}
                    {status.current_company && (
                      <span className="text-muted-foreground"> ({status.current_company})</span>
                    )}
                  </span>
                </div>

                {status.total_pages > 0 && (
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>Page {status.current_page}/{status.total_pages}</span>
                    <span>{status.tables_found} tables found</span>
                  </div>
                )}

                {/* Progress bar */}
                {status.total_pdfs > 0 && (
                  <div className="w-full bg-muted rounded-full h-1.5">
                    <div
                      className="bg-primary h-1.5 rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.round(((status.pdfs_completed + (status.total_pages > 0 ? status.current_page / status.total_pages : 0)) / status.total_pdfs) * 100)}%`,
                      }}
                    />
                  </div>
                )}

                {/* Log feed */}
                {status.log.length > 0 && (
                  <div className="border rounded-lg max-h-32 overflow-y-auto bg-muted/30 p-2 font-mono text-[11px] space-y-0.5">
                    {status.log.slice(-20).map((entry, i) => (
                      <div
                        key={i}
                        className={entry.level === 'error' ? 'text-destructive' : 'text-muted-foreground'}
                      >
                        {entry.msg}
                      </div>
                    ))}
                    <div ref={logEndRef} />
                  </div>
                )}
              </div>
            )}

            {/* Fallback spinner when status hasn't loaded yet */}
            {isRunning && (!status || !status.running) && (
              <p className="text-sm text-muted-foreground">
                Starting extraction...
              </p>
            )}

            {/* Final results */}
            {result && !isRunning && (
              <div className="space-y-3">
                <div className="flex gap-4 text-sm">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    <span>{result.success} succeeded</span>
                  </div>
                  {result.failed > 0 && (
                    <div className="flex items-center gap-1.5">
                      <XCircle className="w-4 h-4 text-destructive" />
                      <span>{result.failed} failed</span>
                    </div>
                  )}
                  {result.no_tables > 0 && (
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-yellow-500" />
                      <span>{result.no_tables} no tables found</span>
                    </div>
                  )}
                </div>

                {result.details && result.details.length > 0 && (
                  <div className="border rounded-lg max-h-48 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 sticky top-0">
                        <tr>
                          <th className="text-left px-3 py-1.5 font-medium">Company</th>
                          <th className="text-left px-3 py-1.5 font-medium">Pages</th>
                          <th className="text-right px-3 py-1.5 font-medium">Tables</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.details.map((d, i) => (
                          <tr key={i} className="border-t">
                            <td className="px-3 py-1.5">{d.company || d.pdf_id}</td>
                            <td className="px-3 py-1.5">{d.pages_processed ?? '—'}</td>
                            <td className="px-3 py-1.5 text-right">
                              {d.error ? (
                                <Badge variant="destructive" className="text-[10px] px-1.5 py-0">error</Badge>
                              ) : (
                                d.table_count ?? '—'
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Failed pages section */}
                {failedPages.length > 0 && (
                  <div className="border rounded-lg">
                    <button
                      onClick={() => setFailedExpanded(!failedExpanded)}
                      className="flex items-center gap-1.5 w-full px-3 py-2 text-xs font-medium text-destructive hover:bg-muted/50"
                    >
                      <ChevronRight className={`w-3.5 h-3.5 transition-transform ${failedExpanded ? 'rotate-90' : ''}`} />
                      {failedPages.length} failed page(s)
                    </button>
                    {failedExpanded && (
                      <div className="border-t max-h-32 overflow-y-auto">
                        <table className="w-full text-xs">
                          <tbody>
                            {failedPages.map((fp, i) => (
                              <tr key={i} className="border-t first:border-t-0">
                                <td className="px-3 py-1 text-muted-foreground">{fp.pdf}</td>
                                <td className="px-3 py-1">p.{fp.page}</td>
                                <td className="px-3 py-1 text-destructive truncate max-w-[200px]">{fp.error}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Summary table when no active result */}
            {!result && !isRunning && hasTables && summary.by_company && (
              <div className="border rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-left px-3 py-1.5 font-medium">Company</th>
                      <th className="text-right px-3 py-1.5 font-medium">Tables</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.by_company.map((c: any, i: number) => (
                      <tr key={i} className="border-t">
                        <td className="px-3 py-1.5">{c.name}</td>
                        <td className="px-3 py-1.5 text-right">{c.table_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      <Dialog open={selectModalOpen} onOpenChange={setSelectModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Select Companies to Extract</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            <label className="flex items-center gap-2 p-2 rounded hover:bg-accent cursor-pointer">
              <Checkbox
                checked={selectedCompanyIds.size === companiesWithPdfs.length}
                onCheckedChange={toggleAll}
              />
              <span className="font-medium text-sm">Select All</span>
            </label>
            {companiesWithPdfs.map((c) => (
              <label key={c.id} className="flex items-center gap-2 p-2 rounded hover:bg-accent cursor-pointer">
                <Checkbox
                  checked={selectedCompanyIds.has(c.id)}
                  onCheckedChange={() => toggleCompany(c.id)}
                />
                <span className="text-sm">{c.name}</span>
                <span className="text-xs text-muted-foreground ml-auto">
                  {pdfs.filter((p) => p.company_id === c.id).length} PDFs
                </span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSelectConfirm} disabled={selectedCompanyIds.size === 0}>
              Extract {selectedCompanyIds.size} Companies
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
