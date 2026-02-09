import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PartyPopper, Table2, BarChart3, FileText, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function PostExportSuccess() {
  const navigate = useNavigate();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 text-center justify-center py-4">
        <PartyPopper className="w-6 h-6 text-warning" />
        <h3 className="text-lg font-semibold text-foreground">Export complete! 🎉</h3>
      </div>

      <Card>
        <CardContent className="pt-6 space-y-4">
          <h4 className="text-sm font-medium text-foreground">Next Steps</h4>

          <div className="flex items-start gap-3">
            <Table2 className="w-4 h-4 text-primary mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium">Open in Excel</p>
              <p className="text-xs text-muted-foreground">Double-click the .xlsx file. All sheets are pre-formatted and ready to use.</p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <BarChart3 className="w-4 h-4 text-primary mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium">Open in R</p>
              <p className="text-xs text-muted-foreground font-mono">data &lt;- read.csv('financial_data_tidy.csv')</p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <FileText className="w-4 h-4 text-primary mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium">Thesis appendix</p>
              <p className="text-xs text-muted-foreground">The data_dictionary.md file documents all fields and methodology.</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Button variant="outline" className="w-full" onClick={() => navigate('/step/4')}>
        <RotateCcw className="w-4 h-4" />
        Start New Processing Run
      </Button>
    </div>
  );
}
