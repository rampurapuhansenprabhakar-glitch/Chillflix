import * as React from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { AVATAR_COLORS, type AvatarConfig } from '@adda/shared';
import { Avatar } from './ui/Avatar';
import { Button } from './ui/Button';
import { useUiStore } from '../store/ui-store';
import { cn } from '../lib/cn';

interface AvatarPickerProps {
  name: string;
  value: AvatarConfig;
  onChange: (next: AvatarConfig) => void;
}

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

async function resizeImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const minSide = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - minSide) / 2;
  const sy = (bitmap.height - minSide) / 2;
  ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.84);
}

export function AvatarPicker({ name, value, onChange }: AvatarPickerProps) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const pushToast = useUiStore((s) => s.pushToast);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      pushToast({
        title: 'Unsupported image format',
        description: 'Please upload a PNG, JPEG, or WebP image.',
        variant: 'error',
      });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      pushToast({
        title: 'Image too large',
        description: 'Please choose an image smaller than 5 MB.',
        variant: 'error',
      });
      return;
    }

    try {
      const dataUrl = await resizeImageToDataUrl(file);
      onChange({ ...value, type: 'image', imageUrl: dataUrl });
    } catch {
      pushToast({
        title: 'Could not read image',
        description: 'Try another photo or use initials.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar name={name || 'You'} avatar={value} size="lg" />

      <div className="flex-1 min-w-[200px] space-y-2">
        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Avatar color">
          {AVATAR_COLORS.map((color) => {
            const active = value.color === color && value.type === 'initials';
            return (
              <button
                key={color}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`Avatar color ${color}`}
                onClick={() => onChange({ type: 'initials', color })}
                className={cn(
                  'h-6 w-6 rounded-full transition-transform',
                  active ? 'scale-110 ring-2 ring-ink ring-offset-2 ring-offset-surface' : 'hover:scale-105',
                )}
                style={{ backgroundColor: color }}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="sr-only"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            {value.type === 'image' ? 'Change photo' : 'Upload photo'}
          </Button>
          {value.type === 'image' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange({ type: 'initials', color: value.color })}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Use initials
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
