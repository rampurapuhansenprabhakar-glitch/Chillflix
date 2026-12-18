import * as React from 'react';
import { Hand, Mic, MicOff, MonitorUp, VideoOff } from 'lucide-react';
import type { Participant } from '@adda/shared';
import { useMediaStore } from '../../store/media-store';
import { Avatar } from '../ui/Avatar';
import { ConnectionIndicator } from '../ui/ConnectionIndicator';
import { cn } from '../../lib/cn';

interface VideoTileProps {
  participant: Participant;
  isSelf: boolean;
  compact?: boolean;
  className?: string;
}

export function VideoTile({
  participant,
  isSelf,
  compact = false,
  className,
}: VideoTileProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const audioRef = React.useRef<HTMLAudioElement>(null);

  const localVideoStream = useMediaStore((s) => s.localVideoStream);
  const audioOnlyMode = useMediaStore((s) => s.audioOnlyMode);
  const activeSpeakerIds = useMediaStore((s) => s.activeSpeakerIds);
  const remote = useMediaStore((s) => s.remoteStreams[participant.id]);

  const speaking =
    participant.isSpeaking || activeSpeakerIds.includes(participant.id);

  // Attach local or remote video track cleanly
  React.useEffect(() => {
    const el = videoRef.current;
    if (!el || audioOnlyMode) return;

    if (isSelf) {
      el.srcObject = localVideoStream;
      return () => {
        el.srcObject = null;
      };
    }

    const track = remote?.videoTrack;
    if (track) {
      track.attach(el);
      return () => {
        track.detach(el);
      };
    }
    return undefined;
  }, [isSelf, localVideoStream, remote?.videoTrack, audioOnlyMode]);

  // Attach remote audio track cleanly (never attach self audio to prevent echo)
  React.useEffect(() => {
    const el = audioRef.current;
    if (!el || isSelf) return;
    const track = remote?.audioTrack;
    if (track) {
      track.attach(el);
      return () => {
        track.detach(el);
      };
    }
    return undefined;
  }, [isSelf, remote?.audioTrack]);

  const hasVideo =
    !audioOnlyMode &&
    ((isSelf && Boolean(localVideoStream) && participant.camEnabled) ||
      (!isSelf && Boolean(remote?.videoTrack) && participant.camEnabled));

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border bg-surface/90 transition-all duration-150 flex items-center justify-center',
        speaking
          ? 'border-status-good ring-2 ring-status-good/40 shadow-[0_0_24px_-8px_rgba(68,199,133,0.45)]'
          : 'border-border',
        compact ? 'aspect-video min-w-[160px]' : 'aspect-video w-full',
        className,
      )}
    >
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isSelf}
          className={cn('h-full w-full object-cover', isSelf && '-scale-x-100')}
        />
      ) : (
        <div className="flex flex-col items-center gap-1.5 p-3">
          <Avatar
            name={participant.displayName}
            avatar={participant.avatar}
            role={participant.role}
            size={compact ? 'md' : 'lg'}
            speaking={speaking}
          />
          {audioOnlyMode && !isSelf && participant.camEnabled && (
            <span className="text-[10px] text-ink-subtle flex items-center gap-1">
              <VideoOff className="h-3 w-3" /> Audio-first
            </span>
          )}
        </div>
      )}

      {!isSelf && <audio ref={audioRef} autoPlay />}

      {/* Top-right badges */}
      <div className="absolute top-2 right-2 flex items-center gap-1.5">
        {participant.handRaised && (
          <span
            title="Hand raised"
            className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-warm text-black shadow"
          >
            <Hand className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
        {participant.screenSharing && (
          <span
            title="Sharing screen"
            className="flex h-6 w-6 items-center justify-center rounded-full bg-teal text-black shadow"
          >
            <MonitorUp className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </div>

      {/* Bottom nameplate */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-2.5 py-2 text-white">
        <div className="flex items-center gap-1.5 min-w-0">
          {participant.micEnabled ? (
            <Mic className="h-3.5 w-3.5 text-status-good shrink-0" aria-label="Mic on" />
          ) : (
            <MicOff className="h-3.5 w-3.5 text-status-poor shrink-0" aria-label="Mic muted" />
          )}
          <span className="truncate text-xs font-medium">
            {participant.displayName}
            {isSelf ? ' (you)' : ''}
          </span>
        </div>

        <ConnectionIndicator
          state={participant.connectionState}
          metrics={participant.connectionMetrics}
        />
      </div>
    </div>
  );
}
