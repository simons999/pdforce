import { Eye, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { PDF_STATUS_CONFIG, type PDFFile } from '@/stores/usePDFStore';

interface CompanyPDFTableProps {
  pdfs: PDFFile[];
  onDelete: (id: string) => void;
}

export function CompanyPDFTable({ pdfs, onDelete }: CompanyPDFTableProps) {
  if (pdfs.length === 0) {
    return (
      <div className="text-center py-8 text-sm text-muted-foreground">
        No PDFs uploaded yet for this company.
      </div>
    );
  }

  const sorted = [...pdfs].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Year</TableHead>
          <TableHead>Filename</TableHead>
          <TableHead>Pages</TableHead>
          <TableHead>Tables</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="w-20">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.map((pdf) => {
          const cfg = PDF_STATUS_CONFIG[pdf.status];
          return (
            <TableRow key={pdf.id}>
              <TableCell className="font-medium">{pdf.year ?? '—'}</TableCell>
              <TableCell className="text-sm">{pdf.filename}</TableCell>
              <TableCell>{pdf.page_count || '—'}</TableCell>
              <TableCell>{pdf.tables_detected || '—'}</TableCell>
              <TableCell>
                <Badge variant="secondary" className={cfg.color}>
                  {cfg.label}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" className="h-8 w-8" title="Preview">
                    <Eye className="w-4 h-4" />
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" title="Delete">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete {pdf.filename}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently remove this file. This cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => onDelete(pdf.id)}
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
