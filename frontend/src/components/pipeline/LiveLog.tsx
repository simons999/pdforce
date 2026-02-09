import { useState, useRef, useEffect } from 'react';
import { usePipelineStore, type LogLevel } from '@/stores/usePipelineStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const LEVEL_CONFIG: Record<LogLevel, { icon: string; cls: string; label: string }> = {
  info: { icon: 'ℹ️', cls: 'text-foreground/80', label: 'Info' },
  success: { icon: '✅', cls: 'text-success', label: 'Success' },
  warning: { icon: '⚠️', cls: 'text-warning', label: 'Warning' },
  error: { icon: '❌', cls: 'text-destructive', label: 'Error' },
  ai: { icon: '🤖', cls: 'text-primary', label: 'AI' },
  learn: { icon: '📚', cls: 'text-[hsl(187,70%,50%)]', label: 'Learn' },
};

const ALL_LEVELS: LogLevel[] = ['info', 'success', 'warning', 'error', 'ai', 'learn'];

export function LiveLog() {
  const logs = usePipelineStore((s) => s.logs);
  const clearLogs = usePipelineStore((s) => s.clearLogs);
  const [autoScroll, setAutoScroll] = useState(true);
  const [activeFilters, setActiveFilters] = useState<Set<LogLevel>>(new Set(ALL_LEVELS));
  const scrollRef = useRef<HTMLDivElement>(null);

  const filtered = logs.filter((l) => activeFilters.has(l.level));

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [filtered.length, autoScroll]);

  const toggleFilter = (level: LogLevel) => {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });
  };

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium">Live Log</CardTitle>
          <div className="flex items-center gap-1.5">
            <Badge
              variant={autoScroll ? 'default' : 'outline'}
              className="cursor-pointer text-[10px] px-1.5 py-0"
              onClick={() => setAutoScroll(!autoScroll)}
            >
              Auto-scroll
            </Badge>
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={clearLogs}>
              <Trash2 className="w-3 h-3" />
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-1 flex-wrap">
          {ALL_LEVELS.map((level) => (
            <Badge
              key={level}
              variant={activeFilters.has(level) ? 'secondary' : 'outline'}
              className="cursor-pointer text-[10px] px-1.5 py-0"
              onClick={() => toggleFilter(level)}
            >
              {LEVEL_CONFIG[level].icon} {LEVEL_CONFIG[level].label}
            </Badge>
          ))}
        </div>
      </CardHeader>
      <CardContent className="flex-1 min-h-0">
        <div
          ref={scrollRef}
          className="h-[400px] overflow-y-auto rounded-md bg-sidebar p-3 font-mono text-xs"
        >
          {filtered.length === 0 ? (
            <p className="text-sidebar-muted text-center py-8">No log entries</p>
          ) : (
            filtered.map((entry) => {
              const config = LEVEL_CONFIG[entry.level];
              return (
                <div key={entry.id} className="flex gap-2 py-0.5 leading-relaxed">
                  <span className="text-sidebar-muted shrink-0">{entry.timestamp}</span>
                  <span className="shrink-0">{config.icon}</span>
                  <span className={cn(config.cls)}>{entry.message}</span>
                </div>
              );
            })
          )}
        </div>
      </CardContent>
    </Card>
  );
}
