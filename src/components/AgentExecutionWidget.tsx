import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AGENT_MODES } from '../engine/agentEngine';
import { AgentCompletionStatus, AgentTask } from '../engine/types';

interface AgentExecutionWidgetProps {
  task: AgentTask;
  onApproveTask?: (taskId: string) => Promise<void>;
  onCancelTask?: (taskId: string) => Promise<void>;
}

function resolveCompletionStatus(task: AgentTask): AgentCompletionStatus {
  if (task.verificationReport?.completionStatus) {
    return task.verificationReport.completionStatus;
  }
  if (task.status === 'awaiting_approval') return 'WAITING FOR USER APPROVAL';
  if (task.status === 'completed') return 'COMPLETED';
  if (task.steps.some((s) => s.status === 'completed')) return 'PARTIALLY COMPLETED';
  return 'FAILED';
}

export function AgentExecutionWidget({
  task,
  onApproveTask,
  onCancelTask,
}: AgentExecutionWidgetProps) {
  const [expanded, setExpanded] = useState(
    task.status === 'awaiting_approval' || (task.replanCount ?? 0) > 0 || task.status === 'failed'
  );
  const [busy, setBusy] = useState(false);

  const completionStatus = resolveCompletionStatus(task);
  const modeProfile = task.mode ? AGENT_MODES[task.mode] : AGENT_MODES.deep_agent;
  const totalSteps = Math.max(1, task.steps.length);
  const completedSteps = task.steps.filter((s) => s.status === 'completed').length;
  const progressPct = Math.round((completedSteps / totalSteps) * 100);

  const badgeStyle =
    completionStatus === 'COMPLETED'
      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
      : completionStatus === 'WAITING FOR USER APPROVAL'
        ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
        : completionStatus === 'PARTIALLY COMPLETED'
          ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
          : 'border-red-400/35 bg-red-500/15 text-red-200';

  const awaitingStep = task.steps.find((s) => s.status === 'awaiting_approval');

  return (
    <div
      data-testid="agent-execution-widget"
      className="glass-card mt-4 rounded-2xl border border-emerald-400/25 bg-[#07130E]/90 p-3.5 text-xs text-white/90"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
            <Bot className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-white">{modeProfile.label}</span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wide ${badgeStyle}`}
              >
                {completionStatus}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-white/55">
              {completedSteps}/{task.steps.length} verified steps ({progressPct}%)
              {(task.replanCount ?? 0) > 0 ? ` · ${task.replanCount} re-plan(s)` : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/75 hover:border-emerald-400/40 hover:text-white transition-colors"
        >
          <span>{expanded ? 'Hide Steps' : 'Inspect Execution'}</span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Progress Track */}
      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
        <div
          className={`h-full transition-all duration-300 ${
            completionStatus === 'FAILED'
              ? 'bg-red-400'
              : completionStatus === 'WAITING FOR USER APPROVAL' || completionStatus === 'PARTIALLY COMPLETED'
                ? 'bg-amber-400'
                : 'bg-emerald-400'
          }`}
          style={{ width: `${Math.max(8, progressPct)}%` }}
        />
      </div>

      {/* Approval Confirmation Gate */}
      {completionStatus === 'WAITING FOR USER APPROVAL' && awaitingStep && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-semibold text-amber-200">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>Confirmation Required: {awaitingStep.title}</span>
            </div>
            <p className="mt-0.5 text-[11px] text-amber-100/75">
              Tool: <span className="font-mono">{awaitingStep.tool}</span> — Execution paused until you confirm.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {onApproveTask && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onApproveTask(task.id);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="rounded-xl bg-emerald-500 px-3 py-1.5 text-[11px] font-semibold text-[#04120C] hover:bg-emerald-400 disabled:opacity-40 transition-colors"
              >
                {busy ? 'Resuming...' : 'Approve & Continue'}
              </button>
            )}
            {onCancelTask && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onCancelTask(task.id);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="rounded-xl border border-white/[0.15] bg-black/40 px-3 py-1.5 text-[11px] font-medium text-white/80 hover:border-red-400/40 hover:text-red-200 disabled:opacity-40 transition-colors"
              >
                Reject &amp; Stop
              </button>
            )}
          </div>
        </div>
      )}

      {/* Expanded Steps & Self-Verification Report */}
      {expanded && (
        <div className="mt-3 space-y-2.5 border-t border-white/[0.08] pt-3">
          <div className="space-y-1.5">
            {task.steps.map((st) => (
              <div
                key={st.id}
                className="rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {st.status === 'completed' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : st.status === 'failed' ? (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                    ) : st.status === 'awaiting_approval' ? (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 shrink-0 text-white/50" />
                    )}
                    <span className="font-medium text-white">{st.title}</span>
                    <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                      {st.tool}
                    </span>
                    {st.recoveredFromError && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                        <RefreshCw className="h-2.5 w-2.5" /> Recovered
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-white/45 tabular-nums">
                    {st.status}
                    {typeof st.durationMs === 'number' ? ` · ${st.durationMs}ms` : ''}
                  </span>
                </div>
                {st.output && (
                  <p className="mt-1 line-clamp-2 text-[11px] text-white/70">{st.output}</p>
                )}
                {st.error && (
                  <p className="mt-1 text-[11px] text-red-300/90">{st.error}</p>
                )}
              </div>
            ))}
          </div>

          {task.replanNotes && task.replanNotes.length > 0 && (
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-2.5 text-[11px] text-amber-100">
              <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Dynamic Re-Planning Log</span>
              </div>
              <ul className="mt-1 space-y-0.5 text-amber-100/80">
                {task.replanNotes.map((note, idx) => (
                  <li key={idx}>• {note}</li>
                ))}
              </ul>
            </div>
          )}

          {task.verificationReport?.checks && task.verificationReport.checks.length > 0 && (
            <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-2.5 text-[11px]">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Self-Verification Report: {completionStatus}</span>
              </div>
              <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
                {task.verificationReport.checks.map((chk) => (
                  <div key={chk.name} className="flex items-start gap-1.5 text-white/75">
                    <span className={chk.passed ? 'text-emerald-400' : 'text-amber-300'}>
                      {chk.passed ? '✓' : '•'}
                    </span>
                    <span>
                      <strong className="text-white/90">{chk.name}:</strong> {chk.detail}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
