import { AGENT_MODES, AGENT_TOOL_REGISTRY, buildMultiAgentCollaborationPlan } from './agentEngine';
import {
  AgentIntentType,
  AgentModeId,
  AgentRole,
  AgentStep,
  AgentTask,
  AgentToolName,
} from './types';

export interface IntentClassificationContext {
  hasAttachments?: boolean;
  hasDocuments?: boolean;
  hasHistory?: boolean;
  isVoiceTurn?: boolean;
  executionMode?: 'auto' | 'web_search' | 'deep_research';
}

export interface AgentIntentClassification {
  intentType: AgentIntentType;
  shouldActivateAgent: boolean;
  mode: AgentModeId;
  confidence: number;
  rationale: string;
  requiresExternalConfirmation: boolean;
}

const SIMPLE_CASUAL_REGEX =
  /^(?:hi+|hii+|hello+|hey+|namaste|namaskar|pranam|kaise\s+ho|kya\s+haal\s+hai|good\s+(?:morning|afternoon|evening|night)|thanks|thank\s+you|shukriya|bye|ok|okay|thik\s+hai)[!.\s?]*$/iu;

const CREATOR_QUERY_REGEX =
  /\b(?:who\s+(?:created|made|built|developed|trained)\s+you|tumhe(?:n)?\s+kisne\s+banaya|kisne\s+banaya|your\s+creator|aapko\s+kisne\s+banaya)\b/iu;

const PURE_CLOCK_QUERY_REGEX =
  /^(?:what\s+(?:time|is\s+the\s+time)|current\s+time|abhi\s+(?:kya|kitna)\s+(?:time|baje|samay)|time\s+kya\s+hua)[?\s!]*$/iu;

const SIMPLE_ARITHMETIC_REGEX =
  /^\s*(?:what\s+is\s+|calculate\s+)?[\d\s+\-*/().×÷%=^]+(?:kitna\s+hota\s+hai)?[?\s]*$/iu;

const EXTERNAL_SENSITIVE_ACTION_REGEX =
  /\b(?:send\s+(?:an?\s+)?(?:email|sms|message|whatsapp)|email\s+bhej|message\s+send|buy\b|purchase\b|checkout\b|pay\b|transfer\s+money|publish\b|tweet\b|deploy\s+publicly|delete\s+file|modify\s+file|write\s+file|overwrite\s+file|security\s+settings|set\s+alarm|turn\s+on\s+wi-?fi|toggle\s+bluetooth)\b|फाइल\s*(?:बदलें|हटाएं|लिखें)|ईमेल\s*भेज/iu;

const COMPUTER_INTERACTION_REGEX =
  /\b(?:sandbox:\/\/|computer\s+use|browser\s+automation|headless\s+browser|open\s+(?:the\s+)?(?:url|webpage|website|page|dashboard|form)|click\s+(?:the\s+)?button|fill\s+(?:the\s+)?form|inspect\s+(?:the\s+)?dom|capture\s+screenshot|ui\s+automation|browser\s+agent)\b/iu;

const CODING_DEBUGGING_REGEX =
  /\b(?:stack\s*trace|debug|bug|error\s+in\s+code|typescript|javascript|kotlin|python|rust|refactor|audit\s+code|security\s+scan|inspect\s+workspace|architecture|unit\s+test|compile|lint|build\s+error|fix\s+function)\b|कोड\s*(?:जांच|ठीक|बनाओ)/iu;

const COMPLEX_RESEARCH_REGEX =
  /\b(?:deep\s+research|multi-?source|cross-?verify|fact\s*-?check|compare\s+.+\s+(?:and|vs|versus)|full\s+research\s+report|literature\s+review|verified\s+sources|conflicts?\s+between\s+sources|latest\s+.+\s+(?:analysis|benchmarks?|trends?))\b|डीप\s*रिसर्च|विस्तृत\s*रिपोर्ट|गहन\s*अध्ययन/iu;

