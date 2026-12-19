import React from 'react';

interface GlassBackdropProps {
  variant?: 'welcome' | 'workspace' | 'voice';
}

export function GlassBackdrop({ variant = 'workspace' }: GlassBackdropProps) {
  const waveIntensity =
    variant === 'welcome' ? 'opacity-90' : variant === 'voice' ? 'opacity-95' : 'opacity-75';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden bg-[#000000]"
    >
      {/* Pure Black Base with Deep Emerald/Teal Upper Halo */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(95% 55% at 50% 24%, rgba(16, 185, 129, 0.16) 0%, rgba(6, 78, 59, 0.12) 38%, rgba(0, 0, 0, 0.98) 80%)',
        }}
      />

      {/* Animated Upper Neon Green & Teal Luminous Light Waves */}
      <svg
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
        className={`animate-wave-drift absolute top-[18%] -left-[6%] h-[340px] w-[112%] ${waveIntensity}`}
      >
        <defs>
          <linearGradient id="omegaxTopWave1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#84cc16" stopOpacity="0.1" />
            <stop offset="28%" stopColor="#22c55e" stopOpacity="0.65" />
            <stop offset="52%" stopColor="#14b8a6" stopOpacity="0.82" />
            <stop offset="76%" stopColor="#2dd4bf" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="omegaxTopWave2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#22c55e" stopOpacity="0.05" />
            <stop offset="35%" stopColor="#34d399" stopOpacity="0.45" />
            <stop offset="65%" stopColor="#06b6d4" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.05" />
          </linearGradient>
        </defs>
        <path
          d="M-60,150 C240,290 480,70 760,210 C1040,350 1240,95 1500,195"
          fill="none"
          stroke="url(#omegaxTopWave1)"
          strokeWidth="3.2"
          style={{ filter: 'drop-shadow(0 0 12px rgba(45, 212, 191, 0.55))' }}
        />
        <path
          d="M-60,220 C220,105 520,315 790,185 C1060,55 1270,275 1500,140"
          fill="none"
          stroke="url(#omegaxTopWave2)"
          strokeWidth="2.2"
          style={{ filter: 'drop-shadow(0 0 10px rgba(16, 185, 129, 0.45))' }}
        />
      </svg>

      {/* Soft Upper Neon Teal Glow Core Behind Orb */}
      <div
        className="absolute top-[16%] left-1/2 h-[22rem] w-[36rem] -translate-x-1/2 rounded-full blur-[110px] opacity-45"
        style={{
          background:
            'radial-gradient(circle, rgba(45, 212, 191, 0.25) 0%, rgba(16, 185, 129, 0.14) 50%, transparent 75%)',
        }}
      />

      {/* Animated Lower Emerald & Warm Gold Light Ribbon Above Composer */}
      <svg
        viewBox="0 0 1440 260"
        preserveAspectRatio="none"
        className={`animate-wave-drift-reverse absolute bottom-[72px] -left-[6%] h-[210px] w-[112%] ${waveIntensity}`}
      >
        <defs>
          <linearGradient id="omegaxBottomWave" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.55" />
            <stop offset="28%" stopColor="#84cc16" stopOpacity="0.6" />
            <stop offset="52%" stopColor="#14b8a6" stopOpacity="0.72" />
            <stop offset="76%" stopColor="#eab308" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.45" />
          </linearGradient>
        </defs>
        <path
          d="M-40,145 C260,40 520,210 810,120 C1100,30 1280,190 1480,105"
          fill="none"
          stroke="url(#omegaxBottomWave)"
          strokeWidth="2.8"
          style={{ filter: 'drop-shadow(0 0 12px rgba(245, 158, 11, 0.45))' }}
        />
        <path
          d="M-40,175 C280,215 580,55 860,155 C1120,240 1300,70 1480,155"
          fill="none"
          stroke="url(#omegaxBottomWave)"
          strokeWidth="1.8"
          opacity="0.7"
        />
      </svg>

      {/* Bottom Warm Amber-Emerald Radial Reflection */}
      <div
        className="absolute -bottom-28 left-1/2 h-[18rem] w-[46rem] -translate-x-1/2 rounded-full blur-[110px] opacity-55"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(20, 184, 166, 0.24) 0%, rgba(245, 158, 11, 0.16) 48%, transparent 78%)',
        }}
      />
    </div>
  );
}
