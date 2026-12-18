import { SYNC_HARD_THRESHOLD_MS, SYNC_SOFT_THRESHOLD_MS } from './constants.js';

export interface ClockSample {
  clientSentAt: number;
  serverTime: number;
  clientReceivedAt: number;
}

/**
 * Compute median NTP-style clock offset (serverTime - localTime) in ms,
 * discarding high-RTT outliers.
 */
export function computeClockOffsetMs(samples: ClockSample[]): number {
  if (samples.length === 0) return 0;

  const evaluated = samples
    .map((s) => {
      const rtt = Math.max(0, s.clientReceivedAt - s.clientSentAt);
      const offset = s.serverTime - (s.clientSentAt + rtt / 2);
      return { rtt, offset };
    })
    .sort((a, b) => a.rtt - b.rtt);

  // Use the lower-RTT half to reject network jitter spikes
  const bestHalf = evaluated.slice(0, Math.max(1, Math.ceil(evaluated.length / 2)));
  const offsets = bestHalf.map((s) => s.offset).sort((a, b) => a - b);
  const mid = Math.floor(offsets.length / 2);
  if (offsets.length % 2 === 1) {
    return Math.round(offsets[mid] ?? 0);
  }
  return Math.round(((offsets[mid - 1] ?? 0) + (offsets[mid] ?? 0)) / 2);
}

export interface PlaybackAnchor {
  isPlaying: boolean;
  anchorMediaTimeSec: number;
  anchorServerTimeMs: number;
  playbackRate: number;
}

/** Compute authoritative expected media position (seconds) at localNowMs. */
export function computeExpectedMediaTimeSec(
  anchor: PlaybackAnchor,
  localNowMs: number,
  clockOffsetMs: number,
): number {
  if (!anchor.isPlaying) {
    return Math.max(0, anchor.anchorMediaTimeSec);
  }
  const estimatedServerNowMs = localNowMs + clockOffsetMs;
  const elapsedSec = Math.max(0, (estimatedServerNowMs - anchor.anchorServerTimeMs) / 1000);
  return Math.max(0, anchor.anchorMediaTimeSec + elapsedSec * anchor.playbackRate);
}

export type DriftCorrection =
  | { action: 'none'; driftMs: number; targetRate: number }
  | { action: 'soft_rate'; driftMs: number; targetRate: number }
  | { action: 'hard_seek'; driftMs: number; seekToSec: number };

/**
 * Decide drift correction:
 * - <= 300ms: aligned
 * - 300ms..1500ms: smooth playbackRate nudge (0.95..1.05)
 * - > 1500ms: hard seek
 */
export function evaluateDriftCorrection(
  actualMediaTimeSec: number,
  expectedMediaTimeSec: number,
  baseRate: number,
): DriftCorrection {
  const driftSec = expectedMediaTimeSec - actualMediaTimeSec; // positive => client is behind
  const driftMs = Math.round(driftSec * 1000);
  const absDriftMs = Math.abs(driftMs);

  if (absDriftMs <= SYNC_SOFT_THRESHOLD_MS) {
    return { action: 'none', driftMs, targetRate: baseRate };
  }

  if (absDriftMs <= SYNC_HARD_THRESHOLD_MS) {
    const nudge = Math.max(-0.05, Math.min(0.05, (driftMs / 1000) * 0.08));
    const targetRate = Number(Math.max(0.95, Math.min(1.05, baseRate + nudge)).toFixed(3));
    return { action: 'soft_rate', driftMs, targetRate };
  }

  return {
    action: 'hard_seek',
    driftMs,
    seekToSec: Math.max(0, expectedMediaTimeSec),
  };
}

export interface SubtitleCue {
  id: number;
  startSec: number;
  endSec: number;
  text: string;
}

function parseTimestampToSec(raw: string): number | null {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  const secPart = Number(parts[parts.length - 1]);
  const minPart = Number(parts[parts.length - 2]);
  const hourPart = parts.length === 3 ? Number(parts[0]) : 0;
  if ([secPart, minPart, hourPart].some((n) => Number.isNaN(n))) return null;
  return hourPart * 3600 + minPart * 60 + secPart;
}

/** Parse both .srt and .vtt subtitle text into clean cues (XSS-safe plain text). */
export function parseSubtitles(rawText: string): SubtitleCue[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  let seq = 1;

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0]?.startsWith('WEBVTT') || lines[0]?.startsWith('NOTE')) continue;

    const timeLineIndex = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIndex === -1) continue;

    const timeLine = lines[timeLineIndex] ?? '';
    const [startRaw, endRawWithSettings] = timeLine.split('-->');
    if (!startRaw || !endRawWithSettings) continue;
    const endRaw = endRawWithSettings.trim().split(/\s+/)[0] ?? '';

    const startSec = parseTimestampToSec(startRaw);
    const endSec = parseTimestampToSec(endRaw);
    if (startSec === null || endSec === null) continue;

    const rawBody = lines.slice(timeLineIndex + 1).join('\n');
    // Strip any HTML formatting tags cleanly for safe text rendering
    const safeBody = rawBody.replace(/<[^>]+>/g, '').trim();
    if (!safeBody) continue;

    cues.push({ id: seq++, startSec, endSec, text: safeBody });
  }

  return cues;
}

export function findActiveSubtitleCue(
  cues: SubtitleCue[],
  mediaTimeSec: number,
  delaySec: number,
): SubtitleCue | null {
  const adjusted = mediaTimeSec - delaySec;
  for (const cue of cues) {
    if (adjusted >= cue.startSec && adjusted <= cue.endSec) {
      return cue;
    }
  }
  return null;
}
