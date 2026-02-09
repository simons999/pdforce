import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { usePDFStore } from '@/stores/usePDFStore';

const EXPECTED_YEARS = [2019, 2020, 2021, 2022, 2023];

export function CompletenessDashboard() {
  const { companies } = useCompanyStore();
  const { getCompanyYears } = usePDFStore();
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  const companiesWithStatus = companies.map((c) => {
    const years = getCompanyYears(c.id);
    const missing = EXPECTED_YEARS.filter((y) => !years.includes(y));
    return { ...c, coveredYears: years, missingYears: missing, isComplete: missing.length === 0 };
  });

  const sorted = [...companiesWithStatus].sort((a, b) => b.missingYears.length - a.missingYears.length);
  const displayed = onlyIncomplete ? sorted.filter((c) => !c.isComplete) : sorted;

  if (companies.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">Completeness Overview</h3>
        <div className="flex items-center gap-2">
          <Switch id="incomplete-toggle" checked={onlyIncomplete} onCheckedChange={setOnlyIncomplete} />
          <Label htmlFor="incomplete-toggle" className="text-xs text-muted-foreground cursor-pointer">
            Show only incomplete
          </Label>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {displayed.map((c) => (
          <div key={c.id} className="flex items-center gap-3 p-3 rounded-lg border bg-card">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate text-foreground">{c.name}</p>
            </div>
            <div className="flex gap-1">
              {EXPECTED_YEARS.map((y) => (
                <span
                  key={y}
                  className={`w-2.5 h-2.5 rounded-full ${
                    c.coveredYears.includes(y)
                      ? 'bg-success'
                      : 'bg-destructive/60'
                  }`}
                  title={`${y}: ${c.coveredYears.includes(y) ? 'Has PDF' : 'Missing'}`}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-success" /> Has PDF</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-destructive/60" /> Missing</span>
        <span>Years: {EXPECTED_YEARS.join(', ')}</span>
      </div>
    </div>
  );
}
