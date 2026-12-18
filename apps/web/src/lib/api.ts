import type {
  ApiErrorPayload,
  AppNotification,
  CreateRoomInput,
  CreateRoomResponse,
  FriendItem,
  JoinRoomInput,
  JoinRoomResponse,
  MediaTokenResponse,
  RoomErrorCode,
  RoomPreview,
  RoomSnapshot,
  UpdateRoomSettingsInput,
  UserProfile,
} from '@adda/shared';

const API_BASE = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || '';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: RoomErrorCode | 'NETWORK_ERROR';

  constructor(status: number, code: RoomErrorCode | 'NETWORK_ERROR', message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the ADDA server. Check your connection and make sure the server is running.',
    );
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiClientError(
      response.status || 503,
      'NETWORK_ERROR',
      'ADDA backend server is not connected yet. Set VITE_API_URL & VITE_WS_URL in Vercel to your deployed backend URL (e.g. Render) and redeploy.',
    );
  }

  const data = (await response.json().catch(() => null)) as
    | (T & Partial<ApiErrorPayload>)
    | null;

  if (!response.ok) {
    const code = (data?.code as RoomErrorCode | undefined) ?? 'VALIDATION_ERROR';
    const message = data?.message ?? `Request failed (${response.status})`;
    throw new ApiClientError(response.status, code, message);
  }

  return data as T;
}

export const api = {
  createRoom(input: CreateRoomInput): Promise<CreateRoomResponse> {
    return requestJson<CreateRoomResponse>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  getRoomPreview(codeOrId: string): Promise<RoomPreview> {
    return requestJson<RoomPreview>(`/api/rooms/${encodeURIComponent(codeOrId)}/preview`);
  },

  joinRoom(codeOrId: string, input: JoinRoomInput): Promise<JoinRoomResponse> {
    return requestJson<JoinRoomResponse>(`/api/rooms/${encodeURIComponent(codeOrId)}/join`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  getMediaToken(codeOrId: string, token: string): Promise<MediaTokenResponse> {
    return requestJson<MediaTokenResponse>(
      `/api/rooms/${encodeURIComponent(codeOrId)}/media-token`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      },
    );
  },

  getRoomSnapshot(codeOrId: string, token: string): Promise<RoomSnapshot> {
    return requestJson<RoomSnapshot>(`/api/rooms/${encodeURIComponent(codeOrId)}/snapshot`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  updateSettings(
    codeOrId: string,
    token: string,
    patch: UpdateRoomSettingsInput,
  ): Promise<RoomSnapshot> {
    return requestJson<RoomSnapshot>(`/api/rooms/${encodeURIComponent(codeOrId)}/settings`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(patch),
    });
  },

  decideWaitingGuest(
    codeOrId: string,
    token: string,
    guestId: string,
    decision: 'approve' | 'reject',
  ): Promise<{ ok: boolean; snapshot: RoomSnapshot }> {
    return requestJson<{ ok: boolean; snapshot: RoomSnapshot }>(
      `/api/rooms/${encodeURIComponent(codeOrId)}/waiting-decision`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ guestId, decision }),
      },
    );
  },

  leaveRoom(codeOrId: string, token: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(codeOrId)}/leave`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
  },

  closeRoom(codeOrId: string, token: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(codeOrId)}/close`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
  },

  searchGifs(query: string): Promise<{
    provider: 'tenor' | 'curated';
    items: Array<{ id: string; title: string; url: string }>;
  }> {
    return requestJson(`/api/gifs/search?q=${encodeURIComponent(query)}`);
  },

  async measurePing(): Promise<{ pingMs: number; activeRooms: number }> {
    const start = performance.now();
    const res = await requestJson<{ ok: boolean; activeRooms: number }>('/api/health');
    const pingMs = Math.max(1, Math.round(performance.now() - start));
    return { pingMs, activeRooms: res.activeRooms };
  },

  // --- Phase 6: Accounts, Friends, Notifications & Safety ---

  getAuthProviders(): Promise<{
    emailPassword: boolean;
    googleOAuthConfigured: boolean;
    persistenceMode: string;
  }> {
    return requestJson('/api/auth/providers');
  },

  registerAccount(input: {
    email: string;
    password: string;
    displayName: string;
    handle: string;
  }): Promise<{ user: UserProfile; token: string }> {
    return requestJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  loginAccount(input: {
    email: string;
    password: string;
  }): Promise<{ user: UserProfile; token: string }> {
    return requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  getMe(token: string): Promise<{ user: UserProfile }> {
    return requestJson('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  updateProfile(
    token: string,
    patch: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'presenceStatus' | 'avatar'>>,
  ): Promise<{ user: UserProfile }> {
    return requestJson('/api/auth/profile', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(patch),
    });
  },

  getFriends(token: string): Promise<{ friends: FriendItem[] }> {
    return requestJson('/api/friends', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  sendFriendRequest(token: string, targetHandleOrEmail: string): Promise<{ friend: FriendItem }> {
    return requestJson('/api/friends/request', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ targetHandleOrEmail }),
    });
  },

  respondFriendRequest(
    token: string,
    friendshipId: string,
    decision: 'accept' | 'decline',
  ): Promise<{ ok: boolean }> {
    return requestJson(`/api/friends/${encodeURIComponent(friendshipId)}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ decision }),
    });
  },

  sendRoomInvite(
    token: string,
    payload: { friendUserId: string; roomCode: string; roomTitle: string },
  ): Promise<{ ok: boolean }> {
    return requestJson('/api/invites/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  },

  getNotifications(token: string): Promise<{ notifications: AppNotification[] }> {
    return requestJson('/api/notifications', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  markNotificationsRead(token: string): Promise<{ ok: boolean }> {
    return requestJson('/api/notifications/read', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
  },

  getBlockedUsers(
    token: string,
  ): Promise<{ blocked: Array<{ id: string; handle: string; displayName: string }> }> {
    return requestJson('/api/safety/blocks', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  blockUser(token: string, targetUserId: string): Promise<{ ok: boolean }> {
    return requestJson('/api/safety/block', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ targetUserId }),
    });
  },

  unblockUser(token: string, targetUserId: string): Promise<{ ok: boolean }> {
    return requestJson(`/api/safety/block/${encodeURIComponent(targetUserId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  fileReport(
    token: string,
    payload: {
      targetUserId?: string;
      roomCode?: string;
      reason: 'harassment' | 'spam' | 'inappropriate_content' | 'other';
      details: string;
    },
  ): Promise<{ reportId: string }> {
    return requestJson('/api/safety/report', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  },
};
