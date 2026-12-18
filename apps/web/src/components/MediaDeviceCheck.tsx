import * as React from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Headphones,
  Mic,
  MicOff,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { cn } from '../lib/cn';

export interface LocalDeviceSelection {
  audioInputId: string;
  videoInputId: string;
  audioOutputId: string;
  preferMicOn: boolean;
  preferCamOn: boolean;
  usingHeadphones: boolean;
}

interface MediaDeviceCheckProps {
  selection: LocalDeviceSelection;
  onChange: (next: LocalDeviceSelection) => void;
}

export function MediaDeviceCheck({ selection, onChange }: MediaDeviceCheckProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [camStream, setCamStream] = React.useState<MediaStream | null>(null);
  const [micStream, setMicStream] = React.useState<MediaStream | null>(null);
  const [micLevel, setMicLevel] = React.useState(0);
  const [devices, setDevices] = React.useState<MediaDeviceInfo[]>([]);
  const [deviceError, setDeviceError] = React.useState<string | null>(null);
  const [testingSpeaker, setTestingSpeaker] = React.useState(false);

  const refreshDevices = React.useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list);
    } catch {
      // Ignore enumeration errors on restricted contexts
    }
  }, []);

  React.useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  // Attach video preview stream cleanly
  React.useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = camStream;
    return () => {
      el.srcObject = null;
    };
  }, [camStream]);

  // Cleanup active local preview tracks on unmount
  React.useEffect(() => {
    return () => {
      camStream?.getTracks().forEach((t) => t.stop());
      micStream?.getTracks().forEach((t) => t.stop());
    };
  }, [camStream, micStream]);

  // Live mic meter via Web Audio AnalyserNode
  React.useEffect(() => {
    if (!micStream) {
      setMicLevel(0);
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(micStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    let rafId = 0;

    const tick = () => {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) sum += data[i] ?? 0;
      const avg = sum / Math.max(1, data.length);
      setMicLevel(Math.min(100, Math.round((avg / 110) * 100)));
      rafId = requestAnimationFrame(tick);
    };

    tick();
    return () => {
      cancelAnimationFrame(rafId);
      source.disconnect();
      void ctx.close();
    };
  }, [micStream]);

  const explainMediaError = (err: unknown, kind: 'camera' | 'microphone'): string => {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return `Permission denied for ${kind}. Click the camera/lock icon in your browser address bar to allow access, or join without ${kind}.`;
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return `No ${kind} was detected on this device. You can still join and listen/chat.`;
    }
    if (name === 'NotReadableError') {
      return `Your ${kind} appears to be in use by another app.`;
    }
    return `Could not start ${kind} preview. Check browser permissions or join audio-free.`;
  };

  const toggleCameraPreview = async () => {
    setDeviceError(null);
    if (camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      setCamStream(null);
      onChange({ ...selection, preferCamOn: false });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setDeviceError('Camera access requires HTTPS or localhost in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: selection.videoInputId
          ? { deviceId: { exact: selection.videoInputId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      setCamStream(stream);
      onChange({ ...selection, preferCamOn: true });
      await refreshDevices();
    } catch (err) {
      setDeviceError(explainMediaError(err, 'camera'));
    }
  };

  const toggleMicTest = async () => {
    setDeviceError(null);
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      setMicStream(null);
      onChange({ ...selection, preferMicOn: false });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setDeviceError('Microphone access requires HTTPS or localhost in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: selection.audioInputId ? { exact: selection.audioInputId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      setMicStream(stream);
      onChange({ ...selection, preferMicOn: true });
      await refreshDevices();
    } catch (err) {
      setDeviceError(explainMediaError(err, 'microphone'));
    }
  };

  const playTestSound = async () => {
    setTestingSpeaker(true);
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const notes = [392.0, 493.88, 587.33]; // Warm G major triad chime
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.09;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.11, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.48);
      });
      setTimeout(() => {
        void ctx.close();
        setTestingSpeaker(false);
      }, 750);
    } catch {
      setTestingSpeaker(false);
    }
  };

  const cameras = devices.filter((d) => d.kind === 'videoinput');
  const mics = devices.filter((d) => d.kind === 'audioinput');
  const speakers = devices.filter((d) => d.kind === 'audiooutput');

  return (
    <div className="space-y-4">
      {/* Privacy status indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-elevated/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <span
            className={cn(
              'h-2.5 w-2.5 rounded-full',
              camStream || micStream ? 'bg-status-good animate-pulse' : 'bg-ink-subtle',
            )}
          />
          {camStream || micStream ? (
            <span className="font-medium text-ink">
              Local preview active ({[camStream && 'Camera', micStream && 'Mic'].filter(Boolean).join(' + ')})
            </span>
          ) : (
            <span>Camera &amp; mic are off until you click to test them</span>
          )}
        </div>
        <Badge tone={camStream || micStream ? 'good' : 'neutral'}>
          {camStream || micStream ? 'Hardware On (Local)' : 'Privacy Standby'}
        </Badge>
      </div>

      {/* Video preview box */}
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-border bg-canvas flex items-center justify-center">
        {camStream ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-cover -scale-x-100"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-elevated text-ink-muted">
              <CameraOff className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-ink">Camera preview is off</p>
            <p className="text-xs text-ink-subtle max-w-xs">
              ADDA never activates your camera or microphone without your explicit click.
            </p>
          </div>
        )}
      </div>

      {/* Explicit hardware controls */}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={camStream ? 'secondary' : 'outline'}
          size="sm"
          onClick={toggleCameraPreview}
        >
          {camStream ? (
            <>
              <Camera className="h-4 w-4 text-status-good" aria-hidden="true" />
              Stop Camera Preview
            </>
          ) : (
            <>
              <CameraOff className="h-4 w-4" aria-hidden="true" />
              Test Camera
            </>
          )}
        </Button>

        <Button
          type="button"
          variant={micStream ? 'secondary' : 'outline'}
          size="sm"
          onClick={toggleMicTest}
        >
          {micStream ? (
            <>
              <Mic className="h-4 w-4 text-status-good" aria-hidden="true" />
              Stop Mic Test
            </>
          ) : (
            <>
              <MicOff className="h-4 w-4" aria-hidden="true" />
              Test Microphone
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={testingSpeaker}
          onClick={playTestSound}
        >
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          Test Speakers
        </Button>
      </div>

      {/* Live Mic Level Meter */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-ink-muted">
          <span>Microphone input level</span>
          <span className="font-mono">{micStream ? `${micLevel}%` : 'Idle'}</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
          <div
            className="h-full rounded-full bg-gradient-to-r from-teal to-status-good transition-all duration-75"
            style={{ width: `${micLevel}%` }}
          />
        </div>
      </div>

      {/* Device selectors */}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span className="font-medium text-ink-muted">Microphone</span>
          <select
            value={selection.audioInputId}
            onChange={(e) => onChange({ ...selection, audioInputId: e.target.value })}
            className="h-9 w-full rounded-xl border border-border bg-elevated px-2.5 text-xs text-ink"
          >
            <option value="">System default microphone</option>
            {mics.map((m, idx) => (
              <option key={m.deviceId || idx} value={m.deviceId}>
                {m.label || `Microphone ${idx + 1}`}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-medium text-ink-muted">Camera</span>
          <select
            value={selection.videoInputId}
            onChange={(e) => onChange({ ...selection, videoInputId: e.target.value })}
            className="h-9 w-full rounded-xl border border-border bg-elevated px-2.5 text-xs text-ink"
          >
            <option value="">System default camera</option>
            {cameras.map((c, idx) => (
              <option key={c.deviceId || idx} value={c.deviceId}>
                {c.label || `Camera ${idx + 1}`}
              </option>
            ))}
          </select>
        </label>

        {speakers.length > 0 && (
          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="font-medium text-ink-muted">Speakers / Output</span>
            <select
              value={selection.audioOutputId}
              onChange={(e) => onChange({ ...selection, audioOutputId: e.target.value })}
              className="h-9 w-full rounded-xl border border-border bg-elevated px-2.5 text-xs text-ink"
            >
              <option value="">System default speakers</option>
              {speakers.map((s, idx) => (
                <option key={s.deviceId || idx} value={s.deviceId}>
                  {s.label || `Speaker ${idx + 1}`}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Headphones / Echo warning */}
      <div className="rounded-2xl border border-border bg-elevated/50 p-3 space-y-2">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="flex items-center gap-2 text-xs font-medium text-ink">
            <Headphones className="h-4 w-4 text-accent-warm" aria-hidden="true" />
            I am wearing headphones
          </span>
          <input
            type="checkbox"
            checked={selection.usingHeadphones}
            onChange={(e) =>
              onChange({ ...selection, usingHeadphones: e.target.checked })
            }
            className="h-4 w-4 accent-[var(--accent-primary)] rounded"
          />
        </label>
        {!selection.usingHeadphones && (
          <p className="flex items-start gap-2 text-xs text-status-fair">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Using speakers without headphones can cause echo during movies. We recommend
              headphones or Push-to-Talk once inside the room.
            </span>
          </p>
        )}
      </div>

      {deviceError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-status-poor/35 bg-status-poor/10 p-3 text-xs text-status-poor"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{deviceError}</span>
        </div>
      )}
    </div>
  );
}
