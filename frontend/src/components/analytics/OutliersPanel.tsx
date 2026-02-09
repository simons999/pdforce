import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, Info } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatPct } from '@/lib/formatters';
import { useSectorStore } from '@/stores/useSectorStore';
import type { CompanyYearMetrics } from '@/stores/useAnalyticsStore';

interface Props {
  data: CompanyYearMetrics[];
}

interface Outlier {
  companyId: string;
  companyName: string;
  sector: string;
  year: number;
  metric: string;
  value: string;
}

export function OutliersPanel({ data }: Props) {
  const navigate = useNavigate();
  const getSectorLabel = useSectorStore((s) => s.getSectorLabel);

  const outliers: Outlier[] = [];

  data.forEach((m) => {
    if (m.totalEquity != null && m.totalEquity < 0) {
      outliers.push({ companyId: m.companyId, companyName: m.companyName, sector: m.sector, year: m.year, metric: 'Negative Equity', value: `${(m.totalEquity / 1_000_000).toFixed(1)}M SEK` });
    }
    if (m.growthGap != null && m.growthGap > 1) {
      outliers.push({ companyId: m.companyId, companyName: m.companyName, sector: m.sector, year: m.year, metric: 'Growth Gap > 100%', value: formatPct(m.growthGap) });
    }
    if (m.opMargin != null && m.opMargin < -1) {
      outliers.push({ companyId: m.companyId, companyName: m.companyName, sector: m.sector, year: m.year, metric: 'Op. Margin < -100%', value: formatPct(m.opMargin) });
    }
  });

  // ROE sign flips
  const byCompany: Record<string, CompanyYearMetrics[]> = {};
  data.forEach((m) => {
    if (!byCompany[m.companyId]) byCompany[m.companyId] = [];
    byCompany[m.companyId].push(m);
  });
  Object.values(byCompany).forEach((years) => {
    years.sort((a, b) => a.year - b.year);
    for (let i = 1; i < years.length; i++) {
      const prev = years[i - 1].roe;
      const curr = years[i].roe;
      if (prev != null && curr != null && ((prev > 0 && curr < 0) || (prev < 0 && curr > 0))) {
        outliers.push({
          companyId: years[i].companyId,
          companyName: years[i].companyName,
          sector: years[i].sector,
          year: years[i].year,
          metric: 'ROE Sign Flip',
          value: `${formatPct(prev)} → ${formatPct(curr)}`,
        });
      }
    }
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">Outliers & Flags</CardTitle>
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Data points that may need manual review: negative equity, extreme growth gaps, ROE sign changes, very negative margins.
            </TooltipContent>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="divide-y max-h-[400px] overflow-y-auto">
          {outliers.slice(0, 20).map((o, i) => (
            <button
              key={i}
              onClick={() => navigate(`/companies/${o.companyId}`)}
              className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-muted/50 transition-colors"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" />
              <div className="flex-1 min-w-0">
                <span className="font-medium truncate block">{o.companyName}</span>
                <span className="text-xs text-muted-foreground">{o.year} · {getSectorLabel(o.sector)}</span>
              </div>
              <div className="text-right shrink-0">
                <Badge variant="outline" className="text-xs">{o.metric}</Badge>
                <p className="text-xs font-mono mt-0.5">{o.value}</p>
              </div>
            </button>
          ))}
          {outliers.length === 0 && (
            <p className="px-4 py-6 text-sm text-muted-foreground text-center">No outliers detected</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
