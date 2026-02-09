import { FileText, CheckCircle2, AlertTriangle, XCircle, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import type { PDFFile } from '@/stores/usePDFStore';

interface UploadFileRowProps {
  pdf: PDFFile;
  onYearChange: (id: string, year: number | null) => void;
  existingYears: number[];
}

export function UploadFileRow({ pdf, onYearChange, existingYears }: UploadFileRowProps) {
  const isUploading = pdf.status === 'uploading';
  const yearConflict = pdf.year !== null && existingYears.includes(pdf.year);

  return (
    <div className="flex items-center gap-3 p-3 rounded-lg border bg-card">
      <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate text-foreground">{pdf.filename}</p>
        {yearConflict && (
          <p className="text-xs text-warning mt-0.5">
            {pdf.year} already uploaded — will be saved as a separate version
          </p>
        )}
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {pdf.year !== null ? (
          <Input
            type="number"
            value={pdf.year}
            onChange={(e) => onYearChange(pdf.id, e.target.value ? parseInt(e.target.value) : null)}
            className="w-20 h-8 text-sm"
            min={1990}
            max={2030}
          />
        ) : !isUploading ? (
          <div className="flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-warning" />
            <Input
              type="number"
              placeholder="Year?"
              onChange={(e) => onYearChange(pdf.id, e.target.value ? parseInt(e.target.value) : null)}
              className="w-20 h-8 text-sm"
              min={1990}
              max={2030}
            />
          </div>
        ) : null}

        {pdf.page_count > 0 && (
          <span className="text-xs text-muted-foreground">{pdf.page_count}p</span>
        )}

        {isUploading && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
        {pdf.status === 'uploaded' && <CheckCircle2 className="w-4 h-4 text-success" />}
        {pdf.status === 'failed' && (
          <Badge variant="destructive" className="text-xs">
            <XCircle className="w-3 h-3 mr-1" />
            Error
          </Badge>
        )}
      </div>
    </div>
  );
}
