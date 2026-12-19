import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FolderPlus,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { RetrievedMemory, mapCategoryToLayer, retrieveRelevantMemories } from '../engine/memoryEngine';
import {
  MemoryCategory,
  MemoryItem,
  MemoryLayer,
  MemoryProject,
  PermissionSettings,
} from '../engine/types';

interface MemoryVaultProps {
  memories: MemoryItem[];
  projects: MemoryProject[];
  permissions: PermissionSettings;
  onCreateMemory: (payload: {
    category: MemoryCategory;
    layer?: MemoryLayer;
    projectId?: string;
    title: string;
    content: string;
    tags: string[];
    importance: 1 | 2 | 3 | 4 | 5;
    encrypt?: boolean;
    confirmSensitive?: boolean;
    resolution?: 'create' | 'merge' | 'force';
  }) => Promise<void>;
  onUpdateMemory: (
    id: string,
    patch: { title?: string; content?: string; reason?: string; approved?: boolean }
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onUpdatePermissions: (patch: Partial<PermissionSettings>) => Promise<void>;
  onRefreshState: () => Promise<void>;
}

const LAYERS: Array<{ id: 'all' | MemoryLayer; label: string }> = [
  { id: 'all', label: 'All Layers' },
  { id: 'short_term', label: 'Short-Term' },
  { id: 'long_term', label: 'Long-Term' },
  { id: 'project', label: 'Project' },
  { id: 'knowledge', label: 'Knowledge' },
  { id: 'episodic', label: 'Episodic' },
];

const CATEGORIES: Array<{ id: 'all' | MemoryCategory; label: string }> = [
  { id: 'all', label: 'All Categories' },
  { id: 'preference', label: 'Preference' },
  { id: 'instruction', label: 'Instruction' },
  { id: 'project', label: 'Project' },
  { id: 'ongoing_task', label: 'Ongoing Task' },
  { id: 'decision', label: 'Decision' },
  { id: 'knowledge', label: 'Knowledge' },
  { id: 'summary', label: 'Summary' },
  { id: 'correction', label: 'Correction' },
];

export function MemoryVault({
  memories,
  projects,
  permissions,
  onUpdateMemory,
  onDeleteMemory,
  onUpdatePermissions,
  onRefreshState,
}: MemoryVaultProps) {
  const [layerFilter, setLayerFilter] = useState<'all' | MemoryLayer>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemoryCategory>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [semanticEnabled, setSemanticEnabled] = useState(true);
  const [semanticMatches, setSemanticMatches] = useState<RetrievedMemory[] | null>(null);
  const [reindexingVectors, setReindexingVectors] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [showClearAllModal, setShowClearAllModal] = useState(false);
  const [editingItem, setEditingItem] = useState<MemoryItem | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<MemoryItem | null>(null);

  // Add memory form
  const [newCategory, setNewCategory] = useState<MemoryCategory>('project');
  const [newLayer, setNewLayer] = useState<MemoryLayer>('project');
  const [newProjectId, setNewProjectId] = useState<string>(projects[0]?.id ?? '');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newTags, setNewTags] = useState('');
  const [newImportance, setNewImportance] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [newEncrypt, setNewEncrypt] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<{
    type: 'sensitive' | 'duplicate' | 'conflict';
    message: string;
    reasons?: string[];
    requiresEncryptionOnly?: boolean;
  } | null>(null);

  // Add project form
  const [projName, setProjName] = useState('');
  const [projGoal, setProjGoal] = useState('');
  const [projArch, setProjArch] = useState('');

