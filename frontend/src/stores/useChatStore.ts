import { create } from 'zustand';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface AppError {
  endpoint: string;
  status: number;
  message: string;
  timestamp: string;
  page: string;
}

interface ChatState {
  isOpen: boolean;
  messages: ChatMessage[];
  errors: AppError[];
  isLoading: boolean;

  toggleOpen: () => void;
  setOpen: (open: boolean) => void;
  addMessage: (role: 'user' | 'assistant', content: string) => void;
  clearMessages: () => void;
  setLoading: (loading: boolean) => void;
  addError: (error: Omit<AppError, 'timestamp'>) => void;
  clearErrors: () => void;
  getRecentErrors: () => AppError[];
}

export const useChatStore = create<ChatState>()((set, get) => ({
  isOpen: false,
  messages: [],
  errors: [],
  isLoading: false,

  toggleOpen: () => set((s) => ({ isOpen: !s.isOpen })),
  setOpen: (isOpen) => set({ isOpen }),

  addMessage: (role, content) =>
    set((s) => ({
      messages: [
        ...s.messages,
        { id: crypto.randomUUID(), role, content, timestamp: new Date().toISOString() },
      ],
    })),

  clearMessages: () => set({ messages: [] }),
  setLoading: (isLoading) => set({ isLoading }),

  addError: (error) =>
    set((s) => ({
      errors: [...s.errors.slice(-19), { ...error, timestamp: new Date().toISOString() }],
    })),

  clearErrors: () => set({ errors: [] }),
  getRecentErrors: () => get().errors.slice(-5),
}));
