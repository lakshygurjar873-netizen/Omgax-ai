import type { Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  analyzeDocumentLocally,
  chunkDocumentText,
  computeSimpleContentHash,
  validateDocumentUpload,
} from '../engine/documentEngine';
import {
  DocumentRecord,
  LibraryItem,
  LibraryItemKind,
  WorkspaceProject,
} from '../engine/types';
import { parseUploadedDocumentBuffer } from './documentFiles';
import { omegaxStore } from './store';

const LIBRARY_STORAGE_DIR = path.resolve(process.cwd(), '.omegax-workspace/library');
const GENERATED_MEDIA_DIR = path.resolve(process.cwd(), '.omegax-workspace/generated');

function ensureLibraryDir() {
  if (!fs.existsSync(LIBRARY_STORAGE_DIR)) {
    fs.mkdirSync(LIBRARY_STORAGE_DIR, { recursive: true });
  }
}

function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName || 'file.txt').replace(/[^a-zA-Z0-9._-]+/g, '_');
  return base.slice(0, 120) || 'file.txt';
}

function inferMimeTypeFromName(fileName: string, fallback = 'application/octet-stream'): string {
  const ext = path.extname(fileName).toLowerCase();
  const map: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.mp4': 'video/mp4',
  };
  return map[ext] || fallback;
}

export function resolveSafeStoredLibraryPath(relOrAbsPath?: string): string | null {
  if (!relOrAbsPath) return null;
  const resolved = path.isAbsolute(relOrAbsPath)
    ? path.resolve(relOrAbsPath)
    : path.resolve(LIBRARY_STORAGE_DIR, relOrAbsPath);
  if (!resolved.startsWith(`${LIBRARY_STORAGE_DIR}${path.sep}`)) {
    return null;
  }
  return resolved;
}

