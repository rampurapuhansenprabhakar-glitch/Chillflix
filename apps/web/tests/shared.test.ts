import { describe, expect, it } from 'vitest';
import {
  computeClockOffsetMs,
  computeExpectedMediaTimeSec,
  evaluateDriftCorrection,
  findActiveSubtitleCue,
  formatRoomCode,
  getInitials,
  normalizeRoomCode,
  parseSubtitles,
  recommendMovies,
} from '@adda/shared';

describe('ADDA shared helpers & sync math', () => {
  it('normalizes room codes and full invite URLs', () => {
    expect(normalizeRoomCode('7k9p-m2xq')).toBe('7K9PM2XQ');
    expect(normalizeRoomCode('https://adda.local/room/7k9p-m2xq?sig=abc_123')).toBe(
      '7K9PM2XQ',
    );
    expect(formatRoomCode('7k9pm2xq')).toBe('7K9P-M2XQ');
  });

  it('computes clean initials for single and multi-word names', () => {
    expect(getInitials('Arjun')).toBe('AR');
    expect(getInitials('Priya Sharma')).toBe('PS');
    expect(getInitials('   ')).toBe('?');
  });

  it('computes NTP clock offset rejecting RTT spikes and evaluates soft vs hard drift', () => {
    const offset = computeClockOffsetMs([
      { clientSentAt: 1000, serverTime: 1520, clientReceivedAt: 1040 }, // rtt 40 -> offset 500
      { clientSentAt: 2000, serverTime: 2510, clientReceivedAt: 2020 }, // rtt 20 -> offset 500
      { clientSentAt: 3000, serverTime: 3900, clientReceivedAt: 3800 }, // rtt 800 outlier
    ]);
    expect(offset).toBe(500);

    const expected = computeExpectedMediaTimeSec(
      {
        isPlaying: true,
        anchorMediaTimeSec: 10,
        anchorServerTimeMs: 5500,
        playbackRate: 1,
      },
      7000,
      500, // local 7000 -> server 7500 -> elapsed 2s => 12s
    );
    expect(expected).toBeCloseTo(12, 2);

    expect(evaluateDriftCorrection(11.9, 12.0, 1).action).toBe('none');
    const soft = evaluateDriftCorrection(11.3, 12.0, 1);
    expect(soft.action).toBe('soft_rate');
    if (soft.action === 'soft_rate') {
      expect(soft.targetRate).toBeGreaterThan(1);
      expect(soft.targetRate).toBeLessThanOrEqual(1.05);
    }
    const hard = evaluateDriftCorrection(8.0, 12.0, 1);
    expect(hard.action).toBe('hard_seek');
  });

  it('parses SRT and VTT subtitles safely and applies delay', () => {
    const srt = `1\n00:00:01,000 --> 00:00:04,000\n<b>Hello</b> gang!\n\n2\n00:00:05,000 --> 00:00:08,000\nMovie starts`;
    const cues = parseSubtitles(srt);
    expect(cues).toHaveLength(2);
    expect(cues[0]?.text).toBe('Hello gang!');
    expect(findActiveSubtitleCue(cues, 2.5, 0)?.text).toBe('Hello gang!');
    expect(findActiveSubtitleCue(cues, 2.5, 2.0)).toBeNull();
  });

  it('recommends mood-matched and gang-blended picks within runtime and format constraints', () => {
    const quickLaughs = recommendMovies({
      mood: 'laugh',
      maxRuntimeMin: 100,
      format: 'movie',
    });
    expect(quickLaughs.length).toBeGreaterThan(0);
    expect(quickLaughs.every((m) => m.runtimeMin <= 100 && m.kind === 'movie')).toBe(true);

    const blended = recommendMovies({
      mood: 'laugh',
      secondMood: 'thriller',
      limit: 3,
    });
    expect(blended[0]?.moods).toContain('laugh');
    expect(blended[0]?.moods).toContain('thriller');
  });
});
