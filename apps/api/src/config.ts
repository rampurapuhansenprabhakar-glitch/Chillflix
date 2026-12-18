import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  JWT_SECRET: z
    .string()
    .min(16)
    .default('dev-only-change-me-at-least-32-chars-long-secret-key'),
  INVITE_HMAC_SECRET: z
    .string()
    .min(16)
    .default('dev-only-change-me-invite-signing-secret-key'),
  ROOM_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(86400).default(21600),
  REDIS_URL: z.string().optional(),
  DATABASE_URL: z.string().optional(),

  // LiveKit SFU (Phase 2)
  LIVEKIT_URL: z.string().optional(),
  LIVEKIT_API_KEY: z.string().optional(),
  LIVEKIT_API_SECRET: z.string().optional(),

  // STUN/TURN (Phase 2)
  TURN_URL: z.string().optional(),
  TURN_USERNAME: z.string().optional(),
  TURN_PASSWORD: z.string().optional(),

  // Optional GIF & OAuth providers
  TENOR_API_KEY: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
});

export type AppConfig = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(env);

  if (parsed.NODE_ENV === 'production') {
    if (
      parsed.JWT_SECRET.startsWith('dev-only-') ||
      parsed.INVITE_HMAC_SECRET.startsWith('dev-only-')
    ) {
      throw new Error(
        'FATAL: Default development secrets cannot be used in production. Set JWT_SECRET and INVITE_HMAC_SECRET.',
      );
    }
  }

  return parsed;
}
