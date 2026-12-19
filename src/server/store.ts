import fs from 'node:fs';
import path from 'node:path';
import { recoverInterruptedTask } from '../engine/agentEngine';
import { recoverInterruptedComputerTask } from '../engine/computerUseEngine';
import { recoverInterruptedCreativeAssets } from '../engine/creativeEngine';
import { isSystemSeedMemory, mapCategoryToLayer, SYSTEM_SEED_MEMORY_IDS } from '../engine/memoryEngine';
import { createInitialProviderHealth } from '../engine/routerResilience';
import { indexMemoryVector } from '../engine/semanticVectorEngine';
import {
  AuditLogEntry,
  ChatSession,
  CodeExecutionResult,
  FeedbackEntry,
  MemoryItem,
  OmegaxPersistentState,
  PermissionSettings,
  RouterConfig,
} from '../engine/types';
import { DEFAULT_VOICE_PREFERENCES } from '../engine/voiceEngine';
import { getVoiceModProfile, normalizeVoicePreset } from '../engine/voiceNlpEngine';

const DATA_DIR = path.resolve(process.cwd(), '.omegax-data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

function createSeedState(): OmegaxPersistentState {
  const now = new Date().toISOString();

  const seedMemories: MemoryItem[] = [
    {
      id: 'mem-pref-lang',
      category: 'preference',
      title: 'Primary Communication Languages',
      content:
        'User communicates naturally in English, Hindi (Devanagari), and Hinglish. Match the user language automatically with clear technical precision.',
      tags: ['language', 'hindi', 'hinglish', 'english'],
      importance: 5,
      approved: true,
      isSystemSeed: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem-proj-omegax',
      category: 'project',
      title: 'OMEGAX AI Core Architecture',
      content:
        'OMEGAX AI is a modular workspace assistant featuring Multi-Stage Reasoning, Intelligent Task Router, Self-Check Verification, and Auditable Memory.',
      tags: ['omegax', 'architecture', 'phase-1', 'phase-2'],
      importance: 5,
      approved: true,
      isSystemSeed: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem-dec-android',
      category: 'decision',
      title: 'Android Target Stack Specification',
      content:
        'Mobile target architecture uses Kotlin, Jetpack Compose, MVVM + Clean Architecture, Room Database, and Android Keystore encrypted API credential handling.',
      tags: ['android', 'kotlin', 'compose', 'room', 'mvvm'],
      importance: 4,
      approved: true,
      isSystemSeed: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem-know-security',
      category: 'knowledge',
      title: 'Security & Permission Governance',
      content:
        'Never expose API keys to client bundles, require explicit confirmation before destructive memory actions, and log every inference and mutation in the audit trail.',
      tags: ['security', 'permissions', 'audit'],
      importance: 5,
      approved: true,
      isSystemSeed: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const defaultRouterConfig: RouterConfig = {
    primaryModel: 'gemini-4-hydrogen',
    fallbackModel: 'gemini-3.1-flash-lite',
    autoRoute: true,
    enableCache: true,
    preferSearchEngine: false,
    executionMode: 'auto',
    timeoutMs: 25000,
    maxRetries: 1,
    offlineMode: false,
  };

  const defaultPermissions: PermissionSettings = {
    webSearchGrounding: true,
    memoryEnabled: true,
    memoryAutoSuggest: true,
    voiceTranscription: true,
    textToSpeech: true,
    documentAnalysis: true,
    agentExecution: true,
    requireConfirmForDestructiveMemory: true,
    visionAnalysis: true,
    creativeGeneration: true,
    computerUse: true,
  };

  const initialSession: ChatSession = {
    id: 'session-welcome',
    title: 'OMEGAX Intelligence Workspace',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };

  const initialAudit: AuditLogEntry[] = [
    {
      id: 'audit-init-1',
      timestamp: now,
      action: 'router_config_change',
      actor: 'system_router',
      status: 'allowed',
      detail: 'Initialized OMEGAX V1–V12 engines with automatic task routing and security defense.',
    },
  ];

  return {
    sessions: [initialSession],
    projects: [],
    libraryItems: [],
    memories: seedMemories.map((m) => {
      const layer = mapCategoryToLayer(m.category);
      return indexMemoryVector(
        {
          ...m,
          layer,
          projectId: m.category === 'project' || m.category === 'decision' ? 'proj-omegax' : undefined,
        },
        layer
      );
    }),
    memoryProjects: [
      {
        id: 'proj-omegax',
        name: 'OMEGAX AI Core',
        goal: 'Build a modular AI workspace with verified reasoning, keyless public web search, and auditable memory.',
        architecture: 'Modular engines + Express server + React/Compose UI',
        status: 'active',
        createdAt: now,
      },
    ],
    feedback: [],
    auditLogs: initialAudit,
    routerConfig: defaultRouterConfig,
    permissions: defaultPermissions,
    providerHealth: createInitialProviderHealth(),
    researchHistory: [],
    voiceHistory: [],
    voicePreferences: { ...DEFAULT_VOICE_PREFERENCES },
    documents: [],
    generatedDocuments: [],
    agentTasks: [],
    workflows: [
      {
        id: 'wf-research-brief',
        name: 'Multi-Source Research & Brief',
        description: 'Search grounded web sources, cross-check memory, and prepare a summary.',
        goalTemplate: 'Research the latest developments in {topic} and save key findings to memory.',
        enabled: true,
      },
      {
        id: 'wf-code-audit',
        name: 'Workspace Architecture & Security Review',
        description: 'Inspect code structure, verify security posture, and summarize findings.',
        goalTemplate: 'Inspect workspace code and security posture and summarize recommendations.',
        enabled: true,
      },
      {
        id: 'wf-study-plan',
        name: 'Subject Mastery & Study Plan',
        description: 'Retrieve learning progress and prepare a structured revision schedule.',
        goalTemplate: 'Create a balanced weekly study plan based on my current topic mastery.',
        enabled: true,
      },
    ],
    codeChanges: [],
    codeExecutionHistory: [],
    topicMastery: [],
    studyPlan: [],
    securityScans: [],
    securityThreats: [],
    securityBackups: [],
    visionHistory: [],
    decisions: [],
    creativeProjects: [],
    computerUseTasks: [],
    computerEmergencyStopped: false,
    paperPortfolio: {
      initialCapitalInr: 1000000,
      cashBalanceInr: 1000000,
      positions: [],
      orders: [],
      watchlist: ['NIFTY 50', 'BANKNIFTY', 'SENSEX', 'TCS', 'RELIANCE', 'HDFCBANK', 'INFY'],
    },
    reminders: [
      { id: 'rem-1', title: 'Review OMEGAX Intelligence Architecture', dueTime: '10:00 AM', completed: false },
      { id: 'rem-2', title: 'Sync project memory bundle with cloud backup', dueTime: '02:30 PM', completed: false },
      { id: 'rem-3', title: 'Test multilingual voice commands in Hindi & Hinglish', dueTime: '05:00 PM', completed: true },
    ],
    calendarEvents: [
      { id: 'cal-1', title: 'AI Engineering Sprint Review', date: '2026-12-16', time: '11:00 AM - 12:00 PM', category: 'Work' },
      { id: 'cal-2', title: 'Multilingual Voice System Calibration', date: '2026-12-16', time: '04:00 PM - 04:45 PM', category: 'Engineering' },
      { id: 'cal-3', title: 'Weekly Architecture Retrospective', date: '2026-12-17', time: '10:30 AM - 11:30 AM', category: 'Strategy' },
    ],
    platformConfig: {
      activePersonaId: 'p-universal',
      enabledPlugins: ['plugin-web', 'plugin-linter', 'plugin-math', 'plugin-market'],
      workspaces: [
        { id: 'ws-main', name: 'Default Intelligent Workspace', description: 'General sessions and research queries.', sessionCount: 1 },
        { id: 'ws-dev', name: 'Software Development & Architecture', description: 'Coding sessions, debugging, and system design.', sessionCount: 2 },
        { id: 'ws-research', name: 'Academic & Market Research', description: 'Deep web research and data analysis.', sessionCount: 1 },
      ],
      lastSyncedAt: now,
    },
  };
}

class OmegaxStore {
  private state: OmegaxPersistentState;

  constructor() {
    this.state = this.load();
  }

  private load(): OmegaxPersistentState {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const raw = fs.readFileSync(STATE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as OmegaxPersistentState;
        if (parsed && Array.isArray(parsed.sessions) && Array.isArray(parsed.memories)) {
          const seed = createSeedState();
          return {
            ...seed,
            ...parsed,
            memories: parsed.memories.map((m) => {
              const resolvedLayer = mapCategoryToLayer(m.category, m.layer);
              const flaggedSeed = isSystemSeedMemory(m);
              const cleanedContent =
                SYSTEM_SEED_MEMORY_IDS.has(m.id) && m.content.includes('Beyond Intelligence')
                  ? m.content.replace(/\s*\("Beyond Intelligence"\)/g, '')
                  : m.content;
              const normalizedItem: MemoryItem = {
                ...m,
                content: cleanedContent,
                isSystemSeed: flaggedSeed ? true : m.isSystemSeed,
                layer: resolvedLayer,
              };
              if (!normalizedItem.encrypted && !normalizedItem.sensitive && (!Array.isArray(normalizedItem.localEmbedding) || normalizedItem.localEmbedding.length === 0)) {
                return indexMemoryVector(normalizedItem, resolvedLayer);
              }
              return normalizedItem;
            }),
            memoryProjects: Array.isArray(parsed.memoryProjects)
              ? parsed.memoryProjects.map((p) =>
                  p.id === 'proj-omegax' && p.goal.includes('super intelligence')
                    ? {
                        ...p,
                        goal: 'Build a modular AI workspace with verified reasoning, keyless public web search, and auditable memory.',
                      }
                    : p
                )
              : seed.memoryProjects,
            projects: Array.isArray(parsed.projects) ? parsed.projects : [],
            libraryItems: Array.isArray(parsed.libraryItems) ? parsed.libraryItems : [],
            routerConfig: {
              ...seed.routerConfig,
              ...(parsed.routerConfig ?? {}),
              executionMode:
                parsed.routerConfig?.executionMode === 'web_search' ||
                parsed.routerConfig?.executionMode === 'deep_research' ||
                parsed.routerConfig?.executionMode === 'auto'
                  ? parsed.routerConfig.executionMode
                  : parsed.routerConfig?.preferSearchEngine
                    ? 'web_search'
                    : 'auto',
            },
            permissions: {
              ...seed.permissions,
              ...(parsed.permissions ?? {}),
            },
            voicePreferences: (() => {
              const merged = {
                ...DEFAULT_VOICE_PREFERENCES,
                ...(parsed.voicePreferences ?? {}),
              };
              const legacyRemapped = new Set(['Aoede', 'Charon', 'Fenrir', 'Callirrhoe', 'Iapetus', 'Leda']);
              const mod = getVoiceModProfile(merged.voiceMod ?? 'natural_assistant');
              const normalizedVoice = normalizeVoicePreset(merged.voice, mod.voice);
              return {
                ...merged,
                voiceMod: mod.id,
                voice: legacyRemapped.has(normalizedVoice) ? mod.voice : normalizedVoice,
                pitch: Math.max(0.75, Math.min(1.4, Number(merged.pitch ?? mod.pitch) || mod.pitch)),
              };
            })(),
            providerHealth: (() => {
              const baseHealth = createInitialProviderHealth();
              const loaded = parsed.providerHealth ?? {};
              for (const key of Object.keys(baseHealth) as Array<keyof typeof baseHealth>) {
                if (loaded[key]) {
                  baseHealth[key] = loaded[key];
                }
              }
              return baseHealth;
            })(),
            generatedDocuments: Array.isArray(parsed.generatedDocuments) ? parsed.generatedDocuments : [],
            securityThreats: Array.isArray(parsed.securityThreats) ? parsed.securityThreats : [],
            securityBackups: Array.isArray(parsed.securityBackups) ? parsed.securityBackups : [],
            visionHistory: Array.isArray(parsed.visionHistory) ? parsed.visionHistory : [],
            decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [],
            creativeProjects: Array.isArray(parsed.creativeProjects)
              ? parsed.creativeProjects.map(recoverInterruptedCreativeAssets)
              : [],
            computerUseTasks: Array.isArray(parsed.computerUseTasks)
              ? parsed.computerUseTasks.map(recoverInterruptedComputerTask)
              : [],
            computerEmergencyStopped: Boolean(parsed.computerEmergencyStopped),
            agentTasks: Array.isArray(parsed.agentTasks)
              ? parsed.agentTasks.map(recoverInterruptedTask)
              : [],
            reminders: Array.isArray(parsed.reminders) ? parsed.reminders : seed.reminders,
            calendarEvents: Array.isArray(parsed.calendarEvents) ? parsed.calendarEvents : seed.calendarEvents,
            platformConfig: parsed.platformConfig
              ? {
                  activePersonaId: parsed.platformConfig.activePersonaId || seed.platformConfig!.activePersonaId,
                  enabledPlugins: Array.isArray(parsed.platformConfig.enabledPlugins)
                    ? parsed.platformConfig.enabledPlugins
                    : seed.platformConfig!.enabledPlugins,
                  workspaces: Array.isArray(parsed.platformConfig.workspaces)
                    ? parsed.platformConfig.workspaces
                    : seed.platformConfig!.workspaces,
                  lastSyncedAt: parsed.platformConfig.lastSyncedAt || seed.platformConfig!.lastSyncedAt,
                }
              : seed.platformConfig,
          };
        }
      }
    } catch {
      // Fallback to fresh seed if store file is corrupted
    }
    const seed = createSeedState();
    this.persist(seed);
    return seed;
  }

  private persist(nextState: OmegaxPersistentState = this.state): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STATE_FILE, JSON.stringify(nextState, null, 2), 'utf-8');
    } catch {
      // Non-fatal in read-only edge environments
    }
  }

  getState(): OmegaxPersistentState {
    return this.state;
  }

  save(): void {
    this.persist(this.state);
  }

  addAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
    const log: AuditLogEntry = {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.state.auditLogs = [log, ...this.state.auditLogs].slice(0, 250);
    this.save();
    return log;
  }

  addFeedback(entry: FeedbackEntry): void {
    this.state.feedback = [entry, ...this.state.feedback].slice(0, 200);
    this.save();
  }

  addCodeExecutionResult(res: CodeExecutionResult): void {
    if (!Array.isArray(this.state.codeExecutionHistory)) {
      this.state.codeExecutionHistory = [];
    }
    this.state.codeExecutionHistory = [res, ...this.state.codeExecutionHistory].slice(0, 50);
    this.save();
  }

  loadAnswerCache(): import('../engine/routerResilience').CacheEntry[] {
    try {
      const cacheFile = path.join(DATA_DIR, 'answer-cache.json');
      if (fs.existsSync(cacheFile)) {
        const raw = fs.readFileSync(cacheFile, 'utf-8');
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // Ignore corrupt cache file
    }
    return [];
  }

  saveAnswerCache(entries: import('../engine/routerResilience').CacheEntry[]): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const cacheFile = path.join(DATA_DIR, 'answer-cache.json');
      fs.writeFileSync(cacheFile, JSON.stringify(entries.slice(-250)), 'utf-8');
    } catch {
      // Non-fatal in read-only edge environments
    }
  }
}

export const omegaxStore = new OmegaxStore();
