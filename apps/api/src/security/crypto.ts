import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { ROOM_CODE_ALPHABET, ROOM_CODE_RAW_LENGTH, type RoomRole } from '@adda/shared';

export interface RoomTokenClaims {
  purpose: 'room' | 'waiting';
  roomId: string;
  participantId: string;
  displayName: string;
  role?: RoomRole;
}

/** Generate a human-readable, unambiguous 8-character room code (without dash). */
export function generateRawRoomCode(): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_RAW_LENGTH; i += 1) {
    const idx = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

/** Hash a room password with scrypt and a per-room random salt. */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/** Constant-time verification of a room password against its stored scrypt hash. */
export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/** Create an HMAC-SHA256 signature bound to a roomId and code for invite links. */
export function signInviteLink(roomId: string, code: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${roomId}:${code}`)
    .digest('base64url');
}

export function verifyInviteSignature(
  roomId: string,
  code: string,
  signature: string,
  secret: string,
): boolean {
  const expected = signInviteLink(roomId, code, secret);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Issue a short-lived signed JWT for either an active room member or waiting-room guest. */
export async function issueRoomToken(
  claims: RoomTokenClaims,
  secret: string,
  ttlSeconds: number,
): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .setIssuer('adda-api')
    .sign(key);
}

export async function verifyRoomToken(
  token: string,
  secret: string,
): Promise<RoomTokenClaims | null> {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key, { issuer: 'adda-api' });
    if (
      typeof payload.roomId !== 'string' ||
      typeof payload.participantId !== 'string' ||
      typeof payload.displayName !== 'string' ||
      (payload.purpose !== 'room' && payload.purpose !== 'waiting')
    ) {
      return null;
    }
    return {
      purpose: payload.purpose,
      roomId: payload.roomId,
      participantId: payload.participantId,
      displayName: payload.displayName,
      role:
        payload.role === 'host' || payload.role === 'co-host' || payload.role === 'guest'
          ? payload.role
          : undefined,
    };
  } catch {
    return null;
  }
}
