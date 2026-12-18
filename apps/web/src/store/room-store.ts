import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import {
  computeClockOffsetMs,
  normalizeRoomCode,
  type ChatMessage,
  type ClientToServerEvents,
  type ClockSample,
  type GameClientAction,
  type GameId,
  type Participant,
  type ParticipantSyncStatus,
  type RoomSnapshot,
  type ServerToClientEvents,
  type UpdateRoomSettingsInput,
  type WatchSourceKind,
} from '@adda/shared';
import { api } from '../lib/api';
import { useUiStore } from './ui-store';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const WS_BASE = import.meta.env.VITE_WS_URL?.replace(/\/$/, '') || undefined;

export interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
}

export interface PersistedSession {
  roomId: string;
  code: string;
  participantId: string;
  token: string;
  inviteSignature?: string;
}

function sessionStorageKey(codeOrId: string): string {
  return `adda.session.${normalizeRoomCode(codeOrId)}`;
}

export function saveRoomSession(session: PersistedSession): void {
  sessionStorage.setItem(sessionStorageKey(session.code), JSON.stringify(session));
}

export function loadRoomSession(codeOrId: string): PersistedSession | null {
  try {
    const raw = sessionStorage.getItem(sessionStorageKey(codeOrId));
    if (!raw) return null;
    return JSON.parse(raw) as PersistedSession;
  } catch {
    return null;
  }
}

export function clearRoomSession(codeOrId: string): void {
  sessionStorage.removeItem(sessionStorageKey(codeOrId));
}

interface RoomStoreState {
  snapshot: RoomSnapshot | null;
  selfId: string | null;
  token: string | null;
  inviteSignature: string | null;
  socketStatus: 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
  closedReason: string | null;
  waitingState: {
    status: 'idle' | 'waiting' | 'rejected';
    waitingId?: string;
    waitToken?: string;
    reason?: string;
  };
  socket: TypedSocket | null;
  pingTimer: number | null;
  clockSamples: ClockSample[];
  clockOffsetMs: number;
  dmMessages: ChatMessage[];
  typingParticipants: Record<string, string>;
  floatingReactions: FloatingReaction[];
  secretGameWord: { choices?: string[]; assignedWord?: string } | null;
  forceMuteRequestedAt: number | null;
  lastHeartbeatAt: number;

  enterRoom: (params: {
    snapshot: RoomSnapshot;
    participant: Participant;
    token: string;
    inviteSignature?: string;
  }) => void;
  restoreSession: (codeOrId: string) => Promise<boolean>;
  startWaitingSocket: (params: {
    code: string;
    waitingId: string;
    waitToken: string;
  }) => void;
  updateMediaState: (patch: {
    micEnabled?: boolean;
    camEnabled?: boolean;
    screenSharing?: boolean;
    isSpeaking?: boolean;
  }) => void;
  raiseHand: (raised: boolean) => void;
  updateRoomSettings: (patch: UpdateRoomSettingsInput) => Promise<void>;
  decideWaitingGuest: (guestId: string, decision: 'approve' | 'reject') => Promise<void>;
  moderateParticipant: (
    targetId: string,
    action: 'mute' | 'promote_cohost' | 'demote_guest' | 'kick' | 'ban',
  ) => void;

  // Chat, DMs, Reactions, Polls, Queue
  sendChat: (payload: {
    text: string;
    replyToId?: string;
    recipientId?: string;
    imageDataUrl?: string;
    gifUrl?: string;
  }) => Promise<void>;
  reactToMessage: (messageId: string, emoji: string) => void;
  setTyping: (isTyping: boolean) => void;
  sendFloatingReaction: (emoji: string) => void;
  createPoll: (question: string, options: string[]) => Promise<void>;
  votePoll: (pollId: string, optionId: string) => void;
  closePoll: (pollId: string) => void;
  addQueueItem: (item: {
    title: string;
    kind: 'url' | 'youtube' | 'local_note';
    url?: string;
  }) => Promise<void>;
  removeQueueItem: (itemId: string) => void;

