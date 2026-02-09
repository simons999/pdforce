import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const ROUND_TYPES = [
  'Pre-seed', 'Seed', 'Angel', 'Series A', 'Series B', 'Series C', 'Series D+',
  'Bridge', 'Convertible Note', 'Grant', 'Debt', 'Other',
] as const;

export const CURRENCIES = ['SEK', 'USD', 'EUR', 'GBP'] as const;

export type FundingStatus = 'complete' | 'partial' | 'no_data';

export interface FundingRound {
  id: string;
  company_id: string;
  round_type: string;
  date: string;
  amount: number;
  currency: string;
  amount_sek: number;
  valuation: number | null;
  lead_investor: string | null;
  other_investors: string | null;
  source_url: string | null;
  notes: string | null;
  days_since_previous: number | null;
  created_at: string;
}

interface FundingState {
  rounds: FundingRound[];
  addRound: (data: Omit<FundingRound, 'id' | 'days_since_previous' | 'created_at'>) => FundingRound;
  updateRound: (id: string, data: Partial<Omit<FundingRound, 'id' | 'days_since_previous' | 'created_at'>>) => void;
  deleteRound: (id: string) => void;
  getRoundsForCompany: (companyId: string) => FundingRound[];
  importRounds: (rounds: Omit<FundingRound, 'id' | 'days_since_previous' | 'created_at'>[]) => { imported: number; errors: string[] };
}

function calcDaysSincePrevious(rounds: FundingRound[], currentDate: string, companyId: string, excludeId?: string): number | null {
  const companyRounds = rounds
    .filter((r) => r.company_id === companyId && r.id !== excludeId)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const current = new Date(currentDate).getTime();
  const previous = companyRounds
    .filter((r) => new Date(r.date).getTime() < current)
    .pop();

  if (!previous) return null;
  return Math.round((current - new Date(previous.date).getTime()) / 86400000);
}

function recalcAllDays(rounds: FundingRound[]): FundingRound[] {
  const byCompany: Record<string, FundingRound[]> = {};
  rounds.forEach((r) => {
    if (!byCompany[r.company_id]) byCompany[r.company_id] = [];
    byCompany[r.company_id].push(r);
  });

  return rounds.map((r) => {
    const sorted = (byCompany[r.company_id] || []).sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
    const idx = sorted.findIndex((s) => s.id === r.id);
    const prev = idx > 0 ? sorted[idx - 1] : null;
    return {
      ...r,
      days_since_previous: prev
        ? Math.round((new Date(r.date).getTime() - new Date(prev.date).getTime()) / 86400000)
        : null,
    };
  });
}

export const useFundingStore = create<FundingState>()(
  persist(
    (set, get) => ({
      rounds: [],

      addRound: (data) => {
        const id = crypto.randomUUID();
        const newRound: FundingRound = {
          ...data,
          id,
          days_since_previous: null,
          created_at: new Date().toISOString(),
        };
        const updated = recalcAllDays([...get().rounds, newRound]);
        set({ rounds: updated });
        return updated.find((r) => r.id === id)!;
      },

      updateRound: (id, data) => {
        const rounds = get().rounds.map((r) => (r.id === id ? { ...r, ...data } : r));
        set({ rounds: recalcAllDays(rounds) });
      },

      deleteRound: (id) => {
        const rounds = get().rounds.filter((r) => r.id !== id);
        set({ rounds: recalcAllDays(rounds) });
      },

      getRoundsForCompany: (companyId) => {
        return get()
          .rounds.filter((r) => r.company_id === companyId)
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      },

      importRounds: (newRounds) => {
        const errors: string[] = [];
        const valid: FundingRound[] = [];

        newRounds.forEach((r, i) => {
          if (!r.company_id) { errors.push(`Row ${i + 1}: missing company`); return; }
          if (!r.date) { errors.push(`Row ${i + 1}: missing date`); return; }
          if (!r.amount || r.amount <= 0) { errors.push(`Row ${i + 1}: invalid amount`); return; }

          valid.push({
            ...r,
            id: crypto.randomUUID(),
            days_since_previous: null,
            created_at: new Date().toISOString(),
          });
        });

        const all = recalcAllDays([...get().rounds, ...valid]);
        set({ rounds: all });
        return { imported: valid.length, errors };
      },
    }),
    { name: 'pdforce-funding-rounds' }
  )
);
