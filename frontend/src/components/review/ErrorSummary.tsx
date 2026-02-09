import { Card, CardContent } from '@/components/ui/card';
import { AlertTriangle, XCircle } from 'lucide-react';
import type { ReviewItem } from '@/stores/useReviewStore';

interface ErrorSummaryProps {
  item: ReviewItem;
}

export function ErrorSummary({ item }: ErrorSummaryProps) {
  const errors = item.validation_checks.filter((c) => c.type === 'error');
  const warnings = item.validation_checks.filter((c) => c.type === 'warning');

  return (
    <Card className="border-destructive/30 bg-destructive/5">
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-destructive">Validation Failures</span>
          <span className="text-xs text-muted-foreground">
            Failed after {item.attempt_count} automated retry attempt{item.attempt_count !== 1 ? 's' : ''}
          </span>
        </div>

        <div className="space-y-1.5">
          {errors.map((check, i) => (
            <div key={i} className="flex items-start gap-2 text-sm">
              <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
              <span className="text-foreground">{check.message}</span>
            </div>
          ))}
          {warnings.map((check, i) => (
            <div key={i} className="flex items-start gap-2 text-sm">
              <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
              <span className="text-foreground">{check.message}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
