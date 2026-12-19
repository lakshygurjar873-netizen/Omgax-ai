import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLanguage } from './languageDetector';
import { retrieveRelevantMemories } from './memoryEngine';
import { indexMemoryVector, generateLightweightEmbedding } from './semanticVectorEngine';
import {
  createInitialProviderHealth,
  executeWithResilience,
  isNonRetryableSameModelError,
  isProviderInCooldown,
  ResponseCache,
  runLocalDeterministicEngine,
} from './routerResilience';
import {
  runSelfCheck,
  verifyAnswerAddressesQuestion,
} from './selfCheck';
import {
  buildReasoningFramework,
  classifyKnowledgeDomain,
  routeTask,
} from './taskRouter';
import { classifySituationalQueryMode, planUnifiedOrchestration } from './unifiedOrchestrator';
import { chunkDocumentText, retrieveDocumentChunks } from './documentEngine';
import { normalizeBoundingBoxes, SPECIALIZED_VISION_DISCLAIMERS } from './visionEngine';
import { evaluateResearchSources } from './researchEngine';
import {
  assertSupportedGeminiModel,
  getConfiguredExternalProviders,
  isDeprecatedOrUnsupportedModel,
  validateExternalProviderUrl,
} from '../server/externalProviders';
import { formatReadableGeminiError } from '../server/geminiService';
import {
  classifyTemporalIntent,
  extractCleanSearchTopic,
  filterRelevantWebResults,
  parseArchiveVideosJson,
  parseArxivAtomXml,
  parseBingWebRssXml,
  parseDuckDuckGoHtmlResults,
  parseDuckDuckGoImagesJson,
  parseGitHubReposJson,
  parseGoogleNewsRssXml,
  parseOpenAlexWorksJson,
  parseSearxngJson,
  parseStackOverflowResults,
  parseWikimediaCommonsJson,
  parseYouTubeSearchHtml,
  validateConfiguredSearchEndpoint,
} from '../server/liveWebSearch';
import {
  buildLocalSceneSvg,
  classifyVisualScene,
  detectMediaGenerationIntent,
  generateLocalMp4Buffer,
  generateLocalPngBuffer,
  resolveDimensionsForAspectRatio,
} from '../server/localMediaGenerator';
import { validateMediaBytes } from './creativeEngine';
import { DocumentRecord, MemoryItem, PermissionSettings, RouterConfig } from './types';

