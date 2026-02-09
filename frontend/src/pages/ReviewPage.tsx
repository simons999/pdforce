import { useEffect } from 'react';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ReviewSummaryBar } from '@/components/review/ReviewSummaryBar';
import { ReviewQueue } from '@/components/review/ReviewQueue';
import { PDFViewer } from '@/components/review/PDFViewer';
import { ErrorSummary } from '@/components/review/ErrorSummary';
import { ExtractedDataPanel } from '@/components/review/ExtractedDataPanel';
import { ReviewActions } from '@/components/review/ReviewActions';
import { AllClearState } from '@/components/review/AllClearState';
import { useReviewStore } from '@/stores/useReviewStore';
import { useCompanyStore } from '@/stores/useCompanyStore';

export default function ReviewPage() {
  const items = useReviewStore((s) => s.items);
  const filteredItems = useReviewStore((s) => s.getFilteredItems());
  const currentIndex = useReviewStore((s) => s.currentIndex);
  const generateMockData = useReviewStore((s) => s.generateMockData);
  const companies = useCompanyStore((s) => s.companies);

  // Generate mock data if empty and companies exist
  useEffect(() => {
    if (items.length === 0 && companies.length > 0) {
      generateMockData(companies.map((c) => ({ id: c.id, name: c.name, sector: c.sector })));
    }
  }, [items.length, companies.length, generateMockData]);

  const pendingItems = items.filter((i) => i.status === 'pending');
  const currentItem = filteredItems[currentIndex] || null;

  return (
    <div className="space-y-4">
      <ReviewSummaryBar />

      {pendingItems.length === 0 ? (
        <AllClearState />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4" style={{ minHeight: 'min(calc(100vh - 280px), 600px)' }}>
          {/* Queue sidebar */}
          <div className="lg:col-span-2">
            <ReviewQueue />
          </div>

          {/* Main split view */}
          <div className="lg:col-span-10">
            {currentItem ? (
              <ResizablePanelGroup direction="horizontal" className="rounded-lg border">
                {/* PDF Viewer */}
                <ResizablePanel defaultSize={45} minSize={30}>
                  <PDFViewer item={currentItem} />
                </ResizablePanel>

                <ResizableHandle withHandle />

                {/* Extracted Data */}
                <ResizablePanel defaultSize={55} minSize={35}>
                  <ScrollArea className="h-[calc(100vh-280px)]">
                    <div className="p-4 space-y-4">
                      <ErrorSummary item={currentItem} />
                      <ExtractedDataPanel item={currentItem} />
                      <ReviewActions pdfId={currentItem.pdf_id} />
                    </div>
                  </ScrollArea>
                </ResizablePanel>
              </ResizablePanelGroup>
            ) : (
              <div className="flex items-center justify-center h-full text-muted-foreground">
                Select an item from the queue to review
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
