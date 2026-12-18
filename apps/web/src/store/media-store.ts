import { create } from 'zustand';
import {
  ConnectionQuality,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type RemoteTrack,
} from 'livekit-client';
import { SCREEN_SHARE_PRESETS, type ScreenSharePresetKey } from '@adda/shared';
import { api } from '../lib/api';
import { useRoomStore } from './room-store';
import { useUiStore } from './ui-store';

export interface RemoteMediaStreams {
  videoTrack?: RemoteTrack;
  audioTrack?: RemoteTrack;
  screenTrack?: RemoteTrack;
  screenAudioTrack?: RemoteTrack;
}

interface MediaStoreState {
  mode: 'idle' | 'livekit' | 'local-fallback';
  fallbackReason: string | null;
  livekitRoom: Room | null;
  micEnabled: boolean;
  camEnabled: boolean;
  screenSharing: boolean;
  screenPreset: ScreenSharePresetKey;
  pttEnabled: boolean;
  pttHolding: boolean;
  autoDuckEnabled: boolean;
  backgroundBlurEnabled: boolean;
  audioOnlyMode: boolean;
  activeSpeakerIds: string[];
  localVideoStream: MediaStream | null;
  localAudioStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  remoteStreams: Record<string, RemoteMediaStreams>;
  activeScreenSharer: { participantId: string; name: string } | null;

  connectMedia: (roomCode: string, roomToken: string) => Promise<void>;
  disconnectMedia: () => void;
  toggleMic: (forceState?: boolean) => Promise<void>;
  toggleCam: (forceState?: boolean) => Promise<void>;
  startScreenShare: (preset: ScreenSharePresetKey) => Promise<void>;
  stopScreenShare: () => Promise<void>;
  setPttEnabled: (enabled: boolean) => Promise<void>;
  setPttHolding: (holding: boolean) => Promise<void>;
  setAutoDuckEnabled: (enabled: boolean) => void;
  setBackgroundBlurEnabled: (enabled: boolean) => void;
  setAudioOnlyMode: (enabled: boolean) => void;
}

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}

/**
 * Apply lightweight canvas blur processor on a raw camera MediaStream when
 * background blur is enabled (works offline without external WASM downloads).
 */
