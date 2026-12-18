import {
  Ban,
  Crown,
  Lock,
  MicOff,
  ShieldCheck,
  Unlock,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
} from 'lucide-react';
import { useAccountStore } from '../../store/account-store';
import { useRoomStore } from '../../store/room-store';
import { useUiStore } from '../../store/ui-store';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConnectionIndicator } from '../ui/ConnectionIndicator';

export function ParticipantsPanel() {
  const snapshot = useRoomStore((s) => s.snapshot);
  const selfId = useRoomStore((s) => s.selfId);
  const updateRoomSettings = useRoomStore((s) => s.updateRoomSettings);
  const decideWaitingGuest = useRoomStore((s) => s.decideWaitingGuest);
  const moderateParticipant = useRoomStore((s) => s.moderateParticipant);

  const accountUser = useAccountStore((s) => s.user);
  const friends = useAccountStore((s) => s.friends);
  const inviteFriendToRoom = useAccountStore((s) => s.inviteFriendToRoom);
  const pushToast = useUiStore((s) => s.pushToast);

  if (!snapshot || !selfId) return null;

  const self = snapshot.participants.find((p) => p.id === selfId);
  const isHost = self?.role === 'host';
  const canModerate = self?.role === 'host' || self?.role === 'co-host';
  const acceptedFriends = friends.filter((f) => f.status === 'accepted');

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto rounded-3xl glass-panel p-4 max-h-[75vh]">
      {/* Waiting Room Queue */}
      {canModerate && snapshot.waitingGuests.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-accent/35 bg-accent-soft/50 p-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-ink">Waiting Room</h3>
            <Badge tone="accent">{snapshot.waitingGuests.length}</Badge>
          </div>
          <ul className="space-y-2">
            {snapshot.waitingGuests.map((g) => (
              <li
                key={g.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-surface/80 p-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar name={g.displayName} avatar={g.avatar} size="sm" />
                  <span className="text-xs font-medium text-ink truncate">
                    {g.displayName}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="sm"
                    onClick={() => void decideWaitingGuest(g.id, 'approve')}
                    aria-label={`Admit ${g.displayName}`}
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void decideWaitingGuest(g.id, 'reject')}
                    aria-label={`Decline ${g.displayName}`}
                  >
                    <UserX className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Host Room Controls */}
      {canModerate && (
        <div className="space-y-2 rounded-2xl border border-border bg-elevated/60 p-3">
          <h3 className="font-display text-sm font-bold text-ink flex items-center gap-1.5">
            <Crown className="h-4 w-4 text-accent-warm" />
            Host Controls
          </h3>

          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="sm"
              variant={snapshot.locked ? 'danger' : 'outline'}
              onClick={() => void updateRoomSettings({ locked: !snapshot.locked })}
            >
              {snapshot.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              {snapshot.locked ? 'Locked' : 'Lock Room'}
            </Button>

            <Button
              size="sm"
              variant={snapshot.waitingRoomEnabled ? 'secondary' : 'outline'}
              onClick={() =>
                void updateRoomSettings({ waitingRoomEnabled: !snapshot.waitingRoomEnabled })
              }
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Lobby: {snapshot.waitingRoomEnabled ? 'On' : 'Off'}
            </Button>
          </div>

          <div className="space-y-1.5 pt-1 text-xs">
            {[
              {
                label: 'Guests can control playback',
                checked: snapshot.permissions.allowGuestPlaybackControl,
                onToggle: () =>
                  void updateRoomSettings({
                    allowGuestPlaybackControl: !snapshot.permissions.allowGuestPlaybackControl,
                  }),
              },
              {
                label: 'Guests can start games',
                checked: snapshot.permissions.allowGuestGameStart,
                onToggle: () =>
                  void updateRoomSettings({
                    allowGuestGameStart: !snapshot.permissions.allowGuestGameStart,
                  }),
              },
              {
                label: 'Guests can share screen',
                checked: snapshot.permissions.allowGuestScreenShare,
                onToggle: () =>
                  void updateRoomSettings({
                    allowGuestScreenShare: !snapshot.permissions.allowGuestScreenShare,
                  }),
              },
              {
                label: 'Wait for everyone if buffering',
                checked: snapshot.watchState.waitForEveryone,
                onToggle: () =>
                  void updateRoomSettings({
                    waitForEveryone: !snapshot.watchState.waitForEveryone,
                  }),
              },
            ].map((perm) => (
              <label key={perm.label} className="flex items-center justify-between gap-2 cursor-pointer text-ink-muted">
                <span>{perm.label}</span>
                <input
                  type="checkbox"
                  checked={perm.checked}
                  onChange={perm.onToggle}
                  className="h-3.5 w-3.5 accent-[var(--accent-primary)] rounded"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Participant Roster */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-ink">In This Adda</h3>
          <Badge>
            {snapshot.participants.length}/{snapshot.maxParticipants}
          </Badge>
        </div>

        <ul className="space-y-2">
          {snapshot.participants.map((p) => (
            <li
              key={p.id}
              className="rounded-2xl border border-border bg-elevated/55 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar
                    name={p.displayName}
                    avatar={p.avatar}
                    role={p.role}
                    size="sm"
                    speaking={p.isSpeaking}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink truncate">
                      {p.displayName}
                      {p.id === selfId && <span className="text-ink-subtle"> (you)</span>}
                    </p>
                    <p className="text-[10px] capitalize text-ink-subtle">{p.role}</p>
                  </div>
                </div>
                <ConnectionIndicator
                  state={p.connectionState}
                  metrics={p.connectionMetrics}
                  showLabel
                />
              </div>

              {canModerate && p.id !== selfId && p.role !== 'host' && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => moderateParticipant(p.id, 'mute')}
                    title="Mute mic"
                  >
                    <MicOff className="h-3 w-3" />
                  </Button>
                  {isHost && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        moderateParticipant(
                          p.id,
                          p.role === 'co-host' ? 'demote_guest' : 'promote_cohost',
                        )
                      }
                      title={p.role === 'co-host' ? 'Demote to guest' : 'Make co-host'}
                    >
                      <Crown className="h-3 w-3" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => moderateParticipant(p.id, 'kick')}
                    title="Remove from room"
                  >
                    <UserMinus className="h-3 w-3" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => moderateParticipant(p.id, 'ban')}
                    title="Ban from room"
                    className="text-status-poor"
                  >
                    <Ban className="h-3 w-3" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* Phase 6: Quick Friend Invite inside room when signed in */}
      {accountUser && acceptedFriends.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-ink-subtle">
            Invite Online Friends
          </h3>
          <ul className="space-y-1.5">
            {acceptedFriends.map((f) => (
              <li
                key={f.friendshipId}
                className="flex items-center justify-between gap-2 rounded-xl bg-elevated/50 px-2.5 py-1.5 text-xs"
              >
                <span className="truncate text-ink">{f.user.displayName}</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await inviteFriendToRoom(f.user.id, snapshot.code, snapshot.title);
                    pushToast({
                      title: `Invited ${f.user.displayName}`,
                      variant: 'success',
                    });
                  }}
                >
                  <UserPlus className="h-3 w-3" />
                  Invite
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
