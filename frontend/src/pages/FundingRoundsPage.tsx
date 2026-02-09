import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Upload, Search, ChevronRight, Pencil, Trash2, Coins, Sparkles } from 'lucide-react';
import { format } from 'date-fns';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { useFundingStore, FundingRound } from '@/stores/useFundingStore';
import { formatSEK } from '@/lib/formatters';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { AddFundingRoundModal } from '@/components/funding/AddFundingRoundModal';
import { FundingCSVImportModal } from '@/components/funding/FundingCSVImportModal';
import { AIExtractModal } from '@/components/funding/AIExtractModal';

type SortField = 'name' | 'totalRaised' | 'roundCount' | 'latestDate';

export default function FundingRoundsPage() {
  const navigate = useNavigate();
  const companies = useCompanyStore((s) => s.companies);
  const { getSectorLabel, getSectorColor } = useSectorStore();
  const { rounds, getRoundsForCompany, deleteRound } = useFundingStore();

  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [expandedCompany, setExpandedCompany] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [aiExtractOpen, setAiExtractOpen] = useState(false);
  const [editRound, setEditRound] = useState<FundingRound | null>(null);
  const [addForCompany, setAddForCompany] = useState<string | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<FundingRound | null>(null);

  const sectors = useSectorStore((s) => s.sectors);

  // Build company funding summaries
  const companySummaries = useMemo(() => {
    return companies.map((c) => {
      const cRounds = getRoundsForCompany(c.id);
      const totalRaised = cRounds.reduce((s, r) => s + r.amount_sek, 0);
      const latest = cRounds[cRounds.length - 1] ?? null;
      const status = cRounds.length === 0 ? 'no_data' : 'complete';

      return {
        ...c,
        rounds: cRounds,
        roundCount: cRounds.length,
        totalRaised,
        latestRound: latest,
        latestDate: latest ? latest.date : '',
        status,
      };
    });
  }, [companies, rounds]);

  // Filter + sort
  const filtered = useMemo(() => {
    let result = companySummaries;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((c) => c.name.toLowerCase().includes(q));
    }
    if (sectorFilter !== 'all') result = result.filter((c) => c.sector === sectorFilter);
    if (statusFilter === 'has_data') result = result.filter((c) => c.roundCount > 0);
    if (statusFilter === 'no_data') result = result.filter((c) => c.roundCount === 0);

    result.sort((a, b) => {
      let av: any, bv: any;
      switch (sortField) {
        case 'name': av = a.name.toLowerCase(); bv = b.name.toLowerCase(); break;
        case 'totalRaised': av = a.totalRaised; bv = b.totalRaised; break;
        case 'roundCount': av = a.roundCount; bv = b.roundCount; break;
        case 'latestDate': av = a.latestDate; bv = b.latestDate; break;
      }
      if (typeof av === 'string') return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      return sortDir === 'asc' ? av - bv : bv - av;
    });
    return result;
  }, [companySummaries, search, sectorFilter, statusFilter, sortField, sortDir]);

  // Stats
  const withData = companySummaries.filter((c) => c.roundCount > 0).length;
  const totalRounds = rounds.length;
  const withoutData = companySummaries.length - withData;

  const handleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
  };

  const handleDeleteConfirm = () => {
    if (deleteTarget) {
      deleteRound(deleteTarget.id);
      setDeleteTarget(null);
    }
  };

  const handleAddForCompany = (companyId: string) => {
    setAddForCompany(companyId);
    setAddModalOpen(true);
  };

  if (companies.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center">
        <Coins className="w-16 h-16 text-muted-foreground/30 mb-4" />
        <h2 className="text-xl font-semibold mb-2">No companies registered</h2>
        <p className="text-muted-foreground max-w-md mb-4">
          Add companies in the Company Registry (Step 2) first. FundFlow shares the same company database.
        </p>
        <Button onClick={() => navigate('/step/2')}>Go to Company Registry</Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">FundFlow — Funding Round Tracker</h1>
          <p className="text-muted-foreground mt-1">
            Track funding rounds for your registered companies. Data will be merged with financial extractions on export.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button onClick={() => { setAddForCompany(undefined); setEditRound(null); setAddModalOpen(true); }} className="min-h-[44px] md:min-h-0">
            <Plus className="w-4 h-4 mr-1.5" /> Add Funding Round
          </Button>
          <Button variant="outline" onClick={() => setAiExtractOpen(true)} className="min-h-[44px] md:min-h-0">
            <Sparkles className="w-4 h-4 mr-1.5" /> AI Extract
          </Button>
          <Button variant="outline" onClick={() => setCsvModalOpen(true)} className="min-h-[44px] md:min-h-0">
            <Upload className="w-4 h-4 mr-1.5" /> Import from CSV
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Card className="shadow-none">
          <CardContent className="px-4 py-3">
            <p className="text-xs text-muted-foreground">Companies with funding data</p>
            <p className="text-xl font-semibold">{withData} <span className="text-sm text-muted-foreground font-normal">of {companySummaries.length}</span></p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="px-4 py-3">
            <p className="text-xs text-muted-foreground">Total rounds tracked</p>
            <p className="text-xl font-semibold">{totalRounds}</p>
          </CardContent>
        </Card>
        <Card className="shadow-none cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => setStatusFilter(statusFilter === 'no_data' ? 'all' : 'no_data')}>
          <CardContent className="px-4 py-3">
            <p className="text-xs text-muted-foreground">Without funding data</p>
            <p className={cn('text-xl font-semibold', withoutData > 0 && 'text-warning')}>{withoutData}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search companies..." className="pl-9" />
        </div>
        <Select value={sectorFilter} onValueChange={setSectorFilter}>
          <SelectTrigger className="w-40"><SelectValue placeholder="All Sectors" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sectors</SelectItem>
            {sectors.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="has_data">Has Data</SelectItem>
            <SelectItem value="no_data">No Data</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Company Funding Table */}
      <div className="border rounded-lg overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8"></TableHead>
              <TableHead className="cursor-pointer select-none" onClick={() => handleSort('name')}>Company</TableHead>
              <TableHead>Sector</TableHead>
              <TableHead className="cursor-pointer select-none" onClick={() => handleSort('roundCount')}>Rounds</TableHead>
              <TableHead className="cursor-pointer select-none" onClick={() => handleSort('totalRaised')}>Total Raised</TableHead>
              <TableHead className="cursor-pointer select-none" onClick={() => handleSort('latestDate')}>Latest Round</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((c) => {
              const isExpanded = expandedCompany === c.id;
              const sectorColor = getSectorColor(c.sector);
              return (
                <CompanyFundingRow
                  key={c.id}
                  company={c}
                  sectorLabel={getSectorLabel(c.sector)}
                  sectorColor={sectorColor}
                  rounds={c.rounds}
                  totalRaised={c.totalRaised}
                  latestRound={c.latestRound}
                  status={c.status}
                  isExpanded={isExpanded}
                  onToggle={() => setExpandedCompany(isExpanded ? null : c.id)}
                  onAddRound={() => handleAddForCompany(c.id)}
                  onEditRound={(r) => { setEditRound(r); setAddForCompany(c.id); setAddModalOpen(true); }}
                  onDeleteRound={(r) => setDeleteTarget(r)}
                />
              );
            })}
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                  No companies match your filters
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Modals */}
      <AddFundingRoundModal
        open={addModalOpen}
        onClose={() => { setAddModalOpen(false); setEditRound(null); setAddForCompany(undefined); }}
        editRound={editRound}
        preselectedCompanyId={addForCompany}
      />
      <FundingCSVImportModal open={csvModalOpen} onClose={() => setCsvModalOpen(false)} />
      <AIExtractModal open={aiExtractOpen} onClose={() => setAiExtractOpen(false)} />

      {/* Delete confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Funding Round</AlertDialogTitle>
            <AlertDialogDescription>
              Delete {deleteTarget?.round_type} round? This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteConfirm} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// --- Sub-component for expandable company row ---

interface CompanyRowProps {
  company: { id: string; name: string; sector: string };
  sectorLabel: string;
  sectorColor: string;
  rounds: FundingRound[];
  totalRaised: number;
  latestRound: FundingRound | null;
  status: string;
  isExpanded: boolean;
  onToggle: () => void;
  onAddRound: () => void;
  onEditRound: (r: FundingRound) => void;
  onDeleteRound: (r: FundingRound) => void;
}

function CompanyFundingRow({
  company, sectorLabel, sectorColor, rounds, totalRaised, latestRound, status,
  isExpanded, onToggle, onAddRound, onEditRound, onDeleteRound,
}: CompanyRowProps) {
  const statusBadge = status === 'complete'
    ? <Badge variant="outline" className="text-xs bg-success/10 text-success border-success/30">Complete</Badge>
    : <Badge variant="outline" className="text-xs bg-muted text-muted-foreground">No data</Badge>;

  return (
    <>
      <TableRow className="cursor-pointer hover:bg-muted/30" onClick={onToggle}>
        <TableCell className="w-8 px-2">
          <ChevronRight className={cn('w-4 h-4 text-muted-foreground transition-transform', isExpanded && 'rotate-90')} />
        </TableCell>
        <TableCell className="font-medium">{company.name}</TableCell>
        <TableCell>
          <span className="inline-flex items-center gap-1.5 text-sm">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: `hsl(${sectorColor})` }} />
            {sectorLabel}
          </span>
        </TableCell>
        <TableCell className="tabular-nums">{rounds.length}</TableCell>
        <TableCell className="font-mono text-sm">
          {totalRaised > 0 ? `${formatSEK(totalRaised)} SEK` : '—'}
        </TableCell>
        <TableCell className="text-sm">
          {latestRound ? `${latestRound.round_type} (${new Date(latestRound.date).getFullYear()})` : '—'}
        </TableCell>
        <TableCell>{statusBadge}</TableCell>
      </TableRow>

      {isExpanded && (
        <TableRow className="bg-muted/20">
          <TableCell colSpan={7} className="p-0">
            <div className="px-4 py-3 pl-10">
              {rounds.length > 0 ? (
                <div className="overflow-x-auto border rounded-lg mb-3">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8">#</TableHead>
                        <TableHead>Round Type</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Valuation</TableHead>
                        <TableHead>Lead Investor</TableHead>
                        <TableHead>Source</TableHead>
                        <TableHead>Days Since Prev</TableHead>
                        <TableHead className="w-20">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rounds.map((r, i) => (
                        <TableRow key={r.id}>
                          <TableCell className="text-muted-foreground text-xs">{i + 1}</TableCell>
                          <TableCell className="font-medium text-sm">{r.round_type}</TableCell>
                          <TableCell className="font-mono text-sm">{format(new Date(r.date), 'yyyy-MM-dd')}</TableCell>
                          <TableCell className="font-mono text-sm">
                            {formatSEK(r.amount)} {r.currency}
                            {r.currency !== 'SEK' && r.amount_sek > 0 && (
                              <span className="block text-xs text-muted-foreground">≈{formatSEK(r.amount_sek)} SEK</span>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-sm">{r.valuation ? formatSEK(r.valuation) : '—'}</TableCell>
                          <TableCell className="text-sm">{r.lead_investor || '—'}</TableCell>
                          <TableCell className="text-sm">
                            {r.source_url ? (
                              <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
                                Link
                              </a>
                            ) : '—'}
                          </TableCell>
                          <TableCell className="text-sm tabular-nums">
                            {r.days_since_previous != null ? `${r.days_since_previous} days` : '—'}
                          </TableCell>
                          <TableCell>
                            <div className="flex gap-1">
                              <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={(e) => { e.stopPropagation(); onEditRound(r); }}>
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); onDeleteRound(r); }}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground mb-3">No funding rounds recorded for this company.</p>
              )}
              <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); onAddRound(); }}>
                <Plus className="w-3.5 h-3.5 mr-1" /> Add Round
              </Button>
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
