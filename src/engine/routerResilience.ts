import {
  auditMathAndEvaluatorClaims,
  evaluateExactArithmetic,
  verifyExpressionTwoMethods,
} from './mathVerification';
import { evaluateSafeArithmetic, extractArithmeticExpressions } from './selfCheck';
import {
  buildVerifiedPersonalMemoryReply,
  cosineSimilarity,
  retrieveRelevantMemories,
} from './memoryEngine';
import { generateLightweightEmbedding } from './semanticVectorEngine';
import {
  classifyIstFreshness,
  CONVERSATIONAL_NEWS_FILLERS,
  detectNewsIntent,
} from './newsIntelligence';
import {
  DirectExternalServiceLink,
  GeneratedMediaItem,
  ImageSearchResult,
  LanguageAnalysis,
  LanguageCode,
  MemoryItem,
  ModelId,
  ProviderHealth,
  RouterConfig,
  RoutingDecision,
  ToolRequirement,
  VideoSearchResult,
} from './types';

export const CACHE_SCHEMA_VERSION = 3;

export interface ProviderOutput {
  text: string;
  inputTokens: number;
  outputTokens: number;
  sources?: Array<{ title: string; url: string }>;
  externalLinks?: DirectExternalServiceLink[];
  images?: ImageSearchResult[];
  videos?: VideoSearchResult[];
  generatedMedia?: GeneratedMediaItem[];
  articleTimestampsIso?: string[];
  generatedSearchQueries?: string[];
}

export type ProviderInvoker = (
  model: ModelId,
  signal: AbortSignal
) => Promise<ProviderOutput>;

export interface CacheContextKey {
  intentMode?: string;
  language?: LanguageCode;
  sourceContext?: string;
}

export interface CacheEntry {
  schemaVersion?: number;
  key: string;
  normalizedQuery?: string;
  intentMode?: string;
  language?: LanguageCode;
  sourceContext?: string;
  memoryDigest?: string;
  embedding?: number[];
  isTimeSensitive?: boolean;
  articleTimestampsIso?: string[];
  createdAtMs?: number;
  modelUsed: ModelId;
  output: ProviderOutput;
  expiresAt: number;
}

const MODEL_PRICING_PER_1M: Record<ModelId, { input: number; output: number }> = {
  'gemini-helium': { input: 0.1, output: 0.4 },
  'gemini-4-hydrogen': { input: 0.15, output: 0.6 },
  'gemini-3.8-flash': { input: 0.12, output: 0.5 },
  'gemini-3.7-flash': { input: 0.11, output: 0.45 },
  'gemini-3.6-flash': { input: 0.1, output: 0.42 },
  'gemini-3.5-flash': { input: 0.1, output: 0.4 },
  'gemini-3.5-flash-lite': { input: 0.05, output: 0.2 },
  'gemini-3.1-flash-lite': { input: 0.05, output: 0.2 },
  'gemma-4-31b-it': { input: 0.05, output: 0.15 },
  'openai-compatible': { input: 0.15, output: 0.6 },
  'ollama-local': { input: 0, output: 0 },
  'local-deterministic': { input: 0, output: 0 },
};

export function estimateCostUsd(model: ModelId, inputTokens: number, outputTokens: number): number {
  const rates = MODEL_PRICING_PER_1M[model] ?? { input: 0, output: 0 };
  const cost = (inputTokens / 1_000_000) * rates.input + (outputTokens / 1_000_000) * rates.output;
  return Number(cost.toFixed(6));
}

