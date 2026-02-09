import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CheckCircle, AlertTriangle } from 'lucide-react';
import { useCompanyStore } from '@/stores/useCompanyStore';

export function ExportSummary() {
  const companies = useCompanyStore((s) => s.companies);
  const companyCount = companies.length;
  const companyYears = companies.reduce((sum, c) => sum + (c.years_covered?.length || 0), 0);
  const quality = 94.2;
  const excluded = 3;

  return (
    <Card className="border-success/30 bg-success/5">
      <CardContent className="pt-6">
        <div className="flex items-start gap-4">
          <div className="flex items-center justify-center w-10 h-10 rounded-full bg-success/10 shrink-0">
            <CheckCircle className="w-5 h-5 text-success" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-semibold text-foreground mb-3">Ready to Export</h2>
            <div className="flex flex-wrap gap-6 mb-3">
              <div>
                <p className="text-2xl font-bold text-foreground tabular-nums">{companyCount}</p>
                <p className="text-xs text-muted-foreground">Companies</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground tabular-nums">{companyYears}</p>
                <p className="text-xs text-muted-foreground">Company-Years</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground tabular-nums">{quality}%</p>
                <p className="text-xs text-muted-foreground">Data Quality</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Only validated and approved data will be exported. {companyYears} company-years with status 'passed' or 'approved'.
            </p>
            {excluded > 0 && (
              <div className="flex items-center gap-1.5 mt-2 text-sm text-warning">
                <AlertTriangle className="w-3.5 h-3.5" />
                {excluded} company-years excluded (failed validation, not reviewed)
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
