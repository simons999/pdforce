import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePipelineStore } from '@/stores/usePipelineStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle } from 'lucide-react';

interface LowConfItem {
  companyId: string;
  companyName: string;
  year: number | null;
  confidence: number;
  fieldCount: number;
  status: string;
}

export function LowConfidenceTable() {
  const navigate = useNavigate();
  const pipelineCompanies = usePipelineStore((s) => s.companies);
  const allCompanies = useCompanyStore((s) => s.companies);

  const items = useMemo(() => {
    const list: LowConfItem[] = [];

    pipelineCompanies.forEach((pc) => {
      const company = allCompanies.find((c) => c.id === pc.company_id);
      pc.pdfs.forEach((pdf) => {
        if (pdf.confidence != null && pdf.status !== 'queued' && pdf.status !== 'processing') {
          list.push({
            companyId: pc.company_id,
            companyName: company?.name || 'Unknown',
            year: pdf.year,
            confidence: pdf.confidence,
            fieldCount: pdf.field_count || 0,
            status: pdf.status,
          });
        }
      });
    });

    return list.sort((a, b) => a.confidence - b.confidence).slice(0, 10);
  }, [pipelineCompanies, allCompanies]);

  if (items.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-warning" />
          Top 10 Lowest-Confidence Extractions
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="border rounded-lg overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead className="w-[70px]">Year</TableHead>
                <TableHead className="w-[100px]">Confidence</TableHead>
                <TableHead className="w-[80px]">Fields</TableHead>
                <TableHead className="w-[90px]">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item, i) => {
                const confColor =
                  item.confidence >= 80
                    ? 'text-success'
                    : item.confidence >= 60
                    ? 'text-warning'
                    : 'text-destructive';
                const statusColor =
                  item.status === 'passed'
                    ? 'bg-success/10 text-success'
                    : item.status === 'failed'
                    ? 'bg-destructive/10 text-destructive'
                    : 'bg-warning/10 text-warning';

                return (
                  <TableRow
                    key={`${item.companyId}-${item.year}-${i}`}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => navigate(`/companies/${item.companyId}`)}
                  >
                    <TableCell className="font-medium">{item.companyName}</TableCell>
                    <TableCell className="text-muted-foreground">{item.year ?? '—'}</TableCell>
                    <TableCell>
                      <span className={`font-mono font-medium ${confColor}`}>{item.confidence}%</span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{item.fieldCount}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={`text-[10px] ${statusColor}`}>
                        {item.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