export function createInitialProviderHealth(): Record<ModelId, ProviderHealth> {
  const now = new Date().toISOString();
  return {
    'gemini-helium': {
      modelId: 'gemini-helium',
      label: 'Gemini Helium',
      role: 'Adaptive Thinking, Fast General Reasoning & Multimodal',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'gemini-4-hydrogen': {
      modelId: 'gemini-4-hydrogen',
      label: 'Gemini 4 Hydrogen',
      role: 'Primary Reasoning, Coding, Grounding & Multimodal',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'gemini-3.8-flash': {
      modelId: 'gemini-3.8-flash',
      label: 'Gemini 3.8 Flash',
      role: 'High-Capability General & STEM Fallback',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'gemini-3.7-flash': {
      modelId: 'gemini-3.7-flash',
      label: 'Gemini 3.7 Flash',
      role: 'Reasoning & Multimodal Backup',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'gemini-3.6-flash': {
      modelId: 'gemini-3.6-flash',
      label: 'Gemini 3.6 Flash',
      role: 'Balanced Tool & Grounding Fallback',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'gemini-3.5-flash': {
      modelId: 'gemini-3.5-flash',
      label: 'Gemini 3.5 Flash',
      role: 'High-Availability Multimodal Fallback',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'gemini-3.5-flash-lite': {
      modelId: 'gemini-3.5-flash-lite',
      label: 'Gemini 3.5 Flash Lite',
      role: 'Lightweight High-Quota Backup',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'gemini-3.1-flash-lite': {
      modelId: 'gemini-3.1-flash-lite',
      label: 'Gemini 3.1 Flash Lite',
      role: 'Low-Latency Classification & Quick Dialogue',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'gemma-4-31b-it': {
      modelId: 'gemma-4-31b-it',
      label: 'Gemma 4 31B IT',
      role: 'Open-Weights High-Capacity Backup Pool',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'openai-compatible': {
      modelId: 'openai-compatible',
      label: 'Configurable OpenAI-Compatible API',
      role: 'Optional External Provider (OPENAI_BASE_URL)',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'ollama-local': {
      modelId: 'ollama-local',
      label: 'Local Ollama Engine',
      role: 'Optional Self-Hosted Local LLM (OLLAMA_BASE_URL)',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
    'local-deterministic': {
      modelId: 'local-deterministic',
      label: 'Local Deterministic Engine',
      role: 'Offline Math, Memory Recall & Resilience Fallback',
      status: 'healthy',
      requests: 0,
      failures: 0,
      avgLatencyMs: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostUsd: 0,
      lastCheckedAt: now,
    },
  };
}

export function isNonRetryableSameModelError(errMsg: string): boolean {
  const lower = errMsg.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('400') ||
    lower.includes('invalid_argument') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('not configured') ||
    lower.includes('deprecated')
  );
}

export function isProviderInCooldown(health: ProviderHealth | undefined, cooldownMs?: number): boolean {
  if (!health || health.status === 'healthy' || !health.lastError) return false;
  const checkedMs = Date.parse(health.lastCheckedAt);
  if (!Number.isFinite(checkedMs)) return false;
  const lowerErr = health.lastError.toLowerCase();
  const isDailyQuota = lowerErr.includes('perday') || lowerErr.includes('exceeded your current quota');
  const effectiveCooldownMs = cooldownMs ?? (isDailyQuota ? 15 * 60_000 : 120_000);
  if (Date.now() - checkedMs > effectiveCooldownMs) return false;
  const isTransientOutage =
    lowerErr.includes('503') || lowerErr.includes('high demand') || lowerErr.includes('unavailable');
  return health.failures >= 1 && (isNonRetryableSameModelError(health.lastError) || isTransientOutage);
}

export function normalizeCacheQuery(query: string): string {
  return query
    .trim()
    .toLowerCase()
    .replace(/[?!.,'"]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isTimeSensitiveCacheQuery(query: string): boolean {
  if (detectNewsIntent(query).isNewsQuery) return true;
  return /\b(today|today's|latest|breaking|news|current|this week|right now|live update|taaza|taaja|taja|aaj ki|ki news|samachar|khabar|khabren|khabrein|price|weather|score|vartaman|incumbent|(?:pradhan\s+mantri|prime\s+minister|mukhyamantri|chief\s+minister|rashtrapati)\s+(?:kaun|kon|who))\b|(?:ताजा|ताज़ा|समाचार|खबर|खबरें|बड़ी\s*खबरें|प्रमुख\s*खबरें|पिछले\s*24\s*घंटे|मौसम|भाव)/iu.test(
    query
  );
}

const CACHE_FILLER_WORDS = new Set([
  'what', 'is', 'are', 'was', 'were', 'when', 'where', 'which', 'how', 'who', 'why',
  'explain', 'define', 'describe', 'tell', 'me', 'about', 'please', 'can', 'you', 'give',
  'kya', 'hai', 'hain', 'ho', 'hota', 'hoti', 'kaise', 'batao', 'bataiye', 'samjhao', 'samjhaiye',
  'ke', 'ka', 'ki', 'ko', 'mein', 'bare', 'baare', 'par', 'aaj', 'se', 'news', 'latest',
  'today', 'current', 'vartaman', 'kaun', 'kon', 'find', 'public', 'reports', 'mujhe', 'mujhko',
  'taaja', 'taja', 'taaza', 'khabar', 'khabren', 'khabrein', 'sunao', 'badi', 'mukhya', 'pramukh',
  'the', 'and', 'for', 'of', 'in', 'on', 'to', 'a', 'an',
  ...CONVERSATIONAL_NEWS_FILLERS,
]);

function extractSemanticCacheTokens(normalized: string): string[] {
  return normalized
    .split(/\s+/)
    .map((t) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((t) => t.length >= 2 && !CACHE_FILLER_WORDS.has(t));
}

export interface CacheFilterOptions {
  intentMode?: string;
  language?: LanguageCode;
  sourceContext?: string;
  rejectSearchResults?: boolean;
  rejectDegradedFallback?: boolean;
  rejectLocalEngine?: boolean;
  disableCache?: boolean;
}

export function isDegradedFallbackText(text: string): boolean {
  return /^(?:Notice:\s*Cloud AI provider was unavailable|Note:\s*Cloud AI provider abhi available nahi tha|नोट:\s*क्लाउड AI प्रदाता उपलब्ध नहीं था|Unable to retrieve live public web results)/i.test(
    text.trim()
  );
}

function hasUnsupportedOrCorruptCacheArtifacts(entry: CacheEntry): boolean {
  const txt = entry.output?.text ?? '';
  if (!txt.trim()) return true;
  if (/beyond intelligence|personal super intelligence|kotlin compose persistence|deploy omegax rules/i.test(txt)) {
    return true;
  }
  if (
    (entry.intentMode === 'assistant_identity' || entry.intentMode === 'conversational_casual') &&
    /kotlin compose|room db|calculate 250/i.test(txt)
  ) {
    return true;
  }
  const srcText = (entry.output.sources ?? []).map((s) => `${s.title} ${s.url}`).join(' ');
  if (/find your phone|support\.google\.com\/accounts\/answer\/6160491/i.test(`${txt} ${srcText}`)) {
    return true;
  }
  return false;
}

export function validateCacheEntryRelevance(query: string, entry: CacheEntry): boolean {
  if (!entry?.output?.text) return false;
  if (entry.schemaVersion !== CACHE_SCHEMA_VERSION) return false;
  if (hasUnsupportedOrCorruptCacheArtifacts(entry)) return false;

  if (entry.isTimeSensitive) {
    const maxAgeMs = 4 * 60 * 1000;
    const now = Date.now();
    if (now > entry.expiresAt) return false;
    if (typeof entry.createdAtMs === 'number' && now - entry.createdAtMs > maxAgeMs) {
      return false;
    }
    const timestamps = entry.articleTimestampsIso ?? entry.output.articleTimestampsIso;
    if (Array.isArray(timestamps) && timestamps.length > 0) {
      const newsPlan = detectNewsIntent(query);
      const maxWindow = newsPlan.isNewsQuery ? newsPlan.requestedWindowHours : 24;
      const strictWindow = newsPlan.isNewsQuery ? newsPlan.strict24Hours : false;
      const stillFreshCount = timestamps.filter((iso) => {
        const check = classifyIstFreshness(iso, now, maxWindow, strictWindow);
        return check.valid && check.withinRequestedWindow;
      }).length;
      if (stillFreshCount === 0) {
        return false;
      }
    }
  }

  const normalized = normalizeCacheQuery(query);
  const queryEntities = extractSemanticCacheTokens(normalized).filter((t) => t.length >= 3);
  if (
    queryEntities.length > 0 &&
    (entry.intentMode === 'web_search_direct' || (entry.output.sources && entry.output.sources.length > 0))
  ) {
    const outputHaystack = [
      entry.output.text,
      ...(entry.output.sources ?? []).map((s) => `${s.title} ${s.url}`),
    ]
      .join(' ')
      .toLowerCase();

    const matchedEntities = queryEntities.filter((tok) => outputHaystack.includes(tok));
    const hasNoHeadlinesNotice = /no verified (?:live rss|tonk|articles|headlines)|no timestamp-verified articles|ताज़ा समाचार सत्यापन|कोई सत्यापित/iu.test(outputHaystack);
    if (matchedEntities.length === 0 && !hasNoHeadlinesNotice) {
      return false;
    }
  }

  return true;
}

function entryViolatesFilter(query: string, entry: CacheEntry, filter?: CacheFilterOptions): boolean {
  if (filter?.disableCache) return true;
  if (!entry?.output?.text) return true;
  if (entry.schemaVersion !== CACHE_SCHEMA_VERSION) return true;
  if (filter?.intentMode && entry.intentMode !== filter.intentMode) return true;
  if (filter?.language && entry.language !== filter.language) return true;
  if (filter?.sourceContext && entry.sourceContext !== filter.sourceContext) return true;
  if (!validateCacheEntryRelevance(query, entry)) return true;

  if (filter?.rejectDegradedFallback !== false && isDegradedFallbackText(entry.output.text)) {
    return true;
  }
  if (
    filter?.rejectSearchResults &&
    ((entry.output.sources && entry.output.sources.length > 0) ||
      (entry.output.images && entry.output.images.length > 0) ||
      (entry.output.videos && entry.output.videos.length > 0) ||
      entry.output.text.includes('*Search Engine Direct Answer') ||
      entry.output.text.includes('*Key-Free Public Search Answer'))
  ) {
    return true;
  }
  if (filter?.rejectLocalEngine && entry.modelUsed === 'local-deterministic') {
    return true;
  }
  return false;
}

export class ResponseCache {
  private store = new Map<string, CacheEntry>();
  private ttlMs: number;
  private onPersist?: (entries: CacheEntry[]) => void;

  constructor(ttlMs = 24 * 60 * 60 * 1000, onPersist?: (entries: CacheEntry[]) => void) {
    this.ttlMs = ttlMs;
    this.onPersist = onPersist;
  }

  buildKey(
    query: string,
    _model: ModelId,
    memoryDigest: string,
    context?: CacheContextKey
  ): string {
    const intentMode = context?.intentMode ?? 'default';
    const language = context?.language ?? 'english';
    const sourceContext = context?.sourceContext ?? 'default';
    return `v${CACHE_SCHEMA_VERSION}::${intentMode}::${language}::${sourceContext}::${memoryDigest}::${normalizeCacheQuery(query)}`;
  }

  get(key: string): CacheEntry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt || entry.schemaVersion !== CACHE_SCHEMA_VERSION) {
      this.store.delete(key);
      this.notifyPersist();
      return null;
    }
    return entry;
  }

  delete(key: string): boolean {
    const removed = this.store.delete(key);
    if (removed) this.notifyPersist();
    return removed;
  }

  findMatch(
    query: string,
    memoryDigest: string,
    allowSemantic = true,
    filter?: CacheFilterOptions
  ): (CacheEntry & { matchMode: 'exact' | 'semantic' }) | null {
    if (filter?.disableCache) return null;
    const normalized = normalizeCacheQuery(query);
    if (!normalized) return null;
    const exactKey = this.buildKey(query, 'local-deterministic', memoryDigest, {
      intentMode: filter?.intentMode,
      language: filter?.language,
      sourceContext: filter?.sourceContext,
    });
    const exactHit = this.get(exactKey);
    if (exactHit) {
      if (entryViolatesFilter(query, exactHit, filter)) {
        this.store.delete(exactKey);
        this.notifyPersist();
      } else {
        return { ...exactHit, matchMode: 'exact' };
      }
    }

    if (!allowSemantic || isTimeSensitiveCacheQuery(normalized) || normalized.length < 6) {
      return null;
    }

    // Do not semantically fuzzy-match numeric math expressions (12 * 14 != 12 * 15)
    if (/\d/.test(normalized) && extractArithmeticExpressions(normalized).length > 0) {
      return null;
    }

    const queryTokensList = extractSemanticCacheTokens(normalized);
    const queryTokens = new Set(queryTokensList);
    if (queryTokens.size === 0) return null;

    const queryVec = generateLightweightEmbedding(queryTokensList.join(' '));
    const now = Date.now();
    let best: CacheEntry | null = null;
    let bestSim = 0;

    for (const [k, entry] of this.store.entries()) {
      if (now > entry.expiresAt || entry.schemaVersion !== CACHE_SCHEMA_VERSION) {
        this.store.delete(k);
        continue;
      }
      if (entry.memoryDigest !== memoryDigest || entry.isTimeSensitive || !entry.embedding) {
        continue;
      }
      if (entryViolatesFilter(query, entry, filter)) {
        continue;
      }
      const entryNorm = entry.normalizedQuery ?? '';
      if (/\d/.test(entryNorm) && extractArithmeticExpressions(entryNorm).length > 0) {
        continue;
      }
      const entryTokens = new Set(extractSemanticCacheTokens(entryNorm));
      if (entryTokens.size === 0) continue;

      let overlap = 0;
      for (const tok of queryTokens) {
        if (entryTokens.has(tok)) overlap += 1;
      }
      const unionCount = new Set([...queryTokens, ...entryTokens]).size;
      const jaccard = unionCount > 0 ? overlap / unionCount : 0;
      const cos = cosineSimilarity(queryVec, entry.embedding);

      if (cos >= 0.85 && jaccard >= 0.6 && cos > bestSim) {
        bestSim = cos;
        best = entry;
      }
    }

    return best ? { ...best, matchMode: 'semantic' } : null;
  }

  set(
    key: string,
    modelUsed: ModelId,
    output: ProviderOutput,
    options?: {
      query?: string;
      memoryDigest?: string;
      intentMode?: string;
      language?: LanguageCode;
      sourceContext?: string;
      ttlMs?: number;
      isTimeSensitive?: boolean;
      skipPersist?: boolean;
    }
  ): void {
    if (!output?.text || isDegradedFallbackText(output.text)) {
      return;
    }
    if (this.store.size >= 250) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    const normalizedQuery = options?.query ? normalizeCacheQuery(options.query) : key.split('::').pop() ?? '';
    const memoryDigest = options?.memoryDigest ?? 'none';
    const isTimeSensitive = options?.isTimeSensitive ?? isTimeSensitiveCacheQuery(normalizedQuery);
    const effectiveTtl =
      options?.ttlMs ?? (isTimeSensitive ? Math.min(this.ttlMs, 4 * 60 * 1000) : this.ttlMs);
    const semanticTokens = extractSemanticCacheTokens(normalizedQuery);
    const now = Date.now();

    const candidate: CacheEntry = {
      schemaVersion: CACHE_SCHEMA_VERSION,
      key,
      normalizedQuery,
      intentMode: options?.intentMode ?? 'default',
      language: options?.language ?? 'english',
      sourceContext: options?.sourceContext ?? 'default',
      memoryDigest,
      embedding: semanticTokens.length > 0 ? generateLightweightEmbedding(semanticTokens.join(' ')) : undefined,
      isTimeSensitive,
      articleTimestampsIso: output.articleTimestampsIso,
      createdAtMs: now,
      modelUsed,
      output,
      expiresAt: now + effectiveTtl,
    };

    if (hasUnsupportedOrCorruptCacheArtifacts(candidate)) {
      return;
    }

    this.store.set(key, candidate);

    if (!options?.skipPersist) {
      this.notifyPersist();
    }
  }

  importEntries(entries: CacheEntry[]): void {
    const now = Date.now();
    let droppedStale = false;
    for (const entry of entries.slice(-250)) {
      if (
        entry &&
        entry.schemaVersion === CACHE_SCHEMA_VERSION &&
        entry.key &&
        entry.intentMode &&
        entry.language &&
        entry.expiresAt > now &&
        entry.output?.text &&
        !isDegradedFallbackText(entry.output.text) &&
        !hasUnsupportedOrCorruptCacheArtifacts(entry)
      ) {
        this.store.set(entry.key, entry);
      } else {
        droppedStale = true;
      }
    }
    if (droppedStale) {
      this.notifyPersist();
    }
  }

  exportEntries(): CacheEntry[] {
    const now = Date.now();
    const valid: CacheEntry[] = [];
    for (const [k, entry] of this.store.entries()) {
      if (entry.schemaVersion === CACHE_SCHEMA_VERSION && entry.expiresAt > now) {
        valid.push(entry);
      } else {
        this.store.delete(k);
      }
    }
    return valid;
  }

  private notifyPersist(): void {
    if (this.onPersist) {
      try {
        this.onPersist(this.exportEntries());
      } catch {
        // Non-fatal persistence callback error
      }
    }
  }

  clear(): void {
    this.store.clear();
    this.notifyPersist();
  }
}

export function runLocalDeterministicEngine(params: {
  query: string;
  language: LanguageAnalysis;
  memories: MemoryItem[];
  memoryEnabled?: boolean;
  reasonForFallback?: string;
  contextHint?: string;
}): ProviderOutput {
  const { query, language, memories, reasonForFallback, contextHint } = params;
  const cleanQ = query.trim();

  const isPersonalIdentityOrReminder =
    /\b(me\s+kon\s+hu|mein\s+kaun\s+hu|main\s+kaun\s+hu|main\s+kaun\s+hoon|mai\s+kaun\s+hu|who\s+am\s+i|what\s+is\s+my\s+name|mera\s+naam(?:\s+kya)?|what\s+do\s+you\s+know\s+about\s+me|what\s+do\s+you\s+remember|my\s+reminders?|do\s+i\s+have\s+(?:any\s+)?reminders?|kya\s+mera\s+koi\s+reminder|mere\s+bare\s+mein|mere\s+baare\s+mein)\b|(?:मैं\s*कौन\s*हूँ|मेरा\s*नाम|मेरे\s*बारे\s*में|मेरा\s*रिमाइंडर)/iu.test(
      cleanQ
    );

  if (isPersonalIdentityOrReminder) {
    const memReply = buildVerifiedPersonalMemoryReply({
      query: cleanQ,
      language,
      memories,
      memoryEnabled: params.memoryEnabled ?? true,
    });
    return {
      text: memReply.text,
      inputTokens: Math.ceil(query.length / 4),
      outputTokens: Math.ceil(memReply.text.length / 4),
    };
  }

  const exactDirectEval = evaluateExactArithmetic(query);
  const directEval = exactDirectEval?.exactString ?? (evaluateSafeArithmetic(query) !== null ? String(evaluateSafeArithmetic(query)) : null);
  const exprs = extractArithmeticExpressions(query);
  const mathAudit = auditMathAndEvaluatorClaims(query);
  const recalled = retrieveRelevantMemories(query, memories, {
    limit: 3,
    excludeSystemSeeds: true,
    skipAutoIncludeCorePrefs: true,
  });

  const parts: string[] = [];

  if (reasonForFallback) {
    parts.push(
      language.language === 'hindi'
        ? `नोट: क्लाउड AI प्रदाता उपलब्ध नहीं था (${reasonForFallback}), इसलिए OMEGAX ने स्थानीय (Local) इंजन से सत्यापित उत्तर तैयार किया है।`
        : language.language === 'hinglish'
          ? `Note: Cloud AI provider abhi available nahi tha (${reasonForFallback}), isliye OMEGAX ne Local Deterministic Engine se verified response diya hai.`
          : `Notice: Cloud AI provider was unavailable (${reasonForFallback}), so OMEGAX handled this via its Local Deterministic Engine.`
    );
  }

  const isCapabilitiesQ =
    /\b(what\s+can\s+you\s+do|(?:tum|thum|aap)\s+kya(?:[-\s]+kya)?\s+(?:kar\s+sakte|kaam\s+kar\s+sakte))\b|(?:तुम|आप)\s*क्या(?:[-\s]+क्या)?\s*(?:कर\s*सकते|काम\s*कर\s*सकते)/iu.test(
      cleanQ
    );
  const isCreatorQ =
    /\b(who\s+(?:created|made|built|developed|trained|designed|programmed|owns)\s+(?:you|u|omegax?)|your\s+(?:creator|developer|maker|founder|owner)|(?:tumhen|tumhe|tume|thumhe|tumko|thumko|tujhe|tujko|aapko|apko|omegax?\s*ko)\s+kisne\s+(?:banaya|bnaya|banya|bnya|create\s+kiya|develop\s+kiya|design\s+kiya)|kisne\s+(?:banaya|bnaya|banya|bnya)\s+(?:hai\s+|he\s+|h\s+)?(?:tumhen|tumhe|tume|thumhe|tumko|thumko|tujhe|aapko|apko)?|(?:tumhara|thumhara|aapka|apka)\s+(?:creator|developer|maker)\s+(?:kaun|kon|koun|who))\b|(?:तुम्हें|आपको|तुझे|तुमको|ओमेगा\s*को)\s*किसने\s*बनाया/iu.test(
      cleanQ
    );
  const isIdentityOrCreator =
    isCapabilitiesQ ||
    isCreatorQ ||
    /\b(who\s+are\s+you|what\s+are\s+you|what\s+is\s+your\s+name|introduce\s+yourself|are\s+you\s+(?:an?\s+)?(?:ai|human|real|gemini|chatgpt|bot|robot)|(?:tum|thum|aap|ap)\s+(?:kaun|kon|koun)\s+(?:ho|hain|h|hai)|(?:tumhara|thumhara|aapka|apka)\s+naam|apne\s+baare\s+mein\s+batao)\b|(?:तुम|आप)\s*कौन\s*(?:हो|हैं)|(?:तुम्हारा|आपका)\s*(?:नाम|परिचय)/iu.test(
      cleanQ
    );
  const isCasualGreetingOrSocial =
    /^(hi+|hii+|hello+|hey+|namaste|namaskar|pranam|salaam|kaise ho|kaisi ho|kya haal hai|how are you|good morning|good afternoon|good evening|good night|shubh ratri|thanks|thank you|shukriya|dhanyawad|ok|okay|theek hai|aur batao|kya kar rahe ho|bye|alvida)[!.\s?]*$/i.test(
      cleanQ
    ) ||
    /\b(tell me a joke|joke sunao|ek joke|chutkula|motivate me|motivation|motivational|quote|inspiration|can you help me|meri madad karoge|will you be my friend)\b/i.test(
      cleanQ
    );

  if (directEval === null && exprs.length === 0 && !mathAudit.evaluatorMistakesDetected && isIdentityOrCreator) {
    if (isCapabilitiesQ) {
      parts.push(
        language.language === 'hindi'
          ? 'मैं **OMEGAX AI** हूँ। मैं आपकी इन कामों में मदद कर सकता हूँ:\n\n- **सामान्य बातचीत व प्रश्नोत्तर** (English, हिंदी और Hinglish में)\n- **लाइव वेब और समाचार खोज** (बिना Search API key के सार्वजनिक स्रोतों, PIB/सरकारी पोर्टल और RSS के माध्यम से)\n- **Google Maps लिंक व दिशा-निर्देश**\n- **कोडिंग, डीबगिंग और डॉक्यूमेंट/इमेज विश्लेषण**\n- **वॉइस बातचीत मोड** तथा **लोकल इमेज और वीडियो जनरेशन**\n- **सत्यापित व्यक्तिगत मेमोरी** (केवल आपकी अनुमति से सहेजी गई जानकारी)\n\nबताइए, अभी आपको किस काम में मदद चाहिए?'
          : language.language === 'hinglish'
            ? 'Main **OMEGAX AI** hoon. Main aapki in cheezon mein madad kar sakta hoon:\n\n- **Samanya baatcheet aur sawaal-jawab** (Hindi, Hinglish aur English mein)\n- **Key-free Live Web Research aur Current Affairs** (public sources aur official portals se)\n- **Google Maps routes aur location links**\n- **Coding, debugging, math verification aur document/image analysis**\n- **Full-screen Voice Conversation** aur **local image/video generation**\n- **Auditable Memory** (sirf woh details jo aapne khud save ki hain)\n\nBataiye, aaj main aapki kis tarah madad kar sakta hoon?'
            : 'I am **OMEGAX AI**. Here is what I can help you with:\n\n- **Natural conversations and general knowledge** in English, Hindi, and Hinglish\n- **Key-free public web & current-affairs research** using verified public sources and official portals\n- **Direct Google Maps place & route links**\n- **Coding, math verification, and document/image analysis**\n- **Full-screen Voice Conversation** and **local image/video creation**\n- **User-approved personal memory** without inventing unstored facts\n\nWhat would you like to work on?'
      );
    } else if (isCreatorQ) {
      parts.push(
        language.language === 'hindi'
          ? 'मुझे **लक्ष्य (Lakshya)** द्वारा बनाया गया है। मैं **OMEGAX AI** हूँ — आपका बुद्धिमान AI असिस्टेंट, जो हिंदी, Hinglish और English में बातचीत, लाइव वेब रिसर्च, कोडिंग, कंप्यूटर विज़न और वॉइस सहायता के लिए तैयार किया गया है।'
          : language.language === 'hinglish'
            ? 'Mujhe **Lakshya** dwara banaya gaya hai. Main **OMEGAX AI** hoon — aapka intelligent AI assistant, jo Hindi, Hinglish aur English mein natural conversation, live web research, coding, computer vision aur voice tasks mein madad karta hai.'
            : 'I was created by **Lakshya** as **OMEGAX AI**, an intelligent AI assistant built for natural multilingual conversation, reasoning, coding, computer vision, voice interaction, and live web research.'
      );
    } else if (language.language === 'hindi') {
      parts.push(
        'मैं **OMEGAX AI** हूँ — इस कार्यक्षेत्र का आपका स्मार्ट AI असिस्टेंट। आप मुझसे सामान्य प्रश्न, ताज़ा समाचार, कोडिंग, गणित, Google Maps रूट या वॉइस बातचीत में कोई भी मदद ले सकते हैं।\n\nबताइए, आज मैं आपकी किस तरह मदद कर सकता हूँ?'
      );
    } else if (language.language === 'hinglish') {
      parts.push(
        'Main **OMEGAX AI** hoon — is workspace ka AI assistant. Main aapki normal baatcheet, general knowledge, live news/web search, coding, Google Maps links, aur voice conversation mein madad kar sakta hoon.\n\nBataiye, aaj main aapki kis tarah madad kar sakta hoon?'
      );
    } else {
      parts.push(
        'I am **OMEGAX AI**, your workspace AI assistant for everyday questions, Hindi/Hinglish/English conversation, coding, math, key-free public web research, Google Maps navigation links, and voice chat.\n\nHow can I help you today?'
      );
    }
    const text = parts.join('\n\n');
    return {
      text,
      inputTokens: Math.ceil(query.length / 4),
      outputTokens: Math.ceil(text.length / 4),
    };
  }

  if (directEval === null && exprs.length === 0 && !mathAudit.evaluatorMistakesDetected && isCasualGreetingOrSocial) {
    if (/\b(joke|chutkula)\b/i.test(cleanQ)) {
      parts.push(
        language.language === 'hindi' || language.language === 'hinglish'
          ? 'Ek chhota sa tech joke suniye:\n\n> **User:** AI, meri zindagi ki saari problems solve kar do!\n> **AI:** Pehle apna Wi-Fi aur charger check kijiye, 90% tension wahin khatam ho jaati hai! 😄\n\nAur bataiye, aaj kis topic par baat karni hai?'
          : 'Here is a quick one:\n\n> Why do programmers prefer dark mode?\n> Because light attracts bugs! 😄\n\nWhat would you like to explore next?'
      );
    } else if (/\b(motivate|motivation|motivational|quote|inspiration)\b/i.test(cleanQ)) {
      parts.push(
        language.language === 'hindi'
          ? 'हर बड़ा बदलाव एक छोटे से कदम से शुरू होता है। आज की थोड़ी सी मेहनत, कल की सबसे बड़ी ताकत बनती है — बस चलते रहिए, आप सही रास्ते पर हैं!'
          : language.language === 'hinglish'
            ? 'Har bada safar ek chhote se step se shuru hota hai. Aaj thoda sa effort aur consistency kal aapki sabse badi taakat banegi — bas rukna mat, aap kar sakte ho! 💪'
            : 'Every big breakthrough starts with one small, consistent step forward. Keep showing up and building momentum—your future self will thank you!'
      );
    } else if (language.language === 'hindi') {
      parts.push(
        'नमस्ते! मैं बिल्कुल ठीक हूँ और आपकी मदद के लिए तैयार हूँ। आप मुझसे कोई भी सामान्य सवाल पूछ सकते हैं, ताज़ा जानकारी सर्च करवा सकते हैं, कोड लिखवा सकते हैं, या इमेज और वीडियो बनवा सकते हैं।'
      );
    } else if (language.language === 'hinglish') {
      parts.push(
        'Namaste! Main bilkul theek hoon aur aapki madad ke liye ready hoon. Aap mujhse koi bhi samanya sawaal pooch sakte hain, live news/web search karwa sakte hain, code likhwa sakte hain, ya image aur video banwa sakte hain.'
      );
    } else {
      parts.push(
        'Hello! I am doing great and ready to help. Feel free to ask me any everyday question, brainstorm ideas, write code, search the live web, or generate images and videos.'
      );
    }
    const text = parts.join('\n\n');
    return {
      text,
      inputTokens: Math.ceil(query.length / 4),
      outputTokens: Math.ceil(text.length / 4),
    };
  }

  if (directEval !== null) {
    const twoMethod = verifyExpressionTwoMethods(query);
    if (twoMethod) {
      parts.push(
        [
          `### Calculation Result`,
          `- \`${twoMethod.expression}\` = **${twoMethod.calculationResult}**`,
          '',
          `### Independent Verification`,
          `- **Method:** ${twoMethod.independentMethodName} → **${twoMethod.independentResult}** (${twoMethod.methodsAgree ? 'Confirmed match' : 'Mismatch detected'})`,
          twoMethod.mod9Check.applicable
            ? `- **Modulo-9 Check:** ${twoMethod.mod9Check.congruenceDetail} (${twoMethod.mod9Check.passed ? 'Valid' : 'Failed'})`
            : `- **Cross-Check:** ${twoMethod.mod9Check.congruenceDetail}`,
        ].join('\n')
      );
    } else {
      parts.push(`Computed Result: **${directEval}**`);
    }
  } else if (exprs.length > 0) {
    const blocks = exprs.map((e) => {
      const twoMethod = verifyExpressionTwoMethods(e.expression);
      if (twoMethod) {
        return `- **Calculation:** \`${twoMethod.expression}\` = **${twoMethod.calculationResult}**\n  - **Independent Verification (${twoMethod.independentMethodName}):** **${twoMethod.independentResult}** | Mod-9: ${twoMethod.mod9Check.congruenceDetail}`;
      }
      return `- \`${e.expression}\` = **${e.expected}**`;
    });
    parts.push(`### Calculation & Independent Verification\n${blocks.join('\n')}`);
  }

  if (mathAudit.evaluatorMistakesDetected) {
    parts.push(
      `### Verification & Evaluator Audit Issues Found\n${mathAudit.issues.map((i) => `- **${i.kind}:** ${i.detail}`).join('\n')}`
    );
  }

  if (recalled.length > 0) {
    const memLines = recalled.map(
      (r) => `- **${r.item.title}** (${r.item.category}): ${r.item.content}`
    );
    parts.push(`Relevant Stored Memory:\n${memLines.join('\n')}`);
  }

  if (contextHint && directEval === null && exprs.length === 0) {
    parts.push(
      language.language === 'hindi'
        ? `सक्रिय संदर्भ (${contextHint}) सुरक्षित है। कृपया थोड़ा विशिष्ट प्रश्न पूछें या क्लाउड मॉडल बहाल होने पर पुनः प्रयास करें।`
        : language.language === 'hinglish'
          ? `Active context (${contextHint}) preserved hai. Agar aapko is par aage baat karni hai toh specific point batayein ya cloud provider recover hone par retry karein.`
          : `Active conversation context (${contextHint}) is preserved. Share a specific question or retry once cloud synthesis recovers.`
    );
  }

  if (directEval === null && exprs.length === 0 && recalled.length === 0 && !contextHint) {
    if (language.language === 'hindi') {
      parts.push(
        'मैं इस प्रश्न का सटीक और ईमानदार उत्तर देना चाहता हूँ। अभी क्लाउड मॉडल उपलब्ध न होने के कारण गहरा तर्क (open-ended reasoning) सीमित है, हालांकि मैं गणितीय गणना, याद रखी गई जानकारी, स्थानीय इमेज/वीडियो निर्माण और लाइव वेब खोज तुरंत कर सकता हूँ।'
      );
    } else if (language.language === 'hinglish') {
      parts.push(
        'Main bina guess kiye sahi jawab dena chahta hoon. Abhi cloud Gemini model temporary limit/offline par tha, isliye open-ended reasoning limited hai—lekin main calculations, saved memory, local image/video generation, aur live web search turant kar sakta hoon.'
      );
    } else {
      parts.push(
        'To avoid fabricating an answer, the Local Deterministic Engine handles verified calculations, stored memory retrieval, and identity/conversational basics while cloud synthesis is unavailable.'
      );
    }
  }

  const text = parts.join('\n\n');
  return {
    text,
    inputTokens: Math.ceil(query.length / 4),
    outputTokens: Math.ceil(text.length / 4),
  };
}

export class InFlightRequestCoalescer {
  private inflight = new Map<string, Promise<unknown>>();

  run<T>(key: string, factory: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }
    const promise = (async () => {
      try {
        return await factory();
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, promise);
    return promise;
  }

  has(key: string): boolean {
    return this.inflight.has(key);
  }

  size(): number {
    return this.inflight.size;
  }
}

export function selectBoundedCloudCandidates(
  cloudCandidates: ModelId[],
  maxCloudModels?: number
): ModelId[] {
  if (typeof maxCloudModels !== 'number' || maxCloudModels < 0) {
    return cloudCandidates;
  }
  if (maxCloudModels === 0) return [];
  if (cloudCandidates.length <= maxCloudModels) {
    return cloudCandidates;
  }
  if (maxCloudModels === 1) {
    return cloudCandidates.slice(0, 1);
  }

  const isExternalProvider = (m: ModelId) => m === 'openai-compatible' || m === 'ollama-local';
  const externalCandidates = cloudCandidates.filter(isExternalProvider);
  if (externalCandidates.length === 0) {
    return cloudCandidates.slice(0, maxCloudModels);
  }

  // Reserve up to 1 slot per distinct configured external provider while always keeping primary candidate(s)
  const reserveExternal = Math.min(externalCandidates.length, Math.max(1, maxCloudModels - 1));
  const primarySliceCount = maxCloudModels - reserveExternal;
  const geminiAndPrimary = cloudCandidates.filter((m) => !isExternalProvider(m)).slice(0, primarySliceCount);
  const combined = [...geminiAndPrimary, ...externalCandidates.slice(0, reserveExternal)];

  // Preserve original priority order from cloudCandidates
  const allowed = new Set(combined);
  return cloudCandidates.filter((m) => allowed.has(m)).slice(0, maxCloudModels);
}

export async function executeWithResilience(params: {
  routing: RoutingDecision;
  routerConfig: RouterConfig;
  query: string;
  memoryDigest: string;
  cache?: ResponseCache;
  cacheFilter?: CacheFilterOptions;
  cacheContext?: CacheContextKey;
  healthMap: Record<ModelId, ProviderHealth>;
  invoker: ProviderInvoker;
  externalSignal?: AbortSignal;
  maxCloudModels?: number;
  overallBudgetMs?: number;
}): Promise<{
  modelUsed: ModelId;
  output: ProviderOutput;
  latencyMs: number;
  cached: boolean;
  fallbackUsed: boolean;
  attempts: Array<{ model: ModelId; ok: boolean; error?: string; latencyMs: number }>;
}> {
  const {
    routing,
    routerConfig,
    query,
    memoryDigest,
    cache,
    cacheFilter,
    cacheContext,
    healthMap,
    invoker,
    externalSignal,
    maxCloudModels,
    overallBudgetMs,
  } = params;
  const executionStartedAt = Date.now();
  const resolvedContext: CacheContextKey = {
    intentMode: cacheContext?.intentMode ?? cacheFilter?.intentMode ?? 'default',
    language: cacheContext?.language ?? cacheFilter?.language ?? 'english',
    sourceContext: cacheContext?.sourceContext ?? cacheFilter?.sourceContext ?? 'default',
  };
  const effectiveFilter: CacheFilterOptions = {
    ...cacheFilter,
    intentMode: resolvedContext.intentMode,
    language: resolvedContext.language,
    sourceContext: resolvedContext.sourceContext,
  };
  const rawModelsToTry: ModelId[] = [routing.selectedModel, ...routing.fallbackChain];
  const healthyFirst = rawModelsToTry.filter(
    (m) => m === 'local-deterministic' || !isProviderInCooldown(healthMap[m])
  );
  const inCooldown = rawModelsToTry.filter(
    (m) => m !== 'local-deterministic' && isProviderInCooldown(healthMap[m])
  );
  // Put healthy cloud/external models ahead of cooled-down ones, keeping local-deterministic as final safety net
  const cloudCandidates = [
    ...healthyFirst.filter((m) => m !== 'local-deterministic'),
    ...inCooldown.slice(0, 1),
  ];
  const boundedCloudCandidates = selectBoundedCloudCandidates(cloudCandidates, maxCloudModels);
  const modelsToTry: ModelId[] = [
    ...boundedCloudCandidates,
    ...(rawModelsToTry.includes('local-deterministic') ? (['local-deterministic'] as ModelId[]) : []),
  ];
  const attempts: Array<{ model: ModelId; ok: boolean; error?: string; latencyMs: number }> = [];

  if (externalSignal?.aborted) {
    throw new Error('Request cancelled by user.');
  }

  if (routerConfig.enableCache && cache && !effectiveFilter.disableCache) {
    const cachedHit = cache.findMatch(query, memoryDigest, true, effectiveFilter);
    if (cachedHit) {
      return {
        modelUsed: cachedHit.modelUsed,
        output: cachedHit.output,
        latencyMs: 1,
        cached: true,
        fallbackUsed: false,
        attempts: [{ model: cachedHit.modelUsed, ok: true, latencyMs: 1 }],
      };
    }
  }

  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx += 1) {
    if (externalSignal?.aborted) {
      throw new Error('Request cancelled by user.');
    }
    const model = modelsToTry[mIdx];
    if (
      model !== 'local-deterministic' &&
      typeof overallBudgetMs === 'number' &&
      overallBudgetMs > 0 &&
      attempts.length > 0 &&
      Date.now() - executionStartedAt >= overallBudgetMs
    ) {
      continue;
    }
    const retries = model === 'local-deterministic' ? 0 : Math.max(0, routerConfig.maxRetries);

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (externalSignal?.aborted) {
        throw new Error('Request cancelled by user.');
      }
      if (
        model !== 'local-deterministic' &&
        typeof overallBudgetMs === 'number' &&
        overallBudgetMs > 0 &&
        attempts.length > 0 &&
        Date.now() - executionStartedAt >= overallBudgetMs
      ) {
        break;
      }
      const start = Date.now();
      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
      const timeoutHandle = setTimeout(() => controller.abort(), Math.max(500, routerConfig.timeoutMs));

      try {
        const output = await Promise.race([
          invoker(model, controller.signal),
          new Promise<never>((_, reject) => {
            controller.signal.addEventListener('abort', () => {
              reject(
                new Error(
                  externalSignal?.aborted
                    ? 'Request cancelled by user.'
                    : `Timeout after ${routerConfig.timeoutMs}ms on ${model}`
                )
              );
            });
          }),
        ]);

        clearTimeout(timeoutHandle);
        externalSignal?.removeEventListener('abort', onExternalAbort);
        const latencyMs = Math.max(1, Date.now() - start);
        const health = healthMap[model];
        if (health) {
          const prevCount = health.requests;
          health.requests += 1;
          health.avgLatencyMs = Math.round(
            (health.avgLatencyMs * prevCount + latencyMs) / health.requests
          );
          health.totalInputTokens += output.inputTokens;
          health.totalOutputTokens += output.outputTokens;
          health.estimatedCostUsd = Number(
            (health.estimatedCostUsd + estimateCostUsd(model, output.inputTokens, output.outputTokens)).toFixed(6)
          );
          health.status = 'healthy';
          health.lastError = undefined;
          health.lastCheckedAt = new Date().toISOString();
        }

        attempts.push({ model, ok: true, latencyMs });

        const isDegradedFallback =
          (model === 'local-deterministic' && (mIdx > 0 || model !== routing.selectedModel)) ||
          isDegradedFallbackText(output.text);

        if (routerConfig.enableCache && cache && !isDegradedFallback && !effectiveFilter.disableCache) {
          const cacheKey = cache.buildKey(query, model, memoryDigest, resolvedContext);
          const isNews = (routing.useSearchGrounding || resolvedContext.intentMode === 'web_search_direct') && isTimeSensitiveCacheQuery(query);
          cache.set(cacheKey, model, output, {
            query,
            memoryDigest,
            intentMode: resolvedContext.intentMode,
            language: resolvedContext.language,
            sourceContext: resolvedContext.sourceContext,
            isTimeSensitive: isNews,
          });
        }

        return {
          modelUsed: model,
          output,
          latencyMs,
          cached: false,
          fallbackUsed: model !== routing.selectedModel || mIdx > 0,
          attempts,
        };
      } catch (err) {
        clearTimeout(timeoutHandle);
        externalSignal?.removeEventListener('abort', onExternalAbort);
        if (externalSignal?.aborted) {
          throw new Error('Request cancelled by user.');
        }
        const latencyMs = Math.max(1, Date.now() - start);
        const errMsg = err instanceof Error ? err.message : String(err);
        attempts.push({ model, ok: false, error: errMsg, latencyMs });

        const health = healthMap[model];
        if (health) {
          health.requests += 1;
          health.failures += 1;
          health.lastError = errMsg;
          health.status = health.failures >= 2 ? 'offline' : 'degraded';
          health.lastCheckedAt = new Date().toISOString();
        }

        // Fast-failover on quota (429), invalid config (400), auth (401/403), missing model (404),
        // or when a model already timed out and another fallback candidate remains.
        const hasNextFallback = mIdx < modelsToTry.length - 1;
        const lowerErr = errMsg.toLowerCase();
        const isModelTimeout = lowerErr.includes('timeout after');
        if (isNonRetryableSameModelError(errMsg) || (hasNextFallback && isModelTimeout)) {
          break;
        }

        if (attempt < retries) {
          const backoffMs = Math.min(400, 50 * Math.pow(2, attempt));
          await new Promise((r) => setTimeout(r, backoffMs));
        }
      }
    }
  }

  throw new Error('All configured model providers and local fallback failed.');
}

export function shouldSkipEmbeddingLookup(params: {
  memoryEnabled: boolean;
  offlineMode: boolean;
  memories: MemoryItem[];
  query: string;
  requiredTools?: ToolRequirement[];
}): { skip: boolean; reason: string } {
  if (!params.memoryEnabled) {
    return { skip: true, reason: 'Memory disabled by permission setting.' };
  }
  if (params.offlineMode) {
    return { skip: true, reason: 'Offline mode active; lexical retrieval used.' };
  }

  const eligibleMemories = params.memories.filter((m) => m.approved && !m.encrypted && !m.sensitive);
  if (eligibleMemories.length === 0) {
    return { skip: true, reason: 'No searchable approved memories stored.' };
  }

  const hasStoredEmbeddings = eligibleMemories.some(
    (m) => Array.isArray(m.embedding) && m.embedding.length > 0
  );
  if (!hasStoredEmbeddings) {
    return { skip: true, reason: 'No memory vectors indexed; using zero-cost lexical retrieval.' };
  }

  const cleaned = params.query.trim();
  const isGreeting = /^(hi|hello|hey|namaste|good morning|good evening|thanks|thank you|shukriya|ok|okay)[!.\s]*$/i.test(cleaned);
  if (isGreeting && !(params.requiredTools ?? []).includes('memory_retrieval')) {
    return { skip: true, reason: 'Trivial greeting detected; skipped external embedding call.' };
  }

  const isPureArithmetic = evaluateSafeArithmetic(cleaned) !== null;
  if (isPureArithmetic && !(params.requiredTools ?? []).includes('memory_retrieval')) {
    return { skip: true, reason: 'Pure standalone arithmetic; skipped external embedding call.' };
  }

  return { skip: false, reason: 'Semantic memory embedding lookup justified.' };
}
