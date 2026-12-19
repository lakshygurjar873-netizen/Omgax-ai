import { classifyMemoryProjectNamespace } from './memoryEngine';
import { DocumentRecord, LibraryItem, MemoryItem, WorkspaceProject } from './types';

export interface IsolatedProjectContext {
  project?: WorkspaceProject;
  instructionsDirective: string;
  scopedMemories: MemoryItem[];
  scopedDocuments: DocumentRecord[];
  scopedLibraryItems: LibraryItem[];
}

export function buildIsolatedProjectContext(params: {
  projectId?: string;
  projects?: WorkspaceProject[];
  memories: MemoryItem[];
  documents: DocumentRecord[];
  libraryItems?: LibraryItem[];
  attachedLibraryItemIds?: string[];
}): IsolatedProjectContext {
  const {
    projectId,
    projects = [],
    memories,
    documents,
    libraryItems = [],
    attachedLibraryItemIds = [],
  } = params;

  const attachedSet = new Set(attachedLibraryItemIds);
  const projectNames = projects.map((p) => p.name);

  if (!projectId) {
    // General chat: isolate away from project-specific instructions, project-only memories, and foreign project namespaces
    const scopedMemories = memories.filter((m) => {
      if (m.projectId && !m.isSystemSeed) return false;
      const ns = classifyMemoryProjectNamespace(m, projectNames);
      if (ns && ns !== 'omegax') return false;
      return true;
    });
    const scopedDocuments = documents.filter((d) => !d.projectId);
    const scopedLibraryItems = libraryItems.filter(
      (item) => (!item.projectId && attachedSet.has(item.id)) || attachedSet.has(item.id)
    );

    return {
      instructionsDirective: '',
      scopedMemories,
      scopedDocuments,
      scopedLibraryItems,
    };
  }

  const project = projects.find((p) => p.id === projectId);
  if (!project) {
    return {
      instructionsDirective: '',
      scopedMemories: memories.filter((m) => !m.projectId),
      scopedDocuments: documents.filter((d) => !d.projectId),
      scopedLibraryItems: libraryItems.filter((item) => attachedSet.has(item.id)),
    };
  }

  const activeNs = project.name.trim().toLowerCase();
  // Strictly match ONLY this project's resources (exclude foreign named project memories)
  const scopedMemories = memories.filter((m) => {
    if (m.projectId === project.id) return true;
    if (m.projectId) return false;
    if (m.isSystemSeed) return false;
    const memNs = classifyMemoryProjectNamespace(m, projectNames);
    return !memNs || memNs === activeNs || activeNs.includes(memNs);
  });
  const scopedDocuments = documents.filter((d) => d.projectId === project.id);
  const scopedLibraryItems = libraryItems.filter(
    (item) => item.projectId === project.id || attachedSet.has(item.id)
  );

  const directiveParts: string[] = [
    `Active Project Context: "${project.name}"`,
    project.description ? `Project Description: ${project.description}` : '',
    project.instructions?.trim()
      ? `Project Instructions (follow strictly within this project only):\n${project.instructions.trim()}`
      : '',
  ];

  if (scopedLibraryItems.length > 0) {
    const libLines = scopedLibraryItems.slice(0, 8).map((item) => {
      const snippet = (item.content || item.summary || '').slice(0, 1200);
      return `- [${item.kind}] ${item.title}${snippet ? `: ${snippet}` : ''}`;
    });
    directiveParts.push(`Project Library Resources:\n${libLines.join('\n')}`);
  }

  return {
    project,
    instructionsDirective: directiveParts.filter(Boolean).join('\n\n'),
    scopedMemories,
    scopedDocuments,
    scopedLibraryItems,
  };
}
