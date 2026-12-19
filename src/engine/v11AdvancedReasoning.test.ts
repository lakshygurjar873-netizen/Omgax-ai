import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAdvancedReasoningPlan, enhanceResponseWithAdvancedReasoning } from './reasoningEngine';
import { routeTask } from './taskRouter';
import { runSelfCheck } from './selfCheck';
import { PermissionSettings, RouterConfig } from './types';

const DEFAULT_ROUTER: RouterConfig = {
  primaryModel: 'gemini-4-hydrogen',
  fallbackModel: 'gemini-3.1-flash-lite',
  autoRoute: true,
  enableCache: true,
  preferSearchEngine: false,
  timeoutMs: 8000,
  maxRetries: 1,
  offlineMode: false,
};

const DEFAULT_PERMS: PermissionSettings = {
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

test('Advanced Reasoning Engine builds multi-step plan and multi-perspective comparison', () => {
  const routing = routeTask({
    query: 'Compare microservices vs monolith architecture trade-offs for scaling',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
  });

  const plan = buildAdvancedReasoningPlan({
    query: 'Compare microservices vs monolith architecture trade-offs for scaling',
    category: routing.category,
    domain: routing.knowledgeDomain ?? 'programming_engineering',
    routing,
  });

  assert.ok(plan.subproblems.length >= 2);
  assert.equal(plan.reasoningStrategy, 'multi_perspective_comparison');
  assert.ok(plan.multiPerspective.perspectives.length >= 2);
  assert.ok(plan.multiPerspective.distinguishedFacts.length > 0);
  assert.ok(plan.multiPerspective.distinguishedAssumptions.length > 0);

  const baseText = 'Microservices offer independent scaling but introduce network latency and operational complexity.';
  const selfCheck = runSelfCheck({
    query: 'Compare microservices vs monolith',
    responseText: baseText,
    memories: [],
  });

  const enhanced = enhanceResponseWithAdvancedReasoning({
    query: 'Compare microservices vs monolith architecture trade-offs for scaling',
    responseText: baseText,
    routing,
    selfCheck,
    memories: [],
  });

  assert.ok(enhanced.enhancedText.includes('Advanced Reasoning Breakdown'));
  assert.ok(enhanced.enhancedText.includes('Multi-Perspective Analysis'));
  assert.equal(enhanced.updatedSelfCheck.overallStatus, 'verified');
});
