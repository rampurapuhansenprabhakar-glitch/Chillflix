import * as React from 'react';
import { cn } from '../../lib/cn';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'accent' | 'good' | 'fair' | 'poor' | 'teal';
}

export function Badge({ className, tone = 'neutral', ...props }: BadgeProps) {
  const tones: Record<NonNullable<BadgeProps['tone']>, string> = {
    neutral: 'bg-elevated text-ink-muted border-border',
    accent: 'bg-accent-soft text-accent border-accent/30',
    good: 'bg-status-good/15 text-status-good border-status-good/30',
    fair: 'bg-status-fair/15 text-status-fair border-status-fair/30',
    poor: 'bg-status-poor/15 text-status-poor border-status-poor/30',
    teal: 'bg-teal/15 text-teal border-teal/30',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
