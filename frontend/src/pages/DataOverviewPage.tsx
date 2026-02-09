import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useCompanyDetailStore } from '@/stores/useCompanyDetailStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Grid3X3 } from 'lucide-react';

function qualityColor(q: number | null): string {
  if (q == null) return 'bg-muted';
  if (q > 90) return 'bg-emerald-600';
  if (q > 70) return 'bg-emerald-400';
  if (q > 50) return 'bg-yellow-400';
  return 'bg-destructive';
}

function qualityLabel(q: number | null): string {
  if (q == null) return 'No data';
  if (q > 90) return 'Excellent';
  if (q > 70) return 'Good';
  if (q > 50) return 'Fair';
  return 'Poor';
}

export default function DataOverviewPage() {
  const navigate = useNavigate();
  const { companies } = useCompanyStore();
  const { getYearData } = useCompanyDetailStore();
  const { getSectorLabel, getSectorColor, sectors } = useSectorStore();

  // Determine all years across all companies
  const allYears = useMemo(() => {
    const yearSet = new Set<number>();
    companies.forEach((c) => {
      const years = c.years_covered.length > 0 ? c.years_covered : [2020, 2021, 2022];
      years.forEach((y) => yearSet.add(y));
    });
    return [...yearSet].sort();
  }, [companies]);

  // Group companies by sector
  const groupedCompanies = useMemo(() => {
    const groups: Record<string, typeof companies> = {};
    // Sort by sector then name
    const sorted = [...companies].sort((a, b) => {
      if (a.sector !== b.sector) return a.sector.localeCompare(b.sector);
      return a.name.localeCompare(b.name);
    });
    sorted.forEach((c) => {
      if (!groups[c.sector]) groups[c.sector] = [];
      groups[c.sector].push(c);
    });
    return groups;
  }, [companies]);

  const sectorOrder = Object.keys(groupedCompanies);

  if (companies.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Data Overview</h2>
          <p className="text-sm text-muted-foreground mt-1">Bird's-eye view of your entire dataset.</p>
        </div>
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Grid3X3 className="w-12 h-12 text-muted-foreground/40 mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-1">No companies yet</h3>
          <p className="text-sm text-muted-foreground">Add companies in the Company Registry to see the heatmap.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-foreground">Data Overview</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Quality heatmap across all companies and fiscal years. Click any cell to drill down.
        </p>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span className="font-medium">Quality:</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-emerald-600" /> &gt;90%</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-emerald-400" /> 70–90%</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-yellow-400" /> 50–70%</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-destructive" /> &lt;50%</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-muted border border-border" /> No data</span>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {companies.length} companies × {allYears.length} years
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-4 min-w-[180px] sticky left-0 bg-card z-10">
                    Company
                  </th>
                  {allYears.map((y) => (
                    <th key={y} className="text-center text-xs font-medium text-muted-foreground pb-2 px-1 min-w-[48px]">
                      {y}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sectorOrder.map((sectorId) => {
                  const sectorCompanies = groupedCompanies[sectorId];
                  const sectorColor = getSectorColor(sectorId);
                  return (
                    <> 
                      {/* Sector header */}
                      <tr key={`sector-${sectorId}`}>
                        <td
                          colSpan={allYears.length + 1}
                          className="pt-3 pb-1.5"
                        >
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: `hsl(${sectorColor})` }}
                            />
                            {getSectorLabel(sectorId)}
                            <span className="font-normal">({sectorCompanies.length})</span>
                          </span>
                        </td>
                      </tr>

                      {/* Company rows */}
                      {sectorCompanies.map((company) => (
                        <tr key={company.id} className="group">
                          <td className="text-sm text-foreground pr-4 py-0.5 sticky left-0 bg-card z-10 truncate max-w-[200px]">
                            <button
                              onClick={() => navigate(`/companies/${company.id}`)}
                              className="hover:text-primary transition-colors text-left truncate"
                            >
                              {company.name}
                            </button>
                          </td>
                          {allYears.map((year) => {
                            const yd = getYearData(company.id, year);
                            const quality = yd?.quality ?? null;
                            const fieldCount = yd
                              ? Object.values(yd.fields).filter((f) => f.value != null).length
                              : 0;

                            return (
                              <td key={year} className="px-0.5 py-0.5">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <button
                                      onClick={() => navigate(`/companies/${company.id}`)}
                                      className={`w-full h-8 rounded-sm ${qualityColor(quality)} hover:ring-2 hover:ring-ring hover:ring-offset-1 transition-all cursor-pointer`}
                                    />
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="text-xs">
                                    <p className="font-medium">{company.name}</p>
                                    <p>Year: {year}</p>
                                    <p>Quality: {quality != null ? `${quality}% (${qualityLabel(quality)})` : 'No data'}</p>
                                    <p>Fields: {fieldCount} populated</p>
                                  </TooltipContent>
                                </Tooltip>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
