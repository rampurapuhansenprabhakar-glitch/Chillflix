import type { LinkPreview } from '@adda/shared';

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escape HTML entities so stored text cannot trigger XSS even if rendered outside React. */
export function escapePlainText(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

const PROFANITY_LIST = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dickhead',
  'slut',
  'whore',
];

const PROFANITY_REGEX = new RegExp(`\\b(${PROFANITY_LIST.join('|')})\\b`, 'gi');

export function filterProfanity(text: string): string {
  return text.replace(PROFANITY_REGEX, (match) => `${match[0]}${'*'.repeat(match.length - 1)}`);
}

export function sanitizeChatText(raw: string): string {
  const trimmed = raw.trim().slice(0, 1000);
  return filterProfanity(trimmed);
}

/** Extract first safe http/https URL for lightweight link preview metadata. */
export function extractLinkPreview(text: string): LinkPreview | undefined {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match?.[0]) return undefined;
  try {
    const parsed = new URL(match[0]);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return {
      url: parsed.toString(),
      hostname: parsed.hostname,
    };
  } catch {
    return undefined;
  }
}

/** Simple token-bucket rate limiter per socket/participant key for chat & reaction spam guard. */
export class ActionRateLimiter {
  private readonly timestamps = new Map<string, number[]>();

  allow(key: string, maxActions: number, windowMs: number): boolean {
    const now = Date.now();
    const recent = (this.timestamps.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= maxActions) {
      this.timestamps.set(key, recent);
      return false;
    }
    recent.push(now);
    this.timestamps.set(key, recent);
    return true;
  }
}
