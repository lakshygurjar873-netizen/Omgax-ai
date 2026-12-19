import { MemoryCategory, MemoryItem, MemoryLayer } from './types';

export const LIGHTWEIGHT_EMBEDDING_DIM = 128;
export const LIGHTWEIGHT_EMBEDDING_MODEL = 'omegax-lite-embed-v1 (128d-bilingual)';

const CLUSTER_DIM_COUNT = 32;
const TOKEN_HASH_DIM_COUNT = 64;
const CHAR_NGRAM_DIM_COUNT = 32;

const SEMANTIC_CONCEPT_CLUSTERS: Array<{ id: string; dim: number; keywords: string[] }> = [
  {
    id: 'language_preference',
    dim: 0,
    keywords: [
      'language', 'hindi', 'hinglish', 'english', 'bhasha', 'devanagari',
      'speak', 'reply', 'respond', 'communication', 'tone', 'translate', 'bolna',
    ],
  },
  {
    id: 'user_preferences',
    dim: 1,
    keywords: [
      'prefer', 'preference', 'preferences', 'pasand', 'favorite', 'always',
      'never', 'style', 'concise', 'detailed', 'habit', 'workflow', 'default',
    ],
  },
  {
    id: 'android_room_mobile',
    dim: 2,
    keywords: [
      'android', 'kotlin', 'compose', 'jetpack', 'room', 'sqlite', 'dao',
      'entity', 'mvvm', 'keystore', 'gradle', 'apk', 'mobile', 'app',
    ],
  },
  {
    id: 'memory_context_recall',
    dim: 3,
    keywords: [
      'memory', 'context', 'past', 'remember', 'yaad', 'history', 'recall',
      'previous', 'session', 'episodic', 'semantic', 'vector', 'embedding',
    ],
  },
  {
    id: 'security_privacy_auth',
    dim: 4,
    keywords: [
      'security', 'privacy', 'encrypt', 'encrypted', 'aes', 'password', 'secret',
      'token', 'key', 'auth', 'permission', 'permissions', 'audit', 'guard',
    ],
  },
  {
    id: 'architecture_engineering',
    dim: 5,
    keywords: [
      'architecture', 'backend', 'frontend', 'server', 'api', 'database', 'schema',
      'typescript', 'react', 'express', 'node', 'modular', 'clean', 'stack',
    ],
  },
  {
    id: 'finance_budget_market',
    dim: 6,
    keywords: [
      'budget', 'cost', 'price', 'rupee', 'inr', 'kharch', 'finance', 'market',
      'trade', 'nifty', 'stock', 'portfolio', 'expense', 'money', 'investment',
    ],
  },
  {
    id: 'education_learning',
    dim: 7,
    keywords: [
      'study', 'learn', 'exam', 'quiz', 'tutor', 'padhai', 'subject', 'topic',
      'revision', 'syllabus', 'lesson', 'explain', 'homework',
    ],
  },
  {
    id: 'research_live_news',
    dim: 8,
    keywords: [
      'news', 'latest', 'today', 'current', 'khabar', 'research', 'source',
      'web', 'search', 'report', 'headline', 'verified', 'update',
    ],
  },
  {
    id: 'vision_media_audio',
    dim: 9,
    keywords: [
      'voice', 'audio', 'speech', 'transcribe', 'tts', 'vision', 'image', 'ocr',
      'screenshot', 'photo', 'camera', 'creative', 'video',
    ],
  },
  {
    id: 'automation_computer',
    dim: 10,
    keywords: [
      'computer', 'browser', 'automation', 'click', 'navigate', 'form', 'task',
      'agent', 'workflow', 'execute', 'schedule', 'script',
    ],
  },
  {
    id: 'decisions_planning',
    dim: 11,
    keywords: [
      'decision', 'decided', 'faisla', 'plan', 'roadmap', 'goal', 'milestone',
      'priority', 'tradeoff', 'tradeoffs', 'strategy', 'compare',
    ],
  },
];

const STOPWORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'for', 'to', 'of',
  'in', 'with', 'my', 'your', 'me', 'we', 'i', 'it', 'that', 'this', 'hai',
  'ka', 'ki', 'ke', 'ko', 'mein', 'se', 'aur', 'kya', 'mera', 'meri', 'what',
  'how', 'about', 'from', 'are', 'was', 'were', 'be', 'been', 'have', 'has',
]);

function fnv1aHash(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm <= 1e-12) return vec.map(() => 0);
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function tokenizeSemanticText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

export function detectSemanticConcepts(text: string): string[] {
  const tokens = new Set(tokenizeSemanticText(text));
  const lower = text.toLowerCase();
  const matched: string[] = [];
  for (const cluster of SEMANTIC_CONCEPT_CLUSTERS) {
    const hit = cluster.keywords.some(
      (kw) => tokens.has(kw) || (kw.length >= 5 && lower.includes(kw))
    );
    if (hit) matched.push(cluster.id);
  }
  return matched;
}

/**
 * Generates a deterministic 128-dimensional L2-normalized semantic vector using:
 *  - [0..31]  Bilingual concept clusters & layer priors
 *  - [32..95] Signed feature hashing over unigrams & bigrams
 *  - [96..127] Character 3-gram hashing for morphological/Hinglish tolerance
 */
