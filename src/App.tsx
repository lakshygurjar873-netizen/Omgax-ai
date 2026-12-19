import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  AudioLines,
  Camera,
  Check,
  ChevronDown,
  Compass,
  Crown,
  Download,
  Eye,
  FolderOpen,
  Globe,
  Library,
  Menu,
  MessageSquare,
  Monitor,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { AgentStudio } from './components/AgentStudio';
import { ChatWorkspace, STARTER_PROMPTS } from './components/ChatWorkspace';
import { CodingStudio } from './components/CodingStudio';
import { ComputerUseStudio } from './components/ComputerUseStudio';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EducationTutorPanel } from './components/EducationTutorPanel';
import { GlassBackdrop } from './components/GlassBackdrop';
import { LibraryWorkspace } from './components/LibraryWorkspace';
import { MarketIntelligencePanel } from './components/MarketIntelligencePanel';
import { OmegaxBrandMark } from './components/OmegaxBrandMark';
import { PersonalDashboard } from './components/PersonalDashboard';
import { PlatformFeaturesHub } from './components/PlatformFeaturesHub';
import { ProjectsWorkspace } from './components/ProjectsWorkspace';
import { ProtectedSettingsView } from './components/ProtectedSettingsView';
import { ResearchPanel } from './components/ResearchPanel';
import { VisionStudio } from './components/VisionStudio';
import { VoiceConversationHud } from './components/VoiceConversationHud';
import { WelcomeScreen } from './components/WelcomeScreen';
import { ExecutionModeId } from './engine/activityStatus';
import { collectLiveClientContext } from './engine/liveContext';
import {
  AttachmentInput,
  ChatMessage,
  ChatSession,
  LibraryItem,
  MemoryCategory,
  MemoryLayer,
  OmegaxPersistentState,
  PermissionSettings,
  RouterConfig,
  VoiceModId,
} from './engine/types';
import { filterChatSessions } from './utils/sessionSearch';
import {
  ActiveView,
  VISIBLE_SECONDARY_FEATURES_MENU,
  WELCOME_SEEN_STORAGE_KEY,
  getScreenHeaderTitle,
  shouldShowWelcomeScreen,
} from './utils/uiNavigation';

interface ServerStateResponse extends OmegaxPersistentState {
  hasApiKey: boolean;
  externalProviders?: {
    openaiCompatible?: { configured: boolean; modelName?: string; host?: string; reason?: string };
    ollamaLocal?: { configured: boolean; modelName?: string; host?: string; reason?: string };
  };
  searchConnectors?: {
    duckDuckGoWeb?: boolean;
    duckDuckGoImages?: boolean;
    wikimediaCommons?: boolean;
    youtubeVideos?: boolean;
    archiveOrg?: boolean;
    bingWebSearch?: boolean;
    stackOverflow?: boolean;
    googleNewsRss: boolean;
    wikipedia: boolean;
    duckDuckGoInstant: boolean;
    arxiv: boolean;
    openAlex?: boolean;
    githubRepos?: boolean;
    searxngConfigured: boolean;
  };
}

const DRAFT_EMPTY_SESSION: ChatSession = {
  id: '',
  title: 'New Intelligence Session',
  createdAt: '',
  updatedAt: '',
  messages: [],
};

const SECONDARY_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  research: Globe,
  vision: Eye,
  computer: Monitor,
  market: TrendingUp,
  settings: Settings,
};

