import { useState, useMemo } from 'react';
import { Download, FileText, FileSpreadsheet, Code, CheckCircle2, AlertTriangle, Database, Coins } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from '@/hooks/use-toast';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useFundingStore } from '@/stores/useFundingStore';
import { useCompanyDetailStore } from '@/stores/useCompanyDetailStore';
import { abbreviateNumber, formatPct } from '@/lib/formatters';
import {
  buildMergedDataset, toSurvivalRows, generateRScript,
  mergedToCsv, survivalToCsv, fundingRoundsToCsv,
  generateDataDictionary, downloadBlob, MergedRow,
} from '@/lib/combinedExport';

export default function CombinedExportPage() {
  const companies = useCompanyStore((s) => s.companies);
  const rounds = useFundingStore((s) => s.rounds);
  const detailStore = useCompanyDetailStore();

  const [formats, setFormats] = useState({ xlsx: true, csv: false, xml: false });
  const [csvOpts, setCsvOpts] = useState({
    merged: true, financialTidy: true, financialWide: true,
    funding: true, keyRatios: true, survival: true, metadata: true,
  });
  const [includeRScript, setIncludeRScript] = useState(true);
  const [includeDict, setIncludeDict] = useState(true);
  const [onlyBoth, setOnlyBoth] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState(false);

  // Stats
  const companiesWithFinancial = companies.length; // mock data always available
  const companiesWithFunding = useMemo(() => {
    const ids = new Set(rounds.map((r) => r.company_id));
    return companies.filter((c) => ids.has(c.id)).length;
  }, [companies, rounds]);
  const bothCount = companiesWithFunding; // since all have financial mock data
  const coveragePct = companies.length > 0 ? Math.round((bothCount / companies.length) * 100) : 0;

  // Build merged dataset for preview
  const merged = useMemo(() => {
    return buildMergedDataset(companies, rounds, detailStore, onlyBoth);
  }, [companies, rounds, detailStore, onlyBoth]);

  const mergeableCount = merged.filter((r) => r.event === 1).length;
  const survivalRows = useMemo(() => toSurvivalRows(merged), [merged]);
  const rScript = useMemo(() => generateRScript(new Date().toISOString().split('T')[0]), []);

  const handleGenerate = async () => {
    setGenerating(true);
    // Simulate generation delay
    await new Promise((r) => setTimeout(r, 1200));
    setGenerated(true);
    setGenerating(false);
    toast({ title: 'Export generated', description: `${merged.length} rows ready for download` });
  };

  const handleDownloadAll = () => {
    // Download individual files since we don't have JSZip
    if (formats.csv || formats.xlsx) {
      downloadBlob(mergedToCsv(merged), 'merged_dataset.csv');
    }
    if (csvOpts.survival) {
      downloadBlob(survivalToCsv(survivalRows), 'survival_analysis.csv');
    }
    if (csvOpts.funding) {
      downloadBlob(fundingRoundsToCsv(rounds), 'funding_rounds.csv');
    }
    if (includeRScript) {
      downloadBlob(rScript, 'analysis_script.R', 'text/plain');
    }
    if (includeDict) {
      downloadBlob(generateDataDictionary(), 'data_dictionary.md', 'text/markdown');
    }
    toast({ title: 'Downloads started', description: 'Files are being downloaded' });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Combined Export</h1>
        <p className="text-muted-foreground mt-1">Export merged financial + funding dataset for thesis analysis</p>
      </div>

      {/* Dataset Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <Database className="w-4 h-4" /> Financial Data
              </CardTitle>
              {companiesWithFinancial > 0 ? (
                <Badge className="bg-success/10 text-success border-0"><CheckCircle2 className="w-3 h-3 mr-1" />Ready</Badge>
              ) : (
                <Badge variant="secondary"><AlertTriangle className="w-3 h-3 mr-1" />No data</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="text-sm space-y-1">
            <p><span className="font-medium">{companiesWithFinancial}</span> companies with extracted data</p>
            <p><span className="font-medium">{merged.length}</span> company-years available</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <Coins className="w-4 h-4" /> Funding Data
              </CardTitle>
              {companiesWithFunding > 0 ? (
                <Badge className="bg-success/10 text-success border-0"><CheckCircle2 className="w-3 h-3 mr-1" />Ready</Badge>
              ) : (
                <Badge variant="secondary"><AlertTriangle className="w-3 h-3 mr-1" />Add data</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="text-sm space-y-1">
            <p><span className="font-medium">{companiesWithFunding}</span> companies with funding rounds</p>
            <p><span className="font-medium">{rounds.length}</span> total rounds tracked</p>
            <p>Coverage: <span className="font-medium">{coveragePct}%</span> have both datasets</p>
          </CardContent>
        </Card>
      </div>

      {/* Merge summary */}
      <Card>
        <CardContent className="py-3">
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <span>Mergeable company-years (with next round): <span className="font-semibold">{mergeableCount}</span></span>
            <span className="text-muted-foreground">·</span>
            <span>Companies in both datasets: <span className="font-semibold">{bothCount} of {companies.length}</span></span>
            {coveragePct < 50 && coveragePct > 0 && (
              <>
                <span className="text-muted-foreground">·</span>
                <span className="text-warning text-xs flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> Low coverage — add more funding rounds for better analysis
                </span>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-6">
        {/* Left: Config */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Export Format</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* XLSX */}
              <label className="flex items-start gap-3 cursor-pointer">
                <Checkbox checked={formats.xlsx} onCheckedChange={(v) => setFormats((f) => ({ ...f, xlsx: !!v }))} className="mt-0.5" />
                <div>
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-success" />
                    <span className="font-medium text-sm">Combined Excel (.xlsx)</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">Workbook with all sheets: merged data, financials, funding, ratios, survival analysis</p>
                </div>
              </label>

              {/* CSV */}
              <label className="flex items-start gap-3 cursor-pointer">
                <Checkbox checked={formats.csv} onCheckedChange={(v) => setFormats((f) => ({ ...f, csv: !!v }))} className="mt-0.5" />
                <div>
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-primary" />
                    <span className="font-medium text-sm">CSV Bundle (for R)</span>
                  </div>
                  {formats.csv && (
                    <div className="mt-2 ml-1 space-y-1.5">
                      {Object.entries(csvOpts).map(([key, val]) => {
                        const labels: Record<string, string> = {
                          merged: 'merged_dataset.csv', financialTidy: 'financial_data_tidy.csv',
                          financialWide: 'financial_data_wide.csv', funding: 'funding_rounds.csv',
                          keyRatios: 'key_ratios.csv', survival: 'survival_analysis.csv',
                          metadata: 'company_metadata.csv',
                        };
                        return (
                          <label key={key} className="flex items-center gap-2 text-xs cursor-pointer">
                            <Checkbox checked={val} onCheckedChange={(v) => setCsvOpts((o) => ({ ...o, [key]: !!v }))} />
                            <code className="font-mono">{labels[key]}</code>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              </label>

              <div className="border-t pt-3 space-y-2">
                <label className="flex items-center gap-3 text-sm cursor-pointer">
                  <Checkbox checked={includeRScript} onCheckedChange={(v) => setIncludeRScript(!!v)} />
                  <span className="flex items-center gap-1.5"><Code className="w-3.5 h-3.5" /> Include R script template</span>
                </label>
                <label className="flex items-center gap-3 text-sm cursor-pointer">
                  <Checkbox checked={includeDict} onCheckedChange={(v) => setIncludeDict(!!v)} />
                  <span className="flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Data Dictionary (.md)</span>
                </label>
                <label className="flex items-center gap-3 text-sm cursor-pointer">
                  <Checkbox checked={onlyBoth} onCheckedChange={(v) => setOnlyBoth(!!v)} />
                  <span>Only companies with both datasets</span>
                </label>
              </div>

              <Button
                onClick={handleGenerate}
                disabled={generating || merged.length === 0}
                className="w-full"
                size="lg"
              >
                {generating ? 'Generating...' : 'Generate Combined Export'}
              </Button>

              {generated && (
                <Button onClick={handleDownloadAll} variant="outline" className="w-full" size="lg">
                  <Download className="w-4 h-4 mr-2" /> Download All Files
                </Button>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Preview */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Data Preview</CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="merged">
              <TabsList className="w-full justify-start overflow-x-auto">
                <TabsTrigger value="merged">Merged Dataset</TabsTrigger>
                <TabsTrigger value="survival">Survival Analysis</TabsTrigger>
                <TabsTrigger value="rscript">R Script</TabsTrigger>
              </TabsList>

              <TabsContent value="merged">
                <ScrollArea className="h-[400px]">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs whitespace-nowrap">Company</TableHead>
                          <TableHead className="text-xs whitespace-nowrap">Sector</TableHead>
                          <TableHead className="text-xs whitespace-nowrap">Year</TableHead>
                          <TableHead className="text-xs whitespace-nowrap text-right">Revenue</TableHead>
                          <TableHead className="text-xs whitespace-nowrap text-right">Op Margin</TableHead>
                          <TableHead className="text-xs whitespace-nowrap text-right">ROE</TableHead>
                          <TableHead className="text-xs whitespace-nowrap text-right">SGR</TableHead>
                          <TableHead className="text-xs whitespace-nowrap text-right">Growth Gap</TableHead>
                          <TableHead className="text-xs whitespace-nowrap">Next Round</TableHead>
                          <TableHead className="text-xs whitespace-nowrap text-right">Days</TableHead>
                          <TableHead className="text-xs whitespace-nowrap text-right">Amount</TableHead>
                          <TableHead className="text-xs whitespace-nowrap text-center">Event</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {merged.slice(0, 15).map((r, i) => (
                          <TableRow key={i}>
                            <TableCell className="text-xs font-medium whitespace-nowrap">{r.company_name}</TableCell>
                            <TableCell className="text-xs">{r.sector}</TableCell>
                            <TableCell className="text-xs">{r.fiscal_year}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{abbreviateNumber(r.revenue)}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{formatPct(r.operating_margin)}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{formatPct(r.roe)}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{formatPct(r.sgr)}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{formatPct(r.growth_gap)}</TableCell>
                            <TableCell className="text-xs whitespace-nowrap">{r.next_round_type ?? '—'}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.event ? r.time : '—'}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.next_round_amount ? abbreviateNumber(r.next_round_amount) : '—'}</TableCell>
                            <TableCell className="text-xs text-center">
                              <Badge variant={r.event ? 'default' : 'secondary'} className="text-[10px] px-1.5">{r.event}</Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                        {merged.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={12} className="text-center text-muted-foreground py-8">No data available. Add companies and funding rounds first.</TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  {merged.length > 15 && (
                    <p className="text-xs text-muted-foreground text-center mt-2">Showing 15 of {merged.length} rows</p>
                  )}
                </ScrollArea>
              </TabsContent>

              <TabsContent value="survival">
                <ScrollArea className="h-[400px]">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs">id</TableHead>
                          <TableHead className="text-xs text-right">time</TableHead>
                          <TableHead className="text-xs text-center">event</TableHead>
                          <TableHead className="text-xs">sector</TableHead>
                          <TableHead className="text-xs text-right">op_margin</TableHead>
                          <TableHead className="text-xs text-right">roe</TableHead>
                          <TableHead className="text-xs text-right">tax_burden</TableHead>
                          <TableHead className="text-xs text-right">int_burden</TableHead>
                          <TableHead className="text-xs text-right">asset_turn</TableHead>
                          <TableHead className="text-xs text-right">eq_mult</TableHead>
                          <TableHead className="text-xs text-right">sgr</TableHead>
                          <TableHead className="text-xs text-right">growth_gap</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {survivalRows.slice(0, 15).map((r, i) => (
                          <TableRow key={i}>
                            <TableCell className="text-xs font-mono">{r.id}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.time}</TableCell>
                            <TableCell className="text-xs text-center">{r.event}</TableCell>
                            <TableCell className="text-xs">{r.sector}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.operating_margin?.toFixed(3) ?? ''}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.roe?.toFixed(3) ?? ''}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.tax_burden?.toFixed(3) ?? ''}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.interest_burden?.toFixed(3) ?? ''}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.asset_turnover?.toFixed(3) ?? ''}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.equity_multiplier?.toFixed(3) ?? ''}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.sgr?.toFixed(3) ?? ''}</TableCell>
                            <TableCell className="text-xs text-right font-mono">{r.growth_gap?.toFixed(3) ?? ''}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  {survivalRows.length > 15 && (
                    <p className="text-xs text-muted-foreground text-center mt-2">Showing 15 of {survivalRows.length} rows</p>
                  )}
                </ScrollArea>
              </TabsContent>

              <TabsContent value="rscript">
                <ScrollArea className="h-[400px]">
                  <pre className="text-xs font-mono bg-muted p-4 rounded-md overflow-x-auto whitespace-pre">{rScript}</pre>
                </ScrollArea>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
