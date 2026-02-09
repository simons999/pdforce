import { ArrowLeft, Upload, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { type Company } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface Props {
  company: Company;
  yearCount: number;
  avgQuality: number | null;
}

export function CompanyHeader({ company, yearCount, avgQuality }: Props) {
  const navigate = useNavigate();
  const { getSectorLabel, getSectorColor } = useSectorStore();
  const sectorColor = getSectorColor(company.sector);

  return (
    <div className="space-y-4">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => navigate('/step/2')}
        className="text-muted-foreground hover:text-foreground -ml-2"
      >
        <ArrowLeft className="w-4 h-4 mr-1" />
        Back to Company Registry
      </Button>

      <Card>
        <CardContent className="pt-6">
          <div className="flex items-start justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-semibold text-foreground">{company.name}</h1>
                <Badge
                  variant="secondary"
                  className="text-xs"
                  style={{
                    backgroundColor: `hsl(${sectorColor} / 0.15)`,
                    color: `hsl(${sectorColor})`,
                  }}
                >
                  {getSectorLabel(company.sector)}
                </Badge>
              </div>
              <p className="text-sm font-mono text-muted-foreground">Org: {company.org_number}</p>
              {company.notes && (
                <p className="text-sm text-muted-foreground">{company.notes}</p>
              )}

              <div className="flex gap-6 pt-2 text-sm">
                <span className="text-muted-foreground">
                  <span className="font-medium text-foreground">{company.pdf_count}</span> reports uploaded
                </span>
                <span className="text-muted-foreground">
                  <span className="font-medium text-foreground">{yearCount}</span> years extracted
                </span>
                {avgQuality != null && (
                  <span className="text-muted-foreground">
                    Avg quality: <span className="font-medium text-foreground">{avgQuality}%</span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <Button variant="outline" size="sm">
                <Upload className="w-4 h-4 mr-1.5" />
                Upload PDF
              </Button>
              <Button variant="outline" size="sm">
                <RefreshCw className="w-4 h-4 mr-1.5" />
                Reprocess All
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
