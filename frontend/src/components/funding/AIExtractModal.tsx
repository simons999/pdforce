import { useState, useMemo } from 'react';
import { Sparkles, Check, AlertTriangle, X, Loader2, Link as LinkIcon, Users, FileText } from 'lucide-react';
import { useCompanyStore, Company } from '@/stores/useCompanyStore';
import { useFundingStore } from '@/stores/useFundingStore';
import { formatSEK } from '@/lib/formatters';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

// --- Types ---

interface ExtractedRound {
  id: string;
  round_type: string;
  date: string;
  amount: number;
  currency: string;
  amount_sek: number | null;
  lead_investor: string | null;
  other_investors: string | null;
  confidence: number;
  source_text: string;
  selected: boolean;
}

interface DetectedCompany {
  name: string;
  matched_company_id: string | null;
  confidence: number;
  rounds: ExtractedRound[];
  expanded: boolean;
}

interface ExtractionResult {
  companies_detected: DetectedCompany[];
}

// --- Mock extraction ---

async function extractFundingData(text: string, companies: Company[]): Promise<ExtractionResult> {
  // TODO: Replace with real API call — POST /api/v1/funding/ai-extract
  await new Promise((resolve) => setTimeout(resolve, 2000));

  // Try to match pasted text to a registered company by name
  const lowerText = text.toLowerCase();
  const matchedCompany = companies.find((c) => lowerText.includes(c.name.toLowerCase()));

  return {
    companies_detected: [
      {
        name: matchedCompany?.name || 'Unknown Company',
        matched_company_id: matchedCompany?.id || null,
        confidence: matchedCompany ? 0.95 : 0.4,
        expanded: true,
        rounds: [
          {
            id: crypto.randomUUID(),
            round_type: 'Seed',
            date: '2019-06-15',
            amount: 2_000_000,
            currency: 'USD',
            amount_sek: null,
            lead_investor: 'Nordic VC',
            other_investors: 'Angel Investor',
            confidence: 0.92,
            source_text: 'Seed Round - $2M - June 2019 - Led by Nordic VC',
            selected: true,
          },
          {
            id: crypto.randomUUID(),
            round_type: 'Series A',
            date: '2021-01-10',
            amount: 15_000_000,
            currency: 'USD',
            amount_sek: null,
            lead_investor: 'Big VC',
            other_investors: 'Nordic VC, Angel Investor',
            confidence: 0.88,
            source_text: 'Series A - $15M - January 2021 - Led by Big VC',
            selected: true,
          },
          {
            id: crypto.randomUUID(),
            round_type: 'Series B',
            date: '2023-03-20',
            amount: 45_000_000,
            currency: 'USD',
            amount_sek: null,
            lead_investor: 'Growth Fund',
            other_investors: null,
            confidence: 0.65,
            source_text: 'Series B - $45M - March 2023',
            selected: true,
          },
        ],
      },
    ],
  };
}

// --- Confidence badge ---

function ConfidenceBadge({ value }: { value: number }) {
  if (value >= 0.8)
    return <Badge variant="outline" className="text-xs bg-success/10 text-success border-success/30">High</Badge>;
  if (value >= 0.5)
    return <Badge variant="outline" className="text-xs bg-warning/10 text-warning border-warning/30">Medium</Badge>;
  return <Badge variant="outline" className="text-xs bg-destructive/10 text-destructive border-destructive/30">Low</Badge>;
}

// --- Component ---

interface Props {
  open: boolean;
  onClose: () => void;
}

