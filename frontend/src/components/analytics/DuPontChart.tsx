import { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Info } from 'lucide-react';
import { Tooltip as UITooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { SectorAggregate } from '@/stores/useAnalyticsStore';

interface Props {
  data: SectorAggregate[];
}

const COMPONENTS = [
  { key: 'taxBurden', label: 'Tax Burden', color: 'hsl(226, 70%, 55%)' },
  { key: 'interestBurden', label: 'Interest Burden', color: 'hsl(280, 60%, 55%)' },
  { key: 'opMargin', label: 'Op. Margin', color: 'hsl(160, 60%, 45%)' },
  { key: 'assetTurnover', label: 'Asset Turnover', color: 'hsl(25, 90%, 55%)' },
  { key: 'eqMultiplier', label: 'Eq. Multiplier', color: 'hsl(350, 65%, 55%)' },
] as const;

export function DuPontChart({ data }: Props) {
  const [mode, setMode] = useState<'median' | 'mean'>('median');

  const chartData = data.map((s) => {
    const source = mode === 'median' ? s.dupontMedians : s.dupontMeans;
    return {
      sector: s.sectorLabel,
      taxBurden: source.taxBurden,
      interestBurden: source.interestBurden,
      opMargin: source.opMargin,
      assetTurnover: source.assetTurnover,
      eqMultiplier: source.eqMultiplier,
    };
  });

  return (
    <Card className="col-span-1 lg:col-span-3">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">DuPont Decomposition by Sector</CardTitle>
            <UITooltip>
              <TooltipTrigger asChild>
                <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                Breaks down ROE into 5 multiplicative components per sector. Compare operational efficiency vs financial leverage across sectors.
              </TooltipContent>
            </UITooltip>
          </div>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant={mode === 'median' ? 'default' : 'outline'}
              onClick={() => setMode('median')}
              className="h-7 text-xs"
            >
              Median
            </Button>
            <Button
              size="sm"
              variant={mode === 'mean' ? 'default' : 'outline'}
              onClick={() => setMode('mean')}
              className="h-7 text-xs"
            >
              Mean
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} barCategoryGap="20%">
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="sector" tick={{ fontSize: 12 }} className="fill-muted-foreground" />
              <YAxis tick={{ fontSize: 12 }} className="fill-muted-foreground" />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--card))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: 'var(--radius)',
                  fontSize: 12,
                }}
                formatter={(val: number) => val?.toFixed(3)}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {COMPONENTS.map((c) => (
                <Bar key={c.key} dataKey={c.key} name={c.label} fill={c.color} radius={[2, 2, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
