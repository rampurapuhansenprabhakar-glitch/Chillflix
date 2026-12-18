import { create } from 'zustand';
import type { AppNotification, FriendItem, UserProfile } from '@adda/shared';
import { api } from '../lib/api';

const TOKEN_KEY = 'adda.account.token';

interface AccountState {
  token: string | null;
  user: UserProfile | null;
  friends: FriendItem[];
  notifications: AppNotification[];
  blockedUsers: Array<{ id: string; handle: string; displayName: string }>;
  loading: boolean;

  hydrate: () => Promise<void>;
  register: (input: {
    email: string;
    password: string;
    displayName: string;
    handle: string;
  }) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshSocial: () => Promise<void>;
  updateProfile: (
    patch: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'presenceStatus' | 'avatar'>>,
  ) => Promise<void>;
  sendFriendRequest: (target: string) => Promise<void>;
  respondFriendRequest: (friendshipId: string, decision: 'accept' | 'decline') => Promise<void>;
  inviteFriendToRoom: (friendUserId: string, roomCode: string, roomTitle: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  blockUser: (targetUserId: string) => Promise<void>;
  unblockUser: (targetUserId: string) => Promise<void>;
}

export const useAccountStore = create<AccountState>((set, get) => ({
  token: typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_KEY) : null,
  user: null,
  friends: [],
  notifications: [],
  blockedUsers: [],
  loading: false,

  hydrate: async () => {
    const token = get().token;
    if (!token) return;
    set({ loading: true });
    try {
      const { user } = await api.getMe(token);
      set({ user });
      await get().refreshSocial();
    } catch {
      window.localStorage.removeItem(TOKEN_KEY);
      set({ token: null, user: null, friends: [], notifications: [], blockedUsers: [] });
    } finally {
      set({ loading: false });
    }
  },

  register: async (input) => {
    const { user, token } = await api.registerAccount(input);
    window.localStorage.setItem(TOKEN_KEY, token);
    set({ token, user });
    await get().refreshSocial();
  },

  login: async (email, password) => {
    const { user, token } = await api.loginAccount({ email, password });
    window.localStorage.setItem(TOKEN_KEY, token);
    set({ token, user });
    await get().refreshSocial();
  },

  logout: () => {
    window.localStorage.removeItem(TOKEN_KEY);
    set({ token: null, user: null, friends: [], notifications: [], blockedUsers: [] });
  },

  refreshSocial: async () => {
    const token = get().token;
    if (!token) return;
    const [f, n, b] = await Promise.all([
      api.getFriends(token),
      api.getNotifications(token),
      api.getBlockedUsers(token),
    ]);
    set({ friends: f.friends, notifications: n.notifications, blockedUsers: b.blocked });
  },

  updateProfile: async (patch) => {
    const token = get().token;
    if (!token) return;
    const { user } = await api.updateProfile(token, patch);
    set({ user });
  },

  sendFriendRequest: async (target) => {
    const token = get().token;
    if (!token) return;
    await api.sendFriendRequest(token, target);
    await get().refreshSocial();
  },

  respondFriendRequest: async (friendshipId, decision) => {
    const token = get().token;
    if (!token) return;
    await api.respondFriendRequest(token, friendshipId, decision);
    await get().refreshSocial();
  },

  inviteFriendToRoom: async (friendUserId, roomCode, roomTitle) => {
    const token = get().token;
    if (!token) return;
    await api.sendRoomInvite(token, { friendUserId, roomCode, roomTitle });
  },

  markAllNotificationsRead: async () => {
    const token = get().token;
    if (!token) return;
    await api.markNotificationsRead(token);
    await get().refreshSocial();
  },

  blockUser: async (targetUserId) => {
    const token = get().token;
    if (!token) return;
    await api.blockUser(token, targetUserId);
    await get().refreshSocial();
  },

  unblockUser: async (targetUserId) => {
    const token = get().token;
    if (!token) return;
    await api.unblockUser(token, targetUserId);
    await get().refreshSocial();
  },
}));