const DEFAULT_ROUTER: RouterConfig = {
  primaryModel: 'gemini-4-hydrogen',
  fallbackModel: 'gemini-3.1-flash-lite',
  autoRoute: true,
  enableCache: true,
  timeoutMs: 10000,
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

test('V15 Eval 1 & 4: Universal Knowledge Domains (History, Space, Agriculture, Business, Engineering)', () => {
  assert.equal(
    classifyKnowledgeDomain('Explain the causes and treaty outcomes of World War I in history', 'general_conversation'),
    'history_geography'
  );
  assert.equal(
    classifyKnowledgeDomain('How does Chandrayaan orbit insertion work for ISRO space missions?', 'science'),
    'space_astronomy'
  );
  assert.equal(
    classifyKnowledgeDomain('Best drip irrigation practices for black soil cotton farming in monsoon', 'science'),
    'environment_agriculture'
  );
  assert.equal(
    classifyKnowledgeDomain('Compare EBITDA vs free cash flow for evaluating startup pricing economics', 'planning_decision'),
    'business_economics'
  );
  assert.equal(
    classifyKnowledgeDomain('Structural load bearing trade-offs in microservice and civil bridge design', 'coding'),
    'engineering_architecture'
  );
});

test('V15 Eval 2: Difficult Reasoning extracts constraints, hypotheses, and trade-offs', () => {
  const fw = buildReasoningFramework(
    'Compare PostgreSQL vs MongoDB under ₹10,000 monthly budget for 6 months and explain why write latency spikes',
    'planning_decision',
    'programming_engineering'
  );
  assert.ok(fw.constraints.some((c) => c.includes('₹10,000')));
  assert.ok(fw.constraints.some((c) => c.includes('6 months')));
  assert.ok(fw.hypotheses.length >= 2);
  assert.ok(fw.tradeOffDimensions.includes('Correctness & Safety'));
});

test('V15 Eval 3: Mathematics verification passes exact math and flags arithmetic contradictions', () => {
  const ok = runSelfCheck({
    query: 'Calculate (250 * 12) + 10% of 5000',
    responseText: 'Step 1: 250 * 12 = 3000. Step 2: 10% of 5000 = 500. Total = 3500.',
    memories: [],
  });
  assert.equal(ok.overallStatus, 'verified');
  assert.equal(ok.addressesQuestion, true);

  const bad = runSelfCheck({
    query: 'Calculate 125 * 48',
    responseText: 'The final result is 5900.',
    memories: [],
  });
  assert.equal(bad.overallStatus, 'contradiction_detected');
  assert.equal(bad.retryRecommended, true);
});

test('V15 Eval 5: Coding domain & unified stack trace orchestration', () => {
  const plan = planUnifiedOrchestration({
    query: 'Debug this TypeScript error:\nTypeError: Cannot read properties of undefined\n at parseConfig (src/config.ts:42:10)',
  });
  assert.equal(plan.hasStackTrace, true);
  assert.ok(plan.capabilities.includes('coding'));
  assert.equal(plan.knowledgeDomain, 'programming_engineering');
});

test('V15 Eval 6: Multilingual Hindi & Hinglish detection and topic preservation', () => {
  const hindi = detectLanguage('भारत में सौर ऊर्जा और कृषि के भविष्य के बारे में समझाइए');
  assert.equal(hindi.language, 'hindi');

  const hinglish = detectLanguage('Bhai aaj ki Kota Rajasthan ki taaza news kya hai?');
  assert.equal(hinglish.language, 'hinglish');

  const topic = extractCleanSearchTopic('Bhai aaj ki Kota Rajasthan ki taaza news kya hai?');
  assert.ok(topic.toLowerCase().includes('kota'));
  assert.ok(topic.toLowerCase().includes('rajasthan'));
});

test('V15 Eval 7 & 8: Current News freshness, speculation separation, SearXNG & arXiv SSRF/parsing', () => {
  assert.equal(classifyTemporalIntent('What is the latest breaking world news today?'), 'current_news');

  const now = Date.parse('2026-12-07T12:00:00Z');
  const rss = `<?xml version="1.0"?><rss><channel>
    <item><title>ISRO launches new earth observation satellite - The Hindu</title><link>https://example.com/1</link><pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate></item>
    <item><title>Analyst speculation: Oil could surge next quarter - MarketWatch</title><link>https://example.com/2</link><pubDate>Sun, 06 Dec 2026 08:00:00 GMT</pubDate></item>
    <item><title>2024 retrospective review - Archive</title><link>https://example.com/3</link><pubDate>Tue, 05 Nov 2024 08:00:00 GMT</pubDate></item>
  </channel></rss>`;
  const news = parseGoogleNewsRssXml(rss, now);
  assert.equal(news.length, 3);
  assert.equal(news[0].freshness, 'today');
  assert.equal(news[1].speculative, true);
  assert.equal(news[2].freshness, 'older');

  // SSRF check on SearXNG endpoint
  assert.equal(validateConfiguredSearchEndpoint('http://169.254.169.254/latest').valid, false);
  assert.equal(validateConfiguredSearchEndpoint('http://10.0.0.5:8080').valid, false);
  assert.equal(validateConfiguredSearchEndpoint('https://searx.example.org').valid, true);
  assert.equal(validateConfiguredSearchEndpoint('http://localhost:8888').valid, true);

  const searxHits = parseSearxngJson({
    results: [
      { title: 'SearXNG Test Result', url: 'https://arxiv.org/abs/2601.00001', content: 'Verified paper', engine: 'arxiv' },
      { title: 'Invalid JS URL', url: 'javascript:alert(1)', content: 'bad' },
    ],
  });
  assert.equal(searxHits.length, 1);
  assert.equal(searxHits[0].title, 'SearXNG Test Result');

  const arxiv = parseArxivAtomXml(
    `<feed><entry><title>Quantum Error Correction Survey</title><id>https://arxiv.org/abs/2601.12345</id><published>2026-11-01T00:00:00Z</published><summary>Abstract summary text.</summary></entry></feed>`
  );
  assert.equal(arxiv.length, 1);
  assert.equal(evaluateResearchSources([{ title: 'Paper', url: arxiv[0].url }])[0].tier, 'primary');
});

test('V15 Eval 9 & 10: Document chunk retrieval & Vision uncertainty boundaries', () => {
  const docText = 'Section 1 Architecture\nPostgreSQL stores ACID relational data reliably on page 1.';
  const chunks = chunkDocumentText(docText, 300);
  const docs: DocumentRecord[] = [
    {
      id: 'doc-1',
      name: 'spec.txt',
      mimeType: 'text/plain',
      sizeBytes: docText.length,
      category: 'text',
      pageCount: 1,
      extractedText: docText,
      chunks,
      tables: [],
      summary: docText,
      createdAt: new Date().toISOString(),
    },
  ];
  const hits = retrieveDocumentChunks('PostgreSQL ACID', docs, 2);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].chunk.page, 1);

  const normalized = normalizeBoundingBoxes([{ label: 'resistor', box2d: [10, 20, 1200, -5], confidence: 0.9 }]);
  assert.deepEqual(normalized.boxes[0].box2d, [10, 0, 1000, 20]);
  assert.equal(normalized.counts.resistor, 1);
  assert.ok(SPECIALIZED_VISION_DISCLAIMERS.component.length > 10);
});

