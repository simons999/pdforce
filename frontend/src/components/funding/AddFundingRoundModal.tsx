import { useState } from 'react';
import { format } from 'date-fns';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { CalendarIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCompanyStore } from '@/stores/useCompanyStore';
import { useFundingStore, ROUND_TYPES, CURRENCIES, FundingRound } from '@/stores/useFundingStore';
import { useToast } from '@/hooks/use-toast';

interface Props {
  open: boolean;
  onClose: () => void;
  editRound?: FundingRound | null;
  preselectedCompanyId?: string;
}

export function AddFundingRoundModal({ open, onClose, editRound, preselectedCompanyId }: Props) {
  const companies = useCompanyStore((s) => s.companies);
  const { addRound, updateRound } = useFundingStore();
  const { toast } = useToast();

  const [companyId, setCompanyId] = useState(editRound?.company_id ?? preselectedCompanyId ?? '');
  const [roundType, setRoundType] = useState(editRound?.round_type ?? '');
  const [date, setDate] = useState<Date | undefined>(editRound ? new Date(editRound.date) : undefined);
  const [amount, setAmount] = useState(editRound ? String(editRound.amount) : '');
  const [currency, setCurrency] = useState(editRound?.currency ?? 'SEK');
  const [amountSek, setAmountSek] = useState(editRound ? String(editRound.amount_sek) : '');
  const [valuation, setValuation] = useState(editRound?.valuation ? String(editRound.valuation) : '');
  const [leadInvestor, setLeadInvestor] = useState(editRound?.lead_investor ?? '');
  const [otherInvestors, setOtherInvestors] = useState(editRound?.other_investors ?? '');
  const [sourceUrl, setSourceUrl] = useState(editRound?.source_url ?? '');
  const [notes, setNotes] = useState(editRound?.notes ?? '');

  const isEdit = !!editRound;

  const handleSave = () => {
    if (!companyId || !roundType || !date || !amount) {
      toast({ title: 'Missing fields', description: 'Company, round type, date, and amount are required.', variant: 'destructive' });
      return;
    }

    const amtNum = Number(amount.replace(/\s/g, ''));
    const amtSekNum = currency === 'SEK' ? amtNum : Number((amountSek || '0').replace(/\s/g, ''));

    if (isNaN(amtNum) || amtNum <= 0) {
      toast({ title: 'Invalid amount', variant: 'destructive' });
      return;
    }

    const data = {
      company_id: companyId,
      round_type: roundType,
      date: date.toISOString().split('T')[0],
      amount: amtNum,
      currency,
      amount_sek: amtSekNum || amtNum,
      valuation: valuation ? Number(valuation.replace(/\s/g, '')) : null,
      lead_investor: leadInvestor || null,
      other_investors: otherInvestors || null,
      source_url: sourceUrl || null,
      notes: notes || null,
    };

    if (isEdit) {
      updateRound(editRound.id, data);
      toast({ title: 'Funding round updated' });
    } else {
      addRound(data);
      toast({ title: 'Funding round added' });
    }
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Funding Round' : 'Add Funding Round'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* Company */}
          <div className="space-y-1.5">
            <Label>Company *</Label>
            <Select value={companyId} onValueChange={setCompanyId} disabled={isEdit}>
              <SelectTrigger><SelectValue placeholder="Select company..." /></SelectTrigger>
              <SelectContent>
                {companies.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name} ({c.org_number})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Round Type */}
          <div className="space-y-1.5">
            <Label>Round Type *</Label>
            <Select value={roundType} onValueChange={setRoundType}>
              <SelectTrigger><SelectValue placeholder="Select type..." /></SelectTrigger>
              <SelectContent>
                {ROUND_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Date */}
          <div className="space-y-1.5">
            <Label>Date *</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className={cn('w-full justify-start text-left font-normal', !date && 'text-muted-foreground')}>
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {date ? format(date, 'yyyy-MM-dd') : 'Pick a date'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={date} onSelect={setDate} className="p-3 pointer-events-auto" />
              </PopoverContent>
            </Popover>
          </div>

          {/* Amount + Currency */}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label>Amount *</Label>
              <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2000000" />
            </div>
            <div className="space-y-1.5">
              <Label>Currency</Label>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Amount in SEK conversion */}
          {currency !== 'SEK' && (
            <div className="space-y-1.5">
              <Label>Amount in SEK (for analysis)</Label>
              <Input value={amountSek} onChange={(e) => setAmountSek(e.target.value)} placeholder="Convert to SEK..." />
              <p className="text-xs text-muted-foreground">Use the exchange rate at the time of the round.</p>
            </div>
          )}

          {/* Valuation */}
          <div className="space-y-1.5">
            <Label>Pre-money Valuation</Label>
            <Input value={valuation} onChange={(e) => setValuation(e.target.value)} placeholder="Optional" />
          </div>

          {/* Investors */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Lead Investor</Label>
              <Input value={leadInvestor} onChange={(e) => setLeadInvestor(e.target.value)} placeholder="Optional" />
            </div>
            <div className="space-y-1.5">
              <Label>Other Investors</Label>
              <Input value={otherInvestors} onChange={(e) => setOtherInvestors(e.target.value)} placeholder="Comma-separated" />
            </div>
          </div>

          {/* Source URL */}
          <div className="space-y-1.5">
            <Label>Source URL</Label>
            <Input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://..." />
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Optional notes..." />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSave}>{isEdit ? 'Save Changes' : 'Add Round'}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
