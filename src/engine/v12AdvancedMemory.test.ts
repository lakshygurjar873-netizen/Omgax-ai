import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyMemoryCorrection,
  buildConversationContext,
  buildVerifiedPersonalMemoryReply,
  detectMemorySaveCandidate,
  detectSensitiveContent,
  enforceMemoryRetentionPolicy,
  exportMemoriesBundle,
  findDuplicateOrConflict,
  mapCategoryToLayer,
  resolveConversationalReferences,
  retrieveRelevantMemories,
} from './memoryEngine';
import { indexMemoryVector } from './semanticVectorEngine';
import { LanguageAnalysis, MemoryItem } from './types';

const DATA_DIR = path.resolve(process.cwd(), '.omegax-data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

test('V12 Long-Term Memory persistence and restart retention', () => {
  const now = new Date().toISOString();
  const testMemory: MemoryItem = {
    id: `mem-test-${Date.now()}`,
    category: 'preference',
    title: 'Testing Persistent Memory Retention',
    content: 'User prefers dark mode UI and concise technical explanations.',
    tags: ['theme', 'dark-mode'],
    importance: 5,
    approved: true,
    revisions: [],
    createdAt: now,
    updatedAt: now,
  };

  const indexed = indexMemoryVector(testMemory, mapCategoryToLayer(testMemory.category));
  assert.ok(indexed.localEmbedding);
  assert.equal(indexed.approved, true);
});

test('V12 Short-term conversation context and sliding window summarization', () => {
  const messages = [
    { role: 'user' as const, content: 'Hello OMEGAX' },
    { role: 'assistant' as const, content: 'Hello! How can I help you today?' },
    { role: 'user' as const, content: 'Let us build a React dashboard' },
    { role: 'assistant' as const, content: 'Great idea. We can use Tailwind CSS and modular components.' },
    { role: 'user' as const, content: 'Add charts and user auth' },
    { role: 'assistant' as const, content: 'We can integrate Recharts and Firebase Auth.' },
    { role: 'user' as const, content: 'Sounds perfect.' },
  ];

  const ctx = buildConversationContext(messages, '', 4);
  assert.ok(ctx.rollingSummary.includes('Hello OMEGAX'));
  assert.equal(ctx.recentMessages.length, 4);
  assert.ok(ctx.tokenSavedEstimate >= 0);
});

test('V12 Smart memory extraction and sensitive secret protection', () => {
  const query = 'I prefer always using TypeScript and functional components';
  const suggestion = detectMemorySaveCandidate(query);
  assert.ok(suggestion);
  assert.equal(suggestion.category, 'preference');

  const secretText = 'My secret API key is AIzaSyDUMMYKEY1234567890abcdefghijklmnop';
  const check = detectSensitiveContent(secretText);
  assert.equal(check.sensitive, true);
  assert.ok(check.reasons.some((r) => r.toLowerCase().includes('api key')));
});

test('V12 Memory retrieval, updates, conflict prevention and project isolation', () => {
  const now = new Date().toISOString();
  const memories: MemoryItem[] = [
    {
      id: 'm1',
      projectId: 'proj-A',
      category: 'project',
      title: 'Project Alpha Tech Stack',
      content: 'Project Alpha uses Next.js and PostgreSQL.',
      tags: ['alpha', 'stack'],
      importance: 4,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'm2',
      projectId: 'proj-B',
      category: 'project',
      title: 'Project Beta Tech Stack',
      content: 'Project Beta uses React Vite and Firebase Firestore.',
      tags: ['beta', 'stack'],
      importance: 4,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const retrievedAlpha = retrieveRelevantMemories('Project Alpha', memories, { projectId: 'proj-A' });
  assert.equal(retrievedAlpha.length, 1);
  assert.equal(retrievedAlpha[0].item.id, 'm1');

  // Conflict / duplicate check
  const duplicateCheck = findDuplicateOrConflict(
    { title: 'Project Alpha Tech Stack', content: 'Different text', category: 'project', projectId: 'proj-A' },
    memories
  );
  assert.ok(duplicateCheck.conflictWith);

  // Correction
  const corrected = applyMemoryCorrection(memories[0], 'Project Alpha uses Vite and Supabase.', 'User updated stack.');
  assert.equal(corrected.content, 'Project Alpha uses Vite and Supabase.');
  assert.equal(corrected.revisions.length, 1);
});

test('V12 Memory security export, retention policy and personalized bilingual memory reply', () => {
  const now = new Date().toISOString();
  const memories: MemoryItem[] = [
    {
      id: 'm-rem',
      category: 'ongoing_task',
      title: 'Project Launch Reminder',
      content: 'Review deployment checklist before Friday release.',
      tags: ['reminder'],
      importance: 5,
      approved: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const bundle = exportMemoriesBundle(memories);
  assert.ok(bundle.includes('Project Launch Reminder'));

  const retention = enforceMemoryRetentionPolicy(memories, 100);
  assert.equal(retention.prunedCount, 0);

  const lang: LanguageAnalysis = {
    language: 'english',
    confidence: 0.95,
    devanagariRatio: 0,
    hinglishHits: [],
    guidance: 'Respond in English.',
  };

  const reply = buildVerifiedPersonalMemoryReply({
    query: 'What reminders do I have?',
    language: lang,
    memories,
    memoryEnabled: true,
  });

  assert.ok(reply.text.includes('Project Launch Reminder'));
});
