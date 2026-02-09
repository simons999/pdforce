import { useState } from 'react';
import { usePipelineStore } from '@/stores/usePipelineStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { usePDFStore } from '@/stores/usePDFStore';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Play, Pause, Square, RotateCcw, ChevronDown, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function ControlsBar() {
  const navigate = useNavigate();
  const pipelineState = usePipelineStore((s) => s.state);
  const stats = usePipelineStore((s) => s.stats);
  const setState = usePipelineStore((s) => s.setState);
  const startSimulation = usePipelineStore((s) => s.startSimulation);
  const resetPipeline = usePipelineStore((s) => s.resetPipeline);
  const companies = useCompanyStore((s) => s.companies);
  const pdfs = usePDFStore((s) => s.pdfs);

  const [selectModalOpen, setSelectModalOpen] = useState(false);
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<Set<string>>(new Set());

  const companiesWithPdfs = companies.filter((c) =>
    pdfs.some((p) => p.company_id === c.id)
  );
  const totalPdfs = pdfs.length;
  const totalCompanies = companiesWithPdfs.length;

  const subtitle = (() => {
    switch (pipelineState) {
      case 'idle':
        return `Ready to process ${totalPdfs} PDFs across ${totalCompanies} companies`;
      case 'running':
        return `Processing... ${stats.total - stats.remaining} of ${stats.total} complete`;
      case 'paused':
        return `Pipeline paused — ${stats.remaining} remaining`;
      case 'complete':
        return `Processing complete — ${stats.passed} passed, ${stats.failed + stats.review} need attention`;
    }
  })();

  const startProcessing = (companyIds?: string[]) => {
    const targetCompanies = companyIds
      ? companiesWithPdfs.filter((c) => companyIds.includes(c.id))
      : companiesWithPdfs;

    const companyData = targetCompanies.map((c) => ({
      id: c.id,
      name: c.name,
      pdfs: pdfs
        .filter((p) => p.company_id === c.id)
        .map((p) => ({ id: p.id, year: p.year, filename: p.filename })),
    }));

    startSimulation(companyData);
  };

  const handleSelectConfirm = () => {
    startProcessing([...selectedCompanyIds]);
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

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Data Extraction</h2>
          <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pipelineState === 'idle' && (
            <div className="flex items-center">
              <Button onClick={() => startProcessing()} disabled={totalPdfs === 0} className="rounded-r-none">
                <Play className="w-4 h-4 mr-1" /> Start Processing
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button className="rounded-l-none border-l border-primary-foreground/20 px-2" disabled={totalPdfs === 0}>
                    <ChevronDown className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => startProcessing()}>Process All</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setSelectedCompanyIds(new Set(companiesWithPdfs.map(c => c.id))); setSelectModalOpen(true); }}>
                    Process Selected Companies
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => startProcessing()}>Retry Failed Only</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}

          {pipelineState === 'running' && (
            <>
              <Button variant="outline" className="border-warning text-warning hover:bg-warning/10" onClick={() => setState('paused')}>
                <Pause className="w-4 h-4 mr-1" /> Pause
              </Button>
              <Button variant="outline" className="border-destructive text-destructive hover:bg-destructive/10" onClick={() => { resetPipeline(); }}>
                <Square className="w-4 h-4 mr-1" /> Cancel
              </Button>
            </>
          )}

          {pipelineState === 'paused' && (
            <>
              <Button onClick={() => setState('running')}>
                <Play className="w-4 h-4 mr-1" /> Resume
              </Button>
              <Button variant="outline" className="border-destructive text-destructive hover:bg-destructive/10" onClick={() => resetPipeline()}>
                <Square className="w-4 h-4 mr-1" /> Cancel
              </Button>
            </>
          )}

          {pipelineState === 'complete' && (
            <>
              {stats.failed > 0 && (
                <Button variant="outline" onClick={() => startProcessing()}>
                  <RotateCcw className="w-4 h-4 mr-1" /> Retry Failed
                </Button>
              )}
              <Button onClick={() => navigate(stats.failed + stats.review > 0 ? '/step/5' : '/step/6')}>
                Continue {stats.failed + stats.review > 0 ? 'to Review' : 'to Export'} <ArrowRight className="w-4 h-4 ml-1" />
              </Button>
            </>
          )}
        </div>
      </div>

      <Dialog open={selectModalOpen} onOpenChange={setSelectModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Select Companies to Process</DialogTitle>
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
              Process {selectedCompanyIds.size} Companies
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
