import React, { useState } from 'react';
import { AVATAR_INFO } from '../game/assets';
import type { AvatarId } from '../shared/protocol';

interface PortraitAvatarProps {
  avatar: AvatarId;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  eliminated?: boolean;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<PortraitAvatarProps['size']>, string> = {
  sm: 'w-10 h-10',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
};

export const PortraitAvatar: React.FC<PortraitAvatarProps> = ({
  avatar,
  name,
  size = 'md',
  active = false,
  eliminated = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const info = AVATAR_INFO[avatar] ?? AVATAR_INFO.merchant;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl border transition-all duration-200 ${SIZE_MAP[size]} ${
        active
          ? 'border-[#f2c15a] ring-2 ring-[#e0a43b]/45 shadow-[0_0_16px_rgba(224,164,59,0.35)]'
          : 'border-[#e0a43b]/25'
      } ${eliminated ? 'grayscale opacity-50' : ''} ${className}`}
    >
      {!imgFailed ? (
        <img
          src={info.image}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover scale-[1.12]"
        />
      ) : (
        <div
          className={`w-full h-full bg-gradient-to-br ${info.fallbackBg} flex items-center justify-center font-display font-bold text-[#f4ede0] text-lg`}
        >
          {name.slice(0, 1).toUpperCase()}
        </div>
      )}
    </div>
  );
};
