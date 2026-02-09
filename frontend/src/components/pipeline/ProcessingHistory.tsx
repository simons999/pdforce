import { usePipelineStore } from '@/stores/usePipelineStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ChevronDown, History } from 'lucide-react';
import { useState, useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface PipelineRun {
  id: string;
  date: string;
  duration: string;
  totalPdfs: number;
  passed: number;
  failed: number;
  review: number;
}

interface HistoryState {
  runs: PipelineRun[];
  addRun: (run: PipelineRun) => void;
}

export const usePipelineHistoryStore = create<HistoryState>()(
  persist(
    (set) => ({
      runs: [],
      addRun: (run) =>
        set((s) => ({ runs: [run, ...s.runs].slice(0, 20) })),
    }),
    { name: 'pdforce-pipeline-history' }
  )
);

export function ProcessingHistory() {
  const [open, setOpen] = useState(false);
  const runs = usePipelineHistoryStore((s) => s.runs);
  const pipelineState = usePipelineStore((s) => s.state);
  const stats = usePipelineStore((s) => s.stats);
  const startedAt = usePipelineStore((s) => s.startedAt);
  const completedAt = usePipelineStore((s) => s.completedAt);

  // Auto-record current run when complete
  const currentRunId = useMemo(() => {
    if (pipelineState === 'complete' && startedAt && completedAt) {
      const id = `run-${startedAt}`;
      const existing = runs.find((r) => r.id === id);
      if (!existing) {
        const secs = Math.round(
          (new Date(completedAt).getTime() - new Date(startedAt).getTime()) / 1000
        );
        const duration =
          secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`;
        usePipelineHistoryStore.getState().addRun({
          id,
          date: new Date(completedAt).toLocaleString(),
          duration,
          totalPdfs: stats.total,
          passed: stats.passed,
          failed: stats.failed,
          review: stats.review,
        });
      }
      return id;
    }
    return null;
  }, [pipelineState, startedAt, completedAt]);

  const allRuns = usePipelineHistoryStore((s) => s.runs);

  if (allRuns.length === 0) return null;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card>
        <CollapsibleTrigger asChild>
          <CardHeader className="cursor-pointer hover:bg-muted/30 transition-colors pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <History className="w-4 h-4" />
                Processing History
                <span className="text-xs font-normal text-muted-foreground">({allRuns.length} runs)</span>
              </CardTitle>
              <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
            </div>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="pt-0">
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead className="w-[90px]">Duration</TableHead>
                    <TableHead className="w-[70px]">PDFs</TableHead>
                    <TableHead className="w-[70px]">Passed</TableHead>
                    <TableHead className="w-[70px]">Failed</TableHead>
                    <TableHead className="w-[70px]">Review</TableHead>
                    <TableHead className="w-[90px]">Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {allRuns.map((run, i) => {
                    const rate =
                      run.totalPdfs > 0
                        ? Math.round((run.passed / run.totalPdfs) * 100)
                        : 0;
                    return (
                      <TableRow key={run.id} className={i === 0 ? 'bg-primary/5' : ''}>
                        <TableCell className="text-sm">
                          {run.date}
                          {i === 0 && (
                            <Badge variant="secondary" className="ml-2 text-[10px] bg-primary/10 text-primary">
                              Latest
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground font-mono text-sm">{run.duration}</TableCell>
                        <TableCell className="font-mono">{run.totalPdfs}</TableCell>
                        <TableCell className="font-mono text-success">{run.passed}</TableCell>
                        <TableCell className="font-mono text-destructive">{run.failed}</TableCell>
                        <TableCell className="font-mono text-warning">{run.review}</TableCell>
                        <TableCell>
                          <Badge
                            variant="secondary"
                            className={`text-[10px] ${
                              rate >= 80
                                ? 'bg-success/10 text-success'
                                : rate >= 60
                                ? 'bg-warning/10 text-warning'
                                : 'bg-destructive/10 text-destructive'
                            }`}
                          >
                            {rate}% pass
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
