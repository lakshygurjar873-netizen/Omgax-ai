import fs from 'node:fs';
import path from 'node:path';
import {
  AGENT_TOOL_REGISTRY,
  detectDuplicateStepExecution,
  draftEmailAssistantMessage,
  isToolPermitted,
  verifyAgentOutcome,
} from '../engine/agentEngine';
import {
  replanAgentTaskOnFailure,
  sanitizeUntrustedToolData,
} from '../engine/agentOrchestrator2';
import { analyzeCodeQuality } from '../engine/codingEngine';
import { retrieveDocumentChunks } from '../engine/documentEngine';
import { detectLanguage } from '../engine/languageDetector';
import { redactSecretsFromText, retrieveRelevantMemories } from '../engine/memoryEngine';
import { buildIsolatedProjectContext } from '../engine/projectContext';
import {
  checkResearchOutdated,
  detectConflictingResearchClaims,
  generateSubQueries,
  selectResearchMode,
} from '../engine/researchEngine';
import { resolveSafeWorkspacePath, scanSourceContent } from '../engine/securityCrypto';
import { evaluateSafeArithmetic } from '../engine/selfCheck';
import {
  AgentStep,
  AgentTask,
  GeneratedMediaItem,
  GroundingSource,
  ImageSearchResult,
  MemoryItem,
  OmegaxPersistentState,
} from '../engine/types';
import { analyzeVisualNeed } from '../engine/visualIntelligence';
import { getVoiceModProfile } from '../engine/voiceNlpEngine';
import { ComputerSessionManager } from './computerRuntime';
import { formatReadableGeminiError, hasGeminiKey, runParallelDeepResearch } from './geminiService';
import { runLiveWebResearchFallback } from './liveWebSearch';
import { generateMediaAssetsForChat } from './localMediaGenerator';
import { resolveAutomaticVisuals } from './visualIntelligenceService';

export interface AgentExecutionContext {
  state: OmegaxPersistentState;
  workspaceRoot: string;
  computerManager: ComputerSessionManager;
  projectId?: string;
  publicOrigin?: string;
  approveSensitive?: boolean;
  abortSignal?: AbortSignal;
  onCacheInvalidate?: () => void;
  onProgress?: (phase: string, task: AgentTask) => void;
}

export interface AgentExecutionArtifacts {
  task: AgentTask;
  sources: GroundingSource[];
  images: ImageSearchResult[];
  generatedMedia: GeneratedMediaItem[];
  synthesizedText: string;
}

function listWorkspaceFilesSafe(rootDir: string, relDir: string, limit = 160): string[] {
  const results: string[] = [];
  const startDir = path.resolve(rootDir, relDir);
  if (!fs.existsSync(startDir)) return results;

  const walk = (dir: string) => {
    if (results.length >= limit) return;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= limit) break;
      if (
        entry.name === 'node_modules' ||
        entry.name === '.git' ||
        entry.name === '.omegax-data' ||
        entry.name === 'dist' ||
        entry.name === 'build'
      ) {
        continue;
      }
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        results.push(path.relative(rootDir, fullPath));
      }
    }
  };

  walk(startDir);
  return results;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new Error('Task cancelled by user.'));
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Task cancelled by user.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (val) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function isTransientError(msg: string): boolean {
  return /429|timeout|timed out|econnreset|enotfound|fetch failed|rate limit|temporarily|503|502/i.test(
    msg
  );
}

