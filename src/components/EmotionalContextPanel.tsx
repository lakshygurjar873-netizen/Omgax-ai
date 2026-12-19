import React, { useMemo } from 'react';
import { Heart, Activity, ShieldCheck, Sparkles, RefreshCcw, Smile, MessageSquareText } from 'lucide-react';
import { OmegaxPersistentState } from '../engine/types';
import { computeEmotionalContextSummary } from '../engine/emotionalIntelligence';

interface EmotionalContextPanelProps {
  state: OmegaxPersistentState;
  onRefreshState: () => Promise<void>;
}

export function EmotionalContextPanel({ state, onRefreshState }: EmotionalContextPanelProps) {
  const [refreshing, setRefreshing] = React.useState(false);
  const [sessionCutoffIso, setSessionCutoffIso] = React.useState<string | null>(null);

  const summary = useMemo(() => {
    const sessions = state.sessions ?? [];
    const userMessages = sessions
      .flatMap((s) => s.messages)
      .filter((m) => m.role === 'user')
      .filter((m) => {
        if (!sessionCutoffIso) return true;
        return (m.createdAt || '') > sessionCutoffIso;
      })
      .map((m) => ({ content: m.content, createdAt: m.createdAt }));

    return computeEmotionalContextSummary(userMessages);
  }, [state.sessions, sessionCutoffIso]);

  const handleResetViewContext = () => {
    // Non-destructive reset of temporary emotional inspection window (NEVER wipes long-term user memories)
    setSessionCutoffIso(new Date().toISOString());
  };

  const handleRefreshAnalysis = async () => {
    setRefreshing(true);
    try {
      setSessionCutoffIso(null);
      await onRefreshState();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-white tracking-tight flex items-center gap-2">
            <Heart className="h-5 w-5 text-teal-400" />
            <span>Emotional Intelligence &amp; Tone Metrics</span>
          </h2>
          <p className="text-xs text-white/60">
            Live mood &amp; tone breakdown computed directly from your actual conversation turns (never stored as permanent labels).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefreshAnalysis()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <RefreshCcw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleResetViewContext}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/30 bg-teal-500/10 px-3 py-2 text-xs font-medium text-teal-200 hover:bg-teal-500/20 hover:text-white transition-colors"
          >
            <span>Reset Temp Window</span>
          </button>
        </div>
      </div>

      {sessionCutoffIso && (
        <div className="rounded-xl border border-teal-400/25 bg-teal-950/25 px-4 py-2.5 text-xs text-teal-200">
          Temporary inspection window reset (your saved conversations and long-term memories are untouched). Click <strong>Refresh</strong> to re-analyze full session history.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="glass-panel rounded-2xl p-4 border border-white/[0.08]">
          <div className="flex items-center justify-between text-xs text-white/60 mb-2">
            <span>Analyzed User Turns</span>
            <Activity className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="font-display text-2xl font-bold text-white tabular-nums">{summary.totalAnalyzedTurns}</div>
          <div className="mt-1 text-[11px] text-emerald-300/80">
            {summary.hasData ? 'Computed from actual messages' : 'Waiting for conversation turns'}
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 border border-white/[0.08]">
          <div className="flex items-center justify-between text-xs text-white/60 mb-2">
            <span>Primary Active Signal</span>
            <Smile className="h-4 w-4 text-teal-400" />
          </div>
          <div className="font-display text-2xl font-bold text-white capitalize">
            {summary.primaryActiveMood ? summary.primaryActiveMood.replace(/_/g, ' ') : 'No Data Yet'}
          </div>
          <div className="mt-1 text-[11px] text-white/50">
            {summary.primaryActiveMode
              ? `Mode: ${summary.primaryActiveMode.replace(/_/g, ' ')} (temporary)`
              : 'Temporary context expires automatically'}
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 border border-white/[0.08]">
          <div className="flex items-center justify-between text-xs text-white/60 mb-2">
            <span>Privacy Compliance</span>
            <ShieldCheck className="h-4 w-4 text-teal-400" />
          </div>
          <div className="font-display text-2xl font-bold text-white">Strict Zero-Label</div>
          <div className="mt-1 text-[11px] text-teal-300/80">No permanent psychological profiling</div>
        </div>
      </div>

      {!summary.hasData ? (
        <div className="glass-panel rounded-2xl p-6 border border-white/[0.08] text-center">
          <MessageSquareText className="h-6 w-6 text-white/40 mx-auto mb-2" />
          <p className="text-sm font-medium text-white/85">No conversation turns in this inspection window</p>
          <p className="text-xs text-white/55 mt-1">
            Send a message in chat to see real detected emotional signals and adaptive tone breakdowns. No placeholder metrics are displayed.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="glass-panel rounded-2xl p-5 border border-white/[0.08]">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-teal-400" />
                <span>Detected Mood Frequencies</span>
              </h3>
              <div className="space-y-3">
                {summary.moodDistribution.slice(0, 6).map((item) => (
                  <div key={item.emotion} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80 capitalize">{item.emotion.replace(/_/g, ' ')}</span>
                      <span className="font-mono text-white/60 tabular-nums">
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full bg-gradient-to-r from-teal-500 to-emerald-400 rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(4, item.percentage)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5 border border-white/[0.08]">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Activity className="h-4 w-4 text-teal-400" />
                <span>Adaptive Response Tones</span>
              </h3>
              <div className="space-y-3">
                {summary.toneDistribution.slice(0, 6).map((item) => (
                  <div key={item.tone} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80 capitalize">{item.tone.replace(/_/g, ' ')}</span>
                      <span className="font-mono text-white/60 tabular-nums">
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(4, item.percentage)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5 border border-white/[0.08]">
            <h3 className="text-sm font-semibold text-white mb-3">Recent Analyzed Signals</h3>
            <div className="space-y-2">
              {summary.recentSignals.map((sig, idx) => (
                <div
                  key={`${sig.primaryEmotion}-${idx}`}
                  className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs"
                >
                  <span className="text-white/80 truncate pr-2">&ldquo;{sig.textPreview}&rdquo;</span>
                  <div className="flex items-center gap-2 shrink-0 text-[11px]">
                    <span className="text-teal-300 capitalize">{sig.primaryEmotion}</span>
                    <span className="text-white/30">·</span>
                    <span className="text-emerald-300/90 capitalize">{sig.recommendedTone.replace(/_/g, ' ')}</span>
                    <span className="text-white/30">·</span>
                    <span className="text-white/60 capitalize">{sig.conversationMode.replace(/_/g, ' ')}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      <div className="glass-panel rounded-2xl p-5 border border-white/[0.08]">
        <h3 className="text-sm font-semibold text-white mb-2">Privacy &amp; Data Handling Policy</h3>
        <p className="text-xs text-white/70 leading-relaxed">
          OMEGAX computes temporary emotional signals locally on demand solely to adapt its empathetic response tone and conversation style in real time. No permanent emotional labels, psychological profiles, or mental health diagnoses are ever stored or transmitted. Resetting the inspection window never deletes your saved conversations or memories.
        </p>
      </div>
    </div>
  );
}

