import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMultiAiConsensus } from './multiAiEngine';
import { buildVerifiedClaimsMatrix } from './researchEngine';
import { buildAdvancedReasoningPlan } from './reasoningEngine';
import { assembleCombinedPreviewHtml, buildFallbackProjectBundle } from './codingEngine';
import { buildExamPrepRoadmap, solveDeterministicMath } from './educationEngine';
import { runSelfCheck } from './selfCheck';
import { routeTask } from './taskRouter';
import { classifySituationalQueryMode } from './unifiedOrchestrator';
import { classifyResearchNeedAndDepth } from './universalResearchEngine';
import { getConfiguredExternalProviders } from '../server/externalProviders';
import { PermissionSettings, RouterConfig } from './types';

const defaultRouterConfig: RouterConfig = {
  primaryModel: 'gemini-4-hydrogen',
  fallbackModel: 'gemini-3.1-flash-lite',
  autoRoute: true,
  enableCache: true,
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
};

test('runSelfCheck + detectHallucinations flags unverified URLs, math contradictions, deprecated APIs, and fake device execution', () => {
  const report = runSelfCheck({
    query: 'Give me a verified link and check 120 * 12 = 1440',
    responseText:
      'I have opened WhatsApp and turned off Wi-Fi on your phone. Also check https://fabricated-example-999.invalid/report where 120 * 12 = 1500 and use openai.Completion.create().',
    memories: [],
    sources: [],
    usedSearchGrounding: false,
  });

  assert.ok(report.hallucinationAudit);
  assert.equal(report.hallucinationAudit.riskLevel, 'high');
  assert.ok(report.hallucinationAudit.hallucinationRiskScore >= 50);
  const types = new Set(report.hallucinationAudit.flags.map((f) => f.type));
  assert.ok(types.has('unverified_url'));
  assert.ok(types.has('device_claim'));
  assert.ok(types.has('internal_contradiction'));
  assert.ok(types.has('hallucinated_code_api'));
});

test('runSelfCheck embeds hallucinationAudit and detects clean verified responses', () => {
  const cleanCheck = runSelfCheck({
    query: 'Summarize TypeScript benefits based on official docs',
    responseText:
      'TypeScript adds static type checking and catches interface mismatches at compile time, improving maintainability across large codebases.',
    memories: [],
    sources: [{ title: 'TypeScript Docs', url: 'https://www.typescriptlang.org/docs/' }],
    usedSearchGrounding: true,
  });

  assert.ok(cleanCheck.hallucinationAudit);
  assert.equal(cleanCheck.hallucinationAudit.riskLevel, 'low');
  assert.equal(cleanCheck.overallStatus, 'verified');
});

test('buildMultiAiConsensus computes consensus score, agreements, and disagreements across models', () => {
  const consensus = buildMultiAiConsensus({
    query: 'Compare SQL and NoSQL databases for transactional billing.',
    modelOutputs: [
      {
        model: 'gemini-4-hydrogen',
        role: 'Primary Deep Reasoner',
        status: 'completed',
        text: 'PostgreSQL provides strict ACID compliance, foreign-key integrity, and atomic multi-row billing transactions. NoSQL scales horizontally for flexible catalogs.',
        latencyMs: 1200,
        confidenceScore: 0.92,
        hallucinationRisk: 'low',
      },
      {
        model: 'gemini-3.1-flash-lite',
        role: 'Fast Technical Analyst',
        status: 'completed',
        text: 'For transactional billing systems, PostgreSQL guarantees ACID integrity and relational constraints, whereas NoSQL trades join flexibility for horizontal sharding.',
        latencyMs: 650,
        confidenceScore: 0.9,
        hallucinationRisk: 'low',
      },
    ],
    memories: [],
    sources: [],
  });

  assert.ok(consensus.consensusScore >= 60);
  assert.ok(consensus.agreements.length >= 1);
  assert.ok(consensus.synthesis.includes('Multi-AI Cross-Verification Consensus'));
});

