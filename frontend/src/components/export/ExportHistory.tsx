import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, Download, Trash2 } from 'lucide-react';
import { useExportStore } from '@/stores/useExportStore';
import { useState } from 'react';

export function ExportHistory() {
  const { history, deleteExport } = useExportStore();
  const [open, setOpen] = useState(false);

  if (history.length === 0) return null;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors w-full py-2">
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        Previous Exports ({history.length})
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 border rounded-lg overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Date</TableHead>
                <TableHead className="text-xs">Formats</TableHead>
                <TableHead className="text-xs text-right">Companies</TableHead>
                <TableHead className="text-xs text-right">Files</TableHead>
                <TableHead className="text-xs text-right">Size</TableHead>
                <TableHead className="text-xs text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map((exp) => (
                <TableRow key={exp.id}>
                  <TableCell className="text-xs tabular-nums">
                    {new Date(exp.date).toLocaleDateString('sv-SE')}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {exp.formats.map((f) => (
                        <Badge key={f} variant="secondary" className="text-[10px] px-1.5">
                          {f.toUpperCase()}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-right tabular-nums">{exp.companyCount}</TableCell>
                  <TableCell className="text-xs text-right tabular-nums">{exp.files.length}</TableCell>
                  <TableCell className="text-xs text-right">{exp.totalSize}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center gap-1 justify-end">
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
                        <Download className="w-3 h-3" />
                      </Button>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-destructive hover:text-destructive" onClick={() => deleteExport(exp.id)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
