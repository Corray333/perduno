import React from 'react';
import { CUP_COLOR_STYLES } from '../game/assets';
import type { CupColor } from '../shared/protocol';

interface LeatherCupProps {
  color: CupColor;
  shaking?: boolean;
  lifted?: boolean;
  size?: 'sm' | 'md';
}

export const LeatherCup: React.FC<LeatherCupProps> = ({
  color,
  shaking = false,
  lifted = false,
  size = 'md',
}) => {
  const palette = CUP_COLOR_STYLES[color];
  const dims = size === 'sm' ? 'w-11 h-12' : 'w-14 h-16';

  return (
    <div
      className={`relative shrink-0 transition-all duration-300 ${dims} ${
        shaking ? 'animate-cup-shake' : ''
      } ${lifted ? '-translate-y-2.5 opacity-45 scale-90' : 'translate-y-0 opacity-100'}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 74" className="w-full h-full drop-shadow-[0_6px_8px_rgba(0,0,0,0.55)]">
        <defs>
          <linearGradient id={`cup-${color}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#140d0a" stopOpacity="0.65" />
            <stop offset="28%" stopColor={palette.rimHex} stopOpacity="1" />
            <stop offset="72%" stopColor={palette.bodyHex} stopOpacity="1" />
            <stop offset="100%" stopColor="#120b09" stopOpacity="0.85" />
          </linearGradient>
        </defs>
        {/* Upside-down Perudo leather cup resting on felt */}
        <path
          d="M14 14 C14 8, 50 8, 50 14 L57 62 C57 68, 7 68, 7 62 Z"
          fill={`url(#cup-${color})`}
          stroke="rgba(242, 193, 90, 0.38)"
          strokeWidth="1.5"
        />
        {/* Top base rim */}
        <ellipse
          cx="32"
          cy="13"
          rx="18"
          ry="4.5"
          fill={palette.bodyHex}
          stroke="rgba(242, 193, 90, 0.5)"
          strokeWidth="1.2"
        />
        {/* Stitched decorative vertical seam */}
        <line
          x1="19"
          y1="19"
          x2="15"
          y2="60"
          stroke="rgba(246, 227, 181, 0.35)"
          strokeWidth="1.4"
          strokeDasharray="3 3"
        />
        {/* Embossed golden Inca sun emblem */}
        <g transform="translate(34, 41)">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <line
              key={a}
              x1="0"
              y1="-11"
              x2="0"
              y2="-14.5"
              stroke="#f2c15a"
              strokeWidth="1.5"
              strokeLinecap="round"
              transform={`rotate(${a})`}
              opacity="0.82"
            />
          ))}
          <circle
            cx="0"
            cy="0"
            r="8.5"
            fill="none"
            stroke="#f2c15a"
            strokeWidth="1.6"
            opacity="0.85"
          />
          <circle cx="0" cy="0" r="3.6" fill="#f2c15a" opacity="0.85" />
        </g>
        {/* Bottom leather edge */}
        <path
          d="M8 61 C18 66, 46 66, 56 61"
          fill="none"
          stroke="rgba(242, 193, 90, 0.45)"
          strokeWidth="1.6"
        />
      </svg>
    </div>
  );
};