function createBlurredStream(source: MediaStream): {
  stream: MediaStream;
  cleanup: () => void;
} {
  const video = document.createElement('video');
  video.srcObject = source;
  video.muted = true;
  video.playsInline = true;
  void video.play();

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');

  let rafId = 0;
  let stopped = false;

  const draw = () => {
    if (stopped || !ctx) return;
    if (video.readyState >= 2) {
      ctx.save();
      ctx.filter = 'blur(8px)';
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.restore();

      // Keep center portrait area crisp via soft radial vignette mask
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(canvas.width / 2, canvas.height / 2, canvas.width * 0.27, canvas.height * 0.42, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    rafId = requestAnimationFrame(draw);
  };
  draw();

  const outStream = canvas.captureStream(24);
  return {
    stream: outStream,
    cleanup: () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      video.srcObject = null;
    },
  };
}

let blurCleanup: (() => void) | null = null;
let rawLocalCamStream: MediaStream | null = null;

export const useMediaStore = create<MediaStoreState>((set, get) => ({
  mode: 'idle',
  fallbackReason: null,
  livekitRoom: null,
  micEnabled: false,
  camEnabled: false,
  screenSharing: false,
  screenPreset: 'movie',
  pttEnabled: false,
  pttHolding: false,
  autoDuckEnabled: true,
  backgroundBlurEnabled: false,
  audioOnlyMode: false,
  activeSpeakerIds: [],
  localVideoStream: null,
  localAudioStream: null,
  localScreenStream: null,
  remoteStreams: {},
  activeScreenSharer: null,

  connectMedia: async (roomCode, roomToken) => {
    get().disconnectMedia();

    try {
      const res = await api.getMediaToken(roomCode, roomToken);
      if (res.mode === 'local-fallback' || !res.livekitUrl || !res.token) {
        set({
          mode: 'local-fallback',
          fallbackReason:
            res.reason ??
            'LiveKit SFU credentials are not set. Running local hardware preview mode.',
        });
        return;
      }

      const lkRoom = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: VideoPresets.h720.resolution,
        },
        publishDefaults: {
          simulcast: true,
          dtx: true,
          red: true,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
        },
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const refreshRemote = () => {
        const next: Record<string, RemoteMediaStreams> = {};
        let screenSharer: { participantId: string; name: string } | null = null;

        for (const p of lkRoom.remoteParticipants.values()) {
          const entry: RemoteMediaStreams = {};
          for (const pub of p.trackPublications.values()) {
            const track = pub.track as RemoteTrack | undefined;
            if (!track) continue;
            if (pub.source === Track.Source.Camera) entry.videoTrack = track;
            if (pub.source === Track.Source.Microphone) entry.audioTrack = track;
            if (pub.source === Track.Source.ScreenShare) {
              entry.screenTrack = track;
              screenSharer = { participantId: p.identity, name: p.name || p.identity };
            }
            if (pub.source === Track.Source.ScreenShareAudio) {
              entry.screenAudioTrack = track;
            }
          }
          next[p.identity] = entry;
        }
        set({ remoteStreams: next, activeScreenSharer: screenSharer });
      };

      lkRoom
        .on(RoomEvent.TrackSubscribed, refreshRemote)
        .on(RoomEvent.TrackUnsubscribed, refreshRemote)
        .on(RoomEvent.ParticipantConnected, refreshRemote)
        .on(RoomEvent.ParticipantDisconnected, refreshRemote)
        .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          const ids = speakers.map((s) => s.identity);
          set({ activeSpeakerIds: ids });
          const selfId = useRoomStore.getState().selfId;
          if (selfId) {
            useRoomStore.getState().updateMediaState({ isSpeaking: ids.includes(selfId) });
          }
        })
        .on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
          if (participant.isLocal && quality === ConnectionQuality.Poor && !get().audioOnlyMode) {
            useUiStore.getState().pushToast({
              title: 'Weak network detected',
              description: 'Switching remote video to audio-first mode to protect voice clarity.',
              variant: 'warning',
            });
            set({ audioOnlyMode: true });
          }
        });

      await lkRoom.connect(res.livekitUrl, res.token);
      set({ mode: 'livekit', livekitRoom: lkRoom, fallbackReason: null });
    } catch (err) {
      set({
        mode: 'local-fallback',
        fallbackReason:
          err instanceof Error
            ? `LiveKit unavailable (${err.message}); using local hardware preview.`
            : 'LiveKit unavailable; using local hardware preview.',
      });
    }
  },

  disconnectMedia: () => {
    const { livekitRoom, localVideoStream, localAudioStream, localScreenStream } = get();
    blurCleanup?.();
    blurCleanup = null;
    stopStream(rawLocalCamStream);
    rawLocalCamStream = null;
    stopStream(localVideoStream);
    stopStream(localAudioStream);
    stopStream(localScreenStream);
    void livekitRoom?.disconnect();
    set({
      mode: 'idle',
      livekitRoom: null,
      micEnabled: false,
      camEnabled: false,
      screenSharing: false,
      localVideoStream: null,
      localAudioStream: null,
      localScreenStream: null,
      remoteStreams: {},
      activeSpeakerIds: [],
      activeScreenSharer: null,
    });
  },

  toggleMic: async (forceState) => {
    const target = typeof forceState === 'boolean' ? forceState : !get().micEnabled;
    const { livekitRoom, mode, localAudioStream } = get();

    try {
      if (mode === 'livekit' && livekitRoom) {
        await livekitRoom.localParticipant.setMicrophoneEnabled(target, {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        });
      } else {
        if (target && !localAudioStream) {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          set({ localAudioStream: stream });
        } else if (!target && localAudioStream) {
          stopStream(localAudioStream);
          set({ localAudioStream: null });
        }
      }
      set({ micEnabled: target });
      useRoomStore.getState().updateMediaState({ micEnabled: target });
    } catch (err) {
      useUiStore.getState().pushToast({
        title: 'Microphone unavailable',
        description:
          err instanceof Error ? err.message : 'Check browser microphone permissions.',
        variant: 'error',
      });
    }
  },

  toggleCam: async (forceState) => {
    const target = typeof forceState === 'boolean' ? forceState : !get().camEnabled;
    const { livekitRoom, mode, localVideoStream, backgroundBlurEnabled } = get();

    try {
      if (mode === 'livekit' && livekitRoom) {
        await livekitRoom.localParticipant.setCameraEnabled(target);
        const pub = livekitRoom.localParticipant.getTrackPublication(Track.Source.Camera);
        const mediaStream = pub?.track?.mediaStreamTrack
          ? new MediaStream([pub.track.mediaStreamTrack])
          : null;
        set({ camEnabled: target, localVideoStream: target ? mediaStream : null });
      } else {
        if (target) {
          const raw = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          });
          rawLocalCamStream = raw;
          if (backgroundBlurEnabled) {
            const blurred = createBlurredStream(raw);
            blurCleanup = blurred.cleanup;
            set({ localVideoStream: blurred.stream });
          } else {
            set({ localVideoStream: raw });
          }
        } else {
          blurCleanup?.();
          blurCleanup = null;
          stopStream(rawLocalCamStream);
          rawLocalCamStream = null;
          stopStream(localVideoStream);
          set({ localVideoStream: null });
        }
      }
      set({ camEnabled: target });
      useRoomStore.getState().updateMediaState({ camEnabled: target });
    } catch (err) {
      useUiStore.getState().pushToast({
        title: 'Camera unavailable',
        description: err instanceof Error ? err.message : 'Check browser camera permissions.',
        variant: 'error',
      });
    }
  },

  startScreenShare: async (preset) => {
    const cfg = SCREEN_SHARE_PRESETS[preset];
    const { livekitRoom, mode } = get();

    try {
      if (mode === 'livekit' && livekitRoom) {
        await livekitRoom.localParticipant.setScreenShareEnabled(
          true,
          {
            audio: true,
            resolution: { width: cfg.width, height: cfg.height, frameRate: cfg.frameRate },
            contentHint: cfg.contentHint,
          },
          {
            screenShareEncoding: { maxBitrate: cfg.maxBitrateBps, maxFramerate: cfg.frameRate },
          },
        );
      } else {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: cfg.width }, height: { ideal: cfg.height }, frameRate: { ideal: cfg.frameRate } },
          audio: true,
        });
        const vTrack = stream.getVideoTracks()[0];
        if (vTrack && 'contentHint' in vTrack) {
          vTrack.contentHint = cfg.contentHint;
        }
        vTrack?.addEventListener('ended', () => {
          void get().stopScreenShare();
        });
        set({ localScreenStream: stream });
      }

      set({ screenSharing: true, screenPreset: preset });
      useRoomStore.getState().updateMediaState({ screenSharing: true });
      await useRoomStore.getState().setWatchSource({
        kind: 'screen_share',
        title: `Screen Share (${cfg.label})`,
      });
    } catch (err) {
      useUiStore.getState().pushToast({
        title: 'Screen share cancelled or blocked',
        description: err instanceof Error ? err.message : 'Browser denied screen share.',
        variant: 'warning',
      });
    }
  },

  stopScreenShare: async () => {
    const { livekitRoom, localScreenStream, mode } = get();
    if (mode === 'livekit' && livekitRoom) {
      await livekitRoom.localParticipant.setScreenShareEnabled(false).catch(() => undefined);
    }
    stopStream(localScreenStream);
    set({ screenSharing: false, localScreenStream: null });
    useRoomStore.getState().updateMediaState({ screenSharing: false });
    useRoomStore.getState().stopWatch();
  },

  setPttEnabled: async (enabled) => {
    set({ pttEnabled: enabled, pttHolding: false });
    if (enabled && get().micEnabled) {
      await get().toggleMic(false);
    }
  },

  setPttHolding: async (holding) => {
    if (!get().pttEnabled) return;
    if (get().pttHolding === holding) return;
    set({ pttHolding: holding });
    await get().toggleMic(holding);
  },

  setAutoDuckEnabled: (enabled) => set({ autoDuckEnabled: enabled }),

  setBackgroundBlurEnabled: (enabled) => {
    set({ backgroundBlurEnabled: enabled });
    if (get().mode === 'local-fallback' && rawLocalCamStream && get().camEnabled) {
      blurCleanup?.();
      blurCleanup = null;
      if (enabled) {
        const blurred = createBlurredStream(rawLocalCamStream);
        blurCleanup = blurred.cleanup;
        set({ localVideoStream: blurred.stream });
      } else {
        set({ localVideoStream: rawLocalCamStream });
      }
    }
  },

  setAudioOnlyMode: (enabled) => set({ audioOnlyMode: enabled }),
}));
