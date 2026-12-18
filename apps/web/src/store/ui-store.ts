import { create } from 'zustand';
import { TRANSLATIONS, type SupportedLocale } from '@adda/shared';

export type ThemeMode = 'dark' | 'light';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

interface UiState {
  theme: ThemeMode;
  locale: SupportedLocale;
  toasts: ToastItem[];
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLocale: (locale: SupportedLocale) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const stored = window.localStorage.getItem('adda.theme');
  if (stored === 'light' || stored === 'dark') return stored;
  return 'dark';
}

function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

const initialTheme = getInitialTheme();
applyThemeToDocument(initialTheme);

export const useUiStore = create<UiState>((set) => ({
  theme: initialTheme,
  locale: 'en',
  toasts: [],
  setTheme: (theme) => {
    window.localStorage.setItem('adda.theme', theme);
    applyThemeToDocument(theme);
    set({ theme });
  },
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === 'dark' ? 'light' : 'dark';
      window.localStorage.setItem('adda.theme', next);
      applyThemeToDocument(next);
      return { theme: next };
    }),
  setLocale: (locale) => set({ locale }),
  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, 4200);
  },
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

export function useTranslations() {
  const locale = useUiStore((s) => s.locale);
  return TRANSLATIONS[locale];
}
