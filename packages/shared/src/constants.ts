/** Maximum participants allowed in a single ADDA room, including the host. */
export const MAX_PARTICIPANTS = 10;

/** Room code length (8 chars formatted as XXXX-XXXX for easy sharing). */
export const ROOM_CODE_RAW_LENGTH = 8;

/** Unambiguous characters for room codes (excludes 0, O, 1, I, L). */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** Watch-together NTP sync thresholds and heartbeat cadence. */
export const SYNC_SOFT_THRESHOLD_MS = 300;
export const SYNC_HARD_THRESHOLD_MS = 1500;
export const SYNC_HEARTBEAT_MS = 3000;
export const MAX_CHAT_HISTORY = 200;

export const FLOATING_REACTION_EMOJIS = ['😂', '❤️', '🔥', '👏', '😱', '🍿', '🎉', '💀'] as const;

export const SCREEN_SHARE_PRESETS = {
  movie: {
    label: 'Movie quality (1080p 30fps)',
    width: 1920,
    height: 1080,
    frameRate: 30,
    maxBitrateBps: 3_500_000,
    contentHint: 'motion' as const,
  },
  low_bandwidth: {
    label: 'Low bandwidth (720p 15fps)',
    width: 1280,
    height: 720,
    frameRate: 15,
    maxBitrateBps: 1_200_000,
    contentHint: 'detail' as const,
  },
} as const;

export type ScreenSharePresetKey = keyof typeof SCREEN_SHARE_PRESETS;

/** Curated warm avatar palette matching ADDA's cozy cinematic aesthetic. */
export const AVATAR_COLORS = [
  '#E87A5D', // Terracotta hearth
  '#F2B05E', // Warm amber
  '#5BA8A0', // Teal lantern
  '#7C8CE0', // Twilight indigo
  '#D96B98', // Rose berry
  '#79B473', // Sage leaf
  '#E09F5A', // Saffron gold
  '#6BA3D6', // Sky dusk
] as const;

export const SUPPORTED_LOCALES = ['en', 'te', 'hi'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const ROOM_ERROR_CODES = {
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  ROOM_FULL: 'ROOM_FULL',
  ROOM_LOCKED: 'ROOM_LOCKED',
  ROOM_CLOSED: 'ROOM_CLOSED',
  INVALID_PASSWORD: 'INVALID_PASSWORD',
  WAITING_APPROVAL: 'WAITING_APPROVAL',
  APPROVAL_REJECTED: 'APPROVAL_REJECTED',
  BANNED: 'BANNED',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  CONFLICT: 'CONFLICT',
} as const;

export type RoomErrorCode = (typeof ROOM_ERROR_CODES)[keyof typeof ROOM_ERROR_CODES];

/** Normalize any user-pasted code or link segment into canonical 8-char uppercase code. */
export function normalizeRoomCode(input: string): string {
  const trimmed = input.trim();
  const roomMatch = trimmed.match(/\/room\/([A-Za-z0-9-]+)/i);
  const candidate = roomMatch?.[1] ?? trimmed;
  return candidate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/** Format an 8-char room code as XXXX-XXXX for readable display. */
export function formatRoomCode(rawCode: string): string {
  const clean = normalizeRoomCode(rawCode);
  if (clean.length !== ROOM_CODE_RAW_LENGTH) {
    return clean;
  }
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
}

/** Compute 1-2 character initials from a display name. */
export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : (parts[0]?.[1] ?? '');
  return (first + second).toUpperCase() || '?';
}
