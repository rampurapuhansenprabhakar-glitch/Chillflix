import { Moon, Sun } from 'lucide-react';
import { useUiStore } from '../../store/ui-store';
import { Button } from './Button';

export function ThemeToggle() {
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      className="h-9 w-9 p-0 rounded-xl"
    >
      {theme === 'dark' ? (
        <Sun className="h-4 w-4 text-accent-warm" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-ink" aria-hidden="true" />
      )}
    </Button>
  );
}
