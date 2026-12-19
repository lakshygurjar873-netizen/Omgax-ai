import { strict as assert } from 'node:assert';
import test from 'node:test';
import { analyzeCodeQuality } from './codingEngine';
import { detectLanguage } from './languageDetector';
import {
  auditMathAndEvaluatorClaims,
  buildMathAndEvaluatorPrecheckContext,
  evaluateExactArithmetic,
  verifyExpressionTwoMethods,
} from './mathVerification';
import {
  buildProjectMemoryAuditContext,
  buildVerifiedPersonalMemoryReply,
  filterMemoriesByProjectNamespace,
  resolveMemoryTimelineRecency,
  retrieveRelevantMemories,
} from './memoryEngine';
import { classifyIstFreshness } from './newsIntelligence';
import { buildIsolatedProjectContext } from './projectContext';
import { runLocalDeterministicEngine } from './routerResilience';
import {
  analyzeClaimsAndAssumptions,
  classifyKnowledgeBoundaries,
  detectHallucinations,
  detectMemoryContradictions,
  runSelfCheck,
  verifyInlineEquationsInResponse,
} from './selfCheck';
import { MemoryItem, WorkspaceProject } from './types';

function makeMem(overrides: Partial<MemoryItem> & Pick<MemoryItem, 'id' | 'title' | 'content'>): MemoryItem {
  const now = '2026-12-19T08:00:00.000Z';
  return {
    category: 'project',
    layer: 'project',
    tags: [],
    importance: 4,
    approved: true,
    revisions: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test('Regression 1: Large math calculation + independent two-method & exact BigInt verification', () => {
  // 987654321 * 123456789 = 121932631112635269 (IEEE-754 float wrongly truncates to 121932631112635264)
  const exact = evaluateExactArithmetic('987654321 * 123456789');
  assert.ok(exact);
  assert.equal(exact.exactString, '121932631112635269');
  assert.equal(exact.isExactInteger, true);
  assert.equal(exact.mod9, 0);

  const twoMethod = verifyExpressionTwoMethods('987654321 * 123456789');
  assert.ok(twoMethod);
  assert.equal(twoMethod.calculationResult, '121932631112635269');
  assert.equal(twoMethod.independentResult, '121932631112635269');
  assert.equal(twoMethod.methodsAgree, true);
  assert.equal(twoMethod.mod9Check.passed, true);

  // Verify selfCheck catches IEEE-754 off-by-5 truncation on huge integer equations!
  const inlineErr = verifyInlineEquationsInResponse('Result: 987654321 * 123456789 = 121932631112635264');
  assert.equal(inlineErr.length, 1);
  assert.equal(inlineErr[0].expectedExact, '121932631112635269');

  // Verify deterministic engine keeps Calculation Result & Independent Verification separate
  const lang = detectLanguage('987654321 * 123456789');
  const localOut = runLocalDeterministicEngine({
    query: '987654321 * 123456789',
    language: lang,
    memories: [],
  });
  assert.ok(localOut.text.includes('121932631112635269'));
  assert.ok(localOut.text.includes('Calculation Result'));
  assert.ok(localOut.text.includes('Independent Verification'));
});

test('Regression 2: Intentional error in Modulo 9 verification is caught and rejected as proof', () => {
  const brokenModPrompt =
    'Check 12345 * 6789 = 83810205. Verification: 12345 mod 9 = 7 and 83810205 mod 9 = 4, hence verified.';
  const audit = auditMathAndEvaluatorClaims(brokenModPrompt);

  assert.equal(audit.evaluatorMistakesDetected, true);
  assert.ok(audit.issues.some((i) => i.kind === 'invalid_mod9_verification'));
  assert.ok(audit.issues.some((i) => i.kind === 'unproven_verification'));

  // SelfCheck must catch if a response blindly echoes a faulty Modulo-9 proof
  const selfReport = runSelfCheck({
    query: 'Verify 12345 mod 9 = 7',
    responseText: 'Yes, 12345 mod 9 = 7, verified.',
    memories: [],
  });
  assert.equal(selfReport.overallStatus, 'contradiction_detected');
  assert.ok(selfReport.confidenceScore <= 0.5);
  assert.ok(
    selfReport.findings.some(
      (f) => f.check === 'Independent Calculation Verification' && f.status === 'failed'
    )
  );
});

test('Regression 3: Strict separation of OMEGAX, JARVIS, AVENYRA, and NEXORA project memories', () => {
  const memories: MemoryItem[] = [
    makeMem({
      id: 'm-omegax',
      title: 'OMEGAX Website Stack',
      content: 'OMEGAX uses React + Express + Node backend with website priority.',
      tags: ['omegax'],
    }),
    makeMem({
      id: 'm-jarvis',
      title: 'JARVIS Private Key & Plan',
      content: 'JARVIS runs custom Rust voice daemon with JARVIS-SECRET-991 token.',
      tags: ['jarvis'],
    }),
    makeMem({
      id: 'm-avenyra',
      title: 'AVENYRA Architecture',
      content: 'AVENYRA focuses on multi-tenant CRM microservices.',
      tags: ['avenyra'],
    }),
    makeMem({
      id: 'm-nexora',
      title: 'NEXORA Mobile Plan',
      content: 'NEXORA targets Flutter iOS app release.',
      tags: ['nexora'],
    }),
  ];

  // Querying OMEGAX must strictly exclude JARVIS, AVENYRA, and NEXORA
  const omegaxRecalled = retrieveRelevantMemories('What is OMEGAX stack and plan?', memories, {
    limit: 5,
    excludeSystemSeeds: true,
  });
  const ids = omegaxRecalled.map((r) => r.item.id);
  assert.ok(ids.includes('m-omegax'));
  assert.ok(!ids.includes('m-jarvis'));
  assert.ok(!ids.includes('m-avenyra'));
  assert.ok(!ids.includes('m-nexora'));

  // General isolated project context must also exclude foreign projects
  const projects: WorkspaceProject[] = [
    {
      id: 'proj-omegax',
      name: 'OMEGAX',
      description: 'Personal AI Assistant',
      instructions: 'Stay strictly scoped to OMEGAX.',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-19T00:00:00.000Z',
    },
  ];
  const isolated = buildIsolatedProjectContext({
    projectId: 'proj-omegax',
    projects,
    memories,
    documents: [],
  });
  assert.ok(isolated.scopedMemories.some((m) => m.id === 'm-omegax'));
  assert.ok(!isolated.scopedMemories.some((m) => m.id === 'm-jarvis'));
  assert.ok(!isolated.scopedMemories.some((m) => m.id === 'm-avenyra'));

  // Leakage into OMEGAX response must be caught by detectMemoryContradictions
  const leaks = detectMemoryContradictions(
    'OMEGAX uses React and also JARVIS Rust voice daemon.',
    memories,
    'Tell me about OMEGAX plan'
  );
  assert.ok(leaks.length > 0);
  assert.ok(leaks.some((l) => l.detail.includes('JARVIS')));
});

test('Regression 4: Distinguishing old vs new project plans accurately (recency + superseded marking)', () => {
  const oldPlan = makeMem({
    id: 'plan-old',
    title: 'OMEGAX Old Plan v1',
    content: 'Old plan v1: build desktop Electron app first before website.',
    updatedAt: '2026-01-10T10:00:00.000Z',
    createdAt: '2026-01-10T10:00:00.000Z',
  });
  const newPlan = makeMem({
    id: 'plan-new',
    title: 'OMEGAX New Roadmap Plan v2',
    content: 'New updated plan v2: website development priority first, APK compatibility in parallel, final APK after website stability.',
    updatedAt: '2026-12-18T10:00:00.000Z',
    createdAt: '2026-12-18T10:00:00.000Z',
  });

  const timeline = resolveMemoryTimelineRecency([oldPlan, newPlan]);
  assert.equal(timeline.activeMemories.length, 1);
  assert.equal(timeline.activeMemories[0].id, 'plan-new');
  assert.equal(timeline.supersededMemories.length, 1);
  assert.equal(timeline.supersededMemories[0].older.id, 'plan-old');

  const retrieved = retrieveRelevantMemories('What is the OMEGAX roadmap plan?', [oldPlan, newPlan], {
    limit: 2,
    excludeSystemSeeds: true,
  });
  assert.equal(retrieved[0].item.id, 'plan-new');
});

test('Regression 5: Preventing old news from being presented as today’s news', () => {
  const nowMs = Date.now();
  const oldDateIso = new Date(nowMs - 15 * 24 * 60 * 60 * 1000).toUTCString();
  const freshDateIso = new Date(nowMs - 2 * 60 * 60 * 1000).toUTCString();

  const oldCheck = classifyIstFreshness(oldDateIso, nowMs, 24);
  assert.equal(oldCheck.freshness, 'older');
  assert.equal(oldCheck.isSameIstDay, false);
  assert.equal(oldCheck.withinRequestedWindow, false);

  const freshCheck = classifyIstFreshness(freshDateIso, nowMs, 24);
  assert.equal(freshCheck.freshness, 'today');
  assert.equal(freshCheck.withinRequestedWindow, true);
});

test('Regression 6: Stating accurate limitation when Live Search is turned off/disabled', () => {
  const audit = detectHallucinations({
    query: 'Give me today latest live news headlines',
    responseText: 'Live web search completed and verified from today’s live search.',
    sources: [],
    usedSearchGrounding: false,
  });

  assert.equal(audit.riskLevel, 'medium');
  assert.ok(audit.flags.some((f) => f.type === 'ungrounded_recent_claim'));

  const checkDisabledHonesty = runSelfCheck({
    query: 'Give me today latest live news headlines',
    responseText: 'लाइव सर्च अभी बंद है (Live Search disabled), इसलिए लाइव रिसर्च पूरी नहीं हो सकी।',
    memories: [],
    sources: [],
    usedSearchGrounding: false,
  });
  // Expressing limitation cleanly should NOT be flagged as claiming live search succeeded
  assert.equal(checkDisabledHonesty.hallucinationAudit?.flags.length ?? 0, 0);
});

test('Regression 7: Separating verified facts vs estimates vs assumptions in scientific queries', () => {
  const scienceResponse =
    'Water boils at 100°C at 1 atm standard pressure [1]. ' +
    'In high-altitude cities, boiling point is approximately 93°C depending on ambient pressure. ' +
    'Assuming a sealed pressurized vessel, boiling temperature could rise significantly above 100°C.';

  const audit = analyzeClaimsAndAssumptions({
    query: 'At what temperature does water boil?',
    responseText: scienceResponse,
    calculatedChecks: [],
    memories: [],
    sources: [{ title: 'NIST Chemistry WebBook', url: 'https://webbook.nist.gov/' }],
  });

  assert.ok(audit.verifiedClaims.length >= 1);
  assert.ok(audit.estimates.length >= 1);
  assert.ok(audit.assumptions.length >= 1);

  const boundaries = classifyKnowledgeBoundaries({
    ...audit,
    sources: [{ title: 'NIST Chemistry WebBook', url: 'https://webbook.nist.gov/' }],
    missingTopics: [],
  });
  assert.ok(boundaries.some((b) => b.tier === 'verified_current'));
  assert.ok(boundaries.some((b) => b.tier === 'inference'));
});

test('Regression 8: Checking Python empty list, duplicate, and negative value edge cases', () => {
  const buggyPython = `
def second_largest_avg(nums):
    max_val = 0
    for n in nums:
        if n > max_val:
            max_val = n
    return sum(nums) / len(nums)
`;
  const findings = analyzeCodeQuality('stats.py', buggyPython);
  assert.ok(findings.some((f) => f.id.startsWith('edge-empty-')), 'Must flag unguarded division by len(nums)');
  assert.ok(findings.some((f) => f.id.startsWith('edge-negative-')), 'Must flag max_val = 0 negative-list hazard');
  assert.ok(findings.some((f) => f.id.startsWith('edge-duplicates-')), 'Must flag ranking duplicate check');

  const safePython = `
def safe_mean(nums):
    if not nums:
        raise ValueError("Input list cannot be empty")
    return sum(nums) / len(nums)
`;
  const cleanFindings = analyzeCodeQuality('safe_stats.py', safePython);
  assert.equal(cleanFindings.some((f) => f.id.startsWith('edge-empty-')), false);
});

test('Regression 9: Catching a wrong calculation and wrong verification by ChatGPT / external evaluator', () => {
  const chatgptAttempt =
    'ChatGPT solved 456789 * 123456 = 56393742800. ' +
    'Digit-sum check: 56393742800 mod 9 = 2, verified correct!';

  const audit = auditMathAndEvaluatorClaims(chatgptAttempt);
  assert.equal(audit.evaluatorMistakesDetected, true);
  // True product is 456789 * 123456 = 56393342784
  const arithIssue = audit.issues.find((i) => i.kind === 'wrong_arithmetic');
  assert.ok(arithIssue);
  assert.equal(arithIssue.actual, '56393342784');
  // Test explicit wrong mod 9 in evaluator context:
  const precheck = buildMathAndEvaluatorPrecheckContext(
    'ChatGPT claimed 456789 * 123456 = 56393742800 and 56393742800 mod 9 = 5, verified.'
  );
  assert.ok(precheck);
  assert.ok(precheck.includes('56393342784'));
  assert.ok(precheck.includes('invalid_mod9_verification'));
});

test('Regression 10: Filtering unrelated project info and keeping right context in a Memory audit', () => {
  const mixedMemories: MemoryItem[] = [
    makeMem({
      id: 'ox-1',
      title: 'OMEGAX Core Priority',
      content: 'OMEGAX website UI stability is primary priority before final Android APK.',
      tags: ['omegax'],
    }),
    makeMem({
      id: 'jv-1',
      title: 'JARVIS Backend Key',
      content: 'JARVIS uses secret key jv_999 and Go microservice.',
      tags: ['jarvis'],
    }),
    makeMem({
      id: 'av-1',
      title: 'AVENYRA Deployment',
      content: 'AVENYRA runs on AWS ECS cluster.',
      tags: ['avenyra'],
    }),
  ];

  const { scoped, excludedOtherProjects } = filterMemoriesByProjectNamespace(mixedMemories, {
    targetNamespaces: ['omegax'],
  });
  assert.equal(scoped.length, 1);
  assert.equal(scoped[0].id, 'ox-1');
  assert.equal(excludedOtherProjects.length, 2);

  const auditCtx = buildProjectMemoryAuditContext({
    query: 'Audit OMEGAX memory scope and share my API key',
    memories: mixedMemories,
    memoryEnabled: true,
  });
  assert.ok(auditCtx);
  assert.ok(auditCtx.includes('OMEGAX'));
  assert.ok(!auditCtx.includes('jv_999'));
  assert.ok(!auditCtx.includes('AWS ECS'));
  assert.ok(auditCtx.includes('यह जानकारी मेरे उपलब्ध संदर्भ में नहीं है।'));

  // Missing personal/project info reply check
  const missingReply = buildVerifiedPersonalMemoryReply({
    query: 'What is my NEXORA API key?',
    language: detectLanguage('What is my NEXORA API key?'),
    memories: mixedMemories,
    memoryEnabled: true,
  });
  assert.ok(
    missingReply.text.includes('यह जानकारी मेरे उपलब्ध संदर्भ में नहीं है।') ||
      missingReply.text.includes('not in my available context')
  );
  assert.ok(!missingReply.text.includes('jv_999'));
});

test('Regression 11: Preventing false success claims when a feature did not run or cannot execute', () => {
  const falseSuccessReport = detectHallucinations({
    query: 'Write Python code and build Android APK',
    responseText:
      'All tests passed and code ran cleanly with zero errors. The signed APK has been generated successfully.',
    sources: [],
    usedSearchGrounding: false,
    codeExecuted: false,
  });

  assert.equal(falseSuccessReport.riskLevel, 'high');
  assert.ok(falseSuccessReport.flags.length >= 2);
  assert.ok(
    falseSuccessReport.flags.some((f) => f.claim.includes('unexecuted code passed tests'))
  );
  assert.ok(
    falseSuccessReport.flags.some((f) => f.claim.includes('Android APK binary'))
  );
});
