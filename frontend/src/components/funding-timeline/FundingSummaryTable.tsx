import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useSectorStore } from '@/stores/useSectorStore';
import { FundingRound } from '@/stores/useFundingStore';
import { Company } from '@/stores/useCompanyStore';
import { abbreviateNumber } from '@/lib/formatters';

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

function mean(arr: number[]): number | null {
  if (!arr.length) return null;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

export function FundingSummaryTable({ rounds, companies }: Props) {
  const { sectors } = useSectorStore();

  const rows = useMemo(() => {
    return sectors.map((sector) => {
      const sectorCompanies = companies.filter((c) => c.sector === sector.id);
      const sectorCompanyIds = new Set(sectorCompanies.map((c) => c.id));
      const sectorRounds = rounds.filter((r) => sectorCompanyIds.has(r.company_id));
      const companiesWithRounds = new Set(sectorRounds.map((r) => r.company_id)).size;

      if (companiesWithRounds === 0) return null;

      const roundCounts = sectorCompanies
        .map((c) => sectorRounds.filter((r) => r.company_id === c.id).length)
        .filter((n) => n > 0);

      const daysBetween = sectorRounds
        .filter((r) => r.days_since_previous != null)
        .map((r) => r.days_since_previous!);

      const seedAmounts = sectorRounds.filter((r) => r.round_type === 'Seed').map((r) => r.amount_sek);
      const seriesAAmounts = sectorRounds.filter((r) => r.round_type === 'Series A').map((r) => r.amount_sek);

      const totalsByCo = sectorCompanies.map((c) => {
        const total = sectorRounds.filter((r) => r.company_id === c.id).reduce((s, r) => s + r.amount_sek, 0);
        return total > 0 ? total : null;
      }).filter((v): v is number => v != null);

      return {
        sector: sector.label,
        companies: companiesWithRounds,
        avgRounds: mean(roundCounts)?.toFixed(1) ?? '—',
        medianDays: daysBetween.length ? Math.round(median(daysBetween)!) : '—',
        medianSeed: median(seedAmounts),
        medianSeriesA: median(seriesAAmounts),
        medianTotal: median(totalsByCo),
      };
    }).filter(Boolean);
  }, [rounds, companies, sectors]);

  if (rows.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Funding Summary by Sector</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sector</TableHead>
                <TableHead className="text-right">Companies</TableHead>
                <TableHead className="text-right">Avg Rounds</TableHead>
                <TableHead className="text-right">Median Days Between</TableHead>
                <TableHead className="text-right">Median Seed</TableHead>
                <TableHead className="text-right">Median Series A</TableHead>
                <TableHead className="text-right">Median Total Raised</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => row && (
                <TableRow key={row.sector}>
                  <TableCell className="font-medium">{row.sector}</TableCell>
                  <TableCell className="text-right">{row.companies}</TableCell>
                  <TableCell className="text-right">{row.avgRounds}</TableCell>
                  <TableCell className="text-right">{row.medianDays}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{row.medianSeed ? abbreviateNumber(row.medianSeed) : '—'}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{row.medianSeriesA ? abbreviateNumber(row.medianSeriesA) : '—'}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{row.medianTotal ? abbreviateNumber(row.medianTotal) : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
