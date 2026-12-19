import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSmartFollowUps } from './followUpEngine';
import { routeTask } from './taskRouter';
import { classifySituationalQueryMode, isRawWebLinksRequest } from './unifiedOrchestrator';
import { PermissionSettings, RouterConfig } from './types';
import { isHorizontalRuleLine, parseMarkdownTableAt } from '../utils/markdownParser';

const DEFAULT_ROUTER: RouterConfig = {
  primaryModel: 'gemini-4-hydrogen',
  fallbackModel: 'gemini-3.1-flash-lite',
  autoRoute: true,
  enableCache: true,
  preferSearchEngine: false,
  timeoutMs: 25000,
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

test('Markdown parser accurately parses aligned tables and horizontal rules', () => {
  const lines = [
    'Intro text',
    '| Feature | Option A | Cost |',
    '| :--- | :---: | ---: |',
    '| Speed | Fast | ₹1,200 |',
    '| Safety | High | ₹2,400 |',
    '---',
    'After rule',
  ];

  const parsed = parseMarkdownTableAt(lines, 1);
  assert.ok(parsed);
  assert.deepEqual(parsed.table.headers, ['Feature', 'Option A', 'Cost']);
  assert.deepEqual(parsed.table.alignments, ['left', 'center', 'right']);
  assert.equal(parsed.table.rows.length, 2);
  assert.deepEqual(parsed.table.rows[0], ['Speed', 'Fast', '₹1,200']);
  assert.equal(parsed.nextIndex, 5);
  assert.equal(isHorizontalRuleLine(lines[5]), true);
  assert.equal(isHorizontalRuleLine('Intro text'), false);
});

test('Expanded Hinglish/Hindi identity & greeting patterns avoid misrouting to web search', () => {
  for (const prompt of [
    'Thum kon ho',
    'kaun ho tum?',
    'omega kya hai',
    'ओमेगा कौन है?',
    'who r u',
    'Hello Omegax',
    'Sab badhiya',
  ]) {
    const cls = routeTask({
      query: prompt,
      routerConfig: DEFAULT_ROUTER,
      permissions: DEFAULT_PERMS,
    });
    const mode = classifySituationalQueryMode({
      query: prompt,
      category: cls.category,
      knowledgeDomain: cls.knowledgeDomain,
      requiredTools: cls.requiredTools,
    });
    assert.ok(
      mode.mode === 'assistant_identity' || mode.mode === 'conversational_casual',
      `Expected identity/casual mode for "${prompt}", got ${mode.mode}`
    );
    assert.equal(mode.shouldUseSearchEngine, false);
  }
});

test('Substantive questions route to gemini-4-hydrogen instead of downgrading to flash-lite', () => {
  const q1 = routeTask({
    query: 'Quantum computing kya hota hai?',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
  });
  assert.equal(q1.selectedModel, 'gemini-4-hydrogen');
  assert.ok(q1.thinkingDepth === 'MEDIUM' || q1.thinkingDepth === 'HIGH');

  const greeting = routeTask({
    query: 'Hi',
    routerConfig: DEFAULT_ROUTER,
    permissions: DEFAULT_PERMS,
  });
  assert.equal(greeting.selectedModel, 'gemini-3.1-flash-lite');

  assert.equal(isRawWebLinksRequest('Find youtube links for Python tutorial'), true);
  assert.equal(isRawWebLinksRequest('Explain React server components clearly'), false);
});

test('Smart follow-up generator creates bilingual context-aware prompts', () => {
  const hindiFollowUps = buildSmartFollowUps({
    query: 'क्वांटम कंप्यूटिंग क्या है?',
    responseText: '### क्वांटम कंप्यूटिंग\nयह क्वांटम बिट्स (qubits) पर आधारित है।',
    category: 'science',
    language: 'hindi',
    situationalMode: 'gemini_reasoning',
  });
  assert.equal(hindiFollowUps.length, 3);
  assert.ok(hindiFollowUps.some((f) => f.includes('क्वांटम कंप्यूटिंग')));

  const hinglishCoding = buildSmartFollowUps({
    query: 'Write binary search in TypeScript',
    responseText: '```ts\nfunction binarySearch() {}\n```',
    category: 'coding',
    language: 'hinglish',
    situationalMode: 'gemini_reasoning',
  });
  assert.equal(hinglishCoding.length, 3);
  assert.ok(hinglishCoding[0].toLowerCase().includes('unit test'));

  const casual = buildSmartFollowUps({
    query: 'Hi',
    responseText: 'Hello! How can I help you today?',
    category: 'general_conversation',
    language: 'english',
    situationalMode: 'conversational_casual',
  });
  assert.equal(casual.length, 0);
});
