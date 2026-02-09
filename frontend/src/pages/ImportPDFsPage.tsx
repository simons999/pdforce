import { useNavigate } from 'react-router-dom';
import { useAppStore } from '@/stores/useAppStore';
import { usePDFStore } from '@/stores/usePDFStore';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ByCompanyTab } from '@/components/pdfs/ByCompanyTab';
import { BulkInboxTab } from '@/components/pdfs/BulkInboxTab';
import { CompletenessDashboard } from '@/components/pdfs/CompletenessDashboard';

export default function ImportPDFsPage() {
  const navigate = useNavigate();
  const { completeStep, advanceToNextStep, setCurrentStep } = useAppStore();
  const { hasAnyPDFs } = usePDFStore();

  const canContinue = hasAnyPDFs();

  const handleContinue = () => {
    completeStep(3);
    advanceToNextStep();
    setCurrentStep(4);
    navigate('/step/4');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-foreground">Import Annual Reports</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Upload PDF annual reports (årsredovisningar) for your registered companies.
        </p>
      </div>

      <Tabs defaultValue="by-company">
        <TabsList>
          <TabsTrigger value="by-company">By Company</TabsTrigger>
          <TabsTrigger value="bulk-inbox">Bulk Inbox</TabsTrigger>
        </TabsList>
        <TabsContent value="by-company">
          <ByCompanyTab />
        </TabsContent>
        <TabsContent value="bulk-inbox">
          <BulkInboxTab />
        </TabsContent>
      </Tabs>

      <Separator />

      <CompletenessDashboard />

      {/* Continue */}
      <div className="flex items-center justify-end gap-4 pt-2">
        <p className="text-sm text-muted-foreground">
          You can always come back to upload more reports later
        </p>
        <Button onClick={handleContinue} disabled={!canContinue}>
          Continue to Next Step →
        </Button>
      </div>
    </div>
  );
}
