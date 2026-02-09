import { usePipelineStore } from '@/stores/usePipelineStore';
import { usePDFStore } from '@/stores/usePDFStore';
import { ControlsBar } from '@/components/pipeline/ControlsBar';
import { OverallProgress } from '@/components/pipeline/OverallProgress';
import { CompanyGrid } from '@/components/pipeline/CompanyGrid';
import { LiveLog } from '@/components/pipeline/LiveLog';
import { EmptyState } from '@/components/pipeline/EmptyState';
import { CompletionSummary } from '@/components/pipeline/CompletionSummary';
import { SectorBreakdownChart } from '@/components/pipeline/SectorBreakdownChart';
import { LowConfidenceTable } from '@/components/pipeline/LowConfidenceTable';
import { ProcessingHistory } from '@/components/pipeline/ProcessingHistory';

export default function ExtractDataPage() {
  const pipelineState = usePipelineStore((s) => s.state);
  const hasPdfs = usePDFStore((s) => s.pdfs.length > 0);
  const hasCompanies = usePipelineStore((s) => s.companies.length > 0);

  const showEmpty = pipelineState === 'idle' && !hasCompanies;
  const showPipeline = pipelineState !== 'idle' || hasCompanies;
  const isComplete = pipelineState === 'complete';

  return (
    <div className="space-y-6">
      <ControlsBar />

      {showEmpty && <EmptyState />}

      {showPipeline && (
        <>
          {isComplete && <CompletionSummary />}

          {isComplete && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <SectorBreakdownChart />
              <LowConfidenceTable />
            </div>
          )}

          <OverallProgress />

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            <div className="lg:col-span-3">
              <CompanyGrid />
            </div>
            <div className="lg:col-span-2">
              <LiveLog />
            </div>
          </div>

          <ProcessingHistory />
        </>
      )}
    </div>
  );
}
