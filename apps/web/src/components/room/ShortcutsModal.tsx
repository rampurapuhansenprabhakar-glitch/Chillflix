import { Keyboard, Sliders, X } from 'lucide-react';
import { useMediaStore } from '../../store/media-store';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const shortcuts = [
    { key: 'M', desc: 'Mute or unmute microphone' },
    { key: 'V', desc: 'Turn camera on or off' },
    { key: 'C', desc: 'Toggle chat drawer' },
    { key: 'F', desc: 'Toggle fullscreen stage' },
    { key: 'Space', desc: 'Play / Pause movie (when watching & permitted)' },
    { key: '← / →', desc: 'Seek backward / forward 5 seconds' },
    { key: '?', desc: 'Show this shortcuts panel' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
    >
      <Card className="max-w-md w-full space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-accent" />
            Keyboard Shortcuts
          </h2>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close shortcuts">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <ul className="space-y-2">
          {shortcuts.map((s) => (
            <li
              key={s.key}
              className="flex items-center justify-between rounded-xl border border-border bg-elevated/60 px-3 py-2 text-sm"
            >
              <span className="text-ink-muted">{s.desc}</span>
              <kbd className="rounded-lg border border-border-strong bg-surface px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                {s.key}
              </kbd>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export function MediaSettingsModal({ onClose }: { onClose: () => void }) {
  const {
    mode,
    fallbackReason,
    pttEnabled,
    autoDuckEnabled,
    backgroundBlurEnabled,
    audioOnlyMode,
    setPttEnabled,
    setAutoDuckEnabled,
    setBackgroundBlurEnabled,
    setAudioOnlyMode,
  } = useMediaStore();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Media & quality settings"
    >
      <Card className="max-w-md w-full space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
            <Sliders className="h-5 w-5 text-accent" />
            Media &amp; Quality Settings
          </h2>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close settings">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {mode === 'local-fallback' && fallbackReason && (
          <div className="rounded-2xl border border-status-fair/35 bg-status-fair/10 p-3 text-xs text-status-fair">
            {fallbackReason}
          </div>
        )}

        <div className="space-y-3">
          {[
            {
              label: 'Push-to-Talk mode',
              desc: 'Keep mic muted until you hold the Talk button.',
              checked: pttEnabled,
              onChange: (v: boolean) => void setPttEnabled(v),
            },
            {
              label: 'Auto-duck movie volume',
              desc: 'Gently lower movie audio while friends are speaking.',
              checked: autoDuckEnabled,
              onChange: setAutoDuckEnabled,
            },
            {
              label: 'Background blur',
              desc: 'Soften your camera background (auto-disables on low FPS).',
              checked: backgroundBlurEnabled,
              onChange: setBackgroundBlurEnabled,
            },
            {
              label: 'Audio-first bandwidth saver',
              desc: 'Hide remote camera video to prioritize crisp audio & movie sync.',
              checked: audioOnlyMode,
              onChange: setAudioOnlyMode,
            },
          ].map((item) => (
            <label
              key={item.label}
              className="flex items-start justify-between gap-3 rounded-2xl border border-border bg-elevated/60 p-3 cursor-pointer"
            >
              <div>
                <p className="text-sm font-medium text-ink">{item.label}</p>
                <p className="text-xs text-ink-muted">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.onChange(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[var(--accent-primary)] rounded"
              />
            </label>
          ))}
        </div>
      </Card>
    </div>
  );
}
