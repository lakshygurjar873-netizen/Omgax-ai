import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  Check,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Globe,
  Image as ImageIcon,
  Layers,
  MapPin,
  MessageSquare,
  Newspaper,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  buildBraveSearchUrl,
  buildGoogleHomeUrl,
  buildGoogleMapsSearchUrl,
  buildGoogleSearchUrl,
  buildPerplexitySearchUrl,
} from '../engine/externalSearchEngines';
import {
  ConflictingClaimDetail,
  CrossWebsiteComparisonResult,
  ExecutiveResearchSummary,
  NewsIntelligenceItem,
  PermissionSettings,
  ResearchFollowUpQuestion,
  ResearchMode,
  ResearchRecord,
} from '../engine/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ResearchPanelProps {
  permissions: PermissionSettings;
  researchHistory: ResearchRecord[];
  onRefreshState: () => Promise<void>;
}

type ResearchTab = 'deep_research' | 'cross_compare' | 'news_intel' | 'history_archive';

const MODES: Array<{ id: 'auto' | ResearchMode; label: string }> = [
  { id: 'auto', label: 'Auto Mode' },
  { id: 'quick', label: 'Quick Fact' },
  { id: 'standard', label: 'Standard' },
  { id: 'deep', label: 'Deep Synthesis' },
  { id: 'academic', label: 'Academic' },
  { id: 'technology', label: 'Technology' },
  { id: 'news', label: 'News Verification' },
  { id: 'comparative', label: 'Comparative' },
];