test('buildVerifiedClaimsMatrix classifies claims against ranked sources and conflicts', () => {
  const reportText = [
    'India GDP growth remained resilient in recent quarters according to World Bank and RBI reports.',
    'Inflation moderated near target ranges across food and core categories.',
    'An experimental projection suggests variable external headwinds.',
  ].join(' ');

  const matrix = buildVerifiedClaimsMatrix(
    reportText,
    [
      {
        title: 'World Bank India Report',
        url: 'https://www.worldbank.org/en/country/india/overview',
        domain: 'worldbank.org',
        authorityScore: 92,
        tier: 'authoritative',
        corroboratedBy: 2,
        notes: 'Official report',
      },
      {
        title: 'RBI Bulletin',
        url: 'https://rbi.org.in/scripts/bs_viewcontent.aspx',
        domain: 'rbi.org.in',
        authorityScore: 94,
        tier: 'primary',
        corroboratedBy: 2,
        notes: 'Central bank release',
      },
    ],
    ['External projection shows conflicting headwind estimates']
  );

  assert.ok(matrix.length >= 2);
  assert.ok(matrix.some((entry) => entry.status === 'corroborated' || entry.status === 'single_source'));
});

test('Casual Hinglish greeting does not trigger web search or deep research', () => {
  const q = 'Namaste Omega, aaj ka din kaisa hai?';
  const researchDecision = classifyResearchNeedAndDepth(q);
  assert.equal(researchDecision.needsInternetResearch, false);

  const routing = routeTask({
    query: q,
    hasAttachments: false,
    hasHistory: false,
    routerConfig: defaultRouterConfig,
    permissions: defaultPermissions,
    feedback: [],
    availableProviders: { gemini: true, openaiCompatible: false, ollamaLocal: false },
  });

  const situational = classifySituationalQueryMode({
    query: q,
    category: routing.category,
    knowledgeDomain: routing.knowledgeDomain,
    requiredTools: routing.requiredTools,
    hasAttachments: false,
    hasHistory: false,
  });

  assert.equal(situational.mode, 'conversational_casual');
  assert.equal(situational.shouldUseSearchEngine, false);
});

test('Hybrid comparison + arithmetic verification routes to gemini_reasoning instead of mathematics_local', () => {
  const q = 'Compare microservices vs modular monolith for a 5-person startup and check 120 * 12 = 1440';
  const routing = routeTask({
    query: q,
    hasAttachments: false,
    hasHistory: false,
    routerConfig: defaultRouterConfig,
    permissions: defaultPermissions,
    feedback: [],
    availableProviders: { gemini: true, openaiCompatible: false, ollamaLocal: false },
  });

  const situational = classifySituationalQueryMode({
    query: q,
    category: routing.category,
    knowledgeDomain: routing.knowledgeDomain,
    requiredTools: routing.requiredTools,
    hasAttachments: false,
    hasHistory: false,
  });

  assert.equal(routing.category, 'planning_decision');
  assert.equal(situational.mode, 'gemini_reasoning');
});

