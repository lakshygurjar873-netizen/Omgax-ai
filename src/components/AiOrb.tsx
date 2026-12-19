import React from 'react';

export type AiOrbState =
  | 'welcome'
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'error';

interface AiOrbProps {
  state?: AiOrbState;
  size?: 'sm' | 'md' | 'lg';
  orbRef?: React.RefObject<HTMLDivElement | null>;
}

const SIZE_CLASSES: Record<NonNullable<AiOrbProps['size']>, string> = {
  sm: 'h-14 w-14',
  md: 'h-32 w-32 sm:h-36 sm:w-36',
  lg: 'h-44 w-44 sm:h-52 sm:w-52',
};

export function AiOrb({ state = 'idle', size = 'lg', orbRef }: AiOrbProps) {
  const isListening = state === 'listening';
  const isSpeaking = state === 'speaking';
  const isProcessing = state === 'thinking' || state === 'transcribing';
  const isError = state === 'error';

  const outerAura = isError
    ? 'rgba(239, 68, 68, 0.36)'
    : isSpeaking
      ? 'rgba(45, 212, 191, 0.45)'
      : isListening
        ? 'rgba(16, 185, 129, 0.48)'
        : 'rgba(20, 184, 166, 0.34)';

  const primaryStroke = isError ? '#f87171' : '#2dd4bf';
  const secondaryStroke = isError ? '#ef4444' : '#22c55e';

  return (
    <div
      ref={orbRef}
      data-testid="omegax-ai-orb"
      data-orb-state={state}
      style={
        {
          '--orb-energy': 0,
        } as React.CSSProperties
      }
      className={`relative flex items-center justify-center select-none ${SIZE_CLASSES[size]}`}
    >
      {/* Ambient Neon Teal & Emerald Halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-8 rounded-full blur-2xl transition-transform duration-150"
        style={{
          background: `radial-gradient(circle, ${outerAura} 0%, rgba(34, 197, 94, 0.16) 52%, transparent 76%)`,
          transform: 'scale(calc(1 + var(--orb-energy, 0) * 0.24))',
        }}
      />

      {/* Active Listening / Speaking Ripple Rings */}
      {(isListening || isSpeaking) && (
        <>
          <span
            aria-hidden="true"
            className={`animate-orb-ripple pointer-events-none absolute -inset-3 rounded-full border ${
              isSpeaking ? 'border-teal-300/55' : 'border-emerald-400/55'
            }`}
          />
          <span
            aria-hidden="true"
            style={{ animationDelay: '700ms' }}
            className={`animate-orb-ripple pointer-events-none absolute -inset-6 rounded-full border ${
              isSpeaking ? 'border-emerald-300/35' : 'border-teal-300/30'
            }`}
          />
        </>
      )}

      {/* Tilted Outer Orbital Ring Ellipse */}
      <svg
        aria-hidden="true"
        viewBox="0 0 260 260"
        className={`pointer-events-none absolute -inset-[26%] h-[152%] w-[152%] ${
          isProcessing ? 'animate-pulse' : ''
        }`}
      >
        <defs>
          <linearGradient id="orbOrbitRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={primaryStroke} stopOpacity="0.15" />
            <stop offset="35%" stopColor={primaryStroke} stopOpacity="0.65" />
            <stop offset="68%" stopColor={secondaryStroke} stopOpacity="0.55" />
            <stop offset="100%" stopColor={primaryStroke} stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <ellipse
          cx="130"
          cy="130"
          rx="116"
          ry="44"
          transform="rotate(-17 130 130)"
          fill="none"
          stroke="url(#orbOrbitRing)"
          strokeWidth="1.25"
        />
      </svg>

      {/* Primary Dark Crystal Orb Sphere */}
      <div
        className={`relative h-full w-full overflow-hidden rounded-full border border-teal-200/35 shadow-[inset_0_2px_18px_rgba(255,255,255,0.28),inset_0_-14px_28px_rgba(16,185,129,0.28),0_0_46px_-8px_rgba(20,184,166,0.55)] transition-transform duration-150 ${
          isListening || isSpeaking ? '' : 'animate-orb-breathe'
        }`}
        style={{
          background: isError
            ? 'radial-gradient(circle at 32% 26%, rgba(254, 202, 202, 0.72) 0%, rgba(153, 27, 27, 0.78) 45%, rgba(12, 8, 10, 0.96) 100%)'
            : 'radial-gradient(circle at 32% 26%, rgba(167, 243, 208, 0.36) 0%, rgba(6, 52, 42, 0.85) 38%, rgba(2, 16, 13, 0.96) 72%, rgba(0, 6, 5, 1) 100%)',
          transform:
            isListening || isSpeaking
              ? 'scale(calc(1 + var(--orb-energy, 0) * 0.12))'
              : undefined,
        }}
      >
        {/* Top-left bright glass specular glint */}
        <div
          aria-hidden="true"
          className="absolute top-[11%] left-[18%] h-[22%] w-[28%] -rotate-24 rounded-full blur-[1px]"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(255, 255, 255, 0.82) 0%, rgba(167, 243, 208, 0.28) 55%, transparent 100%)',
          }}
        />

        {/* Swirling Luminous Crescent Inside Orb */}
        <svg
          viewBox="0 0 200 200"
          aria-hidden="true"
          className={`absolute inset-0 h-full w-full ${
            isProcessing ? 'animate-orb-spin-fast' : 'animate-orb-spin'
          }`}
          style={{ animationDuration: isProcessing ? '3s' : '18s' }}
        >
          <defs>
            <linearGradient id="orbCrescentGrad" x1="15%" y1="80%" x2="85%" y2="20%">
              <stop offset="0%" stopColor={isError ? '#fca5a5' : '#22d3ee'} />
              <stop offset="48%" stopColor={isError ? '#ef4444' : '#2dd4bf'} />
              <stop offset="100%" stopColor={isError ? '#b91c1c' : '#22c55e'} />
            </linearGradient>
          </defs>
          <path
            d="M 148 76 C 118 46, 54 62, 48 112 C 44 148, 86 172, 134 148 C 94 156, 68 134, 72 104 C 76 78, 114 66, 148 76 Z"
            fill="url(#orbCrescentGrad)"
            style={{ filter: 'drop-shadow(0 0 12px rgba(45, 212, 191, 0.85))' }}
          />
          <path
            d="M 62 128 C 86 164, 152 152, 158 106 C 142 132, 102 146, 62 128 Z"
            fill={isError ? '#f87171' : '#34d399'}
            opacity="0.72"
            style={{ filter: 'blur(3px)' }}
          />
        </svg>

        {/* Crisp Glowing 4-Point Star Flare */}
        <svg
          viewBox="0 0 64 64"
          aria-hidden="true"
          className="animate-star-twinkle absolute top-[28%] right-[16%] h-[34%] w-[34%]"
        >
          <path
            d="M32 4 L36.8 27.2 L60 32 L36.8 36.8 L32 60 L27.2 36.8 L4 32 L27.2 27.2 Z"
            fill="#ecfdf5"
            style={{
              filter: `drop-shadow(0 0 8px ${isError ? '#f87171' : '#2dd4bf'})`,
            }}
          />
        </svg>

        {/* Bottom Warm Lime-Emerald Rim Refraction */}
        <div
          aria-hidden="true"
          className="absolute inset-x-[20%] bottom-[4%] h-[16%] rounded-full opacity-75 blur-[3px]"
          style={{
            background: isError
              ? 'radial-gradient(ellipse at center, rgba(248, 113, 113, 0.65) 0%, transparent 75%)'
              : 'radial-gradient(ellipse at center, rgba(132, 204, 22, 0.65) 0%, transparent 75%)',
          }}
        />
      </div>
    </div>
  );
}
