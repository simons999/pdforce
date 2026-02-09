import { useState, useMemo } from 'react';
import { Check, ChevronsUpDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Popover, PopoverContent, PopoverTrigger,
} from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import type { Company } from '@/stores/useCompanyStore';

interface CompanySelectorProps {
  companies: Company[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

export function CompanySelector({ companies, selectedId, onSelect }: CompanySelectorProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const selected = companies.find((c) => c.id === selectedId);

  const filtered = useMemo(() => {
    if (!search.trim()) return companies;
    const q = search.toLowerCase();
    return companies.filter(
      (c) => c.name.toLowerCase().includes(q) || c.org_number.includes(q)
    );
  }, [companies, search]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="w-full justify-between h-11 font-normal">
          {selected ? (
            <span>
              {selected.name}{' '}
              <span className="text-muted-foreground font-mono text-xs">({selected.org_number})</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Select a company...</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <div className="p-2 border-b">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search companies..."
              className="pl-8 h-9"
            />
          </div>
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {filtered.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-4">No companies found.</p>
          )}
          {filtered.map((c) => (
            <button
              key={c.id}
              onClick={() => { onSelect(c.id); setOpen(false); setSearch(''); }}
              className={cn(
                'flex items-center gap-2 w-full px-3 py-2 rounded-md text-sm text-left transition-colors hover:bg-accent',
                c.id === selectedId && 'bg-accent'
              )}
            >
              <Check className={cn('w-4 h-4 shrink-0', c.id === selectedId ? 'opacity-100' : 'opacity-0')} />
              <span className="truncate">
                {c.name}
                <span className="text-muted-foreground font-mono text-xs ml-2">({c.org_number})</span>
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
