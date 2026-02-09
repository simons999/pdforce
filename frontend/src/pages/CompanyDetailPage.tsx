import { useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useCompanyStore } from '@/stores/useCompanyStore';
import {
  useCompanyDetailStore,
  INCOME_STATEMENT_FIELDS,
  BALANCE_SHEET_FIELDS,
} from '@/stores/useCompanyDetailStore';
import { CompanyHeader } from '@/components/company-detail/CompanyHeader';
import { YearStatusBar } from '@/components/company-detail/YearStatusBar';
import { FinancialTable } from '@/components/company-detail/FinancialTable';
import { ValidationPanel } from '@/components/company-detail/ValidationPanel';
import { RatiosPanel } from '@/components/company-detail/RatiosPanel';
import { MultiYearOverview } from '@/components/company-detail/MultiYearOverview';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';

export default function CompanyDetailPage() {
  const { companyId } = useParams<{ companyId: string }>();
  const { companies } = useCompanyStore();
  const { getYearData, addBlankYear, getAllYears } = useCompanyDetailStore();
  const { toast } = useToast();

  const company = companies.find((c) => c.id === companyId);

  // Determine available years — from company.years_covered or mock a default set
  const availableYears = useMemo(() => {
    if (!company) return [];
    const years = company.years_covered.length > 0 ? [...company.years_covered] : [2020, 2021, 2022];
    // Initialize year data for each
    years.forEach((y) => {
      if (companyId) getYearData(companyId, y);
    });
    // Also include any manually added years
    const allStored = getAllYears(companyId!);
    const allYears = new Set([...years, ...allStored.map((d) => d.year)]);
    return [...allYears].sort();
  }, [company, companyId]);

  const [activeYear, setActiveYear] = useState<string>(() =>
    availableYears.length > 0 ? String(availableYears[availableYears.length - 1]) : ''
  );

  const [addYearValue, setAddYearValue] = useState('');

  if (!company || !companyId) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        Company not found
      </div>
    );
  }

  const currentYearData = getYearData(companyId, Number(activeYear));
  const allYearData = availableYears.map((y) => getYearData(companyId, y)!).filter(Boolean);
  const avgQuality = allYearData.length > 0
    ? Math.round(allYearData.filter((d) => d.quality != null).reduce((sum, d) => sum + (d.quality ?? 0), 0) / allYearData.filter((d) => d.quality != null).length) || null
    : null;

  // Previous year data for growth ratios
  const currentIdx = availableYears.indexOf(Number(activeYear));
  const prevYearData = currentIdx > 0 ? getYearData(companyId, availableYears[currentIdx - 1]) : null;

  const statusDot = (year: number) => {
    const yd = getYearData(companyId, year);
    if (!yd) return 'bg-muted-foreground/30';
    const map = { passed: 'bg-success', failed: 'bg-destructive', review: 'bg-warning', not_processed: 'bg-muted-foreground/30', manual: 'bg-blue-500' };
    return map[yd.status];
  };

  const handleAddYear = () => {
    const year = Number(addYearValue);
    if (!year || year < 1990 || year > 2030) {
      toast({ title: 'Invalid year', description: 'Enter a year between 1990 and 2030', variant: 'destructive' });
      return;
    }
    if (availableYears.includes(year)) {
      toast({ title: 'Year exists', description: 'This year already has data', variant: 'destructive' });
      return;
    }
    addBlankYear(companyId, year);
    setActiveYear(String(year));
    setAddYearValue('');
    toast({ title: 'Year added', description: `Blank entry created for ${year}` });
  };

  // Available years to add
  const possibleNewYears = Array.from({ length: 15 }, (_, i) => 2015 + i).filter((y) => !availableYears.includes(y));

  return (
    <div className="space-y-6 max-w-6xl">
      <CompanyHeader company={company} yearCount={availableYears.length} avgQuality={avgQuality} />

      {/* Year tabs */}
      <Tabs value={activeYear} onValueChange={setActiveYear}>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <TabsList className="overflow-x-auto max-w-full flex-wrap sm:flex-nowrap">
            {availableYears.map((y) => (
              <TabsTrigger key={y} value={String(y)} className="relative gap-1.5">
                <span className={`w-2 h-2 rounded-full ${statusDot(y)}`} />
                {y}
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="flex items-center gap-1">
            <Select value={addYearValue} onValueChange={setAddYearValue}>
              <SelectTrigger className="h-8 w-[100px] text-xs">
                <SelectValue placeholder="Year..." />
              </SelectTrigger>
              <SelectContent>
                {possibleNewYears.map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="h-8" onClick={handleAddYear} disabled={!addYearValue}>
              <Plus className="w-3.5 h-3.5 mr-1" />
              Add Year
            </Button>
          </div>
        </div>

        {availableYears.map((y) => (
          <TabsContent key={y} value={String(y)} className="space-y-6 mt-4">
            {currentYearData && Number(activeYear) === y && (
              <>
                <YearStatusBar yearData={currentYearData} />

                {currentYearData.status === 'manual' && (
                  <div className="bg-primary/5 border border-primary/20 rounded-lg px-4 py-3 text-sm text-primary">
                    Manually entering data for <strong>{company.name}</strong> — <strong>{y}</strong>
                  </div>
                )}

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                  <FinancialTable
                    title="Income Statement"
                    fields={INCOME_STATEMENT_FIELDS}
                    data={currentYearData.fields}
                    companyId={companyId}
                    year={y}
                  />
                  <FinancialTable
                    title="Balance Sheet"
                    fields={BALANCE_SHEET_FIELDS}
                    data={currentYearData.fields}
                    companyId={companyId}
                    year={y}
                  />
                </div>

                <ValidationPanel fields={currentYearData.fields} />
                <RatiosPanel
                  fields={currentYearData.fields}
                  prevFields={prevYearData?.fields ?? null}
                />
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <MultiYearOverview years={allYearData} />
    </div>
  );
}
