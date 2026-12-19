import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getActivityMessage,
  getFinalSynthesisActivityForContext,
  getInitialActivityForContext,
} from './activityStatus';
import { buildIsolatedProjectContext } from './projectContext';
import {
  enrichGroundingSources,
  extractDomainFromUrl,
  shouldExposeExternalNavigationCards,
  shouldExposeSourcesPanel,
} from './sourceVisibility';
import {
  detectWeatherIntent,
  extractRequestedWebsiteCount,
  wmoWeatherCodeToText,
} from './weatherAndNews';

test('activityStatus maps authentic context-aware progress messages', () => {
  assert.equal(
    getInitialActivityForContext({ executionMode: 'auto', category: 'general_conversation' }),
    'Understanding your question...'
  );
  assert.equal(
    getInitialActivityForContext({ executionMode: 'auto', category: 'coding', isCoding: true }),
    'Understanding your code...'
  );
  assert.equal(
    getInitialActivityForContext({ executionMode: 'deep_research', category: 'deep_research' }),
    'Planning research...'
  );
  assert.equal(
    getInitialActivityForContext({
      executionMode: 'auto',
      category: 'general_conversation',
      isWeather: true,
    }),
    'Checking weather location...'
  );
  assert.equal(
    getInitialActivityForContext({
      executionMode: 'auto',
      category: 'creative',
      isImageGeneration: true,
    }),
    'Understanding image requirements...'
  );
  assert.equal(
    getInitialActivityForContext({
      executionMode: 'auto',
      category: 'document_analysis',
      isDocumentAnalysis: true,
    }),
    'Reading document...'
  );
  assert.equal(
    getFinalSynthesisActivityForContext({
      executionMode: 'deep_research',
      category: 'deep_research',
    }),
    'Preparing research report...'
  );
  assert.equal(getActivityMessage('cross_checking'), 'Cross-checking findings...');
});

test('sourceVisibility hides sources for ordinary/math/coding and exposes for research/news/explicit', () => {
  const sampleSources = [{ title: 'Reuters Brief', url: 'https://www.reuters.com/world/story' }];

  assert.equal(
    shouldExposeSourcesPanel({
      query: 'What is 14 * 25?',
      executionMode: 'auto',
      situationalMode: 'mathematics_local',
      temporalIntent: 'general',
      isWeatherQuery: false,
      usedLiveWebResearch: false,
      sources: sampleSources,
    }),
    false
  );

  assert.equal(
    shouldExposeSourcesPanel({
      query: 'Write a TypeScript debounce function',
      executionMode: 'auto',
      situationalMode: 'gemini_reasoning',
      temporalIntent: 'general',
      isWeatherQuery: false,
      usedLiveWebResearch: false,
      sources: sampleSources,
    }),
    false
  );

  assert.equal(
    shouldExposeSourcesPanel({
      query: 'Who are you?',
      executionMode: 'auto',
      situationalMode: 'assistant_identity',
      temporalIntent: 'general',
      isWeatherQuery: false,
      usedLiveWebResearch: false,
      sources: sampleSources,
    }),
    false
  );

  assert.equal(
    shouldExposeSourcesPanel({
      query: 'Latest AI news today',
      executionMode: 'auto',
      situationalMode: 'web_search_direct',
      temporalIntent: 'current_news',
      isWeatherQuery: false,
      usedLiveWebResearch: true,
      sources: sampleSources,
    }),
    true
  );

  assert.equal(
    shouldExposeSourcesPanel({
      query: 'Explain quantum computing and share sources',
      executionMode: 'auto',
      situationalMode: 'gemini_reasoning',
      temporalIntent: 'general',
      isWeatherQuery: false,
      usedLiveWebResearch: true,
      sources: sampleSources,
    }),
    true
  );

  assert.equal(
    shouldExposeExternalNavigationCards({
      query: 'Latest news today',
      isLocationMapsQuery: false,
      links: [
        {
          service: 'brave_search',
          label: 'Brave News Search',
          url: 'https://search.brave.com',
          mode: 'news_search',
        },
      ],
    }),
    false
  );

  assert.equal(
    shouldExposeExternalNavigationCards({
      query: 'Restaurants near Connaught Place',
      isLocationMapsQuery: true,
      links: [
        {
          service: 'google_maps',
          label: 'Google Maps',
          url: 'https://maps.google.com',
          mode: 'place_search',
        },
      ],
    }),
    true
  );

  assert.equal(extractDomainFromUrl('https://www.bbc.com/news/tech'), 'bbc.com');
  const enriched = enrichGroundingSources([
    { title: 'BBC Tech', url: 'https://www.bbc.com/news/tech' },
    { title: 'Duplicate', url: 'https://www.bbc.com/news/tech' },
  ]);
  assert.equal(enriched.length, 1);
  assert.equal(enriched[0].domain, 'bbc.com');
  assert.equal(enriched[0].publisher, 'Bbc');
});

