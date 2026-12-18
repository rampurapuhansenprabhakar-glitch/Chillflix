import * as React from 'react';
import Hls from 'hls.js';
import {
  AlertTriangle,
  Captions,
  FileVideo,
  Link2,
  Loader2,
  MonitorUp,
  Pause,
  Play,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import {
  computeExpectedMediaTimeSec,
  evaluateDriftCorrection,
  findActiveSubtitleCue,
  parseSubtitles,
  type SubtitleCue,
} from '@adda/shared';
import { computePartialFileHash } from '../../lib/file-hash';
import { useMediaStore } from '../../store/media-store';
import { useRoomStore } from '../../store/room-store';
import { useUiStore } from '../../store/ui-store';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { cn } from '../../lib/cn';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: () => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState?: { PLAYING: number; PAUSED: number; BUFFERING: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (sec: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setVolume: (vol: number) => void;
  setPlaybackRate: (rate: number) => void;
  destroy: () => void;
}

function extractYoutubeId(raw: string): string | null {
  const match = raw.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,20})/);
  return match?.[1] ?? null;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function WatchStage() {
  const snapshot = useRoomStore((s) => s.snapshot);
  const selfId = useRoomStore((s) => s.selfId);
  const clockOffsetMs = useRoomStore((s) => s.clockOffsetMs);
  const setWatchSource = useRoomStore((s) => s.setWatchSource);
  const controlWatch = useRoomStore((s) => s.controlWatch);
  const reportWatchStatus = useRoomStore((s) => s.reportWatchStatus);
  const stopWatch = useRoomStore((s) => s.stopWatch);
  const pushToast = useUiStore((s) => s.pushToast);

  const autoDuckEnabled = useMediaStore((s) => s.autoDuckEnabled);
  const activeSpeakerIds = useMediaStore((s) => s.activeSpeakerIds);
  const localScreenStream = useMediaStore((s) => s.localScreenStream);
  const activeScreenSharer = useMediaStore((s) => s.activeScreenSharer);
  const remoteStreams = useMediaStore((s) => s.remoteStreams);

  const videoRef = React.useRef<HTMLVideoElement>(null);
  const screenVideoRef = React.useRef<HTMLVideoElement>(null);
  const screenAudioRef = React.useRef<HTMLAudioElement>(null);
  const ytContainerRef = React.useRef<HTMLDivElement>(null);
  const ytPlayerRef = React.useRef<YTPlayerInstance | null>(null);
  const hlsRef = React.useRef<Hls | null>(null);
  const suppressSyncEmitRef = React.useRef(false);

  // Source picker state
  const [sourceTab, setSourceTab] = React.useState<'file' | 'url' | 'youtube'>('file');
  const [urlInput, setUrlInput] = React.useState('');
  const [titleInput, setTitleInput] = React.useState('');
  const [ytInput, setYtInput] = React.useState('');

  // Local media state
  const [localFileUrl, setLocalFileUrl] = React.useState<string | null>(null);
  const [localFileHash, setLocalFileHash] = React.useState<string | null>(null);
  const [localFileName, setLocalFileName] = React.useState<string | null>(null);
  const [playbackError, setPlaybackError] = React.useState<string | null>(null);
  const [needsGesture, setNeedsGesture] = React.useState(false);
  const [currentTimeSec, setCurrentTimeSec] = React.useState(0);
  const [durationSec, setDurationSec] = React.useState(0);
  const [volume, setVolume] = React.useState(0.85);
  const [muted, setMuted] = React.useState(false);

  // Subtitles state
  const [subtitles, setSubtitles] = React.useState<SubtitleCue[]>([]);
  const [subtitleDelaySec, setSubtitleDelaySec] = React.useState(0);
  const [subtitleSize, setSubtitleSize] = React.useState<'sm' | 'md' | 'lg'>('md');
  const [subtitleColor, setSubtitleColor] = React.useState('#FFFFFF');
  const [showSubtitleControls, setShowSubtitleControls] = React.useState(false);

  const watchState = snapshot?.watchState;
  const source = watchState?.source ?? null;
  const self = snapshot?.participants.find((p) => p.id === selfId);
  const canControl = Boolean(
    self?.role === 'host' ||
      self?.role === 'co-host' ||
      snapshot?.permissions.allowGuestPlaybackControl,
  );

  const someoneSpeaking = activeSpeakerIds.length > 0;
  const effectiveVolume = muted ? 0 : autoDuckEnabled && someoneSpeaking ? volume * 0.25 : volume;

  // Cleanup local file object URL
  React.useEffect(() => {
    return () => {
      if (localFileUrl) URL.revokeObjectURL(localFileUrl);
    };
  }, [localFileUrl]);

  // Attach Screen Share stream (Mode B)
  React.useEffect(() => {
    if (source?.kind !== 'screen_share') return;
    const vEl = screenVideoRef.current;
    const aEl = screenAudioRef.current;

    if (localScreenStream && vEl) {
      vEl.srcObject = localScreenStream;
      return () => {
        vEl.srcObject = null;
      };
    }

    if (activeScreenSharer) {
      const rem = remoteStreams[activeScreenSharer.participantId];
      if (rem?.screenTrack && vEl) {
        rem.screenTrack.attach(vEl);
      }
      if (rem?.screenAudioTrack && aEl) {
        rem.screenAudioTrack.attach(aEl);
      }
      return () => {
        if (rem?.screenTrack && vEl) rem.screenTrack.detach(vEl);
        if (rem?.screenAudioTrack && aEl) rem.screenAudioTrack.detach(aEl);
      };
    }
    return undefined;
  }, [source?.kind, localScreenStream, activeScreenSharer, remoteStreams]);

  // Attach Direct URL / HLS or Local File to <video> (Mode A)
  React.useEffect(() => {
    const el = videoRef.current;
    setPlaybackError(null);
    if (!el || !source || source.kind === 'youtube' || source.kind === 'screen_share') {
      hlsRef.current?.destroy();
      hlsRef.current = null;
      return;
    }

    const mediaUrl = source.kind === 'local_file' ? localFileUrl : source.url;
    if (!mediaUrl) return;

    hlsRef.current?.destroy();
    hlsRef.current = null;

    if (mediaUrl.toLowerCase().includes('.m3u8') && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true });
      hls.loadSource(mediaUrl);
      hls.attachMedia(el);
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          setPlaybackError('HLS stream failed to load. Check CORS or stream URL.');
        }
      });
      hlsRef.current = hls;
    } else {
      el.src = mediaUrl;
    }

    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [source, localFileUrl]);

  // Attach YouTube IFrame API (Mode A)
  React.useEffect(() => {
    if (source?.kind !== 'youtube' || !source.youtubeVideoId || !ytContainerRef.current) {
      ytPlayerRef.current?.destroy();
      ytPlayerRef.current = null;
      return;
    }

    const videoId = source.youtubeVideoId;
    let cancelled = false;

    const mountPlayer = () => {
      if (cancelled || !ytContainerRef.current || !window.YT?.Player) return;
      ytPlayerRef.current?.destroy();
      ytPlayerRef.current = new window.YT.Player(ytContainerRef.current, {
        videoId,
        playerVars: { autoplay: 0, controls: 0, rel: 0, modestbranding: 1 },
        events: {
          onReady: (e) => {
            e.target.setVolume(Math.round(effectiveVolume * 100));
            setDurationSec(e.target.getDuration() || 0);
            reportWatchStatus({ status: 'ready' });
          },
          onError: () => {
            setPlaybackError('YouTube could not play this video (embed may be disabled by owner).');
          },
        },
      });
    };

    if (window.YT?.Player) {
      mountPlayer();
    } else {
      const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!existingScript) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(script);
      }
      window.onYouTubeIframeAPIReady = mountPlayer;
    }

    return () => {
      cancelled = true;
      ytPlayerRef.current?.destroy();
      ytPlayerRef.current = null;
    };
  }, [source?.kind, source?.youtubeVideoId]);

  // Apply volume & auto-ducking smoothly
  React.useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = effectiveVolume;
      videoRef.current.muted = muted;
    }
    if (ytPlayerRef.current) {
      ytPlayerRef.current.setVolume(Math.round(effectiveVolume * 100));
    }
  }, [effectiveVolume, muted]);

  // Authoritative NTP Sync Loop (runs every 650ms)
  React.useEffect(() => {
    if (!watchState || !source || source.kind === 'screen_share') return;

    const timer = window.setInterval(() => {
      const expectedSec = computeExpectedMediaTimeSec(
        watchState,
        Date.now(),
        clockOffsetMs,
      );

      if (source.kind === 'youtube' && ytPlayerRef.current) {
        const yt = ytPlayerRef.current;
        const actual = yt.getCurrentTime?.() ?? 0;
        setCurrentTimeSec(actual);
        setDurationSec(yt.getDuration?.() ?? 0);

        if (watchState.isPlaying) yt.playVideo?.();
        else yt.pauseVideo?.();

        const correction = evaluateDriftCorrection(actual, expectedSec, watchState.playbackRate);
        if (correction.action === 'hard_seek') {
          yt.seekTo?.(correction.seekToSec, true);
        }
        return;
      }

      const el = videoRef.current;
      if (!el || el.readyState < 1) return;
      setCurrentTimeSec(el.currentTime);
      setDurationSec(el.duration || 0);

      suppressSyncEmitRef.current = true;
      if (watchState.isPlaying && el.paused) {
        void el.play().catch(() => {
          setNeedsGesture(true);
        });
      } else if (!watchState.isPlaying && !el.paused) {
        el.pause();
      }

      const correction = evaluateDriftCorrection(
        el.currentTime,
        expectedSec,
        watchState.playbackRate,
      );
      if (correction.action === 'soft_rate') {
        el.playbackRate = correction.targetRate;
      } else if (correction.action === 'hard_seek') {
        el.playbackRate = watchState.playbackRate;
        el.currentTime = correction.seekToSec;
      } else {
        el.playbackRate = watchState.playbackRate;
      }
      window.setTimeout(() => {
        suppressSyncEmitRef.current = false;
      }, 60);
    }, 650);

    return () => window.clearInterval(timer);
  }, [watchState, source, clockOffsetMs]);

  const handleLocalFilePick = async (file: File) => {
    const hash = await computePartialFileHash(file);
    const objUrl = URL.createObjectURL(file);
    if (localFileUrl) URL.revokeObjectURL(localFileUrl);
    setLocalFileUrl(objUrl);
    setLocalFileHash(hash);
    setLocalFileName(file.name);

    if (!source || source.kind !== 'local_file') {
      if (canControl) {
        await setWatchSource({
          kind: 'local_file',
          title: file.name,
          fileHash: hash,
          fileSizeBytes: file.size,
        });
      } else {
        pushToast({
          title: 'Local file loaded',
          description: 'Waiting for host to start the shared file session.',
          variant: 'info',
        });
      }
    } else {
      const mismatch = Boolean(source.fileHash && source.fileHash !== hash);
      reportWatchStatus({
        status: mismatch ? 'mismatch' : 'ready',
        fileHash: hash,
      });
      if (mismatch) {
        pushToast({
          title: 'Video file mismatch detected',
          description:
            'Your file hash differs from the host’s file—timestamps or cuts may not match.',
          variant: 'warning',
        });
      }
    }
  };

  const handleLoadSubtitles = async (file: File) => {
    const text = await file.text();
    const parsed = parseSubtitles(text);
    setSubtitles(parsed);
    pushToast({
      title: `Loaded ${parsed.length} subtitle cues`,
      description: file.name,
      variant: 'success',
    });
  };

  const activeCue = findActiveSubtitleCue(subtitles, currentTimeSec, subtitleDelaySec);
  const fileMismatch =
    source?.kind === 'local_file' &&
    Boolean(source.fileHash && localFileHash && source.fileHash !== localFileHash);

  if (!source) {
    return (
      <div className="rounded-3xl glass-panel p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Badge tone="accent">Watch Together · Mode A</Badge>
            <h2 className="font-display text-xl font-bold text-ink mt-1">
              Load a Movie or Video to Sync
            </h2>
          </div>
          <p className="text-[11px] text-ink-subtle flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-teal" />
            ADDA never uploads, hosts, or distributes movies.
          </p>
        </div>

        <div className="flex gap-2">
          {(
            [
              { id: 'file', label: 'Own File (Zero Lag)', Icon: FileVideo },
              { id: 'url', label: 'Direct URL / HLS', Icon: Link2 },
              { id: 'youtube', label: 'YouTube', Icon: Youtube },
            ] as const
          ).map(({ id, label, Icon }) => (
            <Button
              key={id}
              size="sm"
              variant={sourceTab === id ? 'primary' : 'outline'}
              onClick={() => setSourceTab(id)}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Button>
          ))}
        </div>

        {sourceTab === 'file' && (
          <div className="rounded-2xl border border-dashed border-border-strong bg-elevated/40 p-6 text-center space-y-3">
            <FileVideo className="mx-auto h-9 w-9 text-accent" />
            <p className="text-sm font-medium text-ink">
              Each friend picks the same local video file from their device.
            </p>
            <p className="text-xs text-ink-muted max-w-md mx-auto">
              Only play/pause/seek timestamps sync—full 1080p/4K stays crystal clear with
              zero server upload. Partial SHA-256 hash verifies everyone has the exact same cut.
            </p>
            <label className="inline-block">
              <input
                type="file"
                accept="video/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleLocalFilePick(f);
                }}
              />
              <span className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover">
                Choose Video File
              </span>
            </label>
          </div>
        )}

        {sourceTab === 'url' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!urlInput.trim()) return;
              void setWatchSource({
                kind: 'direct_url',
                title: titleInput.trim() || 'Shared Video Stream',
                url: urlInput.trim(),
              });
            }}
            className="space-y-3"
          >
            <Input
              label="Video title"
              placeholder="e.g., Short Film"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
            />
            <Input
              label="Direct MP4 / WebM / HLS (.m3u8) URL"
              placeholder="https://example.com/video.mp4"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              required
            />
            <Button type="submit" disabled={!canControl}>
              {canControl ? 'Load Stream for Room' : 'Host controls playback'}
            </Button>
          </form>
        )}

        {sourceTab === 'youtube' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const id = extractYoutubeId(ytInput.trim());
              if (!id) {
                pushToast({ title: 'Paste a valid YouTube link', variant: 'warning' });
                return;
              }
              void setWatchSource({
                kind: 'youtube',
                title: titleInput.trim() || 'YouTube Watch Party',
                youtubeVideoId: id,
              });
            }}
            className="space-y-3"
          >
            <Input
              label="Title (optional)"
              placeholder="e.g., Comedy Sketch"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
            />
            <Input
              label="YouTube URL"
              placeholder="https://www.youtube.com/watch?v=..."
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              required
            />
            <Button type="submit" disabled={!canControl}>
              {canControl ? 'Load YouTube Video' : 'Host controls playback'}
            </Button>
          </form>
        )}
      </div>
    );
  }

  // Active Watch Together Stage (Mode A or Mode B)
  return (
    <div className="rounded-3xl glass-panel overflow-hidden flex flex-col">
      {/* Stage Top Info Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5 bg-surface/60">
        <div className="flex items-center gap-2 min-w-0">
          <Badge tone={source.kind === 'screen_share' ? 'teal' : 'accent'}>
            {source.kind === 'screen_share' ? 'Mode B · Screen Share' : 'Mode A · Synced'}
          </Badge>
          <span className="truncate text-sm font-semibold text-ink">{source.title}</span>
          {watchState?.pausedByBuffer && (
            <Badge tone="fair">
              <Loader2 className="h-3 w-3 animate-spin" />
              Waiting for buffering...
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Per-participant sync status pills */}
          {source.kind !== 'screen_share' && snapshot && (
            <div className="hidden md:flex items-center gap-1">
              {snapshot.participants.map((p) => {
                const st = watchState?.participantStatuses[p.id]?.status ?? 'ready';
                return (
                  <span
                    key={p.id}
                    title={`${p.displayName}: ${st}`}
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-medium border',
                      st === 'ready'
                        ? 'border-status-good/30 bg-status-good/10 text-status-good'
                        : st === 'buffering'
                          ? 'border-status-fair/30 bg-status-fair/10 text-status-fair'
                          : 'border-status-poor/30 bg-status-poor/10 text-status-poor',
                    )}
                  >
                    {p.displayName.split(' ')[0]}: {st}
                  </span>
                );
              })}
            </div>
          )}

          {canControl && (
            <Button size="sm" variant="outline" onClick={stopWatch}>
              <Square className="h-3 w-3" />
              Stop Watch
            </Button>
          )}
        </div>
      </div>

      {/* Video Surface */}
      <div className="relative aspect-video w-full bg-black flex items-center justify-center">
        {source.kind === 'screen_share' ? (
          localScreenStream || activeScreenSharer ? (
            <>
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted={Boolean(localScreenStream)}
                className="h-full w-full object-contain"
              />
              <audio ref={screenAudioRef} autoPlay />
            </>
          ) : (
            <div className="text-center space-y-2 p-6 text-white/80">
              <MonitorUp className="mx-auto h-8 w-8 text-teal" />
              <p className="text-sm">Waiting for screen share video stream...</p>
            </div>
          )
        ) : source.kind === 'youtube' ? (
          <div ref={ytContainerRef} className="h-full w-full" />
        ) : source.kind === 'local_file' && !localFileUrl ? (
          <div className="text-center space-y-3 p-6 text-white max-w-md">
            <FileVideo className="mx-auto h-9 w-9 text-accent" />
            <p className="font-display text-lg font-bold">
              Select your copy of &ldquo;{source.title}&rdquo;
            </p>
            <p className="text-xs text-white/75">
              Expected file hash: <span className="font-mono">{source.fileHash}</span>
            </p>
            <label className="inline-block">
              <input
                type="file"
                accept="video/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleLocalFilePick(f);
                }}
              />
              <span className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-white">
                Load My Local File
              </span>
            </label>
          </div>
        ) : (
          <video
            ref={videoRef}
            playsInline
            onWaiting={() => reportWatchStatus({ status: 'buffering', fileHash: localFileHash ?? undefined })}
            onCanPlay={() => reportWatchStatus({ status: 'ready', fileHash: localFileHash ?? undefined })}
            onError={() =>
              setPlaybackError('Could not play this video file or stream URL in your browser.')
            }
            className="h-full w-full object-contain"
          />
        )}

        {/* Custom Subtitles Overlay */}
        {activeCue && (
          <div className="pointer-events-none absolute inset-x-6 bottom-6 flex justify-center">
            <span
              className={cn(
                'rounded-xl bg-black/75 px-3 py-1.5 text-center font-medium leading-snug whitespace-pre-line',
                subtitleSize === 'sm' ? 'text-xs' : subtitleSize === 'lg' ? 'text-lg' : 'text-sm',
              )}
              style={{ color: subtitleColor }}
            >
              {activeCue.text}
            </span>
          </div>
        )}

        {/* Safari Autoplay Gesture Banner */}
        {needsGesture && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70">
            <Button
              size="lg"
              onClick={() => {
                setNeedsGesture(false);
                void videoRef.current?.play();
              }}
            >
              <Play className="h-5 w-5" />
              Click to Start Synced Playback
            </Button>
          </div>
        )}
      </div>

      {/* Warnings */}
      {fileMismatch && (
        <div className="flex items-center gap-2 bg-status-poor/15 px-4 py-2 text-xs text-status-poor">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            File mismatch: your file ({localFileName}) does not match the host&apos;s hash.
          </span>
        </div>
      )}

      {playbackError && (
        <div className="flex items-center gap-2 bg-status-poor/15 px-4 py-2 text-xs text-status-poor">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{playbackError}</span>
        </div>
      )}

      {/* Playback Controls + Subtitles Bar (Mode A) */}
      {source.kind !== 'screen_share' && (
        <div className="border-t border-border bg-surface/75 px-4 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              variant="secondary"
              disabled={!canControl}
              onClick={() =>
                controlWatch({
                  action: watchState?.isPlaying ? 'pause' : 'play',
                  mediaTimeSec: currentTimeSec,
                })
              }
              aria-label={watchState?.isPlaying ? 'Pause' : 'Play'}
            >
              {watchState?.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>

            <span className="font-mono text-xs text-ink-muted">
              {formatClock(currentTimeSec)} / {formatClock(durationSec)}
            </span>

            <input
              type="range"
              min={0}
              max={Math.max(1, durationSec)}
              value={Math.min(currentTimeSec, Math.max(1, durationSec))}
              disabled={!canControl}
              onChange={(e) =>
                controlWatch({ action: 'seek', mediaTimeSec: Number(e.target.value) })
              }
              aria-label="Seek timeline"
              className="flex-1 min-w-[120px] accent-[var(--accent-primary)]"
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="text-ink-muted hover:text-ink"
                aria-label={muted ? 'Unmute video' : 'Mute video'}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Video volume"
                className="w-16 accent-[var(--accent-primary)]"
              />
            </div>

            <select
              disabled={!canControl}
              value={watchState?.playbackRate ?? 1}
              onChange={(e) =>
                controlWatch({
                  action: 'rate',
                  mediaTimeSec: currentTimeSec,
                  playbackRate: Number(e.target.value),
                })
              }
              aria-label="Playback speed"
              className="h-8 rounded-lg border border-border bg-elevated px-2 text-xs text-ink"
            >
              {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                <option key={r} value={r}>
                  {r}x
                </option>
              ))}
            </select>

            <Button
              size="sm"
              variant={showSubtitleControls ? 'secondary' : 'ghost'}
              onClick={() => setShowSubtitleControls((v) => !v)}
              title="Subtitles (.srt / .vtt)"
            >
              <Captions className="h-4 w-4" />
            </Button>
          </div>

          {showSubtitleControls && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-elevated/60 p-2.5 text-xs">
              <label className="cursor-pointer rounded-lg border border-border-strong bg-surface px-2.5 py-1 font-medium text-ink">
                Load .srt / .vtt
                <input
                  type="file"
                  accept=".srt,.vtt,text/vtt"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleLoadSubtitles(f);
                  }}
                />
              </label>

              <label className="flex items-center gap-1.5 text-ink-muted">
                Delay:
                <input
                  type="number"
                  step={0.5}
                  min={-10}
                  max={10}
                  value={subtitleDelaySec}
                  onChange={(e) => setSubtitleDelaySec(Number(e.target.value))}
                  className="w-14 rounded-lg border border-border bg-surface px-1.5 py-0.5 text-ink"
                />
                s
              </label>

              <select
                value={subtitleSize}
                onChange={(e) => setSubtitleSize(e.target.value as 'sm' | 'md' | 'lg')}
                className="rounded-lg border border-border bg-surface px-2 py-1 text-ink"
              >
                <option value="sm">Small text</option>
                <option value="md">Medium text</option>
                <option value="lg">Large text</option>
              </select>

              <input
                type="color"
                value={subtitleColor}
                onChange={(e) => setSubtitleColor(e.target.value)}
                aria-label="Subtitle color"
                className="h-6 w-8 rounded border border-border bg-transparent"
              />
            </div>
          )}

          <p className="text-[10px] text-ink-subtle flex items-center justify-between">
            <span>ADDA does not host or distribute movies; users play their own legal content.</span>
            <span className="font-mono">NTP offset: {clockOffsetMs} ms</span>
          </p>
        </div>
      )}
    </div>
  );
}