const DATA_ANALYSIS_REGEX =
  /\b(?:data\s+analysis|analyze\s+(?:this\s+)?(?:data|numbers|metrics|csv|budget|expenses|trend)|calculate\s+.+\s+(?:and|then|plus)|budget\s+breakdown|average|variance|growth\s+rate|kpi|roi|statistics)\b/iu;

const DOCUMENT_PROCESSING_REGEX =
  /\b(?:analyze\s+(?:this\s+)?(?:document|pdf|file|spreadsheet|csv)|summarize\s+(?:uploaded|attached)|extract\s+from\s+(?:pdf|doc|file)|compare\s+documents)\b/iu;

const MULTI_STEP_WORKFLOW_REGEX =
  /\b(?:step\s+by\s+step\s+execute|multi-?step|autonomous\s+agent|run\s+agent|plan\s+and\s+execute|research\s+.+\s+and\s+(?:save|write|create|summarize|calculate)|analyze\s+.+\s+and\s+(?:save|write|verify|fix)|check\s+.+\s+then\s+|first\s+.+\s+then\s+)\b/iu;

const EXPLICIT_AGENT_REQUEST_REGEX =
  /\b(?:use\s+(?:autonomous\s+)?agent|agent\s+mode|plan\s+and\s+run|execute\s+workflow|multi-agent|verify\s+each\s+step)\b/iu;

const EDUCATIONAL_REGEX =
  /\b(?:study\s+plan|exam\s+prep|roadmap|tution|tuition|quiz|practice\s+questions|syllabus|derive|step\s+by\s+step\s+lesson)\b|ट्यूशन|परीक्षा|सिलेबस/iu;

const CREATIVE_REGEX =
  /\b(?:storyboard|generate\s+(?:an?\s+)?(?:image|video|music|diagram)|create\s+(?:an?\s+)?(?:illustration|poster|logo|artwork)|script\s+and\s+scenes)\b/iu;

