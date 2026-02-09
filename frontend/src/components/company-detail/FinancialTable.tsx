import { useState } from 'react';
import { Pencil, Plus, Check, X, Info } from 'lucide-react';
import {
  type FieldDefinition,
  type FieldValue,
  type FieldSource,
  useCompanyDetailStore,
} from '@/stores/useCompanyDetailStore';
import { formatSEK, parseSEKInput } from '@/lib/formatters';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const SOURCE_BADGE: Record<FieldSource, { label: string; className: string }> = {
  auto: { label: 'Auto', className: 'bg-muted text-muted-foreground' },
  ai: { label: 'AI', className: 'bg-primary/15 text-primary' },
  ai_corrected: { label: 'AI Corrected', className: 'border border-primary/30 text-primary bg-transparent' },
  manual: { label: 'Manual', className: 'bg-blue-500/15 text-blue-600' },
};

function ConfidenceDot({ confidence }: { confidence: number | null }) {
  if (confidence == null) return <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-blue-500/15 text-blue-600">Manual</Badge>;
  const color = confidence >= 80 ? 'bg-success' : confidence >= 60 ? 'bg-warning' : 'bg-destructive';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className={`w-2 h-2 rounded-full ${color}`} />
      {confidence}%
    </span>
  );
}

interface Props {
  title: string;
  fields: FieldDefinition[];
  data: Record<string, FieldValue>;
  companyId: string;
  year: number;
}

export function FinancialTable({ title, fields, data, companyId, year }: Props) {
  const { editingField, setEditingField, updateField } = useCompanyDetailStore();
  const [editValue, setEditValue] = useState('');
  const [editReason, setEditReason] = useState('');

  const isEditing = (key: string) =>
    editingField?.companyId === companyId && editingField?.year === year && editingField?.fieldKey === key;

  const startEdit = (field: FieldDefinition) => {
    const current = data[field.key];
    setEditValue(current?.value != null ? String(current.value) : '');
    setEditReason('');
    setEditingField({ companyId, year, fieldKey: field.key });
  };

  const saveEdit = (fieldKey: string) => {
    const parsed = parseSEKInput(editValue);
    updateField(companyId, year, fieldKey, parsed, editReason || undefined);
  };

  const cancelEdit = () => setEditingField(null);

  // Group fields for balance sheet
  let lastGroup = '';

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <div className="border rounded-lg overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[240px]">Field</TableHead>
              <TableHead className="text-right w-[160px]">Value (SEK)</TableHead>
              <TableHead className="w-[100px]">Confidence</TableHead>
              <TableHead className="w-[110px]">Source</TableHead>
              <TableHead className="w-[60px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {fields.map((field) => {
              const fv = data[field.key] || { value: null, confidence: null, source: 'auto' as FieldSource };
              const editing = isEditing(field.key);
              const showGroupHeader = field.group && field.group !== lastGroup;
              if (field.group) lastGroup = field.group;
              const sourceBadge = SOURCE_BADGE[fv.source];

              return (
                <>
                  {showGroupHeader && (
                    <TableRow key={`group-${field.group}`} className="bg-muted/30">
                      <TableCell colSpan={5} className="py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        {field.group}
                      </TableCell>
                    </TableRow>
                  )}
                  <TableRow key={field.key} className={field.key.startsWith('total_') ? 'font-semibold bg-muted/20' : ''}>
                    <TableCell>
                      <span className="inline-flex items-center gap-1.5">
                        {field.label}
                        {field.required && <span className="text-destructive">*</span>}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Info className="w-3 h-3 text-muted-foreground/50 cursor-help" />
                          </TooltipTrigger>
                          <TooltipContent side="right">
                            <p className="text-xs">{field.swedishTerm}</p>
                          </TooltipContent>
                        </Tooltip>
                      </span>
                    </TableCell>

                    {editing ? (
                      <>
                        <TableCell colSpan={3}>
                          <div className="space-y-2">
                            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{field.swedishTerm}</p>
                            <Input
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              placeholder="Enter value..."
                              className="h-8 text-right font-mono"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEdit(field.key);
                                if (e.key === 'Escape') cancelEdit();
                              }}
                            />
                            {fv.original_value != null && (
                              <p className="text-[11px] text-muted-foreground">
                                Original value: {formatSEK(fv.original_value)}
                              </p>
                            )}
                            <Input
                              value={editReason}
                              onChange={(e) => setEditReason(e.target.value)}
                              placeholder="Reason for change (optional)"
                              className="h-8 text-xs"
                            />
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => saveEdit(field.key)}>
                              <Check className="w-3.5 h-3.5 text-success" />
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={cancelEdit}>
                              <X className="w-3.5 h-3.5 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell className={`text-right font-mono ${fv.value == null ? 'text-muted-foreground' : ''}`}>
                          {fv.value != null ? formatSEK(fv.value) : (
                            <span className="border-b border-dashed border-muted-foreground/30">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <ConfidenceDot confidence={fv.confidence} />
                        </TableCell>
                        <TableCell>
                          {fv.value != null && (
                            <Badge variant="secondary" className={`text-[10px] px-1.5 py-0 ${sourceBadge.className}`}>
                              {sourceBadge.label}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            onClick={() => startEdit(field)}
                          >
                            {fv.value != null ? (
                              <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
                            ) : (
                              <Plus className="w-3.5 h-3.5 text-primary" />
                            )}
                          </Button>
                        </TableCell>
                      </>
                    )}
                  </TableRow>
                </>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
