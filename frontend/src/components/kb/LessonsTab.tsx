import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Plus, Pencil, Trash2, ThumbsUp, ThumbsDown, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useKnowledgeBaseStore, type Lesson } from '@/stores/useKnowledgeBaseStore';
import { toast } from 'sonner';

const CATEGORY_CONFIG: Record<Lesson['category'], { label: string; color: string }> = {
  extraction: { label: 'Extraction', color: 'bg-primary/10 text-primary border-primary/30' },
  validation: { label: 'Validation', color: 'bg-success/10 text-success border-success/30' },
  term_mapping: { label: 'Term Mapping', color: 'bg-purple-100 text-purple-700 border-purple-300' },
  unit: { label: 'Unit', color: 'bg-warning/10 text-warning border-warning/30' },
  format: { label: 'Format', color: 'bg-cyan-100 text-cyan-700 border-cyan-300' },
  general: { label: 'General', color: 'bg-muted text-muted-foreground border-border' },
};

function SourceBadge({ source }: { source: string }) {
  if (source === 'ai') return <span className="text-xs text-muted-foreground">Source: AI</span>;
  if (source === 'manual') return <span className="text-xs text-muted-foreground">Source: Manual</span>;
  return <span className="text-xs text-muted-foreground">Source: Default</span>;
}

export function LessonsTab() {
  const lessons = useKnowledgeBaseStore((s) => s.lessons);
  const addLesson = useKnowledgeBaseStore((s) => s.addLesson);
  const deleteLesson = useKnowledgeBaseStore((s) => s.deleteLesson);
  const rateLesson = useKnowledgeBaseStore((s) => s.rateLesson);

  const [filterCategory, setFilterCategory] = useState('all');
  const [filterRating, setFilterRating] = useState('all');
  const [filterSource, setFilterSource] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [addOpen, setAddOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({ category: '' as string, issue: '', solution: '' });

  let filtered = [...lessons];
  if (filterCategory !== 'all') filtered = filtered.filter((l) => l.category === filterCategory);
  if (filterRating !== 'all') filtered = filtered.filter((l) => l.rating === filterRating);
  if (filterSource !== 'all') filtered = filtered.filter((l) => l.source === filterSource);
  if (sortBy === 'referenced') filtered.sort((a, b) => b.times_referenced - a.times_referenced);
  else if (sortBy === 'category') filtered.sort((a, b) => a.category.localeCompare(b.category));

  const handleAdd = () => {
    if (!form.category || !form.issue.trim() || !form.solution.trim()) return;
    addLesson({ category: form.category as Lesson['category'], issue: form.issue, solution: form.solution });
    setAddOpen(false);
    setForm({ category: '', issue: '', solution: '' });
    toast.success('Lesson added');
  };

  const handleDelete = () => {
    if (deleteId) { deleteLesson(deleteId); setDeleteId(null); toast.success('Lesson deleted'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={filterCategory} onValueChange={setFilterCategory}>
            <SelectTrigger className="w-[150px] h-8 text-xs"><SelectValue placeholder="Category" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {Object.entries(CATEGORY_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterRating} onValueChange={setFilterRating}>
            <SelectTrigger className="w-[140px] h-8 text-xs"><SelectValue placeholder="Rating" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Ratings</SelectItem>
              <SelectItem value="useful">Useful</SelectItem>
              <SelectItem value="unrated">Unrated</SelectItem>
              <SelectItem value="needs_revision">Needs Revision</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterSource} onValueChange={setFilterSource}>
            <SelectTrigger className="w-[130px] h-8 text-xs"><SelectValue placeholder="Source" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Sources</SelectItem>
              <SelectItem value="ai">AI Learned</SelectItem>
              <SelectItem value="manual">Manual</SelectItem>
              <SelectItem value="default">Default</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="w-[150px] h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">Most Recent</SelectItem>
              <SelectItem value="referenced">Most Referenced</SelectItem>
              <SelectItem value="category">By Category</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button size="sm" onClick={() => setAddOpen(true)}><Plus className="h-3.5 w-3.5 mr-1" />Add Lesson</Button>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">No lessons recorded yet. The AI will start learning as it processes PDFs. You can also add lessons manually to guide the AI.</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((lesson) => {
            const cat = CATEGORY_CONFIG[lesson.category];
            return (
              <Card key={lesson.id}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className={cn('text-xs', cat.color)}>{cat.label}</Badge>
                      </div>
                      <p className="text-sm font-medium text-foreground">{lesson.issue}</p>
                      <p className="text-sm text-muted-foreground">{lesson.solution}</p>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <SourceBadge source={lesson.source} />
                        <span>{new Date(lesson.discovered_at).toLocaleDateString()}</span>
                        {lesson.company_name && <span>{lesson.company_name}</span>}
                        <span>{lesson.times_referenced} times referenced</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <div className="flex items-center gap-1">
                        <Button variant={lesson.rating === 'useful' ? 'default' : 'ghost'} size="icon" className={cn('h-7 w-7', lesson.rating === 'useful' && 'bg-success hover:bg-success/90')} onClick={() => rateLesson(lesson.id, lesson.rating === 'useful' ? 'unrated' : 'useful')}>
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant={lesson.rating === 'needs_revision' ? 'default' : 'ghost'} size="icon" className={cn('h-7 w-7', lesson.rating === 'needs_revision' && 'bg-warning hover:bg-warning/90')} onClick={() => rateLesson(lesson.id, lesson.rating === 'needs_revision' ? 'unrated' : 'needs_revision')}>
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => setDeleteId(lesson.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Lesson</DialogTitle>
            <DialogDescription>Record a lesson to guide the AI.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Category</label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue placeholder="Select category..." /></SelectTrigger>
                <SelectContent>
                  {Object.entries(CATEGORY_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Issue</label>
              <Textarea value={form.issue} onChange={(e) => setForm({ ...form, issue: e.target.value })} placeholder="What problem or pattern did you notice?" rows={2} />
            </div>
            <div>
              <label className="text-sm font-medium">Solution</label>
              <Textarea value={form.solution} onChange={(e) => setForm({ ...form, solution: e.target.value })} placeholder="How should the AI handle this?" rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={handleAdd} disabled={!form.category || !form.issue.trim() || !form.solution.trim()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete lesson?</AlertDialogTitle><AlertDialogDescription>This action cannot be undone.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
