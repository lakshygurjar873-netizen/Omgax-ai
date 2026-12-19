import assert from 'node:assert/strict';
import test from 'node:test';
import { detectExplicitLanguageOverride, detectLanguage } from './languageDetector';
import { resolveConversationalReferences } from './memoryEngine';
import {
  InFlightRequestCoalescer,
  ResponseCache,
  createInitialProviderHealth,
  executeWithResilience,
  runLocalDeterministicEngine,
  selectBoundedCloudCandidates,
} from './routerResilience';
import { runSelfCheck, verifyInlineEquationsInResponse } from './selfCheck';
import { routeTask, selectAdaptiveResponseProfile } from './taskRouter';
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

test('Language detector accurately identifies Hindi, Hinglish, English and explicit overrides', () => {
  assert.equal(detectLanguage('भारत की राजधानी क्या है?').language, 'hindi');
  assert.equal(detectLanguage('Bhai yeh feature thoda aasan bhasha mein samjhao').language, 'hinglish');
  assert.equal(detectLanguage('Explain how HTTP/2 multiplexing works').language, 'english');

  // Explicit overrides
  assert.equal(detectExplicitLanguageOverride('Explain gravity in Hindi'), 'hindi');
  const enToHi = detectLanguage('Explain photosynthesis in Hindi');
  assert.equal(enToHi.language, 'hindi');
  assert.equal(enToHi.inputLanguage, 'english');
  assert.equal(enToHi.requestedOverride, true);

  const hiToEn = detectLanguage('कृपया इसे English mein samjhao');
  assert.equal(hiToEn.language, 'english');
  assert.equal(hiToEn.requestedOverride, true);

  const hinglishReq = detectLanguage('Write React notes in Hinglish');
  assert.equal(hinglishReq.language, 'hinglish');
  assert.equal(hinglishReq.requestedOverride, true);
});

test('Context reference resolver handles chained follow-ups and anchors back to active session topic', () => {
  const empty = resolveConversationalReferences('explain again', []);
  assert.equal(empty.isContextualFollowUp, false);
  assert.equal(empty.followUpKind, 'none');

  const history: Array<{ role: 'user' | 'assistant'; content: string }> = [
    { role: 'user', content: 'Explain React Server Components and streaming SSR' },
    {
      role: 'assistant',
      content: 'React Server Components execute strictly on the server so zero component JS ships to the client bundle.',
    },
    { role: 'user', content: 'explain again' },
    {
      role: 'assistant',
      content: 'Think of Server Components like pre-rendered UI templates generated on the server before reaching the browser.',
    },
  ];

  const followUp = resolveConversationalReferences('give an example', history);
  assert.equal(followUp.isContextualFollowUp, true);
  assert.equal(followUp.followUpKind, 're_explain');
  assert.ok(followUp.topicAnchor?.includes('React Server Components'));
  assert.ok(followUp.resolvedQuery.includes('React Server Components'));

  const cont = resolveConversationalReferences('continue', history);
  assert.equal(cont.isContextualFollowUp, true);
  assert.equal(cont.followUpKind, 'continuation');

  const featRef = resolveConversationalReferences('tell me more about that feature', history);
  assert.equal(featRef.isContextualFollowUp, true);
  assert.equal(featRef.followUpKind, 'reference');
});

test('Adaptive response profile adapts to simple, complex, technical, educational, and creative prompts', () => {
  const simple = selectAdaptiveResponseProfile({
    query: 'What is the boiling point of water?',
    category: 'general_conversation',
    knowledgeDomain: 'general_knowledge',
    complexity: 'low',
  });
  assert.equal(simple.mode, 'concise_simple');
  assert.equal(simple.targetLength, 'short');

  const technical = selectAdaptiveResponseProfile({
    query: 'Debug race condition in TypeScript async queue concurrency',
    category: 'coding',
    knowledgeDomain: 'programming_engineering',
    complexity: 'high',
  });
  assert.equal(technical.mode, 'technical_specialist');
  assert.equal(technical.targetLength, 'comprehensive');

  const educational = selectAdaptiveResponseProfile({
    query: 'How does photosynthesis work step by step?',
    category: 'science',
    knowledgeDomain: 'science_technology',
    complexity: 'medium',
  });
  assert.equal(educational.mode, 'educational_step_by_step');

  const creative = selectAdaptiveResponseProfile({
    query: 'Write a short inspiring poem about rain',
    category: 'creative',
    knowledgeDomain: 'creative_analytical',
    complexity: 'low',
  });
  assert.equal(creative.mode, 'creative_expressive');

  const complexDecision = routeTask({
    query: 'Compare PostgreSQL vs DynamoDB architecture trade-offs for multi-tenant SaaS',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
  });
  assert.equal(complexDecision.adaptiveResponseProfile?.mode, 'technical_specialist');

  const nonCodingCompare = routeTask({
    query: 'Compare solar energy vs wind energy pros and cons for rural India roadmap',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
  });
  assert.equal(nonCodingCompare.adaptiveResponseProfile?.mode, 'detailed_complex');
  assert.equal(nonCodingCompare.adaptiveResponseProfile?.targetLength, 'comprehensive');
});

