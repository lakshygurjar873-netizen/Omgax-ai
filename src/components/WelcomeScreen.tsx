import React from 'react';
import { ArrowRight } from 'lucide-react';
import { AiOrb } from './AiOrb';
import { GlassBackdrop } from './GlassBackdrop';
import { OmegaxBrandMark } from './OmegaxBrandMark';

interface WelcomeScreenProps {
  onGetStarted: () => void;
}

export function WelcomeScreen({ onGetStarted }: WelcomeScreenProps) {
  return (
    <div
      data-testid="welcome-screen"
      className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-x-hidden bg-[#040706] text-[#F4F7F5] pt-safe pb-safe"
    >
      <GlassBackdrop variant="welcome" />

      {/* Top Brand Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5 sm:px-10">
        <div className="flex items-center gap-2.5">
          <OmegaxBrandMark size={26} />
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            OMEGAX
          </span>
        </div>
      </header>

      {/* Center Onboarding Glass Stage */}
      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-5 py-8 sm:px-8">
        <div className="glass-panel animate-screen-enter relative flex w-full flex-col items-center overflow-hidden rounded-[2rem] px-6 py-10 text-center sm:px-12 sm:py-14">
          {/* Subtle top glass sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/45 to-transparent"
          />

          {/* Central Glowing Animated AI Orb */}
          <div className="mb-8 sm:mb-10">
            <AiOrb state="welcome" size="lg" />
          </div>

          <h1 className="max-w-xl font-display text-3xl font-semibold tracking-tight text-white [text-wrap:balance] sm:text-5xl sm:leading-[1.12]">
            Your Intelligent AI Assistant
          </h1>

          <p className="mt-4 max-w-md text-base font-normal leading-relaxed text-emerald-100/75 sm:text-lg">
            One Intelligence. Endless Possibilities.
          </p>

          <div className="mt-9 flex w-full max-w-xs flex-col items-center gap-3">
            <button
              type="button"
              onClick={onGetStarted}
              className="group inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-2xl border border-emerald-300/35 bg-gradient-to-r from-emerald-500/90 via-emerald-600/90 to-amber-500/80 px-7 py-3.5 text-sm font-semibold text-white shadow-[0_12px_34px_-10px_rgba(16,185,129,0.65)] transition-all duration-200 hover:scale-[1.015] hover:border-emerald-200/60 hover:shadow-[0_16px_42px_-10px_rgba(245,158,11,0.45)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              <span>Get Started</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>
        </div>
      </main>

      {/* Quiet bottom ambient breathing space */}
      <footer className="relative z-10 mx-auto w-full max-w-5xl px-6 py-4 text-center text-xs text-white/45 sm:px-10">
        English · हिंदी · Hinglish · Voice &amp; Vision Ready
      </footer>
    </div>
  );
}
