import { ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Info } from 'lucide-react';
import { Tooltip as UITooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useSectorStore } from '@/stores/useSectorStore';
import type { CompanyYearMetrics } from '@/stores/useAnalyticsStore';

interface Props {
  data: CompanyYearMetrics[];
}

export function GrowthGapScatter({ data }: Props) {
  const sectors = useSectorStore((s) => s.sectors);

  const sectorData: Record<string, { x: number; y: number; name: string; year: number; sgr: number; growth: number; gap: number }[]> = {};

  data.forEach((m) => {
    if (m.sgr == null || m.revenueGrowth == null) return;
    if (!sectorData[m.sector]) sectorData[m.sector] = [];
    sectorData[m.sector].push({
      x: m.sgr * 100,
      y: m.revenueGrowth * 100,
      name: m.companyName,
      year: m.year,
      sgr: m.sgr * 100,
      growth: m.revenueGrowth * 100,
      gap: (m.growthGap ?? 0) * 100,
    });
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Growth Gap Analysis</CardTitle>
          <UITooltip>
            <TooltipTrigger asChild>
              <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Points above the diagonal grow faster than sustainable (positive growth gap). Below = negative growth gap. Key thesis metric.
            </TooltipContent>
          </UITooltip>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 10, right: 10, bottom: 10, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis
                type="number"
                dataKey="x"
                name="SGR"
                unit="%"
                tick={{ fontSize: 11 }}
                className="fill-muted-foreground"
                label={{ value: 'SGR (%)', position: 'insideBottom', offset: -5, fontSize: 11 }}
              />
              <YAxis
                type="number"
                dataKey="y"
                name="Revenue Growth"
                unit="%"
                tick={{ fontSize: 11 }}
                className="fill-muted-foreground"
                label={{ value: 'Revenue Growth (%)', angle: -90, position: 'insideLeft', offset: 10, fontSize: 11 }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--card))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: 'var(--radius)',
                  fontSize: 12,
                }}
                content={({ payload }) => {
                  if (!payload?.length) return null;
                  const d = payload[0].payload;
                  return (
                    <div className="bg-card border rounded-lg p-2 text-xs shadow-lg">
                      <p className="font-semibold">{d.name} ({d.year})</p>
                      <p>SGR: {d.sgr.toFixed(1)}%</p>
                      <p>Revenue Growth: {d.growth.toFixed(1)}%</p>
                      <p>Growth Gap: {d.gap.toFixed(1)}%</p>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {/* 45-degree line */}
              <ReferenceLine
                segment={[{ x: -100, y: -100 }, { x: 100, y: 100 }]}
                stroke="hsl(var(--muted-foreground))"
                strokeDasharray="6 3"
                label={{ value: 'SGR = Growth', position: 'insideTopLeft', fontSize: 10 }}
              />
              {sectors.map((s) =>
                sectorData[s.id]?.length ? (
                  <Scatter key={s.id} name={s.label} data={sectorData[s.id]} fill={`hsl(${s.color})`} />
                ) : null
              )}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
