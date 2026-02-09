import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Info } from 'lucide-react';

const MOCK_FINANCIAL = [
  { company: 'Volvo AB', year: 2023, revenue: '473 200 000', opIncome: '56 800 000', netIncome: '41 200 000', totalAssets: '892 300 000', totalEquity: '312 400 000' },
  { company: 'Ericsson AB', year: 2023, revenue: '263 400 000', opIncome: '18 200 000', netIncome: '12 800 000', totalAssets: '378 900 000', totalEquity: '156 200 000' },
  { company: 'H&M AB', year: 2022, revenue: '223 500 000', opIncome: '15 600 000', netIncome: '11 400 000', totalAssets: '198 700 000', totalEquity: '78 300 000' },
  { company: 'Sandvik AB', year: 2023, revenue: '119 200 000', opIncome: '21 300 000', netIncome: '15 800 000', totalAssets: '178 400 000', totalEquity: '89 200 000' },
  { company: 'Atlas Copco', year: 2022, revenue: '143 600 000', opIncome: '33 400 000', netIncome: '25 100 000', totalAssets: '245 100 000', totalEquity: '98 700 000' },
];

const MOCK_RATIOS = [
  { company: 'Volvo AB', year: 2023, opMargin: '12.0%', roe: '13.2%', taxBurden: '72.5%', interestBurden: '85.3%', assetTurnover: '0.53', eqMultiplier: '2.86', sgr: '8.4%', growthGap: '+3.8%' },
  { company: 'Ericsson AB', year: 2023, opMargin: '6.9%', roe: '8.2%', taxBurden: '70.3%', interestBurden: '88.1%', assetTurnover: '0.70', eqMultiplier: '2.43', sgr: '5.1%', growthGap: '-1.2%' },
  { company: 'H&M AB', year: 2022, opMargin: '7.0%', roe: '14.6%', taxBurden: '73.1%', interestBurden: '91.2%', assetTurnover: '1.12', eqMultiplier: '2.54', sgr: '9.8%', growthGap: '+2.1%' },
  { company: 'Sandvik AB', year: 2023, opMargin: '17.9%', roe: '17.7%', taxBurden: '74.2%', interestBurden: '89.7%', assetTurnover: '0.67', eqMultiplier: '2.00', sgr: '11.2%', growthGap: '-0.5%' },
  { company: 'Atlas Copco', year: 2022, opMargin: '23.3%', roe: '25.4%', taxBurden: '75.1%', interestBurden: '92.4%', assetTurnover: '0.59', eqMultiplier: '2.48', sgr: '16.3%', growthGap: '+4.2%' },
];

function GrowthGap({ value }: { value: string }) {
  const isPositive = value.startsWith('+');
  return (
    <span className={`font-medium tabular-nums ${isPositive ? 'text-warning' : 'text-primary'}`}>
      {value}
    </span>
  );
}

export function DataPreview() {
  const totalRows = 480;

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle className="text-base">Data Preview</CardTitle>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="financial">
          <TabsList className="w-full">
            <TabsTrigger value="financial" className="flex-1">Financial Data</TabsTrigger>
            <TabsTrigger value="ratios" className="flex-1">Key Ratios</TabsTrigger>
            <TabsTrigger value="summary" className="flex-1">Summary</TabsTrigger>
          </TabsList>

          <TabsContent value="financial">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Company</TableHead>
                    <TableHead className="text-xs">Year</TableHead>
                    <TableHead className="text-xs text-right">Revenue</TableHead>
                    <TableHead className="text-xs text-right">Op. Income</TableHead>
                    <TableHead className="text-xs text-right">Net Income</TableHead>
                    <TableHead className="text-xs text-right">Total Assets</TableHead>
                    <TableHead className="text-xs text-right">Total Equity</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {MOCK_FINANCIAL.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-xs font-medium">{r.company}</TableCell>
                      <TableCell className="text-xs tabular-nums">{r.year}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.revenue}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.opIncome}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.netIncome}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.totalAssets}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.totalEquity}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground mt-3 text-center">Showing 5 of {totalRows} rows</p>
          </TabsContent>

          <TabsContent value="ratios">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Company</TableHead>
                    <TableHead className="text-xs">Year</TableHead>
                    <TableHead className="text-xs text-right">Op. Margin</TableHead>
                    <TableHead className="text-xs text-right">ROE</TableHead>
                    <TableHead className="text-xs text-right">Tax Burden</TableHead>
                    <TableHead className="text-xs text-right">Asset Turn.</TableHead>
                    <TableHead className="text-xs text-right">Eq. Mult.</TableHead>
                    <TableHead className="text-xs text-right">SGR</TableHead>
                    <TableHead className="text-xs text-right">
                      <div className="flex items-center gap-1 justify-end">
                        Growth Gap
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Info className="w-3 h-3 text-muted-foreground" />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-[220px] text-xs">
                            Actual revenue growth minus sustainable growth rate. Positive = outgrowing internal financing capacity.
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {MOCK_RATIOS.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-xs font-medium">{r.company}</TableCell>
                      <TableCell className="text-xs tabular-nums">{r.year}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.opMargin}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.roe}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.taxBurden}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.assetTurnover}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.eqMultiplier}</TableCell>
                      <TableCell className="text-xs text-right tabular-nums">{r.sgr}</TableCell>
                      <TableCell className="text-xs text-right"><GrowthGap value={r.growthGap} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground mt-3 text-center">Showing 5 of {totalRows} rows</p>
          </TabsContent>

          <TabsContent value="summary">
            <div className="space-y-4 py-2">
              <div>
                <h4 className="text-sm font-medium mb-2">Sector Breakdown</h4>
                <div className="space-y-1.5">
                  {[
                    { sector: 'Manufacturing', count: 45 },
                    { sector: 'Technology', count: 32 },
                    { sector: 'Finance', count: 28 },
                    { sector: 'Retail', count: 15 },
                  ].map((s) => (
                    <div key={s.sector} className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground w-24">{s.sector}</span>
                      <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                        <div className="h-full bg-primary rounded-full" style={{ width: `${(s.count / 45) * 100}%` }} />
                      </div>
                      <span className="text-xs tabular-nums font-medium w-6 text-right">{s.count}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-muted/50 p-3">
                  <p className="text-lg font-bold text-foreground tabular-nums">4.0</p>
                  <p className="text-xs text-muted-foreground">Avg years per company</p>
                </div>
                <div className="rounded-lg bg-muted/50 p-3">
                  <p className="text-lg font-bold text-foreground tabular-nums">94.2%</p>
                  <p className="text-xs text-muted-foreground">Avg confidence score</p>
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
