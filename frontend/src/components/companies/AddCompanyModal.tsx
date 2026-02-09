import { useState } from 'react';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useSectorStore } from '@/stores/useSectorStore';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function AddCompanyModal({ open, onClose }: Props) {
  const { addCompany } = useCompanyStore();
  const { sectors } = useSectorStore();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [orgNumber, setOrgNumber] = useState('');
  const [sector, setSector] = useState('');
  const [notes, setNotes] = useState('');
  const [orgError, setOrgError] = useState('');
  const [duplicateError, setDuplicateError] = useState('');

  const cleanOrg = orgNumber.replace(/\D/g, '');

  const validateOrg = (v: string) => {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 0 && clean.length !== 10) {
      setOrgError('Organisation number must be exactly 10 digits');
    } else {
      setOrgError('');
    }
    setDuplicateError('');
  };

  const handleSubmit = () => {
    if (!name.trim() || !sector || cleanOrg.length !== 10) return;
    const result = addCompany({ name: name.trim(), org_number: cleanOrg, sector, notes: notes.trim() || undefined });
    if (!result.success) {
      setDuplicateError(result.error || 'Error adding company');
      return;
    }
    toast({ title: 'Company added successfully' });
    resetAndClose();
  };

  const resetAndClose = () => {
    setName('');
    setOrgNumber('');
    setSector('');
    setNotes('');
    setOrgError('');
    setDuplicateError('');
    onClose();
  };

  const isValid = name.trim() && sector && cleanOrg.length === 10 && !orgError;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && resetAndClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Company</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="add-name">Company Name *</Label>
            <Input
              id="add-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Klarna"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="add-org">Organisation Number *</Label>
            <Input
              id="add-org"
              value={orgNumber}
              onChange={(e) => {
                setOrgNumber(e.target.value);
                validateOrg(e.target.value);
              }}
              placeholder="e.g., 5591034798"
            />
            {orgError && <p className="text-xs text-destructive">{orgError}</p>}
            {duplicateError && <p className="text-xs text-destructive">{duplicateError}</p>}
          </div>
          <div className="space-y-2">
            <Label>Sector *</Label>
            <Select value={sector} onValueChange={setSector}>
              <SelectTrigger>
                <SelectValue placeholder="Select sector" />
              </SelectTrigger>
              <SelectContent>
                {sectors.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    <span className="inline-flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: `hsl(${s.color})` }} />
                      {s.label}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="add-notes">Notes</Label>
            <Textarea
              id="add-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any notes about this company..."
              rows={3}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={resetAndClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={!isValid}>Add Company</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