  // Edit form
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editReason, setEditReason] = useState('');

  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const q = search.trim();
    if (!q || !semanticEnabled) {
      setSemanticMatches(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/memories/semantic-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: q,
            layer: layerFilter,
            category: categoryFilter,
            projectId: projectFilter,
            approvedOnly: false,
            limit: 40,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { matches?: RetrievedMemory[] };
        if (!cancelled && Array.isArray(data.matches)) {
          setSemanticMatches(data.matches);
        }
      } catch {
        if (!cancelled) {
          setSemanticMatches(
            retrieveRelevantMemories(q, memories, {
              approvedOnly: false,
              limit: 40,
            })
          );
        }
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, semanticEnabled, layerFilter, categoryFilter, projectFilter, memories]);

  const semanticScoreById = useMemo(() => {
    const map = new Map<string, RetrievedMemory>();
    if (semanticMatches) {
      for (const m of semanticMatches) map.set(m.item.id, m);
    }
    return map;
  }, [semanticMatches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q && semanticEnabled && semanticMatches) {
      return semanticMatches.map((m) => m.item);
    }
    return memories.filter((m) => {
      const resolvedLayer = mapCategoryToLayer(m.category, m.layer);
      if (layerFilter !== 'all' && resolvedLayer !== layerFilter) return false;
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (projectFilter !== 'all' && m.projectId !== projectFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        (!m.encrypted && m.content.toLowerCase().includes(q)) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [memories, layerFilter, categoryFilter, projectFilter, search, semanticEnabled, semanticMatches]);

  const encryptedCount = useMemo(() => memories.filter((m) => m.encrypted).length, [memories]);
  const approvedCount = useMemo(() => memories.filter((m) => m.approved).length, [memories]);
  const vectorIndexedCount = useMemo(
    () => memories.filter((m) => !m.encrypted && Array.isArray(m.localEmbedding) && m.localEmbedding.length > 0).length,
    [memories]
  );

  const projectMap = useMemo(() => {
    const map = new Map<string, MemoryProject>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  const submitMemory = async (opts?: {
    encrypt?: boolean;
    confirmSensitive?: boolean;
    resolution?: 'create' | 'merge' | 'force';
  }) => {
    const res = await fetch('/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: newCategory,
        layer: newLayer,
        projectId: newProjectId || undefined,
        title: newTitle.trim(),
        content: newContent.trim(),
        tags: newTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        importance: newImportance,
        encrypt: opts?.encrypt ?? newEncrypt,
        confirmSensitive: opts?.confirmSensitive ?? false,
        resolution: opts?.resolution ?? 'create',
      }),
    });

    const data = await res.json();
    if (res.status === 409) {
      if (data.requiresSensitiveConfirmation) {
        setPendingConflict({
          type: 'sensitive',
          message: data.message,
          reasons: data.reasons,
          requiresEncryptionOnly: Boolean(data.requiresEncryptionOnly),
        });
        return;
      }
      if (data.conflictDetected || data.duplicateDetected) {
        setPendingConflict({
          type: data.conflictDetected ? 'conflict' : 'duplicate',
          message: data.message,
        });
        return;
      }
    }

    if (!res.ok) {
      setStatusNotice(data.error || 'Failed to save memory.');
      return;
    }

    setPendingConflict(null);
    setNewTitle('');
    setNewContent('');
    setNewTags('');
    setNewImportance(4);
    setNewEncrypt(false);
    setShowAddModal(false);
    setStatusNotice(`Saved "${data.title}" to ${mapCategoryToLayer(data.category, data.layer)} memory.`);
    await onRefreshState();
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    await submitMemory();
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !projGoal.trim()) return;
    const res = await fetch('/api/memories/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: projName.trim(),
        goal: projGoal.trim(),
        architecture: projArch.trim() || undefined,
      }),
    });
    if (res.ok) {
      const created = (await res.json()) as MemoryProject;
      setProjName('');
      setProjGoal('');
      setProjArch('');
      setShowProjectModal(false);
      setProjectFilter(created.id);
      setNewProjectId(created.id);
      setStatusNotice(`Created isolated project workspace "${created.name}".`);
      await onRefreshState();
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : parsed.memories;
      if (!Array.isArray(list)) {
        setStatusNotice('Invalid JSON format: expected a memories array.');
        return;
      }
      const res = await fetch('/api/memories/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memories: list }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed.');
      setStatusNotice(`Imported ${data.imported} memory record(s).`);
      await onRefreshState();
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Unable to parse import file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleClearAll = async () => {
    const res = await fetch('/api/memories/clear-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmed: true }),
    });
    setShowClearAllModal(false);
    if (res.ok) {
      const data = await res.json();
      setStatusNotice(`Cleared ${data.clearedCount} memory record(s).`);
      await onRefreshState();
    }
  };

  const startEdit = (item: MemoryItem) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditContent(item.content);
    setEditReason('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editContent.trim()) return;
    await onUpdateMemory(editingItem.id, {
      title: editTitle.trim(),
      content: editContent.trim(),
      reason: editReason.trim() || 'User correction',
    });
    setEditingItem(null);
  };

  const handleDeleteRequest = async (item: MemoryItem) => {
    if (permissions.requireConfirmForDestructiveMemory) {
      setConfirmDeleteItem(item);
    } else {
      await onDeleteMemory(item.id);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-8 text-[#F4F7F5]">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header & Master Controls */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Multi-Layer Memory &amp; Knowledge Brain
            </h2>
            <p className="mt-1 text-sm text-white/60">
              Five-layer persistent memory with project isolation, conflict detection, and AES-256-GCM encryption for sensitive records.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-white/55">
              <span className="tabular-nums font-medium text-white">
                {memories.length} Total
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{approvedCount} Approved</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{vectorIndexedCount} Vector Indexed (128d)</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{projects.length} Projects</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{encryptedCount} Encrypted</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={permissions.memoryEnabled}
              onClick={() => onUpdatePermissions({ memoryEnabled: !permissions.memoryEnabled })}
              className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                permissions.memoryEnabled
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                  : 'border-amber-400/35 bg-amber-500/15 text-amber-200'
              }`}
            >
              Memory Recall: {permissions.memoryEnabled ? 'Enabled' : 'Paused'}
            </button>

            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleImportJson}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5 text-emerald-300" />
              <span>Import</span>
            </button>

            <a
              href="/api/memories/export"
              download="omegax-memory-export.json"
              className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-emerald-300" />
              <span>Export</span>
            </a>

            <button
              type="button"
              onClick={() => setShowProjectModal(true)}
              className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5 text-amber-300" />
              <span>New Project</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPendingConflict(null);
                setShowAddModal(true);
              }}
              className="glass-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Memory</span>
            </button>

            {memories.length > 0 && (
              <button
                type="button"
                onClick={() => setShowClearAllModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/35 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-200 hover:bg-red-500/20 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>

        {statusNotice && (
          <div className="flex items-center justify-between rounded-2xl border border-emerald-400/30 bg-emerald-500/12 px-4 py-2.5 text-xs text-emerald-200">
            <span>{statusNotice}</span>
            <button type="button" onClick={() => setStatusNotice(null)} aria-label="Dismiss notice">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Layer Tabs */}
        <div className="glass-card flex flex-wrap items-center gap-1 rounded-2xl p-1">
          {LAYERS.map((layer) => (
            <button
              key={layer.id}
              type="button"
              onClick={() => setLayerFilter(layer.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                layerFilter === layer.id
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                  : 'text-white/60 hover:text-white border border-transparent'
              }`}
            >
              {layer.label}
            </button>
          ))}
        </div>

        {/* Project, Category & Search Controls */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label htmlFor="memory-project-filter" className="sr-only">
              Filter by project
            </label>
            <select
              id="memory-project-filter"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="glass-input w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value="all">All Projects (Isolated &amp; Global)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Project: {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="memory-category-filter" className="sr-only">
              Filter by category
            </label>
            <select
              id="memory-category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | MemoryCategory)}
              className="glass-input w-full rounded-xl px-3 py-2 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
              <label htmlFor="memory-search" className="sr-only">
                Search memories semantically
              </label>
              <input
                id="memory-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Semantic vector search (context, preferences, facts)..."
                className="glass-input w-full rounded-xl py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => setSemanticEnabled((v) => !v)}
              title="Toggle 128d semantic vector cosine search"
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                semanticEnabled
                  ? 'border-emerald-400/40 bg-emerald-500/18 text-emerald-200'
                  : 'glass-btn-secondary'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Vector</span>
            </button>
            <button
              type="button"
              disabled={reindexingVectors}
              onClick={async () => {
                setReindexingVectors(true);
                try {
                  const res = await fetch('/api/memories/reindex-vectors', { method: 'POST' });
                  const data = await res.json();
                  if (res.ok) {
                    setStatusNotice(
                      `Indexed ${data.reindexed} memory vector(s) (${data.dimension}d ${data.model}).`
                    );
                    await onRefreshState();
                  }
                } finally {
                  setReindexingVectors(false);
                }
              }}
              title="Rebuild Room-compatible lightweight embeddings"
              className="glass-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${reindexingVectors ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Memory List */}
        {filtered.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center">
            <h3 className="font-display text-base font-semibold text-white">
              No matching memory records
            </h3>
            <p className="mt-1 text-sm text-white/55">
              Add a new memory, import a JSON bundle, or adjust your layer/project filter.
            </p>
          </div>
        ) : (
          <div className="glass-card divide-y divide-white/[0.08] overflow-hidden rounded-2xl">
            {filtered.map((item) => {
              const resolvedLayer = mapCategoryToLayer(item.category, item.layer);
              const proj = item.projectId ? projectMap.get(item.projectId) : undefined;
              const isRevealed = Boolean(revealedIds[item.id]);

              return (
                <div key={item.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-semibold text-white">
                          {item.title}
                        </h3>
                        {item.encrypted && (
                          <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                        )}
                        {semanticScoreById.has(item.id) && (
                          <span className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-emerald-200">
                            {semanticScoreById.get(item.id)!.matchType === 'semantic'
                              ? `Semantic ${Math.round((semanticScoreById.get(item.id)!.semanticScore ?? semanticScoreById.get(item.id)!.score) * 100)}%`
                              : `Lexical ${Math.round(semanticScoreById.get(item.id)!.score * 100)}%`}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-white/50">
                        <span className="capitalize font-medium text-emerald-300">
                          {resolvedLayer.replace('_', '-')} layer
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{item.category}</span>
                        {proj && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Project: {proj.name}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Importance {item.importance}/5</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.approved ? 'Approved' : 'Paused'}</span>
                        {item.encrypted && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300">
                              AES-256-GCM Protected (Excluded from External Cloud)
                            </span>
                          </>
                        )}
                        {item.revisions.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{item.revisions.length} revision(s)</span>
                          </>
                        )}
                        {item.tags.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.tags.join(', ')}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {item.encrypted && (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className="glass-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0"
                        >
                          {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          <span>{isRevealed ? 'Hide' : 'Reveal'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onUpdateMemory(item.id, { approved: !item.approved })}
                        className="glass-btn-secondary rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0"
                      >
                        {item.approved ? 'Pause' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="rounded-lg p-1.5 text-white/55 hover:bg-white/[0.08] hover:text-white"
                        aria-label={`Correct memory "${item.title}"`}
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRequest(item)}
                        className="rounded-lg p-1.5 text-white/55 hover:bg-red-500/15 hover:text-red-300"
                        aria-label={`Delete memory "${item.title}"`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-2.5 text-sm leading-relaxed text-white/80">
                    {item.encrypted && !isRevealed
                      ? '•••••••••••••••••••••••••••••••• (encrypted sensitive record — click Reveal to inspect)'
                      : item.content}
                  </p>

                  {item.revisions.length > 0 && (
                    <div className="mt-3 text-xs text-white/45">
                      Latest correction: {item.revisions[item.revisions.length - 1].reason}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Memory Modal */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add memory record"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="glass-panel w-full max-w-lg rounded-2xl p-6"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">
                Store Approved Memory
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="text-white/55 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="add-mem-category" className="block text-xs font-medium text-white/70">
                    Category
                  </label>
                  <select
                    id="add-mem-category"
                    value={newCategory}
                    onChange={(e) => {
                      const cat = e.target.value as MemoryCategory;
                      setNewCategory(cat);
                      setNewLayer(mapCategoryToLayer(cat));
                    }}
                    className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                  >
                    <option value="preference">Preference</option>
                    <option value="instruction">Instruction</option>
                    <option value="project">Project</option>
                    <option value="ongoing_task">Ongoing Task</option>
                    <option value="decision">Decision</option>
                    <option value="knowledge">Knowledge</option>
                    <option value="summary">Summary</option>
                    <option value="correction">Correction</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="add-mem-layer" className="block text-xs font-medium text-white/70">
                    Memory Layer
                  </label>
                  <select
                    id="add-mem-layer"
                    value={newLayer}
                    onChange={(e) => setNewLayer(e.target.value as MemoryLayer)}
                    className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                  >
                    <option value="short_term">Short-Term</option>
                    <option value="long_term">Long-Term</option>
                    <option value="project">Project</option>
                    <option value="knowledge">Knowledge</option>
                    <option value="episodic">Episodic</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="add-mem-project" className="block text-xs font-medium text-white/70">
                    Isolated Project (Optional)
                  </label>
                  <select
                    id="add-mem-project"
                    value={newProjectId}
                    onChange={(e) => setNewProjectId(e.target.value)}
                    className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                  >
                    <option value="">Global (No Project)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="add-mem-importance" className="block text-xs font-medium text-white/70">
                    Importance (1-5)
                  </label>
                  <select
                    id="add-mem-importance"
                    value={newImportance}
                    onChange={(e) => setNewImportance(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                    className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                  >
                    <option value={5}>5 - Critical</option>
                    <option value={4}>4 - High</option>
                    <option value={3}>3 - Standard</option>
                    <option value={2}>2 - Low</option>
                    <option value={1}>1 - Minor</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="add-mem-title" className="block text-xs font-medium text-white/70">
                  Title
                </label>
                <input
                  id="add-mem-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Backend Database Choice"
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="add-mem-content" className="block text-xs font-medium text-white/70">
                  Memory Content
                </label>
                <textarea
                  id="add-mem-content"
                  rows={3}
                  required
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Specify the preference, project detail, or verified fact..."
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="add-mem-tags" className="block text-xs font-medium text-white/70">
                  Tags (comma-separated)
                </label>
                <input
                  id="add-mem-tags"
                  type="text"
                  value={newTags}
                  onChange={(e) => setNewTags(e.target.value)}
                  placeholder="architecture, postgres, android"
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-white/75">
                <input
                  type="checkbox"
                  checked={newEncrypt}
                  onChange={(e) => setNewEncrypt(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Encrypt with AES-256-GCM and exclude from external model prompts</span>
              </label>

              {pendingConflict && (
                <div className="rounded-xl border border-amber-400/35 bg-amber-500/12 p-3 text-xs text-amber-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="space-y-2">
                      <div>{pendingConflict.message}</div>
                      <div className="flex flex-wrap gap-2">
                        {pendingConflict.type === 'sensitive' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => submitMemory({ encrypt: true })}
                              className="glass-btn-primary rounded-lg px-2.5 py-1 font-medium"
                            >
                              Encrypt &amp; Save
                            </button>
                            {!pendingConflict.requiresEncryptionOnly && (
                              <button
                                type="button"
                                onClick={() => submitMemory({ confirmSensitive: true })}
                                className="glass-btn-secondary rounded-lg px-2.5 py-1 font-medium"
                              >
                                Save Unencrypted
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => submitMemory({ resolution: 'merge' })}
                              className="glass-btn-primary rounded-lg px-2.5 py-1 font-medium"
                            >
                              Update Existing Record
                            </button>
                            <button
                              type="button"
                              onClick={() => submitMemory({ resolution: 'force' })}
                              className="glass-btn-secondary rounded-lg px-2.5 py-1 font-medium"
                            >
                              Save Separately
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="glass-btn-secondary rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="glass-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Save Memory</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Project Modal */}
      {showProjectModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create memory project"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleCreateProject}
            className="glass-panel w-full max-w-md rounded-2xl p-6"
          >
            <h3 className="font-display text-base font-semibold text-white">
              Create Isolated Memory Project
            </h3>
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="proj-name" className="block text-xs font-medium text-white/70">
                  Project Name
                </label>
                <input
                  id="proj-name"
                  type="text"
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="e.g., FinTech Android App"
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="proj-goal" className="block text-xs font-medium text-white/70">
                  Project Goal
                </label>
                <textarea
                  id="proj-goal"
                  rows={2}
                  required
                  value={projGoal}
                  onChange={(e) => setProjGoal(e.target.value)}
                  placeholder="Main deliverable or scope..."
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="proj-arch" className="block text-xs font-medium text-white/70">
                  Architecture Summary
                </label>
                <input
                  id="proj-arch"
                  type="text"
                  value={projArch}
                  onChange={(e) => setProjArch(e.target.value)}
                  placeholder="Clean Architecture / Jetpack Compose / Room"
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowProjectModal(false)}
                className="glass-btn-secondary rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="glass-btn-primary rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                Create Project
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Clear All Confirmation Modal */}
      {showClearAllModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm clear all memories"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="glass-panel w-full max-w-md rounded-2xl p-6">
            <h3 className="font-display text-base font-semibold text-white">
              Clear All Stored Memories?
            </h3>
            <p className="mt-2 text-sm text-white/65">
              This will permanently remove all {memories.length} memory record(s) across all layers. Export a JSON backup first if needed.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearAllModal(false)}
                className="glass-btn-secondary rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="rounded-xl border border-red-400/40 bg-red-500/80 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-500"
              >
                Yes, Clear All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Correct Modal */}
      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Correct memory record"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSaveEdit}
            className="glass-panel w-full max-w-lg rounded-2xl p-6"
          >
            <h3 className="font-display text-base font-semibold text-white">
              Correct &amp; Revise Memory
            </h3>
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="edit-mem-title" className="block text-xs font-medium text-white/70">
                  Title
                </label>
                <input
                  id="edit-mem-title"
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-mem-content" className="block text-xs font-medium text-white/70">
                  Updated Content
                </label>
                <textarea
                  id="edit-mem-content"
                  rows={3}
                  required
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-mem-reason" className="block text-xs font-medium text-white/70">
                  Correction Reason (Audited)
                </label>
                <input
                  id="edit-mem-reason"
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Why is this being updated?"
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="glass-btn-secondary rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="glass-btn-primary rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                Save Revision
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Dialog for Destructive Memory Deletion */}
      {confirmDeleteItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm memory deletion"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="glass-panel w-full max-w-md rounded-2xl p-6">
            <h3 className="font-display text-base font-semibold text-white">
              Confirm Memory Deletion
            </h3>
            <p className="mt-2 text-sm text-white/65">
              Permanently delete &quot;{confirmDeleteItem.title}&quot;? This action is recorded in the audit log and cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="glass-btn-secondary rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteItem.id;
                  setConfirmDeleteItem(null);
                  await onDeleteMemory(id);
                }}
                className="rounded-xl border border-red-400/40 bg-red-500/80 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-500"
              >
                Delete Memory
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
