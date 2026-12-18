import * as React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Film,
  Gamepad2,
  KeyRound,
  Lock,
  Radio,
  ShieldCheck,
  Sparkles,
  UserX,
  Users,
} from 'lucide-react';
import {
  AVATAR_COLORS,
  MAX_PARTICIPANTS,
  ROOM_ERROR_CODES,
  type AvatarConfig,
  type RoomErrorCode,
  type RoomPreview,
} from '@adda/shared';
import { api, ApiClientError } from '../lib/api';
import { useMediaStore } from '../store/media-store';
import { useRoomStore } from '../store/room-store';
import { useUiStore } from '../store/ui-store';
import { Navbar } from '../components/Navbar';
import { AvatarPicker } from '../components/AvatarPicker';
import {
  MediaDeviceCheck,
  type LocalDeviceSelection,
} from '../components/MediaDeviceCheck';
import { ActivityPickerModal } from '../components/room/ActivityPickerModal';
import { ChatPanel } from '../components/room/ChatPanel';
import { ControlBar, type RoomLayoutMode } from '../components/room/ControlBar';
import { GamesStage } from '../components/room/GamesStage';
import { ParticipantsPanel } from '../components/room/ParticipantsPanel';
import { ScreenShareModal } from '../components/room/ScreenShareModal';
import { MediaSettingsModal, ShortcutsModal } from '../components/room/ShortcutsModal';
import { VideoTile } from '../components/room/VideoTile';
import { WatchStage } from '../components/room/WatchStage';
import { AccessBadge } from '../components/ui/AccessBadge';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Skeleton } from '../components/ui/Skeleton';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { cn } from '../lib/cn';