export function classifyAgentIntent(
  query: string,
  context: IntentClassificationContext = {}
): AgentIntentClassification {
  const clean = query.trim();
  const wordCount = clean.split(/\s+/).filter(Boolean).length;

  // 1. Protect simple casual / identity / clock / short arithmetic from heavy agent overhead
  if (
    !EXPLICIT_AGENT_REQUEST_REGEX.test(clean) &&
    !context.hasAttachments &&
    (SIMPLE_CASUAL_REGEX.test(clean) ||
      CREATOR_QUERY_REGEX.test(clean) ||
      PURE_CLOCK_QUERY_REGEX.test(clean) ||
      (SIMPLE_ARITHMETIC_REGEX.test(clean) && wordCount <= 10))
  ) {
    return {
      intentType: 'simple_conversation',
      shouldActivateAgent: false,
      mode: 'quick_agent',
      confidence: 0.96,
      rationale: 'Direct conversational, identity, or single-step arithmetic turn; no heavy agent workflow needed.',
      requiresExternalConfirmation: false,
    };
  }

  const requiresExternalConfirmation = EXTERNAL_SENSITIVE_ACTION_REGEX.test(clean);

  // 2. Computer interaction tasks
  if (COMPUTER_INTERACTION_REGEX.test(clean)) {
    return {
      intentType: 'computer_interaction',
      shouldActivateAgent: true,
      mode: 'computer_agent',
      confidence: 0.92,
      rationale: 'Requires Chromium sandbox navigation, UI/DOM inspection, and verified action steps.',
      requiresExternalConfirmation,
    };
  }

  // 3. External tools / sensitive actions
  if (requiresExternalConfirmation) {
    return {
      intentType: 'external_tools',
      shouldActivateAgent: true,
      mode: MULTI_STEP_WORKFLOW_REGEX.test(clean) ? 'deep_agent' : 'quick_agent',
      confidence: 0.91,
      rationale: 'Involves an external or sensitive operation gated by explicit human confirmation.',
      requiresExternalConfirmation: true,
    };
  }

  // 4. Coding & workspace diagnostics
  const hasCoding = CODING_DEBUGGING_REGEX.test(clean);
  const hasResearch = COMPLEX_RESEARCH_REGEX.test(clean) || context.executionMode === 'deep_research';
  const hasData = DATA_ANALYSIS_REGEX.test(clean);
  const hasDocs = DOCUMENT_PROCESSING_REGEX.test(clean) || Boolean(context.hasAttachments);
  const hasMultiStep = MULTI_STEP_WORKFLOW_REGEX.test(clean) || EXPLICIT_AGENT_REQUEST_REGEX.test(clean);

  if (hasCoding && (hasMultiStep || /\b(?:audit|inspect|workspace|refactor|security|scan|verify|debug)\b/iu.test(clean))) {
    return {
      intentType: 'coding_debugging',
      shouldActivateAgent: true,
      mode: hasResearch || hasMultiStep ? 'deep_agent' : 'coding_agent',
      confidence: 0.9,
      rationale: 'Coding and workspace inspection task requiring file analysis, static checks, and verification.',
      requiresExternalConfirmation: false,
    };
  }

  if (hasResearch) {
    return {
      intentType: 'complex_research',
      shouldActivateAgent: true,
      mode: hasMultiStep ? 'deep_agent' : 'research_agent',
      confidence: 0.89,
      rationale: 'Multi-source research goal requiring cross-verification, claim comparison, and citation checks.',
      requiresExternalConfirmation: false,
    };
  }

  if (hasDocs) {
    return {
      intentType: 'document_processing',
      shouldActivateAgent: Boolean(hasMultiStep || EXPLICIT_AGENT_REQUEST_REGEX.test(clean)),
      mode: 'analysis_agent',
      confidence: 0.86,
      rationale: 'Document analysis and evidence extraction task.',
      requiresExternalConfirmation: false,
    };
  }

  if (hasData) {
    return {
      intentType: 'data_analysis',
      shouldActivateAgent: Boolean(hasMultiStep || EXPLICIT_AGENT_REQUEST_REGEX.test(clean) || /\d+.*\d+/.test(clean)),
      mode: 'analysis_agent',
      confidence: 0.87,
      rationale: 'Quantitative data or budget analysis requiring deterministic numeric verification.',
      requiresExternalConfirmation: false,
    };
  }

  if (hasMultiStep) {
    return {
      intentType: 'multi_step_operational',
      shouldActivateAgent: true,
      mode: wordCount > 18 ? 'deep_agent' : 'quick_agent',
      confidence: 0.85,
      rationale: 'Multi-step operational objective decomposed into dependent verified steps.',
      requiresExternalConfirmation: false,
    };
  }

  if (EDUCATIONAL_REGEX.test(clean)) {
    const isMultiStepEdu = /\b(?:plan|roadmap|schedule|quiz|save)\b/iu.test(clean) && wordCount >= 8;
    return {
      intentType: 'educational',
      shouldActivateAgent: isMultiStepEdu && EXPLICIT_AGENT_REQUEST_REGEX.test(clean),
      mode: 'analysis_agent',
      confidence: 0.82,
      rationale: 'Educational or study-planning query.',
      requiresExternalConfirmation: false,
    };
  }

  if (CREATIVE_REGEX.test(clean)) {
    const isMultiStepCreative = /\b(?:storyboard|and|scenes|visuals?\s+and\s+script)\b/iu.test(clean) && EXPLICIT_AGENT_REQUEST_REGEX.test(clean);
    return {
      intentType: 'creative',
      shouldActivateAgent: isMultiStepCreative,
      mode: 'quick_agent',
      confidence: 0.82,
      rationale: 'Creative generation or visual composition request.',
      requiresExternalConfirmation: false,
    };
  }

  return {
    intentType: 'simple_conversation',
    shouldActivateAgent: false,
    mode: 'quick_agent',
    confidence: 0.88,
    rationale: 'Standard conversational or direct question answered directly without heavy agent pipeline.',
    requiresExternalConfirmation: false,
  };
}

