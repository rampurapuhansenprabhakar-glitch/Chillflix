import * as React from 'react';
import { AlertTriangle, MonitorUp, Wifi, X } from 'lucide-react';
import { SCREEN_SHARE_PRESETS, type ScreenSharePresetKey } from '@adda/shared';
import { useMediaStore } from '../../store/media-store';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { cn } from '../../lib/cn';

export function ScreenShareModal({
  canShare,
  onClose,
}: {
  canShare: boolean;
  onClose: () => void;
}) {
  const startScreenShare = useMediaStore((s) => s.startScreenShare);
  const [preset, setPreset] = React.useState<ScreenSharePresetKey>('movie');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Screen and tab share options"
    >
      <Card className="max-w-lg w-full space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
            <MonitorUp className="h-5 w-5 text-teal" />
            Share Screen or Browser Tab
          </h2>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {!canShare ? (
          <div className="rounded-2xl border border-status-fair/35 bg-status-fair/10 p-3 text-xs text-status-fair">
            The host has restricted screen sharing to hosts/co-hosts in this room.
          </div>
        ) : (
          <>
            {/* Quality Presets */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              {(['movie', 'low_bandwidth'] as const).map((key) => {
                const cfg = SCREEN_SHARE_PRESETS[key];
                const active = preset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPreset(key)}
                    className={cn(
                      'rounded-2xl border p-3 text-left transition-colors',
                      active
                        ? 'border-accent bg-accent-soft'
                        : 'border-border bg-elevated/60 hover:bg-elevated',
                    )}
                  >
                    <p className="font-semibold text-sm text-ink flex items-center gap-1.5">
                      <Wifi className="h-3.5 w-3.5 text-accent" />
                      {key === 'movie' ? 'Movie Quality' : 'Low Bandwidth'}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">{cfg.label}</p>
                  </button>
                );
              })}
            </div>

            {/* DRM Warning */}
            <div className="rounded-2xl border border-status-fair/35 bg-status-fair/10 p-3 text-xs text-status-fair space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                DRM &amp; Black Screen Notice
              </p>
              <p>
                Protected streaming services (Netflix, Prime Video, Disney+, etc.) enforce
                hardware DRM and may show a black screen when captured. ADDA does not bypass
                DRM. For best quality and zero lag, use <strong>Watch Together (Mode A)</strong>{' '}
                with your own file, direct URL, or YouTube.
              </p>
            </div>

            {/* Browser / OS Tab Audio Instructions */}
            <div className="rounded-2xl border border-border bg-elevated/50 p-3 text-xs text-ink-muted space-y-1">
              <p className="font-semibold text-ink">How to include audio:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>
                  <strong>Chrome / Edge (Best):</strong> Choose the <em>Browser Tab</em> tab
                  and check <em>&ldquo;Also share tab audio&rdquo;</em>.
                </li>
                <li>
                  <strong>Windows:</strong> Entire-screen share supports system audio; tab share
                  is cleanest for movies.
                </li>
                <li>
                  <strong>macOS / Safari / Firefox:</strong> Share a Chrome/Edge tab for audio,
                  as macOS restricts full-screen system audio capture in most browsers.
                </li>
              </ul>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  void startScreenShare(preset);
                }}
              >
                Start Sharing
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
