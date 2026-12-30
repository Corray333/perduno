import React from 'react';
import type { DieFace } from '../shared/protocol';

interface PerudoDieProps {
  face: DieFace;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  highlighted?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PerudoDieProps['size']>, string> = {
  xs: 'w-7 h-7 rounded-[6px]',
  sm: 'w-9 h-9 rounded-[8px]',
  md: 'w-11 h-11 rounded-[10px]',
  lg: 'w-14 h-14 sm:w-16 sm:h-16 rounded-[12px]',
};

const PIP_POSITIONS: Record<Exclude<DieFace, 1>, Array<[number, number]>> = {
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export const PerudoDie: React.FC<PerudoDieProps> = ({
  face,
  size = 'md',
  highlighted = false,
  dimmed = false,
  selected = false,
  className = '',
}) => {
  const stateClasses = highlighted
    ? 'ring-2 ring-[#f2c15a] shadow-[0_0_16px_rgba(224,164,59,0.55),0_4px_10px_rgba(0,0,0,0.45)] -translate-y-0.5'
    : selected
      ? 'ring-2 ring-[#e0a43b] shadow-[0_4px_12px_rgba(224,164,59,0.35)]'
      : 'shadow-[0_4px_10px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.65)]';

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none transition-transform duration-150 ${SIZE_CLASSES[size]} ${stateClasses} ${dimmed ? 'opacity-35 saturate-50' : 'opacity-100'} ${className}`}
      style={{
        background:
          face === 1
            ? 'linear-gradient(145deg, #fbf3df 0%, #ead8b3 65%, #d6bc8c 100%)'
            : 'linear-gradient(145deg, #faf4e8 0%, #ece1cc 65%, #d9c8aa 100%)',
        border: highlighted ? '1px solid #f2c15a' : '1px solid rgba(112, 85, 48, 0.45)',
      }}
      aria-label={face === 1 ? 'Пако (единица)' : `Грань ${face}`}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full p-[10%]" aria-hidden="true">
        {face === 1 ? (
          /* Engraved Inca Sun emblem for Paco (1) */
          <g>
            {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
              <polygon
                key={angle}
                points="50,10 55,26 45,26"
                fill="#b8342a"
                transform={`rotate(${angle} 50 50)`}
              />
            ))}
            <circle cx="50" cy="50" r="22" fill="#c98924" />
            <circle cx="50" cy="50" r="15" fill="#b8342a" />
            <circle cx="50" cy="50" r="6.5" fill="#f7e3b5" />
          </g>
        ) : (
          PIP_POSITIONS[face].map(([cx, cy], idx) => (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r="10.2"
              fill={face === 6 ? '#7f1d1d' : '#1f1916'}
            />
          ))
        )}
      </svg>
    </div>
  );
};

export const HiddenDiePip: React.FC<{ colorHex: string; count: number }> = ({
  colorHex,
  count,
}) => {
  return (
    <div className="flex items-center gap-1" aria-label={`Скрытых кубиков: ${count}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="w-3.5 h-3.5 rounded-[3px] border border-[#f2c15a]/30 shadow-inner"
          style={{
            background: `linear-gradient(145deg, ${colorHex} 0%, #151210 100%)`,
          }}
        />
      ))}
    </div>
  );
};
