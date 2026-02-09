import { usePipelineStore } from '@/stores/usePipelineStore';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent } from '@/components/ui/card';
import { CheckCircle, XCircle, AlertTriangle, Clock } from 'lucide-react';

export function OverallProgress() {
  const state = usePipelineStore((s) => s.state);
  const stats = usePipelineStore((s) => s.stats);
  const estimated = usePipelineStore((s) => s.estimatedSecondsRemaining);
  const avgSpeed = usePipelineStore((s) => s.avgSecondsPerPdf);

  const percent = stats.total > 0
    ? Math.round(((stats.total - stats.remaining) / stats.total) * 100)
    : 0;

  const progressColor = state === 'complete'
    ? stats.failed > 0 ? 'bg-warning' : 'bg-success'
    : 'bg-primary';

  const formatTime = (seconds: number | null) => {
    if (!seconds || seconds <= 0) return null;
    if (seconds < 60) return `~${Math.round(seconds)}s remaining`;
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `~${m}m ${s}s remaining`;
  };

  const statBoxes = [
    { label: 'Passed', value: stats.passed, icon: CheckCircle, cls: 'text-success' },
    { label: 'Failed', value: stats.failed, icon: XCircle, cls: 'text-destructive' },
    { label: 'Review', value: stats.review, icon: AlertTriangle, cls: 'text-warning' },
    { label: 'Remaining', value: stats.remaining, icon: Clock, cls: 'text-muted-foreground' },
  ];

  return (
    <Card>
      <CardContent className="pt-6 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-foreground">{percent}% Complete</span>
            <span className="text-muted-foreground">
              {stats.total - stats.remaining} / {stats.total} PDFs
            </span>
          </div>
          <div className="relative h-3 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className={`h-full transition-all duration-500 ease-out rounded-full ${progressColor}`}
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3">
          {statBoxes.map((s) => (
            <div key={s.label} className="flex items-center gap-2 rounded-md border bg-card p-3">
              <s.icon className={`w-4 h-4 ${s.cls}`} />
              <div>
                <p className={`text-lg font-semibold leading-none ${s.cls}`}>{s.value}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {(state === 'running' || state === 'paused') && (
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            {estimated !== null && <span>{formatTime(estimated)}</span>}
            {avgSpeed !== null && <span>~{avgSpeed}s per PDF</span>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
