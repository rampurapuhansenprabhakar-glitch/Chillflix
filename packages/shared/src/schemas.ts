import { z } from 'zod';
import { AVATAR_COLORS } from './constants.js';

export const AvatarSchema = z.object({
  type: z.enum(['initials', 'image']),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default(AVATAR_COLORS[0]),
  imageUrl: z
    .string()
    .max(350_000, 'Avatar image is too large (max ~250KB after compression)')
    .refine(
      (val) => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
      'Avatar must be a valid PNG, JPEG, or WebP data URL',
    )
    .optional(),
});

export type AvatarConfig = z.infer<typeof AvatarSchema>;

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, 'Please enter your name')
  .max(32, 'Name must be 32 characters or fewer')
  .refine((val) => !/[<>]/.test(val), 'Name cannot contain < or >');

export const RoomTitleSchema = z
  .string()
  .trim()
  .min(1, 'Room name cannot be empty')
  .max(48, 'Room name must be 48 characters or fewer');

export const RoomPasswordSchema = z
  .string()
  .min(3, 'Password must be at least 3 characters')
  .max(64, 'Password must be 64 characters or fewer');

export const CreateRoomSchema = z.object({
  hostName: DisplayNameSchema,
  roomTitle: RoomTitleSchema.optional(),
  password: RoomPasswordSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  waitingRoomEnabled: z.boolean().default(false),
  avatar: AvatarSchema.optional(),
});

export type CreateRoomInput = z.infer<typeof CreateRoomSchema>;

export const JoinRoomSchema = z.object({
  displayName: DisplayNameSchema,
  password: z.string().max(64).optional(),
  inviteToken: z.string().max(512).optional(),
  avatar: AvatarSchema.optional(),
});

export type JoinRoomInput = z.infer<typeof JoinRoomSchema>;

export const UpdateRoomSettingsSchema = z.object({
  locked: z.boolean().optional(),
  waitingRoomEnabled: z.boolean().optional(),
  roomTitle: RoomTitleSchema.optional(),
  allowGuestPlaybackControl: z.boolean().optional(),
  allowGuestGameStart: z.boolean().optional(),
  allowGuestScreenShare: z.boolean().optional(),
  waitForEveryone: z.boolean().optional(),
});

export type UpdateRoomSettingsInput = z.infer<typeof UpdateRoomSettingsSchema>;

export const WaitingDecisionSchema = z.object({
  guestId: z.string().min(1),
  decision: z.enum(['approve', 'reject']),
});

export type WaitingDecisionInput = z.infer<typeof WaitingDecisionSchema>;

// --- Phase 3: Chat, Polls, Queue, Moderation ---

export const ChatSendSchema = z.object({
  text: z.string().trim().max(1000).default(''),
  replyToId: z.string().max(64).optional(),
  recipientId: z.string().max(64).optional(), // Present => private DM
  imageDataUrl: z
    .string()
    .max(700_000)
    .refine((v) => /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v))
    .optional(),
  gifUrl: z
    .string()
    .url()
    .max(500)
    .refine((u) => u.startsWith('https://'))
    .optional(),
});

export const ChatReactSchema = z.object({
  messageId: z.string().min(1).max(64),
  emoji: z.string().min(1).max(16),
});

export const CreatePollSchema = z.object({
  question: z.string().trim().min(2).max(140),
  options: z.array(z.string().trim().min(1).max(60)).min(2).max(6),
});

export const VotePollSchema = z.object({
  pollId: z.string().min(1),
  optionId: z.string().min(1),
});

export const AddQueueItemSchema = z.object({
  title: z.string().trim().min(1).max(80),
  kind: z.enum(['url', 'youtube', 'local_note']),
  url: z.string().trim().max(500).optional(),
});

export const HostModerateSchema = z.object({
  targetId: z.string().min(1),
  action: z.enum(['mute', 'promote_cohost', 'demote_guest', 'kick', 'ban']),
});

// --- Phase 4: Watch Together ---

export const WatchSourceSchema = z.object({
  kind: z.enum(['local_file', 'direct_url', 'youtube', 'screen_share']),
  title: z.string().trim().min(1).max(120),
  url: z.string().max(1000).optional(),
  youtubeVideoId: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/).optional(),
  fileHash: z.string().max(128).optional(),
  fileSizeBytes: z.number().int().nonnegative().optional(),
});

export const WatchControlSchema = z.object({
  action: z.enum(['play', 'pause', 'seek', 'rate']),
  mediaTimeSec: z.number().min(0).max(86400),
  playbackRate: z.number().min(0.5).max(2.0).optional(),
});

// --- Phase 6: Accounts, Friends, Invites, Safety ---

export const RegisterAccountSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  displayName: DisplayNameSchema,
  handle: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, 'Handle may only contain letters, numbers, and underscores'),
});

export const LoginAccountSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(128),
});

export const UpdateProfileSchema = z.object({
  displayName: DisplayNameSchema.optional(),
  bio: z.string().trim().max(160).optional(),
  presenceStatus: z.enum(['online', 'away', 'invisible']).optional(),
  avatar: AvatarSchema.optional(),
});

export const FriendRequestSchema = z.object({
  targetHandleOrEmail: z.string().trim().min(2).max(120),
});

export const ReportTargetSchema = z.object({
  targetUserId: z.string().max(80).optional(),
  roomCode: z.string().max(32).optional(),
  reason: z.enum(['harassment', 'spam', 'inappropriate_content', 'other']),
  details: z.string().trim().min(3).max(500),
});
