import type { ConnectionMetrics, ConnectionState } from '@adda/shared';
import { cn } from '../../lib/cn';

interface ConnectionIndicatorProps {
  state: ConnectionState;
  metrics: ConnectionMetrics;
  showLabel?: boolean;
}

export function ConnectionIndicator({
  state,
  metrics,
  showLabel = false,
}: ConnectionIndicatorProps) {
  const dotColor =
    state !== 'connected'
      ? 'bg-status-fair animate-pulse'
      : metrics.quality === 'good'
        ? 'bg-status-good'
        : metrics.quality === 'fair'
          ? 'bg-status-fair'
          : 'bg-status-poor';

  const qualityText =
    state !== 'connected'
      ? 'Reconnecting...'
      : metrics.quality === 'good'
        ? 'Strong connection'
        : metrics.quality === 'fair'
          ? 'Moderate connection'
          : 'Weak connection';

  const tooltip = `${qualityText} • Ping: ${metrics.pingMs} ms • Loss: ${metrics.packetLossPct}% • Bitrate: ${metrics.bitrateKbps || '—'} kbps`;

  return (
    <span
      className="group relative inline-flex items-center gap-1.5"
      title={tooltip}
      aria-label={tooltip}
    >
      <span className={cn('h-2.5 w-2.5 rounded-full shrink-0', dotColor)} />
      {showLabel && (
        <span className="text-xs font-mono text-ink-muted">{metrics.pingMs}ms</span>
      )}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-elevated px-2.5 py-1.5 text-[11px] font-mono text-ink opacity-0 shadow-lg border border-border-strong transition-opacity group-hover:opacity-100"
      >
        {qualityText} · {metrics.pingMs}ms · {metrics.packetLossPct}% loss ·{' '}
        {metrics.bitrateKbps > 0 ? `${metrics.bitrateKbps} kbps` : 'idle'}
      </span>
    </span>
  );
}
