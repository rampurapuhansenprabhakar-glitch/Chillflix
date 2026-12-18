import * as React from 'react';
import { Flame, Globe, ShieldCheck, UserCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SUPPORTED_LOCALES, type SupportedLocale } from '@adda/shared';
import { useAccountStore } from '../store/account-store';
import { useUiStore } from '../store/ui-store';
import { SocialModal } from './SocialModal';
import { Button } from './ui/Button';
import { ThemeToggle } from './ui/ThemeToggle';

const LOCALE_LABELS: Record<SupportedLocale, string> = {
  en: 'English',
  te: 'తెలుగు (Beta)',
  hi: 'हिन्दी (Beta)',
};

export function Navbar() {
  const locale = useUiStore((s) => s.locale);
  const setLocale = useUiStore((s) => s.setLocale);
  const user = useAccountStore((s) => s.user);
  const notifications = useAccountStore((s) => s.notifications);
  const [showSocial, setShowSocial] = React.useState(false);

  const unreadAlerts = notifications.filter((n) => !n.read).length;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-ink hover:opacity-90 transition-opacity"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white shadow-glow">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="flex flex-col leading-none">
              <span className="font-display text-lg font-bold tracking-tight">ADDA</span>
              <span className="text-[10px] font-medium uppercase tracking-widest text-ink-subtle">
                Private Hangouts
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-3 py-1 text-xs text-ink-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-teal" aria-hidden="true" />
              No tracking · No recording
            </span>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowSocial(true)}
              className="relative"
              aria-label="Accounts, friends, and notifications"
            >
              <UserCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
              <span className="hidden sm:inline">
                {user ? `@${user.handle}` : 'Friends & Account'}
              </span>
              {unreadAlerts > 0 && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">
                  {unreadAlerts}
                </span>
              )}
            </Button>

            <label className="relative inline-flex items-center">
              <Globe className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-subtle" />
              <select
                aria-label="Language"
                value={locale}
                onChange={(e) => setLocale(e.target.value as SupportedLocale)}
                className="h-9 rounded-xl border border-border bg-surface/80 pl-8 pr-2.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
              >
                {SUPPORTED_LOCALES.map((loc) => (
                  <option key={loc} value={loc}>
                    {LOCALE_LABELS[loc]}
                  </option>
                ))}
              </select>
            </label>

            <ThemeToggle />
          </div>
        </div>
      </header>

      {showSocial && <SocialModal onClose={() => setShowSocial(false)} />}
    </>
  );
}
