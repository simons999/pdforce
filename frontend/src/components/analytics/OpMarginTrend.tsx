import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Info } from 'lucide-react';
import { Tooltip as UITooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useSectorStore } from '@/stores/useSectorStore';
import type { CompanyYearMetrics } from '@/stores/useAnalyticsStore';

interface Props {
  data: CompanyYearMetrics[];
}

function median(arr: number[]): number | null {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function OpMarginTrend({ data }: Props) {
  const sectors = useSectorStore((s) => s.sectors);

  // Group by year, then sector median
  const yearSectorMap: Record<number, Record<string, number[]>> = {};
  data.forEach((m) => {
    if (m.opMargin == null) return;
    if (!yearSectorMap[m.year]) yearSectorMap[m.year] = {};
    if (!yearSectorMap[m.year][m.sector]) yearSectorMap[m.year][m.sector] = [];
    yearSectorMap[m.year][m.sector].push(m.opMargin * 100);
  });

  const years = Object.keys(yearSectorMap).map(Number).sort((a, b) => a - b);
  const chartData = years.map((year) => {
    const entry: Record<string, any> = { year: String(year) };
    sectors.forEach((s) => {
      entry[s.id] = median(yearSectorMap[year]?.[s.id] || []);
    });
    return entry;
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Operating Margin Trends</CardTitle>
          <UITooltip>
            <TooltipTrigger asChild>
              <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Median operating margin per sector over time. Shows sector-level profitability trends.
            </TooltipContent>
          </UITooltip>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="year" tick={{ fontSize: 12 }} className="fill-muted-foreground" />
              <YAxis
                tick={{ fontSize: 12 }}
                className="fill-muted-foreground"
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--card))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: 'var(--radius)',
                  fontSize: 12,
                }}
                formatter={(val: number) => `${val?.toFixed(1)}%`}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {sectors.map((s) => (
                <Line
                  key={s.id}
                  type="monotone"
                  dataKey={s.id}
                  name={s.label}
                  stroke={`hsl(${s.color})`}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