test('External provider status ignores template/placeholder env vars cleanly', () => {
  const prevBase = process.env.OPENAI_BASE_URL;
  const prevKey = process.env.OPENAI_API_KEY;
  try {
    process.env.OPENAI_BASE_URL = '${OPENAI_BASE_URL}';
    process.env.OPENAI_API_KEY = 'REDACTED';
    const res1 = getConfiguredExternalProviders();
    assert.equal(res1.openaiCompatible.configured, false);
    assert.equal(res1.openaiCompatible.reason, undefined);

    process.env.OPENAI_BASE_URL = 'OPENAI_BASE_URL';
    process.env.OPENAI_API_KEY = 'OPENAI_API_KEY';
    const res2 = getConfiguredExternalProviders();
    assert.equal(res2.openaiCompatible.configured, false);
    assert.equal(res2.openaiCompatible.reason, undefined);
  } finally {
    if (prevBase === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = prevBase;
    if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevKey;
  }
});

test('solveDeterministicMath solves arithmetic, percentage, linear, and quadratic equations accurately', () => {
  const arith = solveDeterministicMath('(18 + 6) * 3 - 4');
  assert.equal(arith.solved, true);
  assert.equal(arith.verifiedNumericResult, '68');

  const pct = solveDeterministicMath('15% of 240');
  assert.equal(pct.solved, true);
  assert.equal(pct.verifiedNumericResult, '36');

  const lin = solveDeterministicMath('2x + 6 = 14');
  assert.equal(lin.solved, true);
  assert.equal(lin.verifiedNumericResult, 'x = 4');

  const quad = solveDeterministicMath('x^2 - 5x + 6 = 0');
  assert.equal(quad.solved, true);
  assert.equal(quad.verifiedNumericResult, 'x₁ = 3, x₂ = 2');
});

test('buildFallbackProjectBundle and assembleCombinedPreviewHtml generate Website, Android Compose, and UI/UX bundles cleanly', () => {
  const web = buildFallbackProjectBundle({
    kind: 'website',
    projectName: 'PulseFlow SaaS',
    prompt: 'Responsive landing page',
  });
  assert.ok(web.files.some((f) => f.path === 'index.html'));
  assert.ok(web.files.some((f) => f.path === 'styles.css'));
  assert.ok(web.files.some((f) => f.path === 'app.js'));
  const htmlPreview = assembleCombinedPreviewHtml(web.files);
  assert.ok(htmlPreview.includes('<style>') && htmlPreview.includes('<script>'));

  const android = buildFallbackProjectBundle({
    kind: 'android',
    projectName: 'HabitCompose',
    prompt: 'Habit tracker in Compose',
  });
  assert.ok(android.files.some((f) => f.path.endsWith('AndroidManifest.xml')));
  assert.ok(android.files.some((f) => f.path.endsWith('MainActivity.kt')));
  assert.ok(android.files.some((f) => f.path.endsWith('build.gradle.kts')));

  const uiux = buildFallbackProjectBundle({
    kind: 'ui_ux',
    projectName: 'LedgerUI',
    prompt: 'Fintech dark UI',
  });
  assert.ok(uiux.designTokens && uiux.designTokens.palette.length >= 4);
});

test('buildExamPrepRoadmap prioritizes weak mastery topics and buildAdvancedReasoningPlan produces subtext & adversarial check', () => {
  const roadmap = buildExamPrepRoadmap({
    examName: 'JEE Mock',
    examDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    dailyMinutes: 90,
    topicMastery: [
      {
        id: 'tm-1',
        subject: 'Physics',
        topic: 'Electrostatics',
        masteryScore: 48,
        attempts: 2,
        intervalDays: 1,
        nextReviewAt: new Date(Date.now() - 1000).toISOString(),
      },
    ],
    studyPlan: [],
  });
  assert.ok(roadmap.weakTopics.length >= 1);
  assert.ok(roadmap.schedule.length >= 3);
  assert.ok(roadmap.schedule[0].focus.includes('Electrostatics'));

  const routing = routeTask({
    query: 'Compare SQL vs NoSQL trade-offs for multi-region billing at scale',
    hasAttachments: false,
    hasHistory: false,
    routerConfig: defaultRouterConfig,
    permissions: defaultPermissions,
    feedback: [],
    availableProviders: { gemini: true, openaiCompatible: false, ollamaLocal: false },
  });
  const plan = buildAdvancedReasoningPlan({
    query: 'Compare SQL vs NoSQL trade-offs for multi-region billing at scale',
    category: routing.category,
    domain: routing.knowledgeDomain ?? 'programming_engineering',
    routing,
  });
  assert.ok(plan.inferredSubtext.length > 10);
  assert.ok(plan.adversarialCheck.length > 10);
});