test('projectContext enforces strict context isolation across projects and general chat', () => {
  const projects = [
    {
      id: 'proj-alpha',
      name: 'Alpha Mobile',
      description: 'iOS & Android launch',
      instructions: 'Always respond with Kotlin snippets',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    {
      id: 'proj-beta',
      name: 'Beta Finance',
      description: 'Quarterly tax compliance',
      instructions: 'Use GST audit format only',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
  ];
  const memories = [
    {
      id: 'm-global',
      category: 'knowledge' as const,
      title: 'Global note',
      content: 'User prefers concise replies',
      tags: [] as string[],
      importance: 3 as const,
      approved: true,
      revisions: [],
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    {
      id: 'm-alpha',
      category: 'project' as const,
      projectId: 'proj-alpha',
      title: 'Alpha key',
      content: 'Alpha minSdk is 26',
      tags: [] as string[],
      importance: 4 as const,
      approved: true,
      revisions: [],
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    {
      id: 'm-beta',
      category: 'project' as const,
      projectId: 'proj-beta',
      title: 'Beta key',
      content: 'Beta FY ends March 31',
      tags: [] as string[],
      importance: 4 as const,
      approved: true,
      revisions: [],
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
  ];
  const documents = [
    {
      id: 'd-general',
      name: 'general.txt',
      mimeType: 'text/plain',
      sizeBytes: 128,
      category: 'text' as const,
      pageCount: 1,
      chunks: [],
      tables: [],
      summary: 'general',
      extractedText: 'general doc',
      createdAt: '2026-01-01',
    },
    {
      id: 'd-alpha',
      projectId: 'proj-alpha',
      name: 'alpha-spec.md',
      mimeType: 'text/markdown',
      sizeBytes: 256,
      category: 'text' as const,
      pageCount: 1,
      chunks: [],
      tables: [],
      summary: 'alpha spec',
      extractedText: 'alpha details',
      createdAt: '2026-01-01',
    },
    {
      id: 'd-beta',
      projectId: 'proj-beta',
      name: 'beta-ledger.csv',
      mimeType: 'text/csv',
      sizeBytes: 512,
      category: 'spreadsheet' as const,
      pageCount: 1,
      chunks: [],
      tables: [],
      summary: 'beta ledger',
      extractedText: 'beta numbers',
      createdAt: '2026-01-01',
    },
  ];

  const generalCtx = buildIsolatedProjectContext({ projects, memories, documents });
  assert.equal(generalCtx.instructionsDirective, '');
  assert.equal(generalCtx.scopedMemories.some((m) => m.projectId), false);
  assert.deepEqual(
    generalCtx.scopedDocuments.map((d) => d.id),
    ['d-general']
  );

  const alphaCtx = buildIsolatedProjectContext({
    projectId: 'proj-alpha',
    projects,
    memories,
    documents,
  });
  assert.match(alphaCtx.instructionsDirective, /Alpha Mobile/);
  assert.match(alphaCtx.instructionsDirective, /Kotlin snippets/);
  assert.doesNotMatch(alphaCtx.instructionsDirective, /Beta Finance/);
  assert.equal(
    alphaCtx.scopedMemories.some((m) => m.projectId === 'proj-beta'),
    false
  );
  assert.deepEqual(
    alphaCtx.scopedDocuments.map((d) => d.id),
    ['d-alpha']
  );
});

test('weatherAndNews detects weather intent, extracts city cleanly, and disambiguates news', () => {
  const delhi = detectWeatherIntent("What is today's weather in New Delhi?");
  assert.equal(delhi.isWeatherQuery, true);
  assert.equal(delhi.location, 'New Delhi');

  const hindiCity = detectWeatherIntent('Jaipur ka mausam kaisa hai aaj?');
  assert.equal(hindiCity.isWeatherQuery, true);
  assert.equal(hindiCity.location, 'Jaipur');

  const missingCity = detectWeatherIntent("What's the weather today?");
  assert.equal(missingCity.isWeatherQuery, true);
  assert.equal(missingCity.location, undefined);

  const cycloneNews = detectWeatherIntent('Latest news about cyclone in Bay of Bengal');
  assert.equal(cycloneNews.isWeatherQuery, false);

  assert.equal(extractRequestedWebsiteCount('Check 10 websites for latest AI updates'), 10);
  assert.equal(wmoWeatherCodeToText(0), 'Clear sky');
});
