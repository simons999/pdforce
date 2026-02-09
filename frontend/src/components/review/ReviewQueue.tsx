import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useReviewStore } from '@/stores/useReviewStore';
import { ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react';
import { useEffect } from 'react';

export function ReviewQueue() {
  const filteredItems = useReviewStore((s) => s.getFilteredItems());
  const currentIndex = useReviewStore((s) => s.currentIndex);
  const setCurrentIndex = useReviewStore((s) => s.setCurrentIndex);
  const goToNext = useReviewStore((s) => s.goToNext);
  const goToPrev = useReviewStore((s) => s.goToPrev);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') goToPrev();
      if (e.key === 'ArrowRight') goToNext();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [goToNext, goToPrev]);

  if (filteredItems.length === 0) return null;

  return (
    <div className="border rounded-lg bg-card">
      <div className="flex items-center justify-between px-4 py-2 border-b">
        <span className="text-sm font-medium text-foreground">
          Review Queue ({currentIndex + 1} of {filteredItems.length})
        </span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={goToPrev} disabled={currentIndex === 0}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={goToNext} disabled={currentIndex >= filteredItems.length - 1}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <ScrollArea className="h-[calc(100vh-380px)] min-h-[300px]">
        <div className="p-2 space-y-1">
          {filteredItems.map((item, i) => {
            const scoreColor =
              item.quality_score < 50 ? 'text-destructive' : item.quality_score < 80 ? 'text-warning' : 'text-success';

            return (
              <button
                key={item.pdf_id}
                onClick={() => setCurrentIndex(i)}
                className={cn(
                  'w-full text-left rounded-md px-3 py-2.5 transition-colors',
                  i === currentIndex
                    ? 'bg-primary/10 border border-primary/30'
                    : 'hover:bg-muted border border-transparent'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate text-foreground">{item.company_name}</p>
                    <p className="text-xs text-muted-foreground">{item.year}</p>
                  </div>
                  <span className={cn('text-xs font-semibold tabular-nums', scoreColor)}>
                    {item.quality_score}%
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <AlertTriangle className="h-3 w-3 text-destructive shrink-0" />
                  <span className="text-xs text-muted-foreground truncate">
                    {item.validation_checks.filter((c) => c.type === 'error').length} error{item.validation_checks.filter((c) => c.type === 'error').length !== 1 ? 's' : ''}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
