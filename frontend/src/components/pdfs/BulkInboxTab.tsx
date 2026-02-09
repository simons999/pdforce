import { useState, useCallback } from 'react';
import { Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ChevronDown } from 'lucide-react';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { usePDFStore, type BulkMatch } from '@/stores/usePDFStore';
import { CompanySelector } from './CompanySelector';
import { DropZone } from './DropZone';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

type BulkPhase = 'upload' | 'analyzing' | 'review' | 'done';

export function BulkInboxTab() {
  const { companies } = useCompanyStore();
  const { bulkMatches, setBulkMatches, updateBulkMatch, clearBulkMatches, confirmBulkMatches } = usePDFStore();
  const [phase, setPhase] = useState<BulkPhase>(bulkMatches.length > 0 ? 'review' : 'upload');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [fileCount, setFileCount] = useState(0);
  const [skipUnassigned, setSkipUnassigned] = useState(true);
  const [importedCount, setImportedCount] = useState(0);

  const handleFiles = useCallback(
    (files: File[]) => {
      setFileCount(files.length);
      setPhase('analyzing');
      setUploadProgress(0);

      // Simulate upload progress
      const interval = setInterval(() => {
        setUploadProgress((p) => {
          if (p >= 100) { clearInterval(interval); return 100; }
          return Math.min(p + 8, 100);
        });
      }, 100);

      // Simulate backend matching after "upload"
      setTimeout(() => {
        clearInterval(interval);
        setUploadProgress(100);

        const matches: BulkMatch[] = files.map((f) => {
          const yearMatch = f.name.match(/(20\d{2})/);
          // Simulate: randomly match to a company or not
          const shouldMatch = Math.random() > 0.25;
          const randomCompany = shouldMatch && companies.length > 0
            ? companies[Math.floor(Math.random() * companies.length)]
            : null;

          return {
            pdf_id: crypto.randomUUID(),
            filename: f.name,
            matched_company_id: randomCompany?.id ?? null,
            confidence: randomCompany ? Math.floor(Math.random() * 40) + 60 : 0,
            detected_year: yearMatch ? parseInt(yearMatch[1]) : null,
            hints: randomCompany ? `Found "${randomCompany.name}" in text` : 'No company match found',
            confirmed: shouldMatch,
          };
        });

        setBulkMatches(matches);
        setPhase('review');
      }, 2000);
    },
    [companies, setBulkMatches]
  );

  const matched = bulkMatches.filter((m) => m.matched_company_id);
  const unmatched = bulkMatches.filter((m) => !m.matched_company_id);

  const handleConfirmAll = () => {
    setBulkMatches(
      bulkMatches.map((m) => (m.matched_company_id ? { ...m, confirmed: true } : m))
    );
  };

  const handleImport = () => {
    const count = confirmBulkMatches();
    setImportedCount(count);
    setPhase('done');
    toast({ title: `${count} files imported successfully` });
  };

  const handleReset = () => {
    clearBulkMatches();
    setPhase('upload');
    setImportedCount(0);
  };

  const readyCount = bulkMatches.filter((m) => m.matched_company_id && m.confirmed).length;
  const unassignedCount = bulkMatches.filter((m) => !m.matched_company_id).length;

  // Upload phase
  if (phase === 'upload') {
    return <DropZone onFiles={handleFiles} maxFiles={50} label="Drop up to 50 PDFs at once" />;
  }

  // Analyzing phase
  if (phase === 'analyzing') {
    return (
      <div className="flex flex-col items-center gap-4 py-16">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <div className="text-center">
          <p className="text-sm font-medium text-foreground">
            Analyzing {fileCount} files... Matching to companies...
          </p>
          <p className="text-xs text-muted-foreground mt-1">This may take a moment</p>
        </div>
        <div className="w-64">
          <Progress value={uploadProgress} />
        </div>
      </div>
    );
  }

  // Done phase
  if (phase === 'done') {
    return (
      <div className="flex flex-col items-center gap-4 py-16">
        <CheckCircle2 className="w-12 h-12 text-success" />
        <p className="text-lg font-semibold text-foreground">{importedCount} files imported successfully</p>
        <Button onClick={handleReset} variant="outline">Upload More</Button>
      </div>
    );
  }

  // Review phase
  return (
    <div className="space-y-5">
      {/* Summary bar */}
      <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border">
        <p className="text-sm text-foreground">
          Ready to import: <strong>{readyCount}</strong> matched. <strong>{unassignedCount}</strong> still unassigned.
        </p>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
            <Checkbox checked={skipUnassigned} onCheckedChange={(c) => setSkipUnassigned(!!c)} />
            Skip unassigned
          </label>
          <Button onClick={handleImport} disabled={readyCount === 0}>
            Confirm & Import
          </Button>
        </div>
      </div>

      {/* Matched */}
      <Collapsible defaultOpen>
        <CollapsibleTrigger className="flex items-center gap-2 text-sm font-medium text-foreground w-full">
          <ChevronDown className="w-4 h-4" />
          Matched PDFs ({matched.length})
          <Button size="sm" variant="ghost" className="ml-auto text-xs" onClick={(e) => { e.stopPropagation(); handleConfirmAll(); }}>
            Confirm All
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Filename</TableHead>
                <TableHead>Matched Company</TableHead>
                <TableHead>Confidence</TableHead>
                <TableHead>Year</TableHead>
                <TableHead className="w-32">Reassign</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {matched.map((m) => {
                const company = companies.find((c) => c.id === m.matched_company_id);
                return (
                  <TableRow key={m.pdf_id}>
                    <TableCell className="text-sm font-medium">{m.filename}</TableCell>
                    <TableCell className="text-sm">{company?.name ?? '—'}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={cn(
                        m.confidence > 90 ? 'bg-success/10 text-success' :
                        m.confidence > 70 ? 'bg-warning/10 text-warning' :
                        'bg-destructive/10 text-destructive'
                      )}>
                        {m.confidence}%
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        value={m.detected_year ?? ''}
                        onChange={(e) => updateBulkMatch(m.pdf_id, { detected_year: e.target.value ? parseInt(e.target.value) : null })}
                        className="w-20 h-8 text-sm"
                        min={1990}
                        max={2030}
                      />
                    </TableCell>
                    <TableCell>
                      <CompanySelector
                        companies={companies}
                        selectedId={m.matched_company_id}
                        onSelect={(id) => updateBulkMatch(m.pdf_id, { matched_company_id: id, confirmed: !!id })}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CollapsibleContent>
      </Collapsible>

      {/* Unmatched */}
      {unmatched.length > 0 && (
        <Collapsible defaultOpen>
          <CollapsibleTrigger className="flex items-center gap-2 text-sm font-medium text-foreground w-full">
            <AlertTriangle className="w-4 h-4 text-warning" />
            Unmatched PDFs ({unmatched.length})
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Filename</TableHead>
                  <TableHead>Detected Hints</TableHead>
                  <TableHead>Year</TableHead>
                  <TableHead>Assign To</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unmatched.map((m) => (
                  <TableRow key={m.pdf_id} className="border-l-2 border-l-warning">
                    <TableCell className="text-sm font-medium">{m.filename}</TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-48 truncate">{m.hints}</TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        value={m.detected_year ?? ''}
                        onChange={(e) => updateBulkMatch(m.pdf_id, { detected_year: e.target.value ? parseInt(e.target.value) : null })}
                        className="w-20 h-8 text-sm"
                        min={1990}
                        max={2030}
                      />
                    </TableCell>
                    <TableCell>
                      <CompanySelector
                        companies={companies}
                        selectedId={m.matched_company_id}
                        onSelect={(id) => updateBulkMatch(m.pdf_id, { matched_company_id: id, confirmed: !!id })}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CollapsibleContent>
        </Collapsible>
      )}

      <div className="flex justify-end">
        <Button variant="ghost" onClick={handleReset}>Clear Inbox</Button>
      </div>
    </div>
  );
}
