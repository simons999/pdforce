import { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Upload, Download, FileUp } from 'lucide-react';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useFundingStore } from '@/stores/useFundingStore';
import { useToast } from '@/hooks/use-toast';

interface Props {
  open: boolean;
  onClose: () => void;
}

interface ParsedRow {
  company_org_number: string;
  round_type: string;
  date: string;
  amount: string;
  currency: string;
  valuation?: string;
  lead_investor?: string;
  other_investors?: string;
  source_url?: string;
  notes?: string;
  matchedCompanyId?: string;
  matchedCompanyName?: string;
}

export function FundingCSVImportModal({ open, onClose }: Props) {
  const companies = useCompanyStore((s) => s.companies);
  const { importRounds } = useFundingStore();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [imported, setImported] = useState(false);
  const [results, setResults] = useState<{ imported: number; errors: string[] } | null>(null);

  const matchedRows = rows.filter((r) => r.matchedCompanyId);
  const unmatchedRows = rows.filter((r) => !r.matchedCompanyId);

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const lines = text.split('\n').filter((l) => l.trim());
      if (lines.length < 2) return;

      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
      const parsed: ParsedRow[] = [];

      for (let i = 1; i < Math.min(lines.length, 100); i++) {
        const vals = lines[i].match(/(".*?"|[^,]+)/g)?.map((v) => v.replace(/^"|"$/g, '').trim()) ?? [];
        const row: any = {};
        headers.forEach((h, idx) => { row[h] = vals[idx] || ''; });

        const orgNum = (row.company_org_number || '').replace(/\D/g, '');
        const company = companies.find((c) => c.org_number === orgNum);

        parsed.push({
          company_org_number: orgNum,
          round_type: row.round_type || '',
          date: row.date || '',
          amount: row.amount || '',
          currency: row.currency || 'SEK',
          valuation: row.valuation,
          lead_investor: row.lead_investor,
          other_investors: row.other_investors,
          source_url: row.source_url,
          notes: row.notes,
          matchedCompanyId: company?.id,
          matchedCompanyName: company?.name,
        });
      }

      setRows(parsed);
      setImported(false);
      setResults(null);
    };
    reader.readAsText(file);
  };

  const handleImport = () => {
    const toImport = matchedRows.map((r) => ({
      company_id: r.matchedCompanyId!,
      round_type: r.round_type,
      date: r.date,
      amount: Number(r.amount.replace(/\s/g, '')) || 0,
      currency: r.currency,
      amount_sek: Number(r.amount.replace(/\s/g, '')) || 0,
      valuation: r.valuation ? Number(r.valuation.replace(/\s/g, '')) : null,
      lead_investor: r.lead_investor || null,
      other_investors: r.other_investors || null,
      source_url: r.source_url || null,
      notes: r.notes || null,
    }));

    const result = importRounds(toImport);
    setResults(result);
    setImported(true);
    toast({ title: `Imported ${result.imported} funding rounds` });
  };

  const downloadTemplate = () => {
    const csv = `company_org_number,round_type,date,amount,currency,valuation,lead_investor,other_investors,source_url,notes
5591034798,Seed,2019-06-20,2000000,SEK,10000000,Nordic VC,"Side Fund, Angel",https://crunchbase.com/...,
5591034798,Series A,2021-01-10,15000000,SEK,75000000,Big VC,"Nordic VC, Angel",,First institutional round`;
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'funding-rounds-template.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import Funding Rounds from CSV</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Required columns: <code className="text-xs bg-muted px-1 rounded">company_org_number, round_type, date, amount, currency</code>.
            Optional: valuation, lead_investor, other_investors, source_url, notes.
          </p>

          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={downloadTemplate}>
              <Download className="w-3.5 h-3.5 mr-1.5" /> Download Template
            </Button>
          </div>

          {/* Drop zone */}
          <div
            className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
          >
            <FileUp className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">Drop CSV file here or click to browse</p>
            <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
          </div>

          {rows.length > 0 && !imported && (
            <>
              <div className="flex gap-3 text-sm">
                <Badge variant="outline" className="bg-success/10 text-success border-success/30">
                  Matched: {matchedRows.length} rounds to {new Set(matchedRows.map((r) => r.matchedCompanyId)).size} companies
                </Badge>
                {unmatchedRows.length > 0 && (
                  <Badge variant="outline" className="bg-warning/10 text-warning border-warning/30">
                    Unmatched: {unmatchedRows.length} rows
                  </Badge>
                )}
              </div>

              <div className="overflow-x-auto max-h-60 border rounded">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.slice(0, 10).map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-sm">
                          {r.matchedCompanyName || <span className="text-muted-foreground">{r.company_org_number}</span>}
                        </TableCell>
                        <TableCell className="text-sm">{r.round_type}</TableCell>
                        <TableCell className="text-sm font-mono">{r.date}</TableCell>
                        <TableCell className="text-sm font-mono">{r.amount} {r.currency}</TableCell>
                        <TableCell>
                          {r.matchedCompanyId ? (
                            <Badge variant="outline" className="text-xs bg-success/10 text-success">Matched</Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs bg-destructive/10 text-destructive">Not found</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => { setRows([]); }}>Cancel</Button>
                <Button onClick={handleImport} disabled={matchedRows.length === 0}>
                  <Upload className="w-3.5 h-3.5 mr-1.5" /> Import {matchedRows.length} Rounds
                </Button>
              </div>
            </>
          )}

          {results && (
            <div className="rounded-lg bg-success/10 border border-success/30 p-4 text-sm">
              <p className="font-semibold text-success">Import Complete</p>
              <p>{results.imported} rounds imported successfully.</p>
              {results.errors.length > 0 && (
                <ul className="mt-2 text-xs text-destructive list-disc pl-4">
                  {results.errors.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              )}
              <Button variant="outline" size="sm" className="mt-3" onClick={onClose}>Done</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
