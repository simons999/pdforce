import { CheckCircle2, AlertTriangle, XCircle, Clock, PenLine, Upload } from 'lucide-react';
import { type YearData, INCOME_STATEMENT_FIELDS, BALANCE_SHEET_FIELDS } from '@/stores/useCompanyDetailStore';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const STATUS_MAP = {
  passed: { label: 'Passed', icon: CheckCircle2, className: 'text-success' },
  failed: { label: 'Failed', icon: XCircle, className: 'text-destructive' },
  review: { label: 'Needs Review', icon: AlertTriangle, className: 'text-warning' },
  not_processed: { label: 'Not Extracted', icon: Clock, className: 'text-muted-foreground' },
  manual: { label: 'Manual Entry', icon: PenLine, className: 'text-blue-500' },
};

interface Props {
  yearData: YearData;
}

export function YearStatusBar({ yearData }: Props) {
  const cfg = STATUS_MAP[yearData.status];
  const Icon = cfg.icon;

  // Count filled required fields for manual mode
  const allFields = [...INCOME_STATEMENT_FIELDS, ...BALANCE_SHEET_FIELDS];
  const requiredFields = allFields.filter((f) => f.required);
  const filledRequired = requiredFields.filter((f) => yearData.fields[f.key]?.value != null).length;
  const filledTotal = allFields.filter((f) => yearData.fields[f.key]?.value != null).length;

  return (
    <div className="flex items-center justify-between bg-muted/30 rounded-lg px-4 py-3">
      <div className="flex items-center gap-3">
        <Icon className={`w-5 h-5 ${cfg.className}`} />
        <div>
          <span className="text-sm font-medium text-foreground">
            {yearData.year} — {cfg.label}
          </span>
          {yearData.quality != null && (
            <span className="text-sm text-muted-foreground ml-2">(Quality: {yearData.quality}%)</span>
          )}
          {yearData.status === 'manual' && (
            <span className="text-xs text-muted-foreground ml-2">
              {filledTotal} of {allFields.length} fields entered
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        {yearData.extracted_on && (
          <span>Extracted: {yearData.extracted_on}</span>
        )}
        {yearData.retries != null && yearData.retries > 0 && (
          <span>{yearData.retries} retries</span>
        )}
        {!yearData.has_pdf && (
          <Button variant="outline" size="sm" className="h-7 text-xs">
            <Upload className="w-3 h-3 mr-1" />
            Upload PDF
          </Button>
        )}
        {yearData.status === 'manual' && filledRequired === requiredFields.length && (
          <Badge variant="secondary" className="bg-success/10 text-success text-[10px]">
            Required fields complete ✅
          </Badge>
        )}
      </div>
    </div>
  );
}