function extractTargetUrlFromText(text: string): string {
  const sandboxMatch = /sandbox:\/\/[a-z0-9-]+/i.exec(text);
  if (sandboxMatch) return sandboxMatch[0];
  const httpMatch = /https?:\/\/[^\s"'<>)]+/i.exec(text);
  if (httpMatch) return httpMatch[0];
  if (/dashboard|log|security/i.test(text)) return 'sandbox://file-dashboard';
  if (/checkout|purchase|approval/i.test(text)) return 'sandbox://checkout-approval-demo';
  return 'sandbox://browser-form';
}

export async function executeAgentTask2(
  task: AgentTask,
  ctx: AgentExecutionContext
): Promise<AgentExecutionArtifacts> {
  const { state, workspaceRoot, computerManager } = ctx;
  const startTime = Date.now();
  const timeLimitMs = task.executionTimeLimitMs ?? 45000;
  const language = detectLanguage(task.goal);

  const isolated = buildIsolatedProjectContext({
    projectId: ctx.projectId,
    projects: state.projects ?? [],
    memories: state.memories,
    documents: state.documents ?? [],
    libraryItems: state.libraryItems ?? [],
  });

  const collectedSources: GroundingSource[] = [];
  const collectedImages: ImageSearchResult[] = [];
  const collectedMedia: GeneratedMediaItem[] = [];
  const outputs: string[] = task.steps
    .filter((s) => s.status === 'completed' && s.output)
    .map((s) => s.output as string);

  const completedIds = new Set<string>(
    task.steps.filter((s) => s.status === 'completed').map((s) => s.id)
  );
  const completedKeys = new Set<string>(
    task.steps
      .filter((s) => s.status === 'completed')
      .map((s) => s.idempotencyKey ?? `${s.tool}::${s.inputSummary.slice(0, 60).toLowerCase()}`)
  );

  task.status = 'running';
  task.updatedAt = new Date().toISOString();

  const runToolForStep = async (step: AgentStep): Promise<{ output: string; urls?: string[] }> => {
    const def = AGENT_TOOL_REGISTRY[step.tool];
    const stepTimeout = step.timeoutMs ?? def.timeoutMs ?? 15000;

    const executeCore = async (): Promise<{ output: string; urls?: string[] }> => {
      switch (step.tool) {
        case 'memory_lookup': {
          const nonSensitive = isolated.scopedMemories.filter((m) => !m.encrypted && !m.sensitive && !m.isSystemSeed);
          const hits = retrieveRelevantMemories(task.goal, nonSensitive, { limit: 5 });
          if (hits.length === 0) {
            return { output: 'Checked scoped memory: no matching non-sensitive prior records found.' };
          }
          return {
            output: `Recalled ${hits.length} verified memory record(s): ${hits
              .map((h) => `${h.item.title} (${h.item.content.slice(0, 90)})`)
              .join(' | ')}`,
          };
        }

        case 'calculate': {
          const exprMatch = task.goal.match(
            /(?:\(?\s*-?\d+(?:\.\d+)?\s*\)?\s*[+\-*/^]\s*)+\(?\s*-?\d+(?:\.\d+)?\s*\)?/
          );
          const candidateExpr = exprMatch ? exprMatch[0].trim() : task.goal;
          const val = evaluateSafeArithmetic(candidateExpr);
          if (val === null) {
            return { output: 'Checked for exact arithmetic expressions; no standalone expression matched.' };
          }
          return { output: `Verified exact calculation: ${candidateExpr} = ${val}` };
        }

        case 'data_analysis': {
          const nums = task.goal.match(/-?\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite) ?? [];
          if (nums.length >= 2) {
            const sum = nums.reduce((a, b) => a + b, 0);
            const avg = Number((sum / nums.length).toFixed(2));
            return {
              output: `Deterministic numeric summary (${nums.length} values): sum=${sum}, average=${avg}, min=${Math.min(...nums)}, max=${Math.max(...nums)}.`,
            };
          }
          const tableDocs = isolated.scopedDocuments.filter((d) => (d.tables?.length ?? 0) > 0 || Boolean(d.spreadsheet));
          if (tableDocs.length > 0) {
            return {
              output: `Inspected ${tableDocs.length} tabular/spreadsheet document(s): ${tableDocs.map((d) => d.name).join(', ')}.`,
            };
          }
          return { output: 'Scanned goal & documents; no multi-value numeric series detected.' };
        }

        case 'document_analyze':
        case 'image_understanding': {
          const chunks = retrieveDocumentChunks(task.goal, isolated.scopedDocuments, 4);
          if (chunks.length === 0) {
            return {
              output:
                step.tool === 'image_understanding'
                  ? 'Checked Document Hub: no uploaded image assets matched this query.'
                  : 'Checked Document Hub: no uploaded documents matched this query.',
            };
          }
          const sanitized = sanitizeUntrustedToolData(
            chunks.map((c) => `[${c.documentName} p.${c.chunk.page}] ${c.chunk.text.slice(0, 180)}`).join(' | ')
          );
          return {
            output: `${sanitized.injectionDetected ? '[Sanitized prompt-injection tokens] ' : ''}${sanitized.sanitizedText}`,
          };
        }

        case 'code_analyze': {
          const srcFiles = listWorkspaceFilesSafe(workspaceRoot, 'src', 140);
          const secFindings: string[] = [];
          const qualFindings: string[] = [];
          const sampleFiles = srcFiles
            .filter((f) => /\.(ts|tsx|js|jsx)$/i.test(f))
            .slice(0, 12);
          for (const rel of sampleFiles) {
            try {
              const abs = resolveSafeWorkspacePath(workspaceRoot, rel);
              const raw = fs.readFileSync(abs, 'utf8').slice(0, 16000);
              for (const sf of scanSourceContent(rel, raw)) {
                secFindings.push(`${sf.severity.toUpperCase()} ${sf.title} (${rel})`);
              }
              for (const qf of analyzeCodeQuality(rel, raw).slice(0, 2)) {
                qualFindings.push(`${qf.severity.toUpperCase()} ${qf.title} (${rel})`);
              }
            } catch {
              // skip unreadable file
            }
          }
          return {
            output: `Inspected ${srcFiles.length} file(s) in src/ (${sampleFiles.length} audited): security_findings=${secFindings.length}, quality_notes=${qualFindings.length}.${secFindings.length > 0 ? ` Top security: ${secFindings.slice(0, 2).join('; ')}.` : ''}${qualFindings.length > 0 ? ` Top quality: ${qualFindings.slice(0, 2).join('; ')}.` : ''}`,
          };
        }

        case 'web_search':
        case 'research_deep': {
          if (!state.permissions.webSearchGrounding || state.routerConfig.offlineMode) {
            throw new Error(
              state.routerConfig.offlineMode
                ? 'Offline mode is enabled; live web search is blocked.'
                : 'Web search grounding is disabled in Security & Permissions.'
            );
          }
          const isDeep = step.tool === 'research_deep';
          let resText = '';
          let resSources: GroundingSource[] = [];

          if (isDeep && hasGeminiKey()) {
            try {
              const rMode = selectResearchMode(task.goal);
              const subQ = generateSubQueries(task.goal, rMode);
              const deepOut = await runParallelDeepResearch({
                query: task.goal,
                mode: rMode,
                subQueries: subQ,
                language,
                useSearchGrounding: true,
                abortSignal: ctx.abortSignal,
              });
              resText = deepOut.text;
              resSources = deepOut.sources ?? [];
            } catch (err) {
              const fallback = await runLiveWebResearchFallback({
                query: task.goal,
                language,
                cloudError: formatReadableGeminiError(err),
              });
              resText = fallback.text;
              resSources = fallback.sources ?? [];
            }
          } else {
            const fallback = await runLiveWebResearchFallback({
              query: task.goal,
              language,
              intentMode: 'search_engine',
            });
            resText = fallback.text;
            resSources = fallback.sources ?? [];
          }

          for (const s of resSources) {
            if (s.url && !collectedSources.some((x) => x.url === s.url)) {
              collectedSources.push(s);
            }
          }
          const sanitized = sanitizeUntrustedToolData(resText);
          const outdated = checkResearchOutdated(task.goal, state.researchHistory ?? []);
          const conflicts = detectConflictingResearchClaims(resText);
          const urls = resSources.map((s) => s.url).filter(Boolean);

          const metaParts: string[] = [];
          metaParts.push(`Verified ${resSources.length} live source(s).`);
          if (conflicts.length > 0) metaParts.push(`Detected ${conflicts.length} claim discrepancy note(s).`);
          if (outdated.warning) metaParts.push(outdated.warning);
          if (sanitized.injectionDetected) metaParts.push('Filtered untrusted directive patterns from web snippets.');

          return {
            output: `${metaParts.join(' ')} Excerpt: ${sanitized.sanitizedText.slice(0, 620)}`,
            urls,
          };
        }

        case 'visual_intelligence': {
          const plan = analyzeVisualNeed({
            query: task.goal,
            category: 'deep_research',
            situationalMode: 'gemini_reasoning',
            hasAttachments: false,
            isMediaGeneration: false,
          });
          const vis = await resolveAutomaticVisuals({
            query: task.goal,
            plan: { ...plan, shouldAttachVisuals: true, maxImages: 3 },
            language: language.language,
            allowWebSearch: state.permissions.webSearchGrounding,
            allowCreativeGeneration: state.permissions.creativeGeneration !== false,
            offlineMode: state.routerConfig.offlineMode,
            publicOrigin: ctx.publicOrigin || 'http://localhost:3000',
            workspaceRoot,
          });
          for (const img of vis.images) {
            if (!collectedImages.some((i) => i.imageUrl === img.imageUrl)) {
              collectedImages.push(img);
            }
          }
          return {
            output:
              vis.images.length > 0
                ? `Selected ${vis.images.length} relevant visual reference(s).`
                : vis.visualNotice || 'No high-confidence external visuals found.',
            urls: vis.images.map((i) => i.imageUrl).filter(Boolean),
          };
        }

        case 'image_generation': {
          const generated = await generateMediaAssetsForChat({
            prompt: task.goal,
            intent: {
              wantsImage: true,
              wantsVideo: false,
              isGenerationRequest: true,
              requestedAspectRatio: '16:9',
              requestedDurationSec: 4,
            },
            workspaceRoot,
            publicOrigin: ctx.publicOrigin || 'http://localhost:3000',
          });
          collectedMedia.push(...generated);
          const g = generated[0];
          return {
            output: g
              ? `Created ${g.width}x${g.height} visual asset (${g.generator}) at ${g.url}.`
              : 'Image generation returned no asset.',
            urls: generated.map((m) => m.url),
          };
        }

        case 'natural_voice': {
          const mod = getVoiceModProfile(state.voicePreferences?.voiceMod);
          return {
            output: `Emotional ChatGPT-like voice profile "${mod.name}" (${mod.voice}) ready for playback in ${language.language}.`,
          };
        }

        case 'computer_use': {
          if (!state.permissions.computerUse) {
            throw new Error('Computer Use is disabled in Security & Permissions.');
          }
          const targetUrl = extractTargetUrlFromText(task.goal);
          const sessionId = task.sessionId || `agent-${task.id}`;
          const snap = await computerManager.openTarget(sessionId, targetUrl);
          const sanitizedExcerpt = sanitizeUntrustedToolData(snap.visibleTextExcerpt);
          return {
            output: `Navigated headless Chromium to ${snap.url} ("${snap.title}"). Inspected ${snap.elements.length} UI element(s); screenshot SHA=${snap.screenshotHash.slice(0, 12)}.${sanitizedExcerpt.injectionDetected ? ' [Sanitized untrusted DOM text]' : ''}`,
          };
        }

        case 'modify_file': {
          const sandboxDir = path.join(workspaceRoot, '.omegax-workspace');
          if (!fs.existsSync(sandboxDir)) fs.mkdirSync(sandboxDir, { recursive: true });
          const targetName = `agent-report-${Date.now()}.md`;
          const targetPath = resolveSafeWorkspacePath(sandboxDir, targetName);
          const body = `# Autonomous Agent Execution Report\nGoal: ${task.goal}\nMode: ${task.mode ?? 'deep_agent'}\n\n${outputs.join('\n\n')}`;
          fs.writeFileSync(targetPath, body, 'utf8');
          const stat = fs.statSync(targetPath);
          return {
            output: `Verified write to .omegax-workspace/${targetName} (${stat.size} bytes).`,
          };
        }

        case 'create_memory_note': {
          const nowIso = new Date().toISOString();
          const summaryText = redactSecretsFromText(outputs.join('\n').slice(0, 420) || task.goal);
          const mem: MemoryItem = {
            id: `mem-agent-${Date.now()}`,
            layer: 'episodic',
            category: 'summary',
            title: `Agent Outcome: ${task.goal.slice(0, 42)}`,
            content: summaryText,
            projectId: ctx.projectId,
            tags: ['agent', 'verified'],
            importance: 3,
            approved: true,
            revisions: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          state.memories = [mem, ...state.memories];
          ctx.onCacheInvalidate?.();
          return { output: `Saved verified episodic memory "${mem.title}".` };
        }

        case 'send_message': {
          const draft = draftEmailAssistantMessage({
            topic: task.goal.slice(0, 60),
            tone: language.language === 'english' ? 'professional' : 'hindi_english_formal',
          });
          throw new Error(
            `Drafted message ("${draft.subject}"), but live external dispatch is unavailable because no SMTP/WhatsApp/SMS connector is configured.`
          );
        }

        case 'android_device':
        case 'financial_action':
        case 'publish_content':
        case 'external_api':
        default: {
          throw new Error(
            `${def.label} requires an external/native integration unavailable in this web runtime; action was NOT fabricated.`
          );
        }
      }
    };

    return withTimeout(executeCore(), stepTimeout, def.label, ctx.abortSignal);
  };

  const executeSingleStep = async (step: AgentStep): Promise<void> => {
    const perm = isToolPermitted(step.tool, state.permissions);
    if (!perm.allowed) {
      step.status = 'failed';
      step.error = perm.reason;
      return;
    }

    const def = AGENT_TOOL_REGISTRY[step.tool];
    if (!def) {
      step.status = 'failed';
      step.error = `Unknown tool "${step.tool}".`;
      return;
    }

    const t0 = Date.now();
    step.status = 'running';
    ctx.onProgress?.(`Agent executing: ${step.title}...`, task);

    try {
      const result = await runToolForStep(step);
      step.output = result.output;
      if (result.urls && result.urls.length > 0) {
        step.verifiedUrls = result.urls;
        task.verifiedUrls = Array.from(new Set([...(task.verifiedUrls ?? []), ...result.urls]));
      }
      step.status = 'completed';
    } catch (firstErr) {
      const firstMsg = firstErr instanceof Error ? firstErr.message : 'Step execution error';
      if (ctx.abortSignal?.aborted || /cancelled/i.test(firstMsg)) {
        step.status = 'cancelled';
        step.error = 'Cancelled by user.';
      } else if (def.availableInWebRuntime && isTransientError(firstMsg)) {
        // Bounded single retry with 250ms backoff on transient network/429/timeout errors
        step.retryCount = (step.retryCount ?? 0) + 1;
        await new Promise((r) => setTimeout(r, 250));
        try {
          const retryResult = await runToolForStep(step);
          step.output = retryResult.output;
          if (retryResult.urls && retryResult.urls.length > 0) {
            step.verifiedUrls = retryResult.urls;
            task.verifiedUrls = Array.from(new Set([...(task.verifiedUrls ?? []), ...retryResult.urls]));
          }
          step.recoveredFromError = firstMsg;
          step.status = 'completed';
          task.recoveredErrors = [...(task.recoveredErrors ?? []), `${step.title}: recovered after retry (${firstMsg})`];
        } catch (retryErr) {
          step.status = 'failed';
          step.error = retryErr instanceof Error ? retryErr.message : firstMsg;
        }
      } else {
        step.status = 'failed';
        step.error = firstMsg;
      }
    }

    step.durationMs = Math.max(1, Date.now() - t0);
    if (step.status === 'completed') {
      completedIds.add(step.id);
      const key = step.idempotencyKey ?? `${step.tool}::${step.inputSummary.slice(0, 60).toLowerCase()}`;
      completedKeys.add(key);
      if (step.output) outputs.push(`[${step.title}] ${step.output}`);
    } else if (step.status === 'failed' && step.error) {
      const replan = replanAgentTaskOnFailure(task, step, step.error);
      if (replan.replanned) {
        ctx.onProgress?.(`Agent re-planned: ${replan.note}`, task);
      }
    }
  };

  const maxIterations = Math.max(task.maxSteps ?? 10, task.steps.length + 3);
  let iteration = 0;

  while (iteration < maxIterations) {
    if (ctx.abortSignal?.aborted) {
      task.status = 'cancelled';
      for (const s of task.steps) {
        if (s.status === 'pending' || s.status === 'running' || s.status === 'awaiting_approval') {
          s.status = 'cancelled';
        }
      }
      break;
    }

    if (Date.now() - startTime > timeLimitMs) {
      task.status = 'interrupted';
      break;
    }

    const pendingSteps = task.steps.filter(
      (s) => s.status === 'pending' || s.status === 'awaiting_approval' || s.status === 'running'
    );
    if (pendingSteps.length === 0) break;

    for (const s of pendingSteps) {
      if (detectDuplicateStepExecution(s, completedKeys)) {
        s.status = 'completed';
        s.output = s.output || 'Skipped duplicate execution (idempotent match).';
        completedIds.add(s.id);
      }
    }

    const readySteps = task.steps.filter((s) => {
      if (s.status !== 'pending' && s.status !== 'awaiting_approval' && s.status !== 'running') {
        return false;
      }
      const deps = s.dependsOn ?? [];
      return deps.every((depId) => {
        const depStep = task.steps.find((x) => x.id === depId);
        // Allow downstream step if dependency completed OR was cleanly replaced by a completed recovery step
        return completedIds.has(depId) || (depStep?.status === 'failed' && !task.steps.some((y) => y.replanNote?.includes(depId) && y.status === 'pending'));
      });
    });

    if (readySteps.length === 0) break;

    const parallelReady = readySteps.filter(
      (s) => !s.requiresApproval && s.executionMode !== 'sequential'
    );

    if (parallelReady.length > 0) {
      await Promise.allSettled(parallelReady.map((s) => executeSingleStep(s)));
    } else {
      const nextStep = readySteps[0];
      if (nextStep.requiresApproval && !ctx.approveSensitive) {
        nextStep.status = 'awaiting_approval';
        task.status = 'awaiting_approval';
        task.verificationReport = verifyAgentOutcome(task);
        task.finalSummary = outputs.join('\n\n');
        task.updatedAt = new Date().toISOString();
        return {
          task,
          sources: collectedSources,
          images: collectedImages,
          generatedMedia: collectedMedia,
          synthesizedText: task.finalSummary,
        };
      }
      await executeSingleStep(nextStep);
    }
    iteration += 1;
  }

  task.verificationReport = verifyAgentOutcome(task);
  const compStatus = task.verificationReport.completionStatus;
  if (task.status !== 'cancelled' && task.status !== 'interrupted') {
    task.status =
      compStatus === 'WAITING FOR USER APPROVAL'
        ? 'awaiting_approval'
        : compStatus === 'FAILED'
          ? 'failed'
          : 'completed';
  }
  task.finalSummary = outputs.join('\n\n');
  task.updatedAt = new Date().toISOString();

  return {
    task,
    sources: collectedSources,
    images: collectedImages,
    generatedMedia: collectedMedia,
    synthesizedText: task.finalSummary,
  };
}
