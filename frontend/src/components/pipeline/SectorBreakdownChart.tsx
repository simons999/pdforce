import { useMemo } from 'react';
import { usePipelineStore } from '@/stores/usePipelineStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function SectorBreakdownChart() {
  const companies = usePipelineStore((s) => s.companies);
  const allCompanies = useCompanyStore((s) => s.companies);
  const { getSectorLabel, getSectorColor } = useSectorStore();

  const sectorData = useMemo(() => {
    const map: Record<string, { sector: string; passed: number; failed: number; review: number }> = {};

    companies.forEach((pc) => {
      const company = allCompanies.find((c) => c.id === pc.company_id);
      const sector = company?.sector || 'unknown';
      if (!map[sector]) map[sector] = { sector, passed: 0, failed: 0, review: 0 };
      map[sector].passed += pc.passed;
      map[sector].failed += pc.failed;
      map[sector].review += pc.review;
    });

    return Object.values(map).sort((a, b) => {
      const totalA = a.passed + a.failed + a.review;
      const totalB = b.passed + b.failed + b.review;
      return totalB - totalA;
    });
  }, [companies, allCompanies]);

  if (sectorData.length === 0) return null;

  const maxTotal = Math.max(...sectorData.map((s) => s.passed + s.failed + s.review), 1);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Results by Sector</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {sectorData.map((s) => {
          const total = s.passed + s.failed + s.review;
          const pPct = total > 0 ? (s.passed / total) * 100 : 0;
          const fPct = total > 0 ? (s.failed / total) * 100 : 0;
          const rPct = total > 0 ? (s.review / total) * 100 : 0;
          const barWidth = (total / maxTotal) * 100;
          const sectorColor = getSectorColor(s.sector);

          return (
            <div key={s.sector} className="space-y-1">
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: `hsl(${sectorColor})` }}
                  />
                  {getSectorLabel(s.sector)}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {s.passed}P / {s.failed}F / {s.review}R ({total})
                </span>
              </div>
              <div className="h-5 bg-secondary rounded-full overflow-hidden" style={{ width: `${barWidth}%`, minWidth: '40px' }}>
                <div className="flex h-full">
                  {pPct > 0 && <div className="bg-success transition-all" style={{ width: `${pPct}%` }} />}
                  {fPct > 0 && <div className="bg-destructive transition-all" style={{ width: `${fPct}%` }} />}
                  {rPct > 0 && <div className="bg-warning transition-all" style={{ width: `${rPct}%` }} />}
                </div>
              </div>
            </div>
          );
        })}

        <div className="flex items-center gap-4 text-xs text-muted-foreground pt-2 border-t border-border">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-success" /> Passed</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-destructive" /> Failed</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-warning" /> Review</span>
        </div>
      </CardContent>
    </Card>
  );
}
