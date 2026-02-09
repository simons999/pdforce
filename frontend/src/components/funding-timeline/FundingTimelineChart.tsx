import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useSectorStore } from '@/stores/useSectorStore';
import { FundingRound } from '@/stores/useFundingStore';
import { Company } from '@/stores/useCompanyStore';
import { abbreviateNumber } from '@/lib/formatters';
import { useNavigate } from 'react-router-dom';

const ROUND_COLORS: Record<string, string> = {
  'Pre-seed': 'hsl(220, 9%, 70%)',
  'Seed': 'hsl(200, 60%, 60%)',
  'Angel': 'hsl(200, 40%, 65%)',
  'Series A': 'hsl(226, 70%, 55%)',
  'Series B': 'hsl(250, 60%, 55%)',
  'Series C': 'hsl(270, 55%, 50%)',
  'Series D+': 'hsl(280, 60%, 40%)',
  'Bridge': 'hsl(38, 80%, 55%)',
  'Convertible Note': 'hsl(160, 50%, 50%)',
  'Grant': 'hsl(142, 60%, 50%)',
  'Debt': 'hsl(0, 50%, 55%)',
  'Other': 'hsl(220, 9%, 55%)',
};

interface Props {
  rounds: FundingRound[];
  companies: Company[];
}

interface CompanyRow {
  company: Company;
  rounds: FundingRound[];
}

