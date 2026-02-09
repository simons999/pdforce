import { useMemo, useState } from 'react';
import { Coins } from 'lucide-react';
import { useFundingStore } from '@/stores/useFundingStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { FundingTimelineChart } from '@/components/funding-timeline/FundingTimelineChart';
import { DaysBetweenRoundsChart } from '@/components/funding-timeline/DaysBetweenRoundsChart';
import { FundingProgressionChart } from '@/components/funding-timeline/FundingProgressionChart';
import { PerformanceVsSpeedScatter } from '@/components/funding-timeline/PerformanceVsSpeedScatter';
import { FundingSummaryTable } from '@/components/funding-timeline/FundingSummaryTable';

export default function FundingTimelinePage() {
  const allRounds = useFundingStore((s) => s.rounds);
  const companies = useCompanyStore((s) => s.companies);
  const sectors = useSectorStore((s) => s.sectors);

  const [selectedSectors, setSelectedSectors] = useState<string[]>(sectors.map((s) => s.id));
  const [roundTypeFilter, setRoundTypeFilter] = useState('all');
  const [yearFrom, setYearFrom] = useState(2015);
  const [yearTo, setYearTo] = useState(2025);
  const [minRounds, setMinRounds] = useState(1);

  const toggleSector = (id: string) => {
    setSelectedSectors((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  // Filter companies by sector and min rounds
  const filteredCompanies = useMemo(() => {
    return companies.filter((c) => {
      if (!selectedSectors.includes(c.sector)) return false;
      const roundCount = allRounds.filter((r) => r.company_id === c.id).length;
      return roundCount >= minRounds;
    });
  }, [companies, selectedSectors, allRounds, minRounds]);

  // Filter rounds
  const filteredRounds = useMemo(() => {
    const companyIds = new Set(filteredCompanies.map((c) => c.id));
    return allRounds.filter((r) => {
      if (!companyIds.has(r.company_id)) return false;
      const year = new Date(r.date).getFullYear();
      if (year < yearFrom || year > yearTo) return false;
      if (roundTypeFilter !== 'all' && r.round_type !== roundTypeFilter) return false;
      return true;
    });
  }, [allRounds, filteredCompanies, yearFrom, yearTo, roundTypeFilter]);

  if (allRounds.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center">
        <Coins className="w-16 h-16 text-muted-foreground/30 mb-4" />
        <h2 className="text-xl font-semibold mb-2">No Funding Data Yet</h2>
        <p className="text-muted-foreground max-w-md">
          Add funding rounds in the Funding Rounds page to see timeline visualizations and analytics here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Funding Timeline</h1>
        <p className="text-muted-foreground mt-1">Visualize funding progression across companies and time</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-4 p-4 bg-card rounded-lg border">
        {/* Sector checkboxes */}
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Sectors</Label>
          <div className="flex flex-wrap gap-3">
            {sectors.map((s) => (
              <label key={s.id} className="flex items-center gap-1.5 text-sm cursor-pointer">
                <Checkbox checked={selectedSectors.includes(s.id)} onCheckedChange={() => toggleSector(s.id)} />
                <span>{s.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Round type */}
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Round Type</Label>
          <Select value={roundTypeFilter} onValueChange={setRoundTypeFilter}>
            <SelectTrigger className="w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Rounds</SelectItem>
              <SelectItem value="Seed">Seed only</SelectItem>
              <SelectItem value="Series A">Series A only</SelectItem>
              <SelectItem value="Series B">Series B only</SelectItem>
              <SelectItem value="Series C">Series C only</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Year range */}
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Years</Label>
          <div className="flex items-center gap-2 text-sm">
            <Select value={String(yearFrom)} onValueChange={(v) => setYearFrom(Number(v))}>
              <SelectTrigger className="w-[80px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 16 }, (_, i) => 2010 + i).map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-muted-foreground">to</span>
            <Select value={String(yearTo)} onValueChange={(v) => setYearTo(Number(v))}>
              <SelectTrigger className="w-[80px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 16 }, (_, i) => 2010 + i).map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Min rounds */}
        <div className="space-y-1.5 w-[180px]">
          <Label className="text-xs font-medium">Min Rounds: {minRounds}</Label>
          <Slider min={1} max={5} step={1} value={[minRounds]} onValueChange={([v]) => setMinRounds(v)} />
        </div>

        <Badge variant="secondary" className="h-8">
          Showing {filteredCompanies.length} companies
        </Badge>
      </div>

      {/* Viz 1: Timeline */}
      <FundingTimelineChart rounds={filteredRounds} companies={filteredCompanies} />

      {/* Viz 2: Side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <DaysBetweenRoundsChart rounds={filteredRounds} companies={filteredCompanies} />
        <FundingProgressionChart rounds={filteredRounds} companies={filteredCompanies} />
      </div>

      {/* Viz 3: Scatter */}
      <PerformanceVsSpeedScatter rounds={filteredRounds} companies={filteredCompanies} />

      {/* Summary table */}
      <FundingSummaryTable rounds={filteredRounds} companies={filteredCompanies} />
    </div>
  );
}