export function generateLightweightEmbedding(
  text: string,
  metadata?: { category?: MemoryCategory; layer?: MemoryLayer }
): number[] {
  const vec = new Array<number>(LIGHTWEIGHT_EMBEDDING_DIM).fill(0);
  const tokens = tokenizeSemanticText(text);
  const lower = text.toLowerCase();

  // 1) Semantic Concept Clusters (0..31)
  for (const cluster of SEMANTIC_CONCEPT_CLUSTERS) {
    let clusterStrength = 0;
    for (const kw of cluster.keywords) {
      if (tokens.includes(kw)) {
        clusterStrength += 1.4;
      } else if (kw.length >= 5 && lower.includes(kw)) {
        clusterStrength += 0.9;
      }
    }
    if (clusterStrength > 0) {
      vec[cluster.dim] += Math.min(3.5, clusterStrength);
    }
  }

  // Category / Layer semantic axis priors (dims 16..23)
  if (metadata?.category === 'preference' || metadata?.category === 'instruction') {
    vec[1] += 1.2;
    vec[16] += 1.0;
  }
  if (metadata?.category === 'project' || metadata?.category === 'decision') {
    vec[5] += 0.8;
    vec[17] += 1.0;
  }
  if (metadata?.layer === 'episodic' || metadata?.category === 'correction' || metadata?.category === 'summary') {
    vec[3] += 0.9;
    vec[18] += 1.0;
  }

  // 2) Signed Token Unigrams & Bigrams (32..95)
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const h1 = fnv1aHash(tok, 2166136261);
    const h2 = fnv1aHash(tok, 1469598103);
    const bucket = CLUSTER_DIM_COUNT + (h1 % TOKEN_HASH_DIM_COUNT);
    const sign = (h2 & 1) === 0 ? 1 : -1;
    vec[bucket] += sign * 1.0;

    if (i + 1 < tokens.length) {
      const bigram = `${tok}_${tokens[i + 1]}`;
      const bh1 = fnv1aHash(bigram, 316227766);
      const bh2 = fnv1aHash(bigram, 982451653);
      const bBucket = CLUSTER_DIM_COUNT + (bh1 % TOKEN_HASH_DIM_COUNT);
      const bSign = (bh2 & 1) === 0 ? 1 : -1;
      vec[bBucket] += bSign * 0.75;
    }
  }

  // 3) Character 3-grams for fuzzy morphology & Hindi/Hinglish matching (96..127)
  const charBase = CLUSTER_DIM_COUNT + TOKEN_HASH_DIM_COUNT;
  for (const tok of tokens) {
    const padded = `_${tok}_`;
    for (let i = 0; i <= padded.length - 3; i += 1) {
      const trigram = padded.slice(i, i + 3);
      const ch1 = fnv1aHash(trigram, 2654435761);
      const ch2 = fnv1aHash(trigram, 2246822519);
      const cBucket = charBase + (ch1 % CHAR_NGRAM_DIM_COUNT);
      const cSign = (ch2 & 1) === 0 ? 1 : -1;
      vec[cBucket] += cSign * 0.45;
    }
  }

  return normalizeVector(vec);
}

/**
 * Room-compatible SQLite / Vector Entity representation & Blob TypeConverter helpers.
 * Mirrors the Android Room @Entity schema (`memory_vectors`) for consistent hybrid persistence.
 */
export interface RoomMemoryVectorEntity {
  memoryId: string;
  layer: MemoryLayer;
  category: MemoryCategory;
  projectId: string | null;
  approved: boolean;
  encrypted: boolean;
  importance: number;
  embeddingModel: string;
  embeddingDim: number;
  vectorBase64: string;
  updatedAt: string;
}

export function floatArrayToBase64(vector: number[]): string {
  const float32 = Float32Array.from(vector);
  const bytes = new Uint8Array(float32.buffer);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToFloatArray(encoded: string): number[] {
  if (!encoded) return [];
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(encoded, 'base64');
    const float32 = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
    return Array.from(float32, (v) => Number(v.toFixed(6)));
  }
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const float32 = new Float32Array(bytes.buffer);
  return Array.from(float32, (v) => Number(v.toFixed(6)));
}

export function indexMemoryVector(item: MemoryItem, resolvedLayer: MemoryLayer): MemoryItem {
  if (item.encrypted || item.sensitive) {
    return {
      ...item,
      layer: resolvedLayer,
      localEmbedding: undefined,
      embeddingModel: undefined,
    };
  }
  const textToEmbed = `${item.title} ${item.content} ${item.tags.join(' ')}`;
  const localEmbedding = generateLightweightEmbedding(textToEmbed, {
    category: item.category,
    layer: resolvedLayer,
  });
  return {
    ...item,
    layer: resolvedLayer,
    localEmbedding,
    embeddingModel: item.embedding && item.embedding.length > 0
      ? `hybrid:${LIGHTWEIGHT_EMBEDDING_MODEL}+cloud`
      : LIGHTWEIGHT_EMBEDDING_MODEL,
  };
}

export function buildRoomVectorEntities(memories: MemoryItem[]): RoomMemoryVectorEntity[] {
  return memories
    .filter((m) => !m.encrypted && !m.sensitive && Array.isArray(m.localEmbedding) && m.localEmbedding.length > 0)
    .map((m) => ({
      memoryId: m.id,
      layer: m.layer ?? 'long_term',
      category: m.category,
      projectId: m.projectId ?? null,
      approved: m.approved,
      encrypted: Boolean(m.encrypted),
      importance: m.importance,
      embeddingModel: m.embeddingModel ?? LIGHTWEIGHT_EMBEDDING_MODEL,
      embeddingDim: m.localEmbedding!.length,
      vectorBase64: floatArrayToBase64(m.localEmbedding!),
      updatedAt: m.updatedAt,
    }));
}

export function isPreferenceOrContextRecallQuery(query: string): boolean {
  return /\b(prefer|preference|preferences|pasand|language|style|past|previous|remember|context|history|earlier|decision|decided|stack|android|project|yaad|pichhla|pehle)\b/i.test(
    query
  );
}
