import { Film, Gamepad2, MonitorUp, X } from 'lucide-react';
import { GAME_CATALOG, type GameId } from '@adda/shared';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface ActivityPickerModalProps {
  onSelectWatch: () => void;
  onSelectScreenShare: () => void;
  onSelectGame: (gameId: GameId) => void;
  onClose: () => void;
}

export function ActivityPickerModal({
  onSelectWatch,
  onSelectScreenShare,
  onSelectGame,
  onClose,
}: ActivityPickerModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Choose room activity"
    >
      <Card className="max-w-xl w-full space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-ink">
              What should we do together?
            </h2>
            <p className="text-xs text-ink-muted">
              Voice, video, and chat stay live while watching or playing.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Watch Together */}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
            Watch Together
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onSelectWatch();
              }}
              className="rounded-2xl border border-border bg-elevated/70 p-3.5 text-left hover:border-accent transition-colors"
            >
              <div className="flex items-center gap-2 font-display font-bold text-sm text-ink">
                <Film className="h-4 w-4 text-accent" />
                Synced Playback (Mode A)
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                Own file (hash-verified), direct MP4/HLS URL, or YouTube. Lowest lag.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onSelectScreenShare();
              }}
              className="rounded-2xl border border-border bg-elevated/70 p-3.5 text-left hover:border-teal transition-colors"
            >
              <div className="flex items-center gap-2 font-display font-bold text-sm text-ink">
                <MonitorUp className="h-4 w-4 text-teal" />
                Screen / Tab Share (Mode B)
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                Stream a browser tab or window with audio via SFU.
              </p>
            </button>
          </div>
        </div>

        {/* Party Games */}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
            Party Games (Up to 10 Players)
          </p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {GAME_CATALOG.map((game) => (
              <button
                key={game.id}
                type="button"
                onClick={() => {
                  onClose();
                  onSelectGame(game.id);
                }}
                className="rounded-2xl border border-border bg-elevated/70 p-3.5 text-left hover:border-accent-warm transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-1.5 font-display font-bold text-sm text-ink">
                    <Gamepad2 className="h-4 w-4 text-accent-warm shrink-0" />
                    {game.name}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{game.tagline}</p>
                </div>
                <span className="mt-2.5 text-[10px] font-mono text-ink-subtle">
                  {game.minPlayers}–{game.maxPlayers} players
                </span>
              </button>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}
