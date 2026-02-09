import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface SectorDefinition {
  id: string;
  label: string;
  color: string; // HSL string like "226 70% 55%"
}

const DEFAULT_SECTORS: SectorDefinition[] = [
  { id: 'fintech', label: 'Fintech', color: '226 70% 55%' },
  { id: 'hr_tech', label: 'HR Tech', color: '280 60% 55%' },
  { id: 'developer_tools', label: 'Dev Tools', color: '160 60% 45%' },
  { id: 'ecommerce_saas', label: 'E-commerce SaaS', color: '25 90% 55%' },
];

interface SectorState {
  sectors: SectorDefinition[];
  addSector: (label: string, color: string) => { success: boolean; error?: string };
  deleteSector: (id: string) => void;
  getSectorLabel: (id: string) => string;
  getSectorColor: (id: string) => string;
  getSectorIds: () => string[];
}

function toSlug(label: string): string {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export const useSectorStore = create<SectorState>()(
  persist(
    (set, get) => ({
      sectors: DEFAULT_SECTORS,

      addSector: (label, color) => {
        const { sectors } = get();
        const id = toSlug(label);
        if (!id) return { success: false, error: 'Invalid sector name' };
        if (sectors.some((s) => s.id === id)) {
          return { success: false, error: 'A sector with this name already exists' };
        }
        set({ sectors: [...sectors, { id, label: label.trim(), color }] });
        return { success: true };
      },

      deleteSector: (id) => {
        set((state) => ({
          sectors: state.sectors.filter((s) => s.id !== id),
        }));
      },

      getSectorLabel: (id) => {
        const s = get().sectors.find((s) => s.id === id);
        return s?.label ?? id;
      },

      getSectorColor: (id) => {
        const s = get().sectors.find((s) => s.id === id);
        return s?.color ?? '220 9% 46%';
      },

      getSectorIds: () => get().sectors.map((s) => s.id),
    }),
    { name: 'pdforce-sectors' }
  )
);
