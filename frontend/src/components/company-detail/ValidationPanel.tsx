import { CheckCircle2, XCircle, AlertTriangle, RefreshCw } from 'lucide-react';
import { type FieldValue } from '@/stores/useCompanyDetailStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';

interface Props {
  fields: Record<string, FieldValue>;
}

interface VCheck {
  name: string;
  status: 'pass' | 'fail' | 'warn';
  detail: string;
}

function runValidation(fields: Record<string, FieldValue>): VCheck[] {
  const v = (k: string) => fields[k]?.value ?? null;
  const checks: VCheck[] = [];

  // 1. Balance sheet balance
  const ta = v('total_assets');
  const tel = v('total_equity_and_liabilities');
  if (ta != null && tel != null) {
    const diff = Math.abs(ta - tel);
    checks.push({
      name: 'Balance Sheet Balances',
      status: diff < 1000 ? 'pass' : 'fail',
      detail: diff < 1000 ? 'Assets equal liabilities + equity' : `Difference of ${diff.toLocaleString()} SEK`,
    });
  }

  // 2. Income consistency
  const opInc = v('operating_income');
  const ibt = v('income_before_tax');
  const finInc = v('financial_income');
  const finExp = v('financial_expenses');
  if (opInc != null && ibt != null && finInc != null && finExp != null) {
    const expected = opInc + finInc + finExp;
    const diff = Math.abs(expected - ibt);
    checks.push({
      name: 'Income Before Tax Consistency',
      status: diff < 1000 ? 'pass' : 'warn',
      detail: diff < 1000 ? 'Consistent with financial items' : `Differs by ${diff.toLocaleString()} SEK from expected`,
    });
  }

  // 3. Net income = IBT + Tax
  const netInc = v('net_income');
  const tax = v('tax');
  if (ibt != null && tax != null && netInc != null) {
    const diff = Math.abs(ibt + tax - netInc);
    checks.push({
      name: 'Net Income = IBT + Tax',
      status: diff < 1000 ? 'pass' : 'fail',
      detail: diff < 1000 ? 'Consistent' : `Differs by ${diff.toLocaleString()} SEK`,
    });
  }

  // 4. Positive total assets
  checks.push({
    name: 'Positive Total Assets',
    status: ta != null && ta > 0 ? 'pass' : ta == null ? 'warn' : 'fail',
    detail: ta != null && ta > 0 ? `${ta.toLocaleString()} SEK` : 'Missing or negative',
  });

  // 5. Positive equity
  const eq = v('total_equity');
  checks.push({
    name: 'Positive Equity',
    status: eq != null && eq > 0 ? 'pass' : eq != null && eq <= 0 ? 'warn' : 'warn',
    detail: eq != null ? `${eq.toLocaleString()} SEK` : 'Missing',
  });

  // 6. Revenue present
  const rev = v('revenue');
  checks.push({
    name: 'Revenue Present',
    status: rev != null && rev > 0 ? 'pass' : 'warn',
    detail: rev != null ? `${rev.toLocaleString()} SEK` : 'Missing',
  });

  // 7. Tax rate check
  if (ibt != null && tax != null && ibt !== 0) {
    const rate = Math.abs(tax / ibt);
    checks.push({
      name: 'Tax Rate Reasonable',
      status: rate >= 0.15 && rate <= 0.35 ? 'pass' : 'warn',
      detail: `Effective rate: ${(rate * 100).toFixed(1)}%`,
    });
  }

  // 8. Required fields for DuPont
  const required = ['revenue', 'operating_income', 'income_before_tax', 'net_income', 'total_assets', 'total_equity'];
  const missing = required.filter((k) => v(k) == null);
  checks.push({
    name: 'DuPont Fields Complete',
    status: missing.length === 0 ? 'pass' : 'fail',
    detail: missing.length === 0 ? 'All required fields present' : `Missing: ${missing.join(', ')}`,
  });

  // 9. Sign conventions
  if (tax != null) {
    checks.push({
      name: 'Tax Sign Convention',
      status: tax <= 0 ? 'pass' : 'warn',
      detail: tax <= 0 ? 'Tax is negative (correct)' : 'Tax is positive — expected negative value',
    });
  }

  return checks;
}

const ICONS = {
  pass: <CheckCircle2 className="w-4 h-4 text-success shrink-0" />,
  fail: <XCircle className="w-4 h-4 text-destructive shrink-0" />,
  warn: <AlertTriangle className="w-4 h-4 text-warning shrink-0" />,
};

export function ValidationPanel({ fields }: Props) {
  const [open, setOpen] = useState(false);
  const checks = useMemo(() => runValidation(fields), [fields]);
  const allPass = checks.every((c) => c.status === 'pass');
  const failCount = checks.filter((c) => c.status === 'fail').length;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card>
        <CollapsibleTrigger asChild>
          <CardHeader className="cursor-pointer hover:bg-muted/30 transition-colors">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                Validation Checks
                {allPass ? (
                  <span className="text-xs text-success font-normal">All passed ✅</span>
                ) : (
                  <span className="text-xs text-destructive font-normal">{failCount} issue(s)</span>
                )}
              </CardTitle>
              <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
            </div>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="pt-0 space-y-2">
            {allPass && (
              <div className="bg-success/10 text-success rounded-md px-3 py-2 text-sm font-medium mb-3">
                All validation checks passed ✅
              </div>
            )}
            {checks.map((c) => (
              <div key={c.name} className="flex items-start gap-2 py-1.5 border-b border-border/50 last:border-0">
                {ICONS[c.status]}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{c.name}</p>
                  <p className="text-xs text-muted-foreground">{c.detail}</p>
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" className="mt-2">
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Re-validate
            </Button>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
