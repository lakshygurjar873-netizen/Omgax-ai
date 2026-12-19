import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  FileText,
  FolderOpen,
  FolderPlus,
  MessageSquare,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChatSession, LibraryItem, WorkspaceProject } from '../engine/types';
import { ConfirmDialog } from './ConfirmDialog';

interface ProjectsWorkspaceProps {
  projects: WorkspaceProject[];
  sessions: ChatSession[];
  libraryItems: LibraryItem[];
  onRefreshState: () => Promise<void>;
  onStartProjectChat: (projectId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onUseLibraryItemInChat: (item: LibraryItem, projectId?: string) => void;
}

export function ProjectsWorkspace({
  projects,
  sessions,
  libraryItems,
  onRefreshState,
  onStartProjectChat,
  onSelectSession,
  onUseLibraryItemInChat,
}: ProjectsWorkspaceProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id ?? '');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newInstructions, setNewInstructions] = useState('');

  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editInstructions, setEditInstructions] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceProject | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? projects[0] ?? null;

  useEffect(() => {
    if (selectedProject) {
      setSelectedProjectId(selectedProject.id);
      setEditName(selectedProject.name);
      setEditDesc(selectedProject.description);
      setEditInstructions(selectedProject.instructions);
    } else {
      setSelectedProjectId('');
      setEditName('');
      setEditDesc('');
      setEditInstructions('');
    }
  }, [selectedProject?.id, projects.length]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setError(null);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          instructions: newInstructions.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create project');
      setNewName('');
      setNewDesc('');
      setNewInstructions('');
      setCreating(false);
      await onRefreshState();
      if (data.project?.id) setSelectedProjectId(data.project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project');
    }
  };

  const handleSaveProject = async () => {
    if (!selectedProject || !editName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${selectedProject.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim(),
          instructions: editInstructions.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update project');
      await onRefreshState();
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save project');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete project');
      setDeleteTarget(null);
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete project');
    } finally {
      setDeleting(false);
    }
  };

  const handleUploadProjectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedProject) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('File exceeds 10 MB upload limit.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const str = String(reader.result ?? '');
          resolve(str.includes(',') ? str.split(',')[1] : str);
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/library/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          projectId: selectedProject.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'File upload failed');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const projectSessions = selectedProject
    ? sessions.filter((s) => s.projectId === selectedProject.id)
    : [];
  const projectFiles = selectedProject
    ? libraryItems.filter((item) => item.projectId === selectedProject.id)
    : [];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
            Projects Workspace
          </h2>
          <p className="mt-1 text-xs text-white/65 sm:text-sm">
            Organize chats, custom instructions, and project files with strict context isolation per
            project.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-100 hover:bg-emerald-500/25"
        >
          <FolderPlus className="h-4 w-4 text-teal-300" />
          <span>{creating ? 'Close' : 'New Project'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/35 bg-red-950/40 px-4 py-2.5 text-xs text-red-100">
          {error}
        </div>
      )}

      {creating && (
        <form
          onSubmit={handleCreateProject}
          className="glass-card space-y-3 rounded-2xl border border-teal-400/30 p-4"
        >
          <div className="font-display text-sm font-semibold text-white">Create Isolated Project</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-proj-name" className="block text-xs text-white/70">
                Project Name
              </label>
              <input
                id="new-proj-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Alpha Backend Migration"
                className="mt-1 w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white focus:border-teal-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-proj-desc" className="block text-xs text-white/70">
                Description
              </label>
              <input
                id="new-proj-desc"
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Short summary of goals"
                className="mt-1 w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white focus:border-teal-400/60 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label htmlFor="new-proj-inst" className="block text-xs text-white/70">
              Project Instructions (applied strictly inside this project)
            </label>
            <textarea
              id="new-proj-inst"
              rows={3}
              value={newInstructions}
              onChange={(e) => setNewInstructions(e.target.value)}
              placeholder="e.g., Always respond with PostgreSQL 16 examples and strict TypeScript types."
              className="mt-1 w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white focus:border-teal-400/60 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded-xl border border-white/[0.12] px-3 py-1.5 text-xs text-white/75 hover:bg-white/[0.08]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Create Project
            </button>
          </div>
        </form>
      )}

      {projects.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center">
          <FolderOpen className="mx-auto h-9 w-9 text-teal-300/75" />
          <div className="mt-3 font-display text-base font-medium text-white">
            No Projects Yet
          </div>
          <p className="mt-1 text-xs text-white/60">
            Create your first project to isolate instructions, project files, and topic-specific chats.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]">
          {/* Project List */}
          <div className="space-y-1.5">
            {projects.map((p) => {
              const active = selectedProject?.id === p.id;
              const chatCount = sessions.filter((s) => s.projectId === p.id).length;
              const fileCount = libraryItems.filter((i) => i.projectId === p.id).length;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedProjectId(p.id)}
                  className={`flex w-full items-start justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition-colors ${
                    active
                      ? 'border-teal-400/45 bg-emerald-500/14 text-white'
                      : 'border-white/[0.08] bg-white/[0.03] text-white/75 hover:border-white/[0.15] hover:text-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{p.name}</div>
                    <div className="mt-0.5 text-[11px] text-white/50">
                      {chatCount} chat{chatCount === 1 ? '' : 's'} · {fileCount} file
                      {fileCount === 1 ? '' : 's'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Project Details */}
          {selectedProject && (
            <div className="space-y-5">
              <div className="glass-card space-y-4 rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display text-sm font-semibold text-emerald-300">
                    Project Settings &amp; Instructions
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStartProjectChat(selectedProject.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>New Chat in Project</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(selectedProject)}
                      aria-label={`Delete project ${selectedProject.name}`}
                      className="rounded-xl border border-red-400/25 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="edit-proj-name" className="block text-xs text-white/65">
                      Name
                    </label>
                    <input
                      id="edit-proj-name"
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.12] bg-black/45 px-3 py-2 text-sm text-white focus:border-teal-400/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-proj-desc" className="block text-xs text-white/65">
                      Description
                    </label>
                    <input
                      id="edit-proj-desc"
                      type="text"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.12] bg-black/45 px-3 py-2 text-sm text-white focus:border-teal-400/60 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="edit-proj-inst" className="block text-xs text-white/65">
                    Isolated Instructions (never shared outside this project)
                  </label>
                  <textarea
                    id="edit-proj-inst"
                    rows={3}
                    value={editInstructions}
                    onChange={(e) => setEditInstructions(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/[0.12] bg-black/45 px-3 py-2 text-sm text-white focus:border-teal-400/60 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={saving || !editName.trim()}
                    onClick={() => void handleSaveProject()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-40"
                  >
                    {savedFlag ? (
                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>{savedFlag ? 'Saved' : saving ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </div>
              </div>

              {/* Project Chats & Files */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="glass-card rounded-2xl p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="font-display text-sm font-semibold text-white">
                      Project Chats ({projectSessions.length})
                    </div>
                  </div>
                  {projectSessions.length === 0 ? (
                    <p className="text-xs text-white/55">
                      No chats inside this project yet. Start one with &ldquo;New Chat in Project&rdquo;.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {projectSessions.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onSelectSession(s.id)}
                          className="flex w-full items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-left text-xs text-white/85 hover:border-teal-400/35 hover:text-white"
                        >
                          <MessageSquare className="h-3.5 w-3.5 shrink-0 text-teal-300" />
                          <span className="min-w-0 flex-1 truncate">{s.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="glass-card rounded-2xl p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="font-display text-sm font-semibold text-white">
                      Project Files ({projectFiles.length})
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.md,.json,image/*"
                      className="hidden"
                      onChange={handleUploadProjectFile}
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.14] bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-white/85 hover:border-teal-400/40"
                    >
                      <Upload className="h-3 w-3 text-teal-300" />
                      <span>{uploading ? 'Uploading...' : 'Attach File'}</span>
                    </button>
                  </div>
                  {projectFiles.length === 0 ? (
                    <p className="text-xs text-white/55">
                      Attach documents or images scoped strictly to this project.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {projectFiles.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                            <span className="truncate text-white/85">{item.title}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onUseLibraryItemInChat(item, selectedProject.id)}
                            className="shrink-0 rounded-lg border border-teal-400/30 bg-emerald-500/12 px-2 py-0.5 text-[11px] text-emerald-200 hover:bg-emerald-500/20"
                          >
                            Use in Chat
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Project"
        description={
          deleteTarget
            ? `Delete project "${deleteTarget.name}"? Existing chats will remain in your general history without project isolation.`
            : ''
        }
        confirmLabel="Delete Project"
        busy={deleting}
        onConfirm={handleDeleteProject}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
