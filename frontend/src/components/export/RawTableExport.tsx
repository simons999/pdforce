import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Checkbox } from '@/components/ui/checkbox';
import { Download, Loader2, ChevronDown, Table2 } from 'lucide-react';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/lib/api';
import { useState, useEffect } from 'react';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RawTableExport() {
  const companies = useCompanyStore((s) => s.companies);
  const { toast } = useToast();

  const [entityFilter, setEntityFilter] = useState('all');
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<string[]>([]);
  const [companyFilterOpen, setCompanyFilterOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState<{ filename: string; size_bytes: number } | null>(null);
  const [summary, setSummary] = useState<{ total_tables: number } | null>(null);

  useEffect(() => {
    if (companies.length > 0 && selectedCompanyIds.length === 0) {
      setSelectedCompanyIds(companies.map((c) => c.id));
    }
  }, [companies]);

  useEffect(() => {
    api.getExtractionSummary()
      .then((s) => setSummary(s))
      .catch(() => {});
  }, []);

  const toggleCompany = (id: string) => {
    setSelectedCompanyIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleExport = async () => {
    setIsGenerating(true);
    setResult(null);
    try {
      const res = await api.createTableExport({
        company_ids: selectedCompanyIds.length > 0 && selectedCompanyIds.length < companies.length
          ? selectedCompanyIds
          : undefined,
        entity_filter: entityFilter !== 'all' ? entityFilter : undefined,
      });
      setResult({ filename: res.filename, size_bytes: res.size_bytes });
      toast({ title: 'Export ready', description: res.filename });
    } catch (err: any) {
      toast({ title: 'Export failed', description: err.message, variant: 'destructive' });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!result) return;
    window.open(api.getTableExportDownloadUrl(result.filename), '_blank');
  };

  const hasTables = summary !== null && summary.total_tables > 0;

  if (!hasTables) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Table2 className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-base">Table Export</CardTitle>
          </div>
          <Badge variant="secondary">{summary!.total_tables} tables</Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Export extracted tables to Excel. Cell values exactly as shown in the PDF.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Entity filter */}
        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground">Entity type filter</label>
          <Select value={entityFilter} onValueChange={setEntityFilter}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All entities</SelectItem>
              <SelectItem value="koncern">Koncern only</SelectItem>
              <SelectItem value="moderbolag">Moderbolag only</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Company filter */}
        <Collapsible open={companyFilterOpen} onOpenChange={setCompanyFilterOpen}>
          <CollapsibleTrigger className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-full">
            <ChevronDown className={`w-4 h-4 transition-transform ${companyFilterOpen ? 'rotate-180' : ''}`} />
            Filter companies
            <Badge variant="secondary" className="ml-auto text-xs">
              {selectedCompanyIds.length} of {companies.length}
            </Badge>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3">
            <div className="border rounded-lg p-3 space-y-2 max-h-48 overflow-y-auto">
              <label className="flex items-center gap-2 text-sm font-medium cursor-pointer pb-2 border-b">
                <Checkbox
                  checked={selectedCompanyIds.length === companies.length}
                  onCheckedChange={(checked) => {
                    if (checked) setSelectedCompanyIds(companies.map((c) => c.id));
                    else setSelectedCompanyIds([]);
                  }}
                />
                Select All
              </label>
              {companies.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox
                    checked={selectedCompanyIds.includes(c.id)}
                    onCheckedChange={() => toggleCompany(c.id)}
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* Export / Download */}
        <div className="pt-2">
          {!result ? (
            <Button
              className="w-full"
              size="lg"
              disabled={isGenerating}
              onClick={handleExport}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating Excel...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Export Tables
                </>
              )}
            </Button>
          ) : (
            <div className="space-y-2">
              <Button className="w-full" size="lg" onClick={handleDownload}>
                <Download className="w-4 h-4" />
                Download {result.filename}
              </Button>
              <p className="text-xs text-muted-foreground text-center">
                {formatBytes(result.size_bytes)}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setResult(null)}
              >
                Generate new export
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
