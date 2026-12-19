import React, { useState } from 'react';
import {
  Bot,
  Check,
  Scale,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DecisionAnalysisRecord } from '../engine/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DecisionStudioProps {
  decisions: DecisionAnalysisRecord[];
  onRefreshState: () => Promise<void>;
  onOpenAgentsTab: () => void;
}

export function DecisionStudio({
  decisions,
  onRefreshState,
  onOpenAgentsTab,
}: DecisionStudioProps) {
  const [question, setQuestion] = useState('');
  const [selectedId, setSelectedId] = useState<string>(decisions[0]?.id ?? '');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [chosenOptionId, setChosenOptionId] = useState('');
  const [actualOutcome, setActualOutcome] = useState('');
  const [assumptionAccuracy, setAssumptionAccuracy] = useState<'accurate' | 'partially_accurate' | 'missed'>('accurate');
  const [lessonsLearned, setLessonsLearned] = useState('');

  const activeDecision = decisions.find((d) => d.id === selectedId) ?? decisions[0] ?? null;

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || analyzing) return;
    setAnalyzing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/decisions/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: question.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Decision analysis failed.');
      setSelectedId(data.id);
      setQuestion('');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleWeightChange = async (criterionId: string, weight: number) => {
    if (!activeDecision) return;
    const nextCriteria = activeDecision.criteria.map((c) =>
      c.id === criterionId ? { ...c, weight } : c
    );
    const res = await fetch(`/api/decisions/${activeDecision.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ criteria: nextCriteria }),
    });
    if (res.ok) await onRefreshState();
  };

  const handleSaveMemory = async () => {
    if (!activeDecision) return;
    const res = await fetch(`/api/decisions/${activeDecision.id}/save-memory`, { method: 'POST' });
    if (res.ok) {
      setNotice('Saved decision summary to Decision Memory.');
      await onRefreshState();
    }
  };

  const handleCreateAgentPlan = async () => {
    if (!activeDecision) return;
    setError(null);
    const res = await fetch(`/api/decisions/${activeDecision.id}/create-agent-plan`, {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not create agent plan.');
      return;
    }
    setNotice('Created confirmation-gated Agent execution plan from this decision.');
    await onRefreshState();
    onOpenAgentsTab();
  };

  const handleRecordOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDecision || !actualOutcome.trim()) return;
    const optId = chosenOptionId || activeDecision.recommendedOptionId || activeDecision.options[0]?.id;
    const res = await fetch(`/api/decisions/${activeDecision.id}/outcome`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chosenOptionId: optId,
        actualOutcome: actualOutcome.trim(),
        assumptionAccuracy,
        lessonsLearned: lessonsLearned.trim(),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotice(data.calibrationSummary);
      setActualOutcome('');
      setLessonsLearned('');
      await onRefreshState();
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/decisions/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (selectedId === id) setSelectedId('');
      await onRefreshState();
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">
            Evidence-Based Decision Intelligence Lab V11
          </h2>
          <p className="mt-1 text-sm text-white/60">
            Interactive multi-criteria decision matrix, Facts vs Assumptions separation, contradiction detection, Best/Expected/Worst scenarios, outcome tracking, and confirmation-gated Agent conversion.
          </p>
        </div>

        <form onSubmit={handleAnalyze} className="glass-card flex flex-col gap-2 rounded-2xl p-4 sm:flex-row">
          <label htmlFor="decision-question" className="sr-only">
            Decision question
          </label>
          <input
            id="decision-question"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder='Describe a decision (e.g., "Should our Android app use Room local cache + Postgres sync vs Firebase Firestore?")'
            className="glass-input flex-1 rounded-xl px-4 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={!question.trim() || analyzing}
            className="glass-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Scale className="h-3.5 w-3.5" />
            <span>{analyzing ? 'Evaluating Options...' : 'Analyze Decision'}</span>
          </button>
        </form>

        {error && (
          <div className="rounded-xl border border-red-400/35 bg-red-950/45 px-4 py-3 text-sm text-red-100">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-3 text-xs text-emerald-100">
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <aside className="space-y-3 lg:col-span-3">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-emerald-200/65">
              Decision Analyses ({decisions.length})
            </h3>
            {decisions.length === 0 ? (
              <div className="glass-card rounded-2xl p-5 text-xs text-white/55">
                Submit a strategic, technical, financial, or career trade-off above to build an interactive decision matrix.
              </div>
            ) : (
              <div className="glass-card divide-y divide-white/[0.07] rounded-2xl">
                {decisions.map((d) => (
                  <div
                    key={d.id}
                    className={`flex items-start justify-between gap-2 p-3 transition-colors ${
                      activeDecision?.id === d.id ? 'bg-emerald-500/15' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <button type="button" onClick={() => setSelectedId(d.id)} className="min-w-0 flex-1 text-left">
                      <div className="truncate text-xs font-semibold text-white">{d.title}</div>
                      <div className="mt-0.5 text-[11px] text-white/55">
                        {d.options.length} options · {d.outcomes.length} outcome(s)
                      </div>
                    </button>
                    <button type="button" onClick={() => void handleDelete(d.id)} aria-label="Delete decision" className="text-white/45 hover:text-red-400">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>

          <div className="space-y-5 lg:col-span-9">
            {activeDecision && (
              <>
                <section className="glass-card space-y-3 rounded-2xl p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-white">
                        {activeDecision.title}
                      </h3>
                      <p className="mt-1 text-xs text-white/65">
                        <strong className="text-emerald-300">Objective:</strong> {activeDecision.objective}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={Boolean(activeDecision.savedToMemoryId)}
                        onClick={() => void handleSaveMemory()}
                        className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                      >
                        {activeDecision.savedToMemoryId ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Save className="h-3.5 w-3.5 text-emerald-300" />}
                        <span>{activeDecision.savedToMemoryId ? 'Saved to Memory' : 'Save Decision'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCreateAgentPlan()}
                        className="glass-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                      >
                        <Bot className="h-3.5 w-3.5" />
                        <span>Convert to Agent Plan</span>
                      </button>
                    </div>
                  </div>

                  {activeDecision.contradictionFlags.length > 0 && (
                    <div className="rounded-lg border border-amber-400/35 bg-amber-500/15 p-3 text-xs text-amber-100">
                      <strong>Contradiction / Constraint Alert:</strong> {activeDecision.contradictionFlags.join(' ')}
                    </div>
                  )}

                  <div className="glass-subcard rounded-xl p-3">
                    <div className="mb-2 text-xs font-semibold text-emerald-200/85">
                      Interactive Priority Weights (adjust sliders to recompute rankings live)
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                      {activeDecision.criteria.map((c) => (
                        <label key={c.id} className="block text-xs text-white/80">
                          <div className="flex justify-between font-medium">
                            <span className="truncate">{c.name}</span>
                            <span className="font-mono text-emerald-300 tabular-nums">{c.weight}/10</span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={10}
                            value={c.weight}
                            onChange={(e) => void handleWeightChange(c.id, Number(e.target.value))}
                            className="mt-1 w-full accent-emerald-400"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="glass-subcard overflow-x-auto rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/[0.08] bg-white/[0.04] font-semibold text-white/80">
                        <tr>
                          <th className="px-3 py-2">Option</th>
                          <th className="px-3 py-2">Weighted Fit</th>
                          <th className="px-3 py-2">Estimated Cost</th>
                          <th className="px-3 py-2">Strengths &amp; Limitations</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {[...activeDecision.options]
                          .sort((a, b) => (b.weightedScore ?? 0) - (a.weightedScore ?? 0))
                          .map((opt) => {
                            const isTop = opt.id === activeDecision.recommendedOptionId;
                            return (
                              <tr key={opt.id} className={isTop ? 'bg-emerald-500/12' : ''}>
                                <td className="px-3 py-2.5 align-top">
                                  <div className="font-semibold text-white">
                                    {opt.name} {isTop ? ' (Top Ranked)' : ''}
                                  </div>
                                  <div className="mt-0.5 text-white/60">{opt.description}</div>
                                </td>
                                <td className="px-3 py-2.5 align-top font-mono text-sm font-semibold tabular-nums text-emerald-300">
                                  {opt.weightedScore ?? 0}/100
                                </td>
                                <td className="px-3 py-2.5 align-top text-white/75">
                                  {opt.estimatedCost}
                                </td>
                                <td className="px-3 py-2.5 align-top space-y-1 text-white/75">
                                  <div><strong className="text-emerald-300">Pros:</strong> {opt.pros.join('; ')}</div>
                                  <div><strong className="text-amber-300">Cons:</strong> {opt.cons.join('; ')}</div>
                                  {opt.limitations.length > 0 && (
                                    <div className="text-white/55"><strong>Limits:</strong> {opt.limitations.join('; ')}</div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="glass-card rounded-2xl p-4 text-xs">
                    <div className="font-semibold text-emerald-300">Verified Facts &amp; Constraints</div>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-white/70">
                      {activeDecision.facts.map((f, i) => <li key={i}>{f}</li>)}
                    </ul>
                  </div>
                  <div className="glass-card rounded-2xl p-4 text-xs">
                    <div className="font-semibold text-amber-300">Assumptions &amp; Uncertainties</div>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-white/70">
                      {activeDecision.assumptions.map((a, i) => <li key={`a-${i}`}>[Assumption] {a}</li>)}
                      {activeDecision.uncertainties.map((u, i) => <li key={`u-${i}`}>[Uncertain] {u}</li>)}
                      {activeDecision.missingInformation.map((m, i) => <li key={`m-${i}`}>[Missing] {m}</li>)}
                    </ul>
                  </div>
                </section>

                <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {activeDecision.scenarios.map((sc) => (
                    <div key={sc.caseType} className="glass-card rounded-2xl p-4 text-xs">
                      <div className="font-display font-semibold uppercase text-emerald-200">
                        {sc.caseType} Case
                      </div>
                      <p className="mt-1.5 text-white/80">{sc.summary}</p>
                      <div className="mt-2 text-[11px] text-white/50">{sc.likelihoodNote}</div>
                    </div>
                  ))}
                </section>

                <section className="glass-card space-y-4 rounded-2xl p-5">
                  {activeDecision.explanationMarkdown && (
                    <div>
                      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                        <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                        <span>Reasoning Trade-offs &amp; Recommendation</span>
                      </div>
                      <MarkdownRenderer content={activeDecision.explanationMarkdown} />
                    </div>
                  )}

                  <form onSubmit={handleRecordOutcome} className="space-y-2 border-t border-white/[0.08] pt-4">
                    <div className="text-xs font-semibold text-white">
                      Outcome Tracker &amp; Assumption Calibration
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <select
                        aria-label="Chosen option"
                        value={chosenOptionId || activeDecision.recommendedOptionId}
                        onChange={(e) => setChosenOptionId(e.target.value)}
                        className="glass-input rounded-lg px-3 py-1.5 text-xs"
                      >
                        {activeDecision.options.map((o) => (
                          <option key={o.id} value={o.id}>{o.name}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Assumption accuracy"
                        value={assumptionAccuracy}
                        onChange={(e) => setAssumptionAccuracy(e.target.value as 'accurate' | 'partially_accurate' | 'missed')}
                        className="glass-input rounded-lg px-3 py-1.5 text-xs"
                      >
                        <option value="accurate">Assumptions Held Accurate</option>
                        <option value="partially_accurate">Partially Accurate</option>
                        <option value="missed">Key Assumption Missed</option>
                      </select>
                      <input
                        type="text"
                        value={lessonsLearned}
                        onChange={(e) => setLessonsLearned(e.target.value)}
                        placeholder="Lesson learned (optional)"
                        className="glass-input rounded-lg px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={actualOutcome}
                        onChange={(e) => setActualOutcome(e.target.value)}
                        placeholder="Record observed real-world outcome..."
                        className="glass-input flex-1 rounded-lg px-3 py-1.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={!actualOutcome.trim()}
                        className="glass-btn-primary rounded-lg px-3.5 py-1.5 text-xs font-medium disabled:opacity-40"
                      >
                        Log Outcome
                      </button>
                    </div>
                  </form>
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
