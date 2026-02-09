import { useSectorStore } from '@/stores/useSectorStore';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Filter } from 'lucide-react';

interface Props {
  selectedSectors: string[];
  onSectorsChange: (sectors: string[]) => void;
  yearFrom: number;
  yearTo: number;
  onYearFromChange: (y: number) => void;
  onYearToChange: (y: number) => void;
  companyCount: number;
  companyYearCount: number;
}

const YEARS = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024];

export function AnalyticsFilters({
  selectedSectors,
  onSectorsChange,
  yearFrom,
  yearTo,
  onYearFromChange,
  onYearToChange,
  companyCount,
  companyYearCount,
}: Props) {
  const sectors = useSectorStore((s) => s.sectors);

  const toggleSector = (id: string) => {
    if (selectedSectors.includes(id)) {
      onSectorsChange(selectedSectors.filter((s) => s !== id));
    } else {
      onSectorsChange([...selectedSectors, id]);
    }
  };

  const allSelected = selectedSectors.length === sectors.length;

  return (
    <div className="flex flex-wrap items-center gap-3 p-4 rounded-lg border bg-card">
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2">
            <Filter className="w-3.5 h-3.5" />
            Sectors
            {!allSelected && (
              <Badge variant="secondary" className="ml-1 text-xs">
                {selectedSectors.length}
              </Badge>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-56" align="start">
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={allSelected}
                onCheckedChange={() =>
                  onSectorsChange(allSelected ? [] : sectors.map((s) => s.id))
                }
              />
              All Sectors
            </label>
            <div className="border-t my-2" />
            {sectors.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={selectedSectors.includes(s.id)}
                  onCheckedChange={() => toggleSector(s.id)}
                />
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: `hsl(${s.color})` }}
                />
                {s.label}
              </label>
            ))}
          </div>
        </PopoverContent>
      </Popover>

      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">From</span>
        <Select value={String(yearFrom)} onValueChange={(v) => onYearFromChange(Number(v))}>
          <SelectTrigger className="w-24 h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {YEARS.filter((y) => y <= yearTo).map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-muted-foreground">to</span>
        <Select value={String(yearTo)} onValueChange={(v) => onYearToChange(Number(v))}>
          <SelectTrigger className="w-24 h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {YEARS.filter((y) => y >= yearFrom).map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="ml-auto text-sm text-muted-foreground">
        Showing data for <span className="font-semibold text-foreground">{companyCount}</span> companies,{' '}
        <span className="font-semibold text-foreground">{companyYearCount}</span> company-years
      </div>
    </div>
  );
}
