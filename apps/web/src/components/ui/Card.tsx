import * as React from 'react';
import { cn } from '../../lib/cn';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  glass?: boolean;
}

export function Card({ className, glass = true, ...props }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-3xl p-6 transition-colors',
        glass ? 'glass-panel shadow-glass' : 'bg-surface border border-border',
        className,
      )}
      {...props}
    />
  );
}
