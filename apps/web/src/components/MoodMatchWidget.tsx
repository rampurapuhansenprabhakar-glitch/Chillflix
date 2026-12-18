import * as React from 'react';
import {
  BarChart3,
  Clock,
  Film,
  Info,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  WATCH_MOOD_META,
  recommendMovies,
  type MoviePick,
  type WatchFormat,
  type WatchMood,
} from '@adda/shared';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { cn } from '../lib/cn';

interface MoodMatchWidgetProps {
  variant: 'landing' | 'room';
  compact?: boolean;
  onStartRoomForMovie?: (movie: MoviePick) => void;
  onAddToQueue?: (movie: MoviePick) => Promise<void> | void;
  onCreatePollFromPicks?: (picks: MoviePick[]) => Promise<void> | void;
}

const MOOD_KEYS = Object.keys(WATCH_MOOD_META) as WatchMood[];

export function MoodMatchWidget({
  variant,
  compact = false,
  onStartRoomForMovie,
  onAddToQueue,
  onCreatePollFromPicks,
}: MoodMatchWidgetProps) {
  const [blendMode, setBlendMode] = React.useState(false);
  const [moodA, setMoodA] = React.useState<WatchMood>('laugh');
  const [moodB, setMoodB] = React.useState<WatchMood>('thriller');
  const [maxRuntimeMin, setMaxRuntimeMin] = React.useState<number | undefined>(undefined);
  const [format, setFormat] = React.useState<WatchFormat>('all');
  const [skippedIds, setSkippedIds] = React.useState<string[]>([]);
  const [addedIds, setAddedIds] = React.useState<string[]>([]);

  const picks = React.useMemo(() => {
    const res = recommendMovies({
      mood: moodA,
      secondMood: blendMode ? moodB : undefined,
      maxRuntimeMin,
      format,
      excludeIds: skippedIds,
      limit: compact ? 2 : 3,
    });
    // Reset cycle cleanly if user skipped through all matches
    if (res.length === 0 && skippedIds.length > 0) {
      return recommendMovies({
        mood: moodA,
        secondMood: blendMode ? moodB : undefined,
        maxRuntimeMin,
        format,
        limit: compact ? 2 : 3,
      });
    }
    return res;
  }, [moodA, moodB, blendMode, maxRuntimeMin, format, skippedIds, compact]);

  const handleShuffle = () => {
    if (picks.length === 0) {
      setSkippedIds([]);
      return;
    }
    setSkippedIds((prev) => [...prev, ...picks.map((p) => p.id)]);
  };

  return (
    <div
      className={cn(
        'rounded-3xl border border-border bg-surface/70 space-y-4',
        compact ? 'p-3.5' : 'p-5 sm:p-6 glass-panel shadow-glass',
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Badge tone="accent">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Pick For Us
            </Badge>
            <span className="text-[11px] font-medium text-ink-subtle">
              Quick Verdicts &amp; Mood Match
            </span>
          </div>
          <h3
            className={cn(
              'font-display font-bold text-ink mt-1.5',
              compact ? 'text-sm' : 'text-lg',
            )}
          >
            {blendMode
              ? 'Gang Blend: Merge two moods into one watch pick'
              : "Can't decide what to watch? Match your vibe"}
          </h3>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={blendMode ? 'primary' : 'outline'}
            onClick={() => {
              setBlendMode((v) => !v);
              setSkippedIds([]);
            }}
            title="Blend two friends' moods together"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {blendMode ? 'Gang Blend On' : 'Blend 2 Moods'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleShuffle}
            aria-label="Shuffle picks"
            title="Show different picks"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Mood Selectors */}
      <div className="space-y-2">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            {blendMode ? 'Friend 1 Mood' : 'Tonight’s Mood'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {MOOD_KEYS.map((key) => {
              const meta = WATCH_MOOD_META[key];
              const active = moodA === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setMoodA(key);
                    setSkippedIds([]);
                  }}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'border-accent bg-accent-soft text-ink'
                      : 'border-border bg-elevated/60 text-ink-muted hover:text-ink',
                  )}
                >
                  <span>{meta.emoji}</span>
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {blendMode && (
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              Friend 2 Mood
            </p>
            <div className="flex flex-wrap gap-1.5">
              {MOOD_KEYS.map((key) => {
                const meta = WATCH_MOOD_META[key];
                const active = moodB === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setMoodB(key);
                      setSkippedIds([]);
                    }}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-teal bg-teal/15 text-ink'
                        : 'border-border bg-elevated/60 text-ink-muted hover:text-ink',
                    )}
                  >
                    <span>{meta.emoji}</span>
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Time Limit + Format Filters */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1.5 text-ink-muted">
          <Clock className="h-3.5 w-3.5 text-accent-warm" aria-hidden="true" />
          <select
            aria-label="Maximum runtime"
            value={maxRuntimeMin ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              setMaxRuntimeMin(val ? Number(val) : undefined);
              setSkippedIds([]);
            }}
            className="h-8 rounded-lg border border-border bg-elevated px-2 text-xs text-ink"
          >
            <option value="">Any length</option>
            <option value="90">Quick (&le; 90 min)</option>
            <option value="125">Standard (&le; 2h 05m)</option>
            <option value="150">Feature (&le; 2h 30m)</option>
          </select>
        </label>

        <label className="flex items-center gap-1.5 text-ink-muted">
          <Film className="h-3.5 w-3.5 text-teal" aria-hidden="true" />
          <select
            aria-label="Format filter"
            value={format}
            onChange={(e) => {
              setFormat(e.target.value as WatchFormat);
              setSkippedIds([]);
            }}
            className="h-8 rounded-lg border border-border bg-elevated px-2 text-xs text-ink"
          >
            <option value="all">All formats</option>
            <option value="movie">Movies</option>
            <option value="series">Series marathons</option>
            <option value="anime">Anime</option>
          </select>
        </label>

        {variant === 'room' && picks.length >= 2 && onCreatePollFromPicks && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="ml-auto"
            onClick={() => void onCreatePollFromPicks(picks)}
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            Poll Top {picks.length}
          </Button>
        )}
      </div>

      {/* Results */}
      {picks.length === 0 ? (
        <div className="rounded-2xl border border-border bg-elevated/50 p-4 text-center text-xs text-ink-muted space-y-2">
          <p>No matches under that exact time &amp; format filter.</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setMaxRuntimeMin(undefined);
              setFormat('all');
              setSkippedIds([]);
            }}
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <div
          className={cn(
            'grid gap-3',
            compact ? 'grid-cols-1' : 'sm:grid-cols-3',
          )}
        >
          {picks.map((movie) => {
            const added = addedIds.includes(movie.id);
            return (
              <div
                key={movie.id}
                className="flex flex-col justify-between rounded-2xl border border-border bg-elevated/65 p-3.5 space-y-2.5"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-bold text-ink leading-snug">
                        {movie.title}
                      </p>
                      <p className="text-[11px] text-ink-subtle">
                        {movie.year} · {movie.runtimeMin}m · {movie.ageRating} ·{' '}
                        {movie.language}
                      </p>
                    </div>
                    <Badge tone="teal" className="shrink-0 text-[10px] capitalize">
                      {movie.kind}
                    </Badge>
                  </div>

                  <p className="inline-block rounded-lg bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                    {movie.verdict}
                  </p>

                  <div className="flex flex-wrap gap-1">
                    {movie.vibeTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-border bg-surface/70 px-1.5 py-0.5 text-[10px] text-ink-muted"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <p className="flex items-center gap-1 text-[10px] text-ink-subtle">
                    <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {movie.postCreditsNote}
                  </p>
                </div>

                <div className="pt-1">
                  {variant === 'room' && onAddToQueue ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={added ? 'secondary' : 'primary'}
                      className="w-full"
                      disabled={added}
                      onClick={async () => {
                        await onAddToQueue(movie);
                        setAddedIds((prev) => [...prev, movie.id]);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {added ? 'Added to Queue' : 'Add to Queue'}
                    </Button>
                  ) : variant === 'landing' && onStartRoomForMovie ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => onStartRoomForMovie(movie)}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Plan Room for This
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Strict Non-Hosting Legal Reminder */}
      <p className="flex items-center gap-1.5 text-[10px] text-ink-subtle">
        <ShieldCheck className="h-3.5 w-3.5 text-teal shrink-0" aria-hidden="true" />
        Recommendation guide only — ADDA never hosts or streams copyrighted catalogs; bring
        your own legal files, YouTube links, or licensed screen.
      </p>
    </div>
  );
}
