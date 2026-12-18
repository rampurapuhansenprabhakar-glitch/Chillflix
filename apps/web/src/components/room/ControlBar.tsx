import * as React from 'react';
import {
  Check,
  Copy,
  DoorClosed,
  Film,
  Gamepad2,
  Hand,
  Keyboard,
  LayoutGrid,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PictureInPicture2,
  Settings,
  SmilePlus,
  Tv,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { FLOATING_REACTION_EMOJIS } from '@adda/shared';
import { useMediaStore } from '../../store/media-store';
import { Button } from '../ui/Button';
import { cn } from '../../lib/cn';

export type RoomLayoutMode = 'theater' | 'gallery' | 'floating' | 'fullscreen';

interface ControlBarProps {
  layout: RoomLayoutMode;
  onChangeLayout: (layout: RoomLayoutMode) => void;
  activeDrawer: 'chat' | 'participants' | 'none';
  onToggleDrawer: (drawer: 'chat' | 'participants') => void;
  unreadChatCount: number;
  handRaised: boolean;
  onToggleHand: () => void;
  onSendReaction: (emoji: string) => void;
  onOpenActivityPicker: () => void;
  onOpenScreenShareModal: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onCopyInvite: () => void;
  copiedInvite: boolean;
  isHost: boolean;
  onLeave: () => void;
  onCloseRoom: () => void;
}

export function ControlBar({
  layout,
  onChangeLayout,
  activeDrawer,
  onToggleDrawer,
  unreadChatCount,
  handRaised,
  onToggleHand,
  onSendReaction,
  onOpenActivityPicker,
  onOpenScreenShareModal,
  onOpenSettings,
  onOpenShortcuts,
  onCopyInvite,
  copiedInvite,
  isHost,
  onLeave,
  onCloseRoom,
}: ControlBarProps) {
  const [showReactions, setShowReactions] = React.useState(false);

  const micEnabled = useMediaStore((s) => s.micEnabled);
  const camEnabled = useMediaStore((s) => s.camEnabled);
  const screenSharing = useMediaStore((s) => s.screenSharing);
  const pttEnabled = useMediaStore((s) => s.pttEnabled);
  const toggleMic = useMediaStore((s) => s.toggleMic);
  const toggleCam = useMediaStore((s) => s.toggleCam);
  const stopScreenShare = useMediaStore((s) => s.stopScreenShare);
  const setPttHolding = useMediaStore((s) => s.setPttHolding);

  return (
    <div className="relative flex flex-wrap items-center justify-between gap-2 rounded-3xl glass-panel px-3 py-2.5 shadow-glass">
      {/* Reactions popout */}
      {showReactions && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 flex items-center gap-1 rounded-2xl glass-panel px-2.5 py-2 shadow-glass z-40">
          {FLOATING_REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onSendReaction(emoji);
                setShowReactions(false);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-xl hover:bg-elevated transition-transform hover:scale-110"
              aria-label={`React with ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Left: Hardware Media Controls */}
      <div className="flex items-center gap-1.5">
        {pttEnabled ? (
          <Button
            variant={micEnabled ? 'primary' : 'secondary'}
            size="sm"
            onMouseDown={() => void setPttHolding(true)}
            onMouseUp={() => void setPttHolding(false)}
            onMouseLeave={() => void setPttHolding(false)}
            onTouchStart={() => void setPttHolding(true)}
            onTouchEnd={() => void setPttHolding(false)}
            title="Hold to talk (Push-to-Talk)"
            aria-label="Hold to talk"
          >
            {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            <span className="hidden sm:inline">Hold to Talk</span>
          </Button>
        ) : (
          <Button
            variant={micEnabled ? 'secondary' : 'danger'}
            size="sm"
            onClick={() => void toggleMic()}
            title="Mute / Unmute (M)"
            aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
          >
            {micEnabled ? (
              <Mic className="h-4 w-4 text-status-good" />
            ) : (
              <MicOff className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">{micEnabled ? 'Mic On' : 'Muted'}</span>
          </Button>
        )}

        <Button
          variant={camEnabled ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => void toggleCam()}
          title="Camera On / Off (V)"
          aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
        >
          {camEnabled ? (
            <Video className="h-4 w-4 text-status-good" />
          ) : (
            <VideoOff className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">{camEnabled ? 'Cam On' : 'Cam Off'}</span>
        </Button>

        {screenSharing ? (
          <Button
            variant="danger"
            size="sm"
            onClick={() => void stopScreenShare()}
            aria-label="Stop screen share"
          >
            <MonitorOff className="h-4 w-4" />
            <span className="hidden md:inline">Stop Share</span>
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={onOpenScreenShareModal}
            aria-label="Share screen or tab"
          >
            <MonitorUp className="h-4 w-4" />
            <span className="hidden md:inline">Share</span>
          </Button>
        )}
      </div>

      {/* Center: Activities, Reactions & Layout */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="primary"
          size="sm"
          onClick={onOpenActivityPicker}
          aria-label="Open Watch Together and Games picker"
        >
          <Film className="h-4 w-4" />
          <Gamepad2 className="h-4 w-4" />
          <span className="hidden sm:inline">Activities</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowReactions((v) => !v)}
          aria-label="Send floating reaction"
          title="Floating reactions"
        >
          <SmilePlus className="h-4 w-4 text-accent-warm" />
        </Button>

        <Button
          variant={handRaised ? 'secondary' : 'ghost'}
          size="sm"
          onClick={onToggleHand}
          aria-label={handRaised ? 'Lower hand' : 'Raise hand'}
          title={handRaised ? 'Lower hand' : 'Raise hand'}
          className={cn(handRaised && 'border border-accent-warm/50 text-accent-warm')}
        >
          <Hand className="h-4 w-4" />
        </Button>

        {/* Layout switcher */}
        <div
          className="hidden sm:flex items-center rounded-xl border border-border bg-elevated/60 p-0.5"
          role="group"
          aria-label="Switch room layout"
        >
          {(
            [
              { id: 'theater', Icon: Tv, label: 'Theater layout' },
              { id: 'gallery', Icon: LayoutGrid, label: 'Gallery layout' },
              { id: 'floating', Icon: PictureInPicture2, label: 'Floating tiles' },
              {
                id: 'fullscreen',
                Icon: layout === 'fullscreen' ? Minimize2 : Maximize2,
                label: 'Fullscreen (F)',
              },
            ] as const
          ).map(({ id, Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() =>
                onChangeLayout(id === 'fullscreen' && layout === 'fullscreen' ? 'theater' : id)
              }
              title={label}
              aria-label={label}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-lg transition-colors',
                layout === id
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:text-ink hover:bg-surface',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      </div>

      {/* Right: Chat, Participants, Settings, Invite, Leave */}
      <div className="flex items-center gap-1.5">
        <Button
          variant={activeDrawer === 'chat' ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => onToggleDrawer('chat')}
          aria-label="Toggle chat (C)"
          title="Chat, Polls & Queue (C)"
          className="relative"
        >
          <MessageSquare className="h-4 w-4" />
          <span className="hidden lg:inline">Chat</span>
          {unreadChatCount > 0 && (
            <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">
              {unreadChatCount > 99 ? '99+' : unreadChatCount}
            </span>
          )}
        </Button>

        <Button
          variant={activeDrawer === 'participants' ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => onToggleDrawer('participants')}
          aria-label="Toggle participants and host controls"
          title="Participants & Controls"
        >
          <Users className="h-4 w-4" />
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={onCopyInvite}
          title="Copy invite link"
          aria-label="Copy invite link"
        >
          {copiedInvite ? (
            <Check className="h-4 w-4 text-status-good" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={onOpenSettings}
          title="Audio & Video Settings"
          aria-label="Audio & Video Settings"
        >
          <Settings className="h-4 w-4" />
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={onOpenShortcuts}
          title="Keyboard Shortcuts (?)"
          aria-label="Keyboard Shortcuts"
          className="hidden md:inline-flex"
        >
          <Keyboard className="h-4 w-4" />
        </Button>

        {isHost && (
          <Button
            variant="danger"
            size="sm"
            onClick={onCloseRoom}
            title="End room for everyone"
            aria-label="End room for everyone"
          >
            <DoorClosed className="h-4 w-4" />
          </Button>
        )}

        <Button
          variant="danger"
          size="sm"
          onClick={onLeave}
          title="Leave room"
          aria-label="Leave room"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline">Leave</span>
        </Button>
      </div>
    </div>
  );
}
