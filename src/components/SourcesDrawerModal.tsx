import React, { useEffect, useState } from 'react';
import { Calendar, Check, Copy, ExternalLink, Eye, Globe, X } from 'lucide-react';
import { GroundingSource } from '../engine/types';

interface SourcesDrawerModalProps {
  open: boolean;
  sources: GroundingSource[];
  onClose: () => void;
}

export function SourcesDrawerModal({ open, sources, onClose }: SourcesDrawerModalProps) {
  const [revealedUrls, setRevealedUrls] = useState<Record<string, boolean>>({});
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Researched Sources"
      className="fixed inset-0 z-[65] flex justify-end bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-emerald-400/20 bg-[#040907]/98 text-white shadow-[-20px_0_60px_-15px_rgba(0,0,0,0.95)] backdrop-blur-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-teal-400/30 bg-emerald-500/12 text-teal-300">
              <Globe className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-semibold text-white">
                Researched Sources
              </h2>
              <p className="text-[11px] text-white/55">
                {sources.length} source{sources.length === 1 ? '' : 's'} checked in-app
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sources panel"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-white/60 hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {sources.map((src, idx) => {
            const key = `${src.url}-${idx}`;
            const isUrlShown = Boolean(revealedUrls[key]);
            const publisherName = src.publisher || src.domain || 'Web Source';
            return (
              <div
                key={key}
                className="glass-card rounded-2xl border border-white/[0.09] p-4 transition-colors hover:border-teal-400/30"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-emerald-300">{publisherName}</span>
                  <span className="inline-flex items-center gap-1 text-white/55">
                    <Calendar className="h-3 w-3" />
                    <span>{src.publishedAt ? src.publishedAt : 'Date not listed'}</span>
                  </span>
                </div>

                <h3 className="mt-1.5 text-sm font-medium leading-snug text-white">
                  {src.title}
                </h3>

                {src.snippet && (
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-white/70">
                    {src.snippet}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedUrls((prev) => ({ ...prev, [key]: !prev[key] }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:border-teal-400/40 hover:text-white"
                  >
                    <Eye className="h-3 w-3 text-teal-300" />
                    <span>{isUrlShown ? 'Hide URL' : 'Inspect URL'}</span>
                  </button>
                </div>

                {isUrlShown && (
                  <div className="mt-2.5 rounded-xl border border-white/[0.08] bg-black/50 p-2.5">
                    <div className="break-all font-mono text-[11px] text-white/75">
                      {src.url}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(src.url);
                            setCopiedUrl(src.url);
                            setTimeout(() => setCopiedUrl((c) => (c === src.url ? null : c)), 1800);
                          } catch {
                            // Ignore clipboard restriction
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] px-2 py-1 text-[11px] text-white/80 hover:bg-white/[0.08]"
                      >
                        {copiedUrl === src.url ? (
                          <Check className="h-3 w-3 text-emerald-300" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedUrl === src.url ? 'Copied' : 'Copy URL'}</span>
                      </button>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-400/30 bg-emerald-500/12 px-2 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Open Link</span>
                      </a>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
