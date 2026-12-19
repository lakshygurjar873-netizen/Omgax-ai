import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Library,
  MessageSquarePlus,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { LibraryItem, LibraryItemKind, WorkspaceProject } from '../engine/types';
import { ConfirmDialog } from './ConfirmDialog';
import { MarkdownRenderer } from './MarkdownRenderer';

interface LibraryWorkspaceProps {
  items: LibraryItem[];
  projects: WorkspaceProject[];
  onRefreshState: () => Promise<void>;
  onUseInChat: (item: LibraryItem) => void;
}

const KIND_TABS: Array<{ id: 'all' | LibraryItemKind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'document', label: 'Documents' },
  { id: 'image', label: 'Images' },
  { id: 'research', label: 'Research' },
  { id: 'answer', label: 'Saved Answers' },
];

export function LibraryWorkspace({
  items,
  projects,
  onRefreshState,
  onUseInChat,
}: LibraryWorkspaceProps) {
  const [kindFilter, setKindFilter] = useState<'all' | LibraryItemKind>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewItem, setPreviewItem] = useState<LibraryItem | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<LibraryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
        if (projectFilter === 'global' && item.projectId) return false;
        if (projectFilter !== 'all' && projectFilter !== 'global' && item.projectId !== projectFilter) {
          return false;
        }
        if (q) {
          const hay = `${item.title} ${item.fileName ?? ''} ${item.summary ?? ''} ${item.content ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [items, kindFilter, projectFilter, searchQuery]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of Array.from(files).slice(0, 3)) {
        if (file.size > 10 * 1024 * 1024) {
          throw new Error(`"${file.name}" exceeds 10 MB limit.`);
        }
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const str = String(reader.result ?? '');
            resolve(str.includes(',') ? str.split(',')[1] : str);
          };
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(file);
        });
        const targetProjectId =
          projectFilter !== 'all' && projectFilter !== 'global' ? projectFilter : undefined;
        const res = await fetch('/api/library/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            base64Data,
            projectId: targetProjectId,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Upload failed');
      }
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload file');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveRename = async (item: LibraryItem) => {
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingId(null);
      return;
    }
    setError(null);
    try {
      const res = await fetch(`/api/library/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: clean }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Rename failed');
      setRenamingId(null);
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to rename item');
    }
  };

  const handleMoveProject = async (item: LibraryItem, projectId: string | null) => {
    setError(null);
    try {
      const res = await fetch(`/api/library/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update project assignment');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to move item');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/library/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      if (previewItem?.id === deleteTarget.id) setPreviewItem(null);
      setDeleteTarget(null);
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete item');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
            Knowledge Library
          </h2>
          <p className="mt-1 text-xs text-white/65 sm:text-sm">
            Upload, preview, organize, and reuse documents, images, research briefs, and saved chat
            answers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.md,.json,image/*"
            className="hidden"
            onChange={handleUpload}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-40"
          >
            <Upload className="h-4 w-4 text-teal-300" />
            <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/35 bg-red-950/40 px-4 py-2.5 text-xs text-red-100">
          {error}
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {KIND_TABS.map((tab) => {
            const active = kindFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-teal-400/45 bg-emerald-500/18 text-white'
                    : 'border-white/[0.1] bg-white/[0.03] text-white/70 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {projects.length > 0 && (
            <select
              aria-label="Filter library by project"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="rounded-xl border border-white/[0.12] bg-black/60 px-3 py-1.5 text-xs text-white focus:border-teal-400/50 focus:outline-none"
            >
              <option value="all">All Scopes</option>
              <option value="global">General Library</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Project: {p.name}
                </option>
              ))}
            </select>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search library..."
              aria-label="Search library"
              className="w-52 rounded-xl border border-white/[0.12] bg-white/[0.04] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-white/40 focus:border-teal-400/50 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Items Grid */}
      {filteredItems.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center">
          <Library className="mx-auto h-9 w-9 text-teal-300/75" />
          <div className="mt-3 font-display text-base font-medium text-white">
            Your Library is Empty
          </div>
          <p className="mt-1 text-xs text-white/60">
            Upload documents or images here, or save useful OMEGAX answers directly from Chat.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {filteredItems.map((item) => {
            const projectName = item.projectId
              ? projects.find((p) => p.id === item.projectId)?.name
              : undefined;
            const isRenaming = renamingId === item.id;
            return (
              <div
                key={item.id}
                className="glass-card flex flex-col justify-between gap-3 rounded-2xl border border-white/[0.09] p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-teal-300">
                        {item.kind === 'image' ? (
                          <ImageIcon className="h-4 w-4" />
                        ) : item.kind === 'research' ? (
                          <Sparkles className="h-4 w-4" />
                        ) : (
                          <FileText className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleSaveRename(item);
                                if (e.key === 'Escape') setRenamingId(null);
                              }}
                              aria-label="Rename library item"
                              className="w-full rounded-lg border border-teal-400/50 bg-black/60 px-2 py-1 text-xs text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveRename(item)}
                              aria-label="Confirm rename"
                              className="rounded-lg bg-emerald-600 p-1 text-white"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="truncate text-sm font-medium text-white">
                            {item.title}
                          </div>
                        )}
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-white/50">
                          <span className="capitalize">{item.kind.replace('_', ' ')}</span>
                          {item.sizeBytes ? (
                            <span>· {Math.max(1, Math.round(item.sizeBytes / 1024))} KB</span>
                          ) : null}
                          {projectName && (
                            <span className="inline-flex items-center gap-1 text-emerald-300/90">
                              · <FolderOpen className="h-3 w-3" /> {projectName}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {item.kind === 'image' && (item.mediaUrl || item.storedFilePath) && (
                    <div className="mt-3 overflow-hidden rounded-xl border border-white/[0.08] bg-black/50">
                      <img
                        src={item.mediaUrl || `/api/library/${item.id}/file`}
                        alt={item.title}
                        className="max-h-40 w-full object-contain"
                      />
                    </div>
                  )}

                  {item.summary && (
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-white/70">
                      {item.summary}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/85 hover:border-teal-400/40"
                    >
                      <Eye className="h-3 w-3 text-teal-300" />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUseInChat(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-100 hover:bg-emerald-500/25"
                    >
                      <MessageSquarePlus className="h-3 w-3" />
                      <span>Use in Chat</span>
                    </button>

                    <a
                      href={`/api/library/${item.id}/file?download=1`}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] px-2 py-1 text-[11px] text-white/75 hover:bg-white/[0.06] hover:text-white"
                      aria-label={`Download ${item.title}`}
                    >
                      <Download className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="flex items-center gap-1">
                    {projects.length > 0 && (
                      <select
                        aria-label={`Assign ${item.title} to project`}
                        value={item.projectId ?? ''}
                        onChange={(e) =>
                          void handleMoveProject(item, e.target.value ? e.target.value : null)
                        }
                        className="max-w-[115px] rounded-lg border border-white/[0.1] bg-black/50 px-1.5 py-1 text-[10.5px] text-white/75 focus:outline-none"
                      >
                        <option value="">General</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(item.id);
                        setRenameDraft(item.title);
                      }}
                      aria-label={`Rename ${item.title}`}
                      className="rounded-lg p-1.5 text-white/50 hover:bg-white/[0.08] hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Delete ${item.title}`}
                      className="rounded-lg p-1.5 text-white/50 hover:bg-red-500/15 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* In-App Preview Modal */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewItem.title}`}
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="glass-panel flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-white/[0.12] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate font-display text-sm font-semibold text-white">
                  {previewItem.title}
                </h3>
                <p className="text-[11px] text-white/50">
                  {previewItem.fileName || previewItem.kind}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onUseInChat(previewItem);
                    setPreviewItem(null);
                  }}
                  className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  Use in Chat
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="Close preview"
                  className="rounded-lg p-1.5 text-white/60 hover:bg-white/[0.08] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {previewItem.kind === 'image' ? (
                <img
                  src={previewItem.mediaUrl || `/api/library/${previewItem.id}/file`}
                  alt={previewItem.title}
                  className="mx-auto max-h-[65vh] rounded-xl object-contain"
                />
              ) : (
                <div className="space-y-4">
                  {previewItem.mimeType === 'application/pdf' && previewItem.storedFilePath && (
                    <iframe
                      title={previewItem.title}
                      src={`/api/library/${previewItem.id}/file`}
                      className="h-80 w-full rounded-xl border border-white/[0.1] bg-black/50"
                    />
                  )}
                  <div className="text-sm text-white/90">
                    <MarkdownRenderer
                      content={
                        previewItem.content ||
                        previewItem.summary ||
                        'No readable text preview available.'
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Library Item"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.title}" from your Knowledge Library? This will also delete any stored copy of this file.`
            : ''
        }
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