export function FundingTimelineChart({ rounds, companies }: Props) {
  const { getSectorLabel, getSectorColor } = useSectorStore();
  const navigate = useNavigate();
  const [hoveredRound, setHoveredRound] = useState<string | null>(null);

  const { rows, minDate, maxDate, sectorGroups, maxAmount } = useMemo(() => {
    const companiesWithRounds: CompanyRow[] = companies
      .map((c) => ({ company: c, rounds: rounds.filter((r) => r.company_id === c.id).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()) }))
      .filter((r) => r.rounds.length > 0);

    const allDates = rounds.map((r) => new Date(r.date).getTime());
    const min = allDates.length ? Math.min(...allDates) : Date.now();
    const max = allDates.length ? Math.max(...allDates) : Date.now();
    const pad = (max - min) * 0.05 || 86400000 * 30;

    // Group by sector then sort
    const grouped: Record<string, CompanyRow[]> = {};
    companiesWithRounds.forEach((cr) => {
      if (!grouped[cr.company.sector]) grouped[cr.company.sector] = [];
      grouped[cr.company.sector].push(cr);
    });
    Object.values(grouped).forEach((arr) => arr.sort((a, b) => new Date(a.rounds[0].date).getTime() - new Date(b.rounds[0].date).getTime()));

    const sortedRows: CompanyRow[] = [];
    const sectorGroupsList: { sector: string; label: string; startIdx: number; count: number }[] = [];
    Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)).forEach(([sector, rows]) => {
      sectorGroupsList.push({ sector, label: getSectorLabel(sector), startIdx: sortedRows.length, count: rows.length });
      sortedRows.push(...rows);
    });

    const amounts = rounds.map((r) => r.amount_sek);
    const mxAmt = Math.max(...amounts, 1);

    return { rows: sortedRows, minDate: min - pad, maxDate: max + pad, sectorGroups: sectorGroupsList, maxAmount: mxAmt };
  }, [rounds, companies, getSectorLabel]);

  if (rows.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Funding Timeline</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm">No funding rounds tracked yet. Add funding data in the Funding Rounds page.</p>
        </CardContent>
      </Card>
    );
  }

  const totalRange = maxDate - minDate;
  const getX = (date: string) => ((new Date(date).getTime() - minDate) / totalRange) * 100;
  const getRadius = (amount: number) => Math.max(5, Math.min(18, 5 + (Math.log(amount + 1) / Math.log(maxAmount + 1)) * 13));

  const rowHeight = 36;
  const headerHeight = 30;
  const chartHeight = rows.length * rowHeight + headerHeight;

  // Generate year ticks
  const startYear = new Date(minDate).getFullYear();
  const endYear = new Date(maxDate).getFullYear();
  const yearTicks: number[] = [];
  for (let y = startYear; y <= endYear; y++) yearTicks.push(y);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Funding Timeline</CardTitle>
        <CardDescription>All tracked funding rounds across companies, grouped by sector</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex gap-3 flex-wrap mb-4">
          {Object.entries(ROUND_COLORS).slice(0, 7).map(([type, color]) => (
            <div key={type} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
              {type}
            </div>
          ))}
        </div>
        <div className="overflow-x-auto">
          <div style={{ minWidth: 700 }}>
            <svg width="100%" viewBox={`0 0 1000 ${chartHeight}`} className="block">
              {/* Year grid lines */}
              {yearTicks.map((y) => {
                const x = ((new Date(`${y}-01-01`).getTime() - minDate) / totalRange) * 860 + 140;
                if (x < 140 || x > 1000) return null;
                return (
                  <g key={y}>
                    <line x1={x} y1={0} x2={x} y2={chartHeight} stroke="hsl(var(--border))" strokeWidth={0.5} />
                    <text x={x} y={headerHeight - 8} textAnchor="middle" fill="hsl(var(--muted-foreground))" fontSize={11}>{y}</text>
                  </g>
                );
              })}

              {/* Sector group backgrounds */}
              {sectorGroups.map((sg, i) => (
                <g key={sg.sector}>
                  {i % 2 === 0 && (
                    <rect x={0} y={headerHeight + sg.startIdx * rowHeight} width={1000} height={sg.count * rowHeight} fill="hsl(var(--muted))" opacity={0.3} />
                  )}
                  <text x={4} y={headerHeight + sg.startIdx * rowHeight + (sg.count * rowHeight) / 2 + 4} fontSize={10} fill={`hsl(${getSectorColor(sg.sector)})`} fontWeight={600}>{sg.label}</text>
                </g>
              ))}

              {/* Company rows */}
              <TooltipProvider>
                {rows.map((cr, rowIdx) => {
                  const y = headerHeight + rowIdx * rowHeight + rowHeight / 2;
                  const sortedRounds = cr.rounds;
                  return (
                    <g key={cr.company.id}>
                      {/* Company name */}
                      <text x={50} y={y + 4} fontSize={10} fill="hsl(var(--foreground))" className="cursor-pointer" onClick={() => navigate(`/company/${cr.company.id}`)}>{cr.company.name.length > 12 ? cr.company.name.slice(0, 12) + '…' : cr.company.name}</text>

                      {/* Connecting line */}
                      {sortedRounds.length > 1 && (
                        <line
                          x1={getX(sortedRounds[0].date) / 100 * 860 + 140}
                          y1={y}
                          x2={getX(sortedRounds[sortedRounds.length - 1].date) / 100 * 860 + 140}
                          y2={y}
                          stroke="hsl(var(--border))"
                          strokeWidth={1.5}
                        />
                      )}

                      {/* Round dots */}
                      {sortedRounds.map((round) => {
                        const cx = getX(round.date) / 100 * 860 + 140;
                        const r = getRadius(round.amount_sek);
                        const color = ROUND_COLORS[round.round_type] || ROUND_COLORS['Other'];
                        const isHovered = hoveredRound === round.id;
                        return (
                          <g key={round.id}>
                            <circle
                              cx={cx}
                              cy={y}
                              r={isHovered ? r + 2 : r}
                              fill={color}
                              opacity={isHovered ? 1 : 0.85}
                              stroke={isHovered ? 'hsl(var(--foreground))' : 'none'}
                              strokeWidth={1.5}
                              className="cursor-pointer transition-all"
                              onMouseEnter={() => setHoveredRound(round.id)}
                              onMouseLeave={() => setHoveredRound(null)}
                              onClick={() => navigate(`/company/${cr.company.id}`)}
                            />
                            {isHovered && (
                              <foreignObject x={cx - 90} y={y - r - 55} width={180} height={50}>
                                <div className="bg-popover text-popover-foreground border rounded-md p-2 text-xs shadow-lg text-center">
                                  <div className="font-medium">{cr.company.name} — {round.round_type}</div>
                                  <div>{new Date(round.date).toLocaleDateString()} · {abbreviateNumber(round.amount_sek)} SEK</div>
                                  {round.lead_investor && <div className="text-muted-foreground">{round.lead_investor}</div>}
                                </div>
                              </foreignObject>
                            )}
                          </g>
                        );
                      })}
                    </g>
                  );
                })}
              </TooltipProvider>
            </svg>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