function FriendlyRoomError({
  code,
  message,
}: {
  code: RoomErrorCode | 'NETWORK_ERROR';
  message: string;
}) {
  const title =
    code === ROOM_ERROR_CODES.ROOM_FULL
      ? `This room is full (${MAX_PARTICIPANTS}/${MAX_PARTICIPANTS})`
      : code === ROOM_ERROR_CODES.ROOM_LOCKED
        ? 'This room is locked'
        : code === ROOM_ERROR_CODES.ROOM_CLOSED
          ? 'This hangout has ended'
          : code === ROOM_ERROR_CODES.ROOM_NOT_FOUND
            ? 'Room not found'
            : 'Unable to connect to room';

  return (
    <div className="min-h-screen adda-backdrop flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <Card className="max-w-md w-full text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-status-poor/15 text-status-poor">
            {code === ROOM_ERROR_CODES.ROOM_LOCKED ? (
              <Lock className="h-7 w-7" aria-hidden="true" />
            ) : code === ROOM_ERROR_CODES.ROOM_FULL ? (
              <Users className="h-7 w-7" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-7 w-7" aria-hidden="true" />
            )}
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">{title}</h1>
          <p className="text-sm text-ink-muted leading-relaxed">{message}</p>
          <div className="pt-2 flex justify-center gap-3">
            <Link to="/">
              <Button variant="primary">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Home
              </Button>
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}

export function RoomPage() {
  const { codeOrId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const pushToast = useUiStore((s) => s.pushToast);

  const {
    snapshot,
    selfId,
    token,
    inviteSignature,
    socketStatus,
    closedReason,
    waitingState,
    floatingReactions,
    forceMuteRequestedAt,
    enterRoom,
    restoreSession,
    startWaitingSocket,
    raiseHand,
    sendFloatingReaction,
    controlWatch,
    launchGame,
    leaveCurrentRoom,
    closeCurrentRoom,
    resetRoomState,
  } = useRoomStore();

  const {
    mode: mediaMode,
    micEnabled,
    camEnabled,
    screenSharing,
    connectMedia,
    disconnectMedia,
    toggleMic,
    toggleCam,
  } = useMediaStore();

  const [loading, setLoading] = React.useState(true);
  const [preview, setPreview] = React.useState<RoomPreview | null>(null);
  const [fatalError, setFatalError] = React.useState<{
    code: RoomErrorCode | 'NETWORK_ERROR';
    message: string;
  } | null>(null);

  // Lobby form state
  const [displayName, setDisplayName] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [avatar, setAvatar] = React.useState<AvatarConfig>({
    type: 'initials',
    color: AVATAR_COLORS[1],
  });
  const [joining, setJoining] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [netPingMs, setNetPingMs] = React.useState<number | null>(null);
  const [deviceSelection, setDeviceSelection] = React.useState<LocalDeviceSelection>({
    audioInputId: '',
    videoInputId: '',
    audioOutputId: '',
    preferMicOn: false,
    preferCamOn: false,
    usingHeadphones: true,
  });

  // Active Room UI state
  const [layout, setLayout] = React.useState<RoomLayoutMode>('theater');
  const [activeDrawer, setActiveDrawer] = React.useState<'chat' | 'participants' | 'none'>('chat');
  const [unreadChatCount, setUnreadChatCount] = React.useState(0);
  const [stageView, setStageView] = React.useState<'hangout' | 'watch'>('hangout');
  const [showActivityPicker, setShowActivityPicker] = React.useState(false);
  const [showScreenShareModal, setShowScreenShareModal] = React.useState(false);
  const [showMediaSettings, setShowMediaSettings] = React.useState(false);
  const [showShortcuts, setShowShortcuts] = React.useState(false);
  const [copiedInvite, setCopiedInvite] = React.useState(false);
  const [fullscreenOverlayVisible, setFullscreenOverlayVisible] = React.useState(true);

  const stageContainerRef = React.useRef<HTMLDivElement>(null);
  const lastSeenMsgCountRef = React.useRef(0);
  const hideOverlayTimerRef = React.useRef<number | null>(null);

  // Bootstrap room preview or restore active session on refresh
  React.useEffect(() => {
    let active = true;

    async function bootstrap() {
      setLoading(true);
      setFatalError(null);

      const current = useRoomStore.getState().snapshot;
      if (
        current &&
        (current.code.replace(/-/g, '') === codeOrId.replace(/-/g, '').toUpperCase() ||
          current.roomId === codeOrId)
      ) {
        setLoading(false);
        return;
      }

      const restored = await restoreSession(codeOrId);
      if (!active) return;
      if (restored) {
        setLoading(false);
        return;
      }

      try {
        const [roomPreview, pingRes] = await Promise.all([
          api.getRoomPreview(codeOrId),
          api.measurePing().catch(() => null),
        ]);
        if (!active) return;
        setPreview(roomPreview);
        if (pingRes) setNetPingMs(pingRes.pingMs);
        if (roomPreview.isFull) {
          setFatalError({
            code: ROOM_ERROR_CODES.ROOM_FULL,
            message: `This room already has ${roomPreview.maxParticipants} of ${roomPreview.maxParticipants} participants.`,
          });
        } else if (roomPreview.locked) {
          setFatalError({
            code: ROOM_ERROR_CODES.ROOM_LOCKED,
            message: 'The host has locked this room to new participants.',
          });
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError) {
          setFatalError({ code: err.code, message: err.message });
        } else {
          setFatalError({
            code: 'NETWORK_ERROR',
            message: 'Unable to reach the ADDA server.',
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [codeOrId, restoreSession]);

  // Connect media layer once room token is active; clean up on leave/unmount
  React.useEffect(() => {
    if (!snapshot || !token) return;
    void connectMedia(snapshot.code, token).then(() => {
      if (deviceSelection.preferMicOn) void toggleMic(true);
      if (deviceSelection.preferCamOn) void toggleCam(true);
    });
    return () => {
      disconnectMedia();
    };
  }, [snapshot?.roomId, token]);

  // Handle host force-mute
  React.useEffect(() => {
    if (forceMuteRequestedAt && micEnabled) {
      void toggleMic(false);
    }
  }, [forceMuteRequestedAt]);

  // Track unread chat badge when chat drawer is closed
  React.useEffect(() => {
    const count = snapshot?.chatHistory.length ?? 0;
    if (activeDrawer === 'chat') {
      lastSeenMsgCountRef.current = count;
      setUnreadChatCount(0);
    } else if (count > lastSeenMsgCountRef.current) {
      setUnreadChatCount((prev) => prev + (count - lastSeenMsgCountRef.current));
      lastSeenMsgCountRef.current = count;
    }
  }, [snapshot?.chatHistory.length, activeDrawer]);

  // Automatically show WatchStage when a watch source is active
  React.useEffect(() => {
    if (snapshot?.watchState.source) {
      setStageView('watch');
    }
  }, [snapshot?.watchState.source?.title, snapshot?.watchState.source?.kind]);

  // Fullscreen auto-hide overlay controls
  const pokeFullscreenOverlay = React.useCallback(() => {
    setFullscreenOverlayVisible(true);
    if (hideOverlayTimerRef.current) window.clearTimeout(hideOverlayTimerRef.current);
    if (layout === 'fullscreen') {
      hideOverlayTimerRef.current = window.setTimeout(
        () => setFullscreenOverlayVisible(false),
        2800,
      );
    }
  }, [layout]);

  React.useEffect(() => {
    if (layout === 'fullscreen') {
      pokeFullscreenOverlay();
      void stageContainerRef.current?.requestFullscreen?.().catch(() => undefined);
    } else {
      setFullscreenOverlayVisible(true);
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
    }
  }, [layout, pokeFullscreenOverlay]);

  // Keyboard shortcuts (M, V, C, F, Space, Arrows, ?)
  React.useEffect(() => {
    if (!snapshot || !selfId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'm') {
        e.preventDefault();
        void toggleMic();
      } else if (key === 'v') {
        e.preventDefault();
        void toggleCam();
      } else if (key === 'c') {
        e.preventDefault();
        setActiveDrawer((d) => (d === 'chat' ? 'none' : 'chat'));
      } else if (key === 'f') {
        e.preventDefault();
        setLayout((l) => (l === 'fullscreen' ? 'theater' : 'fullscreen'));
      } else if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((v) => !v);
      } else if (
        snapshot.watchState.source &&
        snapshot.watchState.source.kind !== 'screen_share' &&
        (e.code === 'Space' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      ) {
        const self = snapshot.participants.find((p) => p.id === selfId);
        const canControl =
          self?.role === 'host' ||
          self?.role === 'co-host' ||
          snapshot.permissions.allowGuestPlaybackControl;
        if (!canControl) return;
        e.preventDefault();
        const elapsed = snapshot.watchState.isPlaying
          ? (Date.now() - snapshot.watchState.anchorServerTimeMs) / 1000
          : 0;
        const est = Math.max(0, snapshot.watchState.anchorMediaTimeSec + elapsed);
        if (e.code === 'Space') {
          controlWatch({
            action: snapshot.watchState.isPlaying ? 'pause' : 'play',
            mediaTimeSec: est,
          });
        } else if (e.key === 'ArrowLeft') {
          controlWatch({ action: 'seek', mediaTimeSec: Math.max(0, est - 5) });
        } else if (e.key === 'ArrowRight') {
          controlWatch({ action: 'seek', mediaTimeSec: est + 5 });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot, selfId, toggleMic, toggleCam, controlWatch]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!displayName.trim()) {
      setFormError('Please enter your name before joining.');
      return;
    }

    setJoining(true);
    try {
      const sig = searchParams.get('sig') ?? undefined;
      const res = await api.joinRoom(codeOrId, {
        displayName: displayName.trim(),
        password: password || undefined,
        inviteToken: sig,
        avatar,
      });

      if (res.status === 'waiting_approval') {
        startWaitingSocket({
          code: res.roomPreview.code,
          waitingId: res.waitingId,
          waitToken: res.waitToken,
        });
      } else {
        if (res.nameAdjustedFrom) {
          pushToast({
            title: `Joined as "${res.participant.displayName}"`,
            description: `Someone else is already named "${res.nameAdjustedFrom}" in this room.`,
            variant: 'info',
          });
        }
        enterRoom({
          snapshot: res.room,
          participant: res.participant,
          token: res.token,
          inviteSignature: sig,
        });
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (
          err.code === ROOM_ERROR_CODES.ROOM_FULL ||
          err.code === ROOM_ERROR_CODES.ROOM_LOCKED ||
          err.code === ROOM_ERROR_CODES.ROOM_CLOSED
        ) {
          setFatalError({ code: err.code, message: err.message });
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError('Something went wrong while joining.');
      }
    } finally {
      setJoining(false);
    }
  };

  const copyInviteLink = async () => {
    if (!snapshot) return;
    const text = `${window.location.origin}/room/${snapshot.code}${inviteSignature ? `?sig=${encodeURIComponent(inviteSignature)}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      pushToast({
        title: `Invite copied (${snapshot.code})`,
        description: text,
        variant: 'success',
      });
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      pushToast({ title: 'Copy link manually', description: text, variant: 'info' });
    }
  };

  const handleLeave = async () => {
    disconnectMedia();
    await leaveCurrentRoom();
    navigate('/');
  };

  const handleCloseForAll = async () => {
    disconnectMedia();
    await closeCurrentRoom();
    pushToast({ title: 'Room closed for all participants', variant: 'info' });
    navigate('/');
  };

  if (closedReason) {
    return <FriendlyRoomError code={ROOM_ERROR_CODES.ROOM_CLOSED} message={closedReason} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen adda-backdrop flex flex-col">
        <Navbar />
        <main className="mx-auto w-full max-w-5xl px-4 py-10 space-y-6">
          <Skeleton className="h-10 w-64" />
          <div className="grid gap-6 lg:grid-cols-12">
            <Skeleton className="h-96 lg:col-span-7" />
            <Skeleton className="h-96 lg:col-span-5" />
          </div>
        </main>
      </div>
    );
  }

  if (fatalError && !snapshot) {
    return <FriendlyRoomError code={fatalError.code} message={fatalError.message} />;
  }

  // Waiting-room screen
  if (!snapshot && waitingState.status !== 'idle') {
    return (
      <div className="min-h-screen adda-backdrop flex flex-col">
        <Navbar />
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <Card className="max-w-md w-full text-center space-y-5">
            {waitingState.status === 'waiting' ? (
              <>
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal/15 text-teal">
                  <ShieldCheck className="h-7 w-7 animate-pulse" aria-hidden="true" />
                </div>
                <h1 className="font-display text-2xl font-bold text-ink">
                  Waiting for host approval
                </h1>
                <p className="text-sm text-ink-muted">
                  You knocked on{' '}
                  <span className="font-semibold text-ink">{preview?.title ?? 'the room'}</span>.
                  As soon as {preview?.hostName ?? 'the host'} admits you, you will enter
                  automatically.
                </p>
                <Button
                  variant="outline"
                  onClick={() => {
                    resetRoomState();
                    navigate('/');
                  }}
                >
                  Cancel &amp; return home
                </Button>
              </>
            ) : (
              <>
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-status-poor/15 text-status-poor">
                  <UserX className="h-7 w-7" aria-hidden="true" />
                </div>
                <h1 className="font-display text-2xl font-bold text-ink">Entry not approved</h1>
                <p className="text-sm text-ink-muted">
                  {waitingState.reason ?? 'The host declined your request to join.'}
                </p>
                <Link to="/">
                  <Button variant="primary">Back to Home</Button>
                </Link>
              </>
            )}
          </Card>
        </main>
      </div>
    );
  }

  // Pre-Join Lobby
  if (!snapshot || !selfId) {
    return (
      <div className="min-h-screen adda-backdrop flex flex-col">
        <Navbar />
        <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink mb-2"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to home
              </Link>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
                {preview?.title ?? 'Pre-join Lobby'}
              </h1>
              {preview && (
                <p className="text-sm text-ink-muted mt-0.5">
                  Hosted by <span className="text-ink font-medium">{preview.hostName}</span> ·
                  Code <span className="font-mono text-ink">{preview.code}</span> ·{' '}
                  {preview.participantCount}/{preview.maxParticipants} inside
                </p>
              )}
            </div>
            {preview && <AccessBadge summary={preview.accessSummary} showDetail />}
          </div>

          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <Card className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-ink">
                  Device &amp; Audio Check
                </h2>
                {netPingMs !== null && (
                  <Badge tone={netPingMs <= 120 ? 'good' : netPingMs <= 280 ? 'fair' : 'poor'}>
                    <Activity className="h-3 w-3" aria-hidden="true" />
                    Server Ping: {netPingMs} ms
                  </Badge>
                )}
              </div>
              <MediaDeviceCheck selection={deviceSelection} onChange={setDeviceSelection} />
            </Card>

            <Card className="lg:col-span-5">
              <h2 className="font-display text-lg font-bold text-ink mb-1">
                Ready to step in?
              </h2>
              <p className="text-xs text-ink-muted mb-5">
                Choose how your friends see you in the room.
              </p>

              <form onSubmit={handleJoinSubmit} className="space-y-4">
                <Input
                  label="Your display name"
                  placeholder="e.g., Priya"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={32}
                  required
                />

                <div>
                  <p className="text-sm font-medium text-ink mb-2">Avatar</p>
                  <AvatarPicker name={displayName} value={avatar} onChange={setAvatar} />
                </div>

                {preview?.hasPassword && (
                  <Input
                    label="Room password"
                    type="password"
                    placeholder="Enter room password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                )}

                {formError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-2xl border border-status-poor/35 bg-status-poor/10 p-3 text-xs text-status-poor"
                  >
                    <KeyRound className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                )}

                <Button type="submit" size="lg" className="w-full" loading={joining}>
                  {preview?.waitingRoomEnabled ? 'Knock & Ask to Join' : 'Join Adda'}
                </Button>
              </form>
            </Card>
          </div>
        </main>
      </div>
    );
  }

  // Active Room (Phases 1-6)
  const self = snapshot.participants.find((p) => p.id === selfId);
  const isHost = self?.role === 'host';
  const canModerate = self?.role === 'host' || self?.role === 'co-host';
  const canScreenShare =
    canModerate || snapshot.permissions.allowGuestScreenShare;

  const hasActiveGame = Boolean(snapshot.gameState);
  const hasWatchSource = Boolean(snapshot.watchState.source) || stageView === 'watch';

  const renderPrimaryStage = () => {
    if (hasActiveGame) return <GamesStage />;
    if (hasWatchSource) return <WatchStage />;

    return (
      <div className="rounded-3xl glass-panel p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <Badge tone="teal">
              <Sparkles className="h-3 w-3" />
              Room Lounge
            </Badge>
            <h2 className="font-display text-2xl font-bold text-ink">
              Hang out, watch a movie, or launch a game
            </h2>
            <p className="text-sm text-ink-muted max-w-xl">
              Your camera &amp; mic stay off until you turn them on. Invite friends with code{' '}
              <span className="font-mono font-bold text-ink">{snapshot.code}</span>.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setStageView('watch')}>
              <Film className="h-4 w-4" />
              Watch Together
            </Button>
            <Button variant="secondary" onClick={() => setShowActivityPicker(true)}>
              <Gamepad2 className="h-4 w-4" />
              Play a Game
            </Button>
          </div>
        </div>

        {/* Hangout Gallery preview inside stage when no movie/game is open */}
        <div
          className={cn(
            'grid gap-3',
            snapshot.participants.length <= 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : snapshot.participants.length <= 4
                ? 'grid-cols-2'
                : 'grid-cols-2 md:grid-cols-3',
          )}
        >
          {snapshot.participants.map((p) => (
            <VideoTile key={p.id} participant={p} isSelf={p.id === selfId} />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={stageContainerRef}
      onMouseMove={pokeFullscreenOverlay}
      className="min-h-screen adda-backdrop flex flex-col relative overflow-hidden"
    >
      {/* Floating Emoji Reactions Overlay */}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center overflow-hidden h-56">
        <AnimatePresence>
          {floatingReactions.map((r, idx) => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 40, scale: 0.7, x: ((idx % 5) - 2) * 38 }}
              animate={{ opacity: 1, y: -150, scale: 1.25 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2.2, ease: 'easeOut' }}
              className="absolute bottom-0 flex flex-col items-center"
            >
              <span className="text-4xl drop-shadow">{r.emoji}</span>
              <span className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
                {r.senderName}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Room Top Bar (auto-hides in fullscreen) */}
      <header
        className={cn(
          'sticky top-0 z-30 border-b border-border bg-canvas/85 backdrop-blur-xl transition-opacity duration-200',
          layout === 'fullscreen' && !fullscreenOverlayVisible && 'opacity-0 pointer-events-none',
        )}
      >
        <div className="mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 max-w-7xl">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="font-display text-base sm:text-lg font-bold text-ink truncate">
              {snapshot.title}
            </h1>
            <Badge tone="neutral" className="font-mono">
              {snapshot.code}
            </Badge>
            <AccessBadge summary={snapshot.accessSummary} />
            <Badge
              tone={
                socketStatus === 'connected'
                  ? 'good'
                  : socketStatus === 'reconnecting'
                    ? 'fair'
                    : 'poor'
              }
            >
              <Radio className="h-3 w-3" aria-hidden="true" />
              {socketStatus === 'connected' ? 'Synced' : 'Reconnecting'}
            </Badge>

            {/* Hardware Active Privacy Indicator */}
            {(micEnabled || camEnabled || screenSharing) && (
              <Badge tone="good">
                Live:{' '}
                {[
                  micEnabled && 'Mic',
                  camEnabled && 'Cam',
                  screenSharing && 'Screen',
                ]
                  .filter(Boolean)
                  .join(' + ')}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            {mediaMode === 'local-fallback' && (
              <Badge
                tone="neutral"
                title="LiveKit SFU env vars not configured; local preview mode active"
              >
                Local Media Preview
              </Badge>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-6 grid gap-4 lg:grid-cols-12 items-start pb-24">
        <section
          className={cn(
            'space-y-4',
            activeDrawer === 'none' || layout === 'fullscreen'
              ? 'lg:col-span-12'
              : 'lg:col-span-8',
          )}
        >
          {layout === 'gallery' ? (
            <div
              className={cn(
                'grid gap-3',
                snapshot.participants.length <= 2
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : snapshot.participants.length <= 6
                    ? 'grid-cols-2 md:grid-cols-3'
                    : 'grid-cols-2 md:grid-cols-4',
              )}
            >
              {snapshot.participants.map((p) => (
                <VideoTile key={p.id} participant={p} isSelf={p.id === selfId} />
              ))}
            </div>
          ) : (
            <>
              {renderPrimaryStage()}

              {/* Theater Camera Strip (when movie/game is active) */}
              {layout === 'theater' && (hasActiveGame || hasWatchSource) && (
                <div className="flex gap-3 overflow-x-auto pb-1">
                  {snapshot.participants.map((p) => (
                    <VideoTile
                      key={p.id}
                      participant={p}
                      isSelf={p.id === selfId}
                      compact
                      className="w-44 shrink-0"
                    />
                  ))}
                </div>
              )}

              {/* Floating Draggable Camera Strip */}
              {layout === 'floating' && (
                <motion.div
                  drag
                  dragMomentum={false}
                  className="fixed bottom-24 right-6 z-30 flex flex-col gap-2 rounded-2xl glass-panel p-2 shadow-glass cursor-grab active:cursor-grabbing max-w-[210px]"
                >
                  <p className="text-[10px] font-mono text-center text-ink-subtle">
                    Drag floating tiles
                  </p>
                  {snapshot.participants.slice(0, 3).map((p) => (
                    <VideoTile
                      key={p.id}
                      participant={p}
                      isSelf={p.id === selfId}
                      compact
                    />
                  ))}
                </motion.div>
              )}
            </>
          )}
        </section>

        {/* Collapsible Side Drawer (Chat / Participants) */}
        {activeDrawer !== 'none' && layout !== 'fullscreen' && (
          <aside className="lg:col-span-4">
            {activeDrawer === 'chat' ? <ChatPanel /> : <ParticipantsPanel />}
          </aside>
        )}
      </main>

      {/* Bottom Floating Control Bar */}
      <div
        className={cn(
          'fixed inset-x-0 bottom-3 z-30 mx-auto max-w-5xl px-3 transition-opacity duration-200',
          layout === 'fullscreen' && !fullscreenOverlayVisible && 'opacity-0 pointer-events-none',
        )}
      >
        <ControlBar
          layout={layout}
          onChangeLayout={setLayout}
          activeDrawer={activeDrawer}
          onToggleDrawer={(d) => setActiveDrawer((prev) => (prev === d ? 'none' : d))}
          unreadChatCount={unreadChatCount}
          handRaised={Boolean(self?.handRaised)}
          onToggleHand={() => raiseHand(!self?.handRaised)}
          onSendReaction={(emoji) => sendFloatingReaction(emoji)}
          onOpenActivityPicker={() => setShowActivityPicker(true)}
          onOpenScreenShareModal={() => setShowScreenShareModal(true)}
          onOpenSettings={() => setShowMediaSettings(true)}
          onOpenShortcuts={() => setShowShortcuts(true)}
          onCopyInvite={copyInviteLink}
          copiedInvite={copiedInvite}
          isHost={isHost}
          onLeave={handleLeave}
          onCloseRoom={handleCloseForAll}
        />
      </div>

      {/* Modals */}
      {showActivityPicker && (
        <ActivityPickerModal
          onSelectWatch={() => setStageView('watch')}
          onSelectScreenShare={() => setShowScreenShareModal(true)}
          onSelectGame={(gameId) => void launchGame(gameId)}
          onClose={() => setShowActivityPicker(false)}
        />
      )}

      {showScreenShareModal && (
        <ScreenShareModal
          canShare={canScreenShare}
          onClose={() => setShowScreenShareModal(false)}
        />
      )}

      {showMediaSettings && (
        <MediaSettingsModal onClose={() => setShowMediaSettings(false)} />
      )}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
    </div>
  );
}
