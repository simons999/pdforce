import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface ExportConfig {
  formats: string[];
  csvOptions: {
    tidy: boolean;
    wide: boolean;
    keyRatios: boolean;
    companyMetadata: boolean;
    validationLog: boolean;
  };
  includeValidationLog: boolean;
  includeDataDictionary: boolean;
  selectedCompanyIds: string[];
}

export interface ExportFile {
  name: string;
  size: string;
  format: string;
}

export interface ExportRecord {
  id: string;
  date: string;
  formats: string[];
  companyCount: number;
  files: ExportFile[];
  totalSize: string;
  status: 'generating' | 'ready' | 'failed';
}

interface ExportState {
  config: ExportConfig;
  currentExport: ExportRecord | null;
  history: ExportRecord[];
  showPostExport: boolean;

  updateConfig: (partial: Partial<ExportConfig>) => void;
  updateCsvOptions: (partial: Partial<ExportConfig['csvOptions']>) => void;
  toggleFormat: (format: string) => void;
  toggleCompany: (id: string) => void;
  selectAllCompanies: (ids: string[]) => void;
  deselectAllCompanies: () => void;
  generateExport: () => void;
  completeExport: () => void;
  deleteExport: (id: string) => void;
  reset: () => void;
}

const defaultConfig: ExportConfig = {
  formats: ['xlsx'],
  csvOptions: {
    tidy: true,
    wide: true,
    keyRatios: true,
    companyMetadata: true,
    validationLog: true,
  },
  includeValidationLog: true,
  includeDataDictionary: true,
  selectedCompanyIds: [],
};

export const useExportStore = create<ExportState>()(
  persist(
    (set, get) => ({
      config: { ...defaultConfig },
      currentExport: null,
      history: [],
      showPostExport: false,

      updateConfig: (partial) =>
        set((s) => ({ config: { ...s.config, ...partial } })),

      updateCsvOptions: (partial) =>
        set((s) => ({
          config: {
            ...s.config,
            csvOptions: { ...s.config.csvOptions, ...partial },
          },
        })),

      toggleFormat: (format) =>
        set((s) => {
          const formats = s.config.formats.includes(format)
            ? s.config.formats.filter((f) => f !== format)
            : [...s.config.formats, format];
          return { config: { ...s.config, formats } };
        }),

      toggleCompany: (id) =>
        set((s) => {
          const ids = s.config.selectedCompanyIds.includes(id)
            ? s.config.selectedCompanyIds.filter((c) => c !== id)
            : [...s.config.selectedCompanyIds, id];
          return { config: { ...s.config, selectedCompanyIds: ids } };
        }),

      selectAllCompanies: (ids) =>
        set((s) => ({ config: { ...s.config, selectedCompanyIds: ids } })),

      deselectAllCompanies: () =>
        set((s) => ({ config: { ...s.config, selectedCompanyIds: [] } })),

      generateExport: () => {
        const { config } = get();
        const id = `exp_${Date.now()}`;
        const files: ExportFile[] = [];

        if (config.formats.includes('xlsx')) {
          files.push({ name: 'pdforce-export.xlsx', size: '2.4 MB', format: 'xlsx' });
        }
        if (config.formats.includes('csv')) {
          if (config.csvOptions.tidy) files.push({ name: 'financial_data_tidy.csv', size: '856 KB', format: 'csv' });
          if (config.csvOptions.wide) files.push({ name: 'financial_data_wide.csv', size: '1.1 MB', format: 'csv' });
          if (config.csvOptions.keyRatios) files.push({ name: 'key_ratios.csv', size: '342 KB', format: 'csv' });
          if (config.csvOptions.companyMetadata) files.push({ name: 'company_metadata.csv', size: '45 KB', format: 'csv' });
          if (config.csvOptions.validationLog) files.push({ name: 'validation_log.csv', size: '128 KB', format: 'csv' });
        }
        if (config.formats.includes('xml')) {
          files.push({ name: 'pdforce-export.xml', size: '3.8 MB', format: 'xml' });
        }
        if (config.includeDataDictionary) {
          files.push({ name: 'data_dictionary.md', size: '12 KB', format: 'md' });
        }

        const record: ExportRecord = {
          id,
          date: new Date().toISOString(),
          formats: [...config.formats],
          companyCount: config.selectedCompanyIds.length || 0,
          files,
          totalSize: '4.2 MB',
          status: 'generating',
        };

        set({ currentExport: record, showPostExport: false });
      },

      completeExport: () =>
        set((s) => {
          if (!s.currentExport) return s;
          const completed = { ...s.currentExport, status: 'ready' as const };
          return {
            currentExport: completed,
            history: [completed, ...s.history].slice(0, 10),
            showPostExport: true,
          };
        }),

      deleteExport: (id) =>
        set((s) => ({ history: s.history.filter((e) => e.id !== id) })),

      reset: () => set({ config: { ...defaultConfig }, currentExport: null, showPostExport: false }),
    }),
    { name: 'pdforce-export-storage' }
  )
);
