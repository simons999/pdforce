import { useState, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ChevronDown, Plus, Pencil, Trash2, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useKnowledgeBaseStore, FIELD_OPTIONS, type TermMapping } from '@/stores/useKnowledgeBaseStore';
import { toast } from 'sonner';

function ConfidenceBar({ confidence }: { confidence: number }) {
  const pct = Math.round(confidence * 100);
  const color = confidence > 0.8 ? 'bg-success' : confidence > 0.5 ? 'bg-warning' : 'bg-destructive';
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
        <div className={cn('h-full rounded-full transition-all', color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">{pct}%</span>
    </div>
  );
}

function SourceBadge({ source }: { source: string }) {
  if (source === 'ai_learned') return <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-xs">AI Learned</Badge>;
  if (source === 'manual') return <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs">Manual</Badge>;
  return <Badge variant="outline" className="text-xs text-muted-foreground">Default</Badge>;
}

export function TermMappingsTab() {
  const terms = useKnowledgeBaseStore((s) => s.terms);
  const defaultTerms = useMemo(() => terms.filter((t) => t.source === 'default'), [terms]);
  const learnedTerms = useMemo(() => terms.filter((t) => t.source !== 'default'), [terms]);
  const addTerm = useKnowledgeBaseStore((s) => s.addTerm);
  const updateTerm = useKnowledgeBaseStore((s) => s.updateTerm);
  const deleteTerm = useKnowledgeBaseStore((s) => s.deleteTerm);

  const [defaultsOpen, setDefaultsOpen] = useState(false);
  const [defaultSearch, setDefaultSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<TermMapping | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({ term: '', maps_to: '', category: '' as string, note: '' });

  const filteredDefaults = defaultSearch
    ? defaultTerms.filter((t) => t.term.toLowerCase().includes(defaultSearch.toLowerCase()) || t.maps_to.toLowerCase().includes(defaultSearch.toLowerCase()))
    : defaultTerms;

  const openAdd = () => {
    setForm({ term: '', maps_to: '', category: '', note: '' });
    setAddOpen(true);
  };

  const openEdit = (item: TermMapping) => {
    setForm({ term: item.term, maps_to: item.maps_to, category: item.category, note: item.note || '' });
    setEditItem(item);
  };

  const handleSave = () => {
    if (!form.term.trim() || !form.maps_to || !form.category) return;
    const fieldOpt = FIELD_OPTIONS.find((f) => f.value === form.maps_to);
    if (editItem) {
      updateTerm(editItem.id, { term: form.term, maps_to: form.maps_to, maps_to_label: fieldOpt?.label || form.maps_to, category: form.category as any, note: form.note || undefined });
      setEditItem(null);
      toast.success('Term updated');
    } else {
      addTerm({ term: form.term, maps_to: form.maps_to, maps_to_label: fieldOpt?.label || form.maps_to, category: form.category as any, note: form.note || undefined });
      setAddOpen(false);
      toast.success('Term added');
    }
  };

  const handleDelete = () => {
    if (deleteId) {
      deleteTerm(deleteId);
      setDeleteId(null);
      toast.success('Term deleted');
    }
  };

  const deleteItem = deleteId ? learnedTerms.find((t) => t.id === deleteId) : null;

  return (
    <div className="space-y-6">
      {/* Default Mappings */}
      <Collapsible open={defaultsOpen} onOpenChange={setDefaultsOpen}>
        <CollapsibleTrigger className="flex items-center gap-2 text-sm font-semibold text-foreground hover:text-primary transition-colors">
          <ChevronDown className={cn('h-4 w-4 transition-transform', !defaultsOpen && '-rotate-90')} />
          Default Mappings ({defaultTerms.length})
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-3 space-y-3">
          <p className="text-xs text-muted-foreground">These are the default mappings from the financial schema. They cannot be modified.</p>
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input className="pl-9 h-8 text-sm" placeholder="Filter terms..." value={defaultSearch} onChange={(e) => setDefaultSearch(e.target.value)} />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Swedish Term</TableHead>
                <TableHead>Maps To</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Confidence</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredDefaults.map((t) => (
                <TableRow key={t.id} className="bg-muted/30">
                  <TableCell className="font-medium">{t.term}</TableCell>
                  <TableCell className="text-sm">{t.maps_to_label}</TableCell>
                  <TableCell><Badge variant="outline" className="text-xs">{t.category === 'income_statement' ? 'Income Statement' : 'Balance Sheet'}</Badge></TableCell>
                  <TableCell><ConfidenceBar confidence={t.confidence} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CollapsibleContent>
      </Collapsible>

      {/* Learned Mappings */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">Learned Mappings ({learnedTerms.length})</h3>
          <Button size="sm" onClick={openAdd}><Plus className="h-3.5 w-3.5 mr-1" />Add Term</Button>
        </div>

        {learnedTerms.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No learned terms yet. The AI will discover new terms as it processes PDFs.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Swedish Term</TableHead>
                <TableHead>Maps To</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Confidence</TableHead>
                <TableHead>Seen</TableHead>
                <TableHead>Source</TableHead>
                <TableHead className="w-[80px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {learnedTerms.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">{t.term}</TableCell>
                  <TableCell className="text-sm">{t.maps_to_label}</TableCell>
                  <TableCell><Badge variant="outline" className="text-xs">{t.category === 'income_statement' ? 'Income Statement' : 'Balance Sheet'}</Badge></TableCell>
                  <TableCell><ConfidenceBar confidence={t.confidence} /></TableCell>
                  <TableCell className="tabular-nums text-sm">{t.times_seen}</TableCell>
                  <TableCell><SourceBadge source={t.source} /></TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(t)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => setDeleteId(t.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={addOpen || !!editItem} onOpenChange={(open) => { if (!open) { setAddOpen(false); setEditItem(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editItem ? 'Edit Term Mapping' : 'Add Term Mapping'}</DialogTitle>
            <DialogDescription>Map a Swedish financial term to a standard field.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Swedish Term</label>
              <Input value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} placeholder="e.g., Summa intäkter" />
            </div>
            <div>
              <label className="text-sm font-medium">Maps To</label>
              <Select value={form.maps_to} onValueChange={(v) => setForm({ ...form, maps_to: v })}>
                <SelectTrigger><SelectValue placeholder="Select field..." /></SelectTrigger>
                <SelectContent>
                  {FIELD_OPTIONS.map((f) => (
                    <SelectItem key={f.value} value={f.value}>{f.value} — {f.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Category</label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue placeholder="Select category..." /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="income_statement">Income Statement</SelectItem>
                  <SelectItem value="balance_sheet">Balance Sheet</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Note (optional)</label>
              <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Additional context..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setAddOpen(false); setEditItem(null); }}>Cancel</Button>
            <Button onClick={handleSave} disabled={!form.term.trim() || !form.maps_to || !form.category}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete mapping?</AlertDialogTitle>
            <AlertDialogDescription>
              Delete mapping &quot;{deleteItem?.term}&quot;? The AI may rediscover this term during future processing.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