test('V15 Eval 11 & 12: Vector semantic memory retrieval & multi-step task coordination', () => {
  const mem: MemoryItem = indexMemoryVector(
    {
      id: 'mem-db',
      category: 'decision',
      title: 'Database Choice',
      content: 'Use PostgreSQL with Drizzle ORM for transactional consistency.',
      tags: ['database', 'postgres'],
      importance: 5,
      approved: true,
      revisions: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    'project'
  );
  const queryVec = generateLightweightEmbedding('Which SQL database did we choose for ACID transactions?');
  const recalled = retrieveRelevantMemories('Which SQL database did we choose?', [mem], {
    queryLocalEmbedding: queryVec,
    useLocalEmbeddings: true,
    limit: 3,
  });
  assert.equal(recalled.length, 1);
  assert.equal(recalled[0].item.id, 'mem-db');

  const route = routeTask({
    query: 'Remember my database decision, calculate 12 * 12, and research latest 2026 benchmarks',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
  });
  assert.ok(route.requiredTools?.includes('memory_retrieval'));
  assert.ok(route.requiredTools?.includes('calculations'));
  assert.ok(route.requiredTools?.includes('web_research'));
  assert.ok((route.plannedTasks?.length ?? 0) >= 3);
});

test('V15 Eval 13 & 14: Provider failure recovery, deprecated model guard & Gemini-optional provider routing', async () => {
  assert.equal(isDeprecatedOrUnsupportedModel('gemini-1.5-pro'), true);
  assert.equal(isDeprecatedOrUnsupportedModel('gemini-2.0-flash'), true);
  assert.equal(isDeprecatedOrUnsupportedModel('gemini-4-hydrogen'), false);
  assert.throws(() => assertSupportedGeminiModel('gemini-1.5-flash'));

  assert.equal(validateExternalProviderUrl('https://api.openai.com/v1').valid, true);
  assert.equal(validateExternalProviderUrl('http://169.254.169.254/v1', { allowLoopback: true }).valid, false);
  assert.equal(validateExternalProviderUrl('http://127.0.0.1:11434', { allowLoopback: true }).valid, true);

  const sanitized429 = formatReadableGeminiError(
    '{"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}'
  );
  assert.ok(sanitized429.includes('429'));
  assert.ok(!sanitized429.includes('"status":"RESOURCE_EXHAUSTED"'));

  // Gemini missing -> automatically routes to optional configured OpenAI-compatible provider
  const optRoute = routeTask({
    query: 'Explain clean architecture trade-offs',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
    availableProviders: { gemini: false, openaiCompatible: true, ollamaLocal: true },
  });
  assert.equal(optRoute.selectedModel, 'openai-compatible');
  assert.ok(optRoute.fallbackChain.includes('ollama-local'));
  assert.ok(optRoute.fallbackChain.includes('local-deterministic'));

  // Quota exhaustion / provider outage -> automatic fallback execution
  const healthMap = createInitialProviderHealth();
  const cache = new ResponseCache(5000);
  const res = await executeWithResilience({
    routing: {
      ...optRoute,
      selectedModel: 'gemini-4-hydrogen',
      fallbackChain: ['gemini-3.1-flash-lite', 'local-deterministic'],
    },
    routerConfig: { ...DEFAULT_ROUTER, maxRetries: 0 },
    query: 'Explain fallback',
    memoryDigest: 'none',
    cache,
    healthMap,
    invoker: async (model) => {
      if (model === 'gemini-4-hydrogen' || model === 'gemini-3.1-flash-lite') {
        throw new Error('429 quota exceeded');
      }
      return { text: 'Recovered via local fallback.', inputTokens: 10, outputTokens: 12 };
    },
  });
  assert.equal(res.modelUsed, 'local-deterministic');
  assert.equal(res.fallbackUsed, true);
});

test('V15 Eval 15: Self-Verification Question-Answer Relevance & 5-Tier Knowledge Boundaries', () => {
  const offTopic = verifyAnswerAddressesQuestion(
    'Compare solar thermal power vs photovoltaic solar panels efficiency',
    'Cats are popular domesticated mammals.'
  );
  assert.equal(offTopic.addressesQuestion, false);
  assert.ok(offTopic.missingTopics.includes('solar'));

  const offTopicCheck = runSelfCheck({
    query: 'Compare solar thermal power vs photovoltaic solar panels efficiency',
    responseText: 'Cats are popular domesticated mammals.',
    memories: [],
  });
  assert.equal(offTopicCheck.addressesQuestion, false);
  assert.equal(offTopicCheck.retryRecommended, true);
  assert.ok((offTopicCheck.knowledgeBoundaries ?? []).some((b) => b.tier === 'missing_info'));
});

test('V15.1 Resilience: 429 fast-failover skips same-model retries, prioritizes healthy models, and cleans Hindi/Hinglish topics', async () => {
  assert.equal(isNonRetryableSameModelError('Gemini API quota exceeded (429)'), true);
  assert.equal(isNonRetryableSameModelError('Timeout after 5000ms'), false);

  const fullRoute = routeTask({
    query: 'Explain quantum tunneling',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
    availableProviders: { gemini: true, openaiCompatible: false, ollamaLocal: false },
  });
  for (const expectedModel of [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemma-4-31b-it',
  ] as const) {
    assert.ok(
      fullRoute.selectedModel === expectedModel || fullRoute.fallbackChain.includes(expectedModel),
      `Expected ${expectedModel} in routing candidates`
    );
  }

  // Simulate 429 on primary with maxRetries=2 -> should fail over immediately after 1 attempt on primary (not 3!)
  const healthMap = createInitialProviderHealth();
  const callsByModel: Record<string, number> = {};
  const firstRun = await executeWithResilience({
    routing: {
      ...fullRoute,
      selectedModel: 'gemini-4-hydrogen',
      fallbackChain: ['gemini-3.8-flash', 'gemini-3.1-flash-lite', 'local-deterministic'],
    },
    routerConfig: { ...DEFAULT_ROUTER, maxRetries: 2, enableCache: false },
    query: 'Explain quantum tunneling',
    memoryDigest: 'none',
    healthMap,
    invoker: async (model) => {
      callsByModel[model] = (callsByModel[model] ?? 0) + 1;
      if (model === 'gemini-4-hydrogen') {
        throw new Error('429 RESOURCE_EXHAUSTED quota exceeded');
      }
      return { text: `Answered cleanly by ${model}`, inputTokens: 12, outputTokens: 20 };
    },
  });

  assert.equal(callsByModel['gemini-4-hydrogen'], 1);
  assert.equal(firstRun.modelUsed, 'gemini-3.8-flash');
  assert.equal(firstRun.fallbackUsed, true);
  assert.equal(isProviderInCooldown(healthMap['gemini-4-hydrogen']), true);

  // Second request should automatically try healthy gemini-3.8-flash BEFORE cooled-down gemini-4-hydrogen
  const secondOrder: string[] = [];
  await executeWithResilience({
    routing: {
      ...fullRoute,
      selectedModel: 'gemini-4-hydrogen',
      fallbackChain: ['gemini-3.8-flash', 'local-deterministic'],
    },
    routerConfig: { ...DEFAULT_ROUTER, maxRetries: 0, enableCache: false },
    query: 'Explain photosynthesis',
    memoryDigest: 'none',
    healthMap,
    invoker: async (model) => {
      secondOrder.push(model);
      return { text: 'OK', inputTokens: 5, outputTokens: 5 };
    },
  });
  assert.equal(secondOrder[0], 'gemini-3.8-flash');

  assert.equal(extractCleanSearchTopic('Newton ke laws kya hain?'), 'Newton laws');
  assert.equal(extractCleanSearchTopic('Photosynthesis kaise hota hai?'), 'Photosynthesis');
  assert.equal(extractCleanSearchTopic('प्रकाश संश्लेषण क्या है?'), 'प्रकाश संश्लेषण');
});

test('V15.2 Search Engine Connectors, Semantic Q&A Cache & Placeholder Env Guard', () => {
  const ddgHtml = `<div class="results">
    <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.energysage.com%2Fsolar%2F&amp;rut=123">How Solar Panels Work - EnergySage</a>
    <a class="result__snippet">Solar panels convert sunlight into Earth&#x27;s electricity using photovoltaic cells.</a>
    <a class="result__a" href="https://example.com/curtains">How to Hang Curtains Without Drilling</a>
    <a class="result__snippet">Easy home improvement guide for curtains.</a>
    <a class="result__a" href="http://127.0.0.1:8080/secret">Internal Host</a>
    <a class="result__snippet">Blocked private IP.</a>
  </div>`;
  const ddgParsed = parseDuckDuckGoHtmlResults(ddgHtml);
  assert.equal(ddgParsed.length, 2);
  assert.equal(ddgParsed[0].url, 'https://www.energysage.com/solar/');
  assert.equal(ddgParsed[0].engine, 'DuckDuckGo Web');
  assert.ok(ddgParsed[0].snippet.includes("Earth's electricity"));
  const ddgRelevant = filterRelevantWebResults(ddgParsed, 'How do solar panels generate electricity?');
  assert.equal(ddgRelevant.length, 1);
  assert.equal(ddgRelevant[0].title, 'How Solar Panels Work - EnergySage');

  const bingXml = `<?xml version="1.0" encoding="utf-8"?><rss><channel>
    <item>
      <title>Photosynthesis - Wikipedia &amp; Biology</title>
      <link>https://en.wikipedia.org/wiki/Photosynthesis</link>
      <description>Plants convert light energy into chemical energy.</description>
    </item>
    <item>
      <title>Unsafe Link</title>
      <link>http://127.0.0.1:8080/internal</link>
      <description>Should be filtered out</description>
    </item>
  </channel></rss>`;
  const bingHits = parseBingWebRssXml(bingXml);
  assert.equal(bingHits.length, 1);
  assert.equal(bingHits[0].engine, 'Bing Web');
  assert.equal(bingHits[0].title, 'Photosynthesis - Wikipedia & Biology');

  const soHits = parseStackOverflowResults(
    {
      items: [
        {
          title: 'How to fix TypeScript generic inference?',
          link: 'https://stackoverflow.com/questions/12345/ts-inference',
          score: 42,
          is_answered: true,
          accepted_answer_id: 999,
          tags: ['typescript', 'generics'],
        },
      ],
    },
    {
      999: '<p>Use a constrained type parameter:</p><pre><code>function id&lt;T extends string&gt;(v: T): T { return v; }</code></pre>',
    }
  );
  assert.equal(soHits.length, 1);
  assert.equal(soHits[0].score, 42);
  assert.ok(soHits[0].answerExcerpt?.includes('function id<T extends string>'));

  // ResponseCache hits across models, handles paraphrases, and avoids arithmetic collisions
  const cache = new ResponseCache(60_000);
  const keyPrimary = cache.buildKey('What is photosynthesis?', 'gemini-4-hydrogen', 'mem-digest');
  const keyFallback = cache.buildKey('what is photosynthesis', 'gemini-3.5-flash-lite', 'mem-digest');
  assert.equal(keyPrimary, keyFallback);

  cache.set(
    keyFallback,
    'gemini-3.5-flash-lite',
    { text: 'Photosynthesis is how plants make glucose using sunlight.', inputTokens: 10, outputTokens: 20 },
    { query: 'What is photosynthesis?', memoryDigest: 'mem-digest' }
  );

  const exactHit = cache.findMatch('What is photosynthesis?', 'mem-digest');
  assert.ok(exactHit);
  assert.equal(exactHit?.matchMode, 'exact');

  const semanticHit = cache.findMatch('Explain photosynthesis', 'mem-digest');
  assert.ok(semanticHit);
  assert.equal(semanticHit?.matchMode, 'semantic');

  // Arithmetic queries must never semantically match distinct numbers
  const mathKey = cache.buildKey('What is 12 * 14?', 'local-deterministic', 'mem-digest');
  cache.set(
    mathKey,
    'local-deterministic',
    { text: '168', inputTokens: 1, outputTokens: 1 },
    { query: 'What is 12 * 14?', memoryDigest: 'mem-digest' }
  );
  assert.equal(cache.findMatch('What is 12 * 15?', 'mem-digest'), null);

  // Placeholder environment variables should not report malformed provider URL
  const prevOpenAiBase = process.env.OPENAI_BASE_URL;
  const prevOpenAiKey = process.env.OPENAI_API_KEY;
  try {
    process.env.OPENAI_BASE_URL = 'YOUR_OPENAI_BASE_URL';
    process.env.OPENAI_API_KEY = 'MY_OPENAI_KEY';
    const providers = getConfiguredExternalProviders();
    assert.equal(providers.openaiCompatible.configured, false);
    assert.equal(providers.openaiCompatible.reason, undefined);
  } finally {
    if (prevOpenAiBase === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = prevOpenAiBase;
    if (prevOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevOpenAiKey;
  }
});

test('V15 Eval 10: Image, Video, OpenAlex & GitHub URL Parsers + SSRF Guard', () => {
  const ddgImgs = parseDuckDuckGoImagesJson({
    results: [
      {
        title: 'Solar System Diagram',
        image: 'https://upload.wikimedia.org/solar.jpg',
        thumbnail: 'https://tse1.mm.bing.net/th?id=123',
        url: 'https://en.wikipedia.org/wiki/Solar_System',
        width: 1200,
        height: 800,
        source: 'Bing',
      },
      {
        title: 'Blocked Private Image',
        image: 'http://192.168.1.5/secret.png',
        thumbnail: 'http://192.168.1.5/thumb.png',
        url: 'http://192.168.1.5/',
      },
      {
        title: 'Blocked JS Scheme',
        image: 'javascript:alert(1)',
        thumbnail: 'https://example.com/ok.jpg',
        url: 'https://example.com',
      },
    ],
  });
  assert.equal(ddgImgs.length, 1);
  assert.equal(ddgImgs[0].imageUrl, 'https://upload.wikimedia.org/solar.jpg');
  assert.equal(ddgImgs[0].pageUrl, 'https://en.wikipedia.org/wiki/Solar_System');

  const commonsImgs = parseWikimediaCommonsJson({
    query: {
      pages: {
        '101': {
          title: 'File:Solar_System_true_color.jpg',
          imageinfo: [
            {
              url: 'https://upload.wikimedia.org/wikipedia/commons/solar.jpg',
              thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/solar.jpg',
              descriptionurl: 'https://commons.wikimedia.org/wiki/File:Solar_System_true_color.jpg',
              mime: 'image/jpeg',
              width: 1600,
              height: 900,
            },
          ],
        },
        '102': {
          title: 'File:Solar_Audio.ogg',
          imageinfo: [
            {
              url: 'https://upload.wikimedia.org/wikipedia/commons/audio.ogg',
              mime: 'application/ogg',
            },
          ],
        },
      },
    },
  });
  assert.equal(commonsImgs.length, 1);
  assert.equal(commonsImgs[0].title, 'Solar System true color');
  assert.equal(commonsImgs[0].source, 'Wikimedia Commons');

  const ytHtml = `<html><script>var ytInitialData = {"contents":{"twoColumnSearchResultsRenderer":{"primaryContents":{"sectionListRenderer":{"contents":[{"itemSectionRenderer":{"contents":[{"videoRenderer":{"videoId":"libKVRa01L8","title":{"runs":[{"text":"Solar System 101 | National Geographic"}]},"ownerText":{"runs":[{"text":"National Geographic"}]},"lengthText":{"simpleText":"4:11"},"shortViewCountText":{"simpleText":"15M views"},"thumbnail":{"thumbnails":[{"url":"https://i.ytimg.com/vi/libKVRa01L8/hq720.jpg"}]}}},{"videoRenderer":{"videoId":"bad;id","title":{"simpleText":"Invalid"}}}]}}]}}}}};</script></html>`;
  const ytVids = parseYouTubeSearchHtml(ytHtml);
  assert.equal(ytVids.length, 1);
  assert.equal(ytVids[0].videoUrl, 'https://www.youtube.com/watch?v=libKVRa01L8');
  assert.equal(ytVids[0].channel, 'National Geographic');
  assert.equal(ytVids[0].duration, '4:11');
  assert.equal(ytVids[0].source, 'YouTube');

  const archiveVids = parseArchiveVideosJson({
    response: {
      docs: [
        { identifier: 'nasa_solar_tour_2024', title: ['NASA Solar Tour'] },
        { identifier: 'bad/path/../traversal', title: 'Bad Identifier' },
      ],
    },
  });
  assert.equal(archiveVids.length, 1);
  assert.equal(archiveVids[0].videoUrl, 'https://archive.org/details/nasa_solar_tour_2024');
  assert.equal(archiveVids[0].source, 'Internet Archive');

  const openAlex = parseOpenAlexWorksJson({
    results: [
      {
        title: 'Exoplanet Atmospheres & Solar Flux',
        publication_year: 2025,
        doi: 'https://doi.org/10.1000/xyz',
        cited_by_count: 84,
        primary_location: {
          landing_page_url: 'https://nature.com/articles/exoplanet-2025',
          source: { display_name: 'Nature Astronomy' },
        },
      },
      {
        title: 'Local Metadata Leak',
        primary_location: { landing_page_url: 'http://169.254.169.254/latest' },
      },
    ],
  });
  assert.equal(openAlex.length, 1);
  assert.equal(openAlex[0].venue, 'Nature Astronomy');
  assert.equal(openAlex[0].citedByCount, 84);

  const ghRepos = parseGitHubReposJson({
    items: [
      {
        full_name: 'prisma/prisma',
        html_url: 'https://github.com/prisma/prisma',
        description: 'Next-generation Node.js & TypeScript ORM',
        stargazers_count: 41000,
        language: 'TypeScript',
      },
      {
        full_name: 'evil/localhost',
        html_url: 'http://127.0.0.1/evil',
        stargazers_count: 1,
      },
    ],
  });
  assert.equal(ghRepos.length, 1);
  assert.equal(ghRepos[0].fullName, 'prisma/prisma');
  assert.equal(ghRepos[0].stars, 41000);
});

test('V16 Local Media Studio: Zero-API PNG Image & H.264 MP4 Video Generation', async () => {
  // Intent classification distinguishes generation vs URL lookup
  const genBoth = detectMediaGenerationIntent(
    'Ek futuristic cyberpunk city ki image aur 4 second video banao vertical reel'
  );
  assert.equal(genBoth.isGenerationRequest, true);
  assert.equal(genBoth.wantsImage, true);
  assert.equal(genBoth.wantsVideo, true);
  assert.equal(genBoth.requestedAspectRatio, '9:16');
  assert.equal(genBoth.requestedDurationSec, 4);

  const urlLookupOnly = detectMediaGenerationIntent('Solar System planets image URL and video URL');
  assert.equal(urlLookupOnly.isGenerationRequest, false);
  assert.equal(urlLookupOnly.wantsImage, false);
  assert.equal(urlLookupOnly.wantsVideo, false);

  const imgDims = resolveDimensionsForAspectRatio('1:1', 'image');
  assert.deepEqual(imgDims, { width: 1024, height: 1024 });

  assert.equal(classifyVisualScene('Solar system planets and galaxy nebula'), 'space_cosmos');
  assert.equal(classifyVisualScene('Sunset over Himalayan mountains'), 'sunset_mountain');
  assert.equal(classifyVisualScene('Futuristic cyberpunk neon city'), 'cyberpunk_city');

  const scene = buildLocalSceneSvg({
    prompt: 'Deep space nebula above Saturn rings',
    width: 1280,
    height: 720,
  });
  assert.equal(scene.theme, 'space_cosmos');
  assert.ok(scene.backgroundSvg.startsWith('<svg '));
  assert.ok(scene.foregroundMotionSvg.startsWith('<svg '));

  const pngOut = await generateLocalPngBuffer({
    prompt: 'Sunset mountain reflection poster',
    aspectRatio: '16:9',
  });
  assert.equal(pngOut.width, 1280);
  assert.equal(pngOut.height, 720);
  assert.equal(validateMediaBytes(pngOut.buffer, 'image').valid, true);

  const mp4Out = await generateLocalMp4Buffer({
    prompt: 'Futuristic neon cyberpunk city skyline',
    aspectRatio: '16:9',
    durationSec: 3,
  });
  assert.equal(mp4Out.width, 1280);
  assert.equal(mp4Out.height, 720);
  assert.equal(mp4Out.durationSec, 3);
  const vidCheck = validateMediaBytes(mp4Out.buffer, 'video');
  assert.equal(vidCheck.valid, true);
  assert.equal(vidCheck.detectedFormat, 'mp4');
});

test('V16.1 Situational Routing: Identity & Casual Chat Route to Gemini/Persona while News & URLs Route to Search', () => {
  const idRoute = routeTask({
    query: 'Tumhe kisne banaya hai?',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
  });
  const idMode = classifySituationalQueryMode({
    query: 'Tumhe kisne banaya hai?',
    category: idRoute.category,
    knowledgeDomain: idRoute.knowledgeDomain,
    requiredTools: idRoute.requiredTools,
  });
  assert.equal(idMode.mode, 'assistant_identity');
  assert.equal(idMode.shouldUseSearchEngine, false);
  assert.equal(idMode.shouldFetchWebContext, false);

  const enIdMode = classifySituationalQueryMode({
    query: 'Who created you?',
    category: 'general_conversation',
  });
  assert.equal(enIdMode.mode, 'assistant_identity');
  assert.equal(enIdMode.shouldUseSearchEngine, false);

  const thumKonMode = classifySituationalQueryMode({
    query: 'Thum kon ho',
    category: 'general_conversation',
  });
  assert.equal(thumKonMode.mode, 'assistant_identity');
  assert.equal(thumKonMode.shouldUseSearchEngine, false);
  assert.equal(thumKonMode.shouldFetchWebContext, false);

  const jokeMode = classifySituationalQueryMode({
    query: 'Ek joke sunao',
    category: 'general_conversation',
  });
  assert.equal(jokeMode.mode, 'conversational_casual');
  assert.equal(jokeMode.shouldUseSearchEngine, false);

  const codeMode = classifySituationalQueryMode({
    query: 'Python mein prime number check karne ka code likho',
    category: 'coding',
    requiredTools: ['coding'],
  });
  assert.equal(codeMode.mode, 'gemini_reasoning');
  assert.equal(codeMode.shouldUseSearchEngine, false);

  const newsMode = classifySituationalQueryMode({
    query: "What is today's news in Kota, Rajasthan?",
    category: 'deep_research',
    knowledgeDomain: 'current_affairs',
    requiredTools: ['web_research'],
  });
  assert.equal(newsMode.mode, 'web_search_direct');
  assert.equal(newsMode.shouldUseSearchEngine, true);
  assert.equal(newsMode.shouldFetchWebContext, true);

  const wikiMode = classifySituationalQueryMode({
    query: 'What is photosynthesis?',
    category: 'science',
  });
  assert.equal(wikiMode.mode, 'web_search_direct');
  assert.equal(wikiMode.shouldUseSearchEngine, true);

  // Offline/fallback persona check: answers identity naturally without math-only disclaimers
  const langHinglish = detectLanguage('Tumhe kisne banaya hai?');
  const localIdOut = runLocalDeterministicEngine({
    query: 'Tumhe kisne banaya hai?',
    language: langHinglish,
    memories: [],
  });
  assert.ok(localIdOut.text.includes('OMEGAX AI'));
  assert.equal(localIdOut.text.includes('sirf exact math'), false);

  // Motivational Hinglish prompt ignores unrelated seed memories like "Primary Communication Languages"
  const seedLangMem: MemoryItem[] = [
    {
      id: 'mem-pref-lang',
      category: 'preference',
      title: 'Primary Communication Languages',
      content: 'User communicates naturally in English, Hindi (Devanagari), and Hinglish.',
      tags: ['language', 'hinglish'],
      importance: 5,
      approved: true,
      revisions: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];
  const motivOut = runLocalDeterministicEngine({
    query: 'Ek chhota sa motivational message do Hinglish mein',
    language: detectLanguage('Ek chhota sa motivational message do Hinglish mein'),
    memories: seedLangMem,
  });
  assert.equal(motivOut.text.includes('Relevant Stored Memory'), false);
  assert.ok(motivOut.text.toLowerCase().includes('safar') || motivOut.text.toLowerCase().includes('step'));
});

test('V16.2 Cache filtering & fast timeout failover prevent stale fallback caching', async () => {
  const cache = new ResponseCache(60_000);
  const digest = 'none';
  const staleKey = cache.buildKey('Thum kon ho', 'local-deterministic', digest);
  cache.set(
    staleKey,
    'local-deterministic',
    {
      text: '*Search Engine Direct Answer*',
      inputTokens: 10,
      outputTokens: 20,
      sources: [{ title: 'Wiki', url: 'https://example.com' }],
    },
    { query: 'Thum kon ho', memoryDigest: digest }
  );

  // Conversational/identity lookup must reject & purge stale search-engine cache entries
  const hit = cache.findMatch('Thum kon ho', digest, true, {
    rejectSearchResults: true,
    rejectDegradedFallback: true,
    rejectLocalEngine: true,
  });
  assert.equal(hit, null);
  assert.equal(cache.get(staleKey), null);

  // Degraded fallback text is never imported or served
  const degradedKey = cache.buildKey('Ek motivational message do', 'local-deterministic', digest);
  cache.importEntries([
    {
      key: degradedKey,
      normalizedQuery: 'ek motivational message do',
      memoryDigest: digest,
      modelUsed: 'local-deterministic',
      output: {
        text: 'Notice: Cloud AI provider was unavailable (503), so OMEGAX handled this via its Local Deterministic Engine.',
        inputTokens: 5,
        outputTokens: 20,
      },
      expiresAt: Date.now() + 60_000,
    },
  ]);
  assert.equal(cache.get(degradedKey), null);

  // executeWithResilience fails over immediately on timeout even if maxRetries=1 when fallback models remain,
  // and does not persist degraded fallback output to cache
  const healthMap = createInitialProviderHealth();
  const routing = routeTask({
    query: 'Tumhe kisne banaya hai?',
    routerConfig: {
      primaryModel: 'gemini-4-hydrogen',
      fallbackModel: 'gemini-3.5-flash-lite',
      autoRoute: true,
      enableCache: true,
      preferSearchEngine: true,
      timeoutMs: 25000,
      maxRetries: 1,
      offlineMode: false,
    },
    permissions: {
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
    },
  });

  let primaryCalls = 0;
  const res = await executeWithResilience({
    routing: {
      ...routing,
      selectedModel: 'gemini-3.1-flash-lite',
      fallbackChain: ['gemini-3.5-flash-lite', 'local-deterministic'],
    },
    routerConfig: {
      primaryModel: 'gemini-4-hydrogen',
      fallbackModel: 'gemini-3.5-flash-lite',
      autoRoute: true,
      enableCache: true,
      preferSearchEngine: true,
      timeoutMs: 10000,
      maxRetries: 1,
      offlineMode: false,
    },
    query: 'Tumhe kisne banaya hai?',
    memoryDigest: digest,
    cache,
    healthMap,
    invoker: async (model) => {
      if (model === 'gemini-3.1-flash-lite') {
        primaryCalls += 1;
        throw new Error('Timeout after 10000ms on gemini-3.1-flash-lite');
      }
      return {
        text: 'Mujhe OMEGAX AI ke roop mein banaya gaya hai.',
        inputTokens: 12,
        outputTokens: 15,
      };
    },
  });
  assert.equal(primaryCalls, 1);
  assert.equal(res.modelUsed, 'gemini-3.5-flash-lite');
  assert.equal(res.fallbackUsed, true);
});






