import test from 'node:test';
import assert from 'node:assert/strict';
import { runGemini4NeonDemo } from './geminiInteractionsDemo';
import { buildAdvancedReasoningPlan, runDeepThinkingPass } from './reasoningEngine';
import { buildCrossWebsiteComparison } from './researchEngine';
import { ResearchSourceQuality } from './types';

test('Gemini Interactions API helper is defined cleanly for gemini-4-neon', async () => {
  assert.equal(typeof runGemini4NeonDemo, 'function');
});

test('runDeepThinkingPass evaluates multiple hypotheses, causal chains, and epistemic calibration', () => {
  const pass = runDeepThinkingPass({
    query: 'Compare PostgreSQL vs DynamoDB for multi-region writes',
    category: 'coding',
    domain: 'programming_engineering',
  });

  assert.equal(pass.hypotheses.length, 3);
  assert.ok(pass.hypotheses.some((h) => h.stance === 'primary'));
  assert.ok(pass.hypotheses.some((h) => h.stance === 'counter_hypothesis'));
  assert.ok(pass.hypotheses.some((h) => h.stance === 'edge_case_falsification'));
  assert.ok(pass.causalChain.length >= 4);
  assert.ok(pass.epistemicCalibration.overallCertainty >= 80);

  const plan = buildAdvancedReasoningPlan({
    query: 'Compare PostgreSQL vs DynamoDB',
    category: 'planning_decision',
    domain: 'programming_engineering',
  });
  assert.ok(plan.deepThinkingPass);
  assert.equal(plan.deepThinkingPass?.hypotheses.length, 3);
});

test('buildCrossWebsiteComparison handles 3+ distinct domains with live excerpts', () => {
  const sources: ResearchSourceQuality[] = [
    {
      title: 'Wikipedia Overview',
      url: 'https://en.wikipedia.org/wiki/Artificial_intelligence',
      domain: 'wikipedia.org',
      authorityScore: 92,
      tier: 'authoritative',
      corroboratedBy: 2,
      notes: 'Encyclopedic definition',
    },
    {
      title: 'ArXiv Research Paper',
      url: 'https://arxiv.org/abs/2401.00001',
      domain: 'arxiv.org',
      authorityScore: 95,
      tier: 'primary',
      corroboratedBy: 3,
      notes: 'Preprint benchmark findings',
    },
    {
      title: 'Tech Portal Comparison',
      url: 'https://techwire.dev/ai-analysis',
      domain: 'techwire.dev',
      authorityScore: 78,
      tier: 'secondary',
      corroboratedBy: 1,
      notes: 'However practical deployment diverges on latency bounds.',
    },
  ];

  const comparison = buildCrossWebsiteComparison(
    'AI architecture comparison',
    sources,
    'Line 1 framing.\nLine 2 comparison.',
    {
      'https://techwire.dev/ai-analysis': 'However practical deployment diverges on latency bounds.',
    }
  );

  assert.equal(comparison.domainsCompared.length, 3);
  assert.equal(comparison.websiteInsights?.length, 3);
  assert.equal(comparison.websiteInsights?.[2].stance, 'contrasting');
});
