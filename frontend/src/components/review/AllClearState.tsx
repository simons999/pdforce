import { Button } from '@/components/ui/button';
import { CheckCircle, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function AllClearState() {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="flex items-center justify-center w-16 h-16 rounded-full bg-success/10 mb-6">
        <CheckCircle className="w-8 h-8 text-success" />
      </div>
      <h2 className="text-xl font-semibold text-foreground mb-2">All Clear!</h2>
      <p className="text-muted-foreground mb-6">
        All extractions passed validation. No manual review needed.
      </p>
      <Button onClick={() => navigate('/step/6')}>
        Continue to Export
        <ArrowRight className="h-4 w-4 ml-1.5" />
      </Button>
    </div>
  );
}
