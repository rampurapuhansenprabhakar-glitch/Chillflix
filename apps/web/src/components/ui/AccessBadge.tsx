import { DoorOpen, KeyRound, Lock, ShieldCheck, Users } from 'lucide-react';
import type { RoomAccessSummary } from '@adda/shared';
import { Badge } from './Badge';

const ACCESS_META: Record<
  RoomAccessSummary,
  {
    label: string;
    detail: string;
    tone: 'good' | 'fair' | 'poor' | 'accent' | 'teal';
    Icon: typeof DoorOpen;
  }
> = {
  open_invite: {
    label: 'Anyone with link or code',
    detail: 'Friends who have your room code or invite link can walk right in.',
    tone: 'good',
    Icon: DoorOpen,
  },
  password_required: {
    label: 'Invite + Password',
    detail: 'Guests need both the room link/code and the room password.',
    tone: 'accent',
    Icon: KeyRound,
  },
  waiting_room: {
    label: 'Host approval required',
    detail: 'Guests wait in the lobby until the host lets them in.',
    tone: 'teal',
    Icon: ShieldCheck,
  },
  password_and_waiting_room: {
    label: 'Password + Host approval',
    detail: 'Guests enter the password first, then wait for host approval.',
    tone: 'accent',
    Icon: ShieldCheck,
  },
  locked: {
    label: 'Room locked',
    detail: 'No new guests can enter right now.',
    tone: 'poor',
    Icon: Lock,
  },
  full: {
    label: 'Room full (10/10)',
    detail: 'Maximum capacity of 10 participants reached.',
    tone: 'fair',
    Icon: Users,
  },
};

export function AccessBadge({
  summary,
  showDetail = false,
}: {
  summary: RoomAccessSummary;
  showDetail?: boolean;
}) {
  const meta = ACCESS_META[summary];
  const Icon = meta.Icon;

  return (
    <div className="inline-flex flex-col gap-1">
      <Badge tone={meta.tone} title={meta.detail}>
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{meta.label}</span>
      </Badge>
      {showDetail && <p className="text-xs text-ink-muted">{meta.detail}</p>}
    </div>
  );
}
