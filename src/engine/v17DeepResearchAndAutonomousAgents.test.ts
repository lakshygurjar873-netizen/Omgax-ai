import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCrossWebsiteComparison,
  detectDetailedConflictingClaims,
  buildExecutiveResearchSummary,
  generateResearchFollowUp,
  generateLatestNewsIntelligence,
} from './researchEngine';
import {
  buildMultiAgentCollaborationPlan,
  analyzeFormFieldsWithAgent,
  draftEmailAssistantMessage,
  planFileOrganization,
  createScheduledTask,
} from './agentEngine';
import { detectScreenErrors, createActivityLogEntry } from './computerUseEngine';
import { ComputerSessionSnapshot, ResearchSourceQuality } from './types';

test('buildCrossWebsiteComparison generates structured side-by-side aspects and consensus', () => {
  const sources: ResearchSourceQuality[] = [
    {
      title: 'Official Node.js Documentation',
      url: 'https://nodejs.org/docs',
      domain: 'nodejs.org',
      authorityScore: 98,
      tier: 'primary',
      corroboratedBy: 3,
      notes: 'Primary runtime specification',
    },
    {
      title: 'Deno Runtime Architecture Review',
      url: 'https://deno.land/manual',
      domain: 'deno.land',
      authorityScore: 92,
      tier: 'authoritative',
      corroboratedBy: 2,
      notes: 'Alternative modern secure runtime',
    },
  ];

  const reportText = `Node.js provides battle-tested event-loop throughput with broad ecosystem support. However, Deno enforces secure-by-default sandbox permissions and native TypeScript support without auxiliary transpilers.`;

  const comparison = buildCrossWebsiteComparison('Node.js vs Deno runtime architectures', sources, reportText);

  assert.equal(comparison.domainsCompared.length, 2);
  assert.equal(comparison.domainsCompared[0], 'nodejs.org');
  assert.equal(comparison.domainsCompared[1], 'deno.land');
  assert.ok(comparison.aspects.length >= 3);
  assert.ok(comparison.consensusPoints.length > 0);
  assert.ok(comparison.divergencePoints.length > 0);
});

test('detectDetailedConflictingClaims extracts contradictory claims with severity and advice', () => {
  const sources: ResearchSourceQuality[] = [
    {
      title: 'Benchmark A',
      url: 'https://benchmarks.dev',
      domain: 'benchmarks.dev',
      authorityScore: 90,
      tier: 'authoritative',
      corroboratedBy: 1,
      notes: 'Benchmark report',
    },
    {
      title: 'Case Study B',
      url: 'https://casestudy.org',
      domain: 'casestudy.org',
      authorityScore: 88,
      tier: 'secondary',
      corroboratedBy: 1,
      notes: 'Field analysis',
    },
  ];

  const reportText = `Traditional benchmarks indicate 40ms average response latency. However, in contrast, distributed cluster workloads experience up to 180ms p99 tail delays due to network contention.`;

  const conflicts = detectDetailedConflictingClaims(reportText, sources);
  assert.ok(conflicts.length > 0);
  assert.ok(conflicts[0].claimA.text.length > 0);
  assert.ok(conflicts[0].resolutionAdvice.length > 0);
  assert.ok(['high', 'medium', 'low'].includes(conflicts[0].severity));
});

test('buildExecutiveResearchSummary extracts concise takeaways and action points', () => {
  const summary = buildExecutiveResearchSummary({
    id: 'res-test-1',
    query: 'Indian Semiconductor Fab Progress',
    report: `India Semiconductor Mission is advancing at an unprecedented pace. The commercial pilot lines are expected to yield first test silicon wafers in 2026. Domestic packaging and testing facilities have commenced initial staging. However, clean-room infrastructure requires continuous power stability.`,
    sources: [
      {
        title: 'PIB Release',
        url: 'https://pib.gov.in',
        domain: 'pib.gov.in',
        authorityScore: 96,
        tier: 'primary',
        corroboratedBy: 2,
        notes: 'Official dispatch',
      },
    ],
    verifiedClaimsMatrix: [
      {
        claim: 'Commercial pilot lines yield first test silicon wafers in 2026.',
        status: 'corroborated',
        supportingDomains: ['pib.gov.in'],
        confidence: 95,
      },
    ],
  });

  assert.equal(summary.researchId, 'res-test-1');
  assert.ok(summary.overview.length > 15);
  assert.ok(summary.keyTakeaways.length >= 1);
  assert.ok(summary.practicalActionPoints.length >= 2);
  assert.ok(summary.recommendedNextQuestions.length >= 2);
});

test('generateResearchFollowUp handles contextual queries accurately', () => {
  const record = {
    id: 'res-follow-test',
    query: 'PostgreSQL vs Redis caching architecture',
    mode: 'comparative' as const,
    subQueries: ['pg vs redis'],
    report: 'PostgreSQL provides ACID relational guarantees while Redis delivers in-memory sub-millisecond key-value caching.',
    sources: [
      {
        title: 'PostgreSQL Specs',
        url: 'https://postgresql.org',
        domain: 'postgresql.org',
        authorityScore: 98,
        tier: 'primary' as const,
        corroboratedBy: 2,
        notes: 'Spec',
      },
    ],
    selfCheck: {
      overallStatus: 'verified' as const,
      confidenceScore: 0.95,
      passedChecks: 4,
      totalChecks: 4,
      summary: 'Verified',
      issues: [],
      calculatedChecks: [],
      memoryContradictions: [],
      findings: [],
      uncertaintyNotice: '',
    },
    latencyMs: 120,
    tokensUsed: 400,
    createdAt: new Date().toISOString(),
  };

  const followUpCost = generateResearchFollowUp(record, 'What about cost and infrastructure overhead?');
  assert.ok(followUpCost.answer.includes('cost') || followUpCost.answer.includes('economic') || followUpCost.answer.includes('overhead'));

  const followUpHindi = generateResearchFollowUp(record, 'सरल हिंदी में समझाइए');
  assert.ok(followUpHindi.answer.includes('सरल शब्दों में') || followUpHindi.answer.includes('निष्कर्ष'));
});

