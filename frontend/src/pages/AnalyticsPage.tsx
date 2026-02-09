import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { computeAllMetrics, computeSectorAggregates, CompanyYearMetrics } from '@/stores/useAnalyticsStore';
import { AnalyticsFilters } from '@/components/analytics/AnalyticsFilters';
import { DuPontChart } from '@/components/analytics/DuPontChart';
import { ROEDistribution } from '@/components/analytics/ROEDistribution';
import { GrowthGapScatter } from '@/components/analytics/GrowthGapScatter';
import { OpMarginTrend } from '@/components/analytics/OpMarginTrend';
import { SectorComparisonTable } from '@/components/analytics/SectorComparisonTable';
import { TopPerformers } from '@/components/analytics/TopPerformers';
import { OutliersPanel } from '@/components/analytics/OutliersPanel';

function medianOf(arr: (number | null)[]): number | null {
  const vals = arr.filter((v): v is number => v != null);
  if (!vals.length) return null;
  const s = [...vals].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export default function AnalyticsPage() {
  const companies = useCompanyStore((s) => s.companies);
  const sectors = useSectorStore((s) => s.sectors);

  const [selectedSectors, setSelectedSectors] = useState<string[]>(sectors.map((s) => s.id));
  const [yearFrom, setYearFrom] = useState(2018);
  const [yearTo, setYearTo] = useState(2023);

  // Compute all metrics once
  const allMetrics = useMemo(() => computeAllMetrics(), [companies]);

  // Apply filters
  const filtered = useMemo(() => {
    return allMetrics.filter(
      (m) => selectedSectors.includes(m.sector) && m.year >= yearFrom && m.year <= yearTo
    );
  }, [allMetrics, selectedSectors, yearFrom, yearTo]);

  const sectorAggregates = useMemo(() => computeSectorAggregates(filtered), [filtered]);

  const uniqueCompanies = useMemo(() => new Set(filtered.map((m) => m.companyId)).size, [filtered]);

  const allMedians = useMemo(() => ({
    revenue: medianOf(filtered.map((m) => m.revenue)),
    opMargin: medianOf(filtered.map((m) => m.opMargin)),
    roe: medianOf(filtered.map((m) => m.roe)),
    eqRatio: medianOf(filtered.map((m) => m.eqRatio)),
    assetTurnover: medianOf(filtered.map((m) => m.assetTurnover)),
    sgr: medianOf(filtered.map((m) => m.sgr)),
    growthGap: medianOf(filtered.map((m) => m.growthGap)),
  }), [filtered]);

  if (companies.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center">
        <BarChart3 className="w-16 h-16 text-muted-foreground/30 mb-4" />
        <h2 className="text-xl font-semibold mb-2">No financial data available yet</h2>
        <p className="text-muted-foreground max-w-md">
          Complete the extraction pipeline to see analytics here. Add companies in Step 2 and process their annual reports through the pipeline.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
        <p className="text-muted-foreground mt-1">Research-ready financial analysis across all companies and sectors</p>
      </div>

      <AnalyticsFilters
        selectedSectors={selectedSectors}
        onSectorsChange={setSelectedSectors}
        yearFrom={yearFrom}
        yearTo={yearTo}
        onYearFromChange={setYearFrom}
        onYearToChange={setYearTo}
        companyCount={uniqueCompanies}
        companyYearCount={filtered.length}
      />

      {/* Row 1: DuPont + ROE */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <DuPontChart data={sectorAggregates} />
        <ROEDistribution data={filtered} />
      </div>

      {/* Row 2: Growth Gap + Op Margin Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GrowthGapScatter data={filtered} />
        <OpMarginTrend data={filtered} />
      </div>

      {/* Row 3: Sector Comparison Table */}
      <SectorComparisonTable data={sectorAggregates} allMetrics={allMedians} />

      {/* Row 4: Top Performers + Outliers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TopPerformers data={filtered} />
        <OutliersPanel data={filtered} />
      </div>
    </div>
  );
}