  // Watch Together
  setWatchSource: (payload: {
    kind: WatchSourceKind;
    title: string;
    url?: string;
    youtubeVideoId?: string;
    fileHash?: string;
    fileSizeBytes?: number;
  }) => Promise<void>;
  controlWatch: (payload: {
    action: 'play' | 'pause' | 'seek' | 'rate';
    mediaTimeSec: number;
    playbackRate?: number;
  }) => void;
  reportWatchStatus: (payload: {
    status: ParticipantSyncStatus;
    fileHash?: string;
    driftMs?: number;
  }) => void;
  stopWatch: () => void;

  // Games
  launchGame: (gameId: GameId) => Promise<void>;
  sendGameAction: (action: GameClientAction) => void;
  exitGame: () => void;

  leaveCurrentRoom: () => Promise<void>;
  closeCurrentRoom: () => Promise<void>;
  resetRoomState: () => void;
}

export const useRoomStore = create<RoomStoreState>((set, get) => ({
  snapshot: null,
  selfId: null,
  token: null,
  inviteSignature: null,
  socketStatus: 'disconnected',
  closedReason: null,
  waitingState: { status: 'idle' },
  socket: null,
  pingTimer: null,
  clockSamples: [],
  clockOffsetMs: 0,
  dmMessages: [],
  typingParticipants: {},
  floatingReactions: [],
  secretGameWord: null,
  forceMuteRequestedAt: null,
  lastHeartbeatAt: 0,

  enterRoom: ({ snapshot, participant, token, inviteSignature }) => {
    const prevSocket = get().socket;
    const prevPing = get().pingTimer;
    if (prevPing) window.clearInterval(prevPing);
    if (prevSocket) prevSocket.disconnect();

    saveRoomSession({
      roomId: snapshot.roomId,
      code: snapshot.code,
      participantId: participant.id,
      token,
      inviteSignature,
    });

    const socket: TypedSocket = io(WS_BASE ?? window.location.origin, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 12,
      reconnectionDelay: 1000,
    });

    set({
      snapshot,
      selfId: participant.id,
      token,
      inviteSignature: inviteSignature ?? null,
      socketStatus: 'connecting',
      closedReason: null,
      waitingState: { status: 'idle' },
      socket,
      dmMessages: [],
      typingParticipants: {},
      floatingReactions: [],
      secretGameWord: null,
      clockSamples: [],
    });

    const sendNtpBurst = () => {
      // 5 spaced samples for median NTP clock offset
      for (let i = 0; i < 5; i += 1) {
        setTimeout(() => {
          if (socket.connected) {
            socket.emit('net:ping', { clientSentAt: Date.now() });
          }
        }, i * 160);
      }
    };

    socket.on('connect', () => {
      set({ socketStatus: 'connected' });
      sendNtpBurst();
    });

    socket.io.on('reconnect_attempt', () => {
      set({ socketStatus: 'reconnecting' });
    });

    socket.on('disconnect', () => {
      if (!get().closedReason) {
        set({ socketStatus: 'reconnecting' });
      }
    });

    socket.on('room:snapshot', (nextSnapshot) => {
      set({ snapshot: nextSnapshot });
    });

    socket.on('room:participant_joined', (joined) => {
      set((state) => {
        if (!state.snapshot) return state;
        const exists = state.snapshot.participants.some((p) => p.id === joined.id);
        const participants = exists
          ? state.snapshot.participants.map((p) => (p.id === joined.id ? joined : p))
          : [...state.snapshot.participants, joined];
        return { snapshot: { ...state.snapshot, participants } };
      });
    });

    socket.on('room:participant_updated', (updated) => {
      set((state) => {
        if (!state.snapshot) return state;
        return {
          snapshot: {
            ...state.snapshot,
            participants: state.snapshot.participants.map((p) =>
              p.id === updated.id ? updated : p,
            ),
          },
        };
      });
    });

    socket.on('room:participant_left', ({ participantId, newHostId }) => {
      set((state) => {
        if (!state.snapshot) return state;
        const filtered = state.snapshot.participants
          .filter((p) => p.id !== participantId)
          .map((p) => (newHostId && p.id === newHostId ? { ...p, role: 'host' as const } : p));
        return { snapshot: { ...state.snapshot, participants: filtered } };
      });
    });

    socket.on('room:settings_updated', (settings) => {
      set((state) => {
        if (!state.snapshot) return state;
        return {
          snapshot: {
            ...state.snapshot,
            title: settings.title,
            locked: settings.locked,
            waitingRoomEnabled: settings.waitingRoomEnabled,
            accessSummary: settings.accessSummary,
            permissions: settings.permissions,
            watchState: {
              ...state.snapshot.watchState,
              waitForEveryone: settings.waitForEveryone,
            },
          },
        };
      });
    });

    socket.on('room:waiting_queue_updated', (waitingGuests) => {
      set((state) => {
        if (!state.snapshot) return state;
        return { snapshot: { ...state.snapshot, waitingGuests } };
      });
    });

    socket.on('room:activity_updated', (activeActivity) => {
      set((state) => {
        if (!state.snapshot) return state;
        return { snapshot: { ...state.snapshot, activeActivity } };
      });
    });

    socket.on('room:force_mute', ({ byName }) => {
      set({ forceMuteRequestedAt: Date.now() });
      useUiStore.getState().pushToast({
        title: `Muted by ${byName}`,
        description: 'You can unmute whenever you are ready to speak.',
        variant: 'warning',
      });
    });

    socket.on('room:removed', ({ reason }) => {
      clearRoomSession(snapshot.code);
      const timer = get().pingTimer;
      if (timer) window.clearInterval(timer);
      socket.disconnect();
      set({
        closedReason: reason,
        socketStatus: 'disconnected',
        socket: null,
        pingTimer: null,
      });
    });

    // Chat & Reactions
    socket.on('chat:message', (message) => {
      set((state) => {
        if (!state.snapshot) return state;
        return {
          snapshot: {
            ...state.snapshot,
            chatHistory: [...state.snapshot.chatHistory.slice(-199), message],
          },
        };
      });
    });

    socket.on('chat:dm', (message) => {
      set((state) => ({ dmMessages: [...state.dmMessages.slice(-99), message] }));
    });

    socket.on('chat:reaction_updated', ({ messageId, reactions }) => {
      set((state) => {
        if (!state.snapshot) return state;
        return {
          snapshot: {
            ...state.snapshot,
            chatHistory: state.snapshot.chatHistory.map((m) =>
              m.id === messageId ? { ...m, reactions } : m,
            ),
          },
        };
      });
    });

    socket.on('chat:typing', ({ participantId, displayName, isTyping }) => {
      set((state) => {
        const next = { ...state.typingParticipants };
        if (isTyping) next[participantId] = displayName;
        else delete next[participantId];
        return { typingParticipants: next };
      });
    });

    socket.on('reaction:floating', (reaction) => {
      set((state) => ({
        floatingReactions: [...state.floatingReactions.slice(-18), reaction],
      }));
      window.setTimeout(() => {
        set((state) => ({
          floatingReactions: state.floatingReactions.filter((r) => r.id !== reaction.id),
        }));
      }, 2600);
    });

    socket.on('poll:updated', (polls) => {
      set((state) => {
        if (!state.snapshot) return state;
        return { snapshot: { ...state.snapshot, polls } };
      });
    });

    socket.on('queue:updated', (movieQueue) => {
      set((state) => {
        if (!state.snapshot) return state;
        return { snapshot: { ...state.snapshot, movieQueue } };
      });
    });

    // Watch Together
    socket.on('watch:state', (watchState) => {
      set((state) => {
        if (!state.snapshot) return state;
        return { snapshot: { ...state.snapshot, watchState } };
      });
    });

    socket.on('watch:heartbeat', (hb) => {
      set((state) => {
        if (!state.snapshot) return state;
        return {
          lastHeartbeatAt: Date.now(),
          snapshot: {
            ...state.snapshot,
            watchState: {
              ...state.snapshot.watchState,
              isPlaying: hb.isPlaying,
              anchorMediaTimeSec: hb.anchorMediaTimeSec,
              anchorServerTimeMs: hb.anchorServerTimeMs,
              playbackRate: hb.playbackRate,
              pausedByBuffer: hb.pausedByBuffer,
            },
          },
        };
      });
    });

    // Games
    socket.on('game:state', (gameState) => {
      set((state) => {
        if (!state.snapshot) return state;
        return {
          snapshot: { ...state.snapshot, gameState },
          secretGameWord: gameState ? state.secretGameWord : null,
        };
      });
    });

    socket.on('game:secret_word', (payload) => {
      set({ secretGameWord: payload });
    });

    socket.on('system:notice', ({ message, level }) => {
      useUiStore.getState().pushToast({
        title: message,
        variant: level === 'warning' ? 'warning' : 'info',
      });
    });

    socket.on('room:closed', ({ reason }) => {
      clearRoomSession(snapshot.code);
      const timer = get().pingTimer;
      if (timer) window.clearInterval(timer);
      socket.disconnect();
      set({
        closedReason: reason,
        socketStatus: 'disconnected',
        socket: null,
        pingTimer: null,
      });
    });

    socket.on('net:pong', ({ clientSentAt, serverTime }) => {
      const receivedAt = Date.now();
      const rtt = Math.max(1, receivedAt - clientSentAt);
      const nextSamples = [
        ...get().clockSamples.slice(-9),
        { clientSentAt, serverTime, clientReceivedAt: receivedAt },
      ];
      const offset = computeClockOffsetMs(nextSamples);
      set({ clockSamples: nextSamples, clockOffsetMs: offset });

      socket.emit('net:ping', {
        clientSentAt: receivedAt,
        pingMs: rtt,
        packetLossPct: 0,
      });
    });

    const pingTimer = window.setInterval(() => {
      if (socket.connected) {
        socket.emit('net:ping', { clientSentAt: Date.now() });
      }
    }, 8000);

    set({ pingTimer });
  },

  restoreSession: async (codeOrId) => {
    const saved = loadRoomSession(codeOrId);
    if (!saved) return false;
    try {
      const snapshot = await api.getRoomSnapshot(saved.code, saved.token);
      const self = snapshot.participants.find((p) => p.id === saved.participantId);
      if (!self) {
        clearRoomSession(saved.code);
        return false;
      }
      get().enterRoom({
        snapshot,
        participant: self,
        token: saved.token,
        inviteSignature: saved.inviteSignature,
      });
      return true;
    } catch {
      clearRoomSession(saved.code);
      return false;
    }
  },

  startWaitingSocket: ({ waitingId, waitToken }) => {
    const prevSocket = get().socket;
    if (prevSocket) prevSocket.disconnect();

    const socket: TypedSocket = io(WS_BASE ?? window.location.origin, {
      auth: { token: waitToken },
      transports: ['websocket', 'polling'],
    });

    set({
      socket,
      waitingState: { status: 'waiting', waitingId, waitToken },
    });

    socket.on('lobby:approved', ({ room, participant, token }) => {
      useUiStore.getState().pushToast({
        title: 'You were admitted to the room!',
        variant: 'success',
      });
      get().enterRoom({ snapshot: room, participant, token });
    });

    socket.on('lobby:rejected', ({ reason }) => {
      socket.disconnect();
      set({
        socket: null,
        waitingState: { status: 'rejected', reason },
      });
    });
  },

  updateMediaState: (patch) => {
    get().socket?.emit('participant:update_media_state', patch);
  },

  raiseHand: (raised) => {
    get().socket?.emit('participant:raise_hand', { raised });
  },

  updateRoomSettings: async (patch) => {
    const { snapshot, token } = get();
    if (!snapshot || !token) return;
    const updated = await api.updateSettings(snapshot.code, token, patch);
    set({ snapshot: updated });
  },

  decideWaitingGuest: async (guestId, decision) => {
    const { snapshot, token } = get();
    if (!snapshot || !token) return;
    const res = await api.decideWaitingGuest(snapshot.code, token, guestId, decision);
    set({ snapshot: res.snapshot });
  },

  moderateParticipant: (targetId, action) => {
    get().socket?.emit('room:moderate', { targetId, action }, (res) => {
      if (!res.ok && res.error) {
        useUiStore.getState().pushToast({ title: res.error.message, variant: 'error' });
      }
    });
  },

  sendChat: (payload) =>
    new Promise((resolve, reject) => {
      const s = get().socket;
      if (!s) return reject(new Error('Not connected'));
      s.emit('chat:send', payload, (res) => {
        if (!res.ok && res.error) {
          useUiStore.getState().pushToast({ title: res.error.message, variant: 'error' });
          reject(new Error(res.error.message));
        } else {
          resolve();
        }
      });
    }),

  reactToMessage: (messageId, emoji) => {
    get().socket?.emit('chat:react', { messageId, emoji });
  },

  setTyping: (isTyping) => {
    get().socket?.emit('chat:typing', { isTyping });
  },

  sendFloatingReaction: (emoji) => {
    get().socket?.emit('reaction:send', { emoji });
  },

  createPoll: (question, options) =>
    new Promise((resolve, reject) => {
      const s = get().socket;
      if (!s) return reject(new Error('Not connected'));
      s.emit('poll:create', { question, options }, (res) => {
        if (!res.ok && res.error) {
          useUiStore.getState().pushToast({ title: res.error.message, variant: 'error' });
          reject(new Error(res.error.message));
        } else {
          resolve();
        }
      });
    }),

  votePoll: (pollId, optionId) => {
    get().socket?.emit('poll:vote', { pollId, optionId });
  },

  closePoll: (pollId) => {
    get().socket?.emit('poll:close', { pollId });
  },

  addQueueItem: (item) =>
    new Promise((resolve, reject) => {
      const s = get().socket;
      if (!s) return reject(new Error('Not connected'));
      s.emit('queue:add', item, (res) => {
        if (!res.ok && res.error) {
          useUiStore.getState().pushToast({ title: res.error.message, variant: 'error' });
          reject(new Error(res.error.message));
        } else {
          resolve();
        }
      });
    }),

  removeQueueItem: (itemId) => {
    get().socket?.emit('queue:remove', { itemId });
  },

  setWatchSource: (payload) =>
    new Promise((resolve, reject) => {
      const s = get().socket;
      if (!s) return reject(new Error('Not connected'));
      s.emit('watch:set_source', payload, (res) => {
        if (!res.ok && res.error) {
          useUiStore.getState().pushToast({ title: res.error.message, variant: 'error' });
          reject(new Error(res.error.message));
        } else {
          resolve();
        }
      });
    }),

  controlWatch: (payload) => {
    get().socket?.emit('watch:control', payload, (res) => {
      if (!res.ok && res.error) {
        useUiStore.getState().pushToast({ title: res.error.message, variant: 'warning' });
      }
    });
  },

  reportWatchStatus: (payload) => {
    get().socket?.emit('watch:status', payload);
  },

  stopWatch: () => {
    get().socket?.emit('watch:stop');
  },

  launchGame: (gameId) =>
    new Promise((resolve, reject) => {
      const s = get().socket;
      if (!s) return reject(new Error('Not connected'));
      s.emit('game:launch', { gameId }, (res) => {
        if (!res.ok && res.error) {
          useUiStore.getState().pushToast({ title: res.error.message, variant: 'warning' });
          reject(new Error(res.error.message));
        } else {
          resolve();
        }
      });
    }),

  sendGameAction: (action) => {
    get().socket?.emit('game:action', action, (res) => {
      if (!res.ok && res.error) {
        useUiStore.getState().pushToast({ title: res.error.message, variant: 'warning' });
      }
    });
  },

  exitGame: () => {
    get().socket?.emit('game:exit');
  },

  leaveCurrentRoom: async () => {
    const { snapshot, token, socket, pingTimer } = get();
    if (pingTimer) window.clearInterval(pingTimer);
    if (socket) {
      socket.emit('room:leave');
      socket.disconnect();
    }
    if (snapshot && token) {
      clearRoomSession(snapshot.code);
      await api.leaveRoom(snapshot.code, token).catch(() => undefined);
    }
    set({
      snapshot: null,
      selfId: null,
      token: null,
      socket: null,
      pingTimer: null,
      socketStatus: 'disconnected',
      closedReason: null,
      waitingState: { status: 'idle' },
    });
  },

  closeCurrentRoom: async () => {
    const { snapshot, token, socket, pingTimer } = get();
    if (!snapshot || !token) return;
    await api.closeRoom(snapshot.code, token);
    clearRoomSession(snapshot.code);
    if (pingTimer) window.clearInterval(pingTimer);
    if (socket) socket.disconnect();
    set({
      snapshot: null,
      selfId: null,
      token: null,
      socket: null,
      pingTimer: null,
      socketStatus: 'disconnected',
      closedReason: null,
    });
  },

  resetRoomState: () => {
    const { socket, pingTimer } = get();
    if (pingTimer) window.clearInterval(pingTimer);
    if (socket) socket.disconnect();
    set({
      snapshot: null,
      selfId: null,
      token: null,
      inviteSignature: null,
      socket: null,
      pingTimer: null,
      socketStatus: 'disconnected',
      closedReason: null,
      waitingState: { status: 'idle' },
    });
  },
}));