test('Self-check catches wrong inline arithmetic equations while ignoring fenced code blocks', () => {
  const wrongInline = verifyInlineEquationsInResponse(
    'We calculate total cost as 25 * 4 = 90 and tax 100 + 20 = 120.'
  );
  assert.equal(wrongInline.length, 1);
  assert.equal(wrongInline[0].expression, '25 * 4');
  assert.equal(wrongInline[0].claimed, 90);
  assert.equal(wrongInline[0].expected, 100);

  const codeOnly = verifyInlineEquationsInResponse(
    '```ts\nconst val = 25 * 4;\n// 25 * 4 = 90 example mock\n```\nThe verified value is 25 * 4 = 100.'
  );
  assert.equal(codeOnly.length, 0);

  const report = runSelfCheck({
    query: 'Compute total cost for 25 * 4',
    responseText: 'Total cost is 25 * 4 = 90.',
    memories: [],
  });
  assert.equal(report.overallStatus, 'contradiction_detected');
  assert.equal(report.retryRecommended, true);
  assert.equal(report.correctedEquations?.length, 1);
});

test('Bounded cloud failover preserves non-Gemini external providers and falls back safely', async () => {
  const candidates: Parameters<typeof selectBoundedCloudCandidates>[0] = [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'openai-compatible',
    'ollama-local',
  ];
  const bounded = selectBoundedCloudCandidates(candidates, 3);
  assert.equal(bounded.length, 3);
  assert.ok(bounded.includes('gemini-4-hydrogen'));
  assert.ok(bounded.includes('openai-compatible'));
  assert.ok(bounded.includes('ollama-local'));

  const routing = routeTask({
    query: 'Summarize distributed consensus algorithms',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
    availableProviders: {
      gemini: true,
      openaiCompatible: true,
      ollamaLocal: true,
    },
  });

  const healthMap = createInitialProviderHealth();
  const attempted: string[] = [];

  const result = await executeWithResilience({
    routing,
    routerConfig: { ...DEFAULT_ROUTER, enableCache: false, maxRetries: 0 },
    query: 'Summarize distributed consensus algorithms',
    memoryDigest: 'none',
    healthMap,
    maxCloudModels: 3,
    invoker: async (model) => {
      attempted.push(model);
      if (model.startsWith('gemini-') || model === 'gemma-4-31b-it') {
        throw new Error('429 RESOURCE_EXHAUSTED quota exceeded');
      }
      if (model === 'openai-compatible') {
        return {
          text: 'Raft and Paxos achieve replicated log consensus.',
          inputTokens: 20,
          outputTokens: 12,
        };
      }
      throw new Error('Should not reach later fallbacks after openai-compatible succeeds');
    },
  });

  assert.equal(result.modelUsed, 'openai-compatible');
  assert.equal(result.fallbackUsed, true);
  assert.ok(attempted.includes('gemini-4-hydrogen'));
  assert.ok(attempted.includes('openai-compatible'));

  const localCtx = runLocalDeterministicEngine({
    query: 'continue',
    language: detectLanguage('continue'),
    memories: [],
    contextHint: 'Topic: "React Server Components"',
    reasonForFallback: '429 quota exceeded',
  });
  assert.ok(localCtx.text.includes('React Server Components'));
});

test('Cache isolation prevents cross-session follow-up bleed and InFlightRequestCoalescer deduplicates concurrent calls', async () => {
  const cache = new ResponseCache();
  const healthMap = createInitialProviderHealth();
  const routing = routeTask({
    query: 'explain again',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
  });

  // Even if cache has an entry under "explain again", disableCache blocks reading or writing it
  cache.set(
    cache.buildKey('explain again', 'gemini-4-hydrogen', 'none', {
      intentMode: 'gemini_reasoning',
      language: 'english',
      sourceContext: 'ai_direct:general',
    }),
    'gemini-4-hydrogen',
    { text: 'Session A Quantum Computing answer', inputTokens: 10, outputTokens: 10 },
    {
      query: 'explain again',
      memoryDigest: 'none',
      intentMode: 'gemini_reasoning',
      language: 'english',
      sourceContext: 'ai_direct:general',
    }
  );

  let modelInvocations = 0;
  const sessionBResult = await executeWithResilience({
    routing,
    routerConfig: { ...DEFAULT_ROUTER, enableCache: false },
    query: 'explain again',
    memoryDigest: 'none',
    cache,
    cacheFilter: {
      intentMode: 'gemini_reasoning',
      language: 'english',
      sourceContext: 'ai_direct:general',
      disableCache: true,
    },
    healthMap,
    invoker: async () => {
      modelInvocations += 1;
      return { text: 'Session B TypeScript explanation', inputTokens: 12, outputTokens: 14 };
    },
  });

  assert.equal(sessionBResult.cached, false);
  assert.equal(modelInvocations, 1);
  assert.equal(sessionBResult.output.text, 'Session B TypeScript explanation');

  // Coalescer deduplication
  const coalescer = new InFlightRequestCoalescer();
  let upstreamCalls = 0;
  const factory = async () => {
    upstreamCalls += 1;
    await new Promise((r) => setTimeout(r, 25));
    return 'coalesced-ok';
  };

  const [r1, r2, r3] = await Promise.all([
    coalescer.run('sess1::0::english::hello', factory),
    coalescer.run('sess1::0::english::hello', factory),
    coalescer.run('sess1::0::english::hello', factory),
  ]);

  assert.equal(r1, 'coalesced-ok');
  assert.equal(r2, 'coalesced-ok');
  assert.equal(r3, 'coalesced-ok');
  assert.equal(upstreamCalls, 1);
  assert.equal(coalescer.size(), 0);
});
