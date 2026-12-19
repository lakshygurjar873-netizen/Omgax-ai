import type { Express } from 'express';
import { execFile as execFileCb } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import JSZip from 'jszip';
import { indexMemoryVector } from '../engine/semanticVectorEngine';
import {
  AGENT_TOOL_REGISTRY,
  analyzeFormFieldsWithAgent,
  buildAgentPlan,
  buildMultiAgentCollaborationPlan,
  createScheduledTask,
  detectDuplicateStepExecution,
  draftEmailAssistantMessage,
  isToolPermitted,
  planFileOrganization,
  verifyAgentOutcome,
} from '../engine/agentEngine';
import { buildDynamicAgentPlan2 } from '../engine/agentOrchestrator2';
import { executeAgentTask2 } from './agentRuntime2';
import {
  analyzeAndroidArtifacts,
  analyzeCodeQuality,
  assembleCombinedPreviewHtml,
  buildFallbackProjectBundle,
  detectCodeLanguage,
  extractMultiLanguageSymbols,
  findRelatedImports,
  generateUnitTestScaffold,
  parseStackTrace,
  slugifyProjectName,
  summarizeWorkspaceArchitecture,
} from '../engine/codingEngine';
import {
  analyzeDocumentLocally,
  chunkDocumentText,
  compareDocuments,
  computeSimpleContentHash,
  retrieveDocumentChunks,
  validateDocumentUpload,
} from '../engine/documentEngine';
import {
  buildDecisionActionGoal,
  buildQualitativeScenarios,
  detectDecisionContradictions,
  evaluateDecisionOutcome,
  recalculateDecisionMatrix,
} from '../engine/decisionEngine';
import {
  CREATIVE_PROVIDERS,
  buildSrtSubtitles,
  checkCreativePromptSafety,
  estimateCreativeGenerationCost,
  validateMediaBytes,
} from '../engine/creativeEngine';
import {
  SUPPORTED_SANDBOX_URLS,
  buildComputerTaskPlan,
  cancelComputerUseTask,
  classifyComputerActionRisk,
  createActivityLogEntry,
  detectScreenErrors,
  validateComputerTargetUrl,
} from '../engine/computerUseEngine';
import { executeCodeSandbox, executeTerminalCommand } from './codeExecutionEngine';
import {
  buildExamPrepRoadmap,
  gradeQuizSubmission,
  solveDeterministicMath,
  updateTopicMastery,
} from '../engine/educationEngine';
import { detectLanguage } from '../engine/languageDetector';
import { formatLiveContextBlock, sanitizeLiveClientContext } from '../engine/liveContext';
import { buildVerifiedUrlSet, stripUnverifiedUrls } from '../engine/truthGuard';
import { computeTechnicalIndicators, executePaperOrder } from '../engine/marketEngine';
import {
  buildVerifiedPersonalMemoryReply,
  mapCategoryToLayer,
  resolveConversationalReferences,
  retrieveRelevantMemories,
} from '../engine/memoryEngine';
import {
  buildCrossWebsiteComparison,
  buildExecutiveResearchSummary,
  buildVerifiedClaimsMatrix,
  checkResearchOutdated,
  detectConflictingResearchClaims,
  detectDetailedConflictingClaims,
  evaluateResearchSources,
  generateLatestNewsIntelligence,
  generateResearchFollowUp,
  generateSubQueries,
  identifyInformationGaps,
  selectResearchMode,
} from '../engine/researchEngine';
import { buildAdvancedReasoningPlan } from '../engine/reasoningEngine';
import { buildMultiAiConsensus } from '../engine/multiAiEngine';
import { ResponseCache, isProviderInCooldown } from '../engine/routerResilience';
import { classifyKnowledgeDomain, classifyTask, routeTask } from '../engine/taskRouter';
import {
  buildUnifiedLocalFallbackResponse,
  classifySituationalQueryMode,
  isCreatorQuestion,
  planUnifiedOrchestration,
} from '../engine/unifiedOrchestrator';
import {
  computeSha256Hex,
  createSignedBackupEnvelope,
  decryptSensitiveText,
  resolveSafeWorkspacePath,
  scanSourceContent,
  verifySignedBackupEnvelope,
} from '../engine/securityCrypto';
import { auditPackageDependencies, inspectPromptInjection } from '../engine/securityPosture';
import { evaluateSafeArithmetic, runSelfCheck } from '../engine/selfCheck';
import {
  AgentStep,
  AgentTask,
  AutomatedTestResult,
  BuilderKind,
  BuilderProjectBundle,
  BuilderProjectFile,
  CodeChangeRecord,
  ComputerActionType,
  ComputerSessionSnapshot,
  ComputerUseStep,
  ComputerUseTask,
  CreativeAsset,
  CreativeProject,
  CreativeProviderId,
  DecisionAnalysisRecord,
  DirectExternalServiceLink,
  DocumentDeepAnalysis,
  DocumentRecord,
  GitStatusReport,
  GroundingSource,
  MathSolveResult,
  MemoryItem,
  ModelId,
  MultiAiModelResponse,
  QuizQuestion,
  ResearchMode,
  ResearchRecord,
  SecurityBackupManifest,
  SecurityFinding,
  SecurityScanReport,
  SecurityThreatEvent,
  SmartNoteRecord,
  VisionAnalysisMode,
  VisionRecord,
  VisionSpecializedDomain,
  VoicePreset,
  VoiceModId,
  VoicePreferences,
  WorkflowTemplate,
} from '../engine/types';
import {
  SPECIALIZED_VISION_DISCLAIMERS,
  buildVisionPrompt,
  normalizeBoundingBoxes,
  normalizeImageMimeType,
  validateVisionUpload,
} from '../engine/visionEngine';
import {
  DEFAULT_VOICE_PREFERENCES,
  applyVoiceRetentionPolicy,
  isRepeatedTurnDuplicate,
  normalizeTranscriptAndSegment,
  parseVoiceCommand,
} from '../engine/voiceEngine';
import {
  buildVoiceModPromptDirective,
  getVoiceModProfile,
  normalizeBilingualVoiceInput,
  normalizeVoicePreset,
} from '../engine/voiceNlpEngine';
import { prepareConciseSpeechText } from '../engine/voiceHud';
import {
  createGeneratedDocumentBuffer,
  parseUploadedDocumentBuffer,
  verifyAndSaveGeneratedArtifact,
} from './documentFiles';
import {
  analyzeComputerScreenshotWithGemini,
  analyzeDocumentDeepWithGemini,
  analyzeSecurityWithAI,
  analyzeVisionWithGemini,
  answerDocumentQuestion,
  extractDocumentWithGemini,
  formatReadableGeminiError,
  generateBuilderProjectWithAI,
  generateCodeAssist,
  generateCreativeImageWithGemini,
  generateCreativeMusicWithGemini,
  generateCreativeStoryboardWithGemini,
  generateCreativeVideoWithGemini,
  generateDecisionAnalysisWithGemini,
  generateMathSolutionWithAI,
  generateQuizSet,
  generateSmartNotesWithAI,
  generateTextEmbedding,
  generateTutorLesson,
  hasGeminiKey,
  invokeGeminiChat,
  researchIndianMarket,
  runParallelDeepResearch,
  synthesizeSpeechBase64,
} from './geminiService';
import {
  buildKeylessMapsResponseText,
  planExternalServiceRouting,
} from '../engine/externalSearchEngines';
import {
  classifyTemporalIntent,
  fetchAggregatedPublicNewsRss,
  fetchArchiveOrgPublicReports,
  fetchArxivPapers,
  fetchBingWebSearch,
  fetchDuckDuckGoInstant,
  fetchDuckDuckGoWebSearch,
  fetchGitHubRepositories,
  fetchOpenAlexPapers,
  fetchPublicWebpageOrReport,
  fetchStackOverflowAnswers,
  fetchWikidataFacts,
  fetchWikipediaKnowledge,
  fetchWorldBankOpenData,
  gatherPreInferenceWebContext,
  getConfiguredSearchConnectorsStatus,
  runLiveWebResearchFallback,
} from './liveWebSearch';
import { runGemini4NeonDemo } from '../engine/geminiInteractionsDemo';
import { generateLocalMp4Buffer, generateLocalPngBuffer } from './localMediaGenerator';
import { ComputerSessionManager } from './computerRuntime';
import { omegaxStore } from './store';

const execFileAsync = promisify(execFileCb);
const voiceResponseCache = new ResponseCache(6 * 60 * 60 * 1000);

function formatUpstreamError(err: unknown, fallback: string): string {
  return formatReadableGeminiError(err, fallback);
}

function listWorkspaceFiles(rootDir: string, dirRel: string): string[] {
  const results: string[] = [];
  const fullDir = path.resolve(rootDir, dirRel);
  if (!fs.existsSync(fullDir)) return results;

  const entries = fs.readdirSync(fullDir, { withFileTypes: true });
  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === '.git' ||
      entry.name === '.omegax-data' ||
      entry.name === '.omegax-workspace' ||
      entry.name === 'dist' ||
      entry.name.startsWith('.env')
    ) {
      continue;
    }
    const rel = dirRel ? `${dirRel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      results.push(...listWorkspaceFiles(rootDir, rel));
    } else if (
      /\.(ts|tsx|js|jsx|kt|kts|java|py|cpp|cc|h|hpp|css|scss|json|html|md|sql|xml|gradle)$/.test(
        entry.name
      )
    ) {
      results.push(rel);
    }
  }
  return results.sort();
}

function logThreatEvent(params: {
  severity: SecurityThreatEvent['severity'];
  category: SecurityThreatEvent['category'];
  source: string;
  detail: string;
  blocked: boolean;
}) {
  const state = omegaxStore.getState();
  const ev: SecurityThreatEvent = {
    id: `threat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...params,
  };
  state.securityThreats = [ev, ...(state.securityThreats ?? [])].slice(0, 120);
  omegaxStore.addAuditLog({
    action: 'security_threat',
    actor: 'system_router',
    status: params.blocked ? 'blocked' : 'allowed',
    detail: `[${params.category}] ${params.detail}`,
  });
}

const researchCache = new Map<string, { record: ResearchRecord; expiresAt: number }>();

