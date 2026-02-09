import { useState, useEffect } from 'react';
import { useCompanyStore, type Company } from '@/stores/useCompanyStore';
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
  company: Company | null;
  onClose: () => void;
}

export function EditCompanyModal({ open, company, onClose }: Props) {
  const { updateCompany } = useCompanyStore();
  const { sectors } = useSectorStore();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [orgNumber, setOrgNumber] = useState('');
  const [sector, setSector] = useState('');
  const [notes, setNotes] = useState('');
  const [orgError, setOrgError] = useState('');
  const [duplicateError, setDuplicateError] = useState('');

  useEffect(() => {
    if (company) {
      setName(company.name);
      setOrgNumber(company.org_number);
      setSector(company.sector);
      setNotes(company.notes || '');
      setOrgError('');
      setDuplicateError('');
    }
  }, [company]);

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
    if (!company || !name.trim() || !sector || cleanOrg.length !== 10) return;
    const result = updateCompany(company.id, {
      name: name.trim(),
      org_number: cleanOrg,
      sector,
      notes: notes.trim() || undefined,
    });
    if (!result.success) {
      setDuplicateError(result.error || 'Error updating company');
      return;
    }
    toast({ title: 'Company updated' });
    onClose();
  };

  const isValid = name.trim() && sector && cleanOrg.length === 10 && !orgError;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Company</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="edit-name">Company Name *</Label>
            <Input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-org">Organisation Number *</Label>
            <Input
              id="edit-org"
              value={orgNumber}
              onChange={(e) => { setOrgNumber(e.target.value); validateOrg(e.target.value); }}
            />
            {orgError && <p className="text-xs text-destructive">{orgError}</p>}
            {duplicateError && <p className="text-xs text-destructive">{duplicateError}</p>}
          </div>
          <div className="space-y-2">
            <Label>Sector *</Label>
            <Select value={sector} onValueChange={setSector}>
              <SelectTrigger>
                <SelectValue />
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
            <Label htmlFor="edit-notes">Notes</Label>
            <Textarea id="edit-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={!isValid}>Save Changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
