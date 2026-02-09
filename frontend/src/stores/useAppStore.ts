import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface ProjectData {
  name: string;
  description: string;
  createdAt: string;
}

export interface AppSettings {
  claudeToken: string;
  maxRetries: number;
  confidenceThreshold: number;
  autoLearn: boolean;
  aiModel: 'claude-sonnet-4-5' | 'claude-opus-4-5';
}

export type StepStatus = 'upcoming' | 'current' | 'completed';

export interface PipelineStep {
  number: number;
  name: string;
  description: string;
}

export const PIPELINE_STEPS: PipelineStep[] = [
  { number: 1, name: 'Project Setup', description: 'Configure project settings' },
  { number: 2, name: 'Companies', description: 'Register companies' },
  { number: 3, name: 'Import PDFs', description: 'Upload annual reports' },
  { number: 4, name: 'Extract Data', description: 'AI-powered extraction' },
  { number: 5, name: 'Review', description: 'Verify flagged items' },
  { number: 6, name: 'Export', description: 'Download datasets' },
];

interface AppState {
  currentStep: number;
  project: ProjectData | null;
  settings: AppSettings;
  completedSteps: number[];

  setCurrentStep: (step: number) => void;
  setProject: (project: ProjectData | null) => void;
  updateSettings: (settings: Partial<AppSettings>) => void;
  completeStep: (step: number) => void;
  advanceToNextStep: () => void;
  getStepStatus: (stepNumber: number) => StepStatus;
  canNavigateToStep: (stepNumber: number) => boolean;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      currentStep: 1,
      project: null,
      settings: {
        claudeToken: '',
        maxRetries: 3,
        confidenceThreshold: 70,
        autoLearn: true,
        aiModel: 'claude-sonnet-4-5',
      },
      completedSteps: [],

      setCurrentStep: (step) => set({ currentStep: step }),

      setProject: (project) => set({ project }),

      updateSettings: (newSettings) =>
        set((state) => ({
          settings: { ...state.settings, ...newSettings },
        })),

      completeStep: (step) =>
        set((state) => ({
          completedSteps: state.completedSteps.includes(step)
            ? state.completedSteps
            : [...state.completedSteps, step],
        })),

      advanceToNextStep: () => {
        const { currentStep } = get();
        if (currentStep < 6) {
          set({ currentStep: currentStep + 1 });
        }
      },

      getStepStatus: (stepNumber) => {
        const { currentStep, completedSteps } = get();
        if (completedSteps.includes(stepNumber)) return 'completed';
        if (stepNumber === currentStep) return 'current';
        return 'upcoming';
      },

      canNavigateToStep: (stepNumber) => {
        const { currentStep, completedSteps } = get();
        return stepNumber === currentStep || completedSteps.includes(stepNumber);
      },
    }),
    {
      name: 'pdforce-storage',
    }
  )
);
