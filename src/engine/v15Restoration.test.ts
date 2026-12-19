import assert from 'node:assert/strict';
import test from 'node:test';
import { retrieveRelevantMemories } from './memoryEngine';
import {
  LIGHTWEIGHT_EMBEDDING_DIM,
  base64ToFloatArray,
  buildRoomVectorEntities,
  floatArrayToBase64,
  generateLightweightEmbedding,
  indexMemoryVector,
} from './semanticVectorEngine';
import { ChatSession, MemoryItem } from './types';
import { filterChatSessions } from '../utils/sessionSearch';
import {
  classifyTemporalIntent,
  extractCleanSearchTopic,
  groupCorroboratedNews,
  parseGoogleNewsRssXml,
} from '../server/liveWebSearch';
import { formatReadableGeminiError } from '../server/geminiService';

test('V15 Semantic Vector Engine: 128d L2-normalized embedding & Room FloatArray roundtrip', () => {
  const vec = generateLightweightEmbedding(
    'User prefers Hinglish and Devanagari Hindi communication style',
    { category: 'preference', layer: 'long_term' }
  );
  assert.equal(vec.length, LIGHTWEIGHT_EMBEDDING_DIM);
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  assert.ok(Math.abs(norm - 1.0) < 0.01, `Expected unit L2 norm, got ${norm}`);

  const encoded = floatArrayToBase64(vec);
  const decoded = base64ToFloatArray(encoded);
  assert.equal(decoded.length, vec.length);
  for (let i = 0; i < vec.length; i += 1) {
    assert.ok(Math.abs(decoded[i] - vec[i]) < 0.0001);
  }
});

test('V15 Semantic Vector Retrieval: retrieves user preferences and Room context semantically', () => {
  const now = '2026-12-07T00:00:00.000Z';
  const rawMemories: MemoryItem[] = [
    {
      id: 'mem-lang-pref',
      category: 'preference',
      layer: 'long_term',
      title: 'Primary Communication Style',
      content: 'Always reply in Hinglish and English with concise bullet takeaways.',
      tags: ['language', 'hinglish', 'tone'],
      importance: 5,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem-android-room',
      category: 'decision',
      layer: 'project',
      title: 'Android Local Persistence Decision',
      content: 'Use Kotlin, Room SQLite database, and Jetpack Compose MVVM architecture.',
      tags: ['android', 'room', 'kotlin', 'sqlite'],
      importance: 4,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem-secret-excluded',
      category: 'knowledge',
      layer: 'knowledge',
      title: 'Private API Credential',
      content: 'ENCRYPTED_CIPHER_PAYLOAD',
      tags: ['secret'],
      importance: 5,
      approved: true,
      encrypted: true,
      sensitive: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const indexed = rawMemories.map((m) => indexMemoryVector(m, m.layer ?? 'long_term'));
  const roomEntities = buildRoomVectorEntities(indexed);
  assert.equal(roomEntities.length, 2);
  assert.ok(roomEntities.every((e) => !e.encrypted && e.embeddingDim === LIGHTWEIGHT_EMBEDDING_DIM));

  // Paraphrased query about mobile sqlite persistence should rank Android Room decision highest
  const androidHits = retrieveRelevantMemories('mobile sqlite database stack on kotlin', indexed, {
    limit: 3,
  });
  assert.ok(androidHits.length >= 1);
  assert.equal(androidHits[0].item.id, 'mem-android-room');
  assert.equal(androidHits[0].matchType, 'semantic');
  assert.equal(androidHits[0].embeddingSource, 'local');

  // Paraphrased Hindi/English query about bhasha/style preference should rank preference record high
  const prefHits = retrieveRelevantMemories('What bhasha and speaking style do I prefer?', indexed, {
    limit: 3,
  });
  assert.ok(prefHits.some((h) => h.item.id === 'mem-lang-pref'));
  const langHit = prefHits.find((h) => h.item.id === 'mem-lang-pref')!;
  assert.equal(langHit.matchType, 'semantic');
});

test('V15 Sidebar Session Search filters by title and message keyword with snippets', () => {
  const sessions: ChatSession[] = [
    {
      id: 's-1',
      title: 'Kota Weather & News',
      createdAt: '2026-12-07T00:00:00Z',
      updatedAt: '2026-12-07T00:00:00Z',
      messages: [
        { id: 'm1', role: 'user', content: 'What is today news in Kota Rajasthan?', createdAt: '2026-12-07T00:00:00Z' },
      ],
    },
    {
      id: 's-2',
      title: 'Kotlin Build Diagnostics',
      createdAt: '2026-12-07T00:00:00Z',
      updatedAt: '2026-12-07T00:00:00Z',
      messages: [
        { id: 'm2', role: 'assistant', content: 'Configure Room DAO with FloatArray TypeConverter.', createdAt: '2026-12-07T00:00:00Z' },
      ],
    },
  ];

  assert.equal(filterChatSessions(sessions, '').length, 2);
  const titleMatch = filterChatSessions(sessions, 'kota');
  assert.equal(titleMatch.length, 1);
  assert.equal(titleMatch[0].session.id, 's-1');
  assert.equal(titleMatch[0].matchedInTitle, true);

  const bodyMatch = filterChatSessions(sessions, 'typeconverter room');
  assert.equal(bodyMatch.length, 1);
  assert.equal(bodyMatch[0].session.id, 's-2');
  assert.ok(bodyMatch[0].matchedSnippet?.includes('TypeConverter'));
});

test('V15 Live Web Search & Error Sanitizer handle temporal classification, RSS parsing & 429 cleanup', () => {
  assert.equal(classifyTemporalIntent("What is today's news in Kota, Rajasthan?"), 'current_news');
  assert.equal(classifyTemporalIntent("Explain Ashoka's rock edicts in history"), 'historical');
  assert.equal(classifyTemporalIntent('Future outlook of AI by 2035'), 'future_outlook');
  assert.equal(extractCleanSearchTopic("What is today's news in Kota, Rajasthan?"), 'Kota Rajasthan');

  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss><channel>
    <item>
      <title>Kota coaching ecosystem launches student wellness initiative - The Hindu</title>
      <link>https://news.google.com/rss/articles/sample1</link>
      <pubDate>Sun, 07 Dec 2026 06:00:00 GMT</pubDate>
      <source url="https://www.thehindu.com">The Hindu</source>
    </item>
    <item>
      <title>Kota coaching ecosystem launches student wellness initiative - Indian Express</title>
      <link>https://news.google.com/rss/articles/sample2</link>
      <pubDate>Sun, 07 Dec 2026 07:00:00 GMT</pubDate>
      <source url="https://indianexpress.com">Indian Express</source>
    </item>
  </channel></rss>`;

  const refNow = Date.parse('2026-12-07T10:00:00Z');
  const parsed = parseGoogleNewsRssXml(sampleXml, refNow);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].freshness, 'today');
  assert.equal(parsed[0].source, 'Indian Express');

  const corroborated = groupCorroboratedNews(parsed);
  assert.equal(corroborated.length, 2);
  assert.equal(corroborated[0].corroboratedBy, 2);

  const raw429 = '{"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}';
  const clean429 = formatReadableGeminiError(new Error(raw429));
  assert.ok(clean429.includes('429'));
  assert.ok(!clean429.includes('"status"'));
});
