import { ExportSummary } from '@/components/export/ExportSummary';
import { FormatSelection } from '@/components/export/FormatSelection';
import { DataPreview } from '@/components/export/DataPreview';
import { ExportHistory } from '@/components/export/ExportHistory';
import { PostExportSuccess } from '@/components/export/PostExportSuccess';
import { useExportStore } from '@/stores/useExportStore';

export default function ExportPage() {
  const showPostExport = useExportStore((s) => s.showPostExport);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Export</h1>
        <p className="text-muted-foreground mt-1">Download your structured datasets</p>
      </div>

      <ExportSummary />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_0.8fr] gap-6">
        <div className="space-y-6">
          <FormatSelection />
          {showPostExport && <PostExportSuccess />}
        </div>
        <DataPreview />
      </div>

      <ExportHistory />
    </div>
  );
}
