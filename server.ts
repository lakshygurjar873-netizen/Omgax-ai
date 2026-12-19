import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { attachLiveVisionWebSocket } from './src/server/liveVisionBridge';
import { detectLanguage } from './src/engine/languageDetector';
import {
  applyMemoryCorrection,
  buildConversationContext,
  buildProjectMemoryAuditContext,
  buildVerifiedPersonalMemoryReply,
  detectMemorySaveCandidate,
  detectSensitiveContent,
  enforceMemoryRetentionPolicy,
  exportMemoriesBundle,
  findDuplicateOrConflict,
  mapCategoryToLayer,
  redactSecretsFromText,
  resolveConversationalReferences,
  retrieveRelevantMemories,
} from './src/engine/memoryEngine';
import { buildMathAndEvaluatorPrecheckContext } from './src/engine/mathVerification';
import {
  analyzeEmotionalContext,
  formatEmpatheticResponseInstruction,
} from './src/engine/emotionalIntelligence';
import {
  formatLiveContextBlock,
  isLiveClockTimeQuery,
  sanitizeLiveClientContext,
} from './src/engine/liveContext';
import {
  buildVerifiedUrlSet,
  stripUnverifiedUrls,
} from './src/engine/truthGuard';
import {
  LIGHTWEIGHT_EMBEDDING_DIM,
  LIGHTWEIGHT_EMBEDDING_MODEL,
  buildRoomVectorEntities,
  generateLightweightEmbedding,
  indexMemoryVector,
} from './src/engine/semanticVectorEngine';
import {
  InFlightRequestCoalescer,
  ResponseCache,
  createInitialProviderHealth,
  executeWithResilience,
  isProviderInCooldown,
  normalizeCacheQuery,
  runLocalDeterministicEngine,
  shouldSkipEmbeddingLookup,
} from './src/engine/routerResilience';
import {
  SlidingWindowRateLimiter,
  decryptSensitiveText,
  encryptSensitiveText,
  timingSafeTokenMatch,
} from './src/engine/securityCrypto';
import { runSelfCheck } from './src/engine/selfCheck';
import { routeTask } from './src/engine/taskRouter';
import {
  chunkDocumentText,
  computeSimpleContentHash,
  retrieveDocumentChunks,
  validateDocumentUpload,
} from './src/engine/documentEngine';
import {
  buildKeylessMapsResponseText,
  planExternalServiceRouting,
} from './src/engine/externalSearchEngines';
import { buildSmartFollowUps } from './src/engine/followUpEngine';
import {
  UnifiedTaskRegistry,
  buildPreInferenceContextBlock,
  buildUnifiedLocalFallbackResponse,
  classifySituationalQueryMode,
  isCreatorQuestion,
  isRawWebLinksRequest,
  planUnifiedOrchestration,
} from './src/engine/unifiedOrchestrator';
import { buildAdvancedReasoningPlan } from './src/engine/reasoningEngine';
import { buildMultiAiConsensus } from './src/engine/multiAiEngine';
import {
  AgentTask,
  AttachmentInput,
  ChatMessage,
  ChatSession,
  DocumentRecord,
  FeedbackEntry,
  ImageSearchResult,
  MemoryCategory,
  MemoryItem,
  MemoryLayer,
  ModelId,
  MultiAiModelResponse,
  PermissionSettings,
  ReasoningStage,
  RouterConfig,
  SecurityThreatEvent,
  VoiceModId,
  VoicePreset,
} from './src/engine/types';
import {
  buildDynamicAgentPlan2,
  shouldUseAutonomousAgentForChatTurn,
} from './src/engine/agentOrchestrator2';
import { executeAgentTask2, type AgentExecutionArtifacts } from './src/server/agentRuntime2';
import {
  VOICE_MODS,
  buildEmotionalSpeechStyle,
  buildVoiceModPromptDirective,
  detectTranslationIntent,
  getVoiceModProfile,
  normalizeVoicePreset,
} from './src/engine/voiceNlpEngine';
import { detectVoiceExpressionProfile } from './src/engine/voiceSpeechFormatter';
import { ComputerSessionManager } from './src/server/computerRuntime';
import { executeBackgroundCapabilities } from './src/server/backgroundIntelligence';
import { planBackgroundCapabilities } from './src/engine/backgroundIntent';
import { parseUploadedDocumentBuffer } from './src/server/documentFiles';
import {
  ExecutionModeId,
  getActivityMessage,
  getFinalSynthesisActivityForContext,
  getInitialActivityForContext,
} from './src/engine/activityStatus';
import {
  enrichGroundingSources,
  shouldExposeExternalNavigationCards,
  shouldExposeSourcesPanel,
} from './src/engine/sourceVisibility';
import { buildIsolatedProjectContext } from './src/engine/projectContext';
import { detectWeatherIntent } from './src/engine/weatherAndNews';
import { generateSubQueries, selectResearchMode } from './src/engine/researchEngine';
import {
  discoverAvailableModels,
  formatReadableGeminiError,
  generateTextEmbedding,
  hasGeminiKey,
  invokeGeminiChat,
  probeGeminiModels,
  runDeepResearchQuery,
  runParallelDeepResearch,
  summarizeMemoryCandidate,
  synthesizeSpeechDetailed,
  transcribeAudioBase64,
} from './src/server/geminiService';
import {
  getConfiguredExternalProviders,
  invokeOllamaChat,
  invokeOpenAiCompatibleChat,
} from './src/server/externalProviders';
import {
  classifyTemporalIntent,
  gatherPreInferenceWebContext,
  getConfiguredSearchConnectorsStatus,
  getExternalSearchEnginesHealth,
  publicSourceMonitor,
  runLiveWebResearchFallback,
} from './src/server/liveWebSearch';
import {
  detectMediaGenerationIntent,
  generateLocalPngBuffer,
  generateMediaAssetsForChat,
} from './src/server/localMediaGenerator';
import { checkCreativePromptSafety } from './src/engine/creativeEngine';
import {
  analyzeVisualNeed,
  extractVisualChartsFromText,
  selectRelevantVisuals,
} from './src/engine/visualIntelligence';
import { resolveAutomaticVisuals } from './src/server/visualIntelligenceService';
import { registerPhaseRoutes } from './src/server/phaseRoutes';
import { registerWorkspaceRoutes, resolveSafeStoredLibraryPath } from './src/server/workspaceRoutes';
import { omegaxStore } from './src/server/store';

const PORT = 3000;
const responseCache = new ResponseCache(24 * 60 * 60 * 1000, (entries) => {
  omegaxStore.saveAnswerCache(entries);
});
responseCache.importEntries(omegaxStore.loadAnswerCache());
{
  // Clear obsolete ThinkingLevel.MINIMAL 400 errors on 3.8/3.7 models after fix
  const bootHealth = omegaxStore.getState().providerHealth;
  for (const h of Object.values(bootHealth)) {
    if (h?.lastError && h.lastError.includes('Thinking level MINIMAL is not supported')) {
      h.status = 'healthy';
      h.failures = 0;
      h.lastError = undefined;
    }
  }
}
const apiRateLimiter = new SlidingWindowRateLimiter();
const taskRegistry = new UnifiedTaskRegistry(2, 12);
const chatInFlightCoalescer = new InFlightRequestCoalescer();
const diagnosticComputerManager = new ComputerSessionManager(process.cwd());

