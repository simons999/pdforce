import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useReviewStore } from '@/stores/useReviewStore';
import { CheckCircle, RotateCcw, SkipForward } from 'lucide-react';
import { toast } from 'sonner';

interface ReviewActionsProps {
  pdfId: string;
}

export function ReviewActions({ pdfId }: ReviewActionsProps) {
  const [reprocessOpen, setReprocessOpen] = useState(false);
  const [hint, setHint] = useState('');
  const approveItem = useReviewStore((s) => s.approveItem);
  const reprocessItem = useReviewStore((s) => s.reprocessItem);
  const goToNext = useReviewStore((s) => s.goToNext);

  const handleApprove = () => {
    approveItem(pdfId);
    toast.success('Item approved', { duration: 2000 });
  };

  const handleReprocess = () => {
    reprocessItem(pdfId);
    setReprocessOpen(false);
    setHint('');
    toast.info('Sent for reprocessing', { duration: 2000 });
  };

  const handleSkip = () => {
    goToNext();
  };

  return (
    <>
      <div className="flex items-center gap-2 pt-3 border-t">
        <Button className="bg-success hover:bg-success/90 text-success-foreground" onClick={handleApprove}>
          <CheckCircle className="h-4 w-4 mr-1.5" />
          Approve
        </Button>
        <Button variant="secondary" onClick={() => setReprocessOpen(true)}>
          <RotateCcw className="h-4 w-4 mr-1.5" />
          Reprocess
        </Button>
        <Button variant="outline" onClick={handleSkip}>
          <SkipForward className="h-4 w-4 mr-1.5" />
          Skip for Now
        </Button>
      </div>

      <Dialog open={reprocessOpen} onOpenChange={setReprocessOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reprocess with AI</DialogTitle>
            <DialogDescription>
              Send this PDF back for another extraction attempt. Optionally add a hint to guide the AI.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder="Add a hint for the AI (optional). E.g., 'The equity value includes minority interest on a separate line.'"
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            rows={3}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReprocessOpen(false)}>Cancel</Button>
            <Button onClick={handleReprocess}>Send for Reprocessing</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
