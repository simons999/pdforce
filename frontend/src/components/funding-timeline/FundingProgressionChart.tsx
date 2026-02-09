import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Legend } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartConfig } from '@/components/ui/chart';
import { useSectorStore } from '@/stores/useSectorStore';
import { FundingRound } from '@/stores/useFundingStore';
import { Company } from '@/stores/useCompanyStore';

interface Props {
  rounds: FundingRound[];
  companies: Company[];
}

function median(arr: number[]): number | null {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function FundingProgressionChart({ rounds, companies }: Props) {
  const { sectors, getSectorColor } = useSectorStore();

  const { chartData, chartConfig, activeSectors } = useMemo(() => {
    // For each company, number rounds 1, 2, 3... and group amounts by sector + round number
    const bySectorAndRoundNum: Record<string, Record<number, number[]>> = {};

    for (const company of companies) {
      const companyRounds = rounds
        .filter((r) => r.company_id === company.id)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      if (companyRounds.length === 0) continue;

      companyRounds.forEach((r, i) => {
        const roundNum = i + 1;
        if (!bySectorAndRoundNum[company.sector]) bySectorAndRoundNum[company.sector] = {};
        if (!bySectorAndRoundNum[company.sector][roundNum]) bySectorAndRoundNum[company.sector][roundNum] = [];
        bySectorAndRoundNum[company.sector][roundNum].push(r.amount_sek);
      });
    }

    const maxRoundNum = Math.min(6, Math.max(...Object.values(bySectorAndRoundNum).flatMap((s) => Object.keys(s).map(Number)), 1));
    const active = sectors.filter((s) => bySectorAndRoundNum[s.id]);

    const data = Array.from({ length: maxRoundNum }, (_, i) => {
      const roundNum = i + 1;
      const point: Record<string, any> = { roundNum: `Round ${roundNum}` };
      active.forEach((s) => {
        const vals = bySectorAndRoundNum[s.id]?.[roundNum];
        point[s.id] = vals ? median(vals) : null;
      });
      return point;
    });

    const config: ChartConfig = {};
    active.forEach((s) => {
      config[s.id] = { label: s.label, color: `hsl(${s.color})` };
    });

    return { chartData: data, chartConfig: config, activeSectors: active };
  }, [rounds, companies, sectors]);

  if (activeSectors.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Funding Progression by Sector</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm">No funding data available yet.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Funding Progression by Sector</CardTitle>
        <CardDescription>Median round size (SEK) by round number</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={chartConfig} className="h-[300px]">
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="roundNum" tick={{ fontSize: 11 }} />
            <YAxis
              scale="log"
              domain={['auto', 'auto']}
              tickFormatter={(v) => v >= 1e6 ? `${(v / 1e6).toFixed(0)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : `${v}`}
              tick={{ fontSize: 11 }}
              label={{ value: 'Amount (SEK, log)', angle: -90, position: 'insideLeft', style: { fontSize: 10 } }}
            />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Legend />
            {activeSectors.map((s) => (
              <Line
                key={s.id}
                type="monotone"
                dataKey={s.id}
                stroke={`hsl(${s.color})`}
                strokeWidth={2}
                dot={{ r: 4 }}
                connectNulls
                name={s.label}
              />
            ))}
          </LineChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
