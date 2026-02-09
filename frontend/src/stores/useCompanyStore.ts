import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useSectorStore } from './useSectorStore';

export type ProcessingStatus = 'ready' | 'uploaded' | 'processed' | 'needs_review';

export const STATUS_CONFIG: Record<ProcessingStatus, { label: string; color: string }> = {
  ready: { label: 'Ready', color: 'bg-muted text-muted-foreground' },
  uploaded: { label: 'Uploaded', color: 'bg-primary/10 text-primary' },
  processed: { label: 'Processed', color: 'bg-success/10 text-success' },
  needs_review: { label: 'Needs Review', color: 'bg-warning/10 text-warning' },
};

export interface Company {
  id: string;
  name: string;
  org_number: string;
  sector: string;
  notes?: string;
  pdf_count: number;
  years_covered: number[];
  processing_status: ProcessingStatus;
}

export type SortField = 'name' | 'org_number' | 'sector';
export type SortDir = 'asc' | 'desc';

interface CompanyState {
  companies: Company[];
  search: string;
  sectorFilter: string;
  sortField: SortField;
  sortDir: SortDir;
  page: number;
  perPage: number;

  setSearch: (s: string) => void;
  setSectorFilter: (f: string) => void;
  setSort: (field: SortField) => void;
  setPage: (p: number) => void;
  addCompany: (c: Omit<Company, 'id' | 'pdf_count' | 'years_covered' | 'processing_status'>) => { success: boolean; error?: string };
  updateCompany: (id: string, data: Partial<Pick<Company, 'name' | 'org_number' | 'sector' | 'notes'>>) => { success: boolean; error?: string };
  deleteCompany: (id: string) => void;
  bulkImport: (rows: Array<{ name: string; org_number: string; sector: string; notes?: string }>) => { imported: number; skipped: number; errors: string[] };
  getFilteredCompanies: () => Company[];
  getSectorCounts: () => Record<string, number>;
}

function generateId() {
  return crypto.randomUUID();
}

export const useCompanyStore = create<CompanyState>()(
  persist(
    (set, get) => ({
      companies: [],
      search: '',
      sectorFilter: 'all',
      sortField: 'name',
      sortDir: 'asc',
      page: 1,
      perPage: 20,

      setSearch: (search) => set({ search, page: 1 }),
      setSectorFilter: (sectorFilter) => set({ sectorFilter, page: 1 }),
      setSort: (field) => {
        const { sortField, sortDir } = get();
        if (sortField === field) {
          set({ sortDir: sortDir === 'asc' ? 'desc' : 'asc' });
        } else {
          set({ sortField: field, sortDir: 'asc' });
        }
      },
      setPage: (page) => set({ page }),

      addCompany: (data) => {
        const { companies } = get();
        const cleanOrg = data.org_number.replace(/\D/g, '');
        if (companies.some((c) => c.org_number === cleanOrg)) {
          return { success: false, error: 'A company with this org number already exists' };
        }
        const newCompany: Company = {
          id: generateId(),
          name: data.name,
          org_number: cleanOrg,
          sector: data.sector,
          notes: data.notes,
          pdf_count: 0,
          years_covered: [],
          processing_status: 'ready',
        };
        set({ companies: [...companies, newCompany] });
        return { success: true };
      },

      updateCompany: (id, data) => {
        const { companies } = get();
        if (data.org_number) {
          const cleanOrg = data.org_number.replace(/\D/g, '');
          if (companies.some((c) => c.org_number === cleanOrg && c.id !== id)) {
            return { success: false, error: 'A company with this org number already exists' };
          }
          data.org_number = cleanOrg;
        }
        set({
          companies: companies.map((c) => (c.id === id ? { ...c, ...data } : c)),
        });
        return { success: true };
      },

      deleteCompany: (id) => {
        set((state) => ({
          companies: state.companies.filter((c) => c.id !== id),
        }));
      },

      bulkImport: (rows) => {
        const { companies } = get();
        const validSectorIds = useSectorStore.getState().getSectorIds();
        const existingOrgs = new Set(companies.map((c) => c.org_number));
        const newCompanies: Company[] = [];
        let skipped = 0;
        const errors: string[] = [];

        rows.forEach((row, i) => {
          const cleanOrg = row.org_number?.replace(/\D/g, '');
          if (!row.name?.trim()) {
            errors.push(`Row ${i + 2}: missing company name`);
            return;
          }
          if (!cleanOrg || cleanOrg.length !== 10) {
            errors.push(`Row ${i + 2}: invalid org number '${row.org_number}'`);
            return;
          }
          if (!validSectorIds.includes(row.sector)) {
            errors.push(`Row ${i + 2}: invalid sector value '${row.sector}'`);
            return;
          }
          if (existingOrgs.has(cleanOrg)) {
            skipped++;
            return;
          }
          existingOrgs.add(cleanOrg);
          newCompanies.push({
            id: generateId(),
            name: row.name.trim(),
            org_number: cleanOrg,
            sector: row.sector,
            notes: row.notes?.trim() || undefined,
            pdf_count: 0,
            years_covered: [],
            processing_status: 'ready',
          });
        });

        set((state) => ({ companies: [...state.companies, ...newCompanies] }));
        return { imported: newCompanies.length, skipped, errors };
      },

      getFilteredCompanies: () => {
        const { companies, search, sectorFilter, sortField, sortDir } = get();
        let filtered = [...companies];

        if (sectorFilter !== 'all') {
          filtered = filtered.filter((c) => c.sector === sectorFilter);
        }

        if (search.trim()) {
          const q = search.toLowerCase();
          filtered = filtered.filter(
            (c) => c.name.toLowerCase().includes(q) || c.org_number.includes(q)
          );
        }

        filtered.sort((a, b) => {
          const aVal = a[sortField].toLowerCase();
          const bVal = b[sortField].toLowerCase();
          return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
        });

        return filtered;
      },

      getSectorCounts: () => {
        const { companies } = get();
        const counts: Record<string, number> = {};
        companies.forEach((c) => {
          counts[c.sector] = (counts[c.sector] || 0) + 1;
        });
        return counts;
      },
    }),
    { name: 'pdforce-companies' }
  )
);
