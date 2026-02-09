import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import type { ReviewItem } from '@/stores/useReviewStore';

interface PDFViewerProps {
  item: ReviewItem;
}

export function PDFViewer({ item }: PDFViewerProps) {
  const [currentPage, setCurrentPage] = useState(item.source_page);
  const [zoom, setZoom] = useState(100);

  return (
    <div className="flex flex-col h-full border rounded-lg bg-card overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30">
        <Badge variant="outline" className="text-xs">
          Showing page {currentPage} — financial tables detected here
        </Badge>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setZoom((z) => Math.max(50, z - 25))}>
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="text-xs text-muted-foreground w-10 text-center">{zoom}%</span>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setZoom((z) => Math.min(200, z + 25))}>
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setZoom(100)}>
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center bg-muted/20 p-4 overflow-auto">
        <div
          className="bg-card border rounded shadow-sm flex items-center justify-center"
          style={{
            width: `${(595 * zoom) / 100}px`,
            height: `${(842 * zoom) / 100}px`,
            minHeight: 300,
          }}
        >
          <div className="text-center text-muted-foreground p-8 space-y-2">
            <p className="text-sm font-medium">{item.filename}</p>
            <p className="text-xs">Page {currentPage} of {item.total_pages}</p>
            <p className="text-xs mt-4 text-muted-foreground/60">
              PDF preview requires backend connection.
              <br />
              Open the file directly for full review.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center gap-3 px-3 py-2 border-t bg-muted/30">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
          disabled={currentPage <= 1}
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          Previous
        </Button>
        <span className="text-sm text-muted-foreground">
          Page {currentPage} of {item.total_pages}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setCurrentPage((p) => Math.min(item.total_pages, p + 1))}
          disabled={currentPage >= item.total_pages}
        >
          Next
          <ChevronRight className="h-4 w-4 ml-1" />
        </Button>
      </div>
    </div>
  );
}
