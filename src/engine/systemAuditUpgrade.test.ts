import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeEmotionalContext,
  computeEmotionalContextSummary,
  formatEmpatheticResponseInstruction,
} from './emotionalIntelligence';
import { runDeepThinkingPass } from './reasoningEngine';
import { routeTask } from './taskRouter';
import { classifySituationalQueryMode } from './unifiedOrchestrator';
import { crossVerifyMultiSourceEvidence } from './universalResearchEngine';
import { PermissionSettings } from './types';

const TEST_PERMISSIONS: PermissionSettings = {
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
  computerUse: false,
};

const TEST_ROUTER_CONFIG = {
  primaryModel: 'gemini-helium' as const,
  fallbackModel: 'gemini-4-hydrogen' as const,
  autoRoute: true,
  offlineMode: false,
  enableCache: true,
  strictPrivacy: false,
  maxRetries: 2,
  timeoutMs: 15000,
};

test('computeEmotionalContextSummary returns honest empty state for zero turns', () => {
  const summary = computeEmotionalContextSummary([]);
  assert.equal(summary.hasData, false);
  assert.equal(summary.totalAnalyzedTurns, 0);
  assert.equal(summary.primaryActiveMood, null);
  assert.deepEqual(summary.moodDistribution, []);
  assert.deepEqual(summary.toneDistribution, []);
});

test('computeEmotionalContextSummary aggregates real mood and tone percentages accurately', () => {
  const summary = computeEmotionalContextSummary([
    { content: 'Aaj mera dil bahut dukha.' },
    { content: 'Mujhe bahut khushi hui aaj!' },
    { content: 'I am so happy and excited!' },
    { content: 'I feel sad and lonely tonight.' },
  ]);
  assert.equal(summary.hasData, true);
  assert.equal(summary.totalAnalyzedTurns, 4);
  const sadness = summary.moodDistribution.find((m) => m.emotion === 'sadness');
  const happiness = summary.moodDistribution.find((m) => m.emotion === 'happiness');
  assert.equal(sadness?.count, 2);
  assert.equal(sadness?.percentage, 50);
  assert.equal(happiness?.count, 2);
  assert.equal(happiness?.percentage, 50);
  assert.equal(summary.recentSignals.length, 4);
});

test('Emotion-first Hinglish venting turns suppress unsolicited web search and tables', () => {
  const q1 = 'Aaj mera dil bahut dukha.';
  const emo = analyzeEmotionalContext(q1);
  assert.equal(emo.isEmotionFirstTurn, true);
  assert.equal(emo.suppressUnsolicitedResearch, true);
  assert.equal(emo.suppressStructuredTables, true);
  const instruction = formatEmpatheticResponseInstruction(emo);
  assert.match(instruction, /Emotion-First Rule/i);

  const mode = classifySituationalQueryMode({
    query: q1,
    category: 'general_conversation',
  });
  assert.equal(mode.mode, 'conversational_casual');
  assert.equal(mode.shouldFetchWebContext, false);
  assert.equal(mode.shouldUseSearchEngine, false);

  const scienceReq = analyzeEmotionalContext('Explain the science behind sadness with research paper citations');
  assert.equal(scienceReq.isEmotionFirstTurn, false);
  assert.equal(scienceReq.suppressUnsolicitedResearch, false);
});

test('taskRouter supports gemini-helium and promotes analytical Hinglish queries to XHIGH', () => {
  const decision = routeTask({
    query: 'Postgres vs MongoDB ka soch samajh kar nirnay batao aur trade-off analyze karo',
    routerConfig: { ...TEST_ROUTER_CONFIG, autoRoute: false },
    permissions: TEST_PERMISSIONS,
  });
  assert.equal(decision.selectedModel, 'gemini-helium');
  assert.ok(decision.fallbackChain.includes('gemini-4-hydrogen'));
  assert.equal(decision.thinkingDepth, 'XHIGH');

  const autoDecision = routeTask({
    query: 'Postgres vs MongoDB ka soch samajh kar nirnay batao aur trade-off analyze karo',
    routerConfig: { ...TEST_ROUTER_CONFIG, autoRoute: true },
    permissions: TEST_PERMISSIONS,
  });
  assert.equal(autoDecision.thinkingDepth, 'XHIGH');
  assert.ok(autoDecision.fallbackChain.includes('gemini-helium'));
});

test('runDeepThinkingPass extracts real query-specific invariants and uncertainty bounds', () => {
  const pass = runDeepThinkingPass({
    query: 'Compare 100 RPS vs 5000 RPS API gateway offline only latency',
    category: 'planning_decision',
    domain: 'engineering_architecture',
  });
  assert.ok(
    pass.epistemicCalibration.establishedInvariants.some((s) => s.includes('100') && s.includes('5000'))
  );
  assert.ok(
    pass.epistemicCalibration.establishedInvariants.some((s) => /offline/i.test(s))
  );
  assert.ok(pass.hypotheses.length === 3);

  const recencyPass = runDeepThinkingPass({
    query: 'What is the latest 2026 live benchmark score?',
    category: 'deep_research',
    domain: 'current_affairs',
  });
  assert.ok(recencyPass.epistemicCalibration.overallCertainty < pass.epistemicCalibration.overallCertainty);
  assert.ok(recencyPass.epistemicCalibration.knownUnknowns.some((u) => /time-sensitive/i.test(u)));
});

test('crossVerifyMultiSourceEvidence scores evidence quality and flags numeric divergences', () => {
  const report = crossVerifyMultiSourceEvidence({
    query: 'market growth percentage comparison',
    depth: 'detailed',
    evidence: [
      {
        title: 'Market study reports 12% annual growth',
        url: 'https://www.worldbank.org/en/report',
        snippet: 'Annual market growth estimated at 12%.',
        kind: 'dataset',
      },
      {
        title: 'Industry blog claims 35% surge',
        url: 'https://example-news.com/market',
        snippet: 'Fastest segment expanded by 35% in survey.',
        kind: 'web',
      },
    ],
  });
  assert.equal(report.posture, 'verified_multi_source');
  assert.ok(typeof report.evidenceQualityScore === 'number' && report.evidenceQualityScore > 0);
  assert.ok(
    report.contradictionSignals.some((c) => /numeric divergence/i.test(c)),
    `Expected divergence signal, got: ${report.contradictionSignals.join(' | ')}`
  );
});
