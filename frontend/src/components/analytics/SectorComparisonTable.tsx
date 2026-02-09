import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Info, ArrowUpDown } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { abbreviateNumber, formatPct } from '@/lib/formatters';
import type { SectorAggregate } from '@/stores/useAnalyticsStore';
import { cn } from '@/lib/utils';

interface Props {
  data: SectorAggregate[];
  allMetrics: { revenue: number | null; opMargin: number | null; roe: number | null; eqRatio: number | null; assetTurnover: number | null; sgr: number | null; growthGap: number | null };
}

type SortKey = 'sectorLabel' | 'count' | 'medianRevenue' | 'medianOpMargin' | 'medianRoe' | 'medianEqRatio' | 'medianAssetTurnover' | 'medianSgr' | 'medianGrowthGap';

const COLS: { key: SortKey; label: string; format: (v: any) => string }[] = [
  { key: 'sectorLabel', label: 'Sector', format: (v) => v },
  { key: 'count', label: 'N Companies', format: (v) => String(v) },
  { key: 'medianRevenue', label: 'Med. Revenue', format: (v) => v != null ? `${abbreviateNumber(v)} SEK` : '—' },
  { key: 'medianOpMargin', label: 'Med. Op. Margin', format: (v) => formatPct(v) },
  { key: 'medianRoe', label: 'Med. ROE', format: (v) => formatPct(v) },
  { key: 'medianEqRatio', label: 'Med. Eq. Ratio', format: (v) => formatPct(v) },
  { key: 'medianAssetTurnover', label: 'Med. Asset Turn.', format: (v) => v != null ? v.toFixed(2) : '—' },
  { key: 'medianSgr', label: 'Med. SGR', format: (v) => formatPct(v) },
  { key: 'medianGrowthGap', label: 'Med. Growth Gap', format: (v) => formatPct(v) },
];

export function SectorComparisonTable({ data, allMetrics }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('sectorLabel');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  const sorted = [...data].sort((a, b) => {
    const av = a[sortKey] ?? -Infinity;
    const bv = b[sortKey] ?? -Infinity;
    if (typeof av === 'string') return sortDir === 'asc' ? (av as string).localeCompare(bv as string) : (bv as string).localeCompare(av as string);
    return sortDir === 'asc' ? (av as number) - (bv as number) : (bv as number) - (av as number);
  });

  // Find min/max per numeric column for conditional formatting
  const numericCols = COLS.filter((c) => c.key !== 'sectorLabel' && c.key !== 'count');
  const extremes: Record<string, { min: number; max: number }> = {};
  numericCols.forEach((col) => {
    const vals = data.map((d) => d[col.key] as number | null).filter((v): v is number => v != null);
    if (vals.length > 1) {
      extremes[col.key] = { min: Math.min(...vals), max: Math.max(...vals) };
    }
  });

  const getCellClass = (key: string, val: number | null) => {
    if (val == null || !extremes[key]) return '';
    if (val === extremes[key].max) return 'bg-success/10';
    if (val === extremes[key].min) return 'bg-destructive/10';
    return '';
  };

  const totalCount = data.reduce((s, d) => s + d.count, 0);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Sector Comparison</CardTitle>
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Compares median key metrics across sectors. Green = highest, red = lowest in each column.
            </TooltipContent>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {COLS.map((col) => (
                <TableHead
                  key={col.key}
                  className="cursor-pointer select-none whitespace-nowrap"
                  onClick={() => handleSort(col.key)}
                >
                  <span className="flex items-center gap-1">
                    {col.label}
                    <ArrowUpDown className="w-3 h-3" />
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((row) => (
              <TableRow key={row.sector}>
                {COLS.map((col) => (
                  <TableCell
                    key={col.key}
                    className={cn('whitespace-nowrap', col.key !== 'sectorLabel' && col.key !== 'count' && getCellClass(col.key, row[col.key] as number | null))}
                  >
                    {col.format(row[col.key])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {/* Total row */}
            <TableRow className="font-semibold border-t-2">
              <TableCell>All Sectors</TableCell>
              <TableCell>{totalCount}</TableCell>
              <TableCell>{allMetrics.revenue != null ? `${abbreviateNumber(allMetrics.revenue)} SEK` : '—'}</TableCell>
              <TableCell>{formatPct(allMetrics.opMargin)}</TableCell>
              <TableCell>{formatPct(allMetrics.roe)}</TableCell>
              <TableCell>{formatPct(allMetrics.eqRatio)}</TableCell>
              <TableCell>{allMetrics.assetTurnover != null ? allMetrics.assetTurnover.toFixed(2) : '—'}</TableCell>
              <TableCell>{formatPct(allMetrics.sgr)}</TableCell>
              <TableCell>{formatPct(allMetrics.growthGap)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
