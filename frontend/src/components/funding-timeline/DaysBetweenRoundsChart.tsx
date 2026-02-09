import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Cell, ErrorBar } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartConfig } from '@/components/ui/chart';
import { useSectorStore } from '@/stores/useSectorStore';
import { FundingRound } from '@/stores/useFundingStore';
import { Company } from '@/stores/useCompanyStore';

interface Props {
  rounds: FundingRound[];
  companies: Company[];
}

function median(arr: number[]): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function q1(arr: number[]): number {
  if (arr.length < 2) return arr[0] ?? 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length * 0.25)];
}

function q3(arr: number[]): number {
  if (arr.length < 2) return arr[0] ?? 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length * 0.75)];
}

export function DaysBetweenRoundsChart({ rounds, companies }: Props) {
  const { sectors, getSectorColor } = useSectorStore();

  const chartData = useMemo(() => {
    // Group rounds by company to get days_since_previous
    const daysBySector: Record<string, number[]> = {};

    for (const company of companies) {
      const companyRounds = rounds
        .filter((r) => r.company_id === company.id && r.days_since_previous != null)
        .map((r) => r.days_since_previous!);

      if (companyRounds.length === 0) continue;
      if (!daysBySector[company.sector]) daysBySector[company.sector] = [];
      daysBySector[company.sector].push(...companyRounds);
    }

    return sectors
      .filter((s) => daysBySector[s.id]?.length > 0)
      .map((s) => {
        const vals = daysBySector[s.id];
        const med = median(vals);
        const lo = q1(vals);
        const hi = q3(vals);
        return {
          sector: s.label,
          sectorId: s.id,
          median: Math.round(med),
          q1: Math.round(lo),
          q3: Math.round(hi),
          errorLow: Math.round(med - lo),
          errorHigh: Math.round(hi - med),
          n: vals.length,
        };
      });
  }, [rounds, companies, sectors]);

  const chartConfig: ChartConfig = {
    median: { label: 'Median Days', color: 'hsl(var(--primary))' },
  };

  if (chartData.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Time Between Rounds by Sector</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm">Need at least 2 rounds per company to calculate intervals.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Time Between Funding Rounds by Sector</CardTitle>
        <CardDescription>Median days between consecutive rounds (with Q1–Q3 range)</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={chartConfig} className="h-[300px]">
          <BarChart data={chartData} layout="horizontal">
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="sector" tick={{ fontSize: 11 }} />
            <YAxis label={{ value: 'Days', angle: -90, position: 'insideLeft', style: { fontSize: 11 } }} tick={{ fontSize: 11 }} />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  formatter={(value, name, item) => (
                    <span>
                      {item.payload.median} days (Q1: {item.payload.q1}, Q3: {item.payload.q3}, n={item.payload.n})
                    </span>
                  )}
                />
              }
            />
            <Bar dataKey="median" radius={[4, 4, 0, 0]}>
              {chartData.map((d) => (
                <Cell key={d.sectorId} fill={`hsl(${getSectorColor(d.sectorId)})`} />
              ))}
              <ErrorBar dataKey="errorHigh" direction="y" width={8} stroke="hsl(var(--foreground))" strokeWidth={1} />
            </Bar>
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