function recordSecurityThreat(params: {
  severity: SecurityThreatEvent['severity'];
  category: SecurityThreatEvent['category'];
  source: string;
  detail: string;
  blocked: boolean;
}) {
  const state = omegaxStore.getState();
  const event: SecurityThreatEvent = {
    id: `threat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...params,
  };
  state.securityThreats = [event, ...(state.securityThreats ?? [])].slice(0, 120);
  omegaxStore.addAuditLog({
    action: 'security_threat',
    actor: 'system_router',
    status: params.blocked ? 'blocked' : 'allowed',
    detail: `[${params.category}] ${params.detail}`,
  });
}

function presentMemoryForClient(item: MemoryItem): MemoryItem {
  if (!item.encrypted) return item;
  return {
    ...item,
    content: decryptSensitiveText(item.content),
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '25mb' }));

  // V10 Security Headers (preserve iframe embedding compatibility for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    next();
  });

  // V10 Rate Limiting, Origin Check & Optional Bearer Token Guard for /api/*
  app.use('/api', (req, res, next) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'local';
    const isHeavy = /\/(chat|research|documents\/upload|vision\/analyze|decisions\/analyze|creative\/generate)/.test(
      req.path
    );
    const limitResult = apiRateLimiter.check(
      `${clientIp}:${isHeavy ? 'heavy' : 'std'}`,
      isHeavy ? 40 : 200,
      60 * 1000
    );
    res.setHeader('X-RateLimit-Remaining', String(limitResult.remaining));
    if (!limitResult.allowed) {
      recordSecurityThreat({
        severity: 'medium',
        category: 'rate_limit',
        source: clientIp,
        detail: `Rate limit exceeded on ${req.method} /api${req.path}`,
        blocked: true,
      });
      res.status(429).json({
        error: `Rate limit exceeded. Retry in ${Math.ceil(limitResult.retryAfterMs / 1000)}s.`,
      });
      return;
    }

    // Mutating request Origin check (allow same-host, localhost, and AI Studio preview domains)
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin) {
      try {
        const originUrl = new URL(req.headers.origin);
        const hostHeader = req.headers.host ?? '';
        const trustedOrigin =
          originUrl.host === hostHeader ||
          originUrl.hostname === 'localhost' ||
          originUrl.hostname === '127.0.0.1' ||
          originUrl.hostname.endsWith('.googleusercontent.com') ||
          originUrl.hostname.endsWith('.run.app') ||
          originUrl.hostname.endsWith('.google.com');
        if (!trustedOrigin) {
          recordSecurityThreat({
            severity: 'high',
            category: 'origin_violation',
            source: req.headers.origin,
            detail: `Blocked untrusted cross-origin ${req.method} to /api${req.path}`,
            blocked: true,
          });
          res.status(403).json({ error: 'Cross-origin mutation blocked by origin guard.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'Malformed Origin header rejected.' });
        return;
      }
    }

    // Optional server API token guard when explicitly configured in environment
    const configuredToken = process.env.OMEGAX_API_TOKEN?.trim();
    if (configuredToken) {
      const authHeader = req.headers.authorization;
      const provided = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
      if (!timingSafeTokenMatch(provided, configuredToken)) {
        recordSecurityThreat({
          severity: 'high',
          category: 'auth_failure',
          source: clientIp,
          detail: `Invalid or missing API bearer token on ${req.method} /api${req.path}`,
          blocked: true,
        });
        res.status(401).json({ error: 'Unauthorized: valid API bearer token required.' });
        return;
      }
    }

    next();
  });

  // Health & full initial state
  app.get('/api/state', (_req, res) => {
    const state = omegaxStore.getState();
    res.json({
      ...state,
      memories: state.memories.map(presentMemoryForClient),
      hasApiKey: hasGeminiKey(),
      externalProviders: getConfiguredExternalProviders(),
      searchConnectors: getConfiguredSearchConnectorsStatus(),
    });
  });

  // Serve locally synthesized PNG / MP4 media assets with strict filename allowlist & HTTP Range support
  app.get('/api/media/generated/:fileName', (req, res) => {
    const fileName = String(req.params.fileName || '');
    if (!/^gen-(?:img|vid)-\d+-[a-z0-9]+\.(?:png|jpg|jpeg|webp|mp4)$/i.test(fileName)) {
      res.status(400).json({ error: 'Invalid generated media filename.' });
      return;
    }
    const generatedDir = path.resolve(process.cwd(), '.omegax-workspace/generated');
    const fullPath = path.resolve(generatedDir, fileName);
    if (!fullPath.startsWith(`${generatedDir}${path.sep}`) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Generated media file not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(fullPath);
  });

  // Direct URL-based image creation endpoint (/api/media/create?prompt=...&aspect=16:9&format=json|png)
  app.get('/api/media/create', async (req, res) => {
    try {
      const state = omegaxStore.getState();
      if (state.permissions.creativeGeneration === false) {
        res.status(403).json({ error: 'Media generation is disabled in Security & Permissions.' });
        return;
      }

      const prompt = typeof req.query.prompt === 'string' ? req.query.prompt.trim() : '';
      if (!prompt) {
        res.status(400).json({
          error: 'Query parameter "prompt" is required (e.g. /api/media/create?prompt=solar+system&aspect=16:9).',
        });
        return;
      }
      const safety = checkCreativePromptSafety(prompt);
      if (!safety.allowed) {
        res.status(400).json({ error: safety.reason || 'Prompt failed safety policy.' });
        return;
      }

      const rawAspect = typeof req.query.aspect === 'string' ? req.query.aspect.trim() : '16:9';
      const aspectRatio: '16:9' | '9:16' | '1:1' | '4:3' | '3:4' =
        rawAspect === '9:16' || rawAspect === '1:1' || rawAspect === '4:3' || rawAspect === '3:4'
          ? rawAspect
          : '16:9';

      const generatedDir = path.resolve(process.cwd(), '.omegax-workspace/generated');
      if (!fs.existsSync(generatedDir)) {
        fs.mkdirSync(generatedDir, { recursive: true });
      }

      const rendered = await generateLocalPngBuffer({ prompt, aspectRatio });
      const id = `gen-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const fileName = `${id}.png`;
      fs.writeFileSync(path.join(generatedDir, fileName), rendered.buffer);

      const relativeUrl = `/api/media/generated/${fileName}`;
      const origin = `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;
      const imageUrl = `${origin}${relativeUrl}`;
      const createUrl = `${origin}/api/media/create?prompt=${encodeURIComponent(prompt)}&aspect=${encodeURIComponent(aspectRatio)}`;

      const wantsPngBinary =
        req.query.format === 'png' ||
        req.query.raw === '1' ||
        (typeof req.headers.accept === 'string' &&
          req.headers.accept.includes('image/') &&
          !req.headers.accept.includes('application/json'));

      if (wantsPngBinary) {
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('X-Image-Url', imageUrl);
        res.send(rendered.buffer);
        return;
      }

      res.json({
        ok: true,
        id,
        prompt,
        aspectRatio,
        width: rendered.width,
        height: rendered.height,
        mimeType: 'image/png',
        sizeBytes: rendered.buffer.length,
        imageUrl,
        relativeUrl,
        createUrl,
        generator: 'OMEGAX Local Image Studio (No API Key)',
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to create image from URL.',
      });
    }
  });

  // Create new session
  app.post('/api/sessions', (req, res) => {
    const title = typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim().slice(0, 80)
      : 'New Intelligence Session';
    const rawProjectId =
      typeof req.body?.projectId === 'string' && req.body.projectId.trim()
        ? req.body.projectId.trim()
        : undefined;
    const now = new Date().toISOString();
    const session: ChatSession = {
      id: `session-${Date.now()}`,
      title,
      projectId: rawProjectId,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    const state = omegaxStore.getState();
    state.sessions = [session, ...state.sessions];
    omegaxStore.save();
    res.json(session);
  });

  // Rename session or move between projects
  app.patch('/api/sessions/:id', (req, res) => {
    const state = omegaxStore.getState();
    const session = state.sessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Chat session not found.' });
      return;
    }

    const { title, projectId } = req.body as {
      title?: string;
      projectId?: string | null;
    };

    if (typeof title === 'string' && title.trim()) {
      session.title = title.trim().slice(0, 80);
    }
    if (projectId === null || projectId === '') {
      delete session.projectId;
    } else if (typeof projectId === 'string' && projectId.trim()) {
      session.projectId = projectId.trim();
    }
    session.updatedAt = new Date().toISOString();
    omegaxStore.save();
    res.json({ session, sessions: state.sessions });
  });

  app.delete('/api/sessions/:id', (req, res) => {
    const state = omegaxStore.getState();
    state.sessions = state.sessions.filter((s) => s.id !== req.params.id);
    if (state.sessions.length === 0) {
      const now = new Date().toISOString();
      state.sessions = [
        {
          id: `session-${Date.now()}`,
          title: 'OMEGAX Intelligence Workspace',
          createdAt: now,
          updatedAt: now,
          messages: [],
        },
      ];
    }
    omegaxStore.save();
    res.json({ sessions: state.sessions });
  });

  // Cancel active chat inference by sessionId or requestId
  app.post('/api/chat/cancel', (req, res) => {
    const { sessionId, requestId } = req.body as { sessionId?: string; requestId?: string };
    let cancelledCount = 0;
    if (requestId && typeof requestId === 'string') {
      if (taskRegistry.cancelByRequestId(requestId)) cancelledCount += 1;
    }
    if (sessionId && typeof sessionId === 'string') {
      cancelledCount += taskRegistry.cancelBySession(sessionId);
    }
    res.json({ ok: true, cancelledCount });
  });

  // Protected Live Model Catalog Discovery & Optional Live Probe (via SDK ListModels v1 & v1beta)
  app.get('/api/diagnostics/models', async (req, res) => {
    try {
      const shouldProbe = req.query.probe === '1' || req.query.probe === 'true';
      const [catalog, probeResults] = await Promise.all([
        discoverAvailableModels(true),
        shouldProbe ? probeGeminiModels() : Promise.resolve(undefined),
      ]);
      res.json({
        checkedAt: new Date().toISOString(),
        hasGeminiKey: hasGeminiKey(),
        v1Count: catalog.v1.length,
        v1betaCount: catalog.v1beta.length,
        transcriptionCandidates: catalog.transcriptionCandidates,
        ...(probeResults ? { probeResults } : {}),
        v1: catalog.v1,
        v1beta: catalog.v1beta,
      });
    } catch (err) {
      res.status(500).json({ error: formatReadableGeminiError(err, 'Unable to list Gemini models.') });
    }
  });

  // External Search & Maps Connector Status & Intent Preview (Strict Zero-API-Key Policy)
  app.get('/api/search-engines/status', (_req, res) => {
    const connectors = getConfiguredSearchConnectorsStatus();
    res.json({
      checkedAt: new Date().toISOString(),
      zeroApiKeyPolicy: true,
      connectors,
      enginesHealth: getExternalSearchEnginesHealth(),
      publicSources: connectors.publicTelemetry.sources,
      quotaOptimization: connectors.publicTelemetry.optimization,
    });
  });

  app.post('/api/search-engines/route', (req, res) => {
    const { query } = req.body as { query?: string };
    if (!query || typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'Query is required.' });
      return;
    }
    const cleanQuery = query.trim();
    const connectors = getConfiguredSearchConnectorsStatus();
    const plan = planExternalServiceRouting({
      query: cleanQuery,
      capabilities: connectors,
    });
    res.json({
      query: cleanQuery,
      zeroApiKeyPolicy: true,
      plan,
      enginesHealth: getExternalSearchEnginesHealth(),
    });
  });

  // Protected Live Reliability Audit across all internal OMEGAX intelligence modules
  app.get('/api/diagnostics/audit', async (_req, res) => {
    const state = omegaxStore.getState();
    const geminiConfigured = hasGeminiKey();
    const extProviders = getConfiguredExternalProviders();
    const searchConnectors = getConfiguredSearchConnectorsStatus();
    const hasAnyCloudOrLocalLlm =
      geminiConfigured || extProviders.openaiCompatible.configured || extProviders.ollamaLocal.configured;

    const geminiModelIds: ModelId[] = [
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.7-flash',
      'gemini-3.6-flash',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemma-4-31b-it',
    ];
    const geminiHealthList = geminiModelIds
      .map((id) => state.providerHealth[id])
      .filter((h): h is NonNullable<typeof h> => Boolean(h));
    const healthyGeminiModels = geminiHealthList.filter(
      (h) => h.status === 'healthy' && !isProviderInCooldown(h)
    );
    const primaryHealth = state.providerHealth['gemini-4-hydrogen'];
    const localHealth = state.providerHealth['local-deterministic'];
    const computerCaps = await diagnosticComputerManager.getCapabilities();

    const allGeminiDegraded = geminiConfigured && healthyGeminiModels.length === 0;
    const primaryCooldownActive =
      geminiConfigured && (primaryHealth?.status === 'offline' || isProviderInCooldown(primaryHealth));
    const geminiQuotaOrErr = geminiHealthList.find((h) => h.lastError)?.lastError;

    const llmStatus: 'healthy' | 'degraded' | 'unavailable' = !hasAnyCloudOrLocalLlm
      ? 'unavailable'
      : allGeminiDegraded
        ? 'degraded'
        : 'healthy';

    const activeProviderList = [
      geminiConfigured ? `Gemini (${healthyGeminiModels.length}/${geminiHealthList.length} models ready)` : null,
      extProviders.openaiCompatible.configured
        ? `OpenAI-compatible (${extProviders.openaiCompatible.modelName})`
        : null,
      extProviders.ollamaLocal.configured
        ? `Ollama (${extProviders.ollamaLocal.modelName})`
        : null,
      'Local Deterministic',
    ]
      .filter(Boolean)
      .join(', ');

    const activeSearchList = [
      'Google/BBC/PIB/NASA/HN Public RSS',
      'World Bank Open Data',
      'Wikidata & Wikipedia',
      'Public Webpage & PDF Reader (robots.txt enforced)',
      'DuckDuckGo Web & Images',
      'Bing Web RSS',
      'Wikimedia Commons',
      'YouTube & Internet Archive Reports/Videos',
      'StackOverflow, GitHub, arXiv & OpenAlex',
      searchConnectors.searxngConfigured ? 'Self-Hosted SearXNG' : null,
    ]
      .filter(Boolean)
      .join(', ');

    const modules = [
      {
        id: 'core_brain_router',
        name: 'Core Brain & Task Router',
        status: localHealth?.status === 'healthy' ? (hasAnyCloudOrLocalLlm ? llmStatus : 'degraded') : 'degraded',
        detail: !hasAnyCloudOrLocalLlm
          ? 'No AI model key configured; running Local Deterministic Engine + zero-search-key public sources.'
          : allGeminiDegraded
            ? `AI models throttled (${geminiQuotaOrErr}); active fallback: ${activeProviderList}. (Note: Gemini AI requires its own GEMINI_API_KEY; public web search runs independently without Search API keys.)`
            : primaryCooldownActive
              ? `Primary AI model in cooldown; healthy fallback pool active (${healthyGeminiModels.map((m) => m.modelId).slice(0, 3).join(', ')}). Public web search remains 100% Search-API-key-free.`
              : `Auto-routing active across ${activeProviderList} (${state.routerConfig.offlineMode ? 'Offline mode' : 'Universal 13-domain reasoning'}). Gemini AI uses its own existing key while web research uses zero Search API keys.`,
      },
      {
        id: 'memory_brain',
        name: '5-Layer Memory & Semantic Vector Brain',
        status: state.permissions.memoryEnabled ? 'healthy' : 'degraded',
        detail: `${state.memories.length} memory record(s) across ${state.memoryProjects?.length ?? 0} project(s) with 128d semantic vectors + Android SQLCipher/Room encrypted storage schema ready. Retrieval ${state.permissions.memoryEnabled ? 'enabled' : 'paused by permission'}.`,
      },
      {
        id: 'web_research',
        name: 'Multi-Source Key-Free Public Web Research',
        status: !state.permissions.webSearchGrounding ? 'degraded' : 'healthy',
        detail: !state.permissions.webSearchGrounding
          ? 'Disabled by security permissions.'
          : `${state.researchHistory?.length ?? 0} research brief(s) recorded; key-free sources active: ${activeSearchList}. Cached hits: ${searchConnectors.publicTelemetry.optimization.cacheHits}, duplicates avoided: ${searchConnectors.publicTelemetry.optimization.duplicateQueriesAvoided}.`,
      },
      {
        id: 'external_search_connectors',
        name: 'Key-Free External URLs & Public Source Policy',
        status: 'healthy',
        detail: [
          'Zero-API-Key Policy Active (No Search API keys requested or required)',
          'Google Maps / Brave Search / Google Search: Direct keyless browser URLs only (no scraping)',
          'SerpApi JSON API: Disabled (requires paid API key — unavailable without key)',
        ].join(' · '),
      },
      {
        id: 'document_intelligence',
        name: 'Document Intelligence Engine',
        status: state.permissions.documentAnalysis ? 'healthy' : 'degraded',
        detail: `${state.documents?.length ?? 0} indexed document(s). Local parsers active for PDF/DOCX/XLSX/PPTX/CSV/TXT/MD/JSON + magic-byte/XXE guard.`,
      },
      {
        id: 'vision_studio',
        name: 'Computer Vision & OCR',
        status: !state.permissions.visionAnalysis
          ? 'degraded'
          : !geminiConfigured
            ? 'unavailable'
            : llmStatus,
        detail: !geminiConfigured
          ? 'Requires GEMINI_API_KEY for multimodal image inspection.'
          : `${state.visionHistory?.length ?? 0} visual analysis record(s) stored.`,
      },
      {
        id: 'voice_studio',
        name: 'Voice Transcription & TTS',
        status:
          !state.permissions.voiceTranscription && !state.permissions.textToSpeech
            ? 'degraded'
            : !geminiConfigured
              ? 'unavailable'
              : llmStatus,
        detail: !geminiConfigured
          ? 'Requires GEMINI_API_KEY for Gemini 3.5 Transcribe & 3.8 Flash Lite TTS.'
          : `Voice preferences: ${state.voicePreferences?.voice ?? 'Kore'}, ${state.voiceHistory?.length ?? 0} turn(s) logged.`,
      },
      {
        id: 'coding_assistant',
        name: 'Coding Intelligence Engine',
        status: 'healthy',
        detail: `Static analyzer, stack-trace parser, 9-language symbol extractor, and ${state.codeChanges?.length ?? 0} logged code revision(s) operational.`,
      },
      {
        id: 'agent_workflows',
        name: 'Autonomous Agent & Workflows',
        status: state.permissions.agentExecution ? 'healthy' : 'degraded',
        detail: `${state.workflows?.length ?? 0} workflow template(s), ${state.agentTasks?.length ?? 0} task(s). Approval gates enforced for external/destructive steps.`,
      },
      {
        id: 'decision_lab',
        name: 'Decision Intelligence Lab',
        status: 'healthy',
        detail: `Weighted criteria matrix & scenario engine ready (${state.decisions?.length ?? 0} saved analysis records).`,
      },
      {
        id: 'creative_studio',
        name: 'Creative Studio & Media Pipeline',
        status: !state.permissions.creativeGeneration ? 'degraded' : 'healthy',
        detail: `${state.creativeProjects?.length ?? 0} project(s). Local Image Studio (PNG), Video Studio (FFmpeg H.264 MP4), Canvas & PPTX active with zero API key required${geminiConfigured ? '; Gemini cloud media also enabled' : ''}.`,
      },
      {
        id: 'computer_use',
        name: 'Browser & Workspace Automation',
        status: state.computerEmergencyStopped
          ? 'degraded'
          : computerCaps.browserAutomationSupported
            ? 'healthy'
            : 'unavailable',
        detail: state.computerEmergencyStopped
          ? 'Emergency Stop active.'
          : `${computerCaps.browserRuntimeDetail}; sandbox files ${computerCaps.sandboxRoot} ready; native OS desktop GUI unavailable in headless container.`,
      },
      {
        id: 'education_market',
        name: 'Education Tutor & Market Simulator',
        status: 'healthy',
        detail: `${state.topicMastery?.length ?? 0} mastery topic(s) and simulated paper portfolio (₹${state.paperPortfolio.cashBalanceInr.toLocaleString('en-IN')} cash) active.`,
      },
      {
        id: 'security_posture',
        name: 'Security, Audit & Rate Guard',
        status: 'healthy',
        detail: `${state.auditLogs.length} audit log(s), ${state.securityThreats?.length ?? 0} threat event(s), sliding-window limiter & Origin guard active.`,
      },
    ];

    const summary = {
      total: modules.length,
      healthy: modules.filter((m) => m.status === 'healthy').length,
      degraded: modules.filter((m) => m.status === 'degraded').length,
      unavailable: modules.filter((m) => m.status === 'unavailable').length,
      activeTasks: taskRegistry.listActive().length,
    };

    res.json({
      checkedAt: new Date().toISOString(),
      hasGeminiKey: geminiConfigured,
      externalProviders: extProviders,
      searchConnectors,
      summary,
      modules,
    });
  });

  // Primary Multi-Stage Chat Inference Endpoint (Unified Invisible Brain + Background Intelligence + SSE Streaming)
  const executeUnifiedChatTurn = async (
    req: express.Request,
    res: express.Response,
    emitStreamEvent?: (eventName: string, payload: unknown) => void
  ): Promise<{
    statusCode: number;
    body: Record<string, unknown>;
  }> => {
    const startTotal = Date.now();
    let registeredRequestId: string | null = null;
    try {
      emitStreamEvent?.('status', { phase: getActivityMessage('understanding_question') });
      const {
        sessionId,
        requestId,
        message,
        forceDeepResearch = false,
        executionMode,
        searchFirst,
        editMessageId,
        projectId,
        libraryItemIds = [],
        attachments = [],
        voiceMod,
        isVoiceTurn = false,
        multiAiMode = false,
        personaPrompt,
        liveContext: rawLiveContext,
      } = req.body as {
        sessionId?: string;
        requestId?: string;
        message?: string;
        forceDeepResearch?: boolean;
        executionMode?: ExecutionModeId;
        searchFirst?: boolean;
        editMessageId?: string;
        projectId?: string;
        libraryItemIds?: string[];
        attachments?: AttachmentInput[];
        voiceMod?: VoiceModId;
        isVoiceTurn?: boolean;
        multiAiMode?: boolean;
        personaPrompt?: string;
        liveContext?: unknown;
      };
      const sanitizedLiveContext = sanitizeLiveClientContext(rawLiveContext);

      if (!message || typeof message !== 'string' || !message.trim()) {
        return { statusCode: 400, body: { error: 'Message text is required.' } };
      }

      const trimmedQuery = message.trim();
      const state = omegaxStore.getState();

      if (attachments.length > 0 && !state.permissions.documentAnalysis) {
        omegaxStore.addAuditLog({
          action: 'chat_inference',
          actor: 'user',
          status: 'blocked',
          detail: 'Document/image analysis blocked by active security permission settings.',
        });
        return {
          statusCode: 403,
          body: { error: 'Document & image analysis is disabled in Security & Permissions.' },
        };
      }

      const resolvedProjectId =
        typeof projectId === 'string' && projectId.trim() ? projectId.trim() : undefined;

      let session = state.sessions.find((s) => s.id === sessionId);
      if (!session) {
        const now = new Date().toISOString();
        session = {
          id: `session-${Date.now()}`,
          title: trimmedQuery.slice(0, 48),
          projectId: resolvedProjectId,
          createdAt: now,
          updatedAt: now,
          messages: [],
        };
        state.sessions = [session, ...state.sessions];
      } else {
        if (resolvedProjectId && !session.projectId && session.messages.length === 0) {
          session.projectId = resolvedProjectId;
        }
        if (session.messages.length === 0 && session.title === 'New Intelligence Session') {
          session.title = trimmedQuery.slice(0, 48);
        }
      }

      let isEditedUserTurn = false;
      if (typeof editMessageId === 'string' && editMessageId.trim()) {
        const editIdx = session.messages.findIndex(
          (m) => m.id === editMessageId.trim() && m.role === 'user'
        );
        if (editIdx !== -1) {
          session.messages = session.messages.slice(0, editIdx);
          session.rollingSummary = undefined;
          session.summarizedUpToCount = 0;
          isEditedUserTurn = true;
        }
      }

      const registration = taskRegistry.register(session.id, requestId);
      if (!registration.allowed || !registration.record) {
        return { statusCode: 429, body: { error: registration.reason || 'Request limit active.' } };
      }
      registeredRequestId = registration.record.requestId;
      const abortSignal = registration.record.controller.signal;

      res.on('close', () => {
        if (!res.writableEnded && registeredRequestId) {
          taskRegistry.cancelByRequestId(registeredRequestId);
        }
      });

      const stages: ReasoningStage[] = [];

      // Stage 1: Language Detection + Active Conversation Context & Unified Capability Plan
      const t1 = Date.now();
      const language = detectLanguage(trimmedQuery);
      const contextWindow = buildConversationContext(
        session.messages.map((m) => ({ role: m.role, content: m.content })),
        session.rollingSummary ?? '',
        6
      );
      if (contextWindow.rollingSummary) {
        session.rollingSummary = redactSecretsFromText(contextWindow.rollingSummary);
        session.summarizedUpToCount = contextWindow.summarizedCount;
      }
      const refResolution = resolveConversationalReferences(
        trimmedQuery,
        contextWindow.recentMessages,
        session.rollingSummary ?? contextWindow.rollingSummary
      );
      const routingQuery = refResolution.isContextualFollowUp ? refResolution.resolvedQuery : trimmedQuery;
      const resolvedExecutionMode: ExecutionModeId =
        executionMode === 'deep_research' || executionMode === 'web_search' || executionMode === 'auto'
          ? executionMode
          : forceDeepResearch
            ? 'deep_research'
            : state.routerConfig.executionMode === 'deep_research' ||
                state.routerConfig.executionMode === 'web_search'
              ? state.routerConfig.executionMode
              : state.routerConfig.preferSearchEngine
                ? 'web_search'
                : 'auto';
      const preEmotionGuard = analyzeEmotionalContext(trimmedQuery);
      const isCreatorTurn = isCreatorQuestion(trimmedQuery);
      const isExplicitBriefOrStrictFormat =
        /\b(?:sirf\s+(?:\d+|ek|one)\s*(?:shabd|word|words|line|lines|sentence|vakya)|sirf\s+(?:haan|ha|yes)(?:\s*(?:ya|\/|or)\s*(?:na|naa|nahi|no))?|one\s+word|1\s+word|single\s+word|1\s+line|one\s+line|yes\s*(?:\/|or)\s*no\s+only|only\s+yes\s*(?:\/|or)\s*no|in\s+short|short\s+answer|briefly|seedha\s+jawab)\b|सिर्फ\s*(?:\d+|एक)\s*(?:शब्द|लाइन|वाक्य)|एक\s*(?:शब्द|लाइन|वाक्य)|सिर्फ\s*(?:हाँ|हां)(?:\s*(?:\/|या)\s*(?:ना|नहीं))?/iu.test(
          trimmedQuery
        );
      const isSimpleMathTurn =
        /^\s*(?:what\s+is\s+)?[\d\s+\-*/().×÷%=^]+(?:kitna\s+hota\s+hai)?[?\s]*$/i.test(trimmedQuery) ||
        /\b(?:average\s+speed|train\s+travels|round\s+trip)\b/i.test(trimmedQuery);
      const isSimpleShortGreeting =
        /^(?:hi+|hii+|hello+|hey+|namaste|namaskar|pranam|kaise\s+ho|kya\s+haal\s+hai|good\s+(?:morning|afternoon|evening|night)|thanks|thank\s+you|shukriya|bye)[!.\s?]*$/i.test(
          trimmedQuery
        );
      const isGenuineResearchPrompt =
        /\b(?:deep\s+research|full\s+report|detailed\s+report|research\s+report|comprehensive|verified\s+sources?|latest\s+news|current\s+affairs|today'?s\s+news|this\s+week|breaking\s+news|multi-?source|compare\s+.+\s+(?:and|vs|versus)|market\s+analysis|literature\s+review|fact\s*-?check|citations?|bibliography)\b|डीप\s*रिसर्च|विस्तृत\s*रिपोर्ट|गहन\s*अध्ययन|ताज़ा\s*खबर|आज\s*की\s*खबर|प्रमाणित\s*स्रोत|सत्यापित\s*स्रोत/iu.test(
          trimmedQuery
        );
      const isClockQuery = isLiveClockTimeQuery(trimmedQuery);
      const isLiveDeviceQuery =
        isClockQuery ||
        /\b(?:battery|charging|gps|coordinates?|my\s+location|meri\s+location|exact\s+location|online\s+status|network\s+status|connection\s+type|abhi\s+(?:date|din|tarikh))\b/iu.test(
          trimmedQuery
        );
      const shouldSuppressStickyDeepResearch =
        preEmotionGuard.suppressUnsolicitedResearch ||
        isCreatorTurn ||
        isExplicitBriefOrStrictFormat ||
        isSimpleShortGreeting ||
        isClockQuery ||
        (isSimpleMathTurn && !/\b(?:research|sources?|cite|report|verified\s+sources)\b/i.test(trimmedQuery)) ||
        !isGenuineResearchPrompt;
      const effectiveForceDeepResearch = Boolean(
        forceDeepResearch ||
          (resolvedExecutionMode === 'deep_research' && !shouldSuppressStickyDeepResearch)
      );

      const isolatedProjectCtx = buildIsolatedProjectContext({
        projectId: session.projectId,
        projects: state.projects ?? [],
        memories: state.memories,
        documents: state.documents ?? [],
        libraryItems: state.libraryItems ?? [],
        attachedLibraryItemIds: Array.isArray(libraryItemIds) ? libraryItemIds : [],
      });

      const orchestrationPlan = planUnifiedOrchestration({
        query: routingQuery,
        attachments,
        hasStoredDocuments: isolatedProjectCtx.scopedDocuments.length > 0 || libraryItemIds.length > 0,
        forceDeepResearch: effectiveForceDeepResearch,
      });
      const mediaGenIntent = detectMediaGenerationIntent(trimmedQuery);
      stages.push({
        stage: 'Language & Context Analysis',
        status: 'completed',
        durationMs: Math.max(1, Date.now() - t1),
        summary: `Detected ${language.language} (${Math.round(language.confidence * 100)}% confidence)${refResolution.isContextualFollowUp ? ` · follow-up (${refResolution.followUpKind})` : ''}; capabilities: ${orchestrationPlan.capabilities.join(', ')}.`,
      });

      // Stage 2: Intelligent Task Router
      const t2 = Date.now();
      const extProvidersStatus = getConfiguredExternalProviders();
      const routing = routeTask({
        query: routingQuery,
        hasAttachments: attachments.length > 0 || libraryItemIds.length > 0,
        attachmentMimeTypes: attachments.map((a) => a.mimeType),
        hasHistory: session.messages.length > 0,
        forceDeepResearch: effectiveForceDeepResearch || orchestrationPlan.needsLiveResearch,
        followUpKind: refResolution.followUpKind,
        routerConfig: state.routerConfig,
        permissions: state.permissions,
        feedback: state.feedback,
        availableProviders: {
          gemini: hasGeminiKey(),
          openaiCompatible: extProvidersStatus.openaiCompatible.configured,
          ollamaLocal: extProvidersStatus.ollamaLocal.configured,
        },
      });
      stages.push({
        stage: 'Intelligent Task Routing',
        status: routing.ambiguity?.isAmbiguous ? 'warning' : 'completed',
        durationMs: Math.max(1, Date.now() - t2),
        summary: routing.rationale,
      });

      // Stage 3: Parallel Pre-Inference (Attachments + Document RAG + Memory Retrieval + Environment Check)
      const t3 = Date.now();
      const situationalIntent = classifySituationalQueryMode({
        query: refResolution.resolvedQuery,
        category: routing.category,
        knowledgeDomain: routing.knowledgeDomain,
        requiredTools: routing.requiredTools,
        hasAttachments: attachments.length > 0 || libraryItemIds.length > 0,
        hasHistory: session.messages.length > 0,
        forceDeepResearch: effectiveForceDeepResearch,
      });
      const weatherIntent = detectWeatherIntent(refResolution.resolvedQuery);
      const nonSensitiveMemories = isolatedProjectCtx.scopedMemories.filter(
        (m) => !m.encrypted && !m.sensitive
      );
      const embeddingGate = shouldSkipEmbeddingLookup({
        memoryEnabled: state.permissions.memoryEnabled,
        offlineMode: state.routerConfig.offlineMode,
        memories: nonSensitiveMemories,
        query: refResolution.resolvedQuery,
        requiredTools: routing.requiredTools,
      });

      const memoryDigest =
        nonSensitiveMemories
          .filter((m) => m.approved && (m.category === 'preference' || m.category === 'instruction'))
          .map((m) => `${m.id}:${m.updatedAt}`)
          .sort()
          .join('|') || 'none';

      const translationIntent = detectTranslationIntent(trimmedQuery);
      const isPureTranslationQuery =
        translationIntent.isTranslationRequest && !effectiveForceDeepResearch;
      const effectiveSearchFirst =
        !isPureTranslationQuery &&
        (resolvedExecutionMode === 'web_search' ||
          effectiveForceDeepResearch ||
          Boolean(searchFirst ?? state.routerConfig.preferSearchEngine));
      const preferRawSearchOnly =
        effectiveSearchFirst &&
        !effectiveForceDeepResearch &&
        (!hasGeminiKey() || state.routerConfig.offlineMode || isRawWebLinksRequest(trimmedQuery));
      const temporalIntent = classifyTemporalIntent(trimmedQuery);
      const searchConnectorsStatus = getConfiguredSearchConnectorsStatus();
      const externalRoutePlan = planExternalServiceRouting({
        query: refResolution.resolvedQuery,
        category: routing.category,
        situationalMode: situationalIntent.mode,
        isMediaGeneration: mediaGenIntent.isGenerationRequest,
        isNewsQuery: temporalIntent === 'current_news',
        capabilities: searchConnectorsStatus,
      });
      const explicitlyNeedsLiveWeb =
        weatherIntent.isWeatherQuery ||
        effectiveForceDeepResearch ||
        resolvedExecutionMode === 'web_search' ||
        Boolean(searchFirst) ||
        temporalIntent === 'current_news' ||
        temporalIntent === 'future_outlook' ||
        isGenuineResearchPrompt ||
        /\b(?:sources?|citations?|cite|references?|links?|urls?|websites?|today|latest|current|recent|202\d|price|stock|score|who\s+is\s+the\s+(?:current|present)|abhi\s+kaun|vartaman)\b|स्रोत|लिंक|ताज़ा|आज|अभी|वर्तमान|कीमत|भाव/iu.test(
          trimmedQuery
        );
      const allowWebForIntent =
        !isPureTranslationQuery &&
        !mediaGenIntent.isGenerationRequest &&
        !isExplicitBriefOrStrictFormat &&
        !isCreatorTurn &&
        !isClockQuery &&
        !preEmotionGuard.suppressUnsolicitedResearch &&
        situationalIntent.mode !== 'assistant_identity' &&
        situationalIntent.mode !== 'conversational_casual' &&
        situationalIntent.mode !== 'personal_memory' &&
        situationalIntent.mode !== 'location_maps' &&
        situationalIntent.mode !== 'mathematics_local' &&
        explicitlyNeedsLiveWeb &&
        (weatherIntent.isWeatherQuery ||
          effectiveForceDeepResearch ||
          effectiveSearchFirst ||
          situationalIntent.shouldFetchWebContext ||
          Boolean(orchestrationPlan.researchClassification?.needsInternetResearch) ||
          (situationalIntent.mode === 'gemini_reasoning' &&
            (routing.useSearchGrounding ||
              orchestrationPlan.needsLiveResearch ||
              temporalIntent === 'current_news' ||
              temporalIntent === 'historical' ||
              temporalIntent === 'future_outlook')));

      const sourceContext = [
        allowWebForIntent && state.permissions.webSearchGrounding ? 'public_web' : 'ai_direct',
        externalRoutePlan.intentCategory,
        resolvedExecutionMode,
        session.projectId ?? 'global',
      ].join(':');
      const cacheContext = {
        intentMode: situationalIntent.mode,
        language: language.language,
        sourceContext,
      };
      const cacheFilter = {
        intentMode: situationalIntent.mode,
        language: language.language,
        sourceContext,
        disableCache:
          situationalIntent.mode === 'personal_memory' ||
          refResolution.isContextualFollowUp ||
          weatherIntent.isWeatherQuery ||
          isLiveDeviceQuery ||
          effectiveForceDeepResearch ||
          Boolean(session.projectId) ||
          libraryItemIds.length > 0 ||
          (explicitlyNeedsLiveWeb && (!state.permissions.webSearchGrounding || state.routerConfig.offlineMode)),
        rejectSearchResults: !situationalIntent.shouldUseSearchEngine && !allowWebForIntent,
        rejectDegradedFallback: true,
        rejectLocalEngine:
          situationalIntent.mode !== 'mathematics_local' &&
          situationalIntent.mode !== 'location_maps' &&
          !situationalIntent.shouldUseSearchEngine,
      };
      const isQuickConversationalMode =
        !effectiveForceDeepResearch &&
        (situationalIntent.mode === 'assistant_identity' ||
          situationalIntent.mode === 'conversational_casual' ||
          situationalIntent.mode === 'personal_memory' ||
          (situationalIntent.mode === 'gemini_reasoning' && routing.complexity === 'low'));
      const disableCacheForTurn =
        cacheFilter.disableCache ||
        situationalIntent.mode === 'personal_memory' ||
        refResolution.isContextualFollowUp;
      const effectiveRouterConfig = isQuickConversationalMode
        ? {
            ...state.routerConfig,
            enableCache: disableCacheForTurn ? false : state.routerConfig.enableCache,
            timeoutMs: Math.min(state.routerConfig.timeoutMs, 10000),
            maxRetries: 0,
          }
        : {
            ...state.routerConfig,
            enableCache: disableCacheForTurn ? false : state.routerConfig.enableCache,
            timeoutMs:
              routing.thinkingDepth === 'HIGH' || routing.thinkingDepth === 'XHIGH'
                ? Math.max(state.routerConfig.timeoutMs, 26000)
                : Math.min(state.routerConfig.timeoutMs, 18000),
            maxRetries: routing.fallbackChain.length > 1 ? 0 : Math.min(state.routerConfig.maxRetries, 1),
          };

      const backgroundPreview = planBackgroundCapabilities({
        query: trimmedQuery,
        hasAttachments: attachments.length > 0 || libraryItemIds.length > 0,
        hasStoredDocuments: isolatedProjectCtx.scopedDocuments.length > 0,
      });
      const bypassEarlyCacheForBackground = backgroundPreview.activatedCapabilities.some(
        (cap) =>
          cap === 'memory_context' ||
          cap === 'builder_studio' ||
          cap === 'agents_workflows' ||
          cap === 'platform_hub'
      );

      const earlyCacheCandidate =
        effectiveRouterConfig.enableCache &&
        !cacheFilter.disableCache &&
        !bypassEarlyCacheForBackground &&
        attachments.length === 0 &&
        libraryItemIds.length === 0 &&
        !orchestrationPlan.needsDocumentRag &&
        !orchestrationPlan.hasStackTrace &&
        !mediaGenIntent.isGenerationRequest
          ? responseCache.findMatch(trimmedQuery, memoryDigest, true, cacheFilter)
          : null;

      const parsedDocumentsText: string[] = [];
      const geminiAttachments: AttachmentInput[] = [];

      // Inject explicitly reused Library items safely
      if (Array.isArray(libraryItemIds) && libraryItemIds.length > 0) {
        const selectedLibItems = (state.libraryItems ?? []).filter((item) =>
          libraryItemIds.includes(item.id)
        );
        for (const libItem of selectedLibItems.slice(0, 4)) {
          if (libItem.kind === 'image' && libItem.storedFilePath) {
            const absPath = resolveSafeStoredLibraryPath(libItem.storedFilePath);
            if (absPath && fs.existsSync(absPath)) {
              const imgBuf = fs.readFileSync(absPath);
              geminiAttachments.push({
                name: libItem.fileName || libItem.title,
                mimeType: libItem.mimeType || 'image/png',
                base64Data: imgBuf.toString('base64'),
                sizeBytes: imgBuf.length,
              });
              continue;
            }
          }
          const libText = libItem.content || libItem.summary || '';
          if (libText.trim()) {
            parsedDocumentsText.push(
              `--- Library Item (${libItem.kind}): ${libItem.title} ---\n${libText.slice(0, 6000)}`
            );
          }
        }
      }

      const shouldFetchWebContext =
        !earlyCacheCandidate &&
        state.permissions.webSearchGrounding &&
        allowWebForIntent;

      const activityCtx = {
        executionMode: resolvedExecutionMode,
        category: routing.category,
        isWeather: weatherIntent.isWeatherQuery,
        isNews: temporalIntent === 'current_news',
        isCoding: routing.category === 'coding' || orchestrationPlan.hasStackTrace,
        isImageGeneration: mediaGenIntent.isGenerationRequest,
        isDocumentAnalysis: attachments.length > 0 || libraryItemIds.length > 0 || orchestrationPlan.needsDocumentRag,
        isDeepResearch: effectiveForceDeepResearch || routing.category === 'deep_research',
        isWebSearch: shouldFetchWebContext,
      };
      emitStreamEvent?.('status', { phase: getInitialActivityForContext(activityCtx) });

      const hasAnyGeminiCooldown = Object.values(state.providerHealth).some((h) =>
        isProviderInCooldown(h)
      );

      const skipAutoIncludePrefs =
        situationalIntent.mode === 'personal_memory' ||
        situationalIntent.mode === 'assistant_identity' ||
        situationalIntent.mode === 'conversational_casual';

      const shouldRecallMemoriesForQuery =
        state.permissions.memoryEnabled &&
        situationalIntent.mode !== 'assistant_identity' &&
        situationalIntent.mode !== 'conversational_casual' &&
        situationalIntent.mode !== 'location_maps' &&
        situationalIntent.mode !== 'web_search_direct' &&
        situationalIntent.mode !== 'mathematics_local';

      const visualPlan = analyzeVisualNeed({
        query: refResolution.resolvedQuery,
        category: routing.category,
        situationalMode: situationalIntent.mode,
        hasAttachments: attachments.length > 0 || libraryItemIds.length > 0,
        isMediaGeneration: mediaGenIntent.isGenerationRequest,
      });

      const [memorySettled, attachmentsSettled, computerCapsSettled, liveWebSettled, autoVisualSettled] = await Promise.allSettled([
        (async () => {
          if (!shouldRecallMemoriesForQuery) return [];
          const queryLocalEmbedding = generateLightweightEmbedding(refResolution.resolvedQuery);
          let queryEmbedding: number[] | undefined;
          if (!earlyCacheCandidate && !embeddingGate.skip && !hasAnyGeminiCooldown && !effectiveSearchFirst) {
            try {
              queryEmbedding = await generateTextEmbedding(refResolution.resolvedQuery);
            } catch {
              queryEmbedding = undefined;
            }
          }
          return retrieveRelevantMemories(refResolution.resolvedQuery, nonSensitiveMemories, {
            queryEmbedding,
            queryLocalEmbedding,
            useLocalEmbeddings: true,
            excludeSystemSeeds: true,
            skipAutoIncludeCorePrefs: skipAutoIncludePrefs,
            limit: 5,
          });
        })(),
        (async () => {
          if (attachments.length > 0) {
            emitStreamEvent?.('status', { phase: getActivityMessage('reading_document') });
          }
          for (const att of attachments.slice(0, 3)) {
            if (abortSignal.aborted) break;
            const mime = (att.mimeType || '').toLowerCase();
            if (mime.startsWith('image/')) {
              geminiAttachments.push(att);
              continue;
            }
            if (!att.base64Data || typeof att.base64Data !== 'string') {
              throw new Error(`Attachment ${att.name || 'file'} is missing base64Data.`);
            }
            emitStreamEvent?.('status', { phase: getActivityMessage('extracting_document') });
            const cleanB64 = att.base64Data.includes(',') ? att.base64Data.split(',')[1] : att.base64Data;
            const buf = Buffer.from(cleanB64, 'base64');
            const validation = validateDocumentUpload({ name: att.name, sizeBytes: buf.length });
            if (!validation.valid) {
              throw new Error(validation.error || `Rejected attachment ${att.name}`);
            }
            const parsed = await parseUploadedDocumentBuffer({
              name: att.name,
              mimeType: att.mimeType,
              buffer: buf,
            });
            const textToUse =
              parsed.extractedText?.trim() ||
              parsed.summary?.trim() ||
              `Uploaded ${att.name} (${validation.category})`;
            parsedDocumentsText.push(`--- Attachment: ${att.name} ---\n${textToUse.slice(0, 6000)}`);

            // Persist valid uploaded document into internal Document Hub scoped cleanly to session project
            const contentHash = computeSimpleContentHash(textToUse);
            if (
              !state.documents.some(
                (d) => d.contentHash === contentHash && d.projectId === session.projectId
              )
            ) {
              const chunks = chunkDocumentText(textToUse, 700);
              const newDoc: DocumentRecord = {
                id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: att.name,
                mimeType: att.mimeType,
                sizeBytes: buf.length,
                category: validation.category,
                pageCount: Math.max(1, chunks.reduce((mx, c) => Math.max(mx, c.page), 1)),
                extractedText: textToUse,
                chunks,
                tables: parsed.tables,
                summary: parsed.summary || textToUse.slice(0, 200),
                contentHash,
                parserUsed: parsed.parserUsed,
                embeddedAssetsNote: parsed.embeddedAssetsNote,
                spreadsheet: parsed.spreadsheet,
                projectId: session.projectId,
                createdAt: new Date().toISOString(),
              };
              state.documents = [newDoc, ...(state.documents ?? [])].slice(0, 60);
            }

            // Allow inline PDF bytes ONLY when Gemini PDF OCR/vision is needed and file <= 8MB
            if (validation.ext === 'pdf' && parsed.needsVisionOrPdfOcr && buf.length <= 8 * 1024 * 1024) {
              geminiAttachments.push(att);
            }
          }
          if (attachments.length > 0) {
            emitStreamEvent?.('status', { phase: getActivityMessage('analyzing_document') });
          }
        })(),
        orchestrationPlan.wantsComputerInspection
          ? diagnosticComputerManager.getCapabilities()
          : Promise.resolve(null),
        shouldFetchWebContext
          ? gatherPreInferenceWebContext({
              query: refResolution.resolvedQuery,
              language,
              forceDeepResearch: effectiveForceDeepResearch,
              onProgress: (phase) => emitStreamEvent?.('status', { phase }),
            })
          : Promise.resolve(null),
        visualPlan.shouldAttachVisuals
          ? resolveAutomaticVisuals({
              query: refResolution.resolvedQuery,
              plan: visualPlan,
              language: language.language,
              allowWebSearch: state.permissions.webSearchGrounding,
              allowCreativeGeneration: state.permissions.creativeGeneration !== false,
              offlineMode: state.routerConfig.offlineMode,
              publicOrigin: `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`,
              workspaceRoot: process.cwd(),
            })
          : Promise.resolve({
              images: [] as ImageSearchResult[],
              visualNotice: undefined as string | undefined,
            }),
      ]);

      if (attachmentsSettled.status === 'rejected') {
        const msg =
          attachmentsSettled.reason instanceof Error
            ? attachmentsSettled.reason.message
            : 'Attachment processing failed.';
        return { statusCode: 400, body: { error: msg } };
      }

      if (abortSignal.aborted) {
        return { statusCode: 499, body: { cancelled: true, error: 'Request cancelled.' } };
      }

      const recalled = memorySettled.status === 'fulfilled' ? memorySettled.value : [];
      const retrievedDocChunks =
        orchestrationPlan.needsDocumentRag && isolatedProjectCtx.scopedDocuments.length > 0
          ? retrieveDocumentChunks(refResolution.resolvedQuery, isolatedProjectCtx.scopedDocuments, 5)
          : [];

      const computerCaps = computerCapsSettled.status === 'fulfilled' ? computerCapsSettled.value : null;
      const sandboxPreviewNote =
        computerCaps && orchestrationPlan.wantsComputerInspection
          ? `Browser automation ready: ${computerCaps.browserRuntimeDetail}. Workspace root: ${computerCaps.sandboxRoot}.`
          : undefined;

      const liveWebContext = liveWebSettled.status === 'fulfilled' ? liveWebSettled.value : null;
      const autoVisualResult =
        autoVisualSettled.status === 'fulfilled' ? autoVisualSettled.value : { images: [] };

      if (activityCtx.isCoding) {
        emitStreamEvent?.('status', {
          phase: orchestrationPlan.hasStackTrace
            ? getActivityMessage('identifying_issues')
            : getActivityMessage('analyzing_project'),
        });
      }

      const backgroundResult =
        !mediaGenIntent.isGenerationRequest &&
        !weatherIntent.isWeatherQuery &&
        !(situationalIntent.mode === 'location_maps' && externalRoutePlan.locationIntent?.isLocationQuery)
          ? await executeBackgroundCapabilities({
              query: trimmedQuery,
              resolvedQuery: refResolution.resolvedQuery,
              language,
              state,
              hasAttachments: attachments.length > 0 || libraryItemIds.length > 0,
              recalledMemories: recalled.map((r) => r.item),
              workspaceRoot: process.cwd(),
              abortSignal,
              onCacheInvalidate: () => responseCache.clear(),
            })
          : null;

      // Autonomous Agent Intelligence 2.0: Auto-activate ONLY for complex multi-step, coding, deep research, analysis, or computer tasks
      const agentDecision = shouldUseAutonomousAgentForChatTurn({
        query: refResolution.resolvedQuery,
        attachmentsCount: attachments.length + libraryItemIds.length,
        executionMode: resolvedExecutionMode,
        agentExecutionEnabled: state.permissions.agentExecution,
      });

      let agentArtifacts: AgentExecutionArtifacts | null = null;
      if (
        agentDecision.activate &&
        !mediaGenIntent.isGenerationRequest &&
        !weatherIntent.isWeatherQuery &&
        !isCreatorTurn &&
        !isClockQuery &&
        !(situationalIntent.mode === 'location_maps' && externalRoutePlan.locationIntent?.isLocationQuery) &&
        !(backgroundResult && backgroundResult.preferDirectReply)
      ) {
        const publicOrigin = `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;
        emitStreamEvent?.('status', {
          phase: `Activating ${agentDecision.classification.mode.replace('_', ' ')}...`,
        });
        const plannedTask = buildDynamicAgentPlan2({
          goal: refResolution.resolvedQuery,
          saveResultToMemory: /\b(save|remember|note|memory)\b/i.test(trimmedQuery),
          hasAttachments: attachments.length > 0 || libraryItemIds.length > 0,
          hasDocuments: isolatedProjectCtx.scopedDocuments.length > 0,
          executionMode: resolvedExecutionMode,
          sessionId: session.id,
        });
        agentArtifacts = await executeAgentTask2(plannedTask, {
          state,
          workspaceRoot: process.cwd(),
          computerManager: diagnosticComputerManager,
          projectId: session.projectId,
          publicOrigin,
          approveSensitive: false,
          abortSignal,
          onCacheInvalidate: () => responseCache.clear(),
          onProgress: (phase) => emitStreamEvent?.('status', { phase }),
        });
        state.agentTasks = [agentArtifacts.task, ...state.agentTasks].slice(0, 30);
        stages.push({
          stage: `Autonomous Agent Execution (${agentArtifacts.task.mode ?? 'deep_agent'})`,
          status:
            agentArtifacts.task.verificationReport?.completionStatus === 'COMPLETED'
              ? 'completed'
              : 'warning',
          durationMs: agentArtifacts.task.steps.reduce((acc, s) => acc + (s.durationMs ?? 0), 0) || 1,
          summary:
            agentArtifacts.task.verificationReport?.summary ??
            `Executed ${agentArtifacts.task.steps.length} step(s).`,
        });
      }

      const baseUnifiedContext = buildPreInferenceContextBlock({
        query: trimmedQuery,
        plan: orchestrationPlan,
        parsedDocumentsText,
        retrievedDocChunks,
        recalledMemories: recalled.map((r) => r.item),
        topicMastery: state.topicMastery,
        marketWatchlist: state.paperPortfolio?.watchlist,
        marketCashInr: state.paperPortfolio?.cashBalanceInr,
        sandboxPreviewNote,
      });

      const creatorDirective = isCreatorQuestion(trimmedQuery)
        ? 'Creator Attribution Directive: The user is asking who created or built you. State clearly and directly that you were created by Lakshya (Hinglish: "Mujhe Lakshya dwara banaya gaya hai."; Hindi: "मुझे लक्ष्य (Lakshya) द्वारा बनाया गया है।"; English: "I was created by Lakshya."). Do NOT say Google or any other company created you.'
        : '';

      const effectiveVoiceMod = voiceMod ?? state.voicePreferences?.voiceMod;
      const voiceModDirective =
        effectiveVoiceMod || translationIntent.isTranslationRequest || isVoiceTurn
          ? buildVoiceModPromptDirective({
              voiceMod: effectiveVoiceMod,
              detectedLanguage: language.language,
              translationIntent,
              isVoiceTurn,
            })
          : '';

      const continuityDirective =
        refResolution.isContextualFollowUp && refResolution.contextHint
          ? `Active Conversation Continuity (${refResolution.followUpKind}): ${refResolution.contextHint}`
          : '';

      const personaPromptsById: Record<string, string> = {
        'p-coding':
          'Persona Override (Senior Staff Engineer): Rigorous software architect focused on clean, production-grade code, edge cases, automated tests, and security.',
        'p-research':
          'Persona Override (Chief Research Professor): Deep analytical researcher prioritizing multi-source corroboration, empirical evidence, and citation verification.',
        'p-writer':
          'Persona Override (Creative Director): Expressive, engaging, and vivid storyteller for scripts, stories, and editorial prose.',
      };
      const activePersonaDirective =
        typeof personaPrompt === 'string' && personaPrompt.trim()
          ? `Persona Override: ${personaPrompt.trim().slice(0, 320)}`
          : state.platformConfig?.activePersonaId && personaPromptsById[state.platformConfig.activePersonaId]
            ? personaPromptsById[state.platformConfig.activePersonaId]
            : '';

      const advancedReasoningPlan =
        (routing.useMultiStageReasoning || routing.complexity !== 'low') &&
        situationalIntent.mode !== 'assistant_identity' &&
        situationalIntent.mode !== 'conversational_casual'
          ? buildAdvancedReasoningPlan({
              query: refResolution.resolvedQuery,
              category: routing.category,
              domain: routing.knowledgeDomain ?? 'general_knowledge',
              routing,
            })
          : undefined;

      const reasoningPlanDirective = advancedReasoningPlan
        ? [
            `Advanced Reasoning Plan (${advancedReasoningPlan.reasoningStrategy}):`,
            `Inferred Subtext & Goal: ${advancedReasoningPlan.inferredSubtext}`,
            `Logical Stages: ${advancedReasoningPlan.subproblems.map((s) => `${s.stepNumber}. ${s.title}`).join(' -> ')}`,
            `Multi-Perspective Lenses: ${advancedReasoningPlan.multiPerspective.perspectives.map((p) => `${p.name} (${p.focus})`).join('; ')}`,
            `Adversarial Edge-Case Check: ${advancedReasoningPlan.adversarialCheck}`,
          ].join('\n')
        : '';

      const priorUserMsgs = contextWindow.recentMessages.filter((m) => m.role === 'user');
      const prevMoodSignal =
        priorUserMsgs.length > 0
          ? analyzeEmotionalContext(priorUserMsgs[priorUserMsgs.length - 1].content).primaryEmotion
          : undefined;
      const emotionalAnalysis = analyzeEmotionalContext(trimmedQuery, prevMoodSignal);
      const empatheticInstruction = formatEmpatheticResponseInstruction(emotionalAnalysis);

      const liveContextBlock = formatLiveContextBlock(sanitizedLiveContext);
      const mathAuditContext = buildMathAndEvaluatorPrecheckContext(trimmedQuery);
      const projectMemoryAuditContext = buildProjectMemoryAuditContext({
        query: trimmedQuery,
        memories: isolatedProjectCtx.scopedMemories,
        memoryEnabled: state.permissions.memoryEnabled,
        extraProjectNames: (state.projects ?? []).map((p) => p.name),
      });
      const liveSearchDisabledNotice =
        allowWebForIntent && (!state.permissions.webSearchGrounding || state.routerConfig.offlineMode)
          ? `Live Web Search Status: DISABLED (${state.routerConfig.offlineMode ? 'Offline Mode is ON' : 'Web Search Grounding is turned OFF in Security & Permissions'}). Live internet news, prices, or fresh web results CANNOT be fetched right now. State this limitation clearly ("लाइव सर्च अभी बंद है, इसलिए लाइव रिसर्च पूरी नहीं हो सकी।") and NEVER claim live search ran or invent recent news/URLs.`
          : '';

      const agentExecutionContextBlock = agentArtifacts
        ? [
            `Autonomous Agent 2.0 Execution (${agentArtifacts.task.mode ?? 'deep_agent'} | Status: ${agentArtifacts.task.verificationReport?.completionStatus ?? agentArtifacts.task.status}):`,
            agentArtifacts.synthesizedText ? `Verified Tool Outputs:\n${agentArtifacts.synthesizedText}` : '',
            agentArtifacts.task.replanNotes?.length
              ? `Dynamic Re-Plans:\n${agentArtifacts.task.replanNotes.join('\n')}`
              : '',
            agentArtifacts.task.verificationReport?.summary
              ? `Verification: ${agentArtifacts.task.verificationReport.summary}`
              : '',
            'Synthesize your final response strictly from these verified agent tool results without inventing unexecuted actions.',
          ]
            .filter(Boolean)
            .join('\n\n')
        : '';

      const unifiedContext = [
        liveContextBlock,
        isolatedProjectCtx.instructionsDirective,
        projectMemoryAuditContext ?? '',
        mathAuditContext ?? '',
        liveSearchDisabledNotice,
        agentExecutionContextBlock,
        baseUnifiedContext,
        ...(backgroundResult?.contextSections ?? []),
        continuityDirective,
        activePersonaDirective,
        emotionalAnalysis.suppressStructuredTables ? '' : reasoningPlanDirective,
        empatheticInstruction,
        emotionalAnalysis.suppressUnsolicitedResearch ? '' : (liveWebContext?.contextText ?? ''),
        voiceModDirective,
        creatorDirective,
      ]
        .filter(Boolean)
        .join('\n\n');

      stages.push({
        stage: 'Parallel Context & Memory Retrieval',
        status: state.permissions.memoryEnabled ? 'completed' : 'skipped',
        durationMs: Math.max(1, Date.now() - t3),
        summary: `Prepared ${recalled.length} memory record(s), ${parsedDocumentsText.length} attachment(s), ${retrievedDocChunks.length} document chunk(s)${liveWebContext?.sources.length ? `, ${liveWebContext.sources.length} live web reference(s)` : ''}${backgroundResult?.executedCapabilities.length ? ` · background intelligence: ${backgroundResult.executedCapabilities.join(', ')}` : ''}.`,
      });

      // Stage 4: Multi-Model Execution with Resilience, Provider Fallback & Cancellation
      const t4 = Date.now();

      let lastProviderError = '';
      const runModelAttempt = async (model: ModelId, modelSignal: AbortSignal) => {
        if (model === 'local-deterministic') {
          const readableReason = lastProviderError
            ? formatReadableGeminiError(lastProviderError)
            : undefined;
          const preferLocalDocOrTrace =
            parsedDocumentsText.length > 0 ||
            retrievedDocChunks.length > 0 ||
            orchestrationPlan.hasStackTrace;
          const canUseWebFallbackOnCloudFailure =
            allowWebForIntent ||
            (Boolean(lastProviderError) &&
              !isPureTranslationQuery &&
              routing.category !== 'creative' &&
              situationalIntent.mode !== 'assistant_identity' &&
              situationalIntent.mode !== 'conversational_casual' &&
              situationalIntent.mode !== 'personal_memory' &&
              situationalIntent.mode !== 'mathematics_local' &&
              trimmedQuery.length >= 6);
          if (
            !preferLocalDocOrTrace &&
            canUseWebFallbackOnCloudFailure &&
            situationalIntent.mode !== 'assistant_identity' &&
            situationalIntent.mode !== 'conversational_casual' &&
            situationalIntent.mode !== 'personal_memory' &&
            situationalIntent.mode !== 'mathematics_local' &&
            state.permissions.webSearchGrounding &&
            trimmedQuery.length >= 2
          ) {
            const liveFallback = await runLiveWebResearchFallback({
              query: refResolution.resolvedQuery,
              language,
              cloudError: readableReason,
              preGathered: liveWebContext,
            });
            if (liveFallback.sources && liveFallback.sources.length > 0) {
              return liveFallback;
            }
          }
          return buildUnifiedLocalFallbackResponse({
            query: trimmedQuery,
            language,
            memories: state.memories.filter((m) => !m.isSystemSeed),
            plan: orchestrationPlan,
            parsedDocumentsText,
            retrievedDocChunks,
            reasonForFallback: readableReason,
            contextHint: refResolution.contextHint,
          });
        }
        if (model === 'openai-compatible') {
          try {
            return await invokeOpenAiCompatibleChat({
              query: refResolution.resolvedQuery,
              history: contextWindow.recentMessages,
              language,
              routing,
              recalledMemories: recalled.map((r) => r.item),
              unifiedContext,
              abortSignal: modelSignal,
            });
          } catch (err) {
            lastProviderError = formatReadableGeminiError(err);
            throw err;
          }
        }
        if (model === 'ollama-local') {
          try {
            return await invokeOllamaChat({
              query: refResolution.resolvedQuery,
              history: contextWindow.recentMessages,
              language,
              routing,
              recalledMemories: recalled.map((r) => r.item),
              unifiedContext,
              abortSignal: modelSignal,
            });
          } catch (err) {
            lastProviderError = formatReadableGeminiError(err);
            throw err;
          }
        }
        try {
          return await invokeGeminiChat({
            model,
            query: refResolution.resolvedQuery,
            history: contextWindow.recentMessages,
            conversationSummary: session.rollingSummary ?? contextWindow.rollingSummary,
            language,
            routing,
            recalledMemories: recalled.map((r) => r.item),
            attachments: geminiAttachments,
            unifiedContext,
            abortSignal: modelSignal,
          });
        } catch (err) {
          lastProviderError = formatReadableGeminiError(err);
          throw err;
        }
      };

      let execution: Awaited<ReturnType<typeof executeWithResilience>>;
      let answeredDirectlyViaSearchEngine = false;

      const runResilientExecution = () => {
        emitStreamEvent?.('status', { phase: getFinalSynthesisActivityForContext(activityCtx) });
        const canCoalesce =
          attachments.length === 0 &&
          libraryItemIds.length === 0 &&
          !mediaGenIntent.isGenerationRequest &&
          !weatherIntent.isWeatherQuery &&
          !effectiveForceDeepResearch &&
          !session.projectId &&
          parsedDocumentsText.length === 0;
        const execFactory = () =>
          executeWithResilience({
            routing,
            routerConfig: effectiveRouterConfig,
            query: trimmedQuery,
            memoryDigest,
            cache: responseCache,
            cacheFilter,
            cacheContext,
            healthMap: state.providerHealth,
            externalSignal: canCoalesce ? undefined : abortSignal,
            maxCloudModels: 3,
            overallBudgetMs: 42000,
            invoker: runModelAttempt,
          });
        if (!canCoalesce) return execFactory();
        const coalesceKey = `${session.id}::${session.messages.length}::${language.language}::${situationalIntent.mode}::${normalizeCacheQuery(trimmedQuery)}`;
        return chatInFlightCoalescer.run(coalesceKey, execFactory);
      };

      if (mediaGenIntent.isGenerationRequest) {
        if (state.permissions.creativeGeneration === false) {
          return {
            statusCode: 403,
            body: { error: 'Media generation is disabled in Security & Permissions.' },
          };
        }
        try {
          emitStreamEvent?.('status', { phase: getActivityMessage('creating_image') });
          const firstRefImage =
            attachments.find(
              (a) => (a.mimeType || '').toLowerCase().startsWith('image/') && Boolean(a.base64Data)
            ) ?? geminiAttachments[0];
          const publicOrigin = `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;
          const generatedMedia = await generateMediaAssetsForChat({
            prompt: refResolution.resolvedQuery,
            intent: mediaGenIntent,
            workspaceRoot: process.cwd(),
            referenceImageBase64: firstRefImage?.base64Data,
            publicOrigin,
          });
          emitStreamEvent?.('status', { phase: getActivityMessage('refining_image') });
          const kindSummary = generatedMedia
            .map((m) =>
              m.kind === 'video'
                ? `Video (${m.width}x${m.height}, ${m.durationSec ?? 4}s MP4)`
                : `Image (${m.width}x${m.height} ${m.generator?.includes('gemini') ? 'AI Image' : 'PNG'})`
            )
            .join(' & ');
          const usedPaidFallback = generatedMedia.some((m) =>
            String(m.generator || '').toLowerCase().includes('paid-key')
          );
          const paidNote = usedPaidFallback
            ? language.language === 'hindi'
              ? '\n- **Note:** Photorealistic cloud AI image generation (`gemini-3.1-flash-lite-image`) के लिए Paid Gemini API key (Billing enabled) आवश्यक है; अभी Free Tier quota 0 होने के कारण स्थानीय Studio PNG तैयार की गई है।'
              : language.language === 'hinglish'
                ? '\n- **Note:** Photorealistic cloud AI image generation (`gemini-3.1-flash-lite-image`) ke liye Paid Gemini API key zaroori hoti hai; Free Tier quota 0 hone par abhi local Studio PNG generate ki gayi hai.'
                : '\n- **Note:** Cloud AI image models (`gemini-3.1-flash-lite-image`) require a Paid-tier Gemini API key with billing enabled (current Free Tier quota is 0), so a crisp local Studio PNG was rendered.'
            : '';
          const responseText =
            language.language === 'hindi'
              ? `**${kindSummary}** तैयार कर दिया गया है।\n\n- **Prompt:** ${refResolution.resolvedQuery}\n- **Aspect Ratio:** ${mediaGenIntent.requestedAspectRatio}${firstRefImage ? '\n- **Reference Image:** Applied' : ''}${paidNote}`
              : language.language === 'hinglish'
                ? `**${kindSummary}** generate kar diya gaya hai.\n\n- **Prompt:** ${refResolution.resolvedQuery}\n- **Aspect Ratio:** ${mediaGenIntent.requestedAspectRatio}${firstRefImage ? '\n- **Reference Image:** Applied' : ''}${paidNote}`
                : `Created **${kindSummary}**.\n\n- **Prompt:** ${refResolution.resolvedQuery}\n- **Aspect Ratio:** ${mediaGenIntent.requestedAspectRatio}${firstRefImage ? '\n- **Reference Image:** Applied' : ''}${paidNote}`;
          execution = {
            modelUsed: 'local-deterministic',
            output: {
              text: responseText,
              inputTokens: Math.ceil(trimmedQuery.length / 4),
              outputTokens: Math.ceil(responseText.length / 4),
              generatedMedia,
            },
            latencyMs: Math.max(1, Date.now() - t4),
            cached: false,
            fallbackUsed: false,
            attempts: [
              {
                model: 'local-deterministic',
                ok: true,
                latencyMs: Math.max(1, Date.now() - t4),
              },
            ],
          };
          answeredDirectlyViaSearchEngine = true;
        } catch (mediaErr) {
          const reason = mediaErr instanceof Error ? mediaErr.message : 'Media generation failed.';
          return { statusCode: 500, body: { error: `Unable to generate media: ${reason}` } };
        }
      } else if (
        situationalIntent.mode === 'location_maps' &&
        externalRoutePlan.locationIntent?.isLocationQuery &&
        externalRoutePlan.links.length > 0 &&
        attachments.length === 0
      ) {
        const mapsText = buildKeylessMapsResponseText({
          query: refResolution.resolvedQuery,
          language,
          locationIntent: externalRoutePlan.locationIntent,
          links: externalRoutePlan.links,
        });
        execution = {
          modelUsed: 'local-deterministic',
          output: {
            text: mapsText,
            inputTokens: Math.ceil(trimmedQuery.length / 4),
            outputTokens: Math.ceil(mapsText.length / 4),
            externalLinks: externalRoutePlan.links,
          },
          latencyMs: Math.max(1, Date.now() - t4),
          cached: false,
          fallbackUsed: false,
          attempts: [
            {
              model: 'local-deterministic',
              ok: true,
              latencyMs: Math.max(1, Date.now() - t4),
            },
          ],
        };
        answeredDirectlyViaSearchEngine = true;
      } else if (
        effectiveForceDeepResearch &&
        !weatherIntent.isWeatherQuery &&
        attachments.length === 0 &&
        parsedDocumentsText.length === 0
      ) {
        emitStreamEvent?.('status', { phase: getActivityMessage('analyzing_research') });
        let deepOutput;
        let deepModelUsed: ModelId = 'gemini-4-hydrogen';
        if (hasGeminiKey() && !state.routerConfig.offlineMode) {
          try {
            const researchMode = selectResearchMode(refResolution.resolvedQuery);
            const subQueries = generateSubQueries(refResolution.resolvedQuery, researchMode);
            emitStreamEvent?.('status', { phase: getActivityMessage('cross_checking') });
            deepOutput = await runParallelDeepResearch({
              query: refResolution.resolvedQuery,
              mode: researchMode,
              subQueries,
              preGatheredContext: liveWebContext?.contextText,
              language,
              useSearchGrounding: Boolean(state.permissions.webSearchGrounding),
              abortSignal,
            });
          } catch {
            try {
              emitStreamEvent?.('status', { phase: getActivityMessage('preparing_report') });
              deepOutput = await runDeepResearchQuery({
                query: refResolution.resolvedQuery,
                language,
                useSearchGrounding: Boolean(state.permissions.webSearchGrounding),
              });
            } catch (cloudErr) {
              deepOutput = await runLiveWebResearchFallback({
                query: refResolution.resolvedQuery,
                language,
                cloudError: formatReadableGeminiError(cloudErr),
                preGathered: liveWebContext,
              });
              deepModelUsed = 'local-deterministic';
            }
          }
        } else {
          deepOutput = await runLiveWebResearchFallback({
            query: refResolution.resolvedQuery,
            language,
            preGathered: liveWebContext,
          });
          deepModelUsed = 'local-deterministic';
        }
        emitStreamEvent?.('status', { phase: getActivityMessage('preparing_report') });
        execution = {
          modelUsed: deepModelUsed,
          output: deepOutput,
          latencyMs: Math.max(1, Date.now() - t4),
          cached: false,
          fallbackUsed: deepModelUsed === 'local-deterministic',
          attempts: [
            {
              model: deepModelUsed,
              ok: true,
              latencyMs: Math.max(1, Date.now() - t4),
            },
          ],
        };
        answeredDirectlyViaSearchEngine = deepModelUsed === 'local-deterministic';
      } else if (
        backgroundResult &&
        backgroundResult.preferDirectReply &&
        backgroundResult.directReplySections.length > 0
      ) {
        const bgText = backgroundResult.directReplySections.join('\n\n');
        execution = {
          modelUsed: hasGeminiKey() && !state.routerConfig.offlineMode ? routing.selectedModel : 'local-deterministic',
          output: {
            text: bgText,
            inputTokens: Math.ceil(trimmedQuery.length / 4),
            outputTokens: Math.ceil(bgText.length / 4),
          },
          latencyMs: Math.max(1, Date.now() - t4),
          cached: false,
          fallbackUsed: false,
          attempts: [
            {
              model: hasGeminiKey() && !state.routerConfig.offlineMode ? routing.selectedModel : 'local-deterministic',
              ok: true,
              latencyMs: Math.max(1, Date.now() - t4),
            },
          ],
        };
        answeredDirectlyViaSearchEngine = true;
      } else if (
        situationalIntent.mode === 'personal_memory' &&
        attachments.length === 0 &&
        parsedDocumentsText.length === 0 &&
        retrievedDocChunks.length === 0
      ) {
        const verifiedMemReply = buildVerifiedPersonalMemoryReply({
          query: trimmedQuery,
          language,
          memories: isolatedProjectCtx.scopedMemories,
          memoryEnabled: state.permissions.memoryEnabled,
        });
        recalled.splice(
          0,
          recalled.length,
          ...verifiedMemReply.recalledItems.map((item) => ({
            item,
            score: 1,
            matchType: 'lexical' as const,
          }))
        );
        execution = {
          modelUsed: 'local-deterministic',
          output: {
            text: verifiedMemReply.text,
            inputTokens: Math.ceil(trimmedQuery.length / 4),
            outputTokens: Math.ceil(verifiedMemReply.text.length / 4),
          },
          latencyMs: Math.max(1, Date.now() - t4),
          cached: false,
          fallbackUsed: false,
          attempts: [
            {
              model: 'local-deterministic',
              ok: true,
              latencyMs: Math.max(1, Date.now() - t4),
            },
          ],
        };
      } else if (
        effectiveSearchFirst &&
        situationalIntent.mode === 'mathematics_local' &&
        attachments.length === 0 &&
        parsedDocumentsText.length === 0 &&
        retrievedDocChunks.length === 0 &&
        !state.routerConfig.offlineMode
      ) {
        const mathOut = buildUnifiedLocalFallbackResponse({
          query: trimmedQuery,
          language,
          memories: isolatedProjectCtx.scopedMemories.filter((m) => !m.isSystemSeed),
          plan: orchestrationPlan,
          parsedDocumentsText,
          retrievedDocChunks,
        });
        if (effectiveRouterConfig.enableCache) {
          responseCache.set(
            responseCache.buildKey(trimmedQuery, 'local-deterministic', memoryDigest, cacheContext),
            'local-deterministic',
            mathOut,
            { query: trimmedQuery, memoryDigest, isTimeSensitive: false, ...cacheContext }
          );
        }
        execution = {
          modelUsed: 'local-deterministic',
          output: mathOut,
          latencyMs: Math.max(1, Date.now() - t4),
          cached: false,
          fallbackUsed: false,
          attempts: [{ model: 'local-deterministic', ok: true, latencyMs: Math.max(1, Date.now() - t4) }],
        };
        answeredDirectlyViaSearchEngine = true;
      } else if (
        preferRawSearchOnly &&
        (situationalIntent.shouldUseSearchEngine || weatherIntent.isWeatherQuery) &&
        attachments.length === 0 &&
        parsedDocumentsText.length === 0 &&
        retrievedDocChunks.length === 0 &&
        !orchestrationPlan.hasStackTrace &&
        routing.category !== 'creative' &&
        !state.routerConfig.offlineMode
      ) {
        const cachedHit = effectiveRouterConfig.enableCache
          ? responseCache.findMatch(trimmedQuery, memoryDigest, true, cacheFilter)
          : null;
        if (cachedHit) {
          publicSourceMonitor.recordQuotaStat({ queryIncrement: 1, cacheHit: true });
          execution = {
            modelUsed: cachedHit.modelUsed,
            output: cachedHit.output,
            latencyMs: 1,
            cached: true,
            fallbackUsed: false,
            attempts: [{ model: cachedHit.modelUsed, ok: true, latencyMs: 1 }],
          };
          answeredDirectlyViaSearchEngine = true;
        } else if (state.permissions.webSearchGrounding && trimmedQuery.length >= 2) {
          emitStreamEvent?.('status', { phase: getFinalSynthesisActivityForContext(activityCtx) });
          const searchOut = await runLiveWebResearchFallback({
            query: refResolution.resolvedQuery,
            language,
            intentMode: 'search_engine',
            preGathered: liveWebContext,
          });
          if ((searchOut.sources && searchOut.sources.length > 0) || !searchOut.text.startsWith('Unable to retrieve')) {
            if (effectiveRouterConfig.enableCache && !cacheFilter.disableCache) {
              responseCache.set(
                responseCache.buildKey(trimmedQuery, 'local-deterministic', memoryDigest, cacheContext),
                'local-deterministic',
                searchOut,
                {
                  query: trimmedQuery,
                  memoryDigest,
                  isTimeSensitive: temporalIntent === 'current_news',
                  ...cacheContext,
                }
              );
            }
            execution = {
              modelUsed: 'local-deterministic',
              output: searchOut,
              latencyMs: Math.max(1, Date.now() - t4),
              cached: false,
              fallbackUsed: false,
              attempts: [{ model: 'local-deterministic', ok: true, latencyMs: Math.max(1, Date.now() - t4) }],
            };
            answeredDirectlyViaSearchEngine = true;
          } else {
            execution = await runResilientExecution();
          }
        } else {
          execution = await runResilientExecution();
        }
      } else {
        execution = await runResilientExecution();
      }

      if (abortSignal.aborted) {
        return { statusCode: 499, body: { cancelled: true, error: 'Request cancelled.' } };
      }

      stages.push({
        stage: 'Multi-Model Reasoning Execution',
        status: execution.fallbackUsed ? 'warning' : 'completed',
        durationMs: Math.max(1, Date.now() - t4),
        summary: execution.cached
          ? `Served verified response from cache (${execution.modelUsed}; 0 LLM quota used).`
          : answeredDirectlyViaSearchEngine
            ? `Answered directly via Multi-Engine Web Search & Local Engine (0 LLM quota used).`
            : execution.fallbackUsed
              ? `Primary provider failed; executed fallback on ${execution.modelUsed}.`
              : `Executed on ${execution.modelUsed} (${routing.thinkingDepth}).`,
      });

      // Stage 5: Self-Check Verification Engine + Bounded Alternative Verification Retry
      const t5 = Date.now();
      const codeExecutedInTurn = false; // /api/chat runs static diagnostics only; live execution happens via /api/code/run
      let selfCheck = runSelfCheck({
        query: trimmedQuery,
        responseText: execution.output.text,
        memories: state.memories,
        sources: [...(execution.output.sources ?? []), ...(liveWebContext?.sources ?? [])],
        usedSearchGrounding: routing.useSearchGrounding || answeredDirectlyViaSearchEngine,
        isOfflineFallback: execution.modelUsed === 'local-deterministic',
        codeExecuted: codeExecutedInTurn,
      });

      const allowStage5Retry =
        selfCheck.retryRecommended &&
        !abortSignal.aborted &&
        !answeredDirectlyViaSearchEngine &&
        !execution.cached &&
        situationalIntent.mode !== 'assistant_identity' &&
        situationalIntent.mode !== 'conversational_casual' &&
        situationalIntent.mode !== 'location_maps';

      if (allowStage5Retry) {
        const failedModels = new Set(execution.attempts.filter((a) => !a.ok).map((a) => a.model));
        const altModel =
          routing.fallbackChain.find(
            (m) =>
              m !== execution.modelUsed &&
              m !== 'local-deterministic' &&
              !failedModels.has(m) &&
              !isProviderInCooldown(state.providerHealth[m])
          ) ??
          (state.permissions.webSearchGrounding ? 'local-deterministic' : undefined);

        if (altModel && altModel !== 'local-deterministic') {
          try {
            const retryStart = Date.now();
            const retrySignal = AbortSignal.any([
              abortSignal,
              AbortSignal.timeout(Math.min(effectiveRouterConfig.timeoutMs, 10000)),
            ]);
            const retryOutput = await runModelAttempt(altModel, retrySignal);
            const retryCheck = runSelfCheck({
              query: trimmedQuery,
              responseText: retryOutput.text,
              memories: state.memories,
              sources: [...(retryOutput.sources ?? []), ...(liveWebContext?.sources ?? [])],
              usedSearchGrounding: routing.useSearchGrounding,
              isOfflineFallback: false,
            });
            if (retryCheck.confidenceScore >= selfCheck.confidenceScore) {
              execution = {
                ...execution,
                modelUsed: altModel,
                output: retryOutput,
                fallbackUsed: true,
                latencyMs: execution.latencyMs + (Date.now() - retryStart),
              };
              selfCheck = { ...retryCheck, retryAttempted: true };
            } else {
              selfCheck = { ...selfCheck, retryAttempted: true };
            }
          } catch {
            selfCheck = { ...selfCheck, retryAttempted: true };
          }
        } else if (
          selfCheck.calculatedChecks.some((c) => !c.matchedInText) ||
          (selfCheck.correctedEquations?.length ?? 0) > 0
        ) {
          const correctionBlocks: string[] = [];
          if (selfCheck.calculatedChecks.some((c) => !c.matchedInText)) {
            const verifiedMathLines = selfCheck.calculatedChecks
              .map((c) => `- \`${c.expression}\` = **${c.expected}**`)
              .join('\n');
            correctionBlocks.push(`**Verified Arithmetic Check:**\n${verifiedMathLines}`);
          }
          if (selfCheck.correctedEquations && selfCheck.correctedEquations.length > 0) {
            const inlineCorrections = selfCheck.correctedEquations
              .map((e) => `- \`${e.expression}\` = **${e.expected}** *(corrected from ${e.claimed})*`)
              .join('\n');
            correctionBlocks.push(`**Verified Equation Corrections:**\n${inlineCorrections}`);
          }
          execution = {
            ...execution,
            output: {
              ...execution.output,
              text: `${execution.output.text}\n\n${correctionBlocks.join('\n\n')}`,
            },
          };
          selfCheck = {
            ...runSelfCheck({
              query: trimmedQuery,
              responseText: execution.output.text,
              memories: state.memories,
              sources: [...(execution.output.sources ?? []), ...(liveWebContext?.sources ?? [])],
              usedSearchGrounding: routing.useSearchGrounding,
              isOfflineFallback: execution.modelUsed === 'local-deterministic',
            }),
            retryAttempted: true,
          };
        } else if (
          allowWebForIntent &&
          state.permissions.webSearchGrounding &&
          (liveWebContext?.sources.length ?? 0) === 0
        ) {
          const liveFallback = await runLiveWebResearchFallback({
            query: refResolution.resolvedQuery,
            language,
          });
          if (liveFallback.sources && liveFallback.sources.length > 0) {
            execution = {
              ...execution,
              output: {
                ...execution.output,
                sources: liveFallback.sources,
              },
            };
            selfCheck = {
              ...runSelfCheck({
                query: trimmedQuery,
                responseText: execution.output.text,
                memories: state.memories,
                sources: liveFallback.sources,
                usedSearchGrounding: true,
                isOfflineFallback: execution.modelUsed === 'local-deterministic',
              }),
              retryAttempted: true,
            };
          }
        }
      }

      let multiAiConsensus: ChatMessage['multiAiConsensus'] = undefined;
      if (
        multiAiMode &&
        !abortSignal.aborted &&
        !state.routerConfig.offlineMode &&
        hasGeminiKey() &&
        attachments.length === 0 &&
        situationalIntent.mode !== 'personal_memory' &&
        situationalIntent.mode !== 'conversational_casual' &&
        situationalIntent.mode !== 'assistant_identity'
      ) {
        const peerCandidates: ModelId[] = (
          ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as ModelId[]
        ).filter((m) => m !== execution.modelUsed && !isProviderInCooldown(state.providerHealth[m]));

        for (const peerModel of peerCandidates) {
          if (abortSignal.aborted) break;
          const tMulti = Date.now();
          try {
            const peerSignal = AbortSignal.any([abortSignal, AbortSignal.timeout(14000)]);
            const peerOutput = await invokeGeminiChat({
              model: peerModel,
              query: refResolution.resolvedQuery,
              history: contextWindow.recentMessages,
              conversationSummary: session.rollingSummary ?? contextWindow.rollingSummary,
              language,
              routing: { ...routing, selectedModel: peerModel },
              recalledMemories: recalled.map((r) => r.item),
              unifiedContext,
              abortSignal: peerSignal,
            });
            const peerSelfCheck = runSelfCheck({
              query: trimmedQuery,
              responseText: peerOutput.text,
              memories: state.memories,
              sources: [...(peerOutput.sources ?? []), ...(liveWebContext?.sources ?? [])],
              usedSearchGrounding: routing.useSearchGrounding,
            });
            const modelOutputs: MultiAiModelResponse[] = [
              {
                model: execution.modelUsed,
                role: 'Primary Synthesizer',
                status: 'completed',
                text: execution.output.text,
                latencyMs: execution.latencyMs,
                confidenceScore: selfCheck.confidenceScore,
                hallucinationRisk: selfCheck.hallucinationAudit?.riskLevel ?? 'low',
              },
              {
                model: peerModel,
                role: 'Cross-Verification Peer',
                status: 'completed',
                text: peerOutput.text,
                latencyMs: Math.max(1, Date.now() - tMulti),
                confidenceScore: peerSelfCheck.confidenceScore,
                hallucinationRisk: peerSelfCheck.hallucinationAudit?.riskLevel ?? 'low',
              },
            ];
            multiAiConsensus = buildMultiAiConsensus({
              query: trimmedQuery,
              modelOutputs,
              memories: state.memories,
              sources: [...(execution.output.sources ?? []), ...(liveWebContext?.sources ?? [])],
            });
            break;
          } catch {
            // Try next healthy peer candidate without blocking primary chat response
          }
        }
      }

      stages.push({
        stage: selfCheck.retryAttempted ? 'Self-Verification Retry & Audit' : 'Self-Check & Truth Audit',
        status: selfCheck.overallStatus === 'verified' ? 'completed' : 'warning',
        durationMs: Math.max(1, Date.now() - t5),
        summary: `Verification status: ${selfCheck.overallStatus} (${Math.round(selfCheck.confidenceScore * 100)}% calibrated confidence)${selfCheck.retryAttempted ? ' · alternative verification retry executed' : ''}${multiAiConsensus ? ` · Multi-AI consensus ${multiAiConsensus.consensusScore}%` : ''}.`,
      });

      // Stage 6: Consent-First Memory Candidate Suggestion (never auto-saves)
      let memorySuggestion = undefined;
      if (
        state.permissions.memoryEnabled &&
        state.permissions.memoryAutoSuggest &&
        !detectSensitiveContent(trimmedQuery).sensitive
      ) {
        const heuristicCandidate = detectMemorySaveCandidate(trimmedQuery, execution.output.text);
        if (heuristicCandidate) {
          const readableMemories = state.memories.map(presentMemoryForClient);
          const dupCheck = findDuplicateOrConflict(
            {
              title: heuristicCandidate.title,
              content: heuristicCandidate.content,
              category: heuristicCandidate.category,
            },
            readableMemories
          );
          if (!dupCheck.duplicateOf) {
            if (
              hasGeminiKey() &&
              !state.routerConfig.offlineMode &&
              !hasAnyGeminiCooldown &&
              !answeredDirectlyViaSearchEngine &&
              !execution.cached &&
              !abortSignal.aborted &&
              situationalIntent.mode !== 'assistant_identity' &&
              situationalIntent.mode !== 'conversational_casual'
            ) {
              const refined = await Promise.race([
                summarizeMemoryCandidate(trimmedQuery, execution.output.text),
                new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
              ]);
              if (refined?.shouldSuggest && refined.title && refined.content) {
                const allowedCats: MemoryCategory[] = [
                  'preference',
                  'project',
                  'instruction',
                  'decision',
                  'knowledge',
                  'ongoing_task',
                  'summary',
                  'correction',
                ];
                const refinedCat = allowedCats.includes(refined.category as MemoryCategory)
                  ? (refined.category as MemoryCategory)
                  : heuristicCandidate.category;
                memorySuggestion = {
                  category: refinedCat,
                  title: refined.title.slice(0, 80),
                  content: redactSecretsFromText(refined.content).slice(0, 320),
                  reasons: heuristicCandidate.reasons,
                };
              }
            } else {
              memorySuggestion = heuristicCandidate;
            }
          }
        }
      }

      if (abortSignal.aborted) {
        return { statusCode: 499, body: { cancelled: true, error: 'Request cancelled.' } };
      }

      const tokenNotes: string[] = [];
      if (contextWindow.tokenSavedEstimate > 0) {
        tokenNotes.push(
          `Context compressed (${contextWindow.summarizedCount} older turns summarized, ~${contextWindow.tokenSavedEstimate} tokens saved)`
        );
      }
      if (embeddingGate.skip) {
        tokenNotes.push(embeddingGate.reason);
      }

      const userMsg: ChatMessage = {
        id: `msg-u-${Date.now()}`,
        role: 'user',
        content: trimmedQuery,
        createdAt: new Date().toISOString(),
        ...(isEditedUserTurn ? { editedAt: new Date().toISOString() } : {}),
        language,
        attachments: attachments.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
        })),
      };

      const totalTokens = execution.output.inputTokens + execution.output.outputTokens;
      const reasoningSummary = [
        `Decomposed into ${routing.decomposedSteps.length} step(s): ${routing.decomposedSteps.join(' -> ')}`,
        routing.adaptiveAdjustment ? routing.adaptiveAdjustment : null,
        execution.fallbackUsed ? `Fallback triggered: ${lastProviderError}` : null,
      ]
        .filter(Boolean)
        .join(' | ');

      const enrichedSources = enrichGroundingSources([
        ...(execution.output.sources ?? []),
        ...(liveWebContext?.sources ?? []),
        ...(agentArtifacts?.sources ?? []),
      ]).slice(0, 14);

      const rawCandidateImages = [
        ...(autoVisualResult.images ?? []),
        ...(execution.output.images ?? []),
        ...(liveWebContext?.images ?? []),
        ...(agentArtifacts?.images ?? []),
      ];
      const mergedImages =
        visualPlan.shouldAttachVisuals || rawCandidateImages.length > 0
          ? visualPlan.shouldAttachVisuals
            ? selectRelevantVisuals({
                query: refResolution.resolvedQuery,
                visualCategory: visualPlan.visualCategory,
                candidates: rawCandidateImages,
                maxImages: Math.max(visualPlan.maxImages, 3),
              })
            : selectRelevantVisuals({
                query: refResolution.resolvedQuery,
                visualCategory: 'geography',
                candidates: rawCandidateImages,
                maxImages: 4,
              })
          : [];

      const mergedVideosMap = new Map<string, NonNullable<ChatMessage['videos']>[number]>();
      for (const vid of [...(execution.output.videos ?? []), ...(liveWebContext?.videos ?? [])]) {
        if (vid?.videoUrl && !mergedVideosMap.has(vid.videoUrl)) {
          mergedVideosMap.set(vid.videoUrl, vid);
        }
      }
      const mergedVideos = Array.from(mergedVideosMap.values()).slice(0, 5);

      const usedLiveWebResearch = Boolean(
        liveWebContext &&
          (liveWebContext.sources.length > 0 || Boolean(liveWebContext.weatherReport)) &&
          (!execution.cached || answeredDirectlyViaSearchEngine)
      );

      const exposeSources = shouldExposeSourcesPanel({
        query: trimmedQuery,
        executionMode: resolvedExecutionMode,
        situationalMode: situationalIntent.mode,
        temporalIntent,
        isWeatherQuery: Boolean(liveWebContext?.weatherReport),
        usedLiveWebResearch,
        sources: enrichedSources,
      });

      const candidateExternalLinks =
        execution.output.externalLinks && execution.output.externalLinks.length > 0
          ? execution.output.externalLinks
          : externalRoutePlan.links.length > 0
            ? externalRoutePlan.links
            : undefined;

      const resolvedExternalLinks = shouldExposeExternalNavigationCards({
        query: trimmedQuery,
        isLocationMapsQuery: Boolean(externalRoutePlan.locationIntent?.isLocationQuery),
        links: candidateExternalLinks,
      })
        ? candidateExternalLinks
        : undefined;

      const verifiedTurnUrls = buildVerifiedUrlSet({
        sources: enrichedSources,
        externalLinks: resolvedExternalLinks,
        images: mergedImages,
        videos: mergedVideos,
        generatedMedia: execution.output.generatedMedia,
        userQuery: trimmedQuery,
      });
      const urlGuardResult = stripUnverifiedUrls(execution.output.text, verifiedTurnUrls);
      const finalAssistantText = urlGuardResult.text;
      if (urlGuardResult.strippedUrls.length > 0 && stages.length > 0) {
        const lastStage = stages[stages.length - 1];
        if (lastStage.stage.includes('Self-')) {
          lastStage.summary = `${lastStage.summary} · removed ${urlGuardResult.strippedUrls.length} unverified URL(s).`;
        }
      }

      const suggestedFollowUps = !mediaGenIntent.isGenerationRequest
        ? buildSmartFollowUps({
            query: trimmedQuery,
            responseText: finalAssistantText,
            category: routing.category,
            language: language.language,
            situationalMode: situationalIntent.mode,
          })
        : [];

      const extractedCharts =
        !mediaGenIntent.isGenerationRequest &&
        situationalIntent.mode !== 'conversational_casual' &&
        situationalIntent.mode !== 'assistant_identity'
          ? extractVisualChartsFromText(
              trimmedQuery,
              finalAssistantText,
              visualPlan.visualCategory
            )
          : [];

      const suppressExternalChartPhotos =
        extractedCharts.length > 0 &&
        visualPlan.visualCategory === 'data_chart' &&
        !visualPlan.explicitVisualAsk &&
        !/\b(?:dashboard|ui|design|website|layout|screenshot)\b/i.test(trimmedQuery);
      const finalImages = suppressExternalChartPhotos ? [] : mergedImages;

      const assistantMsgId = `msg-a-${Date.now() + 1}`;
      const mergedGeneratedMedia = [
        ...(execution.output.generatedMedia ?? []),
        ...(agentArtifacts?.generatedMedia ?? []),
      ];
      let persistedAgentExecution: AgentTask | undefined;
      if (agentArtifacts) {
        agentArtifacts.task.messageId = assistantMsgId;
        persistedAgentExecution = agentArtifacts.task;
      }

      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: finalAssistantText,
        createdAt: new Date().toISOString(),
        language,
        routing,
        reasoningStages: stages,
        reasoningSummary,
        reasoningPlanSummary: advancedReasoningPlan
          ? {
              strategy: advancedReasoningPlan.reasoningStrategy,
              subproblemCount: advancedReasoningPlan.subproblems.length,
              perspectives: advancedReasoningPlan.multiPerspective.perspectives.map((p) => p.name),
            }
          : undefined,
        selfCheck,
        multiAiConsensus,
        sources: exposeSources && enrichedSources.length > 0 ? enrichedSources : undefined,
        externalLinks: resolvedExternalLinks,
        images: finalImages.length > 0 ? finalImages : undefined,
        charts: extractedCharts.length > 0 ? extractedCharts : undefined,
        visualNotice:
          finalImages.length === 0 && extractedCharts.length === 0
            ? autoVisualResult.visualNotice
            : undefined,
        videos: mergedVideos.length > 0 ? mergedVideos : undefined,
        generatedMedia: mergedGeneratedMedia.length > 0 ? mergedGeneratedMedia : undefined,
        recalledMemories: recalled.map((r) => ({
          id: r.item.id,
          title: r.item.title,
          category: r.item.category,
          score: r.score,
        })),
        modelUsed: execution.modelUsed,
        latencyMs: Date.now() - startTotal,
        tokensUsed: totalTokens,
        cached: execution.cached,
        fallbackUsed: execution.fallbackUsed,
        memorySuggestion,
        tokenOptimizationNote: tokenNotes.length > 0 ? tokenNotes.join(' · ') : undefined,
        androidActionPlan: routing.androidCapability?.detected ? routing.androidCapability : undefined,
        suggestedFollowUps: suggestedFollowUps.length > 0 ? suggestedFollowUps : undefined,
        agentExecution: persistedAgentExecution,
      };

      session.messages.push(userMsg, assistantMsg);
      session.updatedAt = new Date().toISOString();

      omegaxStore.addAuditLog({
        action: execution.fallbackUsed ? 'provider_fallback' : 'chat_inference',
        actor: 'system_router',
        status: execution.fallbackUsed ? 'fallback' : 'allowed',
        detail: `${routing.category} via ${execution.modelUsed}${execution.cached ? ' (cached)' : ''}`,
        modelUsed: execution.modelUsed,
        latencyMs: assistantMsg.latencyMs,
        tokensUsed: totalTokens,
      });

      omegaxStore.save();
      taskRegistry.complete(registeredRequestId);

      return {
        statusCode: 200,
        body: {
          requestId: registeredRequestId,
          session,
          userMessage: userMsg,
          assistantMessage: assistantMsg,
          providerHealth: state.providerHealth,
          backgroundIntelligence: backgroundResult
            ? {
                executedCapabilities: backgroundResult.executedCapabilities,
                notes: backgroundResult.notes,
              }
            : undefined,
        },
      };
    } catch (err) {
      if (registeredRequestId) {
        taskRegistry.fail(registeredRequestId);
      }
      const msg = err instanceof Error ? err.message : 'Unexpected server error';
      if (msg.toLowerCase().includes('cancelled')) {
        return { statusCode: 499, body: { cancelled: true, error: 'Request cancelled.' } };
      }
      omegaxStore.addAuditLog({
        action: 'chat_inference',
        actor: 'system_router',
        status: 'error',
        detail: msg,
      });
      return { statusCode: 500, body: { error: msg } };
    } finally {
      if (registeredRequestId) {
        taskRegistry.complete(registeredRequestId);
      }
    }
  };

  app.post('/api/chat', async (req, res) => {
    const result = await executeUnifiedChatTurn(req, res);
    if (!res.headersSent) {
      res.status(result.statusCode).json(result.body);
    }
  });

  app.post('/api/chat/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    res.on('close', () => {
      closed = true;
    });

    const emit = (event: string, payload: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const result = await executeUnifiedChatTurn(req, res, emit);
    if (closed || res.writableEnded) return;

    if (result.statusCode !== 200) {
      emit('error', { statusCode: result.statusCode, ...result.body });
      res.end();
      return;
    }

    const assistantMsg = result.body.assistantMessage as ChatMessage | undefined;
    const fullText = assistantMsg?.content ?? '';
    if (fullText) {
      // Stream smoothly in natural token-like chunks while honoring client abort
      const words = fullText.split(/(\s+)/);
      const chunkSize = Math.max(4, Math.ceil(words.length / 28));
      for (let i = 0; i < words.length; i += chunkSize) {
        if (closed) break;
        const delta = words.slice(i, i + chunkSize).join('');
        emit('delta', { delta });
        if (words.length > chunkSize) {
          await new Promise((r) => setTimeout(r, 14));
        }
      }
    }

    if (!closed) {
      emit('complete', result.body);
      res.end();
    }
  });

  // Deep Research endpoint
  app.post('/api/research', async (req, res) => {
    try {
      const { query } = req.body as { query?: string };
      if (!query || !query.trim()) {
        res.status(400).json({ error: 'Research query is required.' });
        return;
      }
      const state = omegaxStore.getState();
      if (!state.permissions.webSearchGrounding) {
        omegaxStore.addAuditLog({
          action: 'deep_research',
          actor: 'user',
          status: 'blocked',
          detail: 'Web Search Grounding permission is disabled.',
        });
        res.status(403).json({
          error: 'Web Search Grounding is disabled in Security & Permissions.',
        });
        return;
      }

      const start = Date.now();
      const language = detectLanguage(query);
      let output;
      let modelUsed: ModelId = 'gemini-4-hydrogen';
      if (state.routerConfig.preferSearchEngine) {
        output = await runLiveWebResearchFallback({
          query: query.trim(),
          language,
          intentMode: 'search_engine',
        });
        modelUsed = 'local-deterministic';
      } else {
        try {
          output = await runDeepResearchQuery({
            query: query.trim(),
            language,
            useSearchGrounding: true,
          });
        } catch (cloudErr) {
          output = await runLiveWebResearchFallback({
            query: query.trim(),
            language,
            cloudError: formatReadableGeminiError(cloudErr),
          });
          modelUsed = 'local-deterministic';
        }
      }

      const selfCheck = runSelfCheck({
        query: query.trim(),
        responseText: output.text,
        memories: state.memories,
        sources: output.sources,
        usedSearchGrounding: true,
      });

      const latencyMs = Date.now() - start;
      const tokensUsed = output.inputTokens + output.outputTokens;

      omegaxStore.addAuditLog({
        action: 'deep_research',
        actor: 'user',
        status: modelUsed === 'local-deterministic' ? 'fallback' : 'allowed',
        detail: `Deep research: "${query.trim().slice(0, 60)}" (${output.sources?.length ?? 0} citations)`,
        modelUsed,
        latencyMs,
        tokensUsed,
      });

      res.json({
        query: query.trim(),
        language,
        report: output.text,
        sources: output.sources ?? [],
        selfCheck,
        latencyMs,
        tokensUsed,
      });
    } catch (err) {
      const msg = formatReadableGeminiError(err, 'Deep research failed.');
      omegaxStore.addAuditLog({
        action: 'deep_research',
        actor: 'system_router',
        status: 'error',
        detail: msg,
      });
      res.status(500).json({ error: msg });
    }
  });

  // Memory CRUD + Semantic Vector Search + Export
  app.get('/api/memories', (req, res) => {
    const state = omegaxStore.getState();
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const layer = typeof req.query.layer === 'string' ? req.query.layer : 'all';
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : 'all';

    let items = state.memories.map(presentMemoryForClient);
    if (category !== 'all') {
      items = items.filter((m) => m.category === category);
    }
    if (layer !== 'all') {
      items = items.filter((m) => mapCategoryToLayer(m.category, m.layer) === layer);
    }
    if (projectId !== 'all') {
      items = items.filter((m) => m.projectId === projectId);
    }
    if (q) {
      const queryLocalEmbedding = generateLightweightEmbedding(q);
      const retrieved = retrieveRelevantMemories(q, items, {
        queryLocalEmbedding,
        useLocalEmbeddings: true,
        limit: 50,
        approvedOnly: false,
      });
      res.json({
        memories: retrieved.map((r) => r.item),
        semanticMatches: retrieved.map((r) => ({
          id: r.item.id,
          score: r.score,
          semanticScore: r.semanticScore ?? 0,
          lexicalScore: r.lexicalScore ?? 0,
          matchType: r.matchType,
          embeddingSource: r.embeddingSource ?? 'local',
          matchedConcepts: r.matchedConcepts ?? [],
        })),
        vectorIndex: {
          model: LIGHTWEIGHT_EMBEDDING_MODEL,
          dimension: LIGHTWEIGHT_EMBEDDING_DIM,
          indexedCount: items.filter((m) => !m.encrypted && Array.isArray(m.localEmbedding) && m.localEmbedding.length > 0).length,
        },
      });
      return;
    }
    res.json({ memories: items });
  });

  app.post('/api/memories/semantic-search', async (req, res) => {
    try {
      const {
        query,
        category = 'all',
        layer = 'all',
        projectId = 'all',
        approvedOnly = false,
        limit = 15,
      } = req.body as {
        query?: string;
        category?: string;
        layer?: string;
        projectId?: string;
        approvedOnly?: boolean;
        limit?: number;
      };

      const cleanQuery = typeof query === 'string' ? query.trim() : '';
      const state = omegaxStore.getState();
      let items = state.memories.map(presentMemoryForClient);
      if (category !== 'all') {
        items = items.filter((m) => m.category === category);
      }
      if (layer !== 'all') {
        items = items.filter((m) => mapCategoryToLayer(m.category, m.layer) === layer);
      }
      if (projectId !== 'all') {
        items = items.filter((m) => m.projectId === projectId);
      }

      if (!cleanQuery) {
        const roomEntities = buildRoomVectorEntities(items);
        res.json({
          query: '',
          matches: items.slice(0, limit).map((item) => ({
            item,
            score: 1,
            semanticScore: 0,
            lexicalScore: 0,
            matchType: 'lexical' as const,
            embeddingSource: 'local' as const,
            matchedConcepts: [],
          })),
          vectorIndex: {
            model: LIGHTWEIGHT_EMBEDDING_MODEL,
            dimension: LIGHTWEIGHT_EMBEDDING_DIM,
            indexedCount: roomEntities.length,
            roomEntityCount: roomEntities.length,
          },
        });
        return;
      }

      const queryLocalEmbedding = generateLightweightEmbedding(cleanQuery);
      let queryCloudEmbedding: number[] | undefined;
      const hasCloudEmbeddings = items.some((m) => !m.encrypted && Array.isArray(m.embedding) && m.embedding.length > 0);
      if (hasCloudEmbeddings && !state.routerConfig.offlineMode && hasGeminiKey()) {
        try {
          queryCloudEmbedding = await generateTextEmbedding(cleanQuery);
        } catch {
          queryCloudEmbedding = undefined;
        }
      }

      const matches = retrieveRelevantMemories(cleanQuery, items, {
        queryEmbedding: queryCloudEmbedding,
        queryLocalEmbedding,
        useLocalEmbeddings: true,
        approvedOnly,
        limit: Math.max(1, Math.min(50, limit)),
      });

      const roomEntities = buildRoomVectorEntities(state.memories);
      res.json({
        query: cleanQuery,
        matches,
        vectorIndex: {
          model: LIGHTWEIGHT_EMBEDDING_MODEL,
          dimension: LIGHTWEIGHT_EMBEDDING_DIM,
          indexedCount: roomEntities.length,
          roomEntityCount: roomEntities.length,
        },
      });
    } catch (err) {
      res.status(500).json({ error: formatReadableGeminiError(err, 'Semantic memory search failed.') });
    }
  });

  app.post('/api/memories/reindex-vectors', (_req, res) => {
    const state = omegaxStore.getState();
    let reindexed = 0;
    state.memories = state.memories.map((m) => {
      const resolvedLayer = mapCategoryToLayer(m.category, m.layer);
      const readable = presentMemoryForClient(m);
      const indexed = indexMemoryVector(readable, resolvedLayer);
      if (!indexed.encrypted && !indexed.sensitive) {
        reindexed += 1;
        return indexed;
      }
      return {
        ...m,
        layer: resolvedLayer,
        localEmbedding: undefined,
      };
    });
    omegaxStore.save();
    const roomEntities = buildRoomVectorEntities(state.memories);
    omegaxStore.addAuditLog({
      action: 'memory_update',
      actor: 'system_router',
      status: 'allowed',
      detail: `Re-indexed ${reindexed} unencrypted memory vector(s) (${LIGHTWEIGHT_EMBEDDING_MODEL}, ${roomEntities.length} Room vector rows).`,
    });
    res.json({
      reindexed,
      model: LIGHTWEIGHT_EMBEDDING_MODEL,
      dimension: LIGHTWEIGHT_EMBEDDING_DIM,
      roomEntityCount: roomEntities.length,
    });
  });

  app.post('/api/memories', async (req, res) => {
    try {
      const {
        category,
        layer,
        projectId,
        title,
        content,
        tags = [],
        importance = 4,
        encrypt = false,
        confirmSensitive = false,
        resolution = 'create',
      } = req.body as {
        category?: MemoryCategory;
        layer?: MemoryLayer;
        projectId?: string;
        title?: string;
        content?: string;
        tags?: string[];
        importance?: 1 | 2 | 3 | 4 | 5;
        encrypt?: boolean;
        confirmSensitive?: boolean;
        resolution?: 'create' | 'merge' | 'force';
      };
      if (!title?.trim() || !content?.trim()) {
        res.status(400).json({ error: 'Memory title and content are required.' });
        return;
      }

      const resolvedCategory: MemoryCategory = category ?? 'knowledge';
      const resolvedLayer: MemoryLayer = mapCategoryToLayer(resolvedCategory, layer);
      const cleanTitle = title.trim();
      const cleanContent = content.trim();

      const sensitiveCheck = detectSensitiveContent(`${cleanTitle} ${cleanContent}`);
      const isHardCredential = sensitiveCheck.reasons.some(
        (r) => r.includes('API key') || r.includes('Password')
      );
      if (sensitiveCheck.sensitive && !encrypt && (!confirmSensitive || isHardCredential)) {
        res.status(409).json({
          requiresSensitiveConfirmation: true,
          requiresEncryptionOnly: isHardCredential,
          reasons: sensitiveCheck.reasons,
          message: isHardCredential
            ? `Raw secret/credential detected (${sensitiveCheck.reasons.join(', ')}). OMEGAX never stores passwords or API keys unencrypted — save with AES-256-GCM encryption.`
            : `Sensitive information detected (${sensitiveCheck.reasons.join(', ')}). Encrypt this record before saving?`,
        });
        return;
      }

      const state = omegaxStore.getState();
      const readableExisting = state.memories.map(presentMemoryForClient);
      const dupCheck = findDuplicateOrConflict(
        {
          title: cleanTitle,
          content: cleanContent,
          category: resolvedCategory,
          projectId: projectId || undefined,
        },
        readableExisting
      );

      const matchedExisting = dupCheck.conflictWith ?? dupCheck.duplicateOf;
      if (matchedExisting && resolution === 'create') {
        res.status(409).json({
          conflictDetected: Boolean(dupCheck.conflictWith),
          duplicateDetected: Boolean(dupCheck.duplicateOf),
          existingMemory: matchedExisting,
          message: dupCheck.conflictWith
            ? `A memory titled "${matchedExisting.title}" already exists with different content.`
            : `A matching memory ("${matchedExisting.title}") already exists.`,
        });
        return;
      }

      const shouldEncrypt = Boolean(encrypt || sensitiveCheck.sensitive);
      if (matchedExisting && resolution === 'merge') {
        const idx = state.memories.findIndex((m) => m.id === matchedExisting.id);
        if (idx !== -1) {
          const baseItem = presentMemoryForClient(state.memories[idx]);
          const merged = applyMemoryCorrection(
            baseItem,
            cleanContent,
            'Merged overlapping or updated memory record',
            cleanTitle
          );
          merged.layer = resolvedLayer;
          merged.projectId = projectId || baseItem.projectId;
          merged.encrypted = shouldEncrypt || baseItem.encrypted;
          merged.sensitive = Boolean(shouldEncrypt || baseItem.sensitive);
          if (!merged.encrypted) {
            try {
              merged.embedding = await generateTextEmbedding(`${merged.title} ${merged.content}`);
            } catch {
              merged.embedding = undefined;
            }
            const vectorIndexed = indexMemoryVector(merged, resolvedLayer);
            merged.localEmbedding = vectorIndexed.localEmbedding;
            merged.embeddingModel = vectorIndexed.embeddingModel;
          } else {
            merged.content = encryptSensitiveText(merged.content);
            merged.embedding = undefined;
            merged.localEmbedding = undefined;
            merged.embeddingModel = undefined;
          }
          state.memories[idx] = merged;
          responseCache.clear();
          omegaxStore.addAuditLog({
            action: 'memory_update',
            actor: 'user',
            status: 'allowed',
            detail: `Merged memory update into "${merged.title}"`,
          });
          res.json(presentMemoryForClient(merged));
          return;
        }
      }

      const now = new Date().toISOString();
      let embedding: number[] | undefined;
      if (!shouldEncrypt) {
        try {
          embedding = await generateTextEmbedding(`${cleanTitle} ${cleanContent}`);
        } catch {
          embedding = undefined;
        }
      }

      const baseItem: MemoryItem = {
        id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        layer: resolvedLayer,
        projectId: projectId || undefined,
        category: resolvedCategory,
        title: cleanTitle,
        content: shouldEncrypt ? encryptSensitiveText(cleanContent) : cleanContent,
        tags: Array.isArray(tags) ? tags : [],
        importance,
        approved: true,
        sensitive: shouldEncrypt,
        encrypted: shouldEncrypt,
        embedding,
        revisions: [],
        createdAt: now,
        updatedAt: now,
      };
      const item = shouldEncrypt ? baseItem : indexMemoryVector(baseItem, resolvedLayer);

      const retained = enforceMemoryRetentionPolicy([item, ...state.memories], 250);
      state.memories = retained.kept;
      responseCache.clear();
      omegaxStore.addAuditLog({
        action: 'memory_create',
        actor: 'user',
        status: 'allowed',
        detail: `Stored ${resolvedLayer} (${item.category}) memory: "${item.title}"${shouldEncrypt ? ' [AES-256-GCM]' : ''}${retained.prunedCount > 0 ? ` (pruned ${retained.prunedCount} low-priority record(s))` : ''}`,
      });

      res.json(presentMemoryForClient(item));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to store memory.' });
    }
  });

  app.patch('/api/memories/:id', async (req, res) => {
    const state = omegaxStore.getState();
    const idx = state.memories.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }

    const { title, content, reason, approved, layer, projectId } = req.body as {
      title?: string;
      content?: string;
      reason?: string;
      approved?: boolean;
      layer?: MemoryLayer;
      projectId?: string;
    };

    const rawExisting = state.memories[idx];
    let updated = presentMemoryForClient(rawExisting);
    if (typeof content === 'string' && content.trim()) {
      updated = applyMemoryCorrection(updated, content, reason ?? 'User memory correction', title);
      if (!updated.encrypted) {
        try {
          updated.embedding = await generateTextEmbedding(`${updated.title} ${updated.content}`);
        } catch {
          updated.embedding = undefined;
        }
        updated = indexMemoryVector(updated, mapCategoryToLayer(updated.category, layer ?? updated.layer));
      }
    } else if (typeof title === 'string' && title.trim()) {
      updated = { ...updated, title: title.trim(), updatedAt: new Date().toISOString() };
      if (!updated.encrypted) {
        updated = indexMemoryVector(updated, mapCategoryToLayer(updated.category, layer ?? updated.layer));
      }
    }
    if (typeof approved === 'boolean') {
      updated = { ...updated, approved, updatedAt: new Date().toISOString() };
    }
    if (layer) {
      updated = { ...updated, layer, updatedAt: new Date().toISOString() };
    }
    if (typeof projectId === 'string') {
      updated = { ...updated, projectId: projectId || undefined, updatedAt: new Date().toISOString() };
    }

    const persisted = updated.encrypted
      ? { ...updated, content: encryptSensitiveText(updated.content) }
      : updated;

    state.memories[idx] = persisted;
    responseCache.clear();
    omegaxStore.addAuditLog({
      action: 'memory_update',
      actor: 'user',
      status: 'allowed',
      detail: `Updated memory "${updated.title}" (${reason || 'edited'})`,
    });

    res.json(presentMemoryForClient(persisted));
  });

  app.delete('/api/memories/:id', (req, res) => {
    const state = omegaxStore.getState();
    const existing = state.memories.find((m) => m.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }
    state.memories = state.memories.filter((m) => m.id !== req.params.id);
    responseCache.clear();
    omegaxStore.addAuditLog({
      action: 'memory_delete',
      actor: 'user',
      status: 'allowed',
      detail: `Deleted memory "${existing.title}" (${existing.category}) & invalidated response cache`,
    });
    res.json({ deletedId: req.params.id });
  });

  app.get('/api/memories/export', (_req, res) => {
    const state = omegaxStore.getState();
    const bundle = exportMemoriesBundle(state.memories.map(presentMemoryForClient));
    omegaxStore.addAuditLog({
      action: 'memory_export',
      actor: 'user',
      status: 'allowed',
      detail: `Exported ${state.memories.length} memory record(s) as JSON.`,
    });
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="omegax-memory-export.json"');
    res.send(bundle);
  });

  // Feedback & Adaptive Learning
  app.post('/api/feedback', (req, res) => {
    const { messageId, sessionId, category, modelUsed, rating, correctionNote } = req.body as Partial<FeedbackEntry>;
    if (!messageId || !sessionId || !category || !modelUsed || !rating) {
      res.status(400).json({ error: 'Incomplete feedback payload.' });
      return;
    }
    const entry: FeedbackEntry = {
      id: `fb-${Date.now()}`,
      messageId,
      sessionId,
      category,
      modelUsed,
      rating,
      correctionNote: correctionNote?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    omegaxStore.addFeedback(entry);
    omegaxStore.addAuditLog({
      action: 'feedback_recorded',
      actor: 'user',
      status: 'allowed',
      detail: `Recorded "${rating}" feedback for ${category} on ${modelUsed}.`,
    });
    res.json(entry);
  });

  // Router Config & Provider Health Reset
  app.patch('/api/router-config', (req, res) => {
    const state = omegaxStore.getState();
    const patch = req.body as Partial<RouterConfig>;
    const nextConfig: RouterConfig = {
      ...state.routerConfig,
      ...patch,
    };
    if (patch.executionMode === 'auto' && patch.offlineMode === undefined) {
      nextConfig.preferSearchEngine = false;
      nextConfig.offlineMode = false;
    } else if (patch.executionMode === 'web_search') {
      nextConfig.preferSearchEngine = true;
      nextConfig.offlineMode = false;
    } else if (patch.executionMode === 'deep_research') {
      nextConfig.preferSearchEngine = true;
      nextConfig.offlineMode = false;
    }
    state.routerConfig = nextConfig;
    if (patch.enableCache === false) {
      responseCache.clear();
    }
    omegaxStore.addAuditLog({
      action: 'router_config_change',
      actor: 'user',
      status: 'allowed',
      detail: `Updated router config (Mode: ${state.routerConfig.executionMode ?? 'auto'}, Primary: ${state.routerConfig.primaryModel}, Auto-route: ${state.routerConfig.autoRoute}, Offline: ${state.routerConfig.offlineMode}).`,
    });
    res.json(state.routerConfig);
  });

  app.post('/api/router-health/reset', (_req, res) => {
    const state = omegaxStore.getState();
    state.providerHealth = createInitialProviderHealth();
    responseCache.clear();
    omegaxStore.save();
    res.json(state.providerHealth);
  });

  // Security & Permissions
  app.patch('/api/permissions', (req, res) => {
    const state = omegaxStore.getState();
    const patch = req.body as Partial<PermissionSettings>;
    state.permissions = {
      ...state.permissions,
      ...patch,
    };
    omegaxStore.addAuditLog({
      action: 'permission_change',
      actor: 'user',
      status: 'allowed',
      detail: `Updated permissions: ${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(', ')}`,
    });
    res.json(state.permissions);
  });

  // Audio Transcription (gemini-3.5-transcribe)
  app.post('/api/audio/transcribe', async (req, res) => {
    const state = omegaxStore.getState();
    if (!state.permissions.voiceTranscription) {
      res.status(403).json({ error: 'Voice transcription is disabled in Security & Permissions.' });
      return;
    }
    try {
      const { base64Data, mimeType, languageHint } = req.body as {
        base64Data?: string;
        mimeType?: string;
        languageHint?: 'auto' | 'english' | 'hindi' | 'hinglish';
      };
      if (!base64Data || typeof base64Data !== 'string' || !base64Data.trim()) {
        res.status(400).json({ error: 'Audio data is required.' });
        return;
      }
      const start = Date.now();
      const transcript = await transcribeAudioBase64(
        base64Data,
        mimeType ?? 'audio/webm',
        languageHint
      );
      omegaxStore.addAuditLog({
        action: 'audio_transcribe',
        actor: 'user',
        status: 'allowed',
        detail: `Transcribed voice input (${transcript.length} chars).`,
        latencyMs: Date.now() - start,
      });
      res.json({ transcript });
    } catch (err) {
      res.status(500).json({ error: formatReadableGeminiError(err, 'Transcription failed.') });
    }
  });

  // Voice personality catalog (10 distinct voices)
  app.get('/api/audio/voices/catalog', (_req, res) => {
    const state = omegaxStore.getState();
    res.json({
      activeVoicePreferences: state.voicePreferences,
      voices: VOICE_MODS.map((m) => ({
        id: m.id,
        name: m.name,
        hindiName: m.hindiName,
        tagline: m.tagline,
        voice: m.voice,
        voiceGender: m.voiceGender,
        voiceCharacter: m.voiceCharacter,
        speed: m.speed,
        pitch: m.pitch,
        style: m.style,
        geminiStyle: m.geminiStyle,
        preferredLocale: m.preferredLocale,
        samplePreviewText: m.samplePreviewText,
        sampleTexts: m.sampleTexts,
      })),
    });
  });

  // Text-to-Speech (gemini-3.8-flash-lite-tts via v1beta interactions)
  app.post('/api/audio/tts', async (req, res) => {
    const state = omegaxStore.getState();
    if (!state.permissions.textToSpeech) {
      res.status(403).json({ error: 'Text-to-speech is disabled in Security & Permissions.' });
      return;
    }
    try {
      const { text, voice, voiceMod, style, language } = req.body as {
        text?: string;
        voice?: VoicePreset;
        voiceMod?: VoiceModId;
        style?: string;
        language?: 'hi-IN' | 'en-IN' | 'en-US';
      };
      if (!text?.trim()) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }
      const modProfile = getVoiceModProfile(voiceMod ?? state.voicePreferences?.voiceMod);
      const resolvedVoice = normalizeVoicePreset(
        voice,
        voiceMod ? modProfile.voice : normalizeVoicePreset(state.voicePreferences?.voice, modProfile.voice)
      );
      const exprProfile = detectVoiceExpressionProfile({
        responseText: text,
        voiceModId: modProfile.id,
        language: language === 'hi-IN' ? 'hindi' : language === 'en-IN' ? 'hinglish' : 'english',
      });
      const resolvedStyle =
        style && style.trim().length > 24
          ? style.trim()
          : buildEmotionalSpeechStyle(modProfile.id, style?.trim() || exprProfile.geminiStyle);
      const start = Date.now();
      const ttsResult = await synthesizeSpeechDetailed(
        text,
        resolvedVoice,
        resolvedStyle,
        language ?? modProfile.preferredLocale
      );
      omegaxStore.addAuditLog({
        action: 'audio_tts',
        actor: 'user',
        status: 'allowed',
        detail: `Synthesized voice playback (${resolvedVoice} · ${modProfile.id} · ${ttsResult.language}${ttsResult.cached ? ' · cached' : ''}) via ${ttsResult.modelUsed}.`,
        latencyMs: Date.now() - start,
      });
      res.json({
        base64Audio: ttsResult.base64Audio,
        mimeType: ttsResult.mimeType,
        provider: 'gemini-tts',
        modelUsed: ttsResult.modelUsed,
        engineType: ttsResult.engineType,
        voiceMod: modProfile.id,
        voice: resolvedVoice,
        voiceGender: modProfile.voiceGender,
        voiceCharacter: modProfile.voiceCharacter,
        language: ttsResult.language,
        cached: ttsResult.cached,
      });
    } catch (err) {
      const msg = formatReadableGeminiError(err, 'Speech synthesis failed.');
      res.status(msg.includes('429') || msg.toLowerCase().includes('quota') ? 429 : 500).json({ error: msg });
    }
  });

  // Mount Phase 3–11 + V2–V6 + Projects & Library Workspace API Routes
  registerPhaseRoutes(app, responseCache);
  registerWorkspaceRoutes(app);

  // Vite dev middleware or static dist
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachLiveVisionWebSocket(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`OMEGAX AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start OMEGAX AI server:', err);
  process.exit(1);
});

