import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Film,
  Gamepad2,
  Lock,
  MessageSquareHeart,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import {
  AVATAR_COLORS,
  formatRoomCode,
  normalizeRoomCode,
  type AvatarConfig,
  type RoomAccessSummary,
  type RoomPreview,
} from '@adda/shared';
import { api, ApiClientError } from '../lib/api';
import { useRoomStore } from '../store/room-store';
import { useTranslations, useUiStore } from '../store/ui-store';
import { Navbar } from '../components/Navbar';
import { AvatarPicker } from '../components/AvatarPicker';
import { MoodMatchWidget } from '../components/MoodMatchWidget';
import { AccessBadge } from '../components/ui/AccessBadge';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';

export function LandingPage() {
  const t = useTranslations();
  const navigate = useNavigate();
  const pushToast = useUiStore((s) => s.pushToast);
  const enterRoom = useRoomStore((s) => s.enterRoom);

  // Create room form state
  const [hostName, setHostName] = React.useState('');
  const [roomTitle, setRoomTitle] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [waitingRoomEnabled, setWaitingRoomEnabled] = React.useState(false);
  const [avatar, setAvatar] = React.useState<AvatarConfig>({
    type: 'initials',
    color: AVATAR_COLORS[0],
  });
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  // Join room form state
  const [joinInput, setJoinInput] = React.useState('');
  const [checkingRoom, setCheckingRoom] = React.useState(false);
  const [preview, setPreview] = React.useState<RoomPreview | null>(null);
  const [joinError, setJoinError] = React.useState<string | null>(null);
  const createCardRef = React.useRef<HTMLDivElement>(null);

  const plannedAccessSummary: RoomAccessSummary =
    password.trim() && waitingRoomEnabled
      ? 'password_and_waiting_room'
      : password.trim()
        ? 'password_required'
        : waitingRoomEnabled
          ? 'waiting_room'
          : 'open_invite';

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!hostName.trim()) {
      setCreateError('Please enter your name so your friends know who is hosting.');
      return;
    }

    setCreating(true);
    try {
      const created = await api.createRoom({
        hostName: hostName.trim(),
        roomTitle: roomTitle.trim() || undefined,
        password: password.trim() || undefined,
        waitingRoomEnabled,
        avatar,
      });
      enterRoom({
        snapshot: created.room,
        participant: created.participant,
        token: created.token,
        inviteSignature: created.inviteSignature,
      });
      pushToast({
        title: `Room ${created.room.code} is ready`,
        description: 'Share the code or link to invite up to 9 friends.',
        variant: 'success',
      });
      navigate(`/room/${created.room.code}`);
    } catch (err) {
      setCreateError(
        err instanceof ApiClientError ? err.message : 'Could not create room right now.',
      );
    } finally {
      setCreating(false);
    }
  };

  const handleLookupRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    setPreview(null);

    const normalized = normalizeRoomCode(joinInput);
    if (!normalized) {
      setJoinError('Paste an invite link or enter an 8-character room code.');
      return;
    }

    setCheckingRoom(true);
    try {
      const found = await api.getRoomPreview(normalized);
      setPreview(found);
    } catch (err) {
      setJoinError(
        err instanceof ApiClientError ? err.message : 'Could not look up that room.',
      );
    } finally {
      setCheckingRoom(false);
    }
  };

  const proceedToLobby = () => {
    const target = preview?.code ?? formatRoomCode(joinInput);
    if (!target) return;
    navigate(`/room/${target}`);
  };

  return (
    <div className="min-h-screen adda-backdrop flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* Hero & Action Cards */}
        <section className="mx-auto max-w-6xl px-4 pt-10 pb-16 sm:px-6 lg:pt-14">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="max-w-3xl space-y-4"
          >
            <Badge tone="accent" className="px-3 py-1">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t.maxCapacityBadge}
            </Badge>

            <h1 className="font-display text-4xl font-bold tracking-tight text-ink sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]">
              {t.heroTitle}
            </h1>

            <p className="text-base sm:text-lg text-ink-muted leading-relaxed">
              {t.heroSubtitle}
            </p>
          </motion.div>

          {/* Primary Create + Join Grid */}
          <div className="mt-10 grid gap-6 lg:grid-cols-12 items-start">
            {/* Create Room Card */}
            <motion.div
              ref={createCardRef}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.06 }}
              className="lg:col-span-7"
            >
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div>
                    <h2 className="font-display text-xl font-bold text-ink">
                      {t.createRoomCta}
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Spin up a private room for up to 10 people in seconds.
                    </p>
                  </div>
                  <AccessBadge summary={plannedAccessSummary} />
                </div>

                <form onSubmit={handleCreateRoom} className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Your name"
                      placeholder="e.g., Arjun"
                      value={hostName}
                      onChange={(e) => setHostName(e.target.value)}
                      maxLength={32}
                      required
                    />
                    <Input
                      label="Room title (optional)"
                      placeholder="e.g., Friday Night Adda"
                      value={roomTitle}
                      onChange={(e) => setRoomTitle(e.target.value)}
                      maxLength={48}
                    />
                  </div>

                  <div>
                    <p className="text-sm font-medium text-ink mb-2">Pick your avatar</p>
                    <AvatarPicker name={hostName} value={avatar} onChange={setAvatar} />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 pt-1">
                    <Input
                      label="Room password (optional)"
                      type="password"
                      placeholder="Leave blank for link-only"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      hint="Extra lock for family or close-friends rooms."
                    />

                    <div className="flex flex-col justify-between rounded-2xl border border-border bg-elevated/60 p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-ink">Waiting room</p>
                          <p className="text-xs text-ink-muted">
                            Approve each guest before they enter.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          aria-label="Enable waiting room approval"
                          checked={waitingRoomEnabled}
                          onChange={(e) => setWaitingRoomEnabled(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)] rounded"
                        />
                      </div>
                    </div>
                  </div>

                  {createError && (
                    <p role="alert" className="text-sm text-status-poor">
                      {createError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <p className="text-xs text-ink-subtle flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Unguessable link + short code generated on creation
                    </p>
                    <Button type="submit" size="lg" loading={creating}>
                      {t.createRoomCta}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </form>
              </Card>
            </motion.div>

            {/* Join with Code Card */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.12 }}
              className="lg:col-span-5"
            >
              <Card>
                <h2 className="font-display text-xl font-bold text-ink">
                  {t.joinRoomCta}
                </h2>
                <p className="text-xs text-ink-muted mt-0.5 mb-5">
                  Got a room code or invite link from a friend? Check room status and head
                  to the pre-join lobby.
                </p>

                <form onSubmit={handleLookupRoom} className="space-y-4">
                  <Input
                    label="Room code or invite link"
                    placeholder="e.g., 7K9P-M2XQ or https://.../room/..."
                    value={joinInput}
                    onChange={(e) => {
                      setJoinInput(e.target.value);
                      setJoinError(null);
                    }}
                    className="font-mono"
                  />

                  <div className="flex gap-2">
                    <Button
                      type="submit"
                      variant="secondary"
                      className="flex-1"
                      loading={checkingRoom}
                    >
                      <Search className="h-4 w-4" aria-hidden="true" />
                      Check Room
                    </Button>
                    {normalizeRoomCode(joinInput).length >= 6 && (
                      <Button type="button" onClick={proceedToLobby}>
                        Go to Lobby
                      </Button>
                    )}
                  </div>
                </form>

                {joinError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-2xl border border-status-poor/35 bg-status-poor/10 p-3 text-xs text-status-poor"
                  >
                    {joinError}
                  </div>
                )}

                {preview && (
                  <div className="mt-5 rounded-2xl border border-border-strong bg-elevated/80 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display font-bold text-ink">{preview.title}</p>
                        <p className="text-xs text-ink-muted">
                          Hosted by {preview.hostName} · Code{' '}
                          <span className="font-mono text-ink">{preview.code}</span>
                        </p>
                      </div>
                      <Badge tone={preview.isFull ? 'poor' : 'neutral'}>
                        <Users className="h-3 w-3" aria-hidden="true" />
                        {preview.participantCount}/{preview.maxParticipants}
                      </Badge>
                    </div>

                    <AccessBadge summary={preview.accessSummary} showDetail />

                    <Button
                      type="button"
                      className="w-full"
                      disabled={preview.isFull || preview.locked}
                      onClick={proceedToLobby}
                    >
                      {preview.isFull
                        ? 'Room Full (10/10)'
                        : preview.locked
                          ? 'Room Locked'
                          : 'Enter Pre-Join Lobby'}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </Card>
            </motion.div>
          </div>

          {/* Mood Match & Gang Blend Picker */}
          <div className="mt-10">
            <MoodMatchWidget
              variant="landing"
              onStartRoomForMovie={(movie) => {
                setRoomTitle(`Watch Party: ${movie.title}`.slice(0, 48));
                pushToast({
                  title: `Room title set to "${movie.title}"`,
                  description: 'Enter your name above to open the room.',
                  variant: 'success',
                });
                createCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
            />
          </div>
        </section>

        {/* 3-Step How It Works */}
        <section className="border-t border-border bg-surface/40 py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="font-display text-2xl font-bold text-ink">
              {t.howItWorksTitle}
            </h2>
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {[
                {
                  step: '01',
                  title: 'Open a private room',
                  desc: 'Pick a room name, add an optional password or waiting room, and get an unguessable link plus an 8-character code.',
                },
                {
                  step: '02',
                  title: 'Check cam & mic in lobby',
                  desc: 'Friends join as guests with just their name. Camera and mic stay off until they click to test and enter.',
                },
                {
                  step: '03',
                  title: 'Talk, watch & play together',
                  desc: 'Hang out on low-lag voice and video, sync your own movie files or YouTube, or launch Trivia, Draw & Guess, and party polls.',
                },
              ].map((item) => (
                <Card key={item.step} glass={false} className="p-5">
                  <span className="font-mono text-xs font-semibold text-accent">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-2 font-display text-lg font-bold text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-ink-muted leading-relaxed">
                    {item.desc}
                  </p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Feature Highlights */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="font-display text-2xl font-bold text-ink">{t.featuresTitle}</h2>
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                Icon: Video,
                title: 'Crisp SFU Voice & Video',
                desc: 'Echo cancellation, active speaker highlights, simulcast layers, and automatic audio-first fallback on slow Wi-Fi.',
              },
              {
                Icon: Film,
                title: 'Synced Watch Together',
                desc: 'Play your own files (hash-verified), direct video URLs, or YouTube in sub-300ms drift sync—never uploaded to servers.',
              },
              {
                Icon: Gamepad2,
                title: 'Built-in Party Games',
                desc: 'Jump into Trivia, Drawing & Guessing, or Would You Rather without ever dropping your voice or video call.',
              },
              {
                Icon: MessageSquareHeart,
                title: 'Cozy Chat & Reactions',
                desc: 'Floating reactions, replies, GIFs, polls, private whispers, and host controls made for tight-knit groups.',
              },
            ].map(({ Icon, title, desc }) => (
              <Card key={title} className="p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 font-display text-base font-bold text-ink">{title}</h3>
                <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">{desc}</p>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 text-xs text-ink-subtle sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal shrink-0" aria-hidden="true" />
            {t.privacyStatement}
          </p>
          <p className="font-mono shrink-0">ADDA · Phase 1 Foundation</p>
        </div>
      </footer>
    </div>
  );
}