export function registerWorkspaceRoutes(app: Express): void {
  ensureLibraryDir();

  // ========================
  // PROJECTS CRUD
  // ========================
  app.get('/api/projects', (_req, res) => {
    const state = omegaxStore.getState();
    const projects = state.projects ?? [];
    res.json({ projects });
  });

  app.post('/api/projects', (req, res) => {
    const { name, description = '', instructions = '' } = req.body as {
      name?: string;
      description?: string;
      instructions?: string;
    };
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 80) : '';
    if (!cleanName) {
      res.status(400).json({ error: 'Project name is required.' });
      return;
    }

    const now = new Date().toISOString();
    const project: WorkspaceProject = {
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      description: typeof description === 'string' ? description.trim().slice(0, 320) : '',
      instructions: typeof instructions === 'string' ? instructions.trim().slice(0, 4000) : '',
      createdAt: now,
      updatedAt: now,
    };

    const state = omegaxStore.getState();
    state.projects = [project, ...(state.projects ?? [])];
    omegaxStore.addAuditLog({
      action: 'project_create',
      actor: 'user',
      status: 'allowed',
      detail: `Created isolated project "${project.name}".`,
    });
    res.json({ project, projects: state.projects });
  });

  app.patch('/api/projects/:id', (req, res) => {
    const state = omegaxStore.getState();
    const projects = state.projects ?? [];
    const idx = projects.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const { name, description, instructions } = req.body as {
      name?: string;
      description?: string;
      instructions?: string;
    };
    const existing = projects[idx];
    const cleanName =
      typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : existing.name;

    const updated: WorkspaceProject = {
      ...existing,
      name: cleanName,
      description:
        typeof description === 'string' ? description.trim().slice(0, 320) : existing.description,
      instructions:
        typeof instructions === 'string' ? instructions.trim().slice(0, 4000) : existing.instructions,
      updatedAt: new Date().toISOString(),
    };
    projects[idx] = updated;
    state.projects = projects;
    omegaxStore.save();
    res.json({ project: updated, projects: state.projects });
  });

  app.delete('/api/projects/:id', (req, res) => {
    const state = omegaxStore.getState();
    const targetId = req.params.id;
    const existing = (state.projects ?? []).find((p) => p.id === targetId);
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const deleteChats = req.query.deleteChats === '1' || req.query.deleteChats === 'true';
    state.projects = (state.projects ?? []).filter((p) => p.id !== targetId);

    if (deleteChats) {
      state.sessions = state.sessions.filter((s) => s.projectId !== targetId);
    } else {
      state.sessions = state.sessions.map((s) => {
        if (s.projectId !== targetId) return s;
        const { projectId: _removed, ...rest } = s;
        return rest;
      });
    }

    state.documents = (state.documents ?? []).map((d) => {
      if (d.projectId !== targetId) return d;
      const { projectId: _removed, ...rest } = d;
      return rest;
    });

    state.libraryItems = (state.libraryItems ?? []).map((item) => {
      if (item.projectId !== targetId) return item;
      const { projectId: _removed, ...rest } = item;
      return rest;
    });

    omegaxStore.addAuditLog({
      action: 'project_delete',
      actor: 'user',
      status: 'allowed',
      detail: `Deleted project "${existing.name}" (${deleteChats ? 'removed project chats' : 'unlinked chats to global history'}).`,
    });
    res.json({ deletedId: targetId, projects: state.projects });
  });

  // ========================
  // LIBRARY CRUD & UPLOAD
  // ========================
  app.get('/api/library', (req, res) => {
    const state = omegaxStore.getState();
    const kind = typeof req.query.kind === 'string' ? req.query.kind : 'all';
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let items = [...(state.libraryItems ?? [])];
    if (kind !== 'all') {
      items = items.filter((item) => item.kind === kind);
    }
    if (projectId === 'global' || projectId === 'none') {
      items = items.filter((item) => !item.projectId);
    } else if (projectId !== 'all') {
      items = items.filter((item) => item.projectId === projectId);
    }
    if (q) {
      items = items.filter((item) => {
        const hay = `${item.title} ${item.fileName ?? ''} ${item.summary ?? ''} ${item.content ?? ''} ${(item.tags ?? []).join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
    }

    items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    res.json({ items });
  });

  app.post('/api/library', (req, res) => {
    const {
      kind = 'answer',
      title,
      content = '',
      summary = '',
      mimeType,
      fileName,
      mediaUrl,
      projectId,
      sourceSessionId,
      tags = [],
    } = req.body as {
      kind?: LibraryItemKind;
      title?: string;
      content?: string;
      summary?: string;
      mimeType?: string;
      fileName?: string;
      mediaUrl?: string;
      projectId?: string;
      sourceSessionId?: string;
      tags?: string[];
    };

    const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 120) : '';
    if (!cleanTitle) {
      res.status(400).json({ error: 'Library item title is required.' });
      return;
    }

    const allowedKinds: LibraryItemKind[] = ['document', 'image', 'research', 'ai_output', 'answer'];
    const resolvedKind: LibraryItemKind = allowedKinds.includes(kind) ? kind : 'answer';
    const now = new Date().toISOString();

    const item: LibraryItem = {
      id: `lib-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: resolvedKind,
      title: cleanTitle,
      content: typeof content === 'string' ? content.slice(0, 60000) : '',
      summary:
        typeof summary === 'string' && summary.trim()
          ? summary.trim().slice(0, 400)
          : typeof content === 'string'
            ? content.replace(/\s+/g, ' ').trim().slice(0, 220)
            : '',
      mimeType: mimeType || (resolvedKind === 'image' ? 'image/png' : 'text/markdown'),
      fileName: fileName ? sanitizeFilename(fileName) : undefined,
      mediaUrl: typeof mediaUrl === 'string' && mediaUrl.trim() ? mediaUrl.trim() : undefined,
      projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim() : undefined,
      sourceSessionId:
        typeof sourceSessionId === 'string' && sourceSessionId.trim()
          ? sourceSessionId.trim()
          : undefined,
      tags: Array.isArray(tags)
        ? tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 10)
        : [],
      createdAt: now,
      updatedAt: now,
    };

    const state = omegaxStore.getState();
    state.libraryItems = [item, ...(state.libraryItems ?? [])].slice(0, 250);
    omegaxStore.save();
    res.json({ item, items: state.libraryItems });
  });

  app.post('/api/library/upload', async (req, res) => {
    try {
      ensureLibraryDir();
      const {
        name,
        mimeType,
        base64Data,
        title,
        projectId,
        tags = [],
      } = req.body as {
        name?: string;
        mimeType?: string;
        base64Data?: string;
        title?: string;
        projectId?: string;
        tags?: string[];
      };

      if (!name || !base64Data || typeof base64Data !== 'string') {
        res.status(400).json({ error: 'File name and base64Data are required.' });
        return;
      }

      const cleanB64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(cleanB64, 'base64');
      if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
        res.status(400).json({ error: 'File size must be between 1 byte and 10 MB.' });
        return;
      }

      const safeFileName = sanitizeFilename(name);
      const resolvedMime = (mimeType || inferMimeTypeFromName(safeFileName)).toLowerCase();
      const isImage = resolvedMime.startsWith('image/');
      const itemId = `lib-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const storedRelName = `${itemId}-${safeFileName}`;
      const storedAbsPath = path.join(LIBRARY_STORAGE_DIR, storedRelName);

      let extractedText = '';
      let summary = '';
      let linkedDocId: string | undefined;

      if (isImage) {
        // Basic image magic-byte check for PNG/JPEG/WEBP/GIF
        const isPng = buffer[0] === 0x89 && buffer[1] === 0x50;
        const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8;
        const isGif = buffer.subarray(0, 4).toString('ascii') === 'GIF8';
        const isWebp =
          buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buffer.subarray(8, 12).toString('ascii') === 'WEBP';
        if (!isPng && !isJpg && !isGif && !isWebp) {
          res.status(400).json({ error: 'Invalid or corrupted image binary header.' });
          return;
        }
        fs.writeFileSync(storedAbsPath, buffer);
        summary = `Image file (${safeFileName}, ${Math.max(1, Math.round(buffer.length / 1024))} KB)`;
      } else {
        const validation = validateDocumentUpload({ name: safeFileName, sizeBytes: buffer.length });
        if (!validation.valid) {
          res.status(400).json({ error: validation.error || 'Unsupported file format.' });
          return;
        }
        const parsed = await parseUploadedDocumentBuffer({
          name: safeFileName,
          mimeType: resolvedMime,
          buffer,
        });
        fs.writeFileSync(storedAbsPath, buffer);
        extractedText = (parsed.extractedText || '').slice(0, 80000);
        summary =
          parsed.summary?.trim() ||
          extractedText.replace(/\s+/g, ' ').trim().slice(0, 240) ||
          `Document (${safeFileName})`;

        const state = omegaxStore.getState();
        const chunks = chunkDocumentText(extractedText || summary, 700);
        const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newDoc: DocumentRecord = {
          id: docId,
          name: safeFileName,
          mimeType: resolvedMime,
          sizeBytes: buffer.length,
          category: validation.category,
          pageCount: Math.max(1, chunks.reduce((mx, c) => Math.max(mx, c.page), 1)),
          extractedText: extractedText || summary,
          chunks,
          tables: parsed.tables,
          summary,
          contentHash: computeSimpleContentHash(extractedText || summary),
          parserUsed: parsed.parserUsed,
          embeddedAssetsNote: parsed.embeddedAssetsNote,
          spreadsheet: parsed.spreadsheet,
          projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim() : undefined,
          createdAt: new Date().toISOString(),
        };
        newDoc.analysis = analyzeDocumentLocally(newDoc);
        state.documents = [newDoc, ...(state.documents ?? [])].slice(0, 80);
        linkedDocId = docId;
      }

      const now = new Date().toISOString();
      const item: LibraryItem = {
        id: itemId,
        kind: isImage ? 'image' : 'document',
        title:
          typeof title === 'string' && title.trim()
            ? title.trim().slice(0, 120)
            : safeFileName,
        content: extractedText || undefined,
        summary,
        mimeType: resolvedMime,
        fileName: safeFileName,
        sizeBytes: buffer.length,
        storedFilePath: storedRelName,
        documentId: linkedDocId,
        mediaUrl: `/api/library/${itemId}/file`,
        projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim() : undefined,
        tags: Array.isArray(tags)
          ? tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 10)
          : [],
        createdAt: now,
        updatedAt: now,
      };

      const state = omegaxStore.getState();
      state.libraryItems = [item, ...(state.libraryItems ?? [])].slice(0, 250);
      omegaxStore.addAuditLog({
        action: 'library_upload',
        actor: 'user',
        status: 'allowed',
        detail: `Uploaded "${item.fileName}" into Library${item.projectId ? ` (project: ${item.projectId})` : ''}.`,
      });
      res.json({ item, items: state.libraryItems });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to upload file to Library.',
      });
    }
  });

  app.patch('/api/library/:id', (req, res) => {
    const state = omegaxStore.getState();
    const items = state.libraryItems ?? [];
    const idx = items.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Library item not found.' });
      return;
    }

    const { title, projectId, tags, content } = req.body as {
      title?: string;
      projectId?: string | null;
      tags?: string[];
      content?: string;
    };
    const existing = items[idx];
    const updated: LibraryItem = {
      ...existing,
      title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : existing.title,
      content: typeof content === 'string' ? content.slice(0, 60000) : existing.content,
      tags: Array.isArray(tags)
        ? tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 10)
        : existing.tags,
      updatedAt: new Date().toISOString(),
    };

    if (projectId === null || projectId === '') {
      delete updated.projectId;
    } else if (typeof projectId === 'string' && projectId.trim()) {
      updated.projectId = projectId.trim();
    }

    if (existing.documentId && projectId !== undefined) {
      state.documents = (state.documents ?? []).map((doc) => {
        if (doc.id !== existing.documentId) return doc;
        if (!updated.projectId) {
          const { projectId: _removed, ...rest } = doc;
          return rest;
        }
        return { ...doc, projectId: updated.projectId };
      });
    }

    items[idx] = updated;
    state.libraryItems = items;
    omegaxStore.save();
    res.json({ item: updated, items: state.libraryItems });
  });

  app.delete('/api/library/:id', (req, res) => {
    const state = omegaxStore.getState();
    const targetId = req.params.id;
    const existing = (state.libraryItems ?? []).find((i) => i.id === targetId);
    if (!existing) {
      res.status(404).json({ error: 'Library item not found.' });
      return;
    }

    if (existing.storedFilePath) {
      const absPath = resolveSafeStoredLibraryPath(existing.storedFilePath);
      if (absPath && fs.existsSync(absPath)) {
        try {
          fs.unlinkSync(absPath);
        } catch {
          // Ignore file removal race
        }
      }
    }

    state.libraryItems = (state.libraryItems ?? []).filter((i) => i.id !== targetId);
    if (existing.documentId) {
      state.documents = (state.documents ?? []).filter((d) => d.id !== existing.documentId);
    }

    omegaxStore.addAuditLog({
      action: 'library_delete',
      actor: 'user',
      status: 'allowed',
      detail: `Removed "${existing.title}" from Library.`,
    });
    res.json({ deletedId: targetId, items: state.libraryItems });
  });

  app.get('/api/library/:id/file', (req, res) => {
    const state = omegaxStore.getState();
    const item = (state.libraryItems ?? []).find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Library item not found.' });
      return;
    }

    if (item.storedFilePath) {
      const absPath = resolveSafeStoredLibraryPath(item.storedFilePath);
      if (absPath && fs.existsSync(absPath)) {
        res.setHeader(
          'Content-Type',
          item.mimeType || inferMimeTypeFromName(item.fileName || 'file.bin')
        );
        if (req.query.download === '1') {
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${sanitizeFilename(item.fileName || item.title)}"`
          );
        }
        res.sendFile(absPath);
        return;
      }
    }

    // If it references a locally generated image/video under /api/media/generated/
    if (item.mediaUrl && item.mediaUrl.startsWith('/api/media/generated/')) {
      const fileName = path.basename(item.mediaUrl);
      const genPath = path.resolve(GENERATED_MEDIA_DIR, fileName);
      if (genPath.startsWith(`${GENERATED_MEDIA_DIR}${path.sep}`) && fs.existsSync(genPath)) {
        res.sendFile(genPath);
        return;
      }
    }

    // Fallback: serve text/markdown content cleanly
    const textContent = item.content || item.summary || item.title;
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    if (req.query.download === '1') {
      const dlName = `${sanitizeFilename(item.title)}.md`;
      res.setHeader('Content-Disposition', `attachment; filename="${dlName}"`);
    }
    res.send(textContent);
  });
}
