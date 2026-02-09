import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ChevronDown, Check, X, Pencil, Bot, Plus, HelpCircle, PenLine, CheckCircle, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useReviewStore, type ExtractedField, type ReviewItem } from '@/stores/useReviewStore';

interface ExtractedDataPanelProps {
  item: ReviewItem;
}

function formatSEK(value: number | null): string {
  if (value === null) return '—';
  return value.toLocaleString('sv-SE') + ' SEK';
}

function formatInput(value: string): string {
  const digits = value.replace(/[^\d-]/g, '');
  if (!digits) return '';
  const num = parseInt(digits, 10);
  if (isNaN(num)) return digits;
  return num.toLocaleString('sv-SE');
}

function FieldStatusIcon({ status }: { status: ExtractedField['status'] }) {
  switch (status) {
    case 'passed':
      return <CheckCircle className="h-4 w-4 text-success" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 text-warning" />;
    case 'ai_corrected':
      return (
        <Tooltip>
          <TooltipTrigger><Bot className="h-4 w-4 text-primary" /></TooltipTrigger>
          <TooltipContent>AI corrected this value</TooltipContent>
        </Tooltip>
      );
    case 'ai_added':
      return (
        <Tooltip>
          <TooltipTrigger><Plus className="h-4 w-4 text-primary" /></TooltipTrigger>
          <TooltipContent>Added by AI (not found by rule-based extraction)</TooltipContent>
        </Tooltip>
      );
    case 'missing':
      return <HelpCircle className="h-4 w-4 text-destructive" />;
    case 'manually_corrected':
      return (
        <Tooltip>
          <TooltipTrigger><PenLine className="h-4 w-4 text-primary" /></TooltipTrigger>
          <TooltipContent>Manually corrected</TooltipContent>
        </Tooltip>
      );
    default:
      return null;
  }
}

function ConfidenceBadge({ confidence }: { confidence: number }) {
  const color =
    confidence > 80
      ? 'bg-success/10 text-success border-success/30'
      : confidence > 60
        ? 'bg-warning/10 text-warning border-warning/30'
        : 'bg-destructive/10 text-destructive border-destructive/30';

  return (
    <Badge variant="outline" className={cn('text-xs tabular-nums', color)}>
      {confidence}%
    </Badge>
  );
}

function FieldTable({
  title,
  fields,
  section,
  pdfId,
}: {
  title: string;
  fields: ExtractedField[];
  section: 'income_statement' | 'balance_sheet';
  pdfId: string;
}) {
  const [open, setOpen] = useState(true);
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const updateFieldValue = useReviewStore((s) => s.updateFieldValue);

  const startEdit = (field: ExtractedField) => {
    setEditingField(field.field_path);
    setEditValue(field.value?.toLocaleString('sv-SE') || '');
  };

  const saveEdit = (field: ExtractedField) => {
    const numeric = parseInt(editValue.replace(/\s/g, '').replace(/[^\d-]/g, ''), 10);
    if (!isNaN(numeric)) {
      updateFieldValue(pdfId, section, field.field_path, numeric);
    }
    setEditingField(null);
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex items-center gap-2 w-full py-2 text-sm font-semibold text-foreground hover:text-primary transition-colors">
        <ChevronDown className={cn('h-4 w-4 transition-transform', !open && '-rotate-90')} />
        {title}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[200px]">Field</TableHead>
              <TableHead>Extracted Value</TableHead>
              <TableHead className="w-[80px]">Conf.</TableHead>
              <TableHead className="w-[40px]">Status</TableHead>
              <TableHead className="w-[80px]">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {fields.map((field) => {
              const isEditing = editingField === field.field_path;
              const isWarningRow = field.status === 'warning' || field.status === 'missing';

              return (
                <TableRow
                  key={field.field_path}
                  className={cn(
                    isWarningRow && 'bg-destructive/5',
                    field.status === 'missing' && 'border-l-2 border-l-destructive'
                  )}
                >
                  <TableCell className="text-sm font-medium">{field.label}</TableCell>
                  <TableCell>
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <Input
                          className="h-8 w-40 font-mono text-sm"
                          value={editValue}
                          onChange={(e) => setEditValue(formatInput(e.target.value))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEdit(field);
                            if (e.key === 'Escape') setEditingField(null);
                          }}
                          autoFocus
                        />
                        {field.raw_text && (
                          <span className="text-xs text-muted-foreground">Raw: {field.raw_text}</span>
                        )}
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => saveEdit(field)}>
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditingField(null)}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className={cn('font-mono text-sm', field.value === null && 'text-muted-foreground italic')}>
                          {formatSEK(field.value)}
                        </span>
                        {field.status === 'ai_corrected' && field.ai_original !== undefined && (
                          <span className="text-xs text-muted-foreground line-through">
                            {formatSEK(field.ai_original)}
                          </span>
                        )}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {field.confidence > 0 ? <ConfidenceBadge confidence={field.confidence} /> : <span className="text-xs text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell>
                    <FieldStatusIcon status={field.status} />
                  </TableCell>
                  <TableCell>
                    {!isEditing && (
                      <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => startEdit(field)}>
                        <Pencil className="h-3 w-3 mr-1" />
                        Edit
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function ExtractedDataPanel({ item }: ExtractedDataPanelProps) {
  return (
    <div className="space-y-2">
      <FieldTable
        title="Income Statement"
        fields={item.income_statement}
        section="income_statement"
        pdfId={item.pdf_id}
      />
      <FieldTable
        title="Balance Sheet"
        fields={item.balance_sheet}
        section="balance_sheet"
        pdfId={item.pdf_id}
      />
    </div>
  );
}
