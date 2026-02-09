import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Info } from 'lucide-react';
import { Tooltip as UITooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useSectorStore } from '@/stores/useSectorStore';
import type { CompanyYearMetrics } from '@/stores/useAnalyticsStore';

interface Props {
  data: CompanyYearMetrics[];
}

const BIN_SIZE = 10;
const MIN_BIN = -100;
const MAX_BIN = 100;

export function ROEDistribution({ data }: Props) {
  const sectors = useSectorStore((s) => s.sectors);

  // Build histogram bins
  const bins: Record<string, Record<string, number>> = {};
  for (let b = MIN_BIN; b < MAX_BIN; b += BIN_SIZE) {
    const label = `${b}%`;
    bins[label] = {};
    sectors.forEach((s) => (bins[label][s.id] = 0));
  }

  data.forEach((m) => {
    if (m.roe == null) return;
    const pct = m.roe * 100;
    const clamp = Math.max(MIN_BIN, Math.min(MAX_BIN - BIN_SIZE, pct));
    const binStart = Math.floor(clamp / BIN_SIZE) * BIN_SIZE;
    const label = `${binStart}%`;
    if (bins[label]) {
      bins[label][m.sector] = (bins[label][m.sector] || 0) + 1;
    }
  });

  const chartData = Object.entries(bins).map(([label, sectorCounts]) => ({
    bin: label,
    ...sectorCounts,
  }));

  return (
    <Card className="col-span-1 lg:col-span-2">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Return on Equity Distribution</CardTitle>
          <UITooltip>
            <TooltipTrigger asChild>
              <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Histogram of ROE across all company-years, stacked by sector. The dashed line marks ROE = 0.
            </TooltipContent>
          </UITooltip>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="bin" tick={{ fontSize: 10 }} className="fill-muted-foreground" interval={1} />
              <YAxis tick={{ fontSize: 12 }} className="fill-muted-foreground" allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--card))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: 'var(--radius)',
                  fontSize: 12,
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine x="0%" stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" />
              {sectors.map((s) => (
                <Bar key={s.id} dataKey={s.id} name={s.label} stackId="a" fill={`hsl(${s.color})`} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
