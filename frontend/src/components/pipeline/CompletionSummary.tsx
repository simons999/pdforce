import { usePipelineStore } from '@/stores/usePipelineStore';
import { Card, CardContent } from '@/components/ui/card';
import { CheckCircle } from 'lucide-react';

export function CompletionSummary() {
  const stats = usePipelineStore((s) => s.stats);
  const startedAt = usePipelineStore((s) => s.startedAt);
  const completedAt = usePipelineStore((s) => s.completedAt);

  const duration = (() => {
    if (!startedAt || !completedAt) return null;
    const secs = Math.round((new Date(completedAt).getTime() - new Date(startedAt).getTime()) / 1000);
    if (secs < 60) return `${secs} seconds`;
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}m ${s}s`;
  })();

  const total = stats.passed + stats.failed + stats.review;
  const passedPct = total > 0 ? (stats.passed / total) * 100 : 0;
  const failedPct = total > 0 ? (stats.failed / total) * 100 : 0;
  const reviewPct = total > 0 ? (stats.review / total) * 100 : 0;

  return (
    <Card>
      <CardContent className="pt-6 space-y-4">
        <div className="flex items-center gap-3">
          <CheckCircle className="w-6 h-6 text-success" />
          <div>
            <h3 className="font-semibold text-foreground">Processing Complete</h3>
            {duration && (
              <p className="text-sm text-muted-foreground">
                {stats.total} PDFs processed in {duration}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex h-3 rounded-full overflow-hidden bg-secondary">
            {passedPct > 0 && <div className="bg-success transition-all" style={{ width: `${passedPct}%` }} />}
            {failedPct > 0 && <div className="bg-destructive transition-all" style={{ width: `${failedPct}%` }} />}
            {reviewPct > 0 && <div className="bg-warning transition-all" style={{ width: `${reviewPct}%` }} />}
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="text-success font-medium">{stats.passed} passed</span>
            {' · '}
            <span className="text-destructive font-medium">{stats.failed} failed</span>
            {' · '}
            <span className="text-warning font-medium">{stats.review} need review</span>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
