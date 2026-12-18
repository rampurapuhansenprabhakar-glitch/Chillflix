import { AccessToken } from 'livekit-server-sdk';
import type { MediaTokenResponse, Participant } from '@adda/shared';
import type { AppConfig } from '../config.js';

export function buildIceServers(
  config: AppConfig,
): MediaTokenResponse['iceServers'] {
  const servers: MediaTokenResponse['iceServers'] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];

  if (config.TURN_URL) {
    servers.push({
      urls: [config.TURN_URL],
      username: config.TURN_USERNAME || undefined,
      credential: config.TURN_PASSWORD || undefined,
    });
  }

  return servers;
}

export async function createMediaTokenForParticipant(
  config: AppConfig,
  roomId: string,
  participant: Participant,
  canScreenShare: boolean,
): Promise<MediaTokenResponse> {
  const iceServers = buildIceServers(config);

  if (!config.LIVEKIT_URL || !config.LIVEKIT_API_KEY || !config.LIVEKIT_API_SECRET) {
    return {
      mode: 'local-fallback',
      iceServers,
      reason:
        'LiveKit SFU is not configured on this server (missing LIVEKIT_URL, LIVEKIT_API_KEY, or LIVEKIT_API_SECRET). Running local hardware preview mode.',
    };
  }

  const at = new AccessToken(config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET, {
    identity: participant.id,
    name: participant.displayName,
    ttl: '4h',
    metadata: JSON.stringify({
      role: participant.role,
      canScreenShare,
    }),
  });

  at.addGrant({
    roomJoin: true,
    room: `adda-${roomId}`,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  const token = await at.toJwt();

  return {
    mode: 'livekit',
    livekitUrl: config.LIVEKIT_URL,
    token,
    iceServers,
  };
}