export function AIExtractModal({ open, onClose }: Props) {
  const companies = useCompanyStore((s) => s.companies);
  const { addRound } = useFundingStore();

  const [inputTab, setInputTab] = useState('paste');
  const [text, setText] = useState('');
  const [batchText, setBatchText] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState('auto');
  const [isExtracting, setIsExtracting] = useState(false);
  const [result, setResult] = useState<ExtractionResult | null>(null);

  // Currency conversion rates
  const [rates, setRates] = useState<Record<string, number>>({ USD: 10.5, EUR: 11.2, GBP: 13.0 });

  const activeText = inputTab === 'paste' ? text : inputTab === 'batch' ? batchText : '';
  const charCount = activeText.length;

  // Unique non-SEK currencies in results
  const uniqueCurrencies = useMemo(() => {
    if (!result) return [];
    const set = new Set<string>();
    result.companies_detected.forEach((c) =>
      c.rounds.forEach((r) => { if (r.currency !== 'SEK') set.add(r.currency); })
    );
    return Array.from(set);
  }, [result]);

  const handleExtract = async () => {
    const source = inputTab === 'paste' ? text : batchText;
    if (!source.trim()) return;
    setIsExtracting(true);
    setResult(null);
    try {
      const res = await extractFundingData(source, companies);
      setResult(res);
    } catch {
      toast({ title: 'Extraction failed', description: 'Could not extract funding data from the text.', variant: 'destructive' });
    } finally {
      setIsExtracting(false);
    }
  };

  const toggleRound = (companyIdx: number, roundId: string) => {
    if (!result) return;
    setResult({
      ...result,
      companies_detected: result.companies_detected.map((c, ci) =>
        ci === companyIdx
          ? { ...c, rounds: c.rounds.map((r) => (r.id === roundId ? { ...r, selected: !r.selected } : r)) }
          : c
      ),
    });
  };

  const updateRoundField = (companyIdx: number, roundId: string, field: keyof ExtractedRound, value: any) => {
    if (!result) return;
    setResult({
      ...result,
      companies_detected: result.companies_detected.map((c, ci) =>
        ci === companyIdx
          ? { ...c, rounds: c.rounds.map((r) => (r.id === roundId ? { ...r, [field]: value } : r)) }
          : c
      ),
    });
  };

  const handleImport = (andContinue = false) => {
    if (!result) return;
    let importedCount = 0;
    let companyName = '';

    result.companies_detected.forEach((dc) => {
      const companyId = dc.matched_company_id;
      if (!companyId) return;
      companyName = dc.name;

      dc.rounds
        .filter((r) => r.selected)
        .forEach((r) => {
          const rate = r.currency === 'SEK' ? 1 : (rates[r.currency] || 1);
          const amountSek = r.amount_sek ?? Math.round(r.amount * rate);
          addRound({
            company_id: companyId,
            round_type: r.round_type,
            date: r.date,
            amount: r.amount,
            currency: r.currency,
            amount_sek: amountSek,
            valuation: null,
            lead_investor: r.lead_investor,
            other_investors: r.other_investors,
            source_url: null,
            notes: `AI extracted: "${r.source_text}"`,
          });
          importedCount++;
        });
    });

    toast({
      title: `Imported ${importedCount} funding round${importedCount !== 1 ? 's' : ''}`,
      description: companyName ? `For ${companyName}` : undefined,
    });

    if (andContinue) {
      setText('');
      setBatchText('');
      setResult(null);
    } else {
      onClose();
      setText('');
      setBatchText('');
      setResult(null);
    }
  };

  const selectedCount = result
    ? result.companies_detected.reduce((s, c) => s + c.rounds.filter((r) => r.selected).length, 0)
    : 0;

  const hasUnmatchedCompany = result?.companies_detected.some((c) => !c.matched_company_id);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[90vw] w-[1100px] max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-2">
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" />
            AI-Assisted Funding Data Extraction
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left column — Input */}
          <div className="w-1/2 border-r flex flex-col px-5 pb-5">
            <Tabs value={inputTab} onValueChange={setInputTab} className="flex-1 flex flex-col min-h-0">
              <TabsList className="mb-3 w-full">
                <TabsTrigger value="paste" className="flex-1 gap-1.5">
                  <FileText className="w-3.5 h-3.5" /> Paste Text
                </TabsTrigger>
                <TabsTrigger value="batch" className="flex-1 gap-1.5">
                  <Users className="w-3.5 h-3.5" /> Batch
                </TabsTrigger>
                <TabsTrigger value="url" className="flex-1 gap-1.5">
                  <LinkIcon className="w-3.5 h-3.5" /> From URL
                </TabsTrigger>
              </TabsList>

              <TabsContent value="paste" className="flex-1 flex flex-col min-h-0 mt-0">
                <Textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Paste text from Crunchbase, press articles, or any source containing funding information for one or more companies..."
                  className="flex-1 min-h-[250px] resize-none text-sm"
                />
                <p className="text-xs text-muted-foreground mt-1.5">
                  The AI will identify company names, round types, dates, and amounts from the text.
                  {charCount > 0 && <span className="ml-2 tabular-nums">{charCount.toLocaleString()} characters</span>}
                </p>
              </TabsContent>

              <TabsContent value="batch" className="flex-1 flex flex-col min-h-0 mt-0">
                <Textarea
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                  placeholder="Paste funding data for multiple companies. The AI will identify and separate them..."
                  className="flex-1 min-h-[250px] resize-none text-sm"
                />
                <p className="text-xs text-muted-foreground mt-1.5">
                  You can paste data for many companies at once. The AI will match them to your registered companies.
                  {batchText.length > 0 && <span className="ml-2 tabular-nums">{batchText.length.toLocaleString()} characters</span>}
                </p>
              </TabsContent>

              <TabsContent value="url" className="flex-1 flex flex-col min-h-0 mt-0">
                <Input
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://www.crunchbase.com/organization/..."
                  className="mb-2"
                />
                <div className="flex-1 flex items-center justify-center text-center p-6">
                  <div>
                    <LinkIcon className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                    <p className="text-sm text-muted-foreground">
                      URL fetching not available yet. Please copy-paste the page content instead using the "Paste Text" tab.
                    </p>
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            {/* Company selector + Extract button */}
            <div className="mt-3 space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Company (optional)</label>
                <Select value={selectedCompanyId} onValueChange={setSelectedCompanyId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Auto-detect" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto-detect</SelectItem>
                    {companies.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                onClick={handleExtract}
                disabled={isExtracting || (!text.trim() && !batchText.trim())}
                className="w-full"
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                    Analyzing text with AI...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-1.5" />
                    Extract Funding Data
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Right column — Results */}
          <div className="w-1/2 flex flex-col px-5 pb-5 min-h-0">
            <h3 className="text-sm font-semibold mb-3 mt-1">Extraction Results</h3>

            {isExtracting && (
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center">
                  <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">Analyzing text with AI...</p>
                  <p className="text-xs text-muted-foreground mt-1">Identifying companies, round types, dates, and amounts</p>
                </div>
              </div>
            )}

            {!isExtracting && !result && (
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center max-w-xs">
                  <Sparkles className="w-10 h-10 text-muted-foreground/20 mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">
                    Paste funding information on the left and click "Extract" to see results here.
                  </p>
                </div>
              </div>
            )}

            {!isExtracting && result && (
              <ScrollArea className="flex-1 -mx-5 px-5">
                <div className="space-y-4">
                  {result.companies_detected.map((dc, ci) => (
                    <div key={ci} className="border rounded-lg overflow-hidden">
                      {/* Company header */}
                      <div className="px-4 py-3 bg-muted/30 flex items-center justify-between">
                        <div>
                          <span className="font-medium text-sm">{dc.name}</span>
                          <span className="ml-2">
                            {dc.matched_company_id ? (
                              <Badge variant="outline" className="text-xs bg-success/10 text-success border-success/30">
                                <Check className="w-3 h-3 mr-1" /> Matched
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-xs bg-warning/10 text-warning border-warning/30">
                                <AlertTriangle className="w-3 h-3 mr-1" /> Not in registry
                              </Badge>
                            )}
                          </span>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {dc.rounds.length} round{dc.rounds.length !== 1 ? 's' : ''} extracted
                        </span>
                      </div>

                      {/* Rounds table */}
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-8">✓</TableHead>
                              <TableHead>#</TableHead>
                              <TableHead>Round Type</TableHead>
                              <TableHead>Date</TableHead>
                              <TableHead>Amount</TableHead>
                              <TableHead>Currency</TableHead>
                              <TableHead>Lead Investor</TableHead>
                              <TableHead>Confidence</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {dc.rounds.map((r, ri) => (
                              <TableRow key={r.id} className={cn(!r.selected && 'opacity-50')}>
                                <TableCell>
                                  <Checkbox
                                    checked={r.selected}
                                    onCheckedChange={() => toggleRound(ci, r.id)}
                                    disabled={!dc.matched_company_id}
                                  />
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">{ri + 1}</TableCell>
                                <TableCell>
                                  <Input
                                    value={r.round_type}
                                    onChange={(e) => updateRoundField(ci, r.id, 'round_type', e.target.value)}
                                    className="h-7 text-sm w-24"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="date"
                                    value={r.date}
                                    onChange={(e) => updateRoundField(ci, r.id, 'date', e.target.value)}
                                    className="h-7 text-sm w-32"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="number"
                                    value={r.amount}
                                    onChange={(e) => updateRoundField(ci, r.id, 'amount', Number(e.target.value))}
                                    className="h-7 text-sm w-28 font-mono"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    value={r.currency}
                                    onChange={(e) => updateRoundField(ci, r.id, 'currency', e.target.value)}
                                    className="h-7 text-sm w-14"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    value={r.lead_investor || ''}
                                    onChange={(e) => updateRoundField(ci, r.id, 'lead_investor', e.target.value || null)}
                                    className="h-7 text-sm w-28"
                                  />
                                </TableCell>
                                <TableCell>
                                  <ConfidenceBadge value={r.confidence} />
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  ))}

                  {/* Currency conversion */}
                  {uniqueCurrencies.length > 0 && (
                    <div className="border rounded-lg p-4 space-y-2">
                      <h4 className="text-sm font-medium">Currency Conversion to SEK</h4>
                      <p className="text-xs text-muted-foreground">
                        Enter exchange rates so amounts can be converted to SEK for analysis.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        {uniqueCurrencies.map((cur) => (
                          <div key={cur} className="flex items-center gap-1.5">
                            <span className="text-xs font-medium">{cur} → SEK:</span>
                            <Input
                              type="number"
                              step="0.1"
                              value={rates[cur] ?? ''}
                              onChange={(e) => setRates({ ...rates, [cur]: Number(e.target.value) })}
                              className="h-7 text-sm w-20 font-mono"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Error state for no extraction */}
                  {result.companies_detected.length === 0 && (
                    <div className="text-center py-8">
                      <X className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">
                        Could not extract funding data from this text. Try pasting more specific content with dates and amounts.
                      </p>
                    </div>
                  )}
                </div>
              </ScrollArea>
            )}

            {/* Action buttons */}
            {result && result.companies_detected.length > 0 && (
              <div className="flex items-center justify-between pt-4 border-t mt-3">
                <span className="text-xs text-muted-foreground">
                  {selectedCount} round{selectedCount !== 1 ? 's' : ''} selected
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleImport(true)}
                    disabled={selectedCount === 0 || hasUnmatchedCompany}
                  >
                    Import & Continue
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleImport(false)}
                    disabled={selectedCount === 0 || hasUnmatchedCompany}
                  >
                    Import Selected ({selectedCount})
                  </Button>
                </div>
              </div>
            )}

            {hasUnmatchedCompany && result && (
              <p className="text-xs text-warning mt-2">
                ⚠️ Some companies are not in the registry. Register them first to import their rounds.
              </p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