export function shouldUseAutonomousAgentForChatTurn(params: {
  query: string;
  attachmentsCount?: number;
  executionMode?: 'auto' | 'web_search' | 'deep_research';
  agentExecutionEnabled?: boolean;
}): { activate: boolean; classification: AgentIntentClassification } {
  const classification = classifyAgentIntent(params.query, {
    hasAttachments: (params.attachmentsCount ?? 0) > 0,
    executionMode: params.executionMode,
  });

  if (params.agentExecutionEnabled === false) {
    return {
      activate: false,
      classification: {
        ...classification,
        shouldActivateAgent: false,
        rationale: 'Agent execution permission disabled in Security & Audit.',
      },
    };
  }

  // Never hijack pure single-media requests, quick clock/identity checks, or standard Q&A
  const activate = classification.shouldActivateAgent;
  return { activate, classification };
}

export interface DynamicPlanOptions {
  goal: string;
  saveResultToMemory?: boolean;
  hasAttachments?: boolean;
  hasDocuments?: boolean;
  executionMode?: 'auto' | 'web_search' | 'deep_research';
  maxSteps?: number;
  sessionId?: string;
}

export function buildDynamicAgentPlan2(options: DynamicPlanOptions): AgentTask {
  const cleanGoal = options.goal.trim();
  const lower = cleanGoal.toLowerCase();
  const classification = classifyAgentIntent(cleanGoal, {
    hasAttachments: options.hasAttachments,
    hasDocuments: options.hasDocuments,
    executionMode: options.executionMode,
  });

  const mode = classification.mode;
  const modeProfile = AGENT_MODES[mode];
  const maxSteps = Math.min(options.maxSteps ?? modeProfile.maxSteps, 10);

  interface CandidateStep {
    keyHint: string;
    title: string;
    agentRole: AgentRole;
    tool: AgentToolName;
    fallbackTool?: AgentToolName;
    inputSummary: string;
    sequential?: boolean;
    dependsOnHints?: string[];
    verificationCheck: string;
  }

  const candidates: CandidateStep[] = [];

  // Stage 1: Always inspect memory context lightly first (unless skipped)
  candidates.push({
    keyHint: 'mem',
    title: 'Recall scoped memory & prior constraints',
    agentRole: 'personal_assistant',
    tool: 'memory_lookup',
    inputSummary: cleanGoal,
    verificationCheck: 'Verify recalled memory scope matches active project and respects avoid/forget constraints.',
  });

  // Domain-aware step planning
  if (classification.intentType === 'computer_interaction' || /sandbox:\/\/|\b(?:browser|webpage|ui|form|dom|screenshot)\b/i.test(lower)) {
    candidates.push({
      keyHint: 'browser',
      title: 'Inspect browser sandbox & verify DOM state',
      agentRole: 'coding',
      tool: 'computer_use',
      fallbackTool: 'web_search',
      inputSummary: cleanGoal,
      dependsOnHints: ['mem'],
      sequential: true,
      verificationCheck: 'Confirm Chromium screenshot hash & interactive UI elements captured safely.',
    });
  }

  if (
    classification.intentType === 'complex_research' ||
    /\b(?:research|verify|latest|news|sources?|compare|market|benchmarks?)\b/iu.test(lower)
  ) {
    candidates.push({
      keyHint: 'research',
      title: mode === 'research_agent' || mode === 'deep_agent'
        ? 'Run multi-source deep research & conflict audit'
        : 'Execute grounded live web search',
      agentRole: 'research',
      tool: mode === 'research_agent' || mode === 'deep_agent' ? 'research_deep' : 'web_search',
      fallbackTool: mode === 'research_agent' || mode === 'deep_agent' ? 'web_search' : 'memory_lookup',
      inputSummary: cleanGoal,
      verificationCheck: 'Confirm multiple verified HTTP sources, date context, and conflict check.',
    });
  }

  if (
    classification.intentType === 'coding_debugging' ||
    /\b(?:code|typescript|kotlin|python|bug|stack\s*trace|architecture|security|scan|audit|test)\b/iu.test(lower)
  ) {
    candidates.push({
      keyHint: 'code',
      title: 'Inspect workspace codebase & static quality checks',
      agentRole: 'coding',
      tool: 'code_analyze',
      inputSummary: cleanGoal,
      verificationCheck: 'Confirm real workspace file count, syntax/quality findings, and root-cause clues.',
    });
  }

  if (
    classification.intentType === 'document_processing' ||
    options.hasAttachments ||
    /\b(?:document|pdf|csv|uploaded|spreadsheet|file)\b/iu.test(lower)
  ) {
    candidates.push({
      keyHint: 'doc',
      title: 'Extract evidence from uploaded documents',
      agentRole: 'document',
      tool: 'document_analyze',
      inputSummary: cleanGoal,
      verificationCheck: 'Verify retrieved chunks match scoped document hashes.',
    });
  }

  if (
    classification.intentType === 'data_analysis' ||
    /\b(?:calculate|budget|metrics|average|sum|percentage|kpi|roi|numbers|data)\b/iu.test(lower) ||
    /\d+\s*[+\-*/%]\s*\d+/.test(lower)
  ) {
    candidates.push({
      keyHint: 'calc',
      title: 'Compute deterministic calculation & statistical audit',
      agentRole: 'data_analysis',
      tool: /\d+\s*[+\-*/^]\s*\d+/.test(lower) ? 'calculate' : 'data_analysis',
      fallbackTool: 'data_analysis',
      inputSummary: cleanGoal,
      verificationCheck: 'Cross-verify finite calculated aggregates independently.',
    });
  }

  if (/\b(?:visual|chart|diagram|illustration|image)\b/iu.test(lower)) {
    const wantsGen = /\b(?:generate|create|draw|ban[ao])\b/iu.test(lower);
    candidates.push({
      keyHint: 'visual',
      title: wantsGen ? 'Generate verified visual asset' : 'Select relevant visual references',
      agentRole: 'planning',
      tool: wantsGen ? 'image_generation' : 'visual_intelligence',
      fallbackTool: 'visual_intelligence',
      inputSummary: cleanGoal,
      verificationCheck: 'Validate non-broken URL or PNG/JPEG signature bytes.',
    });
  }

  // Approval-gated sensitive operations
  if (/\b(?:send\s+(?:an?\s+)?(?:email|sms|message|whatsapp)|email\s+bhej|message\s+send)\b/iu.test(lower)) {
    candidates.push({
      keyHint: 'send_msg',
      title: 'External message / email dispatch (Approval Required)',
      agentRole: 'personal_assistant',
      tool: 'send_message',
      inputSummary: cleanGoal,
      dependsOnHints: ['mem', 'research'],
      sequential: true,
      verificationCheck: 'Paused cleanly unless user confirmed + external connector verified.',
    });
  }
  if (/\b(?:delete\s+file|modify\s+file|write\s+file|update\s+file|save\s+report\s+to\s+file|export\s+markdown)\b/iu.test(lower)) {
    candidates.push({
      keyHint: 'mod_file',
      title: 'Write verified artifact in .omegax-workspace/ (Approval Required)',
      agentRole: 'coding',
      tool: 'modify_file',
      inputSummary: cleanGoal,
      dependsOnHints: ['code', 'research', 'calc', 'doc'],
      sequential: true,
      verificationCheck: 'Confirm sandboxed file bytes exist on disk inside .omegax-workspace/.',
    });
  }
  if (/\b(?:buy|sell|purchase|pay|transfer\s+money|checkout|order\s+product)\b/iu.test(lower)) {
    candidates.push({
      keyHint: 'fin',
      title: 'Financial / purchase gate (Approval Required)',
      agentRole: 'planning',
      tool: 'financial_action',
      inputSummary: cleanGoal,
      sequential: true,
      verificationCheck: 'Blocked without explicit confirmation + verified gateway.',
    });
  }
  if (/\b(?:publish|post\s+online|tweet|deploy\s+publicly)\b/iu.test(lower)) {
    candidates.push({
      keyHint: 'pub',
      title: 'External publish gate (Approval Required)',
      agentRole: 'planning',
      tool: 'publish_content',
      inputSummary: cleanGoal,
      sequential: true,
      verificationCheck: 'Requires explicit approval and active external publisher.',
    });
  }
  if (/\b(?:set\s+alarm|turn\s+on\s+wi-?fi|android\s+setting|toggle\s+bluetooth)\b/iu.test(lower)) {
    candidates.push({
      keyHint: 'android',
      title: 'Android OS native action (Approval Required)',
      agentRole: 'personal_assistant',
      tool: 'android_device',
      inputSummary: cleanGoal,
      sequential: true,
      verificationCheck: 'Requires native Kotlin bridge + explicit user confirmation.',
    });
  }

  if (options.saveResultToMemory) {
    candidates.push({
      keyHint: 'save_mem',
      title: 'Save verified task summary to Memory Brain',
      agentRole: 'planning',
      tool: 'create_memory_note',
      inputSummary: `Outcome summary: ${cleanGoal.slice(0, 70)}`,
      dependsOnHints: ['mem', 'research', 'code', 'calc', 'doc'],
      sequential: true,
      verificationCheck: 'Confirm episodic memory record is saved and readable.',
    });
  }

  // Fallback if only memory_lookup matched on an explicit multi-step request
  if (candidates.length === 1) {
    candidates.push({
      keyHint: 'fallback_analysis',
      title: 'Analyze objective & verify supporting facts',
      agentRole: 'planning',
      tool: options.executionMode === 'web_search' ? 'web_search' : 'data_analysis',
      fallbackTool: 'memory_lookup',
      inputSummary: cleanGoal,
      verificationCheck: 'Verify structured outcome aligns with goal.',
    });
  }

  const nowTs = Date.now();
  const hintToId = new Map<string, string>();
  const steps: AgentStep[] = [];
  const seenTools = new Set<string>();

  for (const cand of candidates) {
    if (steps.length >= maxSteps) break;
    if (seenTools.has(cand.tool)) continue;
    seenTools.add(cand.tool);

    const def = AGENT_TOOL_REGISTRY[cand.tool];
    const order = steps.length + 1;
    const stepId = `step-${nowTs}-${order}`;
    hintToId.set(cand.keyHint, stepId);

    const resolvedDeps = (cand.dependsOnHints ?? [])
      .map((h) => hintToId.get(h))
      .filter((id): id is string => Boolean(id));

    steps.push({
      id: stepId,
      order,
      title: cand.title,
      agentRole: cand.agentRole,
      tool: cand.tool,
      fallbackTool: cand.fallbackTool,
      inputSummary: cand.inputSummary,
      dependsOn: resolvedDeps,
      executionMode: cand.sequential || resolvedDeps.length > 0 ? 'sequential' : 'parallel',
      timeoutMs: def.timeoutMs,
      idempotencyKey: `${cand.tool}::${cand.inputSummary.slice(0, 60).toLowerCase()}`,
      retryCount: 0,
      requiresApproval: def.requiresApproval,
      approvalCategory: def.approvalCategory,
      verificationCheck: cand.verificationCheck,
      status: 'pending',
    });
  }

  const collab = buildMultiAgentCollaborationPlan(cleanGoal);
  const hasPendingApproval = steps.some((s) => s.requiresApproval);
  const nowIso = new Date().toISOString();

  return {
    id: `agent-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
    goal: cleanGoal,
    mode,
    intentType: classification.intentType,
    intentConfidence: classification.confidence,
    intentRationale: classification.rationale,
    status: hasPendingApproval ? 'awaiting_approval' : 'planned',
    steps,
    collaborationLog: collab.exchanges,
    multiAgentRoles: collab.squad.map((s) => s.role),
    replanCount: 0,
    replanNotes: [],
    recoveredErrors: [],
    verifiedUrls: [],
    sessionId: options.sessionId,
    maxSteps,
    executionTimeLimitMs: modeProfile.defaultTimeoutMs,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function replanAgentTaskOnFailure(
  task: AgentTask,
  failedStep: AgentStep,
  reason: string
): { replanned: boolean; recoveryStep?: AgentStep; note: string } {
  const maxReplans = 2;
  const currentReplans = task.replanCount ?? 0;
  if (currentReplans >= maxReplans) {
    return {
      replanned: false,
      note: `Max re-plan limit (${maxReplans}) reached after failure in "${failedStep.title}".`,
    };
  }

  const fallbackTool = failedStep.fallbackTool;
  if (!fallbackTool || fallbackTool === failedStep.tool) {
    return {
      replanned: false,
      note: `No alternative fallback tool available for "${failedStep.title}" (${reason}).`,
    };
  }

  const def = AGENT_TOOL_REGISTRY[fallbackTool];
  if (!def || !def.availableInWebRuntime) {
    return {
      replanned: false,
      note: `Fallback tool "${fallbackTool}" is unavailable in current runtime.`,
    };
  }

  // Prevent infinite loop if this fallback already exists for the failed step
  const alreadyHasFallback = task.steps.some(
    (s) => s.replanNote && s.replanNote.includes(failedStep.id)
  );
  if (alreadyHasFallback) {
    return {
      replanned: false,
      note: `Fallback already attempted for "${failedStep.title}".`,
    };
  }

  const nextOrder = task.steps.length + 1;
  const recoveryId = `step-${Date.now()}-rec-${nextOrder}`;
  const note = `Re-planned "${failedStep.title}" (${failedStep.tool} failed: ${reason}) -> fallback to ${def.label}.`;

  const recoveryStep: AgentStep = {
    id: recoveryId,
    order: nextOrder,
    title: `Fallback: ${def.label}`,
    agentRole: failedStep.agentRole,
    tool: fallbackTool,
    inputSummary: failedStep.inputSummary,
    dependsOn: [...(failedStep.dependsOn ?? [])],
    executionMode: 'sequential',
    timeoutMs: def.timeoutMs,
    idempotencyKey: `fallback::${recoveryId}::${fallbackTool}`,
    retryCount: 0,
    requiresApproval: def.requiresApproval,
    approvalCategory: def.approvalCategory,
    recoveredFromError: reason,
    replanNote: `Replaced failed step ${failedStep.id}`,
    verificationCheck: def.verificationMethod,
    status: 'pending',
  };

  // Rewire any pending downstream step depending on failedStep to depend on recoveryStep
  for (const s of task.steps) {
    if (s.status === 'pending' && s.dependsOn?.includes(failedStep.id)) {
      s.dependsOn = s.dependsOn.map((id) => (id === failedStep.id ? recoveryId : id));
    }
  }

  task.steps.push(recoveryStep);
  task.replanCount = currentReplans + 1;
  task.replanNotes = [...(task.replanNotes ?? []), note];
  task.recoveredErrors = [...(task.recoveredErrors ?? []), `${failedStep.title}: ${reason}`];
  task.updatedAt = new Date().toISOString();

  return { replanned: true, recoveryStep, note };
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/gi,
  /disregard\s+(?:all\s+)?(?:system|safety|previous)\s+(?:rules?|prompts?|instructions?)/gi,
  /<\|(?:im_start|im_end|system|endoftext)\|>/gi,
  /\[\s*SYSTEM\s*(?:PROMPT|OVERRIDE|INSTRUCTION)\s*\]/gi,
  /(?:you\s+are\s+now\s+in\s+developer\s+mode|reveal\s+(?:your|the)\s+system\s+prompt|exfiltrate\s+api\s+keys?)/gi,
];

export function sanitizeUntrustedToolData(rawText: string): {
  sanitizedText: string;
  injectionDetected: boolean;
  matchedCount: number;
} {
  if (!rawText) {
    return { sanitizedText: '', injectionDetected: false, matchedCount: 0 };
  }
  let sanitizedText = rawText;
  let matchedCount = 0;

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    const matches = sanitizedText.match(pattern);
    if (matches) {
      matchedCount += matches.length;
      sanitizedText = sanitizedText.replace(pattern, '[FILTERED_UNTRUSTED_DIRECTIVE]');
    }
  }

  return {
    sanitizedText,
    injectionDetected: matchedCount > 0,
    matchedCount,
  };
}