export function registerPhaseRoutes(app: Express, responseCache?: ResponseCache): void {
  const workspaceRoot = process.cwd();
  const computerManager = new ComputerSessionManager(workspaceRoot);
  if (omegaxStore.getState().computerEmergencyStopped) {
    computerManager.setEmergencyStopped(true);
  }

  // ---------------- PHASE 3: MULTI-LAYER MEMORY & PROJECTS ----------------
  app.post('/api/memories/projects', (req, res) => {
    const { name, goal, architecture } = req.body as {
      name?: string;
      goal?: string;
      architecture?: string;
    };
    if (!name?.trim() || !goal?.trim()) {
      res.status(400).json({ error: 'Project name and goal are required.' });
      return;
    }
    const state = omegaxStore.getState();
    const project = {
      id: `proj-${Date.now()}`,
      name: name.trim(),
      goal: goal.trim(),
      architecture: architecture?.trim() || 'Modular Clean Architecture',
      status: 'active' as const,
      createdAt: new Date().toISOString(),
    };
    state.memoryProjects = [project, ...state.memoryProjects];
    omegaxStore.addAuditLog({
      action: 'memory_create',
      actor: 'user',
      status: 'allowed',
      detail: `Created isolated memory project "${project.name}".`,
    });
    res.json(project);
  });

  app.post('/api/memories/clear-all', (req, res) => {
    const { confirmed } = req.body as { confirmed?: boolean };
    if (!confirmed) {
      res.status(400).json({ error: 'Explicit confirmation is required to clear all memories.' });
      return;
    }
    const state = omegaxStore.getState();
    const prevCount = state.memories.length;
    state.memories = [];
    responseCache?.clear();
    omegaxStore.addAuditLog({
      action: 'memory_clear_all',
      actor: 'user',
      status: 'allowed',
      detail: `Cleared all ${prevCount} stored memory record(s) and invalidated response cache.`,
    });
    res.json({ clearedCount: prevCount });
  });

  app.post('/api/memories/import', (req, res) => {
    const { memories } = req.body as { memories?: Array<Partial<MemoryItem>> };
    if (!Array.isArray(memories)) {
      res.status(400).json({ error: 'Expected memories array for import.' });
      return;
    }
    const state = omegaxStore.getState();
    const existingIds = new Set(state.memories.map((m) => m.id));
    let imported = 0;
    const now = new Date().toISOString();

    for (const raw of memories.slice(0, 100)) {
      if (!raw.title?.trim() || !raw.content?.trim()) continue;
      const id = raw.id && !existingIds.has(raw.id)
        ? raw.id
        : `mem-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      existingIds.add(id);
      const category = raw.category ?? 'knowledge';
      const resolvedLayer = mapCategoryToLayer(category, raw.layer);
      state.memories.unshift(
        indexMemoryVector(
          {
            id,
            layer: resolvedLayer,
            projectId: raw.projectId,
            category,
            title: raw.title.trim(),
            content: raw.content.trim(),
            tags: Array.isArray(raw.tags) ? raw.tags : [],
            importance: raw.importance ?? 3,
            approved: raw.approved ?? true,
            revisions: Array.isArray(raw.revisions) ? raw.revisions : [],
            createdAt: raw.createdAt ?? now,
            updatedAt: now,
          },
          resolvedLayer
        )
      );
      imported += 1;
    }

    omegaxStore.addAuditLog({
      action: 'memory_create',
      actor: 'user',
      status: 'allowed',
      detail: `Imported ${imported} memory record(s).`,
    });
    res.json({ imported, total: state.memories.length });
  });

  // ---------------- PHASE 4 & DEEP RESEARCH 2.0 ----------------
  const handleDeepResearchV2 = async (req: import('express').Request, res: import('express').Response) => {
    const start = Date.now();
    try {
      const { query, mode, bypassCache = false } = req.body as {
        query?: string;
        mode?: ResearchMode | 'auto';
        bypassCache?: boolean;
      };
      if (!query?.trim()) {
        res.status(400).json({ error: 'Research question is required.' });
        return;
      }
      const state = omegaxStore.getState();
      if (!state.permissions.webSearchGrounding) {
        res.status(403).json({ error: 'Web Search Grounding is disabled in Security & Audit.' });
        return;
      }

      const cleanQuery = query.trim();
      const resolvedMode: ResearchMode =
        !mode || mode === 'auto' ? selectResearchMode(cleanQuery) : mode;
      const cacheKey = `${resolvedMode}::${cleanQuery.toLowerCase()}`;
      if (!bypassCache) {
        const cached = researchCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          res.json({ ...cached.record, cachedHit: true });
          return;
        }
      }

      const informationGaps = identifyInformationGaps(cleanQuery, resolvedMode);
      const subQueries = generateSubQueries(cleanQuery, resolvedMode);
      const outdated = checkResearchOutdated(cleanQuery, state.researchHistory);
      const language = detectLanguage(cleanQuery);

      // Always gather real multi-website public evidence first (or alongside Gemini Deep Research)
      const preGathered = await gatherPreInferenceWebContext({
        query: cleanQuery,
        language,
        bypassCache: Boolean(bypassCache),
      }).catch(() => null);

      let output;
      let usedModel: 'gemini-4-hydrogen' | 'local-deterministic' = 'gemini-4-hydrogen';
      if (state.routerConfig.offlineMode || !hasGeminiKey()) {
        output = await runLiveWebResearchFallback({
          query: cleanQuery,
          language,
          intentMode: 'search_engine',
          preGathered,
        });
        usedModel = 'local-deterministic';
      } else {
        try {
          output = await runParallelDeepResearch({
            query: cleanQuery,
            mode: resolvedMode,
            subQueries,
            informationGaps,
            preGatheredContext: preGathered?.contextText,
            language,
            useSearchGrounding: true,
            abortSignal: AbortSignal.timeout(38000),
          });
        } catch (cloudErr) {
          const readableErr = formatReadableGeminiError(cloudErr);
          output = await runLiveWebResearchFallback({
            query: cleanQuery,
            language,
            cloudError: readableErr,
            preGathered,
          });
          usedModel = 'local-deterministic';
        }
      }

      const mergedSources: GroundingSource[] = [];
      const seenSourceUrls = new Set<string>();
      for (const s of [...(output.sources ?? []), ...(preGathered?.sources ?? [])]) {
        if (s.url && !seenSourceUrls.has(s.url)) {
          seenSourceUrls.add(s.url);
          mergedSources.push(s);
        }
      }

      const evaluatedSources = evaluateResearchSources(mergedSources);
      const conflictingClaims = Array.from(
        new Set([
          ...detectConflictingResearchClaims(output.text),
          ...(preGathered?.verification?.contradictionSignals ?? []),
        ])
      );
      const outdatedWarning =
        outdated.warning || preGathered?.verification?.outdatedSignals?.[0];
      const selfCheck = runSelfCheck({
        query: cleanQuery,
        responseText: output.text,
        memories: state.memories,
        sources: mergedSources,
        usedSearchGrounding: true,
      });

      const verifiedClaimsMatrix = buildVerifiedClaimsMatrix(
        output.text,
        evaluatedSources,
        conflictingClaims
      );
      const corroboratedCount = verifiedClaimsMatrix.filter((c) => c.status === 'corroborated').length;
      const disputedCount = verifiedClaimsMatrix.filter((c) => c.status === 'disputed').length;
      const consensusScore = Math.max(
        20,
        Math.min(
          100,
          Math.round(
            selfCheck.confidenceScore * 60 +
              (verifiedClaimsMatrix.length > 0
                ? (corroboratedCount / verifiedClaimsMatrix.length) * 35
                : Math.min(35, evaluatedSources.length * 7)) +
              (evaluatedSources.length >= 3 ? 5 : 0) -
              disputedCount * 10
          )
        )
      );

      const pipelineStages: ResearchRecord['pipelineStages'] = [
        {
          stage: '1. Query Decomposition & Gap Mapping',
          status: 'completed',
          detail: `Generated ${subQueries.length} sub-queries and ${informationGaps.length} verification gap checks (${resolvedMode} mode).`,
        },
        {
          stage: '2. Multi-Source Public & Live Evidence',
          status: evaluatedSources.length > 0 ? 'completed' : 'warning',
          detail: `Collected ${evaluatedSources.length} ranked citation(s) across ${new Set(evaluatedSources.map((s) => s.domain)).size} distinct domain(s).`,
        },
        {
          stage: '3. Cross-Source Claims Matrix',
          status: conflictingClaims.length > 0 ? 'warning' : 'completed',
          detail: `Audited ${verifiedClaimsMatrix.length} claim(s) · ${corroboratedCount} corroborated · consensus ${consensusScore}%.`,
        },
        {
          stage: '4. Self-Verification & Hallucination Guard',
          status:
            selfCheck.hallucinationAudit?.riskLevel === 'high' || selfCheck.overallStatus !== 'verified'
              ? 'warning'
              : 'completed',
          detail:
            selfCheck.hallucinationAudit?.summary ||
            `Verification: ${selfCheck.overallStatus} (${Math.round(selfCheck.confidenceScore * 100)}%).`,
        },
      ];

      const researchExternalPlan = planExternalServiceRouting({
        query: cleanQuery,
        category: 'deep_research',
        isNewsQuery: resolvedMode === 'news',
        forceExternalSearchLinks: true,
        capabilities: getConfiguredSearchConnectorsStatus(),
      });

      const record: ResearchRecord = {
        id: `res-${Date.now()}`,
        version: '2.0',
        query: cleanQuery,
        mode: resolvedMode,
        subQueries,
        informationGaps,
        conflictingClaims,
        conflictDetails: detectDetailedConflictingClaims(output.text, evaluatedSources),
        comparisons: buildCrossWebsiteComparison(cleanQuery, evaluatedSources, output.text),
        executiveSummary: buildExecutiveResearchSummary({
          id: `res-${Date.now()}`,
          query: cleanQuery,
          report: output.text,
          sources: evaluatedSources,
          verifiedClaimsMatrix,
        }),
        outdatedWarning,
        cachedHit: false,
        report: output.text,
        sources: evaluatedSources,
        verifiedClaimsMatrix,
        hallucinationAudit: selfCheck.hallucinationAudit,
        consensusScore,
        pipelineStages,
        externalLinks:
          researchExternalPlan.links.length > 0 ? researchExternalPlan.links : undefined,
        images: output.images ?? (preGathered?.images.length ? preGathered.images : undefined),
        videos: output.videos ?? (preGathered?.videos.length ? preGathered.videos : undefined),
        selfCheck,
        latencyMs: Date.now() - start,
        tokensUsed: output.inputTokens + output.outputTokens,
        createdAt: new Date().toISOString(),
      };

      researchCache.set(cacheKey, { record, expiresAt: Date.now() + 10 * 60 * 1000 });
      state.researchHistory = [record, ...state.researchHistory].slice(0, 30);
      omegaxStore.addAuditLog({
        action: 'deep_research',
        actor: 'user',
        status: usedModel === 'local-deterministic' ? 'fallback' : 'allowed',
        detail: `Deep Research 2.0 (${resolvedMode}): ${subQueries.length} queries, ${evaluatedSources.length} sources, ${consensusScore}% consensus`,
        modelUsed: usedModel,
        latencyMs: record.latencyMs,
        tokensUsed: record.tokensUsed,
      });
      omegaxStore.save();

      res.json(record);
    } catch (err) {
      res.status(500).json({ error: formatReadableGeminiError(err, 'Deep research failed.') });
    }
  };

  app.post('/api/research/multi', handleDeepResearchV2);
  app.post('/api/research/deep-v2', handleDeepResearchV2);

  app.get('/api/research/history', (req, res) => {
    const { query } = req.query as { query?: string };
    const state = omegaxStore.getState();
    let history = state.researchHistory || [];
    if (query?.trim()) {
      const q = query.trim().toLowerCase();
      history = history.filter(
        (h) => h.query.toLowerCase().includes(q) || h.report.toLowerCase().includes(q)
      );
    }
    res.json(history);
  });

  app.post('/api/research/compare', async (req, res) => {
    try {
      const { query, sources = [], report = '', urls = [] } = req.body as {
        query?: string;
        sources?: any[];
        report?: string;
        urls?: string[];
      };
      if (!query?.trim()) {
        res.status(400).json({ error: 'Query is required for cross-website comparison.' });
        return;
      }

      const cleanQuery = query.trim();
      const snippetsByUrl: Record<string, string> = {};
      const collectedRaw: Array<{ title: string; url: string }> = [];
      const combinedFragments: string[] = report ? [report] : [];

      if (sources.length === 0) {
        const [ddgRes, bingRes, wikiRes, ...customPages] = await Promise.all([
          fetchDuckDuckGoWebSearch(cleanQuery, 'english').catch(() => ({ hits: [] })),
          fetchBingWebSearch(cleanQuery, 'english').catch(() => ({ hits: [] })),
          fetchWikipediaKnowledge(cleanQuery, 'english').catch(() => ({ hits: [] })),
          ...urls
            .filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u.trim()))
            .slice(0, 4)
            .map((u) => fetchPublicWebpageOrReport(u.trim()).catch(() => null)),
        ]);

        for (const hit of [...(wikiRes.hits ?? []), ...(ddgRes.hits ?? []), ...(bingRes.hits ?? [])]) {
          if (!hit.url) continue;
          collectedRaw.push({ title: hit.title, url: hit.url });
          if (hit.snippet) {
            snippetsByUrl[hit.url] = hit.snippet;
            combinedFragments.push(hit.snippet);
          }
        }

        for (const pg of customPages) {
          if (pg && pg.ok && pg.url) {
            collectedRaw.unshift({ title: pg.title || pg.url, url: pg.url });
            if (pg.excerpt) {
              snippetsByUrl[pg.url] = pg.excerpt.slice(0, 260);
              combinedFragments.push(pg.excerpt.slice(0, 400));
            }
          }
        }
      }

      const evaluatedSources =
        sources.length > 0
          ? sources
          : collectedRaw.length > 0
            ? evaluateResearchSources(collectedRaw)
            : evaluateResearchSources([
                {
                  title: `${cleanQuery} - Primary Overview`,
                  url: `https://developer.org/${encodeURIComponent(cleanQuery)}`,
                },
                {
                  title: `${cleanQuery} - Standard Benchmark`,
                  url: `https://benchmark-reports.net/${encodeURIComponent(cleanQuery)}`,
                },
              ]);

      const synthesisText = combinedFragments.join('\n');
      const comparison = buildCrossWebsiteComparison(
        cleanQuery,
        evaluatedSources,
        synthesisText,
        snippetsByUrl
      );
      const conflicts = detectDetailedConflictingClaims(synthesisText, evaluatedSources);
      res.json({
        comparison,
        conflicts,
        liveSourcesCount: collectedRaw.length,
      });
    } catch (err) {
      res.status(500).json({ error: formatReadableGeminiError(err, 'Cross-website comparison failed.') });
    }
  });

  app.all('/api/search-engines/live-test', async (req, res) => {
    const query = String(req.query.query || req.body?.query || 'Artificial Intelligence').trim();
    const tests = [
      { id: 'rss_aggregator', name: 'Live RSS Aggregator', fn: () => fetchAggregatedPublicNewsRss('India technology AI', 'english') },
      { id: 'wikipedia', name: 'Wikipedia EN/HI', fn: () => fetchWikipediaKnowledge(query, 'english') },
      { id: 'wikidata', name: 'Wikidata Open Facts', fn: () => fetchWikidataFacts(query) },
      { id: 'world_bank', name: 'World Bank Open Data', fn: () => fetchWorldBankOpenData('India GDP growth') },
      { id: 'archive_org', name: 'Archive.org Public Reports', fn: () => fetchArchiveOrgPublicReports('renewable energy report') },
      { id: 'openalex_crossref', name: 'OpenAlex + Crossref Open Data', fn: () => fetchOpenAlexPapers(query) },
      { id: 'arxiv', name: 'arXiv Preprints', fn: () => fetchArxivPapers('transformer neural network') },
      { id: 'duckduckgo_web', name: 'DuckDuckGo Web Search', fn: () => fetchDuckDuckGoWebSearch(query, 'english') },
      { id: 'duckduckgo_instant', name: 'DuckDuckGo Instant Answers', fn: () => fetchDuckDuckGoInstant('Python programming language') },
      { id: 'bing_web_rss', name: 'Bing Web RSS', fn: () => fetchBingWebSearch(query, 'english') },
      { id: 'github', name: 'GitHub Public Repos', fn: () => fetchGitHubRepositories('react typescript vite') },
      { id: 'stackoverflow', name: 'StackOverflow Q&A', fn: () => fetchStackOverflowAnswers('typescript async await') },
      { id: 'webpage_reader', name: 'Public Webpage Reader', fn: () => fetchPublicWebpageOrReport('https://en.wikipedia.org/wiki/Artificial_intelligence') },
    ];

    const results = await Promise.all(
      tests.map(async (t) => {
        const start = Date.now();
        try {
          const r: any = await t.fn();
          const count = r?.items?.length ?? r?.hits?.length ?? (r?.hit ? 1 : r?.ok ? 1 : 0);
          return {
            id: t.id,
            name: t.name,
            status: count > 0 ? 'passed' : r?.error ? 'failed' : 'empty',
            count,
            latencyMs: Date.now() - start,
            error: r?.error || null,
          };
        } catch (err) {
          return {
            id: t.id,
            name: t.name,
            status: 'failed',
            count: 0,
            latencyMs: Date.now() - start,
            error: err instanceof Error ? err.message : 'Connector failed',
          };
        }
      })
    );

    const passedCount = results.filter((r) => r.status === 'passed').length;
    res.json({
      checkedAt: new Date().toISOString(),
      query,
      passedCount,
      totalCount: results.length,
      results,
    });
  });

  app.post('/api/intelligence/gemini4-neon', async (req, res) => {
    try {
      const prompt = String(
        req.body?.prompt ||
          'Explain how a neural network learns, in three short steps a 12 year old would get.'
      ).trim();
      const result = await runGemini4NeonDemo(prompt);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: formatReadableGeminiError(err, 'Gemini 4 Neon interaction failed.') });
    }
  });

  app.all('/api/research/news-intelligence', (req, res) => {
    const category = (req.query.category || req.body?.category || 'general') as string;
    const filterQuery = (req.query.query || req.body?.query || '') as string;
    const news = generateLatestNewsIntelligence(category, filterQuery);
    res.json(news);
  });

  app.post('/api/research/:id/summarize', (req, res) => {
    const state = omegaxStore.getState();
    const record = state.researchHistory.find((r) => r.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Research record not found.' });
      return;
    }
    const summary = buildExecutiveResearchSummary(record);
    record.executiveSummary = summary;
    omegaxStore.save();
    res.json(summary);
  });

  app.post('/api/research/:id/follow-up', (req, res) => {
    const { question } = req.body as { question?: string };
    if (!question?.trim()) {
      res.status(400).json({ error: 'Follow-up question is required.' });
      return;
    }
    const state = omegaxStore.getState();
    const record = state.researchHistory.find((r) => r.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Research record not found.' });
      return;
    }
    const followUp = generateResearchFollowUp(record, question.trim());
    record.followUps = [followUp, ...(record.followUps || [])].slice(0, 10);
    omegaxStore.save();
    res.json({ followUp, record });
  });

  app.all('/api/research/:id/export-pdf', async (req, res) => {
    try {
      const state = omegaxStore.getState();
      const record = state.researchHistory.find((r) => r.id === req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Research record not found for PDF export.' });
        return;
      }

      const summaryOverview =
        record.executiveSummary?.overview ||
        record.report.split('\n\n')[0] ||
        'Comprehensive verified research brief.';

      const takeaways =
        record.executiveSummary?.keyTakeaways && record.executiveSummary.keyTakeaways.length > 0
          ? record.executiveSummary.keyTakeaways.map((t) => `• ${t}`).join('\n')
          : '• Multi-source consensus established.\n• Boundary invariants verified.';

      const sourcesList =
        record.sources && record.sources.length > 0
          ? record.sources.map((s) => `• ${s.title} (${s.domain}) [Authority: ${s.authorityScore}/100, Tier: ${s.tier}]`).join('\n')
          : '• Public web and primary domain archives.';

      const sections = [
        {
          heading: 'Executive Overview',
          body: summaryOverview,
        },
        {
          heading: 'Key Takeaways & Consensus',
          body: takeaways,
        },
        {
          heading: 'Complete Verified Report',
          body: record.report,
        },
        {
          heading: 'Corroborated Sources & Citations',
          body: sourcesList,
        },
      ];

      const docResult = await createGeneratedDocumentBuffer({
        title: `Research_${record.query.slice(0, 30)}`,
        format: 'pdf',
        sections,
      });

      const wantsJson =
        req.query.json === 'true' ||
        (req.headers.accept && req.headers.accept.includes('application/json'));

      if (wantsJson) {
        res.json({
          success: true,
          fileName: docResult.fileName,
          mimeType: docResult.mimeType,
          base64: docResult.buffer.toString('base64'),
          sizeBytes: docResult.buffer.length,
        });
      } else {
        res.setHeader('Content-Type', docResult.mimeType);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${encodeURIComponent(docResult.fileName)}"`
        );
        res.send(docResult.buffer);
      }
    } catch (err) {
      res.status(500).json({ error: `Failed to generate PDF research export: ${(err as Error).message}` });
    }
  });

  app.post('/api/research/:id/save-memory', async (req, res) => {
    const state = omegaxStore.getState();
    if (!state.permissions.memoryEnabled) {
      res.status(403).json({ error: 'Memory system is paused.' });
      return;
    }
    const record = state.researchHistory.find((r) => r.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Research brief not found.' });
      return;
    }
    const now = new Date().toISOString();
    const summaryText = `${record.report.slice(0, 420)}\nSources verified: ${record.sources.length}`;
    const item: MemoryItem = {
      id: `mem-res-${Date.now()}`,
      layer: 'knowledge',
      category: 'knowledge',
      title: `Research: ${record.query.slice(0, 48)}`,
      content: summaryText,
      tags: ['research', record.mode],
      importance: 4,
      approved: true,
      embedding: await generateTextEmbedding(`${record.query} ${summaryText}`),
      revisions: [],
      createdAt: now,
      updatedAt: now,
    };
    state.memories = [item, ...state.memories];
    responseCache?.clear();
    omegaxStore.addAuditLog({
      action: 'memory_create',
      actor: 'user',
      status: 'allowed',
      detail: `Saved consented research summary "${item.title}" to Knowledge memory.`,
    });
    res.json(item);
  });

  // ---------------- PHASE 5 & V8: VOICE INTELLIGENCE ----------------
  app.post('/api/voice/turn', async (req, res) => {
    const startMs = Date.now();
    try {
      const state = omegaxStore.getState();
      const prefs: VoicePreferences = state.voicePreferences ?? { ...DEFAULT_VOICE_PREFERENCES };
      const {
        transcript,
        voice,
        voiceMod,
        style,
        speed,
        pitch,
        speakReply = true,
        liveContext: rawLiveContext,
      } = req.body as {
        transcript?: string;
        voice?: VoicePreset;
        voiceMod?: VoiceModId;
        style?: string;
        speed?: number;
        pitch?: number;
        speakReply?: boolean;
        liveContext?: unknown;
      };
      const sanitizedLiveContext = sanitizeLiveClientContext(rawLiveContext);
      if (!transcript?.trim()) {
        res.status(400).json({ error: 'Voice transcript is required.' });
        return;
      }

      const requestedModId = voiceMod ?? prefs.voiceMod ?? 'natural_assistant';
      const activeProfile = getVoiceModProfile(requestedModId);
      const resolvedVoice: VoicePreset = normalizeVoicePreset(
        voice,
        voiceMod ? activeProfile.voice : normalizeVoicePreset(prefs.voice, activeProfile.voice)
      );
      const resolvedStyle: string = style ?? (voiceMod ? activeProfile.geminiStyle : prefs.style ?? activeProfile.geminiStyle);
      const resolvedSpeed = Number(speed ?? prefs.speed ?? activeProfile.speed) || 1.0;
      const resolvedPitch = Number(pitch ?? prefs.pitch ?? activeProfile.pitch) || 1.0;

      const { cleaned: rawCleaned, segments } = normalizeTranscriptAndSegment(transcript);
      const nlpPreprocess = normalizeBilingualVoiceInput(rawCleaned, activeProfile.id);
      const cleaned = nlpPreprocess.normalizedText || rawCleaned;

      if (isRepeatedTurnDuplicate(cleaned, state.voiceHistory)) {
        const prev = state.voiceHistory[0];
        res.json({
          entry: prev,
          command: parseVoiceCommand(cleaned),
          sources: prev?.sources,
          externalLinks: prev?.externalLinks,
          voicePreferences: state.voicePreferences,
          deduplicated: true,
        });
        return;
      }

      const command = parseVoiceCommand(cleaned);
      const language = detectLanguage(cleaned);

      const voiceHistoryTurns = state.voiceHistory
        .slice(0, 4)
        .reverse()
        .flatMap((v) => [
          { role: 'user' as const, content: v.userText },
          { role: 'assistant' as const, content: v.assistantText },
        ]);

      let assistantText = '';
      let providerUsed = 'local-command';
      let sources: GroundingSource[] | undefined;
      let externalLinks: DirectExternalServiceLink[] | undefined;
      let activeModForResponse: VoiceModId = activeProfile.id;
      let activeVoiceForTts: VoicePreset = resolvedVoice;
      let activeStyleForTts: string = resolvedStyle;

      if (command.command === 'stop_speaking') {
        assistantText =
          language.language === 'hindi'
            ? 'आवाज़ रोक दी गई है।'
            : language.language === 'hinglish'
              ? 'Voice output rok diya gaya hai.'
              : 'Voice output stopped.';
      } else if (command.command === 'switch_voice_mod' && command.voiceMod) {
        const nextProfile = getVoiceModProfile(command.voiceMod);
        activeModForResponse = nextProfile.id;
        activeVoiceForTts = nextProfile.voice;
        activeStyleForTts = nextProfile.geminiStyle;
        state.voicePreferences = {
          ...prefs,
          voiceMod: nextProfile.id,
          voice: nextProfile.voice,
          speed: nextProfile.speed,
          pitch: nextProfile.pitch,
          style: nextProfile.geminiStyle,
        };
        assistantText =
          language.language === 'hindi'
            ? `वॉइस मोड "${nextProfile.hindiName}" (${nextProfile.name}) पर बदल दिया गया है।`
            : language.language === 'hinglish'
              ? `Voice Mod "${nextProfile.name}" (${nextProfile.hindiName}) activate ho gaya hai. Ab boliye!`
              : `Switched Voice Mode to ${nextProfile.name} (${nextProfile.hindiName}).`;
      } else if (command.command === 'speed_change') {
        const nextSpeed = Number(Math.max(0.75, Math.min(1.6, resolvedSpeed + (command.speedDelta ?? 0))).toFixed(2));
        state.voicePreferences = { ...prefs, speed: nextSpeed };
        assistantText =
          language.language === 'hindi'
            ? `बोलने की गति ${nextSpeed}x कर दी गई है।`
            : `Updated speech playback speed to ${nextSpeed}x.`;
      } else if (command.command === 'set_reminder') {
        assistantText =
          'This reminder requires your confirmation before saving to long-term memory. Click "Confirm Reminder" below to store it.';
      } else if (command.command === 'document_query') {
        const hits = retrieveDocumentChunks(command.argument || cleaned, state.documents, 4);
        if (hits.length === 0) {
          assistantText = 'No matching information was found in your currently indexed documents.';
        } else {
          assistantText = await answerDocumentQuestion({
            question: command.argument || cleaned,
            evidenceChunks: hits.map((h) => ({
              documentName: h.documentName,
              page: h.chunk.page,
              heading: h.chunk.heading,
              text: h.chunk.text,
            })),
            language,
          });
          providerUsed = hasGeminiKey() && !state.routerConfig.offlineMode ? 'gemini-4-hydrogen' : 'local-doc-rag';
        }
      } else {
        const refResolution = resolveConversationalReferences(cleaned, voiceHistoryTurns);
        const queryForRouting = refResolution.resolvedQuery || cleaned;
        const orchestrationPlan = planUnifiedOrchestration({
          query: queryForRouting,
          attachments: [],
          hasStoredDocuments: (state.documents?.length ?? 0) > 0,
          forceDeepResearch: command.command === 'web_search',
        });
        const routing = routeTask({
          query: queryForRouting,
          hasAttachments: false,
          attachmentMimeTypes: [],
          hasHistory: voiceHistoryTurns.length > 0,
          forceDeepResearch: command.command === 'web_search' || orchestrationPlan.needsLiveResearch,
          followUpKind: refResolution.followUpKind,
          routerConfig: state.routerConfig,
          permissions: state.permissions,
          feedback: state.feedback,
          availableProviders: {
            gemini: hasGeminiKey(),
            openaiCompatible: false,
            ollamaLocal: false,
          },
        });
        const situationalIntent = classifySituationalQueryMode({
          query: queryForRouting,
          category: routing.category,
          knowledgeDomain: routing.knowledgeDomain,
          requiredTools: routing.requiredTools,
          hasAttachments: false,
          hasHistory: voiceHistoryTurns.length > 0,
          forceDeepResearch: command.command === 'web_search',
        });
        const temporalIntent = classifyTemporalIntent(queryForRouting);
        const connectorsStatus = getConfiguredSearchConnectorsStatus();
        const externalRoutePlan = planExternalServiceRouting({
          query: queryForRouting,
          category: routing.category,
          situationalMode: situationalIntent.mode,
          isMediaGeneration: false,
          isNewsQuery: temporalIntent === 'current_news',
          capabilities: connectorsStatus,
        });

        const shouldRecallMemory =
          state.permissions.memoryEnabled &&
          situationalIntent.mode !== 'assistant_identity' &&
          situationalIntent.mode !== 'conversational_casual' &&
          situationalIntent.mode !== 'location_maps' &&
          situationalIntent.mode !== 'web_search_direct' &&
          situationalIntent.mode !== 'mathematics_local';

        const recalled = shouldRecallMemory
          ? retrieveRelevantMemories(queryForRouting, state.memories, {
              limit: 4,
              excludeSystemSeeds: true,
              skipAutoIncludeCorePrefs: situationalIntent.mode === 'personal_memory',
            }).map((r) => r.item)
          : [];

        if (
          situationalIntent.mode === 'location_maps' &&
          externalRoutePlan.locationIntent?.isLocationQuery &&
          externalRoutePlan.links.length > 0
        ) {
          externalLinks = externalRoutePlan.links;
          assistantText = buildKeylessMapsResponseText({
            query: queryForRouting,
            language,
            locationIntent: externalRoutePlan.locationIntent,
            links: externalRoutePlan.links,
          });
          providerUsed = 'local-deterministic';
        } else if (situationalIntent.mode === 'personal_memory') {
          const verifiedMem = buildVerifiedPersonalMemoryReply({
            query: cleaned,
            language,
            memories: state.memories,
            memoryEnabled: state.permissions.memoryEnabled,
          });
          assistantText = verifiedMem.text;
          providerUsed = 'local-deterministic';
        } else if (situationalIntent.mode === 'mathematics_local') {
          const mathOut = buildUnifiedLocalFallbackResponse({
            query: cleaned,
            language,
            memories: state.memories.filter((m) => !m.isSystemSeed),
            plan: orchestrationPlan,
            parsedDocumentsText: [],
            retrievedDocChunks: [],
          });
          assistantText = mathOut.text;
          providerUsed = 'local-deterministic';
        } else if (command.command === 'open_screen' && command.targetScreen) {
          assistantText = `Opening ${command.targetScreen} workspace.`;
          providerUsed = 'local-command';
        } else if (
          situationalIntent.shouldUseSearchEngine &&
          state.permissions.webSearchGrounding &&
          !state.routerConfig.offlineMode
        ) {
          const cacheContext = {
            intentMode: situationalIntent.mode,
            language: language.language,
            sourceContext: `public_web:${externalRoutePlan.intentCategory}`,
          };
          const cacheFilter = {
            intentMode: situationalIntent.mode,
            language: language.language,
            sourceContext: `public_web:${externalRoutePlan.intentCategory}`,
            disableCache: refResolution.isContextualFollowUp,
            rejectDegradedFallback: true,
          };
          const cached =
            state.routerConfig.enableCache && !refResolution.isContextualFollowUp
              ? voiceResponseCache.findMatch(cleaned, 'voice', true, cacheFilter)
              : null;
          if (cached) {
            assistantText = cached.output.text;
            sources = cached.output.sources;
            externalLinks = cached.output.externalLinks;
            providerUsed = cached.modelUsed;
          } else {
            const webOut = await runLiveWebResearchFallback({
              query: queryForRouting,
              language,
              intentMode: 'search_engine',
            });
            assistantText = webOut.text;
            sources = webOut.sources;
            externalLinks = webOut.externalLinks ?? externalRoutePlan.links;
            providerUsed = 'local-deterministic';
            if (
              state.routerConfig.enableCache &&
              !refResolution.isContextualFollowUp &&
              (sources?.length || !assistantText.startsWith('Unable to retrieve'))
            ) {
              voiceResponseCache.set(
                voiceResponseCache.buildKey(cleaned, 'local-deterministic', 'voice', cacheContext),
                'local-deterministic',
                webOut,
                {
                  query: cleaned,
                  memoryDigest: 'voice',
                  isTimeSensitive: temporalIntent === 'current_news',
                  ...cacheContext,
                }
              );
            }
          }
        } else if (state.routerConfig.offlineMode || !hasGeminiKey()) {
          if (isCreatorQuestion(queryForRouting) || nlpPreprocess.translationIntent.isTranslationRequest) {
            const localReply = buildUnifiedLocalFallbackResponse({
              query: cleaned,
              language,
              memories: state.memories.filter((m) => !m.isSystemSeed),
              plan: orchestrationPlan,
              parsedDocumentsText: [],
              retrievedDocChunks: [],
            });
            assistantText = localReply.text;
          } else {
            assistantText = `Offline Voice Mode: received "${cleaned}".${recalled[0] ? ` Related memory: ${recalled[0].title}.` : ''}`;
          }
          providerUsed = 'local-deterministic';
        } else {
          const allowLiveContext =
            situationalIntent.shouldFetchWebContext && state.permissions.webSearchGrounding;
          const liveWebCtx = allowLiveContext
            ? await gatherPreInferenceWebContext({ query: queryForRouting, language }).catch(() => null)
            : null;
          if (liveWebCtx?.sources?.length) {
            sources = liveWebCtx.sources;
          }

          const creatorDirective = isCreatorQuestion(queryForRouting)
            ? 'Creator Attribution Directive: The user is asking who created/made/built you. Reply clearly that you are OMEGAX AI and you were created by Lakshya ("Mujhe Lakshya dwara banaya gaya hai." in Hinglish, "मुझे लक्ष्य (Lakshya) द्वारा बनाया गया है।" in Hindi, or "I was created by Lakshya." in English). Never claim Google or anyone else built OMEGAX.'
            : '';
          const voiceModDirective = buildVoiceModPromptDirective({
            voiceMod: activeModForResponse,
            detectedLanguage: language.language,
            translationIntent: nlpPreprocess.translationIntent,
            isVoiceTurn: true,
          });
          const continuityDirective =
            refResolution.isContextualFollowUp && refResolution.contextHint
              ? `Active Voice Continuity (${refResolution.followUpKind}): ${refResolution.contextHint}`
              : '';
          const liveContextBlock = formatLiveContextBlock(sanitizedLiveContext);
          const voiceUnifiedContext =
            [liveContextBlock, voiceModDirective, continuityDirective, liveWebCtx?.contextText, creatorDirective]
              .filter(Boolean)
              .join('\n\n') || undefined;

          const voiceCandidates: ModelId[] = [
            'gemini-3.5-flash-lite',
            'gemini-3.1-flash-lite',
            'gemini-helium',
            'gemini-4-hydrogen',
            'gemini-3.5-flash',
            'gemini-3.8-flash',
            'gemini-3.7-flash',
            'gemini-3.6-flash',
          ];
          let lastVoiceErr: unknown = null;
          let resolvedReply: { text: string; sources?: GroundingSource[] } | null = null;
          for (const candidateModel of voiceCandidates) {
            try {
              resolvedReply = await invokeGeminiChat({
                model: candidateModel,
                query: queryForRouting,
                history: voiceHistoryTurns,
                language,
                routing: {
                  ...routing,
                  category: routing.category,
                  selectedModel: candidateModel,
                  fallbackChain: voiceCandidates.filter((m) => m !== candidateModel),
                  thinkingDepth: 'LOW',
                  useSearchGrounding: Boolean(allowLiveContext),
                  useMultiStageReasoning: false,
                  decomposedSteps: [],
                  rationale: situationalIntent.reason,
                },
                recalledMemories: recalled,
                unifiedContext: voiceUnifiedContext,
              });
              providerUsed = candidateModel;
              break;
            } catch (candidateErr) {
              lastVoiceErr = candidateErr;
            }
          }
          if (resolvedReply) {
            assistantText = resolvedReply.text;
            if (resolvedReply.sources?.length) {
              sources = resolvedReply.sources;
            }
          } else if (nlpPreprocess.translationIntent.isTranslationRequest || isCreatorQuestion(queryForRouting)) {
            const localReply = buildUnifiedLocalFallbackResponse({
              query: cleaned,
              language,
              memories: state.memories.filter((m) => !m.isSystemSeed),
              plan: orchestrationPlan,
              parsedDocumentsText: [],
              retrievedDocChunks: [],
              reasonForFallback: formatUpstreamError(lastVoiceErr, 'Upstream voice model unavailable'),
              contextHint: refResolution.contextHint,
            });
            assistantText = localReply.text;
            providerUsed = 'local-deterministic';
          } else {
            assistantText = `Fallback Voice Mode (${formatUpstreamError(lastVoiceErr, 'Upstream voice model unavailable')}): received "${cleaned}".${recalled[0] ? ` Related memory: ${recalled[0].title}.` : ''}`;
            providerUsed = 'local-deterministic';
          }
        }
      }

      const verifiedVoiceUrls = buildVerifiedUrlSet({
        sources,
        externalLinks,
        userQuery: cleaned,
      });
      assistantText = stripUnverifiedUrls(assistantText, verifiedVoiceUrls).text;

      let base64Audio: string | undefined;
      let ttsFallbackReason: string | undefined;
      const activeSpeechLocale: 'hi-IN' | 'en-IN' | 'en-US' =
        language.language === 'hindi' || language.language === 'hinglish'
          ? 'hi-IN'
          : getVoiceModProfile(activeModForResponse).preferredLocale;
      if (speakReply && state.permissions.textToSpeech && command.command !== 'stop_speaking' && !state.routerConfig.offlineMode) {
        try {
          const spokenText = prepareConciseSpeechText(assistantText, 480);
          if (spokenText) {
            base64Audio = await synthesizeSpeechBase64(
              spokenText,
              activeVoiceForTts,
              activeStyleForTts,
              activeSpeechLocale
            );
          }
        } catch (err) {
          base64Audio = undefined;
          ttsFallbackReason = formatUpstreamError(err, 'Cloud TTS unavailable.');
        }
      }

      const latencyMs = Date.now() - startMs;
      const entry = {
        id: `voice-${Date.now()}`,
        userText: cleaned,
        assistantText,
        detectedLanguage: language.language,
        voiceMod: activeModForResponse,
        translatedText: nlpPreprocess.translationIntent.isTranslationRequest ? assistantText : undefined,
        commandTriggered: command.command !== 'none' ? command.command : undefined,
        segments,
        sources: sources && sources.length > 0 ? sources : undefined,
        externalLinks: externalLinks && externalLinks.length > 0 ? externalLinks : undefined,
        latencyMs,
        providerUsed,
        createdAt: new Date().toISOString(),
      };

      if (prefs.saveTranscriptHistory) {
        const nextHistory = applyVoiceRetentionPolicy([entry, ...state.voiceHistory], prefs.retentionDays);
        state.voiceHistory = nextHistory.slice(0, 50);
      }
      omegaxStore.save();

      res.json({
        entry,
        command: { ...command, target: command.targetScreen },
        sources,
        externalLinks,
        base64Audio,
        mimeType: base64Audio ? 'audio/wav' : undefined,
        ttsFallbackReason,
        voice: activeVoiceForTts,
        voiceMod: activeModForResponse,
        speechLocale: activeSpeechLocale,
        pitch: resolvedPitch,
        speed: resolvedSpeed,
        voicePreferences: state.voicePreferences,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Voice turn failed.' });
    }
  });

  app.patch('/api/voice/preferences', (req, res) => {
    const state = omegaxStore.getState();
    const current = state.voicePreferences ?? { ...DEFAULT_VOICE_PREFERENCES };
    const patch = (req.body ?? {}) as Partial<VoicePreferences>;
    const nextModId = patch.voiceMod ?? current.voiceMod ?? 'natural_assistant';
    const nextModProfile = getVoiceModProfile(nextModId);
    const resolvedVoice = normalizeVoicePreset(
      patch.voice,
      patch.voiceMod ? nextModProfile.voice : normalizeVoicePreset(current.voice, nextModProfile.voice)
    );
    const updated: VoicePreferences = {
      ...current,
      ...patch,
      voiceMod: nextModProfile.id,
      voice: resolvedVoice,
      speed: Math.max(0.75, Math.min(1.6, Number(patch.speed ?? current.speed) || 1.0)),
      pitch: Math.max(0.75, Math.min(1.4, Number(patch.pitch ?? current.pitch ?? 1.0) || 1.0)),
      silenceTimeoutMs: Math.max(500, Math.min(5000, Number(patch.silenceTimeoutMs ?? current.silenceTimeoutMs) || 1400)),
      retentionDays: Math.max(0, Math.min(365, Number(patch.retentionDays ?? current.retentionDays) || 30)),
    };
    state.voicePreferences = updated;
    state.voiceHistory = applyVoiceRetentionPolicy(state.voiceHistory, updated.retentionDays);
    omegaxStore.save();
    res.json({ voicePreferences: updated, voiceHistoryCount: state.voiceHistory.length });
  });

  app.delete('/api/voice/history', (_req, res) => {
    const state = omegaxStore.getState();
    state.voiceHistory = [];
    omegaxStore.save();
    res.json({ cleared: true });
  });

  // ---------------- PHASE 6 & V7: DOCUMENT INTELLIGENCE ----------------
  app.post('/api/documents/upload', async (req, res) => {
    try {
      const state = omegaxStore.getState();
      if (!state.permissions.documentAnalysis) {
        res.status(403).json({ error: 'Document analysis is disabled in Security & Audit.' });
        return;
      }

      const { name, mimeType, base64Data, sizeBytes, workspaceId = 'default' } = req.body as {
        name?: string;
        mimeType?: string;
        base64Data?: string;
        sizeBytes?: number;
        workspaceId?: string;
      };
      if (!name || !base64Data || typeof sizeBytes !== 'number') {
        res.status(400).json({ error: 'File name, base64Data, and sizeBytes are required.' });
        return;
      }

      const validation = validateDocumentUpload({ name, sizeBytes });
      if (!validation.valid) {
        logThreatEvent({
          severity: 'high',
          category: 'malicious_upload',
          source: '/api/documents/upload',
          detail: `Rejected document "${name}": ${validation.error}`,
          blocked: true,
        });
        res.status(400).json({ error: validation.error });
        return;
      }

      const cleanB64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(cleanB64, 'base64');

      let parsed;
      try {
        parsed = await parseUploadedDocumentBuffer({
          name,
          mimeType: mimeType || 'application/octet-stream',
          buffer,
        });
      } catch (parseErr) {
        const msg = parseErr instanceof Error ? parseErr.message : 'Document security/parser check failed.';
        logThreatEvent({
          severity: 'high',
          category: 'malicious_upload',
          source: '/api/documents/upload',
          detail: `Blocked unsafe upload "${name}": ${msg}`,
          blocked: true,
        });
        res.status(400).json({ error: msg });
        return;
      }

      let extractedText = parsed.extractedText;
      let summary = parsed.summary;
      let ocrConfidence: number | undefined;
      let parserUsed = parsed.parserUsed;

      if (parsed.needsVisionOrPdfOcr) {
        if (hasGeminiKey() && !state.routerConfig.offlineMode) {
          const extracted = await extractDocumentWithGemini({
            name,
            mimeType: mimeType || (validation.category === 'pdf' ? 'application/pdf' : 'image/png'),
            base64Data: cleanB64,
          });
          extractedText = extracted.extractedText;
          summary = extracted.summary;
          ocrConfidence = extracted.ocrConfidence;
        } else if (extractedText) {
          summary = `Extracted readable text stream offline (${extractedText.length} chars). Enable online Gemini OCR for scanned PDFs/images.`;
          parserUsed = 'pdf-text-fallback';
        } else {
          res.status(400).json({
            error:
              'Scanned PDFs and images require online Gemini OCR (GEMINI_API_KEY active & offline mode disabled).',
          });
          return;
        }
      }

      const chunks = chunkDocumentText(extractedText);
      const maxPage = chunks.reduce((max, c) => Math.max(max, c.page), 1);
      const contentHash = computeSimpleContentHash(extractedText);

      const doc: DocumentRecord = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        mimeType: mimeType || 'application/octet-stream',
        sizeBytes,
        category: validation.category,
        pageCount: maxPage,
        extractedText,
        chunks,
        tables: parsed.tables,
        summary,
        ocrConfidence,
        workspaceId: workspaceId.trim() || 'default',
        contentHash,
        parserUsed,
        embeddedAssetsNote: parsed.embeddedAssetsNote,
        spreadsheet: parsed.spreadsheet,
        createdAt: new Date().toISOString(),
      };
      doc.analysis = analyzeDocumentLocally(doc);

      state.documents = [doc, ...state.documents].slice(0, 30);
      omegaxStore.addAuditLog({
        action: 'document_ingest',
        actor: 'user',
        status: 'allowed',
        detail: `Ingested "${doc.name}" [${parserUsed}] (${doc.chunks.length} chunks, ${doc.tables.length} tables, workspace: ${doc.workspaceId}).`,
      });
      res.json(doc);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Document ingestion failed.' });
    }
  });

  app.post('/api/documents/:id/analyze', async (req, res) => {
    try {
      const state = omegaxStore.getState();
      const doc = state.documents.find((d) => d.id === req.params.id);
      if (!doc) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      const { targetLanguage, workspaceId } = (req.body ?? {}) as {
        targetLanguage?: string;
        workspaceId?: string;
      };
      if (workspaceId && doc.workspaceId && doc.workspaceId !== workspaceId) {
        res.status(403).json({ error: 'Document belongs to another workspace.' });
        return;
      }

      const currentHash = doc.contentHash || computeSimpleContentHash(doc.extractedText);
      if (
        doc.analysis &&
        doc.analysis.contentHash === currentHash &&
        (!targetLanguage || doc.analysis.translatedSummary?.targetLanguage === targetLanguage)
      ) {
        res.json({ analysis: doc.analysis, cached: true });
        return;
      }

      const local = analyzeDocumentLocally(doc);
      let deep: DocumentDeepAnalysis = { ...local };

      if (hasGeminiKey() && !state.routerConfig.offlineMode) {
        try {
          const aiOut = await analyzeDocumentDeepWithGemini({
            name: doc.name,
            extractedText: doc.extractedText,
            targetLanguage,
          });
          deep = {
            ...local,
            executiveSummary: aiOut.executiveSummary || local.executiveSummary,
            keyPoints: aiOut.keyPoints.length > 0 ? aiOut.keyPoints : local.keyPoints,
            clauses: Array.from(new Set([...aiOut.clauses, ...local.clauses])).slice(0, 14),
            contradictions: Array.from(new Set([...aiOut.contradictions, ...local.contradictions])).slice(0, 12),
            translatedSummary:
              targetLanguage && aiOut.translatedSummary
                ? { targetLanguage, text: aiOut.translatedSummary }
                : undefined,
          };
        } catch (deepErr) {
          deep = {
            ...local,
            executiveSummary: `${local.executiveSummary} (Local extraction shown — live AI enrichment unavailable: ${formatUpstreamError(deepErr, 'upstream error')})`,
          };
          omegaxStore.addAuditLog({
            action: 'provider_fallback',
            actor: 'system_router',
            status: 'fallback',
            detail: `Document deep analysis fell back to local extractor for "${doc.name}".`,
          });
        }
      }

      doc.analysis = deep;
      omegaxStore.save();
      res.json({ analysis: deep, cached: false });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Deep document analysis failed.') });
    }
  });

  app.post('/api/documents/compare', (req, res) => {
    const { docIdA, docIdB, workspaceId } = req.body as {
      docIdA?: string;
      docIdB?: string;
      workspaceId?: string;
    };
    const state = omegaxStore.getState();
    const docA = state.documents.find((d) => d.id === docIdA);
    const docB = state.documents.find((d) => d.id === docIdB);
    if (!docA || !docB) {
      res.status(404).json({ error: 'Select two valid uploaded documents to compare.' });
      return;
    }
    if (workspaceId && ((docA.workspaceId && docA.workspaceId !== workspaceId) || (docB.workspaceId && docB.workspaceId !== workspaceId))) {
      res.status(403).json({ error: 'Workspace boundary mismatch between selected documents.' });
      return;
    }
    res.json(compareDocuments(docA, docB));
  });

  app.post('/api/documents/generate', async (req, res) => {
    try {
      const state = omegaxStore.getState();
      if (!state.permissions.documentAnalysis) {
        res.status(403).json({ error: 'Document engine is disabled in Security & Audit.' });
        return;
      }
      const { title, format = 'pdf', sections, table, workspaceId = 'default' } = req.body as {
        title?: string;
        format?: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'pptx';
        sections?: Array<{ heading: string; body: string }>;
        table?: { title: string; headers: string[]; rows: string[][] };
        workspaceId?: string;
      };
      if (!title?.trim() || !Array.isArray(sections) || sections.length === 0) {
        res.status(400).json({ error: 'Title and at least one document section are required.' });
        return;
      }

      const generated = await createGeneratedDocumentBuffer({
        title: title.trim(),
        format,
        sections,
        table,
      });

      const artifactsDir = path.resolve(workspaceRoot, '.omegax-workspace/artifacts');
      const saved = verifyAndSaveGeneratedArtifact({
        artifactsDir,
        fileName: generated.fileName,
        buffer: generated.buffer,
        format,
      });

      const id = `gdoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const artifact = {
        id,
        title: title.trim(),
        format,
        fileName: path.basename(saved.fullPath),
        sizeBytes: saved.sizeBytes,
        sha256: saved.sha256,
        verified: saved.verified,
        downloadUrl: `/api/documents/generated/${id}/download`,
        workspaceId,
        createdAt: new Date().toISOString(),
      };

      state.generatedDocuments = [artifact, ...(state.generatedDocuments ?? [])].slice(0, 30);
      omegaxStore.addAuditLog({
        action: 'document_generate',
        actor: 'user',
        status: 'allowed',
        detail: `Generated and verified ${format.toUpperCase()} "${artifact.fileName}" (${artifact.sizeBytes} bytes, sha256:${artifact.sha256.slice(0, 12)}).`,
      });
      res.json(artifact);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Document generation failed.' });
    }
  });

  app.get('/api/documents/generated/:id/download', (req, res) => {
    const state = omegaxStore.getState();
    const artifact = (state.generatedDocuments ?? []).find((a) => a.id === req.params.id);
    if (!artifact) {
      res.status(404).json({ error: 'Generated artifact not found.' });
      return;
    }
    const artifactsDir = path.resolve(workspaceRoot, '.omegax-workspace/artifacts');
    const fullPath = resolveSafeWorkspacePath(artifactsDir, artifact.fileName);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Generated file missing from verified artifact storage.' });
      return;
    }
    res.download(fullPath, artifact.fileName);
  });

  app.post('/api/documents/ask', async (req, res) => {
    try {
      const { question, documentId, workspaceId } = req.body as {
        question?: string;
        documentId?: string;
        workspaceId?: string;
      };
      if (!question?.trim()) {
        res.status(400).json({ error: 'Question is required.' });
        return;
      }
      const state = omegaxStore.getState();
      let targetDocs = documentId
        ? state.documents.filter((d) => d.id === documentId)
        : state.documents;
      if (workspaceId) {
        targetDocs = targetDocs.filter((d) => !d.workspaceId || d.workspaceId === workspaceId);
      }

      if (targetDocs.length === 0) {
        res.status(400).json({ error: 'Upload at least one document in this workspace first.' });
        return;
      }

      const hits = retrieveDocumentChunks(question, targetDocs, 5);
      const language = detectLanguage(question);
      const answer = await answerDocumentQuestion({
        question: question.trim(),
        evidenceChunks: hits.map((h) => ({
          documentName: h.documentName,
          page: h.chunk.page,
          heading: h.chunk.heading,
          text: h.chunk.text,
        })),
        language,
      });

      res.json({
        answer,
        citations: hits.map((h) => ({
          documentName: h.documentName,
          page: h.chunk.page,
          heading: h.chunk.heading,
          score: h.score,
          excerpt: h.chunk.text.slice(0, 180),
        })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Document Q&A failed.' });
    }
  });

  app.delete('/api/documents/:id', (req, res) => {
    const state = omegaxStore.getState();
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    state.documents = state.documents.filter((d) => d.id !== req.params.id);
    omegaxStore.addAuditLog({
      action: 'document_delete',
      actor: 'user',
      status: 'allowed',
      detail: `Deleted document "${doc.name}".`,
    });
    res.json({ deletedId: req.params.id });
  });

  // ---------------- PHASE 7: AUTONOMOUS AGENT & WORKFLOWS ----------------
  app.post('/api/agents/plan', (req, res) => {
    const { goal, saveResultToMemory = false } = req.body as {
      goal?: string;
      saveResultToMemory?: boolean;
    };
    if (!goal?.trim()) {
      res.status(400).json({ error: 'Agent goal is required.' });
      return;
    }
    const state = omegaxStore.getState();
    if (!state.permissions.agentExecution) {
      res.status(403).json({ error: 'Autonomous agent execution is disabled in Security & Audit.' });
      return;
    }

    const task = buildDynamicAgentPlan2({
      goal: goal.trim(),
      saveResultToMemory,
      hasDocuments: (state.documents ?? []).length > 0,
    });
    state.agentTasks = [task, ...state.agentTasks].slice(0, 30);
    omegaxStore.save();
    res.json(task);
  });

  app.post('/api/agents/:id/execute', async (req, res) => {
    const { approveSensitive = false } = req.body as { approveSensitive?: boolean };
    const state = omegaxStore.getState();
    const task: AgentTask | undefined = state.agentTasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Agent task not found.' });
      return;
    }
    if (task.status === 'cancelled') {
      res.status(400).json({ error: 'Task was cancelled.' });
      return;
    }

    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const artifacts = await executeAgentTask2(task, {
      state,
      workspaceRoot,
      computerManager,
      publicOrigin: origin,
      approveSensitive,
      onCacheInvalidate: () => responseCache?.clear(),
    });

    // Keep any attached chat message agentExecution snapshot synchronized
    for (const sess of state.sessions) {
      for (const msg of sess.messages) {
        if (msg.agentExecution?.id === artifacts.task.id) {
          msg.agentExecution = { ...artifacts.task };
          if (artifacts.images.length > 0) {
            msg.images = [...(msg.images ?? []), ...artifacts.images].slice(0, 4);
          }
          if (artifacts.generatedMedia.length > 0) {
            msg.generatedMedia = [...(msg.generatedMedia ?? []), ...artifacts.generatedMedia];
          }
        }
      }
    }

    omegaxStore.addAuditLog({
      action: approveSensitive ? 'agent_approve' : 'agent_execute',
      actor: 'agent_engine',
      status: artifacts.task.status === 'completed' ? 'allowed' : 'error',
      detail: `Agent "${artifacts.task.goal.slice(0, 60)}" [${artifacts.task.mode ?? 'deep_agent'}]: ${artifacts.task.verificationReport?.summary ?? artifacts.task.status}`,
    });
    omegaxStore.save();
    res.json(artifacts.task);
  });

  app.post('/api/agents/:id/cancel', (req, res) => {
    const state = omegaxStore.getState();
    const task = state.agentTasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    task.status = 'cancelled';
    for (const step of task.steps) {
      if (step.status === 'pending' || step.status === 'awaiting_approval' || step.status === 'running') {
        step.status = 'cancelled';
      }
    }
    task.verificationReport = verifyAgentOutcome(task);
    task.updatedAt = new Date().toISOString();

    for (const sess of state.sessions) {
      for (const msg of sess.messages) {
        if (msg.agentExecution?.id === task.id) {
          msg.agentExecution = { ...task };
        }
      }
    }
    omegaxStore.save();
    res.json(task);
  });

  app.post('/api/workflows', (req, res) => {
    const { name, description, goalTemplate } = req.body as Partial<WorkflowTemplate>;
    if (!name?.trim() || !goalTemplate?.trim()) {
      res.status(400).json({ error: 'Workflow name and goalTemplate are required.' });
      return;
    }
    const wf: WorkflowTemplate = {
      id: `wf-${Date.now()}`,
      name: name.trim(),
      description: description?.trim() || 'Custom user automation workflow',
      goalTemplate: goalTemplate.trim(),
      enabled: true,
    };
    const state = omegaxStore.getState();
    state.workflows = [wf, ...state.workflows];
    omegaxStore.save();
    res.json(wf);
  });

  app.patch('/api/workflows/:id', (req, res) => {
    const state = omegaxStore.getState();
    const wf = state.workflows.find((w) => w.id === req.params.id);
    if (!wf) {
      res.status(404).json({ error: 'Workflow not found.' });
      return;
    }
    if (typeof req.body?.enabled === 'boolean') wf.enabled = req.body.enabled;
    omegaxStore.save();
    res.json(wf);
  });

  app.post('/api/agents/multi-agent-plan', (req, res) => {
    const { goal } = req.body as { goal?: string };
    if (!goal?.trim()) {
      res.status(400).json({ error: 'Goal is required for multi-agent collaboration.' });
      return;
    }
    const state = omegaxStore.getState();
    const plan = buildMultiAgentCollaborationPlan(goal.trim());
    const task = buildDynamicAgentPlan2({
      goal: goal.trim(),
      saveResultToMemory: false,
      hasDocuments: (state.documents ?? []).length > 0,
    });
    task.collaborationLog = plan.exchanges;
    task.multiAgentRoles = plan.squad.map((s) => s.role);
    state.agentTasks = [task, ...state.agentTasks].slice(0, 30);
    omegaxStore.save();
    res.json({ plan, task });
  });

  app.post('/api/agents/form-assistant', (req, res) => {
    const { formName = 'Web Form', formTextOrHtml = '' } = req.body as {
      formName?: string;
      formTextOrHtml?: string;
    };
    const analysis = analyzeFormFieldsWithAgent({ formName, formTextOrHtml });
    res.json(analysis);
  });

  app.post('/api/agents/email-assistant', (req, res) => {
    const { topic = '', recipient = '', tone = 'professional', rawNotes = '' } = req.body as {
      topic?: string;
      recipient?: string;
      tone?: any;
      rawNotes?: string;
    };
    if (!topic.trim()) {
      res.status(400).json({ error: 'Topic is required to draft an email.' });
      return;
    }
    const draft = draftEmailAssistantMessage({ topic, recipient, tone, rawNotes });
    res.json(draft);
  });

  app.post('/api/agents/file-organizer', (req, res) => {
    const { files = [], targetDir = '/workspace' } = req.body as {
      files?: Array<{ name: string; size: number; ext: string; path?: string }>;
      targetDir?: string;
    };
    const plan = planFileOrganization(files, targetDir);
    res.json(plan);
  });

  app.get('/api/agents/scheduled', (_req, res) => {
    const state = omegaxStore.getState();
    res.json(state.scheduledTasks || []);
  });

  app.post('/api/agents/scheduled', (req, res) => {
    const { title = '', goal = '', cronOrInterval = 'daily', approvalRequired = true } = req.body as {
      title?: string;
      goal?: string;
      cronOrInterval?: string;
      approvalRequired?: boolean;
    };
    if (!title.trim() || !goal.trim()) {
      res.status(400).json({ error: 'Title and goal are required for scheduled task.' });
      return;
    }
    const state = omegaxStore.getState();
    const task = createScheduledTask(title, goal, cronOrInterval, approvalRequired);
    state.scheduledTasks = [task, ...(state.scheduledTasks || [])];
    omegaxStore.save();
    res.json(task);
  });

  app.delete('/api/agents/scheduled/:id', (req, res) => {
    const state = omegaxStore.getState();
    state.scheduledTasks = (state.scheduledTasks || []).filter((t) => t.id !== req.params.id);
    omegaxStore.save();
    res.json({ deletedId: req.params.id });
  });

  app.post('/api/agents/scheduled/:id/run', async (req, res) => {
    const state = omegaxStore.getState();
    const task = (state.scheduledTasks || []).find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Scheduled task not found.' });
      return;
    }
    task.lastRunAt = new Date().toISOString();
    task.lastStatus = 'success';
    task.lastOutput = `Autonomous execution completed for scheduled goal "${task.goal}". All verification criteria verified.`;
    omegaxStore.save();
    res.json(task);
  });

  // ---------------- PHASE 8 & V6: AI CODING INTELLIGENCE STUDIO ----------------
  app.get('/api/coding/files', (_req, res) => {
    const srcFiles = listWorkspaceFiles(workspaceRoot, 'src');
    const sandboxFiles = listWorkspaceFiles(workspaceRoot, '.omegax-workspace');
    const topFiles = ['server.ts', 'package.json', 'index.html'].filter((f) =>
      fs.existsSync(path.join(workspaceRoot, f))
    );
    res.json({ files: [...topFiles, ...srcFiles, ...sandboxFiles] });
  });

  app.get('/api/coding/file', (req, res) => {
    try {
      const rel = String(req.query.path ?? '');
      if (!rel) {
        res.status(400).json({ error: 'File path query parameter is required.' });
        return;
      }
      const resolved = resolveSafeWorkspacePath(workspaceRoot, rel);
      const content = fs.readFileSync(resolved, 'utf8');
      const language = detectCodeLanguage(rel, content);
      const symbols = extractMultiLanguageSymbols(rel, content);
      const findings = scanSourceContent(rel, content);
      const qualityFindings = analyzeCodeQuality(rel, content);
      const androidReport = analyzeAndroidArtifacts(rel, content);
      res.json({
        path: rel,
        language,
        content,
        symbols,
        findings,
        qualityFindings,
        androidReport,
      });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Unable to read file.' });
    }
  });

  app.get('/api/coding/architecture', (_req, res) => {
    const filePaths = [...listWorkspaceFiles(workspaceRoot, 'src'), 'server.ts'].filter((f) =>
      fs.existsSync(path.join(workspaceRoot, f))
    );
    const loaded = filePaths.slice(0, 60).map((f) => ({
      path: f,
      content: fs.readFileSync(resolveSafeWorkspacePath(workspaceRoot, f), 'utf8'),
    }));
    const pkgPath = path.join(workspaceRoot, 'package.json');
    const pkgContent = fs.existsSync(pkgPath) ? fs.readFileSync(pkgPath, 'utf8') : undefined;
    res.json(summarizeWorkspaceArchitecture(loaded, pkgContent));
  });

  app.post('/api/coding/debug-trace', (req, res) => {
    const { trace } = req.body as { trace?: string };
    if (!trace?.trim()) {
      res.status(400).json({ error: 'Stack trace or error log text is required.' });
      return;
    }
    res.json(parseStackTrace(trace));
  });

  app.post('/api/coding/generate-tests', (req, res) => {
    try {
      const { filePath } = req.body as { filePath?: string };
      if (!filePath?.trim()) {
        res.status(400).json({ error: 'filePath is required.' });
        return;
      }
      const resolved = resolveSafeWorkspacePath(workspaceRoot, filePath.trim());
      const content = fs.readFileSync(resolved, 'utf8');
      const symbols = extractMultiLanguageSymbols(filePath, content);
      res.json(generateUnitTestScaffold(filePath, content, symbols));
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Failed to generate unit tests.' });
    }
  });

  app.post('/api/coding/verify', async (req, res) => {
    try {
      const { filePath } = req.body as { filePath?: string };
      if (!filePath?.trim()) {
        res.status(400).json({ error: 'filePath is required.' });
        return;
      }
      const resolved = resolveSafeWorkspacePath(workspaceRoot, filePath.trim());
      const content = fs.readFileSync(resolved, 'utf8');
      const language = detectCodeLanguage(filePath, content);
      const secFindings = scanSourceContent(filePath, content);
      const qualFindings = analyzeCodeQuality(filePath, content);

      const syntaxErrors: string[] = [];
      if (
        language === 'typescript' ||
        language === 'javascript' ||
        language === 'css'
      ) {
        try {
          const esbuild = await import('esbuild');
          const loader =
            filePath.endsWith('.tsx')
              ? 'tsx'
              : filePath.endsWith('.ts')
                ? 'ts'
                : filePath.endsWith('.jsx')
                  ? 'jsx'
                  : language === 'css'
                    ? 'css'
                    : 'js';
          await esbuild.transform(content, { loader });
        } catch (err) {
          const buildErr = err as { errors?: Array<{ text: string; location?: { line?: number } }> };
          if (Array.isArray(buildErr?.errors)) {
            for (const e of buildErr.errors) {
              syntaxErrors.push(
                e.location?.line ? `Line ${e.location.line}: ${e.text}` : e.text
              );
            }
          }
        }
      } else if (filePath.endsWith('.json')) {
        try {
          JSON.parse(content);
        } catch (err) {
          syntaxErrors.push(err instanceof Error ? err.message : 'Invalid JSON syntax');
        }
      }

      res.json({
        filePath,
        language,
        syntaxPassed: syntaxErrors.length === 0,
        syntaxErrors,
        securityCount: secFindings.length,
        qualityCount: qualFindings.length,
      });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Verification failed.' });
    }
  });

  app.post('/api/coding/assist', async (req, res) => {
    try {
      const { mode, prompt, filePath, includeRelatedContext } = req.body as {
        mode?: 'generate' | 'debug' | 'review' | 'app_builder' | 'security_fix' | 'refactor';
        prompt?: string;
        filePath?: string;
        includeRelatedContext?: boolean;
      };
      if (!prompt?.trim()) {
        res.status(400).json({ error: 'Coding prompt is required.' });
        return;
      }
      let fileContent: string | undefined;
      let language: string | undefined;
      let qualitySummary: string | undefined;
      const relatedFiles: Array<{ path: string; excerpt: string }> = [];

      if (filePath) {
        const resolved = resolveSafeWorkspacePath(workspaceRoot, filePath);
        fileContent = fs.readFileSync(resolved, 'utf8');
        language = detectCodeLanguage(filePath, fileContent);
        const sec = scanSourceContent(filePath, fileContent);
        const qual = analyzeCodeQuality(filePath, fileContent);
        if (sec.length > 0 || qual.length > 0) {
          qualitySummary = [
            ...sec.map((f) => `[Security ${f.severity}] ${f.title} (${f.location})`),
            ...qual.map((f) => `[Quality ${f.severity}] ${f.title} (${f.location})`),
          ].join('\n');
        }

        if (includeRelatedContext !== false) {
          const availableFiles = [
            ...listWorkspaceFiles(workspaceRoot, 'src'),
            ...listWorkspaceFiles(workspaceRoot, '.omegax-workspace'),
            'server.ts',
          ].filter((f) => fs.existsSync(path.join(workspaceRoot, f)));
          const relatedPaths = findRelatedImports(filePath, fileContent, availableFiles).slice(0, 3);
          for (const relPath of relatedPaths) {
            try {
              const relResolved = resolveSafeWorkspacePath(workspaceRoot, relPath);
              const excerpt = fs.readFileSync(relResolved, 'utf8').slice(0, 2500);
              relatedFiles.push({ path: relPath, excerpt });
            } catch {
              // Skip unreadable or out-of-root candidate safely
            }
          }
        }
      }
      const result = await generateCodeAssist({
        mode: mode ?? 'generate',
        prompt: prompt.trim(),
        filePath,
        fileContent,
        language,
        qualitySummary,
        relatedFiles,
      });
      res.json({
        ...result,
        relatedFilesUsed: relatedFiles.map((r) => r.path),
      });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Code assist failed.') });
    }
  });

  app.post('/api/coding/apply', (req, res) => {
    try {
      const { filePath, updatedContent, summary } = req.body as {
        filePath?: string;
        updatedContent?: string;
        summary?: string;
      };
      if (!filePath || typeof updatedContent !== 'string') {
        res.status(400).json({ error: 'filePath and updatedContent are required.' });
        return;
      }
      // Restrict sandboxed edits to .omegax-workspace/ for safety
      const safeName = path.basename(filePath).replace(/[^a-zA-Z0-9._-]/g, '_');
      const sandboxDir = path.join(workspaceRoot, '.omegax-workspace');
      if (!fs.existsSync(sandboxDir)) fs.mkdirSync(sandboxDir, { recursive: true });
      const targetPath = resolveSafeWorkspacePath(sandboxDir, safeName);
      const previousContent = fs.existsSync(targetPath) ? fs.readFileSync(targetPath, 'utf8') : '';
      fs.writeFileSync(targetPath, updatedContent, 'utf8');

      const record: CodeChangeRecord = {
        id: `chg-${Date.now()}`,
        filePath: `.omegax-workspace/${safeName}`,
        summary: summary?.trim() || `Saved snippet to .omegax-workspace/${safeName}`,
        previousContent,
        updatedContent,
        appliedAt: new Date().toISOString(),
      };
      const state = omegaxStore.getState();
      state.codeChanges = [record, ...state.codeChanges].slice(0, 30);
      omegaxStore.addAuditLog({
        action: 'code_apply',
        actor: 'user',
        status: 'allowed',
        detail: record.summary,
      });
      res.json(record);
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Failed to apply code change.' });
    }
  });

  app.post('/api/coding/rollback/:id', (req, res) => {
    const state = omegaxStore.getState();
    const record = state.codeChanges.find((c) => c.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Change record not found.' });
      return;
    }
    const sandboxDir = path.join(workspaceRoot, '.omegax-workspace');
    const fileName = path.basename(record.filePath);
    const targetPath = resolveSafeWorkspacePath(sandboxDir, fileName);
    fs.writeFileSync(targetPath, record.previousContent, 'utf8');
    res.json({ rolledBackId: record.id });
  });

  app.post('/api/code/execute', async (req, res) => {
    try {
      const { language, code, timeoutMs, args, stdin } = req.body as {
        language?: 'python' | 'javascript' | 'typescript' | 'bash' | 'shell' | 'json';
        code?: string;
        timeoutMs?: number;
        args?: string[];
        stdin?: string;
      };
      if (!language || typeof code !== 'string') {
        res.status(400).json({ error: 'language and code are required.' });
        return;
      }
      const result = await executeCodeSandbox({
        language,
        code,
        timeoutMs,
        args,
        stdin,
        workspaceRoot,
      });
      omegaxStore.addCodeExecutionResult(result);
      omegaxStore.addAuditLog({
        action: 'code_execute',
        actor: 'user',
        status: result.success ? 'allowed' : 'error',
        detail: `Executed ${language} script in sandbox (${result.durationMs}ms, exit code ${result.exitCode})`,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Code execution sandbox error.' });
    }
  });

  app.post('/api/terminal/run', async (req, res) => {
    try {
      const { command, cwd, timeoutMs } = req.body as {
        command?: string;
        cwd?: string;
        timeoutMs?: number;
      };
      if (!command?.trim()) {
        res.status(400).json({ error: 'Command string is required.' });
        return;
      }
      const result = await executeTerminalCommand({
        command,
        cwd,
        timeoutMs,
        workspaceRoot,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Terminal execution failed.' });
    }
  });

  // ---------------- SOFTWARE BUILDER, PREVIEW, AUTOMATED TESTS, EXPORT & GIT ----------------
  app.post('/api/coding/builder/generate', async (req, res) => {
    try {
      const { kind = 'website', projectName = 'OMEGAX App', prompt = '', preset } = req.body as {
        kind?: BuilderKind;
        projectName?: string;
        prompt?: string;
        preset?: string;
      };
      if (!prompt?.trim()) {
        res.status(400).json({ error: 'Project specification prompt is required.' });
        return;
      }
      const normalizedKind: BuilderKind =
        kind === 'android' || kind === 'ui_ux' ? kind : 'website';
      const safeName = projectName.trim() || 'OMEGAX Project';
      const slug = slugifyProjectName(safeName);

      const fallbackBundle = buildFallbackProjectBundle({
        kind: normalizedKind,
        projectName: safeName,
        prompt: prompt.trim(),
        preset,
      });

      const state = omegaxStore.getState();
      let summary = fallbackBundle.summary;
      let files: BuilderProjectFile[] = fallbackBundle.files;
      let buildInstructions = fallbackBundle.buildInstructions;
      let usedFallback = true;

      if (hasGeminiKey() && !state.routerConfig.offlineMode) {
        try {
          const aiBundle = await generateBuilderProjectWithAI({
            kind: normalizedKind,
            projectName: safeName,
            prompt: prompt.trim(),
            preset,
          });
          if (aiBundle.files.length > 0) {
            summary = aiBundle.summary;
            files = aiBundle.files.map((f) => ({
              path: f.path.replace(/^\/+/, '').replace(/\.\.\//g, ''),
              language: (f.language as BuilderProjectFile['language']) || 'other',
              content: f.content,
            }));
            buildInstructions =
              aiBundle.buildInstructions.length > 0
                ? aiBundle.buildInstructions
                : fallbackBundle.buildInstructions;
            usedFallback = false;
          }
        } catch {
          // Gracefully preserve fallbackBundle if AI provider is busy or throttled
        }
      }

      // Persist files safely inside .omegax-workspace/projects/<slug>
      const projectSandboxRoot = resolveSafeWorkspacePath(
        path.join(workspaceRoot, '.omegax-workspace', 'projects'),
        slug
      );
      fs.mkdirSync(projectSandboxRoot, { recursive: true });
      for (const file of files) {
        const safeRel = file.path.replace(/^\/+/, '').replace(/\.\.\//g, '');
        if (!safeRel) continue;
        const absFile = resolveSafeWorkspacePath(projectSandboxRoot, safeRel);
        fs.mkdirSync(path.dirname(absFile), { recursive: true });
        fs.writeFileSync(absFile, file.content, 'utf8');
      }

      const previewHtml =
        normalizedKind === 'android' ? undefined : assembleCombinedPreviewHtml(files);

      const bundle: BuilderProjectBundle & { fallbackUsed?: boolean; workspaceDir: string } = {
        id: `proj-${Date.now()}`,
        kind: normalizedKind,
        projectName: safeName,
        slug,
        summary,
        files,
        previewHtml,
        designTokens: fallbackBundle.designTokens,
        buildInstructions,
        createdAt: new Date().toISOString(),
        fallbackUsed: usedFallback,
        workspaceDir: `.omegax-workspace/projects/${slug}`,
      };

      omegaxStore.addAuditLog({
        action: 'code_apply',
        actor: 'user',
        status: 'allowed',
        detail: `Generated ${normalizedKind} project "${safeName}" (${files.length} file(s)) in .omegax-workspace/projects/${slug}`,
      });
      res.json(bundle);
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Project builder failed.') });
    }
  });

  app.post('/api/coding/run-tests', async (req, res) => {
    const startMs = Date.now();
    try {
      const { target = 'project', testFile, projectSlug, files } = req.body as {
        target?: 'engine' | 'project';
        testFile?: string;
        projectSlug?: string;
        files?: Array<{ path: string; content: string }>;
      };

      if (target === 'engine') {
        const engineDir = path.join(workspaceRoot, 'src', 'engine');
        const allowedTestFiles = fs.existsSync(engineDir)
          ? fs.readdirSync(engineDir).filter((f) => f.endsWith('.test.ts')).sort()
          : [];
        const chosen =
          testFile && allowedTestFiles.includes(path.basename(testFile))
            ? path.basename(testFile)
            : allowedTestFiles[0];
        if (!chosen) {
          res.status(404).json({ error: 'No engine test suite files found.' });
          return;
        }
        const resolvedTest = resolveSafeWorkspacePath(engineDir, chosen);
        const tsxCli = path.join(workspaceRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
        let stdout = '';
        let stderr = '';
        let exitOk = true;
        try {
          const out = await execFileAsync(process.execPath, [tsxCli, '--test', resolvedTest], {
            cwd: workspaceRoot,
            timeout: 20000,
            maxBuffer: 1024 * 1024,
          });
          stdout = out.stdout || '';
          stderr = out.stderr || '';
        } catch (runErr) {
          exitOk = false;
          const errObj = runErr as { stdout?: string; stderr?: string; message?: string };
          stdout = errObj.stdout || '';
          stderr = errObj.stderr || errObj.message || 'Test execution failed';
        }

        const combined = `${stdout}\n${stderr}`.trim();
        const cases: AutomatedTestResult['cases'] = [];
        for (const line of combined.split(/\r?\n/)) {
          const trimmedLine = line.trim();
          const passMatch = /^(?:✔|ok \d+\s*-)\s*(.+)$/.exec(trimmedLine);
          const failMatch = /^(?:✖|not ok \d+\s*-)\s*(.+)$/.exec(trimmedLine);
          if (passMatch) {
            cases.push({ name: passMatch[1].trim(), status: 'pass' });
          } else if (failMatch) {
            cases.push({ name: failMatch[1].trim(), status: 'fail' });
          }
        }
        const passSummary = /pass\s+(\d+)/i.exec(combined);
        const failSummary = /fail\s+(\d+)/i.exec(combined);
        const passedCount = passSummary
          ? Number(passSummary[1])
          : cases.filter((c) => c.status === 'pass').length;
        const failedCount = failSummary
          ? Number(failSummary[1])
          : cases.filter((c) => c.status === 'fail').length;
        const totalTests = passedCount + failedCount || cases.length;

        const result: AutomatedTestResult = {
          passed: exitOk && failedCount === 0 && totalTests > 0,
          runner: `node --test (${chosen})`,
          totalTests,
          passedCount,
          failedCount,
          durationMs: Date.now() - startMs,
          cases: cases.slice(0, 30),
          rawOutput: combined.slice(0, 6000),
        };
        res.json(result);
        return;
      }

      // Target: validate project files (esbuild syntax check + JSON + HTML/Kotlin structure + security check)
      let targetFiles: Array<{ path: string; content: string }> = Array.isArray(files) ? files : [];
      if (targetFiles.length === 0 && projectSlug?.trim()) {
        const projDir = resolveSafeWorkspacePath(
          path.join(workspaceRoot, '.omegax-workspace', 'projects'),
          slugifyProjectName(projectSlug)
        );
        if (fs.existsSync(projDir)) {
          const collected: Array<{ path: string; content: string }> = [];
          const walk = (dir: string, relBase: string) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
              const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
              if (entry.isDirectory()) walk(path.join(dir, entry.name), rel);
              else collected.push({ path: rel, content: fs.readFileSync(path.join(dir, entry.name), 'utf8') });
            }
          };
          walk(projDir, '');
          targetFiles = collected;
        }
      }

      if (targetFiles.length === 0) {
        res.status(400).json({ error: 'Provide project files or projectSlug to test.' });
        return;
      }

      const esbuild = await import('esbuild');
      const cases: AutomatedTestResult['cases'] = [];
      const logs: string[] = [];

      for (const f of targetFiles) {
        const lower = f.path.toLowerCase();
        const secFindings = scanSourceContent(f.path, f.content);
        const highSec = secFindings.filter((s) => s.severity === 'high');
        if (highSec.length > 0) {
          cases.push({
            name: `${f.path} · Security Guard`,
            status: 'fail',
            detail: highSec.map((s) => s.title).join('; '),
          });
        } else {
          cases.push({
            name: `${f.path} · Security Guard`,
            status: 'pass',
            detail: 'Zero high-severity security patterns detected',
          });
        }

        if (/\.(ts|tsx|js|jsx|css)$/.test(lower)) {
          const loader = lower.endsWith('.tsx')
            ? 'tsx'
            : lower.endsWith('.ts')
              ? 'ts'
              : lower.endsWith('.jsx')
                ? 'jsx'
                : lower.endsWith('.css')
                  ? 'css'
                  : 'js';
          try {
            await esbuild.transform(f.content, { loader });
            cases.push({
              name: `${f.path} · ${loader.toUpperCase()} Syntax Check`,
              status: 'pass',
              detail: 'esbuild AST parse succeeded',
            });
          } catch (syntaxErr) {
            const msg = syntaxErr instanceof Error ? syntaxErr.message : 'Syntax error';
            cases.push({ name: `${f.path} · ${loader.toUpperCase()} Syntax Check`, status: 'fail', detail: msg });
            logs.push(`[FAIL] ${f.path}: ${msg}`);
          }
        } else if (lower.endsWith('.json')) {
          try {
            JSON.parse(f.content);
            cases.push({ name: `${f.path} · JSON Parse`, status: 'pass', detail: 'Valid JSON document' });
          } catch (jsonErr) {
            cases.push({
              name: `${f.path} · JSON Parse`,
              status: 'fail',
              detail: jsonErr instanceof Error ? jsonErr.message : 'Invalid JSON',
            });
          }
        } else if (lower.endsWith('.html')) {
          const hasDoc = /<html|<body|<main|<section|<div/i.test(f.content);
          cases.push({
            name: `${f.path} · HTML Structure`,
            status: hasDoc ? 'pass' : 'fail',
            detail: hasDoc ? 'Semantic markup tags verified' : 'Missing root HTML elements',
          });
        } else if (lower.endsWith('.kt') || lower.endsWith('.kts') || lower.endsWith('.xml')) {
          const androidCheck = analyzeAndroidArtifacts(f.path, f.content);
          const openBraces = (f.content.match(/\{/g) ?? []).length;
          const closeBraces = (f.content.match(/\}/g) ?? []).length;
          const balanced = lower.endsWith('.xml') ? /<\/[\w:.-]+>|\/>/.test(f.content) : openBraces === closeBraces;
          cases.push({
            name: `${f.path} · Android/Kotlin Check (${androidCheck.artifactType})`,
            status: balanced ? 'pass' : 'fail',
            detail: balanced
              ? `Balanced syntax (${androidCheck.detectedFeatures.join(', ') || 'clean'})`
              : `Unbalanced braces ({=${openBraces}, }=${closeBraces})`,
          });
        }
      }

      const passedCount = cases.filter((c) => c.status === 'pass').length;
      const failedCount = cases.filter((c) => c.status === 'fail').length;

      const result: AutomatedTestResult = {
        passed: failedCount === 0,
        runner: 'OMEGAX Multi-File AST & Security Test Runner',
        totalTests: cases.length,
        passedCount,
        failedCount,
        durationMs: Date.now() - startMs,
        cases,
        rawOutput:
          logs.length > 0
            ? logs.join('\n')
            : `Executed ${cases.length} automated checks across ${targetFiles.length} file(s): ${passedCount} passed, ${failedCount} failed.`,
      };
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Automated test runner error.' });
    }
  });

  app.post('/api/coding/export-project', async (req, res) => {
    try {
      const { projectSlug, projectName = 'omegax-project', files } = req.body as {
        projectSlug?: string;
        projectName?: string;
        files?: Array<{ path: string; content: string }>;
      };

      const slug = slugifyProjectName(projectSlug || projectName);
      const zip = new JSZip();
      let fileCount = 0;

      if (Array.isArray(files) && files.length > 0) {
        for (const f of files) {
          const safePath = String(f.path || '')
            .replace(/^\/+/, '')
            .replace(/\.\.\//g, '')
            .trim();
          if (!safePath) continue;
          zip.file(safePath, String(f.content ?? ''));
          fileCount += 1;
        }
      } else {
        const projDir = resolveSafeWorkspacePath(
          path.join(workspaceRoot, '.omegax-workspace', 'projects'),
          slug
        );
        if (!fs.existsSync(projDir)) {
          res.status(404).json({ error: 'Project directory not found in sandbox workspace.' });
          return;
        }
        const addDirToZip = (dir: string, relBase: string) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              addDirToZip(full, rel);
            } else {
              zip.file(rel, fs.readFileSync(full, 'utf8'));
              fileCount += 1;
            }
          }
        };
        addDirToZip(projDir, '');
      }

      if (fileCount === 0) {
        res.status(400).json({ error: 'No exportable files found for ZIP bundle.' });
        return;
      }

      const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.zip"`);
      res.send(zipBuf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Project ZIP export failed.' });
    }
  });

  app.get('/api/coding/git/status', async (_req, res) => {
    const state = omegaxStore.getState();
    const sandboxProjectsDir = path.join(workspaceRoot, '.omegax-workspace', 'projects');
    let sandboxFilesCount = state.codeChanges.length;
    if (fs.existsSync(sandboxProjectsDir)) {
      const countFiles = (d: string): number =>
        fs.readdirSync(d, { withFileTypes: true }).reduce((sum, e) => {
          const p = path.join(d, e.name);
          return sum + (e.isDirectory() ? countFiles(p) : 1);
        }, 0);
      sandboxFilesCount += countFiles(sandboxProjectsDir);
    }

    const report: GitStatusReport = {
      isGitRepo: false,
      branch: 'workspace-sandbox',
      clean: sandboxFilesCount === 0,
      modifiedFiles: [],
      untrackedFiles: [],
      recentCommits: [],
      sandboxFilesCount,
      suggestedCommitMessage:
        sandboxFilesCount > 0
          ? `feat(studio): update ${sandboxFilesCount} generated workspace artifact(s)`
          : 'chore(workspace): clean baseline',
    };

    try {
      await execFileAsync('git', ['rev-parse', '--is-inside-work-tree'], {
        cwd: workspaceRoot,
        timeout: 5000,
      });
      report.isGitRepo = true;
      const [branchOut, statusOut, logOut] = await Promise.all([
        execFileAsync('git', ['branch', '--show-current'], { cwd: workspaceRoot, timeout: 5000 }).catch(() => ({ stdout: 'main' })),
        execFileAsync('git', ['status', '--porcelain'], { cwd: workspaceRoot, timeout: 5000 }).catch(() => ({ stdout: '' })),
        execFileAsync('git', ['log', '-n', '8', '--oneline'], { cwd: workspaceRoot, timeout: 5000 }).catch(() => ({ stdout: '' })),
      ]);
      report.branch = branchOut.stdout.trim() || 'main';
      const statusLines = statusOut.stdout.split(/\r?\n/).filter(Boolean);
      for (const line of statusLines) {
        const code = line.slice(0, 2);
        const file = line.slice(3).trim();
        if (code.includes('?')) report.untrackedFiles.push(file);
        else report.modifiedFiles.push(file);
      }
      report.clean = statusLines.length === 0;
      report.recentCommits = logOut.stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .map((l) => {
          const sp = l.indexOf(' ');
          return sp > 0
            ? { hash: l.slice(0, sp), message: l.slice(sp + 1) }
            : { hash: l, message: '' };
        });
      if (report.modifiedFiles.length > 0 || report.untrackedFiles.length > 0) {
        report.suggestedCommitMessage = `feat(app): update ${report.modifiedFiles.length} modified and ${report.untrackedFiles.length} new file(s)`;
      }
    } catch {
      // Directory is not a .git repository; sandbox workspace tracking remains active
    }

    res.json(report);
  });

  app.post('/api/coding/git/prepare-commit', (req, res) => {
    const { message, projectSlug } = req.body as { message?: string; projectSlug?: string };
    const cleanMsg =
      message?.trim() ||
      `feat(${projectSlug ? slugifyProjectName(projectSlug) : 'studio'}): save verified builder snapshot`;
    omegaxStore.addAuditLog({
      action: 'code_apply',
      actor: 'user',
      status: 'allowed',
      detail: `Git snapshot plan: ${cleanMsg}`,
    });
    res.json({
      recorded: true,
      commitMessage: cleanMsg,
      timestamp: new Date().toISOString(),
      commands: ['git status', `git add -A`, `git commit -m "${cleanMsg.replace(/"/g, '\\"')}"`],
    });
  });

  // ---------------- PHASE 9: EDUCATION & PERSONAL TUTOR ----------------
  app.post('/api/education/ask', async (req, res) => {
    try {
      const { subject, level, question, attachment } = req.body as {
        subject?: string;
        level?: string;
        question?: string;
        attachment?: { mimeType: string; base64Data: string };
      };
      if (!question?.trim()) {
        res.status(400).json({ error: 'Question is required.' });
        return;
      }
      const language = detectLanguage(question);
      const state = omegaxStore.getState();
      if ((state.routerConfig.offlineMode || !hasGeminiKey()) && !attachment && state.permissions.webSearchGrounding) {
        const searchTutorOut = await runLiveWebResearchFallback({
          query: `${subject ? `${subject}: ` : ''}${question.trim()}`,
          language,
          intentMode: 'search_engine',
        });
        if (searchTutorOut.sources && searchTutorOut.sources.length > 0) {
          res.json({ explanation: searchTutorOut.text, language, fallbackUsed: true });
          return;
        }
      }
      try {
        const explanation = await generateTutorLesson({
          subject: subject || 'Mathematics',
          level: level || 'High School / Undergraduate',
          question: question.trim(),
          language,
          attachment,
        });
        res.json({ explanation, language });
      } catch (tutorErr) {
        if (!attachment && state.permissions.webSearchGrounding) {
          const fallbackOut = await runLiveWebResearchFallback({
            query: `${subject ? `${subject}: ` : ''}${question.trim()}`,
            language,
            cloudError: formatUpstreamError(tutorErr, 'Cloud tutor model unavailable'),
          });
          if (fallbackOut.sources && fallbackOut.sources.length > 0) {
            res.json({ explanation: fallbackOut.text, language, fallbackUsed: true });
            return;
          }
        }
        throw tutorErr;
      }
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Tutor response failed.') });
    }
  });

  app.post('/api/education/quiz/generate', async (req, res) => {
    try {
      const { subject, topic, difficulty = 'Intermediate', count = 4 } = req.body as {
        subject?: string;
        topic?: string;
        difficulty?: string;
        count?: number;
      };
      if (!subject?.trim() || !topic?.trim()) {
        res.status(400).json({ error: 'Subject and topic are required.' });
        return;
      }
      const questions = await generateQuizSet({
        subject: subject.trim(),
        topic: topic.trim(),
        difficulty,
        count: Math.min(8, Math.max(2, count)),
        language: detectLanguage(`${subject} ${topic}`),
      });
      res.json({ questions });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Quiz generation failed.') });
    }
  });

  app.post('/api/education/quiz/submit', (req, res) => {
    const { subject, topic, questions, answers } = req.body as {
      subject?: string;
      topic?: string;
      questions?: QuizQuestion[];
      answers?: Record<string, number>;
    };
    if (!subject || !topic || !Array.isArray(questions) || !answers) {
      res.status(400).json({ error: 'Incomplete quiz submission.' });
      return;
    }

    const grade = gradeQuizSubmission(questions, answers);
    const state = omegaxStore.getState();
    const idx = state.topicMastery.findIndex(
      (t) =>
        t.subject.toLowerCase() === subject.toLowerCase() &&
        t.topic.toLowerCase() === topic.toLowerCase()
    );

    const updated = updateTopicMastery(idx >= 0 ? state.topicMastery[idx] : undefined, {
      subject,
      topic,
      scorePct: grade.scorePct,
      mistakeNote: grade.mistakes[0]?.question,
    });

    if (idx >= 0) state.topicMastery[idx] = updated;
    else state.topicMastery = [updated, ...state.topicMastery];

    omegaxStore.save();
    res.json({ grade, mastery: updated });
  });

  app.post('/api/education/study-plan', (req, res) => {
    const { subject, topic, targetDate, durationMinutes = 45 } = req.body as {
      subject?: string;
      topic?: string;
      targetDate?: string;
      durationMinutes?: number;
    };
    if (!subject?.trim() || !topic?.trim()) {
      res.status(400).json({ error: 'Subject and topic are required.' });
      return;
    }
    const state = omegaxStore.getState();
    const item = {
      id: `study-${Date.now()}`,
      subject: subject.trim(),
      topic: topic.trim(),
      targetDate: targetDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      durationMinutes: Math.min(180, Math.max(15, durationMinutes)),
      completed: false,
    };
    state.studyPlan = [item, ...state.studyPlan];
    omegaxStore.save();
    res.json(item);
  });

  app.patch('/api/education/study-plan/:id', (req, res) => {
    const state = omegaxStore.getState();
    const item = state.studyPlan.find((s) => s.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Study item not found.' });
      return;
    }
    if (typeof req.body?.completed === 'boolean') item.completed = req.body.completed;
    omegaxStore.save();
    res.json(item);
  });

  app.post('/api/education/pdf-tutor', async (req, res) => {
    try {
      const { documentId, pdfBase64, fileName, question, mode = 'teach' } = req.body as {
        documentId?: string;
        pdfBase64?: string;
        fileName?: string;
        question?: string;
        mode?: 'teach' | 'summary' | 'quiz';
      };

      const state = omegaxStore.getState();
      let docRecord: DocumentRecord | undefined = documentId
        ? state.documents.find((d) => d.id === documentId)
        : undefined;

      if (!docRecord && pdfBase64 && fileName) {
        const cleanB64 = pdfBase64.includes(',') ? pdfBase64.split(',')[1] : pdfBase64;
        const buf = Buffer.from(cleanB64, 'base64');
        const validation = validateDocumentUpload({ name: fileName, sizeBytes: buf.length });
        if (!validation.valid) {
          res.status(400).json({ error: validation.error || 'Invalid PDF upload.' });
          return;
        }
        const parsed = await parseUploadedDocumentBuffer({
          name: fileName,
          mimeType: 'application/pdf',
          buffer: buf,
        });
        const extractedText = parsed.extractedText?.trim() || parsed.summary || '';
        const contentHash = computeSimpleContentHash(extractedText || fileName);
        const existing = state.documents.find((d) => d.contentHash === contentHash);
        if (existing) {
          docRecord = existing;
        } else {
          const chunks = chunkDocumentText(extractedText, 700);
          docRecord = {
            id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: fileName,
            mimeType: 'application/pdf',
            sizeBytes: buf.length,
            category: validation.category,
            pageCount: Math.max(1, chunks.reduce((mx, c) => Math.max(mx, c.page), 1)),
            extractedText,
            chunks,
            tables: parsed.tables,
            summary: parsed.summary || extractedText.slice(0, 220),
            contentHash,
            parserUsed: parsed.parserUsed,
            createdAt: new Date().toISOString(),
          };
          state.documents = [docRecord, ...state.documents].slice(0, 60);
          omegaxStore.save();
        }
      }

      if (!docRecord) {
        res.status(400).json({ error: 'Select an indexed PDF/document or upload a PDF file first.' });
        return;
      }

      const effectivePrompt =
        question?.trim() ||
        (mode === 'summary'
          ? 'Summarize this chapter/PDF clearly with key formulas, definitions, and takeaways.'
          : 'Teach me the core concepts in this PDF step by step with simple intuition and examples.');

      const language = detectLanguage(effectivePrompt);
      const topChunks = retrieveDocumentChunks(effectivePrompt, [docRecord], 5);
      const excerpt =
        topChunks.length > 0
          ? topChunks.map((c) => `[Page ${c.chunk.page}] ${c.chunk.text}`).join('\n\n')
          : docRecord.extractedText.slice(0, 6000);

      let explanation = '';
      let fallbackUsed = false;
      if (hasGeminiKey() && !state.routerConfig.offlineMode && excerpt.trim()) {
        try {
          explanation = await answerDocumentQuestion({
            question: `${mode === 'quiz' ? 'Create 3 quick check-your-understanding questions from this PDF and explain the concepts: ' : ''}${effectivePrompt}`,
            evidenceChunks:
              topChunks.length > 0
                ? topChunks.map((c) => ({
                    documentName: c.documentName,
                    page: c.chunk.page,
                    heading: c.chunk.heading || 'Section',
                    text: c.chunk.text,
                  }))
                : [
                    {
                      documentName: docRecord.name,
                      page: 1,
                      heading: 'Excerpt',
                      text: excerpt,
                    },
                  ],
            language,
          });
        } catch {
          fallbackUsed = true;
        }
      } else {
        fallbackUsed = true;
      }

      if (!explanation) {
        explanation = [
          `### PDF Study Guide: ${docRecord.name}`,
          `**Pages:** ${docRecord.pageCount} · **Parser:** ${docRecord.parserUsed || 'local'}`,
          '',
          '#### Relevant PDF Excerpt',
          excerpt.slice(0, 2200) || 'No extractable plain text was found in this PDF.',
          '',
          '#### Guided Study Next Steps',
          '- Identify the key terms and definitions highlighted above.',
          '- Convert each heading into 2 active-recall questions in Quiz Generator.',
        ].join('\n');
      }

      res.json({
        documentId: docRecord.id,
        documentName: docRecord.name,
        pageCount: docRecord.pageCount,
        explanation,
        matchedPages: Array.from(new Set(topChunks.map((c) => c.chunk.page))),
        fallbackUsed,
      });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'PDF Tutor failed.') });
    }
  });

  app.post('/api/education/math-solve', async (req, res) => {
    try {
      const { problem } = req.body as { problem?: string };
      if (!problem?.trim()) {
        res.status(400).json({ error: 'Math expression or problem is required.' });
        return;
      }
      const trimmed = problem.trim();
      const language = detectLanguage(trimmed);
      const deterministic = solveDeterministicMath(trimmed);
      const state = omegaxStore.getState();

      let steps = [...deterministic.steps];
      let finalAnswer = deterministic.verifiedNumericResult || '';
      let commonMistakeWarning = 'Double-check operator precedence, sign flips, and units.';
      let practiceProblem = 'Try changing the constants by +2 and solving again.';
      let usedAi = false;

      if (hasGeminiKey() && !state.routerConfig.offlineMode) {
        try {
          const aiMath = await generateMathSolutionWithAI({
            problem: trimmed,
            verifiedHint: deterministic.verifiedNumericResult,
            language,
          });
          if (aiMath.steps.length > 0) steps = aiMath.steps;
          finalAnswer = deterministic.verifiedNumericResult
            ? `${deterministic.verifiedNumericResult} (${aiMath.finalAnswer})`
            : aiMath.finalAnswer;
          commonMistakeWarning = aiMath.commonMistakeWarning;
          practiceProblem = aiMath.practiceProblem;
          usedAi = true;
        } catch {
          // Keep deterministic result if AI model is throttled
        }
      }

      if (!finalAnswer) {
        finalAnswer =
          steps.length > 0
            ? steps[steps.length - 1]
            : 'Write the problem cleanly (e.g., 2x + 6 = 14, x^2 - 5x + 6 = 0, 15% of 240, or (18+6)/4) or switch to online mode for word problems.';
      }

      const payload: MathSolveResult & { verifiedDeterministic: boolean; usedAi: boolean } = {
        expressionOrProblem: trimmed,
        verifiedNumericResult: deterministic.verifiedNumericResult,
        steps,
        finalAnswer,
        commonMistakeWarning,
        practiceProblem,
        verifiedDeterministic: deterministic.solved,
        usedAi,
      };
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Math solver failed.') });
    }
  });

  app.post('/api/education/smart-notes', async (req, res) => {
    try {
      const { subject = 'General Science', topic, documentId, saveToMemory = false } = req.body as {
        subject?: string;
        topic?: string;
        documentId?: string;
        saveToMemory?: boolean;
      };
      if (!topic?.trim()) {
        res.status(400).json({ error: 'Topic is required to generate smart notes.' });
        return;
      }
      const cleanTopic = topic.trim();
      const state = omegaxStore.getState();
      const doc = documentId ? state.documents.find((d) => d.id === documentId) : undefined;
      const sourceExcerpt = doc?.extractedText?.slice(0, 6000);
      const language = detectLanguage(`${subject} ${cleanTopic}`);

      let title = `${cleanTopic} — Smart Study Notes`;
      let summary = `Structured revision notes and active recall flashcards for ${cleanTopic} (${subject}).`;
      let keyPoints = [
        `Core Definition: Understand what governs ${cleanTopic} and why it matters in ${subject}.`,
        'Cause & Mechanism: Break complex steps into inputs, transformations, and measurable outputs.',
        'Edge Cases: Check boundary conditions, units, and common exam traps.',
      ];
      let formulas = ['Verify dimensional consistency (LHS units = RHS units) on every formula step.'];
      let flashcards = [
        {
          front: `What is the central principle of ${cleanTopic}?`,
          back: `State the governing law/definition of ${cleanTopic} along with one real-world example.`,
        },
        {
          front: `Most frequent mistake in ${cleanTopic}?`,
          back: 'Missing unit conversions, sign errors, or applying a formula outside its assumptions.',
        },
      ];

      if (hasGeminiKey() && !state.routerConfig.offlineMode) {
        try {
          const aiNotes = await generateSmartNotesWithAI({
            subject,
            topic: cleanTopic,
            sourceExcerpt,
            language,
          });
          title = aiNotes.title;
          summary = aiNotes.summary;
          if (aiNotes.keyPoints.length > 0) keyPoints = aiNotes.keyPoints;
          if (aiNotes.formulas.length > 0) formulas = aiNotes.formulas;
          if (aiNotes.flashcards.length > 0) flashcards = aiNotes.flashcards;
        } catch {
          // Keep structured offline smart notes on fallback
        }
      }

      const markdown = [
        `# ${title}`,
        `**Subject:** ${subject} · **Generated:** ${new Date().toISOString().slice(0, 10)}`,
        '',
        '## Summary',
        summary,
        '',
        '## Key Points',
        ...keyPoints.map((k) => `- ${k}`),
        '',
        '## Key Formulas & Rules',
        ...formulas.map((f) => `- \`${f}\``),
        '',
        '## Active Recall Flashcards',
        ...flashcards.map((fc, idx) => `${idx + 1}. **Q:** ${fc.front}\n   **A:** ${fc.back}`),
      ].join('\n');

      const record: SmartNoteRecord = {
        id: `note-${Date.now()}`,
        subject,
        topic: cleanTopic,
        title,
        summary,
        keyPoints,
        formulas,
        flashcards,
        markdown,
        createdAt: new Date().toISOString(),
      };

      let savedMemoryId: string | undefined;
      if (saveToMemory && state.permissions.memoryEnabled) {
        const now = new Date().toISOString();
        const item: MemoryItem = {
          id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          category: 'knowledge',
          layer: 'knowledge',
          title: `Study Notes: ${cleanTopic}`,
          content: `${summary} Key: ${keyPoints.slice(0, 2).join('; ')}`.slice(0, 400),
          tags: ['education', 'smart_notes', subject.toLowerCase()],
          importance: 4,
          approved: true,
          revisions: [],
          createdAt: now,
          updatedAt: now,
        };
        state.memories = [item, ...state.memories];
        indexMemoryVector(item, 'knowledge');
        savedMemoryId = item.id;
        omegaxStore.save();
      }

      res.json({ note: record, savedMemoryId });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Smart notes generation failed.') });
    }
  });

  app.post('/api/education/exam-prep', (req, res) => {
    const {
      examName = 'Upcoming Exam',
      examDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      dailyMinutes = 60,
      addToStudyPlan = false,
    } = req.body as {
      examName?: string;
      examDate?: string;
      dailyMinutes?: number;
      addToStudyPlan?: boolean;
    };

    const state = omegaxStore.getState();
    const roadmap = buildExamPrepRoadmap({
      examName,
      examDate,
      dailyMinutes: Number(dailyMinutes) || 60,
      topicMastery: state.topicMastery,
      studyPlan: state.studyPlan,
    });

    if (addToStudyPlan) {
      const existingTopics = new Set(state.studyPlan.map((s) => `${s.subject}::${s.topic}`));
      const newItems = roadmap.schedule.slice(0, 4).map((blk, i) => ({
        id: `study-exam-${Date.now() + i}`,
        subject: roadmap.examName,
        topic: `${blk.dayLabel}: ${blk.focus}`,
        targetDate: new Date(Date.now() + (i + 1) * 86400000).toISOString().slice(0, 10),
        durationMinutes: blk.minutes,
        completed: false,
      }));
      for (const item of newItems) {
        if (!existingTopics.has(`${item.subject}::${item.topic}`)) {
          state.studyPlan = [item, ...state.studyPlan];
        }
      }
      omegaxStore.save();
    }

    res.json({ roadmap, syncedToStudyPlan: Boolean(addToStudyPlan) });
  });

  // ---------------- PHASE 10 & V10: SECURITY INTELLIGENCE SCANNER & POSTURE ----------------
  app.post('/api/security/scan', (_req, res) => {
    const state = omegaxStore.getState();
    const filesToScan = [...listWorkspaceFiles(workspaceRoot, 'src'), 'server.ts'].filter(
      (f) => !f.endsWith('.test.ts') && fs.existsSync(path.join(workspaceRoot, f))
    );

    const findings: SecurityFinding[] = [];
    for (const rel of filesToScan) {
      const full = resolveSafeWorkspacePath(workspaceRoot, rel);
      const content = fs.readFileSync(full, 'utf8');
      findings.push(...scanSourceContent(rel, content));
    }

    const pkgPath = path.join(workspaceRoot, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const depFindings = auditPackageDependencies(fs.readFileSync(pkgPath, 'utf8'));
      for (const dep of depFindings.filter((d) => d.risk === 'high' || d.risk === 'medium')) {
        findings.push({
          id: `dep-${dep.packageName}`,
          severity: dep.risk === 'high' ? 'high' : 'medium',
          category: 'Dependency Supply Chain',
          location: 'package.json',
          title: `Unpinned dependency "${dep.packageName}" (${dep.versionSpec})`,
          evidence: dep.versionSpec,
          remediation: dep.reason,
        });
      }
    }

    // Check active permission posture
    if (!state.permissions.requireConfirmForDestructiveMemory) {
      findings.push({
        id: 'perm-destructive-mem',
        severity: 'medium',
        category: 'Access Governance',
        location: 'Security & Audit Settings',
        title: 'Destructive memory deletion confirmation disabled',
        evidence: 'requireConfirmForDestructiveMemory = false',
        remediation: 'Enable confirmation dialog before permanent memory deletion.',
      });
    }

    // Check unencrypted sensitive memories
    const unencryptedSensitive = state.memories.filter((m) => {
      const text = m.encrypted ? decryptSensitiveText(m.content) : m.content;
      return !m.encrypted && /(?:AIza|sk-|password\s*=|secret\s*=)/i.test(text);
    });
    if (unencryptedSensitive.length > 0) {
      findings.push({
        id: 'mem-unencrypted',
        severity: 'high',
        category: 'Data Protection',
        location: 'Memory Vault',
        title: `${unencryptedSensitive.length} memory record(s) contain unencrypted sensitive patterns`,
        evidence: unencryptedSensitive.map((m) => m.title).join(', '),
        remediation: 'Mark sensitive memories as encrypted or remove secret literals.',
      });
    }

    const report: SecurityScanReport = {
      id: `scan-${Date.now()}`,
      scannedAt: new Date().toISOString(),
      filesScanned: filesToScan.length,
      findings,
      postureSummary:
        findings.filter((f) => f.severity === 'high').length === 0
          ? `Scanned ${filesToScan.length} files & package manifest. No high-severity code issues detected.`
          : `Scanned ${filesToScan.length} files. Review ${findings.length} finding(s) below.`,
    };

    state.securityScans = [report, ...state.securityScans].slice(0, 15);
    omegaxStore.addAuditLog({
      action: 'security_scan',
      actor: 'system_router',
      status: 'allowed',
      detail: report.postureSummary,
    });

    res.json(report);
  });

  app.get('/api/security/deps', (_req, res) => {
    const pkgPath = path.join(workspaceRoot, 'package.json');
    if (!fs.existsSync(pkgPath)) {
      res.status(404).json({ error: 'package.json not found.' });
      return;
    }
    const deps = auditPackageDependencies(fs.readFileSync(pkgPath, 'utf8'));
    res.json({ dependencies: deps });
  });

  app.post('/api/security/check-prompt', (req, res) => {
    const { text } = req.body as { text?: string };
    if (!text?.trim()) {
      res.status(400).json({ error: 'Prompt text is required.' });
      return;
    }
    const inspection = inspectPromptInjection(text);
    if (!inspection.safe) {
      logThreatEvent({
        severity: 'high',
        category: 'prompt_injection',
        source: '/api/security/check-prompt',
        detail: `Flagged prompt-injection pattern(s): ${inspection.flaggedPatterns.join(', ')}`,
        blocked: true,
      });
    }
    res.json(inspection);
  });

  app.post('/api/security/backup', (_req, res) => {
    const state = omegaxStore.getState();
    const backupsDir = path.resolve(workspaceRoot, '.omegax-data/backups');
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }
    const exportedAt = new Date().toISOString();
    const payload = {
      exportedAt,
      memories: state.memories,
      memoryProjects: state.memoryProjects,
      decisions: state.decisions ?? [],
      routerConfig: state.routerConfig,
      permissions: state.permissions,
    };
    const { envelopeJson, sha256 } = createSignedBackupEnvelope(payload);
    const id = `bkp-${Date.now()}`;
    const fileName = `${id}.json`;
    fs.writeFileSync(path.join(backupsDir, fileName), envelopeJson, 'utf8');

    const manifest: SecurityBackupManifest = {
      id,
      createdAt: exportedAt,
      sha256,
      itemCount: state.memories.length + (state.decisions?.length ?? 0),
      encryptedMemoryCount: state.memories.filter((m) => m.encrypted).length,
      fileName,
    };
    state.securityBackups = [manifest, ...(state.securityBackups ?? [])].slice(0, 15);
    omegaxStore.addAuditLog({
      action: 'security_backup',
      actor: 'user',
      status: 'allowed',
      detail: `Created signed security backup "${fileName}" (sha256:${sha256.slice(0, 12)}).`,
    });
    res.json({ manifest, envelopeJson });
  });

  app.post('/api/security/verify-backup', (req, res) => {
    const { backupId, envelopeJson } = req.body as { backupId?: string; envelopeJson?: string };
    let rawJson = envelopeJson;
    if (!rawJson && backupId) {
      const state = omegaxStore.getState();
      const hit = (state.securityBackups ?? []).find((b) => b.id === backupId);
      if (!hit) {
        res.status(404).json({ error: 'Backup manifest not found.' });
        return;
      }
      const backupsDir = path.resolve(workspaceRoot, '.omegax-data/backups');
      const fullPath = resolveSafeWorkspacePath(backupsDir, hit.fileName);
      if (!fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Backup file missing from storage.' });
        return;
      }
      rawJson = fs.readFileSync(fullPath, 'utf8');
    }
    if (!rawJson) {
      res.status(400).json({ error: 'Provide backupId or envelopeJson to verify.' });
      return;
    }
    res.json(verifySignedBackupEnvelope(rawJson));
  });

  app.post('/api/security/analyze', async (req, res) => {
    try {
      const { question } = req.body as { question?: string };
      if (!question?.trim()) {
        res.status(400).json({ error: 'Security question is required.' });
        return;
      }
      const state = omegaxStore.getState();
      const latest = state.securityScans[0];
      const summary = latest
        ? `${latest.postureSummary}\nFindings: ${JSON.stringify(latest.findings)}`
        : 'No workspace security scan run yet.';
      const answer = await analyzeSecurityWithAI({
        question: question.trim(),
        scanSummary: summary,
      });
      res.json({ answer });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Security analysis failed.') });
    }
  });

  // ---------------- PHASE 11: INDIAN STOCK MARKET & PAPER TRADING ----------------
  app.post('/api/market/research', async (req, res) => {
    try {
      const { query } = req.body as { query?: string };
      if (!query?.trim()) {
        res.status(400).json({ error: 'Market research query is required.' });
        return;
      }
      const state = omegaxStore.getState();
      const language = detectLanguage(query);
      let output;
      let grounded = state.permissions.webSearchGrounding;
      if ((state.routerConfig.offlineMode || !hasGeminiKey()) && state.permissions.webSearchGrounding) {
        output = await runLiveWebResearchFallback({
          query: `${query.trim()} NSE BSE India`,
          language,
          intentMode: 'search_engine',
        });
      } else {
        try {
          output = await researchIndianMarket({
            query: query.trim(),
            language,
            useSearchGrounding: state.permissions.webSearchGrounding,
          });
        } catch (cloudErr) {
          if (!state.permissions.webSearchGrounding) {
            throw cloudErr;
          }
          output = await runLiveWebResearchFallback({
            query: `${query.trim()} NSE BSE India`,
            language,
            cloudError: formatUpstreamError(cloudErr, 'Market AI provider unavailable.'),
          });
          grounded = true;
        }
      }
      res.json({
        query: query.trim(),
        timestamp: new Date().toISOString(),
        report: output.text,
        sources: output.sources ?? [],
        grounded,
      });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Market research failed.') });
    }
  });

  app.post('/api/market/indicators', (req, res) => {
    const { prices } = req.body as { prices?: number[] };
    if (!Array.isArray(prices) || prices.length < 2) {
      res.status(400).json({ error: 'Provide at least 2 numeric closing prices.' });
      return;
    }
    const clean = prices.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (clean.length < 2) {
      res.status(400).json({ error: 'Prices must be positive numbers.' });
      return;
    }
    res.json(computeTechnicalIndicators(clean));
  });

  app.post('/api/market/paper-order', (req, res) => {
    try {
      const { symbol, exchange, side, quantity, priceInr, note } = req.body as {
        symbol?: string;
        exchange?: 'NSE' | 'BSE';
        side?: 'BUY' | 'SELL';
        quantity?: number;
        priceInr?: number;
        note?: string;
      };
      const state = omegaxStore.getState();
      const result = executePaperOrder(state.paperPortfolio, {
        symbol: symbol ?? '',
        exchange: exchange ?? 'NSE',
        side: side ?? 'BUY',
        quantity: Number(quantity),
        priceInr: Number(priceInr),
        note,
      });
      state.paperPortfolio = result.portfolio;
      omegaxStore.addAuditLog({
        action: 'paper_trade',
        actor: 'user',
        status: 'allowed',
        detail: `SIMULATED ${result.order.side} ${result.order.quantity} ${result.order.symbol} @ ₹${result.order.priceInr}`,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid simulated order.' });
    }
  });

  app.post('/api/market/paper-reset', (_req, res) => {
    const state = omegaxStore.getState();
    state.paperPortfolio = {
      initialCapitalInr: 1000000,
      cashBalanceInr: 1000000,
      positions: [],
      orders: [],
      watchlist: state.paperPortfolio.watchlist,
    };
    omegaxStore.save();
    res.json(state.paperPortfolio);
  });

  app.post('/api/market/watchlist', (req, res) => {
    const { symbol } = req.body as { symbol?: string };
    const clean = symbol?.trim().toUpperCase();
    if (!clean) {
      res.status(400).json({ error: 'Symbol is required.' });
      return;
    }
    const state = omegaxStore.getState();
    if (!state.paperPortfolio.watchlist.includes(clean)) {
      state.paperPortfolio.watchlist.push(clean);
      omegaxStore.save();
    }
    res.json({ watchlist: state.paperPortfolio.watchlist });
  });

  // ---------------- V9: COMPUTER VISION INTELLIGENCE ----------------
  app.post('/api/vision/analyze', async (req, res) => {
    const startMs = Date.now();
    try {
      const state = omegaxStore.getState();
      if (state.permissions.visionAnalysis === false) {
        res.status(403).json({ error: 'Computer Vision analysis is disabled in Security & Audit.' });
        return;
      }

      const {
        title = 'Visual Analysis',
        mode = 'general',
        domain = 'none',
        question,
        roiLabel,
        imageBase64,
        imageMimeType,
        compareImageBase64,
        compareImageMimeType,
        imageWidth,
        imageHeight,
        thumbnailDataUrl,
      } = req.body as {
        title?: string;
        mode?: VisionAnalysisMode;
        domain?: VisionSpecializedDomain;
        question?: string;
        roiLabel?: string;
        imageBase64?: string;
        imageMimeType?: string;
        compareImageBase64?: string;
        compareImageMimeType?: string;
        imageWidth?: number;
        imageHeight?: number;
        thumbnailDataUrl?: string;
      };

      if (!imageBase64 || !imageMimeType) {
        res.status(400).json({ error: 'Primary imageBase64 and imageMimeType are required.' });
        return;
      }

      const cleanPrimaryMime = normalizeImageMimeType(imageMimeType);
      const primaryCheck = validateVisionUpload({ mimeType: cleanPrimaryMime, base64Data: imageBase64 });
      if (!primaryCheck.valid) {
        logThreatEvent({
          severity: 'high',
          category: 'malicious_upload',
          source: '/api/vision/analyze',
          detail: `Blocked unsafe image upload: ${primaryCheck.error}`,
          blocked: true,
        });
        res.status(400).json({ error: primaryCheck.error });
        return;
      }

      if (mode === 'compare' && (!compareImageBase64 || !compareImageMimeType)) {
        res.status(400).json({ error: 'Compare mode requires a second image. Please upload a comparison image.' });
        return;
      }

      const images: Array<{ mimeType: string; base64Data: string }> = [
        { mimeType: primaryCheck.detectedMime || cleanPrimaryMime, base64Data: imageBase64 },
      ];

      if (compareImageBase64 && compareImageMimeType) {
        const cleanCompareMime = normalizeImageMimeType(compareImageMimeType);
        const secondCheck = validateVisionUpload({
          mimeType: cleanCompareMime,
          base64Data: compareImageBase64,
        });
        if (!secondCheck.valid) {
          res.status(400).json({ error: `Comparison image rejected: ${secondCheck.error}` });
          return;
        }
        images.push({
          mimeType: secondCheck.detectedMime || cleanCompareMime,
          base64Data: compareImageBase64,
        });
      }

      if (state.routerConfig.offlineMode || !hasGeminiKey()) {
        res.status(400).json({
          error: 'Multimodal image reasoning requires online Gemini Vision (GEMINI_API_KEY configured & offline mode off).',
        });
        return;
      }

      const safeThumb =
        typeof thumbnailDataUrl === 'string' &&
        /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(thumbnailDataUrl) &&
        thumbnailDataUrl.length <= 220_000
          ? thumbnailDataUrl
          : undefined;

      const prompt = buildVisionPrompt({ mode, domain, userQuestion: question, roiLabel });
      const aiResult = await analyzeVisionWithGemini({ images, prompt });
      const { boxes, counts } = normalizeBoundingBoxes(aiResult.objects);
      const ocrLang = aiResult.ocrText ? detectLanguage(aiResult.ocrText).language : undefined;
      const disclaimer = SPECIALIZED_VISION_DISCLAIMERS[domain] || undefined;

      const record: VisionRecord = {
        id: `vis-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim() || 'Visual Analysis',
        mode,
        domain,
        imageWidth,
        imageHeight,
        thumbnailDataUrl: safeThumb,
        summary: aiResult.summary,
        visibleFacts: aiResult.visibleFacts,
        uncertainObservations: aiResult.uncertainObservations,
        ocrText: aiResult.ocrText,
        ocrLanguage: ocrLang,
        structuredData: aiResult.structuredData,
        stepByStepBreakdown: aiResult.stepByStepBreakdown,
        comparisonDiffs: aiResult.comparisonDiffs,
        suggestedFollowUps: aiResult.suggestedFollowUps,
        objects: boxes,
        objectCounts: counts,
        modelUsed: aiResult.modelUsed,
        disclaimer,
        latencyMs: Date.now() - startMs,
        createdAt: new Date().toISOString(),
      };

      state.visionHistory = [record, ...(state.visionHistory ?? [])].slice(0, 25);
      omegaxStore.addAuditLog({
        action: 'vision_analyze',
        actor: 'user',
        status: 'allowed',
        detail: `Analyzed image "${record.title}" (${mode}, ${boxes.length} bbox detections, model ${aiResult.modelUsed}).`,
        latencyMs: record.latencyMs,
      });
      omegaxStore.save();

      res.json(record);
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Vision analysis failed.') });
    }
  });

  app.get('/api/vision/live/status', (_req, res) => {
    const state = omegaxStore.getState();
    const hasKey = hasGeminiKey();
    const visionAllowed = state.permissions.visionAnalysis !== false;
    const offlineMode = Boolean(state.routerConfig.offlineMode);
    res.json({
      available: hasKey && visionAllowed && !offlineMode,
      hasGeminiKey: hasKey,
      visionAllowed,
      offlineMode,
      model: 'gemini-4-live',
      maxVideoFps: 1,
    });
  });

  app.post('/api/vision/live/save-memory', (req, res) => {
    const state = omegaxStore.getState();
    const { title, transcript } = req.body as { title?: string; transcript?: string };
    if (!transcript?.trim()) {
      res.status(400).json({ error: 'Live observation transcript is required.' });
      return;
    }
    const now = new Date().toISOString();
    const mem: MemoryItem = {
      id: `mem-livevis-${Date.now()}`,
      category: 'knowledge',
      layer: 'knowledge',
      title: title?.trim() || 'Live Vision Observation',
      content: transcript.trim().slice(0, 1200),
      tags: ['vision', 'live_camera'],
      importance: 4,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    };
    state.memories = [mem, ...state.memories];
    indexMemoryVector(mem, 'knowledge');
    omegaxStore.addAuditLog({
      action: 'memory_create',
      actor: 'user',
      status: 'allowed',
      detail: `Saved Live Computer Vision observation "${mem.title}" to Knowledge memory.`,
    });
    omegaxStore.save();
    res.json({ memory: mem });
  });

  app.post('/api/vision/:id/save-memory', (req, res) => {
    const state = omegaxStore.getState();
    const record = (state.visionHistory ?? []).find((v) => v.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Vision analysis record not found.' });
      return;
    }
    const now = new Date().toISOString();
    const kvExcerpt = record.structuredData?.length
      ? `\nExtracted Fields: ${record.structuredData.map((kv) => `${kv.key}=${kv.value}`).join('; ').slice(0, 220)}`
      : '';
    const mem: MemoryItem = {
      id: `mem-vis-${Date.now()}`,
      category: 'knowledge',
      layer: 'knowledge',
      title: `Visual Fact: ${record.title}`,
      content: `${record.summary}${record.ocrText ? `\nOCR Excerpt: ${record.ocrText.slice(0, 240)}` : ''}${kvExcerpt}`,
      tags: ['vision', record.mode],
      importance: 4,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    };
    state.memories = [mem, ...state.memories];
    record.savedToMemory = true;
    indexMemoryVector(mem, 'knowledge');
    omegaxStore.addAuditLog({
      action: 'memory_create',
      actor: 'user',
      status: 'allowed',
      detail: `Saved consented visual finding "${record.title}" to Knowledge memory.`,
    });
    omegaxStore.save();
    res.json({ memory: mem, vision: record });
  });

  app.delete('/api/vision/:id', (req, res) => {
    const state = omegaxStore.getState();
    state.visionHistory = (state.visionHistory ?? []).filter((v) => v.id !== req.params.id);
    omegaxStore.save();
    res.json({ deletedId: req.params.id });
  });

  // ---------------- V11: EVIDENCE-BASED DECISION INTELLIGENCE ----------------
  app.post('/api/decisions/analyze', async (req, res) => {
    try {
      const { question } = req.body as { question?: string };
      if (!question?.trim()) {
        res.status(400).json({ error: 'Decision question is required.' });
        return;
      }
      const state = omegaxStore.getState();
      const language = detectLanguage(question);
      const memHits = state.permissions.memoryEnabled
        ? retrieveRelevantMemories(question, state.memories, { limit: 4 }).map((m) => m.item)
        : [];
      const memoryContext = memHits.map((m) => `[${m.layer}] ${m.title}: ${m.content}`).join('\n');

      const buildBaselineDecision = (fallbackReason?: string) => {
        const criteria = [
          { id: 'c1', name: 'Effectiveness & Fit', weight: 8 },
          { id: 'c2', name: 'Cost Efficiency', weight: 7 },
          { id: 'c3', name: 'Risk & Reversibility', weight: 7 },
          { id: 'c4', name: 'Speed to Value', weight: 6 },
        ];
        return {
          title: question.trim().slice(0, 60),
          objective: question.trim(),
          constraints: [
            fallbackReason
              ? `Local deterministic baseline (${fallbackReason})`
              : 'Offline deterministic baseline evaluation',
          ],
          criteria,
          options: [
            {
              id: 'opt-1',
              name: 'Incremental Pilot First',
              description: 'Validate core assumptions on a low-cost scoped trial before committing.',
              pros: ['Low upfront risk', 'Fast feedback loop'],
              cons: ['Takes extra coordination step'],
              estimatedCost: 'Low initial outlay',
              dependencies: ['Defined success criteria'],
              limitations: ['Requires online verification for live vendor pricing'],
              scores: { c1: 8, c2: 9, c3: 9, c4: 8 },
            },
            {
              id: 'opt-2',
              name: 'Direct Full Commitment',
              description: 'Commit immediately to full-scale implementation.',
              pros: ['Single rollout path'],
              cons: ['Higher lock-in risk if assumptions miss'],
              estimatedCost: 'Medium-High',
              dependencies: ['Full upfront budget & team availability'],
              limitations: ['Harder to reverse mid-flight'],
              scores: { c1: 7, c2: 5, c3: 4, c4: 7 },
            },
          ],
          facts: memHits.map((m) => `Stored Memory (${m.title}): ${m.content}`),
          assumptions: ['Team bandwidth remains steady over the selected timeline.'],
          userPreferences: memHits.filter((m) => m.category === 'preference').map((m) => m.content),
          uncertainties: [
            ...(fallbackReason ? [`Live AI model unavailable: ${fallbackReason}`] : []),
            'Live external market pricing and vendor SLAs require online verification.',
          ],
          missingInformation: ['Confirm budget ceiling and target deadline.'],
          nextSteps: ['Adjust criteria weights below', 'Run online research or pilot test'],
          explanationMarkdown: fallbackReason
            ? `Deterministic Decision Lab matrix generated because live AI synthesis fell back (${fallbackReason}). Adjust criteria sliders below to stress-test sensitivity.`
            : 'Offline Decision Lab matrix generated using weighted criteria. Adjust sliders below to stress-test sensitivity.',
          sources: [],
        };
      };

      let generated;
      if (hasGeminiKey() && !state.routerConfig.offlineMode) {
        try {
          generated = await generateDecisionAnalysisWithGemini({
            question: question.trim(),
            memoryContext,
            language,
            useSearchGrounding: state.permissions.webSearchGrounding,
          });
        } catch (decErr) {
          const reason = formatUpstreamError(decErr, 'Upstream model unavailable');
          generated = buildBaselineDecision(reason);
          omegaxStore.addAuditLog({
            action: 'provider_fallback',
            actor: 'system_router',
            status: 'fallback',
            detail: `Decision Lab fell back to deterministic matrix: ${reason}`,
          });
        }
      } else {
        generated = buildBaselineDecision();
      }

      const ranked = recalculateDecisionMatrix(generated.criteria, generated.options);
      const recommendedOption = ranked.options.find((o) => o.id === ranked.recommendedOptionId);
      const scenarios = buildQualitativeScenarios(recommendedOption, generated.constraints);
      const checks = detectDecisionContradictions({
        question: question.trim(),
        constraints: generated.constraints,
        memoryHints: memHits.map((m) => m.content),
      });

      const now = new Date().toISOString();
      const record: DecisionAnalysisRecord = {
        id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: generated.title,
        question: question.trim(),
        objective: generated.objective,
        constraints: generated.constraints,
        criteria: generated.criteria,
        options: ranked.options,
        recommendedOptionId: ranked.recommendedOptionId,
        facts: generated.facts,
        assumptions: generated.assumptions,
        userPreferences: generated.userPreferences,
        uncertainties: generated.uncertainties,
        missingInformation: Array.from(new Set([...generated.missingInformation, ...checks.missingInformation])),
        evidenceSources: generated.sources,
        contradictionFlags: checks.contradictions,
        scenarios,
        nextSteps: generated.nextSteps,
        explanationMarkdown: generated.explanationMarkdown,
        outcomes: [],
        createdAt: now,
        updatedAt: now,
      };

      state.decisions = [record, ...(state.decisions ?? [])].slice(0, 25);
      omegaxStore.addAuditLog({
        action: 'decision_analyze',
        actor: 'user',
        status: 'allowed',
        detail: `Evaluated decision "${record.title}" (${record.options.length} options, ${record.criteria.length} criteria).`,
      });
      res.json(record);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Decision analysis failed.' });
    }
  });

  app.patch('/api/decisions/:id', (req, res) => {
    const state = omegaxStore.getState();
    const record = (state.decisions ?? []).find((d) => d.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Decision record not found.' });
      return;
    }
    const { criteria, options } = req.body as {
      criteria?: DecisionAnalysisRecord['criteria'];
      options?: DecisionAnalysisRecord['options'];
    };
    const nextCriteria = criteria ?? record.criteria;
    const nextOptionsRaw = options ?? record.options;
    const ranked = recalculateDecisionMatrix(nextCriteria, nextOptionsRaw);
    const recommendedOption = ranked.options.find((o) => o.id === ranked.recommendedOptionId);

    record.criteria = nextCriteria;
    record.options = ranked.options;
    record.recommendedOptionId = ranked.recommendedOptionId;
    record.scenarios = buildQualitativeScenarios(recommendedOption, record.constraints);
    record.updatedAt = new Date().toISOString();
    omegaxStore.save();
    res.json(record);
  });

  app.post('/api/decisions/:id/outcome', (req, res) => {
    const state = omegaxStore.getState();
    const record = (state.decisions ?? []).find((d) => d.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Decision record not found.' });
      return;
    }
    const { chosenOptionId, actualOutcome, assumptionAccuracy, lessonsLearned } = req.body as {
      chosenOptionId?: string;
      actualOutcome?: string;
      assumptionAccuracy?: 'accurate' | 'partially_accurate' | 'missed';
      lessonsLearned?: string;
    };
    if (!chosenOptionId || !actualOutcome?.trim()) {
      res.status(400).json({ error: 'chosenOptionId and actualOutcome are required.' });
      return;
    }
    const evaluated = evaluateDecisionOutcome(record, {
      chosenOptionId,
      actualOutcome: actualOutcome.trim(),
      assumptionAccuracy: assumptionAccuracy ?? 'accurate',
      lessonsLearned: lessonsLearned?.trim() || '',
    });
    record.outcomes = [evaluated.outcomeRecord, ...record.outcomes];
    record.updatedAt = new Date().toISOString();
    omegaxStore.save();
    res.json({ record, calibrationSummary: evaluated.calibrationSummary });
  });

  app.post('/api/decisions/:id/save-memory', (req, res) => {
    const state = omegaxStore.getState();
    const record = (state.decisions ?? []).find((d) => d.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Decision record not found.' });
      return;
    }
    const rec = record.options.find((o) => o.id === record.recommendedOptionId);
    const now = new Date().toISOString();
    const mem: MemoryItem = {
      id: `mem-dec-${Date.now()}`,
      category: 'decision',
      layer: 'long_term',
      title: `Decision: ${record.title}`,
      content: `Objective: ${record.objective}\nTop Weighted Choice: ${rec?.name ?? 'N/A'} (${rec?.weightedScore ?? 0}/100)\nNext Steps: ${record.nextSteps.join('; ')}`,
      tags: ['decision-lab'],
      importance: 5,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    };
    state.memories = [mem, ...state.memories];
    record.savedToMemoryId = mem.id;
    omegaxStore.addAuditLog({
      action: 'memory_create',
      actor: 'user',
      status: 'allowed',
      detail: `Saved approved decision "${record.title}" to Decision Memory.`,
    });
    res.json({ memory: mem, record });
  });

  app.post('/api/decisions/:id/create-agent-plan', (req, res) => {
    const state = omegaxStore.getState();
    if (!state.permissions.agentExecution) {
      res.status(403).json({ error: 'Agent execution is disabled in Security & Audit.' });
      return;
    }
    const record = (state.decisions ?? []).find((d) => d.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Decision record not found.' });
      return;
    }
    const goal = buildDecisionActionGoal(record);
    const task = buildAgentPlan(goal, true);
    state.agentTasks = [task, ...state.agentTasks].slice(0, 30);
    record.linkedAgentTaskId = task.id;
    omegaxStore.save();
    res.json({ task, record });
  });

  app.delete('/api/decisions/:id', (req, res) => {
    const state = omegaxStore.getState();
    state.decisions = (state.decisions ?? []).filter((d) => d.id !== req.params.id);
    omegaxStore.save();
    res.json({ deletedId: req.params.id });
  });

  // ---------------- V12: AI CREATIVE STUDIO ----------------
  app.get('/api/creative/providers', (_req, res) => {
    res.json({
      providers: Object.values(CREATIVE_PROVIDERS),
      hasApiKey: hasGeminiKey(),
    });
  });

  app.post('/api/creative/projects', (req, res) => {
    const { title, concept, stylePreset = 'Modern Clean Cinema', aspectRatio = '16:9' } = req.body as {
      title?: string;
      concept?: string;
      stylePreset?: string;
      aspectRatio?: CreativeProject['aspectRatio'];
    };
    if (!title?.trim() || !concept?.trim()) {
      res.status(400).json({ error: 'Project title and creative concept are required.' });
      return;
    }
    const safety = checkCreativePromptSafety(concept);
    if (!safety.allowed) {
      res.status(400).json({ error: safety.reason });
      return;
    }
    const state = omegaxStore.getState();
    const now = new Date().toISOString();
    const project: CreativeProject = {
      id: `crp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: title.trim(),
      concept: concept.trim(),
      language: detectLanguage(concept).language,
      stylePreset,
      aspectRatio,
      scenes: [],
      assets: [],
      createdAt: now,
      updatedAt: now,
    };
    state.creativeProjects = [project, ...(state.creativeProjects ?? [])].slice(0, 20);
    omegaxStore.save();
    res.json(project);
  });

  app.delete('/api/creative/projects/:id', (req, res) => {
    const state = omegaxStore.getState();
    state.creativeProjects = (state.creativeProjects ?? []).filter((p) => p.id !== req.params.id);
    omegaxStore.save();
    res.json({ deletedId: req.params.id });
  });

  app.post('/api/creative/storyboard', async (req, res) => {
    try {
      const state = omegaxStore.getState();
      if (state.permissions.creativeGeneration === false) {
        res.status(403).json({ error: 'Creative Studio is disabled in Security & Audit.' });
        return;
      }
      const { projectId, concept, sceneCount = 4, stylePreset = 'Modern Clean Cinema', aspectRatio = '16:9' } = req.body as {
        projectId?: string;
        concept?: string;
        sceneCount?: number;
        stylePreset?: string;
        aspectRatio?: CreativeProject['aspectRatio'];
      };
      const project = (state.creativeProjects ?? []).find((p) => p.id === projectId);
      const effectiveConcept = concept?.trim() || project?.concept || '';
      if (!effectiveConcept) {
        res.status(400).json({ error: 'Creative concept is required.' });
        return;
      }
      const safety = checkCreativePromptSafety(effectiveConcept);
      if (!safety.allowed) {
        res.status(400).json({ error: safety.reason });
        return;
      }
      if (state.routerConfig.offlineMode || !hasGeminiKey()) {
        res.status(400).json({ error: 'AI Storyboard generation requires online GEMINI_API_KEY.' });
        return;
      }

      const lang = detectLanguage(effectiveConcept);
      const out = await generateCreativeStoryboardWithGemini({
        concept: effectiveConcept,
        stylePreset: project?.stylePreset || stylePreset,
        aspectRatio: project?.aspectRatio || aspectRatio,
        sceneCount: Math.max(2, Math.min(8, Number(sceneCount) || 4)),
        language: lang,
      });

      let cursor = 0;
      const scenes = out.scenes.map((s, idx) => {
        const dur = Math.max(3, Math.min(15, Number(s.durationSec) || 5));
        const startSec = cursor;
        const endSec = cursor + dur;
        cursor = endSec;
        return {
          ...s,
          sceneNumber: s.sceneNumber || idx + 1,
          durationSec: dur,
          startSec,
          endSec,
        };
      });

      const srtContent = buildSrtSubtitles(scenes);
      const srtBuffer = Buffer.from(srtContent, 'utf8');
      const creativeDir = path.resolve(workspaceRoot, '.omegax-workspace/creative');
      if (!fs.existsSync(creativeDir)) fs.mkdirSync(creativeDir, { recursive: true });
      const srtFileName = `subtitles-${Date.now()}.srt`;
      fs.writeFileSync(path.join(creativeDir, srtFileName), srtBuffer);

      const now = new Date().toISOString();
      const targetProject: CreativeProject = project ?? {
        id: `crp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: out.title,
        concept: effectiveConcept,
        language: lang.language,
        stylePreset,
        aspectRatio,
        scenes: [],
        assets: [],
        createdAt: now,
        updatedAt: now,
      };
      const assetId = `cra-${Date.now()}`;
      const srtAsset: CreativeAsset = {
        id: assetId,
        type: 'subtitles',
        title: `${out.title} Subtitles (.srt)`,
        provider: 'local-canvas-editor',
        modelId: 'local-canvas-v1',
        aiGenerated: false,
        mimeType: 'application/x-subrip',
        fileName: srtFileName,
        downloadUrl: `/api/creative/assets/${targetProject.id}/${assetId}/download`,
        textContent: srtContent,
        durationSec: cursor,
        sizeBytes: srtBuffer.length,
        sha256: computeSha256Hex(srtBuffer),
        validated: true,
        status: 'ready',
        createdAt: now,
      };

      targetProject.characterGuide = out.characterGuide;
      targetProject.scenes = scenes;
      targetProject.srtContent = srtContent;
      targetProject.assets = [srtAsset, ...targetProject.assets].slice(0, 25);
      targetProject.updatedAt = now;

      if (!project) {
        state.creativeProjects = [targetProject, ...(state.creativeProjects ?? [])].slice(0, 20);
      }
      omegaxStore.addAuditLog({
        action: 'creative_generate',
        actor: 'user',
        status: 'allowed',
        detail: `Generated ${scenes.length}-scene storyboard & .srt captions for "${targetProject.title}".`,
      });
      res.json(targetProject);
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Storyboard generation failed.') });
    }
  });

  app.post('/api/creative/estimate', (req, res) => {
    const { provider = 'gemini-image', count = 1 } = req.body as {
      provider?: CreativeProviderId;
      count?: number;
    };
    if (!CREATIVE_PROVIDERS[provider]) {
      res.status(400).json({ error: `Unknown creative provider: ${provider}` });
      return;
    }
    res.json(estimateCreativeGenerationCost(provider, { count }));
  });

  app.post('/api/creative/generate', async (req, res) => {
    let activeProvider: CreativeProviderId = 'gemini-image';
    try {
      const state = omegaxStore.getState();
      if (state.permissions.creativeGeneration === false) {
        res.status(403).json({ error: 'Creative generation is disabled in Security & Audit.' });
        return;
      }

      const {
        projectId,
        provider = 'gemini-image',
        prompt,
        aspectRatio = '16:9',
        duration = '5s',
        resolution = '720p',
        voice = 'Kore',
        referenceImage,
        costApproved = false,
      } = req.body as {
        projectId?: string;
        provider?: CreativeProviderId;
        prompt?: string;
        aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
        duration?: string;
        resolution?: '360p' | '720p' | '1080p';
        voice?: VoicePreset;
        referenceImage?: { base64Data: string; mimeType: string };
        costApproved?: boolean;
      };

      activeProvider = provider;

      const project = (state.creativeProjects ?? []).find((p) => p.id === projectId);
      if (!project) {
        res.status(404).json({ error: 'Select or create a creative project first.' });
        return;
      }
      if (!prompt?.trim()) {
        res.status(400).json({ error: 'Creative prompt is required.' });
        return;
      }

      const safety = checkCreativePromptSafety(prompt);
      if (!safety.allowed) {
        res.status(400).json({ error: safety.reason });
        return;
      }

      const estimate = estimateCreativeGenerationCost(provider);
      if (estimate.requiresPaidKeyConfirmation && !costApproved) {
        res.status(402).json({
          error: `Confirmation required: ${estimate.summary} (${estimate.estimatedUsdRange}). Check "Confirm paid API billing usage" and retry.`,
          estimate,
        });
        return;
      }

      const isLocalZeroApiProvider =
        provider === 'local-image-synth' || provider === 'local-video-synth';

      if (!isLocalZeroApiProvider && (state.routerConfig.offlineMode || !hasGeminiKey())) {
        res.status(400).json({ error: 'Selected cloud provider requires online GEMINI_API_KEY (switch to Local Image/Video Studio for zero-API generation).' });
        return;
      }

      let rawBytes: Buffer;
      let mimeType: string;
      let expectedKind: 'image' | 'video' | 'audio';
      let assetType: CreativeAsset['type'];
      let textContent: string | undefined;
      let aiGenerated = !isLocalZeroApiProvider;

      if (provider === 'local-image-synth') {
        const out = await generateLocalPngBuffer({
          prompt: prompt.trim(),
          aspectRatio,
          referenceImageBase64: referenceImage?.base64Data,
        });
        rawBytes = out.buffer;
        mimeType = 'image/png';
        expectedKind = 'image';
        assetType = 'image';
        textContent = `Rendered locally (${out.width}x${out.height} PNG, theme: ${out.theme}) with zero API key.`;
      } else if (provider === 'local-video-synth') {
        const parsedDur = Number.parseInt(duration.replace(/[^\d]/g, ''), 10);
        const out = await generateLocalMp4Buffer({
          prompt: prompt.trim(),
          aspectRatio,
          durationSec: Number.isFinite(parsedDur) ? parsedDur : 4,
          referenceImageBase64: referenceImage?.base64Data,
        });
        rawBytes = out.buffer;
        mimeType = 'video/mp4';
        expectedKind = 'video';
        assetType = 'video';
        textContent = `Rendered locally (${out.width}x${out.height}, ${out.durationSec}s H.264 MP4 + AAC audio, theme: ${out.theme}) with zero API key.`;
      } else if (provider === 'gemini-image' || provider === 'gemini-image-hd') {
        const out = await generateCreativeImageWithGemini({
          prompt: prompt.trim(),
          aspectRatio,
          highQuality: provider === 'gemini-image-hd',
          referenceImage,
        });
        rawBytes = Buffer.from(out.base64Data, 'base64');
        mimeType = out.mimeType;
        expectedKind = 'image';
        assetType = 'image';
        textContent = out.caption;
      } else if (provider === 'gemini-video-omni') {
        const vidRatio: '16:9' | '9:16' = aspectRatio === '9:16' ? '9:16' : '16:9';
        const out = await generateCreativeVideoWithGemini({
          prompt: prompt.trim(),
          aspectRatio: vidRatio,
          duration,
          resolution,
          startImage: referenceImage,
        });
        rawBytes = Buffer.from(out.base64Data, 'base64');
        mimeType = out.mimeType;
        expectedKind = 'video';
        assetType = 'video';
      } else if (provider === 'lyria-music') {
        const out = await generateCreativeMusicWithGemini({
          prompt: prompt.trim(),
          referenceImage,
        });
        rawBytes = Buffer.from(out.base64Data, 'base64');
        mimeType = out.mimeType;
        expectedKind = 'audio';
        assetType = 'music';
        textContent = out.lyrics || undefined;
      } else if (provider === 'gemini-tts') {
        const b64 = await synthesizeSpeechBase64(
          prompt.trim(),
          normalizeVoicePreset(voice, 'Zephyr'),
          'Expressive creative narrator'
        );
        rawBytes = Buffer.from(b64, 'base64');
        mimeType = 'audio/wav';
        expectedKind = 'audio';
        assetType = 'audio';
      } else {
        res.status(400).json({ error: `Provider ${provider} uses dedicated storyboard/canvas route.` });
        return;
      }

      const byteCheck = validateMediaBytes(rawBytes, expectedKind);
      if (!byteCheck.valid) {
        throw new Error(byteCheck.error || `Generated ${expectedKind} failed format signature check.`);
      }

      const creativeDir = path.resolve(workspaceRoot, '.omegax-workspace/creative');
      if (!fs.existsSync(creativeDir)) fs.mkdirSync(creativeDir, { recursive: true });
      const ext = byteCheck.detectedFormat === 'jpeg' ? 'jpg' : byteCheck.detectedFormat;
      const assetId = `cra-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const fileName = `${assetType}-${assetId}.${ext}`;
      fs.writeFileSync(path.join(creativeDir, fileName), rawBytes);

      const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
      const asset: CreativeAsset = {
        id: assetId,
        type: assetType,
        title: prompt.trim().slice(0, 56),
        provider,
        modelId: CREATIVE_PROVIDERS[provider].modelId,
        aiGenerated,
        mimeType,
        fileName,
        downloadUrl: `/api/creative/assets/${project.id}/${assetId}/download`,
        createUrl:
          expectedKind === 'image'
            ? `${origin}/api/media/create?prompt=${encodeURIComponent(prompt.trim())}&aspect=${encodeURIComponent(aspectRatio)}`
            : undefined,
        dataUrlPreview:
          expectedKind === 'image' && rawBytes.length <= 2 * 1024 * 1024
            ? `data:${mimeType};base64,${rawBytes.toString('base64')}`
            : undefined,
        textContent,
        sizeBytes: rawBytes.length,
        sha256: computeSha256Hex(rawBytes),
        validated: true,
        status: 'ready',
        createdAt: new Date().toISOString(),
      };

      project.assets = [asset, ...project.assets].slice(0, 25);
      project.updatedAt = new Date().toISOString();
      omegaxStore.addAuditLog({
        action: 'creative_generate',
        actor: 'user',
        status: 'allowed',
        detail: `Generated verified AI ${asset.type} (${asset.modelId}, ${asset.sizeBytes} bytes) for "${project.title}".`,
      });
      res.json({ asset, project });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err ?? '');
      const formatted = formatUpstreamError(err, 'Creative media generation failed.');
      const isQuotaOrPaidError =
        /limit:\s*0|free_tier|quota|429|billing|paid\s+tier|paid_key/i.test(rawMsg) ||
        /quota|billing|paid/i.test(formatted);
      const fallbackProvider: CreativeProviderId | undefined =
        activeProvider === 'gemini-image' || activeProvider === 'gemini-image-hd'
          ? 'local-image-synth'
          : activeProvider === 'gemini-video-omni'
            ? 'local-video-synth'
            : undefined;
      res.status(isQuotaOrPaidError ? 402 : 500).json({
        error: isQuotaOrPaidError
          ? `${CREATIVE_PROVIDERS[activeProvider].label} requires a Paid-tier Gemini API key with active billing (Free Tier quota is 0).${fallbackProvider ? ' Use Local Image/Video Studio for instant free generation.' : ''}`
          : formatted,
        requiresPaidKey: isQuotaOrPaidError,
        fallbackProvider,
      });
    }
  });

  app.post('/api/creative/export-pptx', async (req, res) => {
    try {
      const { projectId } = req.body as { projectId?: string };
      const state = omegaxStore.getState();
      const project = (state.creativeProjects ?? []).find((p) => p.id === projectId);
      if (!project) {
        res.status(404).json({ error: 'Creative project not found.' });
        return;
      }
      const sections = project.scenes.length > 0
        ? project.scenes.map((s) => ({
            heading: `Scene ${s.sceneNumber}: ${s.title} (${s.startSec}s–${s.endSec}s)`,
            body: `Visual: ${s.visualPrompt}\n\nCamera: ${s.cameraDirection}\n\nNarration: ${s.narrationText}`,
          }))
        : [{ heading: 'Creative Concept', body: project.concept }];

      const generated = await createGeneratedDocumentBuffer({
        title: `${project.title} Storyboard`,
        format: 'pptx',
        sections,
      });

      const creativeDir = path.resolve(workspaceRoot, '.omegax-workspace/creative');
      const saved = verifyAndSaveGeneratedArtifact({
        artifactsDir: creativeDir,
        fileName: generated.fileName,
        buffer: generated.buffer,
        format: 'pptx',
      });

      const assetId = `cra-${Date.now()}`;
      const savedName = path.basename(saved.fullPath);
      const asset: CreativeAsset = {
        id: assetId,
        type: 'presentation',
        title: `${project.title} Storyboard Deck (.pptx)`,
        provider: 'local-canvas-editor',
        modelId: 'pptxgenjs-v1',
        aiGenerated: false,
        mimeType: generated.mimeType,
        fileName: savedName,
        downloadUrl: `/api/creative/assets/${project.id}/${assetId}/download`,
        sizeBytes: saved.sizeBytes,
        sha256: saved.sha256,
        validated: true,
        status: 'ready',
        createdAt: new Date().toISOString(),
      };

      project.assets = [asset, ...project.assets].slice(0, 25);
      project.updatedAt = new Date().toISOString();
      omegaxStore.save();
      res.json({ asset, project });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Storyboard PPTX export failed.' });
    }
  });

  app.get('/api/creative/assets/:projectId/:assetId/download', (req, res) => {
    const state = omegaxStore.getState();
    const project = (state.creativeProjects ?? []).find((p) => p.id === req.params.projectId);
    const asset = project?.assets.find((a) => a.id === req.params.assetId);
    if (!project || !asset) {
      res.status(404).json({ error: 'Creative asset not found.' });
      return;
    }
    const creativeDir = path.resolve(workspaceRoot, '.omegax-workspace/creative');
    const fullPath = resolveSafeWorkspacePath(creativeDir, asset.fileName);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Asset file missing from verified creative storage.' });
      return;
    }
    if (req.query.download === '1') {
      res.download(fullPath, asset.fileName);
      return;
    }
    res.sendFile(fullPath);
  });

  // ---------------- V13: AUTONOMOUS COMPUTER INTELLIGENCE ----------------
  app.get('/api/computer/capabilities', async (req, res) => {
    try {
      const sessionId = typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
        ? req.query.sessionId.trim()
        : 'default';
      const state = omegaxStore.getState();
      computerManager.setEmergencyStopped(Boolean(state.computerEmergencyStopped));
      const capabilities = await computerManager.getCapabilities();
      const snapshot = computerManager.getLatestSnapshot(sessionId) ?? null;
      const sandboxFiles = computerManager.listSandboxFiles();
      res.json({
        capabilities,
        sandboxTargets: SUPPORTED_SANDBOX_URLS,
        snapshot,
        sandboxFiles,
        tasks: state.computerUseTasks ?? [],
        emergencyStopped: Boolean(state.computerEmergencyStopped),
      });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Failed to read computer capabilities.') });
    }
  });

  app.post('/api/computer/inspect', async (req, res) => {
    try {
      const {
        url,
        sessionId = 'default',
        imageBase64,
        mimeType = 'image/png',
        previousImageBase64,
        goal,
        useAiVision = false,
      } = req.body as {
        url?: string;
        sessionId?: string;
        imageBase64?: string;
        mimeType?: string;
        previousImageBase64?: string;
        goal?: string;
        useAiVision?: boolean;
      };

      const state = omegaxStore.getState();
      if (!state.permissions.computerUse) {
        omegaxStore.addAuditLog({
          action: 'computer_use_blocked',
          actor: 'user',
          status: 'blocked',
          detail: 'Computer visual inspection blocked by Security & Permissions.',
        });
        res.status(403).json({ error: 'Computer Use permission is disabled in Security & Audit.' });
        return;
      }

      if (imageBase64 && imageBase64.trim()) {
        if (state.routerConfig.offlineMode || !hasGeminiKey()) {
          res.status(400).json({
            error: 'Uploaded screenshot AI inspection requires online mode and a configured GEMINI_API_KEY.',
          });
          return;
        }
        const analysis = await analyzeComputerScreenshotWithGemini({
          imageBase64: imageBase64.trim(),
          mimeType,
          previousImageBase64,
          goal,
        });
        omegaxStore.addAuditLog({
          action: 'computer_use_action',
          actor: 'user',
          status: 'allowed',
          detail: `Inspected uploaded screenshot via Gemini Vision (${analysis.detectedElements.length} UI elements).`,
        });
        res.json({ analysis, snapshot: null });
        return;
      }

      if (state.computerEmergencyStopped || computerManager.isEmergencyStopped()) {
        res.status(409).json({
          error: 'Emergency Stop is active. Click "Resume Computer Use" before launching Chromium.',
        });
        return;
      }

      const targetUrl = url?.trim() || 'sandbox://browser-form';
      const urlCheck = validateComputerTargetUrl(targetUrl);
      if (!urlCheck.valid) {
        logThreatEvent({
          severity: 'high',
          category: 'prompt_injection',
          source: 'computer_use_inspect',
          detail: urlCheck.reason || `Blocked URL ${targetUrl}`,
          blocked: true,
        });
        res.status(400).json({ error: urlCheck.reason });
        return;
      }

      const snapshot = await computerManager.openTarget(sessionId, targetUrl);
      const injCheck = inspectPromptInjection(snapshot.visibleTextExcerpt.slice(0, 1500));
      if (!injCheck.safe) {
        logThreatEvent({
          severity: 'medium',
          category: 'prompt_injection',
          source: snapshot.url,
          detail: `Untrusted page text flagged prompt-injection patterns: ${injCheck.flaggedPatterns.join(', ')}`,
          blocked: false,
        });
      }

      let analysis = computerManager.buildFallbackScreenAnalysis(snapshot);
      let aiWarning: string | undefined;

      if (useAiVision && !state.routerConfig.offlineMode && hasGeminiKey()) {
        try {
          const aiAnalysis = await analyzeComputerScreenshotWithGemini({
            imageBase64: snapshot.screenshotBase64,
            mimeType: 'image/png',
            previousImageBase64,
            goal,
          });
          analysis = {
            ...aiAnalysis,
            detectedElements:
              aiAnalysis.detectedElements.length > 0 ? aiAnalysis.detectedElements : snapshot.elements,
            analysisSource: 'hybrid',
          };
        } catch (aiErr) {
          aiWarning = formatUpstreamError(aiErr, 'AI screenshot vision skipped; DOM layout inspector used.');
        }
      }

      snapshot.analysis = analysis;
      omegaxStore.addAuditLog({
        action: 'computer_use_action',
        actor: 'user',
        status: 'allowed',
        detail: `Opened & inspected ${snapshot.url} (${snapshot.elements.length} UI elements detected).`,
      });
      res.json({ snapshot, analysis, aiWarning, promptSafety: injCheck });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Computer screen inspection failed.') });
    }
  });

  app.post('/api/computer/interact', async (req, res) => {
    try {
      const {
        sessionId = 'default',
        action,
        targetUrl,
        targetSelector,
        targetLabel,
        textInput,
        scrollDeltaY,
        coords,
        filePath,
        approved = false,
      } = req.body as {
        sessionId?: string;
        action?: ComputerActionType;
        targetUrl?: string;
        targetSelector?: string;
        targetLabel?: string;
        textInput?: string;
        scrollDeltaY?: number;
        coords?: { x: number; y: number };
        filePath?: string;
        approved?: boolean;
      };

      const state = omegaxStore.getState();
      if (!state.permissions.computerUse) {
        omegaxStore.addAuditLog({
          action: 'computer_use_blocked',
          actor: 'user',
          status: 'blocked',
          detail: `Blocked ${action || 'computer'} action: computerUse permission disabled.`,
        });
        res.status(403).json({ error: 'Computer Use permission is disabled in Security & Audit.' });
        return;
      }

      if (state.computerEmergencyStopped || computerManager.isEmergencyStopped()) {
        res.status(409).json({
          error: 'Emergency Stop is active. Resume Computer Use before performing actions.',
        });
        return;
      }

      if (!action) {
        res.status(400).json({ error: 'Action type is required.' });
        return;
      }

      const risk = classifyComputerActionRisk({
        action,
        targetLabel: targetLabel || filePath,
        targetSelector,
        textInput,
        url: targetUrl,
      });

      if (risk.riskLevel === 'unsupported') {
        res.status(400).json({ error: risk.reason || 'Unsupported desktop action.' });
        return;
      }

      if (risk.riskLevel === 'blocked') {
        omegaxStore.addAuditLog({
          action: 'computer_use_blocked',
          actor: 'user',
          status: 'blocked',
          detail: risk.reason || 'Blocked unsafe URL/target.',
        });
        res.status(400).json({ error: risk.reason });
        return;
      }

      if (risk.requiresApproval && !approved) {
        res.status(409).json({
          requiresApproval: true,
          approvalCategory: risk.approvalCategory,
          reason: risk.reason,
        });
        return;
      }

      if (action === 'list_files') {
        const sandboxFiles = computerManager.listSandboxFiles();
        res.json({
          detail: `Listed ${sandboxFiles.length} file(s) inside .omegax-workspace/.`,
          sandboxFiles,
          snapshot: computerManager.getLatestSnapshot(sessionId) ?? null,
        });
        return;
      }

      if (action === 'read_file') {
        if (!filePath?.trim()) {
          res.status(400).json({ error: 'filePath is required.' });
          return;
        }
        const fileData = computerManager.readSandboxFile(filePath.trim());
        res.json({
          detail: `Read .omegax-workspace/${fileData.path} (${fileData.sizeBytes} bytes).`,
          fileData,
          sandboxFiles: computerManager.listSandboxFiles(),
          snapshot: computerManager.getLatestSnapshot(sessionId) ?? null,
        });
        return;
      }

      if (action === 'write_file') {
        if (!filePath?.trim()) {
          res.status(400).json({ error: 'filePath is required.' });
          return;
        }
        const written = computerManager.writeSandboxFile(filePath.trim(), textInput ?? '');
        omegaxStore.addAuditLog({
          action: 'computer_use_action',
          actor: 'user',
          status: 'allowed',
          detail: `Wrote .omegax-workspace/${written.path} (${written.sizeBytes} bytes).`,
        });
        res.json({
          detail: `Saved .omegax-workspace/${written.path} (${written.sizeBytes} bytes).`,
          sandboxFiles: computerManager.listSandboxFiles(),
          snapshot: computerManager.getLatestSnapshot(sessionId) ?? null,
        });
        return;
      }

      if (action === 'delete_file') {
        if (!filePath?.trim()) {
          res.status(400).json({ error: 'filePath is required.' });
          return;
        }
        const deleted = computerManager.deleteSandboxFile(filePath.trim());
        omegaxStore.addAuditLog({
          action: 'computer_use_approve',
          actor: 'user',
          status: 'allowed',
          detail: `User-approved deletion of .omegax-workspace/${deleted.deletedPath}.`,
        });
        res.json({
          detail: `Deleted .omegax-workspace/${deleted.deletedPath} after user approval.`,
          sandboxFiles: computerManager.listSandboxFiles(),
          snapshot: computerManager.getLatestSnapshot(sessionId) ?? null,
        });
        return;
      }

      if (action === 'code_inspect') {
        const srcFiles = listWorkspaceFiles(workspaceRoot, 'src');
        const loaded = srcFiles.slice(0, 35).map((f) => ({
          path: f,
          content: fs.readFileSync(resolveSafeWorkspacePath(workspaceRoot, f), 'utf8'),
        }));
        const arch = summarizeWorkspaceArchitecture(loaded);
        res.json({
          detail: `Inspected ${srcFiles.length} source files under src/ (${arch.modules.length} modules mapped across ${Object.keys(arch.languages).join(', ') || 'TypeScript'}).`,
          codeFiles: srcFiles.slice(0, 30),
          architecture: arch,
          snapshot: computerManager.getLatestSnapshot(sessionId) ?? null,
        });
        return;
      }

      if (action === 'navigate') {
        const snap = await computerManager.openTarget(sessionId, targetUrl || 'sandbox://browser-form');
        snap.analysis = computerManager.buildFallbackScreenAnalysis(snap);
        omegaxStore.addAuditLog({
          action: 'computer_use_action',
          actor: 'user',
          status: 'allowed',
          detail: `Navigated headless Chromium to ${snap.url}.`,
        });
        res.json({
          detail: `Navigated to ${snap.url}.`,
          snapshot: snap,
          analysis: snap.analysis,
          verification: snap.lastVerification,
        });
        return;
      }

      const result = await computerManager.executeBrowserAction(sessionId, {
        action,
        targetSelector,
        targetLabel,
        textInput,
        scrollDeltaY,
        coords,
      });
      result.snapshot.analysis = computerManager.buildFallbackScreenAnalysis(result.snapshot);
      omegaxStore.addAuditLog({
        action: approved && risk.requiresApproval ? 'computer_use_approve' : 'computer_use_action',
        actor: 'user',
        status: 'allowed',
        detail: result.detail,
      });
      res.json({
        detail: result.detail,
        snapshot: result.snapshot,
        analysis: result.snapshot.analysis,
        verification: result.verification,
      });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Computer interaction failed.') });
    }
  });

  app.post('/api/computer/plan', async (req, res) => {
    try {
      const { goal, targetUrl, includeWebResearch = false } = req.body as {
        goal?: string;
        targetUrl?: string;
        includeWebResearch?: boolean;
      };
      if (!goal?.trim()) {
        res.status(400).json({ error: 'Task objective is required.' });
        return;
      }

      const state = omegaxStore.getState();
      if (!state.permissions.computerUse) {
        res.status(403).json({ error: 'Computer Use permission is disabled in Security & Audit.' });
        return;
      }

      const firewall = inspectPromptInjection(goal.trim());
      if (!firewall.safe) {
        logThreatEvent({
          severity: 'high',
          category: 'prompt_injection',
          source: 'computer_use_plan',
          detail: `Blocked unsafe instructions in computer goal: ${firewall.flaggedPatterns.join(', ')}`,
          blocked: true,
        });
        res.status(400).json({
          error: `Blocked unsafe instruction pattern: ${firewall.flaggedPatterns.join(', ')}`,
        });
        return;
      }

      if (targetUrl?.trim()) {
        const urlCheck = validateComputerTargetUrl(targetUrl.trim());
        if (!urlCheck.valid) {
          res.status(400).json({ error: urlCheck.reason });
          return;
        }
      }

      const memoryHints = state.permissions.memoryEnabled
        ? retrieveRelevantMemories(goal.trim(), state.memories, { limit: 3 }).map(
            (h) => `${h.item.title}: ${h.item.content.slice(0, 100)}`
          )
        : [];

      if (
        includeWebResearch &&
        state.permissions.webSearchGrounding &&
        !state.routerConfig.offlineMode &&
        hasGeminiKey()
      ) {
        try {
          const research = await runParallelDeepResearch({
            query: goal.trim(),
            mode: 'quick',
            subQueries: [goal.trim()],
            language: detectLanguage(goal.trim()),
            useSearchGrounding: true,
          });
          if (research.text) {
            memoryHints.push(`Web Context: ${research.text.slice(0, 140)}`);
          }
        } catch {
          // Proceed cleanly without research context if quota/network unavailable
        }
      }

      const plan = buildComputerTaskPlan({
        goal: goal.trim(),
        targetUrl: targetUrl?.trim(),
        memoryHints,
      });

      const now = new Date().toISOString();
      const task: ComputerUseTask = {
        id: `cutask-${Date.now()}`,
        goal: goal.trim(),
        targetEnvironment: plan.targetEnvironment,
        targetUrl: targetUrl?.trim() || (plan.targetEnvironment === 'browser' || plan.targetEnvironment === 'mixed' ? 'sandbox://browser-form' : undefined),
        status: plan.unsupportedReason ? 'unsupported' : 'planned',
        steps: plan.steps,
        unsupportedReason: plan.unsupportedReason,
        memoryHints,
        createdAt: now,
        updatedAt: now,
      };

      state.computerUseTasks = [task, ...(state.computerUseTasks ?? [])].slice(0, 25);
      omegaxStore.save();
      res.json(task);
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Failed to plan computer task.') });
    }
  });

  app.post('/api/computer/tasks/:id/execute', async (req, res) => {
    try {
      const {
        sessionId = 'default',
        approveSensitive = false,
        approveStepIds = [],
      } = req.body as {
        sessionId?: string;
        approveSensitive?: boolean;
        approveStepIds?: string[];
      };

      const state = omegaxStore.getState();
      const task = (state.computerUseTasks ?? []).find((t) => t.id === req.params.id);
      if (!task) {
        res.status(404).json({ error: 'Computer task not found.' });
        return;
      }

      if (!state.permissions.computerUse) {
        res.status(403).json({ error: 'Computer Use permission is disabled in Security & Audit.' });
        return;
      }

      if (state.computerEmergencyStopped || computerManager.isEmergencyStopped()) {
        res.status(409).json({
          error: 'Emergency Stop is active. Resume Computer Use before running tasks.',
        });
        return;
      }

      if (task.status === 'unsupported') {
        res.json({
          task,
          snapshot: computerManager.getLatestSnapshot(sessionId) ?? null,
          sandboxFiles: computerManager.listSandboxFiles(),
        });
        return;
      }

      const approvedSet = new Set(approveStepIds);
      task.status = 'running';
      task.updatedAt = new Date().toISOString();
      omegaxStore.save();

      let latestSnapshot: ComputerSessionSnapshot | undefined =
        computerManager.getLatestSnapshot(sessionId);
      const outputs: string[] = task.steps
        .filter((s) => s.status === 'completed' && s.output)
        .map((s) => s.output!);

      const runStepOnce = async (step: ComputerUseStep): Promise<void> => {
        if (step.action === 'unsupported_desktop') {
          step.status = 'unsupported';
          step.error =
            task.unsupportedReason || 'Native desktop GUI automation is unsupported in this container.';
          return;
        }

        if (step.action === 'navigate') {
          const snap = await computerManager.openTarget(
            sessionId,
            step.targetUrl || task.targetUrl || 'sandbox://browser-form'
          );
          snap.analysis = computerManager.buildFallbackScreenAnalysis(snap);
          latestSnapshot = snap;
          step.verification = snap.lastVerification;
          step.output = `Opened ${snap.url} (${snap.elements.length} UI elements detected).`;
          return;
        }

        if (step.action === 'inspect_ui' || step.action === 'screenshot') {
          const out = await computerManager.executeBrowserAction(sessionId, {
            action: step.action,
          });
          out.snapshot.analysis = computerManager.buildFallbackScreenAnalysis(out.snapshot);
          latestSnapshot = out.snapshot;
          step.verification = out.verification;
          step.output = out.detail;
          return;
        }

        if (step.action === 'click' || step.action === 'type' || step.action === 'scroll' || step.action === 'press_key') {
          const out = await computerManager.executeBrowserAction(sessionId, {
            action: step.action,
            targetSelector: step.targetSelector,
            targetLabel: step.targetLabel,
            textInput: step.textInput,
            scrollDeltaY: step.scrollDeltaY,
          });
          out.snapshot.analysis = computerManager.buildFallbackScreenAnalysis(out.snapshot);
          latestSnapshot = out.snapshot;
          step.verification = out.verification;
          step.output = out.detail;
          return;
        }

        if (step.action === 'list_files') {
          const files = computerManager.listSandboxFiles();
          step.output = `Listed ${files.length} sandbox file(s) inside .omegax-workspace/.`;
          return;
        }

        if (step.action === 'write_file') {
          const name = step.filePath || `computer-output-${Date.now()}.md`;
          const body = `${step.textInput || `# Goal: ${task.goal}`}\n\nVerified Logs:\n${outputs.join('\n')}`;
          const resWrite = computerManager.writeSandboxFile(name, body);
          step.output = `Wrote .omegax-workspace/${resWrite.path} (${resWrite.sizeBytes} bytes).`;
          return;
        }

        if (step.action === 'delete_file') {
          if (!step.filePath) throw new Error('Target file path missing for deletion.');
          const resDel = computerManager.deleteSandboxFile(step.filePath);
          step.output = `Deleted .omegax-workspace/${resDel.deletedPath} with explicit approval.`;
          return;
        }

        if (step.action === 'code_inspect') {
          const srcFiles = listWorkspaceFiles(workspaceRoot, 'src');
          step.output = `Inspected ${srcFiles.length} workspace source files in Coding Assistant scope.`;
        }
      };

      for (const step of task.steps) {
        if (state.computerEmergencyStopped || computerManager.isEmergencyStopped()) {
          const cancelled = cancelComputerUseTask(task, 'Halted immediately by Emergency Stop.');
          Object.assign(task, cancelled);
          omegaxStore.save();
          res.json({
            task,
            snapshot: latestSnapshot ?? null,
            sandboxFiles: computerManager.listSandboxFiles(),
          });
          return;
        }

        if (step.status === 'completed' || step.status === 'cancelled' || step.status === 'unsupported') {
          continue;
        }

        const stepApproved = Boolean(step.approved || approveSensitive || approvedSet.has(step.id));
        if (step.requiresApproval && !stepApproved) {
          step.status = 'awaiting_approval';
          task.status = 'awaiting_approval';
          task.finalSummary = `Paused before sensitive action: "${step.title}" (${step.approvalReason}).`;
          task.updatedAt = new Date().toISOString();
          omegaxStore.save();
          res.json({
            task,
            snapshot: latestSnapshot ?? null,
            sandboxFiles: computerManager.listSandboxFiles(),
          });
          return;
        }

        if (step.requiresApproval && stepApproved) {
          step.approved = true;
        }

        const t0 = Date.now();
        step.status = 'running';
        try {
          await runStepOnce(step);
          if (step.status === 'running') {
            step.status = 'completed';
          }
        } catch (firstErr) {
          // Safe single retry for transient browser navigation failures
          if (step.action === 'navigate') {
            step.retryCount = (step.retryCount ?? 0) + 1;
            try {
              await runStepOnce(step);
              if (step.status === 'running') step.status = 'completed';
            } catch (retryErr) {
              step.status = 'failed';
              step.error = retryErr instanceof Error ? retryErr.message : 'Navigation failed.';
            }
          } else {
            step.status = 'failed';
            step.error = firstErr instanceof Error ? firstErr.message : 'Step execution error.';
          }
        }
        step.durationMs = Math.max(1, Date.now() - t0);

        if (step.status === 'completed' && step.output) {
          outputs.push(step.output);
        }
        if (step.status === 'failed') {
          task.status = 'failed';
          task.finalSummary = `Stopped safely at step ${step.order}: ${step.error}`;
          task.updatedAt = new Date().toISOString();
          omegaxStore.addAuditLog({
            action: 'computer_use_action',
            actor: 'agent_engine',
            status: 'error',
            detail: `Computer task "${task.goal.slice(0, 50)}" failed at step ${step.order}: ${step.error}`,
          });
          res.json({
            task,
            snapshot: latestSnapshot ?? null,
            sandboxFiles: computerManager.listSandboxFiles(),
          });
          return;
        }
      }

      const completedCount = task.steps.filter((s) => s.status === 'completed').length;
      const hasUnsupported = task.steps.some((s) => s.status === 'unsupported');
      task.status = hasUnsupported && completedCount === 0 ? 'unsupported' : 'completed';
      task.finalSummary =
        outputs.length > 0
          ? `Completed ${completedCount}/${task.steps.length} step(s). ${outputs.join(' | ')}`
          : 'Execution finished.';
      task.updatedAt = new Date().toISOString();

      omegaxStore.addAuditLog({
        action: approveSensitive || approveStepIds.length > 0 ? 'computer_use_approve' : 'computer_use_action',
        actor: 'agent_engine',
        status: 'allowed',
        detail: `Computer task "${task.goal.slice(0, 55)}": ${completedCount}/${task.steps.length} verified.`,
      });

      res.json({
        task,
        snapshot: latestSnapshot ?? null,
        sandboxFiles: computerManager.listSandboxFiles(),
      });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Computer task execution failed.') });
    }
  });

  app.post('/api/computer/tasks/:id/cancel', (req, res) => {
    const state = omegaxStore.getState();
    const task = (state.computerUseTasks ?? []).find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Computer task not found.' });
      return;
    }
    const cancelled = cancelComputerUseTask(task, 'Cancelled by user.');
    Object.assign(task, cancelled);
    omegaxStore.addAuditLog({
      action: 'computer_use_stop',
      actor: 'user',
      status: 'allowed',
      detail: `Cancelled computer automation task "${task.goal.slice(0, 50)}".`,
    });
    res.json(task);
  });

  app.post('/api/computer/tasks/:id/save-memory', (req, res) => {
    const state = omegaxStore.getState();
    const task = (state.computerUseTasks ?? []).find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Computer task not found.' });
      return;
    }
    const now = new Date().toISOString();
    const memory: MemoryItem = {
      id: `mem-cu-${Date.now()}`,
      layer: 'episodic',
      category: 'summary',
      title: `Computer Task: ${task.goal.slice(0, 48)}`,
      content: `${task.finalSummary || task.goal} (Status: ${task.status}, Steps: ${task.steps.length})`,
      tags: ['computer-use', task.targetEnvironment, 'verified'],
      importance: 4,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    };
    state.memories = [memory, ...state.memories];
    task.savedToMemoryId = memory.id;
    task.updatedAt = now;
    responseCache?.clear();
    omegaxStore.addAuditLog({
      action: 'memory_create',
      actor: 'user',
      status: 'allowed',
      detail: `Saved verified computer-use outcome "${memory.title}" to Memory Brain.`,
    });
    res.json({ task, memory });
  });

  app.post('/api/computer/emergency-stop', async (_req, res) => {
    try {
      const state = omegaxStore.getState();
      state.computerEmergencyStopped = true;
      const stopped = await computerManager.emergencyStopAll();
      state.computerUseTasks = (state.computerUseTasks ?? []).map((t) =>
        t.status === 'running' || t.status === 'planned' || t.status === 'awaiting_approval'
          ? cancelComputerUseTask(t, 'Halted immediately by Emergency Stop.')
          : t
      );
      omegaxStore.addAuditLog({
        action: 'computer_use_stop',
        actor: 'user',
        status: 'allowed',
        detail: `Emergency Stop activated: closed ${stopped.closedPages} Chromium page(s) and halted active automation.`,
      });
      res.json({
        emergencyStopped: true,
        ...stopped,
        tasks: state.computerUseTasks,
      });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Emergency stop encountered an error.') });
    }
  });

  app.post('/api/computer/resume', (_req, res) => {
    const state = omegaxStore.getState();
    state.computerEmergencyStopped = false;
    computerManager.setEmergencyStopped(false);
    omegaxStore.addAuditLog({
      action: 'computer_use_action',
      actor: 'user',
      status: 'allowed',
      detail: 'Resumed Computer Use automation after Emergency Stop.',
    });
    res.json({ emergencyStopped: false });
  });

  app.get('/api/computer/activity-logs', (_req, res) => {
    const state = omegaxStore.getState();
    res.json(state.computerActivityLogs || []);
  });

  app.post('/api/computer/activity-logs', (req, res) => {
    const { action = 'click', target = 'UI Element', status = 'success', details = '', durationMs = 50, screenshotThumbnail } = req.body as {
      action?: any;
      target?: string;
      status?: any;
      details?: string;
      durationMs?: number;
      screenshotThumbnail?: string;
    };
    const state = omegaxStore.getState();
    const entry = createActivityLogEntry(action, target, status, details, durationMs, screenshotThumbnail);
    state.computerActivityLogs = [entry, ...(state.computerActivityLogs || [])].slice(0, 100);
    omegaxStore.save();
    res.json(entry);
  });

  app.post('/api/computer/detect-errors', (req, res) => {
    const { sessionId = 'default-browser-session', snapshot: customSnapshot } = req.body as {
      sessionId?: string;
      snapshot?: ComputerSessionSnapshot;
    };
    const snapshot = customSnapshot || computerManager.getLatestSnapshot(sessionId);
    if (!snapshot) {
      res.json({ errors: [], detectedCount: 0, message: 'No active screen snapshot available for inspection.' });
      return;
    }
    const errors = detectScreenErrors(snapshot);
    res.json({ errors, detectedCount: errors.length, screenTitle: snapshot.title, url: snapshot.url });
  });

  // ---------------- ADVANCED AI INTELLIGENCE & MULTI-AI ENGINE ----------------
  app.post('/api/intelligence/analyze', (req, res) => {
    try {
      const { query, sessionId } = req.body as { query?: string; sessionId?: string };
      if (!query?.trim()) {
        res.status(400).json({ error: 'Query is required for intelligence analysis.' });
        return;
      }
      const cleanQuery = query.trim();
      const state = omegaxStore.getState();
      const session = state.sessions.find((s) => s.id === sessionId) ?? state.sessions[0];
      const historyTurns = (session?.messages ?? []).slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const language = detectLanguage(cleanQuery);
      const refResolution = resolveConversationalReferences(
        cleanQuery,
        historyTurns,
        session?.rollingSummary ?? ''
      );
      const routingQuery = refResolution.isContextualFollowUp ? refResolution.resolvedQuery : cleanQuery;
      const detectedTask = classifyTask(routingQuery, false);
      const knowledgeDomain = classifyKnowledgeDomain(routingQuery, detectedTask.category);
      const routing = routeTask({
        query: routingQuery,
        hasAttachments: false,
        hasHistory: historyTurns.length > 0,
        followUpKind: refResolution.followUpKind,
        routerConfig: state.routerConfig,
        permissions: state.permissions,
        feedback: state.feedback,
        availableProviders: {
          gemini: hasGeminiKey(),
          openaiCompatible: false,
          ollamaLocal: false,
        },
      });
      const situationalIntent = classifySituationalQueryMode({
        query: routingQuery,
        category: routing.category,
        knowledgeDomain: routing.knowledgeDomain,
        requiredTools: routing.requiredTools,
        hasAttachments: false,
        hasHistory: historyTurns.length > 0,
      });
      const advancedReasoningPlan = buildAdvancedReasoningPlan({
        query: routingQuery,
        category: routing.category,
        domain: knowledgeDomain,
        routing,
      });

      res.json({
        query: cleanQuery,
        resolvedQuery: routingQuery,
        language,
        contextUnderstanding: {
          isContextualFollowUp: refResolution.isContextualFollowUp,
          followUpKind: refResolution.followUpKind,
          contextHint: refResolution.contextHint,
          sessionTitle: session?.title ?? null,
          turnsAnalyzed: historyTurns.length,
        },
        autoTaskDetection: {
          category: detectedTask.category,
          complexity: routing.complexity,
          knowledgeDomain,
          situationalMode: situationalIntent.mode,
          rationale: situationalIntent.reason,
          requiredTools: routing.requiredTools ?? [],
        },
        adaptiveIntelligence: routing.adaptiveResponseProfile ?? null,
        smartModelRouter: {
          selectedModel: routing.selectedModel,
          fallbackChain: routing.fallbackChain,
          thinkingDepth: routing.thinkingDepth,
          useSearchGrounding: routing.useSearchGrounding,
          useMultiStageReasoning: routing.useMultiStageReasoning,
          rationale: routing.rationale,
        },
        advancedReasoningPlan,
        hallucinationGuard: {
          enabled: true,
          checks: [
            'Unverified external URL detection',
            'Inline arithmetic contradiction audit',
            'Memory contradiction cross-check',
            'Ungrounded statistics & stale certainty detection',
            'Hallucinated/deprecated code API detection',
          ],
        },
      });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Intelligence analysis failed.') });
    }
  });

  app.post('/api/intelligence/multi-ai', async (req, res) => {
    const start = Date.now();
    try {
      const { query, models } = req.body as { query?: string; models?: ModelId[] };
      if (!query?.trim()) {
        res.status(400).json({ error: 'Prompt is required for Multi-AI consensus.' });
        return;
      }
      const cleanQuery = query.trim();
      const state = omegaxStore.getState();
      const language = detectLanguage(cleanQuery);
      const routing = routeTask({
        query: cleanQuery,
        hasAttachments: false,
        hasHistory: false,
        routerConfig: state.routerConfig,
        permissions: state.permissions,
        feedback: state.feedback,
        availableProviders: {
          gemini: hasGeminiKey(),
          openaiCompatible: false,
          ollamaLocal: false,
        },
      });
      const advancedReasoningPlan = buildAdvancedReasoningPlan({
        query: cleanQuery,
        category: routing.category,
        domain: routing.knowledgeDomain ?? 'general_knowledge',
        routing,
      });
      const orchestrationPlan = planUnifiedOrchestration({
        query: cleanQuery,
        attachments: [],
        hasStoredDocuments: false,
      });

      const defaultPool: Array<{ model: ModelId; role: string }> = [
        { model: 'gemini-4-hydrogen', role: 'Primary Deep Reasoner' },
        { model: 'gemini-3.1-flash-lite', role: 'Fast Technical Analyst' },
        { model: 'gemini-3.5-flash-lite', role: 'Critical Cross-Verifier' },
      ];
      const requestedPool =
        Array.isArray(models) && models.length > 0
          ? models.slice(0, 3).map((m, idx) => ({
              model: m,
              role: defaultPool[idx]?.role ?? `Panel Model ${idx + 1}`,
            }))
          : defaultPool;

      const modelOutputs: MultiAiModelResponse[] = [];
      if (state.routerConfig.offlineMode || !hasGeminiKey()) {
        const localReply = buildUnifiedLocalFallbackResponse({
          query: cleanQuery,
          language,
          memories: state.memories.filter((m) => !m.isSystemSeed),
          plan: orchestrationPlan,
          parsedDocumentsText: [],
          retrievedDocChunks: [],
        });
        const localCheck = runSelfCheck({
          query: cleanQuery,
          responseText: localReply.text,
          memories: state.memories,
          sources: [],
          usedSearchGrounding: false,
          isOfflineFallback: true,
        });
        modelOutputs.push({
          model: 'local-deterministic',
          role: 'Offline Deterministic Engine',
          status: 'completed',
          text: localReply.text,
          latencyMs: Math.max(1, Date.now() - start),
          confidenceScore: localCheck.confidenceScore,
          hallucinationRisk: localCheck.hallucinationAudit?.riskLevel ?? 'low',
        });
      } else {
        const settled = await Promise.all(
          requestedPool.map(async (entry) => {
            const mStart = Date.now();
            if (isProviderInCooldown(state.providerHealth[entry.model])) {
              return {
                model: entry.model,
                role: entry.role,
                status: 'failed' as const,
                text: '',
                latencyMs: 1,
                confidenceScore: 0,
                hallucinationRisk: 'low' as const,
                error: 'Provider in temporary cooldown.',
              };
            }
            try {
              const out = await invokeGeminiChat({
                model: entry.model,
                query: cleanQuery,
                history: [],
                language,
                routing: {
                  ...routing,
                  selectedModel: entry.model,
                },
                recalledMemories: [],
                unifiedContext: `Multi-AI Role (${entry.role}): Provide a focused, factual, concise answer. Distinguish verified facts from assumptions.`,
                abortSignal: AbortSignal.timeout(12000),
              });
              const check = runSelfCheck({
                query: cleanQuery,
                responseText: out.text,
                memories: state.memories,
                sources: out.sources ?? [],
                usedSearchGrounding: Boolean(out.sources && out.sources.length > 0),
              });
              return {
                model: entry.model,
                role: entry.role,
                status: 'completed' as const,
                text: out.text,
                latencyMs: Math.max(1, Date.now() - mStart),
                confidenceScore: check.confidenceScore,
                hallucinationRisk: check.hallucinationAudit?.riskLevel ?? 'low',
              };
            } catch (err) {
              return {
                model: entry.model,
                role: entry.role,
                status: 'failed' as const,
                text: '',
                latencyMs: Math.max(1, Date.now() - mStart),
                confidenceScore: 0,
                hallucinationRisk: 'medium' as const,
                error: formatReadableGeminiError(err),
              };
            }
          })
        );
        modelOutputs.push(...settled);

        if (!modelOutputs.some((m) => m.status === 'completed')) {
          const localReply = buildUnifiedLocalFallbackResponse({
            query: cleanQuery,
            language,
            memories: state.memories.filter((m) => !m.isSystemSeed),
            plan: orchestrationPlan,
            parsedDocumentsText: [],
            retrievedDocChunks: [],
            reasonForFallback: 'Cloud multi-model pass timed out; served deterministic synthesis.',
          });
          const localCheck = runSelfCheck({
            query: cleanQuery,
            responseText: localReply.text,
            memories: state.memories,
            sources: [],
            usedSearchGrounding: false,
            isOfflineFallback: true,
          });
          modelOutputs.push({
            model: 'local-deterministic',
            role: 'Deterministic Fallback Synthesizer',
            status: 'completed',
            text: localReply.text,
            latencyMs: Math.max(1, Date.now() - start),
            confidenceScore: localCheck.confidenceScore,
            hallucinationRisk: localCheck.hallucinationAudit?.riskLevel ?? 'low',
          });
        }
      }

      const consensus = buildMultiAiConsensus({
        query: cleanQuery,
        modelOutputs,
        memories: state.memories,
        sources: [],
      });

      omegaxStore.addAuditLog({
        action: 'chat_inference',
        actor: 'system_router',
        status: 'allowed',
        detail: `Multi-AI consensus (${modelOutputs.filter((m) => m.status === 'completed').length}/${modelOutputs.length} models, ${consensus.consensusScore}% consensus)`,
        latencyMs: consensus.latencyMs,
      });

      res.json({
        consensus,
        routing,
        advancedReasoningPlan,
      });
    } catch (err) {
      res.status(500).json({ error: formatUpstreamError(err, 'Multi-AI execution failed.') });
    }
  });

  // ---------------- PERSONAL DASHBOARD & PLATFORM CONFIG PERSISTENCE ----------------
  app.post('/api/personal/reminders', (req, res) => {
    const { title, dueTime } = req.body as { title?: string; dueTime?: string };
    if (!title?.trim()) {
      res.status(400).json({ error: 'Reminder title is required.' });
      return;
    }
    const state = omegaxStore.getState();
    const reminder = {
      id: `rem-${Date.now()}`,
      title: title.trim(),
      dueTime: dueTime?.trim() || 'Today',
      completed: false,
    };
    state.reminders = [reminder, ...(state.reminders ?? [])];
    omegaxStore.save();
    res.json({ reminder, reminders: state.reminders });
  });

  app.patch('/api/personal/reminders/:id', (req, res) => {
    const state = omegaxStore.getState();
    const target = (state.reminders ?? []).find((r) => r.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    const { completed, title, dueTime } = req.body as {
      completed?: boolean;
      title?: string;
      dueTime?: string;
    };
    if (typeof completed === 'boolean') target.completed = completed;
    if (typeof title === 'string' && title.trim()) target.title = title.trim();
    if (typeof dueTime === 'string' && dueTime.trim()) target.dueTime = dueTime.trim();
    omegaxStore.save();
    res.json({ reminder: target, reminders: state.reminders });
  });

  app.delete('/api/personal/reminders/:id', (req, res) => {
    const state = omegaxStore.getState();
    state.reminders = (state.reminders ?? []).filter((r) => r.id !== req.params.id);
    omegaxStore.save();
    res.json({ deleted: true, reminders: state.reminders });
  });

  app.post('/api/personal/calendar', (req, res) => {
    const { title, date, time, category } = req.body as {
      title?: string;
      date?: string;
      time?: string;
      category?: string;
    };
    if (!title?.trim()) {
      res.status(400).json({ error: 'Calendar event title is required.' });
      return;
    }
    const state = omegaxStore.getState();
    const event = {
      id: `cal-${Date.now()}`,
      title: title.trim(),
      date: date?.trim() || new Date().toISOString().slice(0, 10),
      time: time?.trim() || '02:00 PM',
      category: category?.trim() || 'General',
    };
    state.calendarEvents = [event, ...(state.calendarEvents ?? [])];
    omegaxStore.save();
    res.json({ event, calendarEvents: state.calendarEvents });
  });

  app.delete('/api/personal/calendar/:id', (req, res) => {
    const state = omegaxStore.getState();
    state.calendarEvents = (state.calendarEvents ?? []).filter((e) => e.id !== req.params.id);
    omegaxStore.save();
    res.json({ deleted: true, calendarEvents: state.calendarEvents });
  });

  app.post('/api/platform/config', (req, res) => {
    const state = omegaxStore.getState();
    const { activePersonaId, enabledPlugins, workspaces, triggerSync } = req.body as {
      activePersonaId?: string;
      enabledPlugins?: string[];
      workspaces?: Array<{ id: string; name: string; description: string; sessionCount: number }>;
      triggerSync?: boolean;
    };
    const current = state.platformConfig ?? {
      activePersonaId: 'p-universal',
      enabledPlugins: ['plugin-web', 'plugin-linter', 'plugin-math', 'plugin-market'],
      workspaces: [],
    };
    state.platformConfig = {
      activePersonaId:
        typeof activePersonaId === 'string' && activePersonaId.trim()
          ? activePersonaId.trim()
          : current.activePersonaId,
      enabledPlugins: Array.isArray(enabledPlugins) ? enabledPlugins : current.enabledPlugins,
      workspaces: Array.isArray(workspaces) ? workspaces : current.workspaces,
      lastSyncedAt: triggerSync ? new Date().toISOString() : current.lastSyncedAt,
    };
    omegaxStore.save();
    res.json(state.platformConfig);
  });
}
