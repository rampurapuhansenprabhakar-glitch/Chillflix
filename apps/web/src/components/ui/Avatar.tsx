import { Crown } from 'lucide-react';
import { getInitials, type AvatarConfig, type RoomRole } from '@adda/shared';
import { cn } from '../../lib/cn';

interface AvatarProps {
  name: string;
  avatar: AvatarConfig;
  role?: RoomRole;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  speaking?: boolean;
  className?: string;
}

export function Avatar({
  name,
  avatar,
  role,
  size = 'md',
  speaking = false,
  className,
}: AvatarProps) {
  const sizes = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-sm',
    lg: 'h-14 w-14 text-lg',
    xl: 'h-20 w-20 text-2xl',
  };

  return (
    <div className={cn('relative inline-flex shrink-0', className)}>
      <div
        className={cn(
          'flex items-center justify-center rounded-full font-display font-bold text-white overflow-hidden select-none',
          'ring-2 transition-shadow duration-200',
          speaking ? 'ring-status-good shadow-[0_0_0_4px_rgba(68,199,133,0.22)]' : 'ring-white/10',
          sizes[size],
        )}
        style={{ backgroundColor: avatar.color }}
        aria-label={name}
      >
        {avatar.type === 'image' && avatar.imageUrl ? (
          <img
            src={avatar.imageUrl}
            alt={name}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{getInitials(name)}</span>
        )}
      </div>
      {role === 'host' && (
        <span
          title="Room Host"
          className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent-warm text-black shadow"
        >
          <Crown className="h-3 w-3" aria-hidden="true" />
        </span>
      )}
    </div>
  );
}
