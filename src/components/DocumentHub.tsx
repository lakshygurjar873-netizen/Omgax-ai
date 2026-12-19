import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FilePlus2,
  FileText,
  GitCompare,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DocumentDeepAnalysis,
  DocumentRecord,
  GeneratedDocumentArtifact,
  PermissionSettings,
} from '../engine/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DocumentHubProps {
  permissions: PermissionSettings;
  documents: DocumentRecord[];
  generatedDocuments?: GeneratedDocumentArtifact[];
  onRefreshState: () => Promise<void>;
}

interface CitationHit {
  documentName: string;
  page: number;
  heading: string;
  score: number;
  excerpt: string;
}

interface ComparisonResult {
  docAName: string;
  docBName: string;
  sharedKeywords: string[];
  uniqueToA: string[];
  uniqueToB: string[];
  dateDifferences: { onlyInA: string[]; onlyInB: string[]; shared: string[] };
  sizeAndPageComparison: string;
  tableComparisonNote: string;
}

type DocSubTab = 'inspect' | 'spreadsheet' | 'compare' | 'generate';

export function DocumentHub({
  permissions,
  documents,
  generatedDocuments = [],
  onRefreshState,
}: DocumentHubProps) {
  const [workspaceFilter, setWorkspaceFilter] = useState<'all' | 'default' | 'work' | 'personal'>('default');
  const [subTab, setSubTab] = useState<DocSubTab>('inspect');
  const [selectedId, setSelectedId] = useState<string>(documents[0]?.id ?? '');
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [analyzingDeep, setAnalyzingDeep] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState('');
  const [question, setQuestion] = useState('');
  const [scopeAll, setScopeAll] = useState(false);
  const [qaResult, setQaResult] = useState<{ answer: string; citations: CitationHit[] } | null>(null);
  const [deepCacheNote, setDeepCacheNote] = useState<string | null>(null);

  // Compare state
  const [docAId, setDocAId] = useState<string>(documents[0]?.id ?? '');
  const [docBId, setDocBId] = useState<string>(documents[1]?.id ?? documents[0]?.id ?? '');
  const [compareResult, setCompareResult] = useState<ComparisonResult | null>(null);

  // Generator state
  const [genTitle, setGenTitle] = useState('OMEGAX Intelligence Brief');
  const [genFormat, setGenFormat] = useState<'pdf' | 'docx' | 'xlsx' | 'csv' | 'pptx'>('pdf');
  const [genBody, setGenBody] = useState(
    'Executive Summary: Verified intelligence synthesis exported from Document Hub.\n\nKey Metrics: Track budget, timelines, and operational risks cleanly.'
  );
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const workspaceDocs = useMemo(() => {
    if (workspaceFilter === 'all') return documents;
    return documents.filter((d) => (d.workspaceId || 'default') === workspaceFilter);
  }, [documents, workspaceFilter]);

  const selectedDoc = useMemo(
    () => workspaceDocs.find((d) => d.id === selectedId) ?? workspaceDocs[0] ?? null,
    [workspaceDocs, selectedId]
  );

  const totalChunks = useMemo(
    () => workspaceDocs.reduce((acc, d) => acc + d.chunks.length, 0),
    [workspaceDocs]
  );
  const totalKb = useMemo(
    () => Math.round(workspaceDocs.reduce((acc, d) => acc + d.sizeBytes, 0) / 1024),
    [workspaceDocs]
  );

  const activeAnalysis: DocumentDeepAnalysis | undefined = selectedDoc?.analysis;
  const activeSpreadsheet = selectedDoc?.spreadsheet ?? activeAnalysis?.spreadsheet;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const raw = String(reader.result || '');
          resolve(raw.includes(',') ? raw.split(',')[1] : raw);
        };
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/documents/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          sizeBytes: file.size,
          workspaceId: workspaceFilter === 'all' ? 'default' : workspaceFilter,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document ingestion failed.');

      setSelectedId(data.id);
      setQaResult(null);
      setDeepCacheNote(null);
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDeepAnalyze = async () => {
    if (!selectedDoc || analyzingDeep) return;
    setAnalyzingDeep(true);
    setError(null);
    setDeepCacheNote(null);
    try {
      const res = await fetch(`/api/documents/${selectedDoc.id}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetLanguage: targetLanguage || undefined,
          workspaceId: selectedDoc.workspaceId || 'default',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Deep analysis failed.');
      setDeepCacheNote(data.cached ? 'Loaded cached deep analysis (matching content hash).' : 'Deep analysis refreshed.');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deep analysis failed.');
    } finally {
      setAnalyzingDeep(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || asking || workspaceDocs.length === 0) return;
    setAsking(true);
    setError(null);
    try {
      const res = await fetch('/api/documents/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: question.trim(),
          documentId: scopeAll ? undefined : selectedDoc?.id,
          workspaceId: workspaceFilter === 'all' ? undefined : workspaceFilter,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document Q&A failed.');
      setQaResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document Q&A failed.');
    } finally {
      setAsking(false);
    }
  };

  const handleCompare = async () => {
    if (!docAId || !docBId) return;
    setError(null);
    try {
      const res = await fetch('/api/documents/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docIdA: docAId,
          docIdB: docBId,
          workspaceId: workspaceFilter === 'all' ? undefined : workspaceFilter,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document comparison failed.');
      setCompareResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    }
  };

  const handleGenerateDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTitle.trim() || !genBody.trim() || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const paragraphs = genBody
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      const sections = paragraphs.map((p, idx) => {
        const colonIdx = p.indexOf(':');
        if (colonIdx > 2 && colonIdx < 42) {
          return { heading: p.slice(0, colonIdx).trim(), body: p.slice(colonIdx + 1).trim() };
        }
        return { heading: `Section ${idx + 1}`, body: p };
      });

      const res = await fetch('/api/documents/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: genTitle.trim(),
          format: genFormat,
          sections,
          table: selectedDoc?.tables[0],
          workspaceId: workspaceFilter === 'all' ? 'default' : workspaceFilter,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document creation failed.');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/documents/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (selectedId === id) setSelectedId('');
      setQaResult(null);
      await onRefreshState();
    }
  };

  const chartMax = useMemo(() => {
    if (!activeSpreadsheet?.chartSeries?.values.length) return 1;
    return Math.max(...activeSpreadsheet.chartSeries.values.map((v) => Math.abs(v.value)), 1);
  }, [activeSpreadsheet]);

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-8 text-[#F4F7F5]">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Document Intelligence Hub V7
            </h2>
            <p className="mt-1 text-sm text-white/60">
              Multi-format reading (PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, CSV, Markdown, JSON, OCR images), spreadsheet analytics, contradiction detection, side-by-side compare, and verified file export.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-white/55 tabular-nums">
              <span>{workspaceDocs.length} Documents</span>
              <span aria-hidden="true">·</span>
              <span>{totalChunks} Indexed Chunks</span>
              <span aria-hidden="true">·</span>
              <span>{totalKb} KB Stored</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="doc-workspace" className="sr-only">
              Document Workspace
            </label>
            <select
              id="doc-workspace"
              value={workspaceFilter}
              onChange={(e) => setWorkspaceFilter(e.target.value as 'all' | 'default' | 'work' | 'personal')}
              className="glass-input rounded-xl px-3 py-2 text-xs font-medium"
            >
              <option value="default">Workspace: Default</option>
              <option value="work">Workspace: Work</option>
              <option value="personal">Workspace: Personal</option>
              <option value="all">All Workspaces</option>
            </select>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.md,.json,image/*"
              className="hidden"
              onChange={handleFileUpload}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || !permissions.documentAnalysis}
              className="glass-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              <span>{uploading ? 'Verifying & Indexing...' : 'Upload Document'}</span>
            </button>
          </div>
        </div>

        {/* Sub-Navigation */}
        <div className="glass-card flex flex-wrap items-center gap-1 rounded-2xl p-1">
          {(
            [
              { id: 'inspect', label: 'Inspect, Entities & Q&A', icon: FileText },
              { id: 'spreadsheet', label: 'Spreadsheet & Charts', icon: Table2 },
              { id: 'compare', label: 'Compare Docs', icon: GitCompare },
              { id: 'generate', label: `Create Verified Files (${generatedDocuments.length})`, icon: FilePlus2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                  subTab === t.id
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                    : 'text-white/60 hover:bg-white/[0.06] hover:text-white border border-transparent'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {!permissions.documentAnalysis && (
          <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 text-sm text-amber-200">
            Document &amp; Image Analysis is disabled in Security &amp; Audit.
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-red-400/35 bg-red-500/12 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Document Library Sidebar */}
          <aside className="space-y-3 lg:col-span-4">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-white/55">
              Document Library ({workspaceDocs.length})
            </h3>
            {workspaceDocs.length === 0 ? (
              <div className="glass-card rounded-2xl p-6 text-center text-xs text-white/55">
                Upload a PDF, Office document, spreadsheet, CSV, Markdown, JSON, or image to inspect and query.
              </div>
            ) : (
              <div className="glass-card divide-y divide-white/[0.08] overflow-hidden rounded-2xl">
                {workspaceDocs.map((doc) => {
                  const active = selectedDoc?.id === doc.id;
                  return (
                    <div
                      key={doc.id}
                      className={`flex items-start justify-between gap-2 p-3.5 transition-colors ${
                        active ? 'bg-emerald-500/15' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(doc.id);
                          setQaResult(null);
                          setDeepCacheNote(null);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                          <span className="truncate">{doc.name}</span>
                        </div>
                        <div className="mt-1 text-xs text-white/50 tabular-nums">
                          {doc.category} · {doc.pageCount}p · {doc.chunks.length} chunks
                          {doc.parserUsed ? ` · ${doc.parserUsed}` : ''}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc.id)}
                        aria-label={`Delete document ${doc.name}`}
                        className="rounded-lg p-1 text-white/45 hover:bg-red-500/15 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Main Sub-Tab Area */}
          <div className="space-y-6 lg:col-span-8">
            {subTab === 'inspect' && (
              <>
                <section className="glass-card rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Ask Grounded Document Question
                    </h3>
                    <label className="flex items-center gap-2 text-xs text-white/60">
                      <input
                        type="checkbox"
                        checked={scopeAll}
                        onChange={(e) => setScopeAll(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>Search across workspace documents</span>
                    </label>
                  </div>
                  <form onSubmit={handleAsk} className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <label htmlFor="doc-question" className="sr-only">
                      Document question
                    </label>
                    <input
                      id="doc-question"
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="Ask a question anchored to exact document pages, slides, or sheets..."
                      className="glass-input flex-1 rounded-xl px-4 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={!question.trim() || asking || workspaceDocs.length === 0}
                      className="glass-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>{asking ? 'Searching...' : 'Ask Document'}</span>
                    </button>
                  </form>

                  {qaResult && (
                    <div className="mt-4 space-y-3 border-t border-white/[0.08] pt-4">
                      <MarkdownRenderer content={qaResult.answer} />
                      {qaResult.citations.length > 0 && (
                        <div className="glass-subcard space-y-2 rounded-xl p-3">
                          <div className="text-xs font-semibold text-emerald-300">
                            Exact Page &amp; Section Citations
                          </div>
                          {qaResult.citations.map((c, idx) => (
                            <div key={idx} className="text-xs text-white/70">
                              <span className="font-medium text-white">
                                [{c.documentName} · Page {c.page} · {c.heading}]
                              </span>{' '}
                              <span className="tabular-nums text-white/45">({c.score})</span> — {c.excerpt}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {selectedDoc && (
                  <section className="glass-card space-y-4 rounded-2xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                      <div>
                        <h3 className="font-display text-base font-semibold text-white">
                          {selectedDoc.name}
                        </h3>
                        <div className="mt-0.5 text-xs text-white/55 tabular-nums">
                          {selectedDoc.pageCount} page(s) · {Math.max(1, Math.round(selectedDoc.sizeBytes / 1024))} KB
                          {selectedDoc.contentHash ? ` · Hash ${selectedDoc.contentHash}` : ''}
                          {typeof selectedDoc.ocrConfidence === 'number'
                            ? ` · OCR ${Math.round(selectedDoc.ocrConfidence * 100)}%`
                            : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Translation language"
                          value={targetLanguage}
                          onChange={(e) => setTargetLanguage(e.target.value)}
                          className="glass-input rounded-xl px-2.5 py-1.5 text-xs"
                        >
                          <option value="">No Translation</option>
                          <option value="Hindi">Translate Summary to Hindi</option>
                          <option value="Hinglish">Translate Summary to Hinglish</option>
                          <option value="English">Translate Summary to English</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleDeepAnalyze}
                          disabled={analyzingDeep}
                          className="glass-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>{analyzingDeep ? 'Analyzing...' : 'Deep Analyze & Entities'}</span>
                        </button>
                      </div>
                    </div>

                    {deepCacheNote && (
                      <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-200">
                        {deepCacheNote}
                      </div>
                    )}

                    {selectedDoc.embeddedAssetsNote && (
                      <div className="glass-subcard rounded-xl px-3 py-2 text-xs text-white/70">
                        {selectedDoc.embeddedAssetsNote}
                      </div>
                    )}

                    <div>
                      <div className="text-xs font-semibold text-white/80">
                        Executive Summary
                      </div>
                      <p className="mt-1 text-sm text-white/75">
                        {activeAnalysis?.executiveSummary || selectedDoc.summary}
                      </p>
                      {activeAnalysis?.translatedSummary && (
                        <div className="mt-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-100">
                          <span className="font-semibold text-emerald-300">
                            Translated ({activeAnalysis.translatedSummary.targetLanguage}):
                          </span>{' '}
                          {activeAnalysis.translatedSummary.text}
                        </div>
                      )}
                    </div>

                    {activeAnalysis && (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="glass-subcard rounded-xl p-3">
                          <div className="text-xs font-semibold text-white/85">
                            Key Points ({activeAnalysis.keyPoints.length})
                          </div>
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-white/65">
                            {activeAnalysis.keyPoints.map((kp, i) => (
                              <li key={i}>{kp}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="glass-subcard rounded-xl p-3">
                          <div className="text-xs font-semibold text-white/85">
                            Entities, Dates &amp; Amounts ({activeAnalysis.entities.length})
                          </div>
                          {activeAnalysis.entities.length === 0 ? (
                            <p className="mt-2 text-xs text-white/45">No dates or monetary entities detected.</p>
                          ) : (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {activeAnalysis.entities.slice(0, 14).map((ent, i) => (
                                <span
                                  key={i}
                                  className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[11px] text-white/80"
                                >
                                  <strong className="uppercase text-emerald-300">{ent.type}:</strong> {ent.value}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {activeAnalysis && (activeAnalysis.clauses.length > 0 || activeAnalysis.contradictions.length > 0) && (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {activeAnalysis.clauses.length > 0 && (
                          <div className="glass-subcard rounded-xl p-3">
                            <div className="text-xs font-semibold text-white/85">
                              Important Clauses &amp; Obligations ({activeAnalysis.clauses.length})
                            </div>
                            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-white/65">
                              {activeAnalysis.clauses.map((cl, i) => (
                                <li key={i}>{cl}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {activeAnalysis.contradictions.length > 0 && (
                          <div className="rounded-xl border border-amber-400/35 bg-amber-500/12 p-3">
                            <div className="text-xs font-semibold text-amber-200">
                              Detected Inconsistencies / Contradictions
                            </div>
                            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-amber-100/85">
                              {activeAnalysis.contradictions.map((c, i) => (
                                <li key={i}>{c}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {selectedDoc.tables.length > 0 && (
                      <div className="space-y-3">
                        <div className="text-xs font-semibold text-white/80">
                          Extracted Tables ({selectedDoc.tables.length})
                        </div>
                        {selectedDoc.tables.map((tbl, tIdx) => (
                          <div key={tIdx} className="overflow-x-auto rounded-xl border border-white/[0.08] bg-black/30">
                            <table className="w-full text-left text-xs">
                              <thead className="border-b border-white/[0.08] bg-black/40 font-semibold text-white/75">
                                <tr>
                                  {tbl.headers.map((h, hIdx) => (
                                    <th key={hIdx} className="px-3 py-2">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/[0.06]">
                                {tbl.rows.slice(0, 20).map((row, rIdx) => (
                                  <tr key={rIdx}>
                                    {row.map((cell, cIdx) => (
                                      <td key={cIdx} className="px-3 py-2 text-white/75">
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ))}
                      </div>
                    )}

                    <div>
                      <div className="text-xs font-semibold text-white/80">
                        Extracted Content Preview
                      </div>
                      <pre className="mt-1.5 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/[0.08] bg-black/45 p-3 font-mono text-xs text-emerald-100/85">
                        {selectedDoc.extractedText.slice(0, 6000)}
                      </pre>
                    </div>
                  </section>
                )}
              </>
            )}

            {subTab === 'spreadsheet' && (
              <section className="glass-card space-y-4 rounded-2xl p-5">
                <h3 className="font-display text-sm font-semibold text-white">
                  Spreadsheet Analytics, Formulas &amp; Charting
                </h3>
                {!activeSpreadsheet ? (
                  <p className="text-xs text-white/55">
                    Select or upload an XLSX, XLS, CSV, or Markdown-table document to inspect rows, columns, formulas, missing cells, and numeric charts.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="glass-subcard rounded-xl p-3">
                        <div className="text-[11px] text-white/50">Rows × Columns</div>
                        <div className="mt-1 text-base font-semibold tabular-nums text-white">
                          {activeSpreadsheet.rowCount} × {activeSpreadsheet.columnCount}
                        </div>
                      </div>
                      <div className="glass-subcard rounded-xl p-3">
                        <div className="text-[11px] text-white/50">Formulas Found</div>
                        <div className="mt-1 text-base font-semibold tabular-nums text-emerald-300">
                          {activeSpreadsheet.formulaCount}
                        </div>
                      </div>
                      <div className="glass-subcard rounded-xl p-3">
                        <div className="text-[11px] text-white/50">Missing Cells</div>
                        <div className="mt-1 text-base font-semibold tabular-nums text-amber-300">
                          {activeSpreadsheet.missingCells}
                        </div>
                      </div>
                      <div className="glass-subcard rounded-xl p-3">
                        <div className="text-[11px] text-white/50">Mixed Columns</div>
                        <div className="mt-1 text-base font-semibold tabular-nums text-white">
                          {activeSpreadsheet.inconsistentColumns.length}
                        </div>
                      </div>
                    </div>

                    {activeSpreadsheet.chartSeries && (
                      <div className="glass-subcard rounded-2xl p-4">
                        <div className="mb-3 text-xs font-semibold text-white">
                          Numeric Chart: {activeSpreadsheet.chartSeries.label}
                        </div>
                        <div className="space-y-2">
                          {activeSpreadsheet.chartSeries.values.map((pt, i) => (
                            <div key={i} className="flex items-center gap-3 text-xs">
                              <span className="w-28 truncate text-white/65">{pt.name}</span>
                              <div className="flex-1 rounded bg-white/[0.08]">
                                <div
                                  className="h-4 rounded bg-gradient-to-r from-emerald-500 to-amber-400"
                                  style={{ width: `${Math.max(4, Math.round((Math.abs(pt.value) / chartMax) * 100))}%` }}
                                />
                              </div>
                              <span className="w-20 text-right font-mono tabular-nums text-white/80">
                                {pt.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-black/30">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/[0.08] bg-black/40 font-semibold text-white/75">
                          <tr>
                            <th className="px-3 py-2">Column</th>
                            <th className="px-3 py-2">Numeric</th>
                            <th className="px-3 py-2">Missing</th>
                            <th className="px-3 py-2">Min / Max</th>
                            <th className="px-3 py-2">Mean / Sum</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {activeSpreadsheet.columnStats.map((col, idx) => (
                            <tr key={idx}>
                              <td className="px-3 py-2 font-medium text-white">{col.column}</td>
                              <td className="px-3 py-2 tabular-nums text-white/75">{col.numericCount}</td>
                              <td className="px-3 py-2 tabular-nums text-white/75">{col.missingCount}</td>
                              <td className="px-3 py-2 tabular-nums text-white/75">
                                {col.min !== undefined ? `${col.min} / ${col.max}` : '—'}
                              </td>
                              <td className="px-3 py-2 tabular-nums text-white/75">
                                {col.mean !== undefined ? `${col.mean} / ${col.sum}` : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {activeSpreadsheet.formulasSample.length > 0 && (
                      <div className="glass-subcard rounded-xl p-3 text-xs">
                        <div className="font-semibold text-white">Detected Excel Formulas</div>
                        <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {activeSpreadsheet.formulasSample.map((f, idx) => (
                            <div key={idx} className="font-mono text-[11px] text-white/70">
                              <strong className="text-emerald-300">{f.cell}:</strong> {f.formula} →{' '}
                              {f.value}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </section>
            )}

            {subTab === 'compare' && (
              <section className="glass-card space-y-4 rounded-2xl p-5">
                <h3 className="font-display text-sm font-semibold text-white">
                  Side-by-Side Document Comparison
                </h3>
                {workspaceDocs.length < 2 ? (
                  <p className="text-xs text-white/55">
                    Upload at least two documents in the current workspace to compare keywords, dates, page count, and structure.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <select
                        aria-label="Document A"
                        value={docAId || workspaceDocs[0]?.id}
                        onChange={(e) => setDocAId(e.target.value)}
                        className="glass-input rounded-xl px-3 py-2 text-xs"
                      >
                        {workspaceDocs.map((d) => (
                          <option key={d.id} value={d.id}>
                            A: {d.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Document B"
                        value={docBId || workspaceDocs[1]?.id}
                        onChange={(e) => setDocBId(e.target.value)}
                        className="glass-input rounded-xl px-3 py-2 text-xs"
                      >
                        {workspaceDocs.map((d) => (
                          <option key={d.id} value={d.id}>
                            B: {d.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleCompare}
                        className="glass-btn-primary rounded-xl px-4 py-2 text-xs font-medium"
                      >
                        Compare Selected Documents
                      </button>
                    </div>

                    {compareResult && (
                      <div className="space-y-3 border-t border-white/[0.08] pt-4 text-xs">
                        <div className="text-white/80">
                          <strong className="text-white">Structure:</strong> {compareResult.sizeAndPageComparison} ·{' '}
                          {compareResult.tableComparisonNote}
                        </div>
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                          <div className="glass-subcard rounded-xl p-3">
                            <div className="font-semibold text-emerald-300">Shared Keywords</div>
                            <div className="mt-1 text-white/70">
                              {compareResult.sharedKeywords.join(', ') || 'None'}
                            </div>
                          </div>
                          <div className="glass-subcard rounded-xl p-3">
                            <div className="font-semibold text-white">Unique to {compareResult.docAName}</div>
                            <div className="mt-1 text-white/70">
                              {compareResult.uniqueToA.join(', ') || 'None'}
                            </div>
                          </div>
                          <div className="glass-subcard rounded-xl p-3">
                            <div className="font-semibold text-white">Unique to {compareResult.docBName}</div>
                            <div className="mt-1 text-white/70">
                              {compareResult.uniqueToB.join(', ') || 'None'}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </section>
            )}

            {subTab === 'generate' && (
              <section className="glass-card space-y-5 rounded-2xl p-5">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    Create &amp; Verify Document Files
                  </h3>
                  <p className="mt-1 text-xs text-white/55">
                    Generates real binary files on disk verified via magic-byte headers and SHA-256 checksums before exposing download links.
                  </p>
                </div>

                <form onSubmit={handleGenerateDocument} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={genTitle}
                      onChange={(e) => setGenTitle(e.target.value)}
                      placeholder="Document Title"
                      className="glass-input sm:col-span-2 rounded-xl px-3 py-2 text-xs"
                    />
                    <select
                      aria-label="Output format"
                      value={genFormat}
                      onChange={(e) => setGenFormat(e.target.value as 'pdf' | 'docx' | 'xlsx' | 'csv' | 'pptx')}
                      className="glass-input rounded-xl px-3 py-2 text-xs"
                    >
                      <option value="pdf">PDF Document (.pdf)</option>
                      <option value="docx">Word Document (.docx)</option>
                      <option value="xlsx">Excel Workbook (.xlsx)</option>
                      <option value="csv">CSV Sheet (.csv)</option>
                      <option value="pptx">PowerPoint Deck (.pptx)</option>
                    </select>
                  </div>
                  <textarea
                    rows={5}
                    value={genBody}
                    onChange={(e) => setGenBody(e.target.value)}
                    placeholder="Enter structured paragraphs (Heading: Content separated by blank lines)..."
                    className="glass-input w-full rounded-xl p-3 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={generating || !genTitle.trim() || !genBody.trim()}
                    className="glass-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-40"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>{generating ? 'Building & Verifying...' : `Generate Verified ${genFormat.toUpperCase()}`}</span>
                  </button>
                </form>

                {generatedDocuments.length > 0 && (
                  <div className="space-y-2 border-t border-white/[0.08] pt-4">
                    <div className="text-xs font-semibold text-white">
                      Verified Exported Files ({generatedDocuments.length})
                    </div>
                    <div className="divide-y divide-white/[0.08] rounded-xl border border-white/[0.08] bg-black/25">
                      {generatedDocuments.map((art) => (
                        <div key={art.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-white">{art.fileName}</div>
                            <div className="font-mono text-[11px] text-white/50 tabular-nums">
                              {art.format.toUpperCase()} · {art.sizeBytes} bytes · SHA256: {art.sha256.slice(0, 14)}… ·{' '}
                              {art.verified ? 'Verified' : 'Unverified'}
                            </div>
                          </div>
                          <a
                            href={art.downloadUrl}
                            download={art.fileName}
                            className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
                          >
                            <Download className="h-3.5 w-3.5 text-emerald-300" />
                            <span>Download</span>
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
