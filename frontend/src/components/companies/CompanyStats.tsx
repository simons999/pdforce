import { useMemo } from 'react';
import { useSectorStore } from '@/stores/useSectorStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { Card, CardContent } from '@/components/ui/card';

export function CompanyStats() {
  const companies = useCompanyStore((s) => s.companies);
  const { sectors } = useSectorStore();
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    companies.forEach((co) => { c[co.sector] = (c[co.sector] || 0) + 1; });
    return c;
  }, [companies]);

  const stats = [
    { label: 'Total Companies', value: companies.length, color: undefined },
    ...sectors.map((s) => ({
      label: s.label,
      value: counts[s.id] || 0,
      color: s.color,
    })),
  ];

  return (
    <div className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-${Math.min(stats.length, 6)} gap-3`}>
      {stats.map((s, i) => (
        <Card key={s.label} className="shadow-none">
          <CardContent className="px-4 py-3">
            <div className="flex items-center gap-1.5">
              {s.color && (
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: `hsl(${s.color})` }} />
              )}
              <p className="text-xs text-muted-foreground truncate">{s.label}</p>
            </div>
            <p className="text-xl font-semibold text-foreground">{s.value}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
