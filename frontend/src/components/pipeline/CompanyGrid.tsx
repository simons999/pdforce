import { useState, useMemo } from 'react';
import { usePipelineStore, type CompanyProcessingStatus, type PDFProcessingStatus } from '@/stores/usePipelineStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Search, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

const STATUS_DOT: Record<PDFProcessingStatus, string> = {
  queued: 'bg-muted-foreground/40',
  processing: 'bg-primary animate-pulse',
  passed: 'bg-success',
  failed: 'bg-destructive',
  review: 'bg-warning',
};

function CompanyCard({ status }: { status: CompanyProcessingStatus }) {
  const [expanded, setExpanded] = useState(false);
  const company = useCompanyStore((s) => s.companies.find((c) => c.id === status.company_id));
  const sectors = useSectorStore((s) => s.sectors);
  const sector = sectors.find((s) => s.id === company?.sector);

  if (!company) return null;

  const percent = status.total > 0 ? Math.round((status.processed / status.total) * 100) : 0;
  const isProcessing = status.pdfs.some((p) => p.status === 'processing');

  return (
    <Collapsible open={expanded} onOpenChange={setExpanded}>
      <div
        className={cn(
          'rounded-lg border bg-card transition-colors',
          status.complete && status.failed === 0 && 'border-l-4 border-l-success',
          status.complete && status.failed > 0 && 'border-l-4 border-l-warning',
          isProcessing && 'border-l-4 border-l-primary'
        )}
      >
        <CollapsibleTrigger className="w-full text-left p-3 hover:bg-accent/50 rounded-lg transition-colors">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium text-sm text-foreground truncate">{company.name}</span>
                {sector && (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0" style={{ borderColor: sector.color, color: sector.color }}>
                    {sector.label}
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-1.5">
                {status.pdfs.map((p) => (
                  <div
                    key={p.pdf_id}
                    className={cn('w-2.5 h-2.5 rounded-full', STATUS_DOT[p.status])}
                    title={`${p.filename} — ${p.status}`}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-muted-foreground">{status.processed}/{status.total}</span>
              <div className="w-16 h-1.5 rounded-full bg-secondary overflow-hidden">
                <div className="h-full bg-primary transition-all duration-300" style={{ width: `${percent}%` }} />
              </div>
              <ChevronDown className={cn('w-4 h-4 text-muted-foreground transition-transform', expanded && 'rotate-180')} />
            </div>
          </div>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <div className="px-3 pb-3 pt-1 border-t">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="text-left font-medium py-1">Year</th>
                  <th className="text-left font-medium py-1">Status</th>
                  <th className="text-right font-medium py-1">Confidence</th>
                  <th className="text-right font-medium py-1">Fields</th>
                </tr>
              </thead>
              <tbody>
                {status.pdfs.map((p) => (
                  <tr key={p.pdf_id} className="border-t border-border/50">
                    <td className="py-1.5 text-foreground">{p.year || '—'}</td>
                    <td className="py-1.5">
                      <div className="flex items-center gap-1.5">
                        <div className={cn('w-2 h-2 rounded-full', STATUS_DOT[p.status])} />
                        <span className="capitalize">{p.status}</span>
                      </div>
                    </td>
                    <td className="py-1.5 text-right">{p.confidence ? `${p.confidence}%` : '—'}</td>
                    <td className="py-1.5 text-right">{p.field_count || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

export function CompanyGrid() {
  const [search, setSearch] = useState('');
  const companies = usePipelineStore((s) => s.companies);
  const allCompanies = useCompanyStore((s) => s.companies);

  const sorted = useMemo(() => {
    let list = [...companies];
    // Search
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((c) => {
        const co = allCompanies.find((ac) => ac.id === c.company_id);
        return co?.name.toLowerCase().includes(q);
      });
    }
    // Sort: processing first, then incomplete, then complete
    list.sort((a, b) => {
      const aProc = a.pdfs.some((p) => p.status === 'processing') ? 0 : 1;
      const bProc = b.pdfs.some((p) => p.status === 'processing') ? 0 : 1;
      if (aProc !== bProc) return aProc - bProc;
      if (a.complete !== b.complete) return a.complete ? 1 : -1;
      return 0;
    });
    return list;
  }, [companies, search, allCompanies]);

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium">Companies</CardTitle>
          <div className="relative w-40">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              placeholder="Search..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-7 pl-7 text-xs"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 min-h-0">
        <ScrollArea className="h-[400px]">
          <div className="space-y-2 pr-2">
            {sorted.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No companies in pipeline</p>
            ) : (
              sorted.map((c) => <CompanyCard key={c.company_id} status={c} />)
            )}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
