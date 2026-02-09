import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, ResponsiveContainer, ZAxis, Cell, ReferenceLine } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartConfig } from '@/components/ui/chart';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useSectorStore } from '@/stores/useSectorStore';
import { FundingRound } from '@/stores/useFundingStore';
import { Company } from '@/stores/useCompanyStore';
import { useCompanyDetailStore, calcRatios, calcGrowthRatios } from '@/stores/useCompanyDetailStore';
import { formatPct } from '@/lib/formatters';

interface Props {
  rounds: FundingRound[];
  companies: Company[];
}

type MetricKey = 'opMargin' | 'roe' | 'assetTurnover' | 'growthGap' | 'sgr';

const METRIC_OPTIONS: { key: MetricKey; label: string }[] = [
  { key: 'opMargin', label: 'Operating Margin' },
  { key: 'roe', label: 'Return on Equity (ROE)' },
  { key: 'assetTurnover', label: 'Asset Turnover' },
  { key: 'growthGap', label: 'Growth Gap' },
  { key: 'sgr', label: 'Sustainable Growth Rate (SGR)' },
];

export function PerformanceVsSpeedScatter({ rounds, companies }: Props) {
  const [metric, setMetric] = useState<MetricKey>('opMargin');
  const { sectors, getSectorColor } = useSectorStore();
  const detailStore = useCompanyDetailStore();

  const dataPoints = useMemo(() => {
    const points: { companyName: string; sector: string; year: number; metricValue: number; daysToNext: number }[] = [];

    for (const company of companies) {
      const companyRounds = rounds
        .filter((r) => r.company_id === company.id)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      if (companyRounds.length === 0) continue;

      const years = company.years_covered.length > 0 ? company.years_covered : [2019, 2020, 2021, 2022];
      const sortedYears = [...years].sort((a, b) => a - b);

      for (const year of sortedYears) {
        const yearEnd = new Date(`${year}-12-31`).getTime();
        const nextRound = companyRounds.find((r) => new Date(r.date).getTime() > yearEnd);
        if (!nextRound) continue;

        const daysToNext = Math.round((new Date(nextRound.date).getTime() - yearEnd) / 86400000);

        const yd = detailStore.getYearData(company.id, year);
        if (!yd) continue;

        const ratios = calcRatios(yd.fields);
        const prevIdx = sortedYears.indexOf(year) - 1;
        const prevYd = prevIdx >= 0 ? detailStore.getYearData(company.id, sortedYears[prevIdx]) : null;
        const growth = calcGrowthRatios(yd.fields, prevYd?.fields ?? null);

        const allMetrics = { ...ratios, ...growth };
        const val = allMetrics[metric];
        if (val == null) continue;

        points.push({
          companyName: company.name,
          sector: company.sector,
          year,
          metricValue: val,
          daysToNext,
        });
      }
    }
    return points;
  }, [rounds, companies, metric, detailStore]);

  const chartConfig: ChartConfig = {
    scatter: { label: 'Company-Year', color: 'hsl(var(--primary))' },
  };

  const hasFunding = rounds.length > 0;
  const hasFinancial = companies.some((c) => c.years_covered.length > 0 || true); // mock data always available

  // Simple linear regression
  const trendLine = useMemo(() => {
    if (dataPoints.length < 3) return null;
    const n = dataPoints.length;
    const sumX = dataPoints.reduce((s, p) => s + p.metricValue, 0);
    const sumY = dataPoints.reduce((s, p) => s + p.daysToNext, 0);
    const sumXY = dataPoints.reduce((s, p) => s + p.metricValue * p.daysToNext, 0);
    const sumX2 = dataPoints.reduce((s, p) => s + p.metricValue * p.metricValue, 0);
    const denom = n * sumX2 - sumX * sumX;
    if (Math.abs(denom) < 1e-10) return null;
    const slope = (n * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / n;
    return { slope, intercept };
  }, [dataPoints]);

  const metricLabel = METRIC_OPTIONS.find((m) => m.key === metric)?.label ?? metric;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <CardTitle className="text-lg">Financial Performance vs Funding Speed</CardTitle>
            <CardDescription>Does stronger financial performance predict faster funding?</CardDescription>
          </div>
          <Select value={metric} onValueChange={(v) => setMetric(v as MetricKey)}>
            <SelectTrigger className="w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {METRIC_OPTIONS.map((m) => (
                <SelectItem key={m.key} value={m.key}>{m.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {!hasFunding ? (
          <p className="text-muted-foreground text-sm py-8 text-center">No funding rounds tracked yet. Add funding data in the Funding Rounds page to see this visualization.</p>
        ) : dataPoints.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-muted-foreground text-sm">Financial data needed for this chart. Complete the extraction pipeline first.</p>
            <p className="text-xs text-muted-foreground mt-1">This chart joins financial metrics with subsequent funding round dates.</p>
          </div>
        ) : (
          <>
            <ChartContainer config={chartConfig} className="h-[350px]">
              <ScatterChart margin={{ bottom: 20, left: 10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="metricValue"
                  name={metricLabel}
                  tickFormatter={(v) => metric === 'assetTurnover' ? v.toFixed(1) : formatPct(v)}
                  label={{ value: metricLabel, position: 'bottom', offset: 5, style: { fontSize: 11 } }}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="daysToNext"
                  name="Days to Next Round"
                  label={{ value: 'Days to Next Round', angle: -90, position: 'insideLeft', style: { fontSize: 11 } }}
                  tick={{ fontSize: 11 }}
                />
                <ZAxis range={[40, 120]} />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(value, name, item) => {
                        const p = item.payload;
                        return (
                          <div className="text-xs">
                            <div className="font-medium">{p.companyName} ({p.year})</div>
                            <div>{metricLabel}: {metric === 'assetTurnover' ? p.metricValue.toFixed(2) : formatPct(p.metricValue)}</div>
                            <div>Days to next round: {p.daysToNext}</div>
                          </div>
                        );
                      }}
                    />
                  }
                />
                <Scatter data={dataPoints} fill="hsl(var(--primary))">
                  {dataPoints.map((p, i) => (
                    <Cell key={i} fill={`hsl(${getSectorColor(p.sector)})`} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ChartContainer>
            {trendLine && (
              <p className="text-xs text-muted-foreground mt-2 text-center">
                Trend: {trendLine.slope < 0 ? '↘ Negative slope — better performance correlates with faster funding' : '↗ Positive slope — no clear speed advantage from performance'}
                {' '}(n={dataPoints.length})
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
