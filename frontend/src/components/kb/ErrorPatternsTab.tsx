import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Plus, Trash2 } from 'lucide-react';
import { useKnowledgeBaseStore } from '@/stores/useKnowledgeBaseStore';
import { toast } from 'sonner';

export function ErrorPatternsTab() {
  const errorPatterns = useKnowledgeBaseStore((s) => s.errorPatterns);
  const addErrorPattern = useKnowledgeBaseStore((s) => s.addErrorPattern);
  const deleteErrorPattern = useKnowledgeBaseStore((s) => s.deleteErrorPattern);

  const [addOpen, setAddOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({ pattern: '', fix: '', auto_fixable: false });

  const handleAdd = () => {
    if (!form.pattern.trim() || !form.fix.trim()) return;
    addErrorPattern(form);
    setAddOpen(false);
    setForm({ pattern: '', fix: '', auto_fixable: false });
    toast.success('Error pattern added');
  };

  const handleDelete = () => {
    if (deleteId) { deleteErrorPattern(deleteId); setDeleteId(null); toast.success('Pattern deleted'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setAddOpen(true)}><Plus className="h-3.5 w-3.5 mr-1" />Add Pattern</Button>
      </div>

      {errorPatterns.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">No error patterns recorded yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Pattern</TableHead>
              <TableHead>Fix</TableHead>
              <TableHead className="w-[80px]">Occurrences</TableHead>
              <TableHead className="w-[100px]">Auto-fixable</TableHead>
              <TableHead className="w-[100px]">Last Seen</TableHead>
              <TableHead className="w-[50px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {errorPatterns.map((ep) => (
              <TableRow key={ep.id}>
                <TableCell className="text-sm font-medium">{ep.pattern}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{ep.fix}</TableCell>
                <TableCell className="tabular-nums text-sm">{ep.occurrences}</TableCell>
                <TableCell>
                  <Badge variant="outline" className={ep.auto_fixable ? 'bg-success/10 text-success border-success/30 text-xs' : 'text-xs'}>
                    {ep.auto_fixable ? '✅ Yes' : '❌ No'}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{ep.last_seen}</TableCell>
                <TableCell>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => setDeleteId(ep.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Error Pattern</DialogTitle>
            <DialogDescription>Record a recurring error pattern and its fix.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Pattern</label>
              <Textarea value={form.pattern} onChange={(e) => setForm({ ...form, pattern: e.target.value })} placeholder="Describe the error pattern" rows={2} />
            </div>
            <div>
              <label className="text-sm font-medium">Fix</label>
              <Textarea value={form.fix} onChange={(e) => setForm({ ...form, fix: e.target.value })} placeholder="How to fix it" rows={2} />
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={form.auto_fixable} onCheckedChange={(v) => setForm({ ...form, auto_fixable: v })} />
              <label className="text-sm">Auto-fixable</label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={handleAdd} disabled={!form.pattern.trim() || !form.fix.trim()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete pattern?</AlertDialogTitle><AlertDialogDescription>This action cannot be undone.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
