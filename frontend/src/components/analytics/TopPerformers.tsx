import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TrendingUp, TrendingDown, Info } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useSectorStore } from '@/stores/useSectorStore';
import { formatPct } from '@/lib/formatters';
import type { CompanyYearMetrics } from '@/stores/useAnalyticsStore';

interface Props {
  data: CompanyYearMetrics[];
}

type Metric = 'roe' | 'opMargin' | 'revenueGrowth';

export function TopPerformers({ data }: Props) {
  const [metric, setMetric] = useState<Metric>('roe');
  const navigate = useNavigate();
  const getSectorLabel = useSectorStore((s) => s.getSectorLabel);
  const getSectorColor = useSectorStore((s) => s.getSectorColor);

  const labels: Record<Metric, string> = { roe: 'ROE', opMargin: 'Op. Margin', revenueGrowth: 'Growth' };

  const ranked = [...data]
    .filter((m) => m[metric] != null)
    .sort((a, b) => (b[metric] as number) - (a[metric] as number))
    .slice(0, 10);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Top Performers</CardTitle>
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
            </TooltipTrigger>
            <TooltipContent>Top 10 company-years ranked by the selected metric.</TooltipContent>
          </Tooltip>
        </div>
        <Tabs value={metric} onValueChange={(v) => setMetric(v as Metric)}>
          <TabsList className="h-8">
            {Object.entries(labels).map(([k, label]) => (
              <TabsTrigger key={k} value={k} className="text-xs h-7">
                By {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent className="p-0">
        <div className="divide-y">
          {ranked.map((m, i) => {
            const val = m[metric] as number;
            return (
              <button
                key={`${m.companyId}-${m.year}`}
                onClick={() => navigate(`/companies/${m.companyId}`)}
                className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-muted/50 transition-colors"
              >
                <span className="w-5 text-muted-foreground font-mono text-xs">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <span className="font-medium truncate block">{m.companyName}</span>
                  <span className="text-xs text-muted-foreground">{m.year}</span>
                </div>
                <Badge
                  variant="outline"
                  className="text-xs shrink-0"
                  style={{ borderColor: `hsl(${getSectorColor(m.sector)})`, color: `hsl(${getSectorColor(m.sector)})` }}
                >
                  {getSectorLabel(m.sector)}
                </Badge>
                <span className="font-mono text-sm font-semibold tabular-nums flex items-center gap-1">
                  {formatPct(val)}
                  {val > 0 ? (
                    <TrendingUp className="w-3.5 h-3.5 text-success" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5 text-destructive" />
                  )}
                </span>
              </button>
            );
          })}
          {ranked.length === 0 && (
            <p className="px-4 py-6 text-sm text-muted-foreground text-center">No data available</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