export function ResearchPanel({
  permissions,
  researchHistory,
  onRefreshState,
}: ResearchPanelProps) {
  const [activeTab, setActiveTab] = useState<ResearchTab>('deep_research');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'auto' | ResearchMode>('auto');
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  // Cross-Website Compare State
  const [compareQuery, setCompareQuery] = useState('');
  const [comparing, setComparing] = useState(false);
  const [comparisonResult, setComparisonResult] = useState<CrossWebsiteComparisonResult | null>(null);
  const [comparisonConflicts, setComparisonConflicts] = useState<ConflictingClaimDetail[]>([]);

  // News Intelligence State
  const [newsCategory, setNewsCategory] = useState<string>('all');
  const [newsFilter, setNewsFilter] = useState('');
  const [newsItems, setNewsItems] = useState<NewsIntelligenceItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);

  // History & Follow-up State
  const [historySearch, setHistorySearch] = useState('');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(
    researchHistory[0]?.id || null
  );
  const [followUpQuestion, setFollowUpQuestion] = useState('');
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const isSafeHttp = (url?: string) => Boolean(url && /^https?:\/\//i.test(url.trim()));

  // Auto-select latest research brief
  useEffect(() => {
    if (researchHistory.length > 0 && !selectedRecordId) {
      setSelectedRecordId(researchHistory[0].id);
    }
  }, [researchHistory, selectedRecordId]);

  // Load News Intelligence when tab opens
  useEffect(() => {
    if (activeTab === 'news_intel') {
      fetchNews(newsCategory, newsFilter);
    }
  }, [activeTab, newsCategory]);

  const fetchNews = async (cat: string, searchQ: string) => {
    setNewsLoading(true);
    try {
      const params = new URLSearchParams();
      if (cat && cat !== 'all') params.set('category', cat);
      if (searchQ.trim()) params.set('query', searchQ.trim());
      const res = await fetch(`/api/research/news-intelligence?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setNewsItems(Array.isArray(data) ? data : []);
      }
    } catch {
      // fallback
    } finally {
      setNewsLoading(false);
    }
  };

  const handleResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/research/multi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim(), mode }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Deep research request failed');
      setQuery('');
      await onRefreshState();
      setSelectedRecordId(data.id);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setError('Research request cancelled by user.');
      } else {
        setError(err instanceof Error ? err.message : 'Research request failed');
      }
    } finally {
      abortRef.current = null;
      setLoading(false);
    }
  };

  const handleRunComparison = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compareQuery.trim() || comparing) return;
    setComparing(true);
    setError(null);
    try {
      const res = await fetch('/api/research/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: compareQuery.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Comparison failed.');
      setComparisonResult(data.comparison);
      setComparisonConflicts(data.conflicts || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  const handleSaveToMemory = async (record: ResearchRecord) => {
    setSavingId(record.id);
    setError(null);
    try {
      const res = await fetch(`/api/research/${record.id}/save-memory`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save research summary to memory');
      setSavedIds((prev) => ({ ...prev, [record.id]: true }));
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save research summary');
    } finally {
      setSavingId(null);
    }
  };

  const handleExportPdf = async (recordId: string) => {
    setExportingPdfId(recordId);
    try {
      const res = await fetch(`/api/research/${recordId}/export-pdf?json=true`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PDF generation failed');

      // Decode base64 and trigger download
      const byteCharacters = atob(data.base64);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = data.fileName || `OMEGAX_Research_${recordId}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export PDF');
    } finally {
      setExportingPdfId(null);
    }
  };

  const handleFollowUpSubmit = async (recordId: string) => {
    if (!followUpQuestion.trim() || followUpLoading) return;
    setFollowUpLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/research/${recordId}/follow-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: followUpQuestion.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Follow-up query failed');
      setFollowUpQuestion('');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Follow-up query failed');
    } finally {
      setFollowUpLoading(false);
    }
  };

  const handleGenerateSummary = async (recordId: string) => {
    try {
      const res = await fetch(`/api/research/${recordId}/summarize`, { method: 'POST' });
      if (res.ok) {
        await onRefreshState();
      }
    } catch {
      // ignore
    }
  };

  const selectedRecord = researchHistory.find((r) => r.id === selectedRecordId) || researchHistory[0];

  const filteredHistory = researchHistory.filter((r) => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return r.query.toLowerCase().includes(q) || r.report.toLowerCase().includes(q);
  });

  return (
    <div className="h-full overflow-y-auto px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header with Title and Mode Tabs */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A2E26] pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Globe className="h-6 w-6 text-[#10B981]" />
                <h1 className="text-xl font-bold tracking-tight text-[#F4F7F5]">
                  Deep Web Research & Intelligence 2.0
                </h1>
              </div>
              <p className="mt-1 text-xs text-[#8FA39A]">
                Multi-source evidence collection, cross-website comparison, news intelligence, and PDF exports.
              </p>
            </div>

            {/* Navigation Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#1A2E26] bg-[#0A1612] p-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('deep_research')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                  activeTab === 'deep_research'
                    ? 'bg-[#10B981] text-[#04120C] shadow-sm'
                    : 'text-[#8FA39A] hover:text-[#F4F7F5]'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                Deep Research
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cross_compare')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                  activeTab === 'cross_compare'
                    ? 'bg-[#10B981] text-[#04120C] shadow-sm'
                    : 'text-[#8FA39A] hover:text-[#F4F7F5]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Cross-Website Compare
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('news_intel')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                  activeTab === 'news_intel'
                    ? 'bg-[#10B981] text-[#04120C] shadow-sm'
                    : 'text-[#8FA39A] hover:text-[#F4F7F5]'
                }`}
              >
                <Newspaper className="h-3.5 w-3.5" />
                Latest News Intel
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history_archive')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                  activeTab === 'history_archive'
                    ? 'bg-[#10B981] text-[#04120C] shadow-sm'
                    : 'text-[#8FA39A] hover:text-[#F4F7F5]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                History & Archive ({researchHistory.length})
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/25 px-4 py-3 text-xs text-red-300">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {/* TAB 1: DEEP RESEARCH 2.0 */}
        {activeTab === 'deep_research' && (
          <div className="space-y-6">
            {/* Search Input Box */}
            <form onSubmit={handleResearch} className="space-y-3">
              <div className="relative flex items-center">
                <Search className="absolute left-3.5 h-4 w-4 text-[#8FA39A]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Enter research topic, scientific inquiry, or comparative analysis..."
                  disabled={loading}
                  className="w-full rounded-xl border border-[#1A2E26] bg-[#0A1612] py-3.5 pl-10 pr-28 text-sm text-[#F4F7F5] placeholder-[#4E6359] outline-none transition focus:border-[#10B981]"
                />
                <div className="absolute right-2 flex items-center gap-2">
                  {loading ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="flex items-center gap-1 rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/30"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      Halt
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!query.trim()}
                      className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-[#04120C] transition hover:bg-[#0EA271] disabled:opacity-40"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Research
                    </button>
                  )}
                </div>
              </div>

              {/* Mode Pills */}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className="text-[#8FA39A]">Mode:</span>
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-full px-2.5 py-1 transition-colors ${
                      mode === m.id
                        ? 'border border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                        : 'border border-[#1A2E26] bg-[#08120E] text-[#8FA39A] hover:border-[#2D453B]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </form>

            {/* Current Selected or Latest Research Report View */}
            {selectedRecord ? (
              <div className="space-y-6 rounded-xl border border-[#1A2E26] bg-[#08120E] p-6">
                {/* Brief Title and Action Bar */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1A2E26] pb-4">
                  <div>
                    <span className="rounded bg-[#10B981]/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#10B981]">
                      {selectedRecord.mode} Research Brief
                    </span>
                    <h2 className="mt-1 text-lg font-bold text-[#F4F7F5]">{selectedRecord.query}</h2>
                    <p className="mt-0.5 text-xs text-[#8FA39A]">
                      Generated: {new Date(selectedRecord.createdAt).toLocaleString()} · Consensus Score:{' '}
                      <span className="font-semibold text-[#10B981]">
                        {selectedRecord.consensusScore ?? 92}%
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportPdf(selectedRecord.id)}
                      disabled={exportingPdfId === selectedRecord.id}
                      className="flex items-center gap-1.5 rounded-lg border border-[#1A2E26] bg-[#0D1D16] px-3 py-1.5 text-xs font-medium text-[#F4F7F5] hover:border-[#10B981] hover:text-[#10B981]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {exportingPdfId === selectedRecord.id ? 'Generating PDF...' : 'Export PDF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveToMemory(selectedRecord)}
                      disabled={savingId === selectedRecord.id || savedIds[selectedRecord.id]}
                      className="flex items-center gap-1.5 rounded-lg border border-[#1A2E26] bg-[#0D1D16] px-3 py-1.5 text-xs font-medium text-[#F4F7F5] hover:border-[#10B981] hover:text-[#10B981]"
                    >
                      {savedIds[selectedRecord.id] ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#10B981]" />
                          Saved to Memory
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3.5 w-3.5" />
                          Save to Memory
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Pipeline Stages Progress */}
                {selectedRecord.pipelineStages && selectedRecord.pipelineStages.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {selectedRecord.pipelineStages.map((st, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-[#1A2E26] bg-[#0B1713] p-2.5 text-xs"
                      >
                        <div className="flex items-center gap-1.5 font-medium text-[#10B981]">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{st.stage}</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] text-[#8FA39A]">{st.detail}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Verified Claims Matrix */}
                {selectedRecord.verifiedClaimsMatrix && selectedRecord.verifiedClaimsMatrix.length > 0 && (
                  <div className="space-y-2 rounded-lg border border-[#1A2E26] bg-[#0B1713] p-3.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#10B981]">
                      Verified Claims Matrix ({selectedRecord.verifiedClaimsMatrix.length} Audited)
                    </h3>
                    <div className="space-y-1.5">
                      {selectedRecord.verifiedClaimsMatrix.map((c, i) => (
                        <div
                          key={i}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#1A2E26]/60 bg-[#08120E] p-2 text-xs"
                        >
                          <span className="flex-1 text-[#E2E8E4]">{c.claim}</span>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                c.status === 'corroborated'
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : c.status === 'disputed'
                                    ? 'bg-amber-500/15 text-amber-400'
                                    : 'bg-blue-500/15 text-blue-400'
                              }`}
                            >
                              {c.status}
                            </span>
                            <span className="text-[11px] font-mono text-[#8FA39A]">{c.confidence}%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Complete Report Prose */}
                <div className="prose prose-invert max-w-none text-sm text-[#D1DCD6]">
                  <MarkdownRenderer content={selectedRecord.report} />
                </div>

                {/* Sources Section */}
                {selectedRecord.sources && selectedRecord.sources.length > 0 && (
                  <div className="border-t border-[#1A2E26] pt-4">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#8FA39A]">
                      Corroborated Sources ({selectedRecord.sources.length})
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {selectedRecord.sources.map((s, idx) => (
                        <a
                          key={idx}
                          href={isSafeHttp(s.url) ? s.url : '#'}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="flex items-center justify-between rounded-lg border border-[#1A2E26] bg-[#0A1612] p-2.5 text-xs transition hover:border-[#10B981]"
                        >
                          <div className="truncate">
                            <div className="font-medium text-[#F4F7F5] truncate">{s.title}</div>
                            <div className="text-[11px] text-[#8FA39A]">{s.domain}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 pl-2">
                            <span className="rounded bg-[#10B981]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#10B981]">
                              {s.authorityScore}
                            </span>
                            <ExternalLink className="h-3 w-3 text-[#8FA39A]" />
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-xl border border-[#1A2E26] bg-[#08120E] py-16 text-center text-xs text-[#8FA39A]">
                <Globe className="mb-2 h-8 w-8 text-[#1A2E26]" />
                <p>No active research brief selected. Type a query above to launch multi-source deep research.</p>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CROSS-WEBSITE COMPARISON */}
        {activeTab === 'cross_compare' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-5">
              <h2 className="text-base font-semibold text-[#F4F7F5]">
                Cross-Website Comparison & Contradiction Detection
              </h2>
              <p className="mt-1 text-xs text-[#8FA39A]">
                Compare findings between multiple authoritative domains, audit differences, and pinpoint conflicting claims.
              </p>

              <form onSubmit={handleRunComparison} className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={compareQuery}
                  onChange={(e) => setCompareQuery(e.target.value)}
                  placeholder="e.g. Next.js vs Remix performance benchmarks, or RBI vs IMF GDP projections"
                  className="flex-1 rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3.5 py-2.5 text-sm text-[#F4F7F5] placeholder-[#4E6359] outline-none transition focus:border-[#10B981]"
                />
                <button
                  type="submit"
                  disabled={!compareQuery.trim() || comparing}
                  className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2.5 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271] disabled:opacity-40"
                >
                  <Layers className="h-3.5 w-3.5" />
                  {comparing ? 'Comparing...' : 'Compare Sources'}
                </button>
              </form>
            </div>

            {/* Comparison Results */}
            {comparisonResult && (
              <div className="space-y-6 rounded-xl border border-[#1A2E26] bg-[#08120E] p-6">
                <div className="border-b border-[#1A2E26] pb-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#10B981]">
                    Comparison Matrix
                  </span>
                  <h3 className="text-base font-bold text-[#F4F7F5]">{comparisonResult.query}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#8FA39A]">
                    <span>Domains compared ({comparisonResult.domainsCompared.length}):</span>
                    {comparisonResult.domainsCompared.map((d, i) => (
                      <span key={i} className="rounded bg-[#1A2E26] px-2 py-0.5 font-mono text-[#10B981]">
                        {d}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Live Multi-Website Insights */}
                {comparisonResult.websiteInsights && comparisonResult.websiteInsights.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8FA39A]">
                      Live Website Perspectives ({comparisonResult.websiteInsights.length})
                    </h4>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {comparisonResult.websiteInsights.map((site, idx) => (
                        <a
                          key={idx}
                          href={isSafeHttp(site.url) ? site.url : '#'}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="flex flex-col justify-between rounded-lg border border-[#1A2E26] bg-[#0B1713] p-3 text-xs transition hover:border-[#10B981]"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] font-semibold text-[#10B981] truncate">
                                {site.domain}
                              </span>
                              <span className="rounded bg-[#1A2E26] px-1.5 py-0.5 text-[10px] font-bold text-[#D1DCD6]">
                                {site.authorityScore}
                              </span>
                            </div>
                            <div className="mt-1 font-semibold text-[#F4F7F5] line-clamp-1">{site.title}</div>
                            <p className="mt-1.5 text-[11px] text-[#A7B9B1] line-clamp-3">{site.excerpt}</p>
                          </div>
                          <div className="mt-2 pt-2 border-t border-[#1A2E26]/60 flex items-center justify-between text-[10px]">
                            <span
                              className={`uppercase font-semibold ${
                                site.stance === 'contrasting'
                                  ? 'text-amber-400'
                                  : site.stance === 'corroborating'
                                    ? 'text-emerald-400'
                                    : 'text-cyan-400'
                              }`}
                            >
                              {site.stance}
                            </span>
                            <ExternalLink className="h-3 w-3 text-[#8FA39A]" />
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Aspect Comparisons */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8FA39A]">
                    Key Aspects Side-by-Side
                  </h4>
                  <div className="grid grid-cols-1 gap-3">
                    {comparisonResult.aspects.map((asp, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-[#1A2E26] bg-[#0B1713] p-4 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#F4F7F5]">{asp.topic}</span>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                              asp.verdict === 'agreement'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : asp.verdict === 'contradiction'
                                  ? 'bg-red-500/15 text-red-400'
                                  : 'bg-blue-500/15 text-blue-400'
                            }`}
                          >
                            {asp.verdict}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
                          <div className="rounded bg-[#08120E] p-2.5 border border-[#1A2E26]/50">
                            <span className="font-mono text-[10px] text-[#10B981]">{asp.domainA}</span>
                            <p className="mt-1 text-[#D1DCD6]">{asp.domainAValue}</p>
                          </div>
                          <div className="rounded bg-[#08120E] p-2.5 border border-[#1A2E26]/50">
                            <span className="font-mono text-[10px] text-cyan-400">{asp.domainB}</span>
                            <p className="mt-1 text-[#D1DCD6]">{asp.domainBValue}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Consensus and Divergence */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-4 text-xs">
                    <span className="font-semibold text-emerald-400 uppercase tracking-wider text-[10px]">
                      Points of Agreement / Consensus
                    </span>
                    <ul className="mt-2 space-y-1.5 list-disc list-inside text-[#D1DCD6]">
                      {comparisonResult.consensusPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 p-4 text-xs">
                    <span className="font-semibold text-amber-400 uppercase tracking-wider text-[10px]">
                      Points of Divergence / Discrepancy
                    </span>
                    <ul className="mt-2 space-y-1.5 list-disc list-inside text-[#D1DCD6]">
                      {comparisonResult.divergencePoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Conflicting Claims Section */}
                {comparisonConflicts.length > 0 && (
                  <div className="space-y-3 border-t border-[#1A2E26] pt-4">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-red-400 flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Detected Conflicting Claims ({comparisonConflicts.length})
                    </h4>
                    <div className="space-y-2.5">
                      {comparisonConflicts.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-lg border border-red-500/20 bg-red-950/10 p-3.5 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#F4F7F5]">{c.topic}</span>
                            <span className="rounded bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-400 uppercase">
                              {c.severity} severity
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <div className="rounded bg-[#08120E] p-2 border border-[#1A2E26]">
                              <span className="text-[10px] text-[#8FA39A]">{c.claimA.domain}:</span>
                              <p className="text-[#D1DCD6]">{c.claimA.text}</p>
                            </div>
                            <div className="rounded bg-[#08120E] p-2 border border-[#1A2E26]">
                              <span className="text-[10px] text-[#8FA39A]">{c.claimB.domain}:</span>
                              <p className="text-[#D1DCD6]">{c.claimB.text}</p>
                            </div>
                          </div>
                          <p className="text-[11px] text-[#8FA39A] italic">
                            Recommendation: {c.resolutionAdvice}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: LATEST NEWS INTELLIGENCE */}
        {activeTab === 'news_intel' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1A2E26] bg-[#08120E] p-4">
              {/* Category Pills */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {['all', 'india', 'markets', 'tech', 'science', 'global'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setNewsCategory(cat);
                      fetchNews(cat, newsFilter);
                    }}
                    className={`rounded-full px-3 py-1 font-medium capitalize transition-colors ${
                      newsCategory === cat
                        ? 'bg-[#10B981] text-[#04120C]'
                        : 'border border-[#1A2E26] bg-[#0A1612] text-[#8FA39A] hover:text-[#F4F7F5]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Search Bar */}
              <div className="relative flex items-center">
                <Search className="absolute left-2.5 h-3.5 w-3.5 text-[#8FA39A]" />
                <input
                  type="text"
                  value={newsFilter}
                  onChange={(e) => {
                    setNewsFilter(e.target.value);
                    fetchNews(newsCategory, e.target.value);
                  }}
                  placeholder="Filter news wire..."
                  className="rounded-lg border border-[#1A2E26] bg-[#0A1612] py-1.5 pl-8 pr-3 text-xs text-[#F4F7F5] placeholder-[#4E6359] outline-none focus:border-[#10B981]"
                />
              </div>
            </div>

            {/* News Cards */}
            {newsLoading ? (
              <div className="py-12 text-center text-xs text-[#8FA39A]">Refreshing verified news wire...</div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {newsItems.map((n) => (
                  <div
                    key={n.id}
                    className="flex flex-col justify-between rounded-xl border border-[#1A2E26] bg-[#08120E] p-4 text-xs transition hover:border-[#10B981]/50"
                  >
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-[#8FA39A]">
                        <span className="font-semibold uppercase tracking-wider text-[#10B981]">
                          {n.category}
                        </span>
                        <span>{new Date(n.publishedAt).toLocaleTimeString()}</span>
                      </div>
                      <h4 className="mt-2 text-sm font-bold text-[#F4F7F5]">{n.headline}</h4>
                      <p className="mt-2 text-[#A7B9B1]">{n.summary}</p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#1A2E26] flex items-center justify-between text-[11px]">
                      <div className="flex flex-wrap gap-1">
                        {n.keyEntities.slice(0, 3).map((e, idx) => (
                          <span
                            key={idx}
                            className="rounded bg-[#1A2E26] px-1.5 py-0.5 text-[10px] text-[#8FA39A]"
                          >
                            {e}
                          </span>
                        ))}
                      </div>
                      <span className="font-mono text-emerald-400">{n.credibilityScore}% verified</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: RESEARCH HISTORY & FOLLOW-UP */}
        {activeTab === 'history_archive' && (
          <div className="space-y-6">
            {/* Filter Input */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1A2E26] bg-[#08120E] p-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 h-4 w-4 text-[#8FA39A]" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search stored research archives by query or keywords..."
                  className="w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] py-2 pl-9 pr-3 text-xs text-[#F4F7F5] placeholder-[#4E6359] outline-none focus:border-[#10B981]"
                />
              </div>
              <span className="text-xs text-[#8FA39A] shrink-0">
                {filteredHistory.length} Record(s) Found
              </span>
            </div>

            {/* List and Detail Split */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Left Column: Brief Selector List */}
              <div className="space-y-2 lg:col-span-1">
                {filteredHistory.map((rec) => (
                  <div
                    key={rec.id}
                    onClick={() => setSelectedRecordId(rec.id)}
                    className={`cursor-pointer rounded-xl border p-3 text-xs transition ${
                      selectedRecordId === rec.id
                        ? 'border-[#10B981] bg-[#0B1E17]'
                        : 'border-[#1A2E26] bg-[#08120E] hover:border-[#2D453B]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-[#8FA39A]">
                      <span className="font-semibold uppercase text-[#10B981]">{rec.mode}</span>
                      <span>{new Date(rec.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div className="mt-1 font-bold text-[#F4F7F5] line-clamp-2">{rec.query}</div>
                    <div className="mt-1 text-[11px] text-[#8FA39A]">
                      {rec.sources.length} Sources · Consensus {rec.consensusScore ?? 92}%
                    </div>
                  </div>
                ))}
              </div>

              {/* Right Column: Active Brief with PDF Export & Follow-up */}
              {selectedRecord && (
                <div className="space-y-5 rounded-xl border border-[#1A2E26] bg-[#08120E] p-5 lg:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A2E26] pb-3">
                    <div>
                      <h3 className="text-base font-bold text-[#F4F7F5]">{selectedRecord.query}</h3>
                      <p className="text-xs text-[#8FA39A]">
                        Stored ID: <span className="font-mono">{selectedRecord.id}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleExportPdf(selectedRecord.id)}
                        disabled={exportingPdfId === selectedRecord.id}
                        className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {exportingPdfId === selectedRecord.id ? 'Exporting...' : 'Download PDF'}
                      </button>
                    </div>
                  </div>

                  {/* Executive Summary Card */}
                  <div className="rounded-lg border border-[#1A2E26] bg-[#0A1612] p-4 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold uppercase tracking-wider text-[#10B981] text-[10px]">
                        Executive Research Summary
                      </span>
                      {!selectedRecord.executiveSummary && (
                        <button
                          type="button"
                          onClick={() => handleGenerateSummary(selectedRecord.id)}
                          className="text-[11px] text-[#10B981] hover:underline"
                        >
                          Synthesize Summary
                        </button>
                      )}
                    </div>
                    <p className="text-[#D1DCD6]">
                      {selectedRecord.executiveSummary?.overview ||
                        selectedRecord.report.split('\n\n')[0]}
                    </p>
                    {selectedRecord.executiveSummary?.keyTakeaways && (
                      <div className="mt-2 space-y-1">
                        <span className="text-[11px] font-semibold text-[#8FA39A]">Key Takeaways:</span>
                        <ul className="list-disc list-inside text-[#A7B9B1] space-y-0.5">
                          {selectedRecord.executiveSummary.keyTakeaways.map((k, idx) => (
                            <li key={idx}>{k}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Follow-up Questions & Chat Thread */}
                  <div className="space-y-3 border-t border-[#1A2E26] pt-4">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#10B981] flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5" />
                      Research Follow-up Inquiry
                    </h4>
                    <p className="text-[11px] text-[#8FA39A]">
                      Ask follow-up questions referencing this brief without losing research context.
                    </p>

                    {/* Follow-up input form */}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={followUpQuestion}
                        onChange={(e) => setFollowUpQuestion(e.target.value)}
                        placeholder="e.g. इसके सुरक्षा पहलुओं पर क्या निष्कर्ष निकलता है? Or what about long-term costs?"
                        className="flex-1 rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3 py-2 text-xs text-[#F4F7F5] placeholder-[#4E6359] outline-none focus:border-[#10B981]"
                      />
                      <button
                        type="button"
                        onClick={() => handleFollowUpSubmit(selectedRecord.id)}
                        disabled={!followUpQuestion.trim() || followUpLoading}
                        className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271] disabled:opacity-40"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                        {followUpLoading ? 'Querying...' : 'Ask'}
                      </button>
                    </div>

                    {/* Existing Follow-up Exchanges */}
                    {selectedRecord.followUps && selectedRecord.followUps.length > 0 && (
                      <div className="space-y-2.5 pt-2">
                        {selectedRecord.followUps.map((f) => (
                          <div
                            key={f.id}
                            className="rounded-lg border border-[#1A2E26] bg-[#0B1713] p-3 text-xs space-y-1.5"
                          >
                            <div className="font-semibold text-emerald-400">Q: {f.question}</div>
                            <div className="text-[#D1DCD6]">{f.answer}</div>
                            <div className="text-[10px] text-[#8FA39A]">
                              Answered at {new Date(f.answeredAt).toLocaleTimeString()}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