test('generateLatestNewsIntelligence returns category-filtered items with credibility scores', () => {
  const techNews = generateLatestNewsIntelligence('tech');
  assert.ok(techNews.length > 0);
  assert.equal(techNews[0].category, 'tech');
  assert.ok(techNews[0].credibilityScore >= 90);

  const indiaNews = generateLatestNewsIntelligence('india');
  assert.ok(indiaNews.length > 0);
  assert.equal(indiaNews[0].category, 'india');
});

test('buildMultiAgentCollaborationPlan sets up 4 collaborating roles with transcript', () => {
  const plan = buildMultiAgentCollaborationPlan('Build automated stock market data scraper with verified checks');
  assert.ok(plan.taskId.startsWith('multi-agent-'));
  assert.equal(plan.squad.length, 4);
  const roles = plan.squad.map((s) => s.role);
  assert.ok(roles.includes('planning'));
  assert.ok(roles.includes('research'));
  assert.ok(roles.includes('coding'));
  assert.ok(roles.includes('data_analysis'));
  assert.ok(plan.exchanges.length >= 4);
});

test('analyzeFormFieldsWithAgent detects standard inputs and suggests safe values', () => {
  const analysis = analyzeFormFieldsWithAgent({
    formName: 'Client Contact Form',
    formTextOrHtml: 'Please enter your Full Name, Work Email, Mobile Phone Number, and Project Description.',
  });

  assert.equal(analysis.formName, 'Client Contact Form');
  assert.ok(analysis.detectedFields.length >= 3);
  const fieldTypes = analysis.detectedFields.map((f) => f.fieldType);
  assert.ok(fieldTypes.includes('text'));
  assert.ok(fieldTypes.includes('email'));
});

test('draftEmailAssistantMessage handles professional and Hindi/English formal formats', () => {
  const draftProf = draftEmailAssistantMessage({
    topic: 'Security Audit & Compliance Signoff',
    recipient: 'ciso@enterprise.com',
    tone: 'professional',
  });
  assert.ok(draftProf.subject.includes('Security Audit'));
  assert.ok(draftProf.body.includes('Dear Colleague'));
  assert.ok(draftProf.keyPointsCovered.length > 0);

  const draftHindi = draftEmailAssistantMessage({
    topic: 'प्रोजेक्ट प्रगति रिपोर्ट',
    tone: 'hindi_english_formal',
  });
  assert.ok(draftHindi.subject.includes('महत्वपूर्ण अपडेट'));
  assert.ok(draftHindi.body.includes('प्रिय साथी'));
});

test('planFileOrganization categorizes files into appropriate folders with risk assessment', () => {
  const files = [
    { name: 'contract.pdf', size: 1024, ext: 'pdf' },
    { name: 'logo.png', size: 2048, ext: 'png' },
    { name: 'worker.ts', size: 4096, ext: 'ts' },
    { name: 'session.tmp', size: 512, ext: 'tmp' },
  ];

  const plan = planFileOrganization(files, '/workspace');
  assert.equal(plan.proposedActions.length, 4);

  const docAction = plan.proposedActions.find((a) => a.sourcePath.includes('contract.pdf'));
  assert.ok(docAction?.targetPath.includes('/documents/'));
  assert.equal(docAction?.risk, 'low');

  const tmpAction = plan.proposedActions.find((a) => a.sourcePath.includes('session.tmp'));
  assert.equal(tmpAction?.action, 'delete_temp');
  assert.equal(tmpAction?.risk, 'high');
});

test('createScheduledTask computes correct intervals', () => {
  const task = createScheduledTask('Run AST Scan', 'Scan TypeScript files', 'daily', true);
  assert.ok(task.id.startsWith('scheduled-'));
  assert.equal(task.cronOrInterval, 'daily');
  assert.ok(task.enabled);
  assert.ok(new Date(task.nextRunAt).getTime() > Date.now());
});

test('detectScreenErrors identifies HTTP 404/500 and validation barriers', () => {
  const snapshotWith404: ComputerSessionSnapshot = {
    sessionId: 'test-session',
    url: 'https://example.com/missing-page',
    title: '404 Not Found',
    viewport: { width: 1280, height: 800 },
    screenshotBase64: 'mockBase64',
    screenshotHash: 'hash404',
    domSignature: 'dom404',
    elements: [],
    visibleTextExcerpt: '404 Not Found. The requested URL was not found on this server.',
    capturedAt: new Date().toISOString(),
  };

  const errors = detectScreenErrors(snapshotWith404);
  assert.ok(errors.length > 0);
  assert.equal(errors[0].type, 'http_error');
  assert.equal(errors[0].severity, 'high');
  assert.ok(errors[0].suggestedFix.length > 0);
});

test('createActivityLogEntry creates structured log record', () => {
  const log = createActivityLogEntry('click', 'button#submit', 'success', 'Clicked submit button on vendor form', 42);
  assert.ok(log.id.startsWith('log-'));
  assert.equal(log.action, 'click');
  assert.equal(log.target, 'button#submit');
  assert.equal(log.status, 'success');
  assert.equal(log.durationMs, 42);
});