export default function App() {
  const [showWelcome, setShowWelcome] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return shouldShowWelcomeScreen(
      window.location.search,
      window.localStorage.getItem(WELCOME_SEEN_STORAGE_KEY)
    );
  });
  const [state, setState] = useState<ServerStateResponse | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('chat');
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [isDraftNewChat, setIsDraftNewChat] = useState<boolean>(true);
  const [draftProjectId, setDraftProjectId] = useState<string | undefined>(undefined);
  const [pendingLibraryItems, setPendingLibraryItems] = useState<LibraryItem[]>([]);
  const [emptyChatKey, setEmptyChatKey] = useState<number>(0);
  const [sessionSearchQuery, setSessionSearchQuery] = useState<string>('');

  const [chatLoading, setChatLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingPhase, setStreamingPhase] = useState('');
  const [pendingUserMessage, setPendingUserMessage] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [voiceHudOpen, setVoiceHudOpen] = useState(false);

  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameSessionDraft, setRenameSessionDraft] = useState<string>('');
  const [deleteSessionTarget, setDeleteSessionTarget] = useState<ChatSession | null>(null);
  const [deletingSession, setDeletingSession] = useState(false);

  const activeRequestRef = useRef<{
    requestId: string;
    sessionId: string;
    controller: AbortController;
  } | null>(null);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    if (!modeMenuOpen && !accountMenuOpen && !moreMenuOpen && !drawerOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (
        modeMenuOpen &&
        modeMenuRef.current &&
        !modeMenuRef.current.contains(e.target as Node)
      ) {
        setModeMenuOpen(false);
      }
      if (
        accountMenuOpen &&
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
      if (
        moreMenuOpen &&
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModeMenuOpen(false);
        setAccountMenuOpen(false);
        setMoreMenuOpen(false);
        setDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [modeMenuOpen, accountMenuOpen, moreMenuOpen, drawerOpen]);

  const fetchState = useCallback(async (): Promise<void> => {
    const res = await fetch('/api/state');
    if (!res.ok) throw new Error('Failed to connect to OMEGAX server');
    const data = (await res.json()) as ServerStateResponse;
    setState(data);
    setActiveSessionId((prev) => {
      if (!prev) return '';
      if (data.sessions.some((s) => s.id === prev)) return prev;
      return '';
    });
  }, []);

  useEffect(() => {
    void fetchState().catch((err) => {
      setChatError(err instanceof Error ? err.message : 'Unable to connect to server');
    });
  }, [fetchState]);

  const handleGetStarted = () => {
    try {
      window.localStorage.setItem(WELCOME_SEEN_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage quota errors
    }
    setShowWelcome(false);
  };

  const startFreshEmptyChat = (projectId?: string) => {
    setIsDraftNewChat(true);
    setActiveSessionId('');
    setDraftProjectId(projectId);
    if (!projectId) {
      setPendingLibraryItems([]);
    }
    setEmptyChatKey((k) => k + 1);
    setActiveView('chat');
    setChatError(null);
    setPendingUserMessage(null);
    setStreamingText('');
    setStreamingPhase('');
    setDrawerOpen(false);
    setAccountMenuOpen(false);
    setModeMenuOpen(false);
    setMoreMenuOpen(false);
  };

  const handleCreateSession = async () => {
    startFreshEmptyChat();
  };

  const handleDeleteSession = async (id: string) => {
    await fetch(`/api/sessions/${id}`, { method: 'DELETE' });
    if (activeSessionId === id) {
      setIsDraftNewChat(true);
      setActiveSessionId('');
      setDraftProjectId(undefined);
      setEmptyChatKey((k) => k + 1);
    }
    await fetchState();
    setAccountMenuOpen(false);
  };

  const handleConfirmDeleteSession = async () => {
    if (!deleteSessionTarget) return;
    setDeletingSession(true);
    try {
      await handleDeleteSession(deleteSessionTarget.id);
      setDeleteSessionTarget(null);
    } finally {
      setDeletingSession(false);
    }
  };

  const handleRenameSession = async (id: string, title: string) => {
    const clean = title.trim();
    if (!clean) {
      setRenamingSessionId(null);
      return;
    }
    const res = await fetch(`/api/sessions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: clean }),
    });
    setRenamingSessionId(null);
    if (res.ok) await fetchState();
  };

  const handleMoveSessionProject = async (id: string, projectId: string | null) => {
    const res = await fetch(`/api/sessions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId }),
    });
    if (res.ok) await fetchState();
  };

  const handleCancelGeneration = async () => {
    const current = activeRequestRef.current;
    if (!current) return;
    current.controller.abort();
    activeRequestRef.current = null;
    setChatLoading(false);
    setStreamingPhase('');
    setStreamingText('');
    setPendingUserMessage(null);
    try {
      await fetch('/api/chat/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: current.sessionId,
          requestId: current.requestId,
        }),
      });
    } catch {
      // Ignore network errors while cancelling
    }
  };

  const handleSendMessage = async (params: {
    message: string;
    attachments: AttachmentInput[];
    isVoiceTurn?: boolean;
    voiceMod?: VoiceModId;
    forceNewSession?: boolean;
    editMessageId?: string;
    libraryItemIds?: string[];
    projectId?: string;
  }) => {
    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const controller = new AbortController();
    const targetSessionId = params.editMessageId
      ? activeSessionId
      : params.forceNewSession || isDraftNewChat
        ? ''
        : activeSessionId;
    const currentSessionObj = state?.sessions.find((s) => s.id === targetSessionId);
    const resolvedProjectId =
      params.projectId ?? (isDraftNewChat ? draftProjectId : currentSessionObj?.projectId);

    const resolvedMode: ExecutionModeId =
      state?.routerConfig.executionMode ??
      (state?.routerConfig.preferSearchEngine ? 'web_search' : 'auto');

    activeRequestRef.current = { requestId, sessionId: targetSessionId, controller };

    setChatLoading(true);
    setChatError(null);
    setStreamingText('');
    setStreamingPhase(
      resolvedMode === 'deep_research'
        ? 'Planning research...'
        : resolvedMode === 'web_search'
          ? 'Searching the web...'
          : 'Understanding your question...'
    );
    setPendingUserMessage(params.editMessageId ? null : params.message);

    try {
      const liveContext = await collectLiveClientContext().catch(() => undefined);
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          sessionId: targetSessionId,
          requestId,
          message: params.message,
          attachments: params.attachments,
          executionMode: resolvedMode,
          editMessageId: params.editMessageId,
          projectId: resolvedProjectId,
          libraryItemIds: params.libraryItemIds,
          searchFirst: resolvedMode !== 'auto',
          isVoiceTurn: Boolean(params.isVoiceTurn),
          voiceMod: params.voiceMod ?? state?.voicePreferences?.voiceMod,
          ...(liveContext ? { liveContext } : {}),
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/event-stream')) {
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 499 || data?.cancelled) return;
          throw new Error(data.error || 'Request could not be completed.');
        }
        await fetchState();
        if (data.session?.id) {
          setIsDraftNewChat(false);
          setActiveSessionId(data.session.id);
          setDraftProjectId(undefined);
        }
        setPendingLibraryItems([]);
        return;
      }

      if (!res.body) {
        throw new Error('Streaming response body unavailable.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamCompleted = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let splitIdx = buffer.indexOf('\n\n');
        while (splitIdx !== -1) {
          const rawBlock = buffer.slice(0, splitIdx);
          buffer = buffer.slice(splitIdx + 2);

          let eventName = 'message';
          const dataLines: string[] = [];
          for (const line of rawBlock.split('\n')) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }

          if (dataLines.length > 0) {
            const payload = JSON.parse(dataLines.join('\n')) as {
              phase?: string;
              delta?: string;
              error?: string;
              cancelled?: boolean;
              session?: ChatSession;
            };

            if (eventName === 'status' && payload.phase) {
              setStreamingPhase(payload.phase);
            } else if (eventName === 'delta' && payload.delta) {
              setStreamingText((prev) => prev + payload.delta);
            } else if (eventName === 'error') {
              if (payload.cancelled) return;
              throw new Error(payload.error || 'Request could not be completed.');
            } else if (eventName === 'complete') {
              streamCompleted = true;
              if (payload.session?.id) {
                setIsDraftNewChat(false);
                setActiveSessionId(payload.session.id);
                setDraftProjectId(undefined);
              }
              setPendingLibraryItems([]);
              await fetchState();
            }
          }

          splitIdx = buffer.indexOf('\n\n');
        }
      }

      if (!streamCompleted) {
        await fetchState();
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      setChatError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      if (activeRequestRef.current?.requestId === requestId) {
        activeRequestRef.current = null;
      }
      setChatLoading(false);
      setStreamingPhase('');
      setStreamingText('');
      setPendingUserMessage(null);
    }
  };

  const handleEditMessage = async (messageId: string, newContent: string) => {
    await handleSendMessage({
      message: newContent,
      attachments: [],
      editMessageId: messageId,
    });
  };

  const handleSaveMessageToLibrary = async (msg: ChatMessage) => {
    const activeSess = state?.sessions.find((s) => s.id === activeSessionId);
    const kind = msg.generatedMedia?.length
      ? 'image'
      : msg.sources?.length
        ? 'research'
        : 'answer';
    const rawTitle =
      activeSess?.title && activeSess.title !== 'New Intelligence Session'
        ? activeSess.title
        : msg.content.replace(/[#*`>\n]+/g, ' ').trim().slice(0, 60);

    const res = await fetch('/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind,
        title: rawTitle || 'Saved OMEGAX Response',
        content: msg.content,
        mediaUrl: msg.generatedMedia?.[0]?.url,
        mimeType:
          msg.generatedMedia?.[0]?.kind === 'video'
            ? 'video/mp4'
            : msg.generatedMedia?.[0]?.kind === 'image'
              ? 'image/png'
              : undefined,
        projectId: activeSess?.projectId ?? draftProjectId,
        sourceSessionId: activeSess?.id,
      }),
    });
    if (res.ok) await fetchState();
  };

  const handleCreateMemory = async (payload: {
    category: MemoryCategory;
    layer?: MemoryLayer;
    projectId?: string;
    title: string;
    content: string;
    tags?: string[];
    importance?: 1 | 2 | 3 | 4 | 5;
  }) => {
    const res = await fetch('/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) await fetchState();
  };

  const handleUpdateMemory = async (
    id: string,
    patch: { title?: string; content?: string; reason?: string; approved?: boolean }
  ) => {
    const res = await fetch(`/api/memories/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) await fetchState();
  };

  const handleDeleteMemory = async (id: string) => {
    const res = await fetch(`/api/memories/${id}`, { method: 'DELETE' });
    if (res.ok) await fetchState();
  };

  const handleSubmitFeedback = async (payload: {
    message: ChatMessage;
    rating: 'helpful' | 'incorrect' | 'needs_depth';
    correctionNote?: string;
  }) => {
    await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messageId: payload.message.id,
        sessionId: activeSessionId,
        category: payload.message.routing?.category ?? 'general_conversation',
        modelUsed: payload.message.modelUsed ?? 'gemini-4-hydrogen',
        rating: payload.rating,
        correctionNote: payload.correctionNote,
      }),
    });
    await fetchState();
  };

  const handleUpdateRouterConfig = async (patch: Partial<RouterConfig>) => {
    await fetch('/api/router-config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    await fetchState();
  };

  const handleResetHealth = async () => {
    await fetch('/api/router-health/reset', { method: 'POST' });
    await fetchState();
  };

  const handleUpdatePermissions = async (patch: Partial<PermissionSettings>) => {
    await fetch('/api/permissions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    await fetchState();
  };

  const handleApproveAgentTask = async (taskId: string) => {
    const res = await fetch(`/api/agents/${taskId}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approveSensitive: true }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setChatError(data.error || 'Failed to resume approved agent task.');
    }
    await fetchState();
  };

  const handleCancelAgentTask = async (taskId: string) => {
    await fetch(`/api/agents/${taskId}/cancel`, { method: 'POST' });
    await fetchState();
  };

  const filteredSessionMatches = useMemo(() => {
    if (!state) return [];
    return filterChatSessions(state.sessions, sessionSearchQuery);
  }, [state, sessionSearchQuery]);

  if (showWelcome) {
    return <WelcomeScreen onGetStarted={handleGetStarted} />;
  }

  if (!state) {
    return (
      <div className="relative flex h-[100dvh] items-center justify-center bg-black text-sm text-emerald-100/80">
        <GlassBackdrop variant="workspace" />
        <div className="glass-panel relative z-10 flex items-center gap-3 rounded-2xl px-5 py-3.5">
          <OmegaxBrandMark size={24} />
          <span>{chatError ? chatError : 'Initializing OMEGAX...'}</span>
        </div>
      </div>
    );
  }

  const activeSession: ChatSession =
    !isDraftNewChat && activeSessionId
      ? state.sessions.find((s) => s.id === activeSessionId) ?? DRAFT_EMPTY_SESSION
      : DRAFT_EMPTY_SESSION;

  const activeModeId: ExecutionModeId =
    state.routerConfig.executionMode ??
    (state.routerConfig.preferSearchEngine ? 'web_search' : 'auto');

  const activeModeLabel =
    activeModeId === 'deep_research'
      ? 'Deep Research'
      : activeModeId === 'web_search'
        ? 'Web Search'
        : 'Auto';

  const selectRoutingMode = async (mode: ExecutionModeId) => {
    setModeMenuOpen(false);
    await handleUpdateRouterConfig({
      executionMode: mode,
      offlineMode: false,
      preferSearchEngine: mode !== 'auto',
      autoRoute: true,
    });
  };

  const activeProjects = state.projects ?? [];
  const activeLibraryItems = state.libraryItems ?? [];
  const activeProjectId = isDraftNewChat ? draftProjectId : activeSession.projectId;
  const activeProjectName = activeProjectId
    ? activeProjects.find((p) => p.id === activeProjectId)?.name
    : undefined;

  const handleExportActiveSession = () => {
    if (!activeSession || activeSession.messages.length === 0) return;
    const lines = [
      `# ${activeSession.title}`,
      `Exported: ${new Date().toISOString()}`,
      '',
      ...activeSession.messages.flatMap((m) => [
        `## ${m.role === 'user' ? 'User' : 'OMEGAX'} (${new Date(m.createdAt).toLocaleString()})`,
        m.content,
        '',
      ]),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omegax-${activeSession.id || 'session'}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setAccountMenuOpen(false);
  };

  const handleStarterPromptLaunch = async (promptText: string) => {
    startFreshEmptyChat();
    await handleSendMessage({
      message: promptText,
      attachments: [],
      forceNewSession: true,
    });
  };

  const isSecondaryView = activeView !== 'chat' && activeView !== 'explore';

  return (
    <div className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-black text-[#F4F7F5]">
      <GlassBackdrop variant="workspace" />

      {/* Slide-over Hamburger Menu Drawer (Desktop & Mobile) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            aria-label="OMEGAX Navigation Menu"
            className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r border-emerald-400/20 bg-[#030806]/95 text-[#F4F7F5] shadow-[20px_0_60px_-15px_rgba(0,0,0,0.95)] backdrop-blur-2xl"
          >
            {/* Drawer Brand Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-4 py-4">
              <button
                type="button"
                onClick={() => startFreshEmptyChat()}
                className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-90"
              >
                <OmegaxBrandMark size={28} />
                <div className="leading-tight">
                  <div className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap">
                    OMEGAX <span className="text-emerald-400">AI</span>
                  </div>
                  <div className="text-[11px] text-white/55 whitespace-nowrap">
                    Your Intelligent AI Assistant
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-white/65 hover:bg-white/[0.08] hover:text-white"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* New Chat + Projects + Library Quick Actions */}
            <div className="shrink-0 space-y-2 p-3 pb-2">
              <button
                type="button"
                onClick={() => startFreshEmptyChat()}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-teal-400/35 bg-emerald-500/12 px-3.5 py-2 text-xs font-medium text-emerald-100 transition-all hover:border-teal-300/60 hover:bg-emerald-500/20 active:scale-[0.985]"
              >
                <Plus className="h-4 w-4 text-teal-300" />
                <span>New Chat</span>
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('projects');
                    setDrawerOpen(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors ${
                    activeView === 'projects'
                      ? 'border-teal-400/45 bg-emerald-500/16 text-white'
                      : 'border-white/[0.1] bg-white/[0.04] text-white/75 hover:border-teal-400/35 hover:text-white'
                  }`}
                >
                  <FolderOpen className="h-3.5 w-3.5 text-teal-300" />
                  <span>Projects</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('library');
                    setDrawerOpen(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors ${
                    activeView === 'library'
                      ? 'border-teal-400/45 bg-emerald-500/16 text-white'
                      : 'border-white/[0.1] bg-white/[0.04] text-white/75 hover:border-teal-400/35 hover:text-white'
                  }`}
                >
                  <Library className="h-3.5 w-3.5 text-teal-300" />
                  <span>Library</span>
                </button>
              </div>
            </div>

            {/* Search Conversations & History */}
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
              <div className="mb-3">
                <label htmlFor="drawer-chat-search" className="sr-only">
                  Search chat history
                </label>
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-white/40" />
                  <input
                    id="drawer-chat-search"
                    type="search"
                    value={sessionSearchQuery}
                    onChange={(e) => setSessionSearchQuery(e.target.value)}
                    placeholder="Search chats..."
                    aria-label="Search chat history"
                    className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] py-2 pl-8 pr-7 text-xs text-white placeholder:text-white/40 focus:border-teal-400/50 focus:outline-none"
                  />
                  {sessionSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setSessionSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 rounded p-0.5 text-white/45 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between px-2 pb-1.5 text-[11px] font-medium text-white/45">
                <span>Conversations</span>
                {sessionSearchQuery.trim() && (
                  <span className="font-mono text-[10px] tabular-nums text-emerald-300/80">
                    {filteredSessionMatches.length}/{state.sessions.length}
                  </span>
                )}
              </div>

              {filteredSessionMatches.length === 0 ? (
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-3 text-xs text-white/55">
                  No matching conversations.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredSessionMatches.map(({ session: s, matchedSnippet }) => {
                    const selected =
                      !isDraftNewChat && s.id === activeSession.id && activeView === 'chat';
                    const isRenaming = renamingSessionId === s.id;
                    const projectObj = s.projectId
                      ? activeProjects.find((p) => p.id === s.projectId)
                      : undefined;
                    return (
                      <div
                        key={s.id}
                        className={`group rounded-xl px-2.5 py-2 text-xs transition-all ${
                          selected
                            ? 'border border-teal-400/30 bg-emerald-500/14 font-medium text-white'
                            : 'border border-transparent text-white/75 hover:border-white/[0.08] hover:bg-white/[0.05] hover:text-white'
                        }`}
                      >
                        {isRenaming ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={renameSessionDraft}
                              onChange={(e) => setRenameSessionDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  void handleRenameSession(s.id, renameSessionDraft);
                                } else if (e.key === 'Escape') {
                                  setRenamingSessionId(null);
                                }
                              }}
                              aria-label={`Rename ${s.title}`}
                              autoFocus
                              className="min-w-0 flex-1 rounded-lg border border-teal-400/45 bg-black/70 px-2 py-1 text-xs text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void handleRenameSession(s.id, renameSessionDraft)}
                              aria-label="Save chat title"
                              className="rounded-lg bg-emerald-500/25 p-1 text-emerald-200 hover:bg-emerald-500/40"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingSessionId(null)}
                              aria-label="Cancel rename"
                              className="rounded-lg p-1 text-white/55 hover:text-white"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setIsDraftNewChat(false);
                                setDraftProjectId(undefined);
                                setActiveSessionId(s.id);
                                setActiveView('chat');
                                setDrawerOpen(false);
                              }}
                              className="flex min-w-0 flex-1 items-start gap-2 text-left"
                            >
                              <MessageSquare
                                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                  selected ? 'text-teal-300' : 'text-white/40'
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="truncate">{s.title}</div>
                                {projectObj && (
                                  <div className="mt-0.5 inline-flex items-center gap-1 rounded border border-teal-400/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-teal-300">
                                    <FolderOpen className="h-2.5 w-2.5" />
                                    <span className="truncate max-w-[115px]">{projectObj.name}</span>
                                  </div>
                                )}
                                {matchedSnippet && (
                                  <div className="mt-0.5 truncate text-[11px] font-normal text-white/45">
                                    {matchedSnippet}
                                  </div>
                                )}
                              </div>
                            </button>
                            <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingSessionId(s.id);
                                  setRenameSessionDraft(s.title);
                                }}
                                aria-label={`Rename session ${s.title}`}
                                title="Rename chat"
                                className="rounded-lg p-1 text-white/50 hover:bg-white/[0.08] hover:text-teal-300"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteSessionTarget(s)}
                                aria-label={`Delete session ${s.title}`}
                                title="Delete chat"
                                className="rounded-lg p-1 text-white/50 hover:bg-red-500/15 hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {activeProjects.length > 0 && !isRenaming && (
                          <div className="mt-1.5 flex items-center justify-end opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                            <select
                              aria-label={`Assign ${s.title} to project`}
                              value={s.projectId ?? ''}
                              onChange={(e) =>
                                void handleMoveSessionProject(
                                  s.id,
                                  e.target.value ? e.target.value : null
                                )
                              }
                              className="max-w-full rounded-lg border border-white/[0.1] bg-black/70 px-2 py-0.5 text-[10px] text-white/70 focus:border-teal-400/45 focus:outline-none"
                            >
                              <option value="">General Chat</option>
                              {activeProjects.map((proj) => (
                                <option key={proj.id} value={proj.id}>
                                  Project: {proj.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Visible Secondary Capabilities Only (5 hidden background modules omitted cleanly) */}
              <div className="mt-5 border-t border-white/[0.08] pt-3">
                <div className="px-2 pb-1.5 text-[11px] font-medium text-white/45">
                  Tools &amp; Modes
                </div>
                <div className="space-y-1">
                  {VISIBLE_SECONDARY_FEATURES_MENU.map((item) => {
                    const Icon = SECONDARY_ICON_MAP[item.id] ?? Sparkles;
                    const selected =
                      activeView === item.id ||
                      (item.id === 'vision' && activeView === 'live_vision');
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveView(item.id);
                          setDrawerOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                          selected
                            ? 'border border-teal-400/30 bg-emerald-500/15 text-white'
                            : 'border border-transparent text-white/75 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0 text-teal-300" />
                        <span className="truncate font-medium">{item.label}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setVoiceHudOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left text-xs text-white/75 transition-colors hover:bg-white/[0.06] hover:text-white"
                  >
                    <AudioLines className="h-4 w-4 shrink-0 text-teal-300" />
                    <span className="truncate font-medium">Voice Conversation</span>
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {/* Clean Minimal Top Header */}
        <header className="pt-safe relative z-30 flex h-16 shrink-0 items-center justify-between gap-2 bg-black/50 px-3 backdrop-blur-md sm:px-6">
          {/* Left: Hamburger + Brand */}
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveView('chat')}
              aria-label="OMEGAX AI Home"
              className="flex min-w-0 items-center gap-2 text-left transition-opacity hover:opacity-90 sm:gap-2.5"
            >
              <OmegaxBrandMark size={32} />
              <div className="min-w-0 leading-tight">
                <div className="flex items-baseline gap-1 font-display text-[13px] font-bold tracking-tight whitespace-nowrap sm:gap-1.5 sm:text-[18px]">
                  <span className="text-white">OMEGAX</span>
                  <span className="text-emerald-400">AI</span>
                </div>
                <div className="hidden truncate text-[10.5px] text-white/65 sm:block sm:text-[11px]">
                  Your Intelligent AI Assistant
                </div>
              </div>
            </button>
          </div>

          {/* Right: Mode Selector + Crown + Three-Dot Menu */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
            {/* Execution Mode Selector */}
            <div ref={modeMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setModeMenuOpen((prev) => !prev)}
                aria-label="Select routing mode"
                aria-expanded={modeMenuOpen}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-white/20 bg-white/[0.06] px-2 text-[11px] font-medium text-white transition-all hover:border-teal-400/50 hover:bg-white/[0.1] sm:h-9 sm:gap-1.5 sm:px-3.5 sm:text-sm"
              >
                <span className="max-w-[74px] truncate sm:max-w-none">{activeModeLabel}</span>
                <ChevronDown className="h-3 w-3 shrink-0 text-white/70 sm:h-3.5 sm:w-3.5" />
              </button>

              {modeMenuOpen && (
                <div
                  role="menu"
                  aria-label="Routing Mode Options"
                  className="glass-panel absolute right-0 z-50 mt-2 w-60 rounded-2xl p-1.5 shadow-[0_24px_54px_-12px_rgba(0,0,0,0.95)]"
                >
                  {(
                    [
                      {
                        id: 'auto',
                        label: 'Auto',
                        desc: 'Smart automatic model & background routing',
                      },
                      {
                        id: 'web_search',
                        label: 'Web Search',
                        desc: 'Prioritize live multi-source internet search',
                      },
                      {
                        id: 'deep_research',
                        label: 'Deep Research',
                        desc: 'Multi-website deep research & verification',
                      },
                    ] as const
                  ).map((option) => {
                    const selected = activeModeId === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => void selectRoutingMode(option.id)}
                        className={`flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                          selected
                            ? 'bg-emerald-500/18 text-white'
                            : 'text-white/80 hover:bg-white/[0.07] hover:text-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold">{option.label}</div>
                          <div className="mt-0.5 text-[11px] text-white/55">{option.desc}</div>
                        </div>
                        {selected && <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Premium / Account Crown Button */}
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                aria-label="Account and workspace menu"
                aria-expanded={accountMenuOpen}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-amber-400/25 bg-amber-500/10 text-amber-400 shadow-[0_0_16px_rgba(250,204,21,0.28)] transition-all hover:border-amber-300/60 hover:bg-amber-500/20"
              >
                <Crown className="h-4.5 w-4.5" />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  aria-label="Account and quick actions"
                  className="glass-panel absolute right-0 z-50 mt-2 w-60 rounded-2xl p-2 shadow-[0_24px_54px_-12px_rgba(0,0,0,0.95)]"
                >
                  <div className="border-b border-white/[0.08] px-2.5 py-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Crown className="h-3.5 w-3.5 text-amber-400" />
                      <span>OMEGAX Intelligence</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-white/55">
                      {state.hasApiKey ? 'Cloud & Local AI Active' : 'Local AI Engine Active'}
                    </div>
                  </div>

                  <div className="mt-1.5 space-y-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => startFreshEmptyChat()}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-white/85 hover:bg-white/[0.07] hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5 text-teal-300" />
                      <span>New Chat</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setVoiceHudOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-white/85 hover:bg-white/[0.07] hover:text-white"
                    >
                      <AudioLines className="h-3.5 w-3.5 text-teal-300" />
                      <span>Voice Mode</span>
                    </button>

                    {activeSession.messages.length > 0 && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleExportActiveSession}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-white/85 hover:bg-white/[0.07] hover:text-white"
                      >
                        <Download className="h-3.5 w-3.5 text-white/65" />
                        <span>Export Chat (.md)</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setActiveView('settings');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-white/85 hover:bg-white/[0.07] hover:text-white"
                    >
                      <Settings className="h-3.5 w-3.5 text-white/65" />
                      <span>Settings</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Header Three-Dot Menu (Explore, Projects, Library, Chat History, Tools) */}
            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                aria-label="More workspace options"
                aria-expanded={moreMenuOpen}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-white/80 transition-all hover:border-teal-400/50 hover:bg-white/[0.1] hover:text-white"
              >
                <MoreVertical className="h-4.5 w-4.5" />
              </button>

              {moreMenuOpen && (
                <div
                  role="menu"
                  aria-label="Workspace and Navigation Menu"
                  className="glass-panel absolute right-0 z-50 mt-2 w-60 rounded-2xl p-1.5 shadow-[0_24px_54px_-12px_rgba(0,0,0,0.95)]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveView('chat');
                      setMoreMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                      activeView === 'chat'
                        ? 'bg-emerald-500/18 font-semibold text-white'
                        : 'text-white/85 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <MessageSquare className="h-4 w-4 text-teal-300" />
                    <span>Chat</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveView('explore');
                      setMoreMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                      activeView === 'explore'
                        ? 'bg-emerald-500/18 font-semibold text-white'
                        : 'text-white/85 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <Compass className="h-4 w-4 text-teal-300" />
                    <span>Explore</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveView('projects');
                      setMoreMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                      activeView === 'projects'
                        ? 'bg-emerald-500/18 font-semibold text-white'
                        : 'text-white/85 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <FolderOpen className="h-4 w-4 text-teal-300" />
                    <span>Projects</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveView('library');
                      setMoreMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                      activeView === 'library'
                        ? 'bg-emerald-500/18 font-semibold text-white'
                        : 'text-white/85 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <Library className="h-4 w-4 text-teal-300" />
                    <span>Library</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setDrawerOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs text-white/85 transition-colors hover:bg-white/[0.07] hover:text-white"
                  >
                    <Menu className="h-4 w-4 text-teal-300" />
                    <span>Chat History</span>
                  </button>

                  <div className="my-1.5 border-t border-white/[0.08]" />

                  {VISIBLE_SECONDARY_FEATURES_MENU.map((item) => {
                    const Icon = SECONDARY_ICON_MAP[item.id] ?? Sparkles;
                    const selected = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActiveView(item.id);
                          setMoreMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                          selected
                            ? 'bg-emerald-500/18 font-semibold text-white'
                            : 'text-white/80 hover:bg-white/[0.07] hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4 text-teal-300" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Secondary Sub-Bar */}
        {isSecondaryView && (
          <div className="flex shrink-0 items-center justify-between border-y border-white/[0.08] bg-black/70 px-4 py-2 backdrop-blur-md sm:px-6">
            <button
              type="button"
              onClick={() => setActiveView('chat')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/85 hover:border-teal-400/45 hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-teal-300" />
              <span>Back to Chat</span>
            </button>
            <h1 className="font-display text-xs font-semibold tracking-wide text-white/85 sm:text-sm">
              {getScreenHeaderTitle(activeView, activeSession.title)}
            </h1>
            <div className="w-20" />
          </div>
        )}

        {/* Active Main Viewport */}
        <main className="min-h-0 flex-1 overflow-hidden">
          {activeView === 'chat' && (
            <ChatWorkspace
              session={activeSession}
              emptyChatKey={emptyChatKey}
              activeProjectName={activeProjectName}
              isLoading={chatLoading}
              streamingText={streamingText}
              streamingPhase={streamingPhase}
              pendingUserMessage={pendingUserMessage}
              pendingLibraryItems={pendingLibraryItems}
              error={chatError}
              permissions={state.permissions}
              voicePreferences={state.voicePreferences}
              searchFirst={Boolean(state.routerConfig.preferSearchEngine)}
              onToggleSearchFirst={() =>
                void handleUpdateRouterConfig({
                  preferSearchEngine: !state.routerConfig.preferSearchEngine,
                })
              }
              onOpenVoiceHud={() => setVoiceHudOpen(true)}
              onOpenLiveVision={() => setActiveView('live_vision')}
              onRemovePendingLibraryItem={(id) =>
                setPendingLibraryItems((prev) => prev.filter((item) => item.id !== id))
              }
              onSendMessage={handleSendMessage}
              onEditMessage={handleEditMessage}
              onSaveToLibrary={handleSaveMessageToLibrary}
              onCancelGeneration={handleCancelGeneration}
              onSaveToMemory={handleCreateMemory}
              onSubmitFeedback={handleSubmitFeedback}
              onApproveAgentTask={handleApproveAgentTask}
              onCancelAgentTask={handleCancelAgentTask}
            />
          )}

          {activeView === 'projects' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <ProjectsWorkspace
                projects={activeProjects}
                sessions={state.sessions}
                libraryItems={activeLibraryItems}
                onRefreshState={fetchState}
                onStartProjectChat={(projectId) => startFreshEmptyChat(projectId)}
                onSelectSession={(sessionId) => {
                  setIsDraftNewChat(false);
                  setDraftProjectId(undefined);
                  setActiveSessionId(sessionId);
                  setActiveView('chat');
                }}
                onUseLibraryItemInChat={(item, projectId) => {
                  setPendingLibraryItems((prev) =>
                    prev.some((x) => x.id === item.id) ? prev : [...prev, item]
                  );
                  if (projectId) {
                    setDraftProjectId(projectId);
                  }
                  setActiveView('chat');
                }}
              />
            </div>
          )}

          {activeView === 'library' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <LibraryWorkspace
                items={activeLibraryItems}
                projects={activeProjects}
                onRefreshState={fetchState}
                onUseInChat={(item) => {
                  setPendingLibraryItems((prev) =>
                    prev.some((x) => x.id === item.id) ? prev : [...prev, item]
                  );
                  setActiveView('chat');
                }}
              />
            </div>
          )}

          {activeView === 'explore' && (
            <div className="h-full overflow-y-auto px-4 py-6 sm:px-8">
              <div className="mx-auto max-w-3xl space-y-8 animate-screen-enter">
                <div>
                  <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
                    Explore OMEGAX Tools
                  </h2>
                  <p className="mt-1.5 text-sm text-white/65">
                    Launch specialized studios below or ask anything in Chat—learning, coding,
                    memory, and multi-step execution activate automatically when needed.
                  </p>
                </div>

                <section aria-label="Visible Tools and Studios">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {VISIBLE_SECONDARY_FEATURES_MENU.map((item) => {
                      const Icon = SECONDARY_ICON_MAP[item.id] ?? Sparkles;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveView(item.id)}
                          className="glass-card group flex items-start justify-between gap-3 rounded-2xl p-4 text-left transition-all hover:border-teal-400/50"
                        >
                          <div className="flex items-start gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-teal-400/25 bg-emerald-500/12 text-teal-300">
                              <Icon className="h-5 w-5" />
                            </span>
                            <div>
                              <div className="font-display text-sm font-semibold text-white">
                                {item.label}
                              </div>
                              <div className="mt-0.5 text-xs text-white/60">{item.subtitle}</div>
                            </div>
                          </div>
                          <ArrowUpRight className="h-4 w-4 shrink-0 text-white/40 transition-colors group-hover:text-teal-300" />
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setActiveView('live_vision')}
                      className="glass-card group flex items-start justify-between gap-3 rounded-2xl p-4 text-left transition-all hover:border-teal-400/50"
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-teal-400/25 bg-emerald-500/12 text-teal-300">
                          <Camera className="h-5 w-5" />
                        </span>
                        <div>
                          <div className="font-display text-sm font-semibold text-white">
                            Live Camera Vision
                          </div>
                          <div className="mt-0.5 text-xs text-white/60">
                            Real-time camera &amp; screen visual understanding
                          </div>
                        </div>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-white/40 transition-colors group-hover:text-teal-300" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setVoiceHudOpen(true)}
                      className="glass-card group flex items-start justify-between gap-3 rounded-2xl p-4 text-left transition-all hover:border-teal-400/50"
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-teal-400/25 bg-emerald-500/12 text-teal-300">
                          <AudioLines className="h-5 w-5" />
                        </span>
                        <div>
                          <div className="font-display text-sm font-semibold text-white">
                            Voice Conversation
                          </div>
                          <div className="mt-0.5 text-xs text-white/60">
                            Hands-free multilingual speech assistant
                          </div>
                        </div>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-white/40 transition-colors group-hover:text-teal-300" />
                    </button>
                  </div>
                </section>

                <section aria-label="Try a Prompt">
                  <h3 className="mb-3 font-display text-sm font-semibold text-white/85">
                    Try Asking in Chat
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {STARTER_PROMPTS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => void handleStarterPromptLaunch(item.prompt)}
                        className="glass-subcard group rounded-2xl p-3.5 text-left transition-all hover:border-teal-400/40 hover:bg-white/[0.04]"
                      >
                        <div className="text-xs font-semibold text-teal-300">{item.label}</div>
                        <div className="mt-1 line-clamp-2 text-xs text-white/75 group-hover:text-white">
                          {item.prompt}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeView === 'research' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <ResearchPanel
                permissions={state.permissions}
                researchHistory={state.researchHistory ?? []}
                onRefreshState={fetchState}
              />
            </div>
          )}

          {(activeView === 'vision' || activeView === 'live_vision') && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <VisionStudio
                permissions={state.permissions}
                visionHistory={state.visionHistory ?? []}
                activeVoiceName={state.voicePreferences?.voice}
                onRefreshState={fetchState}
                initialTab={activeView === 'live_vision' ? 'live' : 'static'}
              />
            </div>
          )}

          {activeView === 'computer' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <ComputerUseStudio
                permissions={state.permissions}
                computerUseTasks={state.computerUseTasks ?? []}
                emergencyStopped={Boolean(state.computerEmergencyStopped)}
                onRefreshState={fetchState}
              />
            </div>
          )}

          {activeView === 'market' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <MarketIntelligencePanel
                permissions={state.permissions}
                paperPortfolio={state.paperPortfolio}
                onRefreshState={fetchState}
              />
            </div>
          )}

          {activeView === 'settings' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <ProtectedSettingsView
                state={state}
                onBackToChat={() => setActiveView('chat')}
                onCreateSession={handleCreateSession}
                onCreateMemory={handleCreateMemory}
                onUpdateMemory={handleUpdateMemory}
                onDeleteMemory={handleDeleteMemory}
                onUpdateRouterConfig={handleUpdateRouterConfig}
                onResetHealth={handleResetHealth}
                onUpdatePermissions={handleUpdatePermissions}
                onRefreshState={fetchState}
              />
            </div>
          )}

          {/* Preserved Hidden Background Modules (Accessible programmatically; hidden from main menus) */}
          {activeView === 'agents' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <AgentStudio
                permissions={state.permissions}
                agentTasks={state.agentTasks ?? []}
                workflows={state.workflows ?? []}
                onRefreshState={fetchState}
              />
            </div>
          )}

          {activeView === 'education' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <EducationTutorPanel
                topicMastery={state.topicMastery ?? []}
                studyPlan={state.studyPlan ?? []}
                onRefreshState={fetchState}
              />
            </div>
          )}

          {activeView === 'coding' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <CodingStudio
                codeChanges={state.codeChanges ?? []}
                onRefreshState={fetchState}
              />
            </div>
          )}

          {activeView === 'personal_dashboard' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <PersonalDashboard
                state={state}
                activeSessionId={activeSession.id}
                onRefreshState={fetchState}
                onCreateSession={handleCreateSession}
                onSelectSession={(id) => {
                  setIsDraftNewChat(false);
                  setActiveSessionId(id);
                  setActiveView('chat');
                }}
                onCreateMemory={handleCreateMemory}
                onDeleteMemory={handleDeleteMemory}
              />
            </div>
          )}

          {activeView === 'platform_hub' && (
            <div className="h-full overflow-y-auto bg-[#040907]/90 backdrop-blur-xl">
              <PlatformFeaturesHub
                state={state}
                activeSessionId={activeSession.id}
                onRefreshState={fetchState}
                onUpdateRouterConfig={handleUpdateRouterConfig}
                onUpdatePermissions={handleUpdatePermissions}
                onCreateSession={handleCreateSession}
              />
            </div>
          )}
        </main>
      </div>

      <ConfirmDialog
        open={Boolean(deleteSessionTarget)}
        title="Delete conversation?"
        description={
          deleteSessionTarget
            ? `Delete "${deleteSessionTarget.title}" permanently from chat history?`
            : ''
        }
        confirmLabel="Delete Chat"
        destructive
        busy={deletingSession}
        onConfirm={() => void handleConfirmDeleteSession()}
        onCancel={() => {
          if (!deletingSession) setDeleteSessionTarget(null);
        }}
      />

      <VoiceConversationHud
        open={voiceHudOpen}
        onClose={() => setVoiceHudOpen(false)}
        session={activeSession}
        isLoading={chatLoading}
        error={chatError}
        permissions={state.permissions}
        voicePreferences={state.voicePreferences}
        onSendMessage={handleSendMessage}
        onCancelGeneration={handleCancelGeneration}
        onRefreshState={fetchState}
      />
    </div>
  );
}
