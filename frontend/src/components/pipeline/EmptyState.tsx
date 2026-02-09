import { useAppStore } from '@/stores/useAppStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { usePDFStore } from '@/stores/usePDFStore';
import { Card, CardContent } from '@/components/ui/card';
import { Cpu, CheckCircle, XCircle } from 'lucide-react';

export function EmptyState() {
  const settings = useAppStore((s) => s.settings);
  const companies = useCompanyStore((s) => s.companies);
  const pdfs = usePDFStore((s) => s.pdfs);

  const checks = [
    {
      label: 'AI configured',
      ok: !!settings.claudeToken,
      detail: settings.claudeToken ? 'Token set' : 'Go to Settings to add your API token',
    },
    {
      label: `${companies.length} companies registered`,
      ok: companies.length > 0,
      detail: companies.length === 0 ? 'Register companies in Step 2' : undefined,
    },
    {
      label: `${pdfs.length} PDFs uploaded`,
      ok: pdfs.length > 0,
      detail: pdfs.length === 0 ? 'Upload PDFs in Step 3' : undefined,
    },
  ];

  return (
    <Card className="max-w-md mx-auto">
      <CardContent className="pt-8 pb-8 text-center space-y-5">
        <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/10 mx-auto">
          <Cpu className="w-7 h-7 text-primary" />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-foreground">Ready to extract financial data</h3>
          <p className="text-sm text-muted-foreground mt-1">
            PDForce will process your uploaded PDFs, extract financial data from each annual report, and verify results using AI.
          </p>
        </div>

        <div className="space-y-2 text-left">
          {checks.map((check) => (
            <div key={check.label} className="flex items-start gap-2 text-sm">
              {check.ok ? (
                <CheckCircle className="w-4 h-4 text-success shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
              )}
              <div>
                <span className={check.ok ? 'text-foreground' : 'text-muted-foreground'}>{check.label}</span>
                {check.detail && !check.ok && (
                  <p className="text-xs text-muted-foreground">{check.detail}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
