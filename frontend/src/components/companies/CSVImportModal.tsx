import { useState, useCallback } from 'react';
import { Upload, Download, FileText } from 'lucide-react';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface Props {
  open: boolean;
  onClose: () => void;
}

interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}

function parseCSV(text: string): Array<Record<string, string>> {
  const lines = text.trim().split('\n');
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/"/g, ''));
  return lines.slice(1).map((line) => {
    const values = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h] = values[i] || ''));
    return row;
  });
}

const TEMPLATE_CSV = `name,org_number,sector,notes
Klarna,5591034798,fintech,Leading BNPL provider
Teamtailor,5568889091,hr_tech,Recruitment platform`;

export function CSVImportModal({ open, onClose }: Props) {
  const { bulkImport } = useCompanyStore();
  const { sectors } = useSectorStore();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Array<Record<string, string>>>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const processFile = useCallback((f: File) => {
    setFile(f);
    setResult(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const rows = parseCSV(text);
      setTotalRows(rows.length);
      setPreview(rows.slice(0, 5));
    };
    reader.readAsText(f);
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f && f.name.endsWith('.csv')) processFile(f);
  };

  const handleImport = () => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const rows = parseCSV(text);
      const res = bulkImport(rows.map((r) => ({
        name: r.name || '',
        org_number: r.org_number || '',
        sector: r.sector || '',
        notes: r.notes,
      })));
      setResult(res);
    };
    reader.readAsText(file);
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([TEMPLATE_CSV], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pdforce-companies-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetAndClose = () => {
    setFile(null);
    setPreview([]);
    setTotalRows(0);
    setResult(null);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && resetAndClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import Companies from CSV</DialogTitle>
        </DialogHeader>

        {result ? (
          <div className="space-y-3 py-4">
            <div className="space-y-2 text-sm">
              <p className="text-success font-medium">Successfully imported: {result.imported}</p>
              {result.skipped > 0 && (
                <p className="text-muted-foreground">Skipped (duplicate org number): {result.skipped}</p>
              )}
              {result.errors.length > 0 && (
                <div>
                  <p className="text-destructive font-medium">Errors: {result.errors.length}</p>
                  <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground max-h-32 overflow-y-auto">
                    {result.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button onClick={resetAndClose}>Close</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              Upload a CSV file with columns: <code className="font-mono bg-muted px-1 py-0.5 rounded text-xs">name, org_number, sector, notes</code> (optional).
              Sector must be one of: <code className="font-mono bg-muted px-1 py-0.5 rounded text-xs">{sectors.map((s) => s.id).join(', ')}</code>.
            </p>

            <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Download template CSV
            </Button>

            {/* Drop zone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors cursor-pointer ${
                dragOver ? 'border-primary bg-primary/5' : 'border-border'
              }`}
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = '.csv';
                input.onchange = (e) => {
                  const f = (e.target as HTMLInputElement).files?.[0];
                  if (f) processFile(f);
                };
                input.click();
              }}
            >
              {file ? (
                <div className="flex items-center justify-center gap-2 text-sm">
                  <FileText className="w-5 h-5 text-primary" />
                  <span className="font-medium">{file.name}</span>
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload className="w-8 h-8 text-muted-foreground mx-auto" />
                  <p className="text-sm text-muted-foreground">
                    Drag & drop a CSV file here, or click to browse
                  </p>
                </div>
              )}
            </div>

            {/* Preview */}
            {preview.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Preview (first {Math.min(5, totalRows)} of {totalRows} rows)</p>
                <div className="border rounded-lg overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        {Object.keys(preview[0]).map((h) => (
                          <th key={h} className="px-3 py-1.5 text-left font-medium">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.map((row, i) => (
                        <tr key={i} className="border-b last:border-0">
                          {Object.values(row).map((v, j) => (
                            <td key={j} className="px-3 py-1.5 text-muted-foreground">{v}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-sm text-muted-foreground">Ready to import {totalRows} companies</p>
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={resetAndClose}>Cancel</Button>
              <Button onClick={handleImport} disabled={!file || totalRows === 0}>
                Import Companies
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
