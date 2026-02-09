import { useState } from 'react';
import { Settings2, Plus, Trash2, AlertTriangle } from 'lucide-react';
import { useSectorStore } from '@/stores/useSectorStore';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

const PRESET_COLORS = [
  '226 70% 55%',
  '280 60% 55%',
  '160 60% 45%',
  '25 90% 55%',
  '340 75% 55%',
  '190 80% 42%',
  '45 93% 47%',
  '0 72% 51%',
  '120 40% 45%',
  '260 50% 60%',
];

export function ManageSectorsPopover() {
  const { sectors, addSector, deleteSector } = useSectorStore();
  const companies = useCompanyStore((s) => s.companies);
  const { toast } = useToast();
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(PRESET_COLORS[0]);
  const [error, setError] = useState('');
  const [deleteWarning, setDeleteWarning] = useState<string | null>(null);

  const getCompanyCount = (sectorId: string) =>
    companies.filter((c) => c.sector === sectorId).length;

  const handleAdd = () => {
    if (!newName.trim()) return;
    setError('');
    const result = addSector(newName, newColor);
    if (!result.success) {
      setError(result.error || 'Error adding sector');
      return;
    }
    toast({ title: `Sector "${newName.trim()}" added` });
    setNewName('');
    setNewColor(PRESET_COLORS[0]);
  };

  const handleDelete = (id: string) => {
    const count = getCompanyCount(id);
    if (count > 0) {
      setDeleteWarning(id);
      return;
    }
    deleteSector(id);
    setDeleteWarning(null);
    toast({ title: 'Sector deleted' });
  };

  const handleForceDelete = (id: string) => {
    deleteSector(id);
    setDeleteWarning(null);
    toast({ title: 'Sector deleted', description: 'Companies with this sector still reference it.' });
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 w-9 p-0" title="Manage Sectors">
          <Settings2 className="w-4 h-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 bg-popover" align="end">
        <div className="space-y-4">
          <div>
            <h4 className="font-medium text-sm">Manage Sectors</h4>
            <p className="text-xs text-muted-foreground mt-0.5">Add or remove sector categories.</p>
          </div>

          {/* Existing sectors */}
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {sectors.map((s) => {
              const count = getCompanyCount(s.id);
              const isWarning = deleteWarning === s.id;
              return (
                <div key={s.id}>
                  <div className="flex items-center justify-between gap-2 py-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: `hsl(${s.color})` }}
                      />
                      <span className="text-sm truncate">{s.label}</span>
                      {count > 0 && (
                        <span className="text-xs text-muted-foreground shrink-0">({count})</span>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-destructive"
                      onClick={() => handleDelete(s.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                  {isWarning && (
                    <div className="flex items-start gap-2 p-2 rounded-md bg-warning/10 border border-warning/20 mb-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
                      <div className="text-xs space-y-1.5">
                        <p className="text-warning">
                          {count} {count === 1 ? 'company uses' : 'companies use'} this sector.
                        </p>
                        <div className="flex gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 text-xs px-2"
                            onClick={() => setDeleteWarning(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            className="h-6 text-xs px-2 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => handleForceDelete(s.id)}
                          >
                            Delete Anyway
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add new sector */}
          <div className="border-t pt-3 space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">New Sector Name</Label>
              <Input
                value={newName}
                onChange={(e) => { setNewName(e.target.value); setError(''); }}
                placeholder="e.g., Health Tech"
                className="h-8 text-sm"
              />
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Color</Label>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setNewColor(c)}
                    className={`w-6 h-6 rounded-full transition-all ${
                      newColor === c ? 'ring-2 ring-ring ring-offset-2 ring-offset-background' : ''
                    }`}
                    style={{ backgroundColor: `hsl(${c})` }}
                  />
                ))}
              </div>
            </div>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={!newName.trim()}
              className="w-full"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              Add Sector
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
