import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { type YearData, calcRatios } from '@/stores/useCompanyDetailStore';
import { abbreviateNumber, formatPct } from '@/lib/formatters';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface Props {
  years: YearData[];
}

function colorValue(v: number | null) {
  if (v == null) return 'text-muted-foreground';
  return v < 0 ? 'text-destructive' : 'text-foreground';
}

export function MultiYearOverview({ years }: Props) {
  const [open, setOpen] = useState(false);

  const metrics = useMemo(() => {
    return years.map((yd) => {
      const v = (k: string) => yd.fields[k]?.value ?? null;
      const ratios = calcRatios(yd.fields);
      return {
        year: yd.year,
        revenue: v('revenue'),
        netIncome: v('net_income'),
        totalAssets: v('total_assets'),
        roe: ratios.roe,
        opMargin: ratios.opMargin,
      };
    });
  }, [years]);

  if (years.length < 2) return null;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card>
        <CollapsibleTrigger asChild>
          <CardHeader className="cursor-pointer hover:bg-muted/30 transition-colors">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Multi-Year Overview</CardTitle>
              <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
            </div>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="pt-0">
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[140px]">Metric</TableHead>
                    {metrics.map((m) => (
                      <TableHead key={m.year} className="text-right">{m.year}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-medium">Revenue</TableCell>
                    {metrics.map((m) => (
                      <TableCell key={m.year} className={`text-right font-mono ${colorValue(m.revenue)}`}>
                        {abbreviateNumber(m.revenue)}
                      </TableCell>
                    ))}
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-medium">Net Income</TableCell>
                    {metrics.map((m) => (
                      <TableCell key={m.year} className={`text-right font-mono ${colorValue(m.netIncome)}`}>
                        {abbreviateNumber(m.netIncome)}
                      </TableCell>
                    ))}
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-medium">Total Assets</TableCell>
                    {metrics.map((m) => (
                      <TableCell key={m.year} className={`text-right font-mono ${colorValue(m.totalAssets)}`}>
                        {abbreviateNumber(m.totalAssets)}
                      </TableCell>
                    ))}
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-medium">ROE</TableCell>
                    {metrics.map((m) => (
                      <TableCell key={m.year} className={`text-right font-mono ${colorValue(m.roe)}`}>
                        {formatPct(m.roe)}
                      </TableCell>
                    ))}
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-medium">Op. Margin</TableCell>
                    {metrics.map((m) => (
                      <TableCell key={m.year} className={`text-right font-mono ${colorValue(m.opMargin)}`}>
                        {formatPct(m.opMargin)}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
