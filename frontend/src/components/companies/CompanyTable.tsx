import { useNavigate } from 'react-router-dom';
import { ArrowUpDown, MoreHorizontal, Pencil, Trash2, Eye } from 'lucide-react';
import {
  useCompanyStore,
  STATUS_CONFIG,
  type Company,
  type SortField,
} from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface Props {
  onEdit: (company: Company) => void;
  onDelete: (company: Company) => void;
}

export function CompanyTable({ onEdit, onDelete }: Props) {
  const navigate = useNavigate();
  const { getFilteredCompanies, sortField, sortDir, setSort, page, perPage, setPage } =
    useCompanyStore();
  const { getSectorLabel, getSectorColor } = useSectorStore();

  const filtered = getFilteredCompanies();
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const paged = filtered.slice((page - 1) * perPage, page * perPage);

  const SortableHeader = ({ field, children }: { field: SortField; children: React.ReactNode }) => (
    <TableHead
      className="cursor-pointer select-none hover:text-foreground transition-colors"
      onClick={() => setSort(field)}
    >
      <span className="inline-flex items-center gap-1">
        {children}
        <ArrowUpDown className={`w-3 h-3 ${sortField === field ? 'text-primary' : 'text-muted-foreground/50'}`} />
      </span>
    </TableHead>
  );

  return (
    <div className="space-y-3">
      <div className="border rounded-lg overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <SortableHeader field="name">Name</SortableHeader>
              <SortableHeader field="org_number">Org Number</SortableHeader>
              <SortableHeader field="sector">Sector</SortableHeader>
              <TableHead>PDFs</TableHead>
              <TableHead>Years</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paged.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                  No companies match your filters
                </TableCell>
              </TableRow>
            ) : (
              paged.map((c) => {
                const statusCfg = STATUS_CONFIG[c.processing_status];
                const sectorColor = getSectorColor(c.sector);
                return (
                  <TableRow key={c.id} className="hover:bg-muted/30">
                    <TableCell
                      className="font-medium cursor-pointer hover:text-primary transition-colors"
                      onClick={() => navigate(`/companies/${c.id}`)}
                    >
                      {c.name}
                    </TableCell>
                    <TableCell className="font-mono text-sm text-muted-foreground">{c.org_number}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: `hsl(${sectorColor})` }} />
                        {getSectorLabel(c.sector)}
                      </span>
                    </TableCell>
                    <TableCell>
                      {c.pdf_count > 0 ? (
                        <span className="text-sm">{c.pdf_count} files</span>
                      ) : (
                        <span className="text-sm text-muted-foreground">No files</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {c.years_covered.length > 0 ? (
                        <div className="flex gap-1 flex-wrap">
                          {c.years_covered.map((y) => (
                            <Badge key={y} variant="secondary" className="text-xs px-1.5 py-0">
                              {y}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={`${statusCfg.color} text-xs`}>
                        {statusCfg.label}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                            <MoreHorizontal className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="bg-popover">
                          <DropdownMenuItem onClick={() => navigate(`/companies/${c.id}`)}>
                            <Eye className="w-3.5 h-3.5 mr-2" />
                            View
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => onEdit(c)}>
                            <Pencil className="w-3.5 h-3.5 mr-2" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onDelete(c)}
                            className="text-destructive focus:text-destructive"
                          >
                            <Trash2 className="w-3.5 h-3.5 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <p className="text-muted-foreground">
            Showing {(page - 1) * perPage + 1}–{Math.min(page * perPage, filtered.length)} of {filtered.length}
          </p>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
