import React, { useId } from 'react';

interface OmegaxBrandMarkProps {
  size?: number;
  className?: string;
}

export function OmegaxBrandMark({ size = 28, className = '' }: OmegaxBrandMarkProps) {
  const ringGradId = useId();
  const crescentGradId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <radialGradient id={ringGradId} cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#6EE7B7" stopOpacity="0.4" />
          <stop offset="55%" stopColor="#064E3B" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#020806" stopOpacity="1" />
        </radialGradient>
        <linearGradient id={crescentGradId} x1="6" y1="28" x2="30" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="55%" stopColor="#2DD4BF" />
          <stop offset="100%" stopColor="#22C55E" />
        </linearGradient>
      </defs>
      <circle
        cx="18"
        cy="18"
        r="15"
        fill={`url(#${ringGradId})`}
        stroke="#2DD4BF"
        strokeOpacity="0.65"
        strokeWidth="1.4"
      />
      <path
        d="M25.5 13.5C20.5 8.8 10.2 11.4 9.2 19.6C8.4 25.5 15.2 29.4 23 25.4C16.8 26.8 12.6 23.2 13.2 18.4C13.8 14.2 19.8 12.2 25.5 13.5Z"
        fill={`url(#${crescentGradId})`}
      />
      <path
        d="M24.2 9.5L25.2 14.2L30 15.2L25.2 16.2L24.2 21L23.2 16.2L18.4 15.2L23.2 14.2Z"
        fill="#ECFDF5"
      />
    </svg>
  );
}
