import { inflateSync } from 'node:zlib';
import { getActivityMessage } from '../engine/activityStatus';
import {
  isExplicitImageDiscoveryRequest,
  isExplicitVideoDiscoveryRequest,
} from '../engine/externalSearchEngines';
import { redactSecretsFromText } from '../engine/memoryEngine';
import {
  classifyIstFreshness,
  CONVERSATIONAL_NEWS_FILLERS,
  deduplicateNewsArticles,
  detectNewsIntent,
  formatVerifiedNewsResponse,
  NewsCategorySection,
  NewsIntentPlan,
  scorePublisherAuthority,
  VerifiedArticleCache,
  VerifiedNewsArticle,
} from '../engine/newsIntelligence';
import {
  extractHtmlTitleAndReadableText,
  inspectPublicResponseSafety,
  isUrlAllowedByRobots,
  normalizeResearchCacheKey,
  parsePublicFeedXml,
  PublicSourceHealthMonitor,
} from '../engine/publicWebPolicy';
import { ProviderOutput } from '../engine/routerResilience';
import { enrichGroundingSources } from '../engine/sourceVisibility';
import {
  classifyResearchNeedAndDepth,
  crossVerifyMultiSourceEvidence,
  EconomicIndicatorKey,
  EvidenceRecordInput,
  MultiSourceVerificationReport,
  ResearchDepth,
} from '../engine/universalResearchEngine';
import {
  ExternalSearchServiceId,
  GroundingSource,
  ImageSearchResult,
  LanguageAnalysis,
  VideoSearchResult,
} from '../engine/types';
import {
  detectWeatherIntent,
  extractRequestedWebsiteCount,
  WeatherQueryIntent,
  wmoWeatherCodeToText,
} from '../engine/weatherAndNews';

export interface LiveNewsItem {
  title: string;
  source: string;
  url: string;
  pubDate: string;
  publishedIso?: string;
  ageHours?: number;
  freshness: 'today' | 'this_week' | 'older' | 'unknown';
  corroboratedBy?: number;
  snippet?: string;
  speculative?: boolean;
}

export interface WikipediaHit {
  title: string;
  snippet: string;
  url: string;
}

export interface WikidataHit {
  id: string;
  label: string;
  description: string;
  url: string;
}

export interface WorldBankDatum {
  country: string;
  indicatorId: string;
  indicatorName: string;
  year: string;
  valueFormatted: string;
  url: string;
}

export interface ArchiveReportHit {
  title: string;
  identifier: string;
  creator?: string;
  year?: string;
  snippet?: string;
  url: string;
}

export interface PublicPageReadResult {
  url: string;
  ok: boolean;
  contentKind: 'html' | 'pdf' | 'text' | 'blocked' | 'unavailable';
  title?: string;
  publishedAt?: string;
  excerpt?: string;
  robotsAllowed: boolean;
  error?: string;
  statusCategory?: 'healthy' | 'blocked_anti_bot' | 'robots_disallowed' | 'auth_or_paywall' | 'rate_limited' | 'unavailable';
}

export interface SearxngHit {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
  engine?: string;
}

export interface ArxivHit {
  title: string;
  summary: string;
  url: string;
  publishedIso?: string;
}

export interface OpenAlexPaperHit {
  title: string;
  year?: number;
  url: string;
  venue?: string;
  citedByCount?: number;
}

export interface GitHubRepoHit {
  fullName: string;
  url: string;
  description?: string;
  stars: number;
  language?: string;
}

export interface DuckDuckGoHit {
  heading: string;
  abstractText: string;
  url: string;
}

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  pubDate?: string;
  engine: 'DuckDuckGo Web' | 'Bing Web' | 'SearXNG';
}

export interface ExternalEngineHealthEntry {
  service: ExternalSearchServiceId;
  name: string;
  directUrlReady: boolean;
  apiConfigured: boolean;
  requiresApiKeyForJsonApi: boolean;
  mode: 'direct_url_no_api' | 'disabled_zero_api_key_policy';
  status: 'direct_url_only' | 'disabled_requires_api_key';
  requests: number;
  failures: number;
  lastError?: string;
  lastCheckedAt: string;
}

export interface StackOverflowHit {
  title: string;
  url: string;
  score: number;
  isAnswered: boolean;
  tags: string[];
  answerExcerpt?: string;
}

export interface DictionaryHit {
  word: string;
  phonetic?: string;
  partOfSpeech?: string;
  definition: string;
  example?: string;
  url: string;
}

export interface WeatherReportData {
  missingLocation?: boolean;
  resolvedLocation?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  temperatureC?: number;
  feelsLikeC?: number;
  humidityPct?: number;
  windKmh?: number;
  condition?: string;
  observedAt?: string;
  dailyForecast?: Array<{
    date: string;
    condition: string;
    tempMaxC: number;
    tempMinC: number;
    precipProbPct?: number;
  }>;
  secondaryObservations?: Array<{
    source: string;
    summary: string;
    url: string;
  }>;
  sources: GroundingSource[];
  error?: string;
}

export type TemporalQueryType = 'current_news' | 'historical' | 'future_outlook' | 'general';

interface CachedWebContext {
  fetchedAt: string;
  expiresAt: number;
  value: {
    contextText: string;
    sources: GroundingSource[];
    images: ImageSearchResult[];
    videos: VideoSearchResult[];
    newsItems: LiveNewsItem[];
    weatherReport?: WeatherReportData | null;
    wikiHits: WikipediaHit[];
    wikidataHits: WikidataHit[];
    worldBankHits: WorldBankDatum[];
    archiveReportHits: ArchiveReportHit[];
    publicPages: PublicPageReadResult[];
    webHits: WebSearchResult[];
    searxngHits: SearxngHit[];
    arxivHits: ArxivHit[];
    openAlexHits: OpenAlexPaperHit[];
    githubHits: GitHubRepoHit[];
    stackHits: StackOverflowHit[];
    dictionaryHit?: DictionaryHit | null;
    ddgHit?: DuckDuckGoHit | null;
    temporalType: TemporalQueryType;
    researchDepth: ResearchDepth;
    verification?: MultiSourceVerificationReport;
    connectorsUsed: string[];
    fetchedAt: string;
    cacheReused?: boolean;
    newsPlan?: NewsIntentPlan;
    verifiedArticles?: VerifiedNewsArticle[];
    pibBulletins?: Array<{ title: string; url: string }>;
    generatedSearchQueries?: string[];
    articleTimestampsIso?: string[];
  };
}

const webContextCache = new Map<string, CachedWebContext>();
const canonicalTopicToCacheKey = new Map<string, string>();
export const verifiedArticleCache = new VerifiedArticleCache(4 * 60 * 1000);
const robotsCache = new Map<string, { content: string; expiresAt: number }>();
const WEB_CACHE_TTL_MS = 15 * 60 * 1000;
const WEB_NEWS_CACHE_TTL_MS = 4 * 60 * 1000;
const ROBOTS_CACHE_TTL_MS = 60 * 60 * 1000;

export const publicSourceMonitor = new PublicSourceHealthMonitor();

export function getPublicWebTelemetry() {
  return publicSourceMonitor.getSnapshot();
}

export function clearLiveWebCache(): void {
  webContextCache.clear();
  canonicalTopicToCacheKey.clear();
  verifiedArticleCache.clear();
  robotsCache.clear();
}

export function validateConfiguredSearchEndpoint(rawUrl?: string): {
  valid: boolean;
  normalizedUrl?: string;
  reason?: string;
} {
  if (!rawUrl || !rawUrl.trim()) {
    return { valid: false, reason: 'No configurable search endpoint provided.' };
  }
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === 'localhost' || host === '127.0.0.1';
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return { valid: false, reason: `Blocked private or metadata host (${host}) for search endpoint.` };
    }
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
      return { valid: false, reason: 'Search endpoint must use HTTPS (or http://localhost for local SearXNG).' };
    }
    return {
      valid: true,
      normalizedUrl: parsed.toString().replace(/\/$/, ''),
    };
  } catch {
    return { valid: false, reason: 'Malformed search provider URL.' };
  }
}

export function getExternalSearchEnginesHealth(): ExternalEngineHealthEntry[] {
  const nowIso = new Date().toISOString();
  return [
    {
      service: 'google_maps',
      name: 'Google Maps',
      directUrlReady: true,
      apiConfigured: false,
      requiresApiKeyForJsonApi: true,
      mode: 'direct_url_no_api',
      status: 'direct_url_only',
      requests: 0,
      failures: 0,
      lastCheckedAt: nowIso,
    },
    {
      service: 'brave_search',
      name: 'Brave Search',
      directUrlReady: true,
      apiConfigured: false,
      requiresApiKeyForJsonApi: true,
      mode: 'direct_url_no_api',
      status: 'direct_url_only',
      requests: 0,
      failures: 0,
      lastCheckedAt: nowIso,
    },
    {
      service: 'google_search',
      name: 'Google Search',
      directUrlReady: true,
      apiConfigured: false,
      requiresApiKeyForJsonApi: true,
      mode: 'direct_url_no_api',
      status: 'direct_url_only',
      requests: 0,
      failures: 0,
      lastCheckedAt: nowIso,
    },
    {
      service: 'perplexity_search',
      name: 'Perplexity AI (Direct URL)',
      directUrlReady: true,
      apiConfigured: false,
      requiresApiKeyForJsonApi: true,
      mode: 'direct_url_no_api',
      status: 'direct_url_only',
      requests: 0,
      failures: 0,
      lastCheckedAt: nowIso,
    },
    {
      service: 'serpapi',
      name: 'SerpApi (Paid API — Disabled)',
      directUrlReady: false,
      apiConfigured: false,
      requiresApiKeyForJsonApi: true,
      mode: 'disabled_zero_api_key_policy',
      status: 'disabled_requires_api_key',
      requests: 0,
      failures: 0,
      lastError: 'Disabled under Strict Zero-API-Key architecture (requires paid API key).',
      lastCheckedAt: nowIso,
    },
  ];
}

export function getConfiguredSearchConnectorsStatus(): {
  zeroApiKeyPolicy: true;
  googleMapsUrl: boolean;
  braveSearchUrl: boolean;
  googleSearchUrl: boolean;
  perplexityUrl: boolean;
  serpapiAvailableKeyFree: false;
  duckDuckGoWeb: boolean;
  duckDuckGoImages: boolean;
  wikimediaCommons: boolean;
  youtubeVideos: boolean;
  archiveOrg: boolean;
  bingWebSearch: boolean;
  googleNewsRss: boolean;
  bbcNewsRss: boolean;
  pibGovRss: boolean;
  nasaRss: boolean;
  hackerNewsRss: boolean;
  wikipedia: boolean;
  wikidata: boolean;
  worldBankOpenData: boolean;
  publicWebpageAndPdfReader: boolean;
  duckDuckGoInstant: boolean;
  stackOverflow: boolean;
  arxiv: boolean;
  openAlex: boolean;
  githubRepos: boolean;
  searxngConfigured: boolean;
  searxngReason?: string;
  externalEngines: ExternalEngineHealthEntry[];
  publicTelemetry: ReturnType<typeof getPublicWebTelemetry>;
} {
  const configuredEndpoint = process.env.SEARXNG_URL?.trim() || process.env.SEARCH_API_URL?.trim();
  const check = validateConfiguredSearchEndpoint(configuredEndpoint);
  return {
    zeroApiKeyPolicy: true,
    googleMapsUrl: true,
    braveSearchUrl: true,
    googleSearchUrl: true,
    perplexityUrl: true,
    serpapiAvailableKeyFree: false,
    duckDuckGoWeb: true,
    duckDuckGoImages: true,
    wikimediaCommons: true,
    youtubeVideos: true,
    archiveOrg: true,
    bingWebSearch: true,
    googleNewsRss: true,
    bbcNewsRss: true,
    pibGovRss: true,
    nasaRss: true,
    hackerNewsRss: true,
    wikipedia: true,
    wikidata: true,
    worldBankOpenData: true,
    publicWebpageAndPdfReader: true,
    duckDuckGoInstant: true,
    stackOverflow: true,
    arxiv: true,
    openAlex: true,
    githubRepos: true,
    searxngConfigured: check.valid,
    searxngReason: configuredEndpoint && !check.valid ? check.reason : undefined,
    externalEngines: getExternalSearchEnginesHealth(),
    publicTelemetry: getPublicWebTelemetry(),
  };
}

export function classifyTemporalIntent(query: string): TemporalQueryType {
  if (detectNewsIntent(query).isNewsQuery) {
    return 'current_news';
  }
  const lower = query.toLowerCase();
  if (
    /\b(today|today's|latest|breaking|news|current|current affairs|world news|this week|right now|live update|taaza|taaja|taja|aaj\s+(?:ka|ke|ki)|samachar|khabar|khabren|khabrein|vartaman|incumbent|present\s+prime\s+minister)\b|(?:ताजा|ताज़ा|समाचार|खबर|खबरें|बड़ी\s*खबरें|प्रमुख\s*खबरें|पिछले\s*24\s*घंटे|खेल\s*जगत)/iu.test(
      lower
    ) ||
    /\b(?:pradhan\s*mantri|prime\s*minister|mukhyamantri|chief\s*minister|rashtrapati|president)\b[\s\S]{0,30}\b(?:kaun|kon|who|currently|presently|vartaman|abhi)\b/i.test(
      lower
    ) ||
    /\b(?:kaun|kon|who\s+is)\b[\s\S]{0,30}\b(?:pradhan\s*mantri|prime\s*minister|mukhyamantri|chief\s*minister|rashtrapati)\b/i.test(
      lower
    )
  ) {
    return 'current_news';
  }
  if (
    /\b(future|2030|2035|2040|2050|next decade|predict|forecast|upcoming|will humanity|future of|bhavishya)\b/i.test(
      lower
    )
  ) {
    return 'future_outlook';
  }
  if (
    /\b(history|historical|ancient|medieval|century|war|empire|independence|who invented|who discovered|origin of|itihas|kab hua)\b/i.test(
      lower
    )
  ) {
    return 'historical';
  }
  return 'general';
}

export function extractCleanSearchTopic(query: string): string {
  const cleaned = query
    .replace(
      /\b(what is|what are|who is|who was|where is|when did|when was|why is|why does|how does|how to|how do|does|do|explain|define|meaning of|difference between|tell me about|tell me|give me|show me|please|pls|kindly|today's|todays|today|latest|breaking|current|news|updates?|headlines?|in hindi|ke baare mein|ke bare me|ka matlab|kya hai|kya hain|kya hota hai|kya hoti hai|kaise hota hai|kaise hoti hai|kaise kaam karta hai|kaise banaye|aaj ki|taaza|taaja|taza|taja|samachar|khabar|khabren|khabrein|khabarein|badi|mukhya|pramukh|mujhe|mujhko|hamko|humko|sunao|sunaiye|dikhao|batao|bataiye|bataye|samjhao|samjhaiye|bhai|yaar|pichhle|pichle|picchle|ghante|ghanton|kya|hai|hain|kaise|hota|hoti|kaun|kahan|kab|kyon|ki|ka|ke|in|about|the|of)\b/gi,
      ' '
    )
    .replace(
      /(^|[\s,?.!।'"()\-])(?:के बारे में|का मतलब|क्या|है|हैं|कैसे|होता|होती|बताओ|बताइए|बताएं|सुनाओ|सुनाइए|दिखाओ|दीजिए|मुझे|मुझको|ताजा|ताज़ा|खबर|खबरें|समाचार|बड़ी|प्रमुख|मुख्य|पिछले|घंटे|घंटों|आज|की|के|का|कौन|कहाँ|कब|क्यों|जगत|हुआ|में)(?=$|[\s,?.!।'"()\-])/gu,
      '$1 '
    )
    .replace(/[?!.,'"()।]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length >= 2) {
    return cleaned;
  }
  const newsPlan = detectNewsIntent(query);
  if (newsPlan.isNewsQuery) {
    return newsPlan.cleanTopic;
  }
  return query.trim();
}

const CITY_ENTITY_ALIASES: Record<string, string[]> = {
  tonk: ['tonk', 'टोंक'],
  'टोंक': ['tonk', 'टोंक'],
  kota: ['kota', 'कोटा'],
  'कोटा': ['kota', 'कोटा'],
  jaipur: ['jaipur', 'जयपुर'],
  'जयपुर': ['jaipur', 'जयपुर'],
  ajmer: ['ajmer', 'अजमेर'],
  'अजमेर': ['ajmer', 'अजमेर'],
  udaipur: ['udaipur', 'उदयपुर'],
  'उदयपुर': ['udaipur', 'उदयपुर'],
  jodhpur: ['jodhpur', 'जोधपुर'],
  'जोधपुर': ['jodhpur', 'जोधपुर'],
  bikaner: ['bikaner', 'बीकानेर'],
  'बीकानेर': ['bikaner', 'बीकानेर'],
  delhi: ['delhi', 'new delhi', 'दिल्ली', 'नई दिल्ली'],
  'दिल्ली': ['delhi', 'new delhi', 'दिल्ली', 'नई दिल्ली'],
  mumbai: ['mumbai', 'मुंबई'],
  'मुंबई': ['mumbai', 'मुंबई'],
  rajasthan: ['rajasthan', 'राजस्थान', 'jaipur', 'जयपुर', 'jodhpur', 'जोधपुर', 'kota', 'कोटा', 'udaipur', 'उदयपुर'],
  'राजस्थान': ['rajasthan', 'राजस्थान', 'jaipur', 'जयपुर', 'jodhpur', 'जोधपुर', 'kota', 'कोटा', 'udaipur', 'उदयपुर'],
  india: ['india', 'bharat', 'भारत', 'new delhi', 'delhi'],
  'भारत': ['india', 'bharat', 'भारत', 'new delhi', 'delhi'],
};

const GENERIC_NON_CITY_WORDS = new Set([
  'aaj',
  'today',
  'latest',
  'breaking',
  'current',
  'india',
  'bharat',
  'hindustan',
  'rajasthan',
  'world',
  'state',
  'country',
  'hindi',
  'english',
  'news',
  'samachar',
  'khabar',
  'khabren',
  'khabrein',
  'taaja',
  'taja',
  'taaza',
  'badi',
  'mukhya',
  'pramukh',
  'mujhe',
  'mujhko',
  'sunao',
  'vartaman',
  'batao',
  'bataiye',
  'pradesh',
  'madhya',
  'uttar',
  'आज',
  'ताजा',
  'ताज़ा',
  'खबर',
  'खबरें',
  'समाचार',
  'भारत',
  'इंडिया',
  'राजस्थान',
  'देश',
  'दुनिया',
  'विश्व',
  'वर्तमान',
  'समझाओ',
  'समझाइए',
  'बताओ',
  'बताइए',
  'कैसे',
  'बनता',
  'रिसर्च',
  'शोध',
  'विस्तृत',
  'विषय',
  'किसी',
  'जटिल',
  'वैज्ञानिक',
  'विज्ञान',
  'अर्थव्यवस्था',
]);

const SEARCH_NOISE_TOKENS = new Set([
  ...GENERIC_NON_CITY_WORDS,
  ...CONVERSATIONAL_NEWS_FILLERS,
  'find',
  'report',
  'reports',
  'public',
  'archive',
  'update',
  'updates',
  'headlines',
  'kaun',
  'kon',
  'kya',
  'hai',
  'hain',
  'tum',
  'mera',
  'meri',
  'mere',
  'please',
  'give',
  'show',
  'tell',
  'about',
  '2024',
  '2025',
  '2026',
  'current',
  'latest',
  'news',
  'overview',
  'analysis',
  'research',
  'study',
  'scientific',
  'science',
]);

export interface PublicSearchPlan {
  searchTopic: string;
  englishTopic: string;
  officialUrls: string[];
  requiredEntities: string[];
  isOfficeHolderQuery: boolean;
  isIndianPmQuery: boolean;
  cityPlaceEntity?: string;
  isBroadNewsQuery?: boolean;
}

export function buildCanonicalPublicSearchPlan(query: string): PublicSearchPlan {
  const lower = query.toLowerCase();
  const classification = classifyResearchNeedAndDepth(query, { searchFirst: true });
  const isIndianPmQuery =
    /(?:(?:bharat|india|hindustan|भारत)\b[\s\S]{0,40}\b(?:pradhan\s*mantri|prime\s*minister|pm|प्रधानमंत्री)\b|\b(?:pradhan\s*mantri|prime\s*minister|प्रधानमंत्री)\s*(?:of\s*)?(?:india|bharat|भारत)?\b)/iu.test(
      lower
    ) && /\b(?:kaun|kon|who|vartaman|current|present|incumbent|name|naam|hai|is)\b|कौन|वर्तमान/iu.test(lower);

  const isOfficeHolderQuery =
    isIndianPmQuery ||
    (/\b(?:pradhan\s*mantri|prime\s*minister|mukhyamantri|chief\s*minister|rashtrapati|president)\b|प्रधानमंत्री|मुख्यमंत्री|राष्ट्रपति/iu.test(
      lower
    ) &&
      /\b(?:kaun|kon|who|vartaman|current|present|incumbent|abhi)\b|कौन|वर्तमान/iu.test(lower));

  let cityPlaceEntity: string | undefined;
  const cityMatch =
    /(?:^|\s)(?:ke|ki|in|of|at|from|की|के)\s+([a-z\u0900-\u097f]{3,28})\s+(?:ki|ke|ka|की|के|का)?\s*(?:taaza\s+|aaj\s+ki\s+|ताजा\s+|आज\s+की\s+)?(?:news|samachar|khabar|khabren|headlines?|updates?|खबरें|खबर|समाचार)(?:\s|$|[?!।.])/iu.exec(
      lower
    ) ||
    /(?:^|\s)([a-z\u0900-\u097f]{3,28})\s+(?:ki|ke|की|के)\s+(?:taaza\s+|aaj\s+ki\s+|ताजा\s+|आज\s+की\s+)?(?:news|samachar|khabar|khabren|खबरें|खबर|समाचार)(?:\s|$|[?!।.])/iu.exec(
      lower
    );
  if (cityMatch?.[1]) {
    const candidate = cityMatch[1].trim();
    if (!GENERIC_NON_CITY_WORDS.has(candidate)) {
      cityPlaceEntity = candidate;
    }
  }

  if (isIndianPmQuery) {
    return {
      searchTopic: 'Prime Minister of India incumbent',
      englishTopic: 'Prime Minister of India incumbent',
      officialUrls: ['https://www.pmindia.gov.in/en/'],
      requiredEntities: ['prime minister', 'pradhan mantri', 'pmindia', 'narendra modi', 'modi'],
      isOfficeHolderQuery: true,
      isIndianPmQuery: true,
      cityPlaceEntity,
    };
  }

  const baseTopic = extractCleanSearchTopic(query);
  const englishTopic = classification.anchoredTopic || classification.englishQuery || baseTopic;
  const newsIntent = detectNewsIntent(query);

  // Use newsIntelligence regional aliases when asking about Rajasthan, Jaipur, etc.
  if (newsIntent.isNewsQuery && (newsIntent.cityAliases.length > 0 || newsIntent.stateAliases.length > 0)) {
    const combinedAliases = Array.from(
      new Set([...newsIntent.cityAliases, ...newsIntent.stateAliases])
    );
    return {
      searchTopic: baseTopic,
      englishTopic,
      officialUrls: [],
      requiredEntities: combinedAliases,
      isOfficeHolderQuery,
      isIndianPmQuery: false,
      cityPlaceEntity: newsIntent.cityEntity ?? newsIntent.stateEntity ?? cityPlaceEntity,
      isBroadNewsQuery: false,
    };
  }

  const isBroadNewsQuery =
    newsIntent.isNewsQuery &&
    (newsIntent.scope === 'national_india_broad' ||
      newsIntent.scope === 'world' ||
      newsIntent.scope === 'business_economy' ||
      newsIntent.scope === 'technology' ||
      newsIntent.scope === 'sports');

  const rawTokens = `${baseTopic} ${englishTopic}`
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((t) => t.length >= 3);
  const substantive = Array.from(new Set(rawTokens.filter((t) => !SEARCH_NOISE_TOKENS.has(t))));
  const requiredEntities = isBroadNewsQuery
    ? []
    : cityPlaceEntity
      ? CITY_ENTITY_ALIASES[cityPlaceEntity] ?? [cityPlaceEntity]
      : substantive.length > 0
        ? substantive
        : Array.from(new Set(rawTokens));

  return {
    searchTopic: baseTopic,
    englishTopic,
    officialUrls: [],
    requiredEntities,
    isOfficeHolderQuery,
    isIndianPmQuery: false,
    cityPlaceEntity,
    isBroadNewsQuery,
  };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSpeculativeHeadline(title: string): boolean {
  return /\b(rumour|rumor|speculation|could|might|prediction|forecast|expected to|opinion|editorial|unconfirmed|leak|alleged)\b/i.test(
    title
  );
}

export function parseGoogleNewsRssXml(xml: string, referenceNowMs = Date.now()): LiveNewsItem[] {
  if (!xml || !xml.includes('<item>')) return [];
  const items: LiveNewsItem[] = [];
  const seenUrls = new Set<string>();
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g);

  for (const match of itemMatches) {
    const block = match[1];
    const titleRaw = /<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? '';
    const linkRaw = /<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? '';
    const pubDateRaw = /<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] ?? '';
    const descRaw = /<description>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? '';
    const sourceRaw = /<source[^>]*>([\s\S]*?)<\/source>/i.exec(block)?.[1] ?? '';

    const fullTitle = decodeXmlEntities(titleRaw);
    const url = decodeXmlEntities(linkRaw);
    const pubDate = decodeXmlEntities(pubDateRaw);
    const snippet = decodeXmlEntities(descRaw).slice(0, 260);
    let source = decodeXmlEntities(sourceRaw);

    if (!fullTitle || !url || !url.startsWith('http') || seenUrls.has(url)) continue;
    seenUrls.add(url);

    let title = fullTitle;
    const sepIdx = fullTitle.lastIndexOf(' - ');
    if (!source && sepIdx > 10) {
      source = fullTitle.slice(sepIdx + 3).trim();
      title = fullTitle.slice(0, sepIdx).trim();
    } else if (source && fullTitle.endsWith(` - ${source}`)) {
      title = fullTitle.slice(0, fullTitle.length - source.length - 3).trim();
    }

    const istCheck = classifyIstFreshness(pubDate, referenceNowMs, 24, false);

    items.push({
      title,
      source: source || 'News Source',
      url,
      pubDate: pubDate || 'Date unavailable',
      publishedIso: istCheck.publishedIso,
      ageHours: istCheck.ageHours,
      freshness: istCheck.freshness,
      snippet: snippet || undefined,
      speculative: isSpeculativeHeadline(title),
    });
  }

  return items.sort((a, b) => (a.ageHours ?? 99999) - (b.ageHours ?? 99999));
}

export function groupCorroboratedNews(items: LiveNewsItem[]): LiveNewsItem[] {
  const tokenSets = items.map((item) => {
    const words = item.title
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    return new Set(words);
  });

  return items.map((item, idx) => {
    let matches = 1;
    const s1 = tokenSets[idx];
    for (let j = 0; j < items.length; j += 1) {
      if (idx === j || items[j].source === item.source) continue;
      const s2 = tokenSets[j];
      let overlap = 0;
      for (const w of s1) {
        if (s2.has(w)) overlap += 1;
      }
      if (overlap >= 3) {
        matches += 1;
      }
    }
    return { ...item, corroboratedBy: matches };
  });
}

export function parseSearxngJson(payload: unknown): SearxngHit[] {
  if (!payload || typeof payload !== 'object') return [];
  const rawResults = (payload as { results?: unknown }).results;
  if (!Array.isArray(rawResults)) return [];
  const hits: SearxngHit[] = [];
  const seen = new Set<string>();

  for (const r of rawResults) {
    if (!r || typeof r !== 'object') continue;
    const item = r as Record<string, unknown>;
    const title = typeof item.title === 'string' ? decodeXmlEntities(item.title) : '';
    const url = typeof item.url === 'string' ? item.url.trim() : '';
    const content = typeof item.content === 'string' ? decodeXmlEntities(item.content) : '';
    const publishedDate = typeof item.publishedDate === 'string' ? item.publishedDate : undefined;
    const engine = typeof item.engine === 'string' ? item.engine : undefined;

    if (!title || !url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    hits.push({
      title,
      url,
      snippet: content.slice(0, 320),
      publishedDate,
      engine,
    });
    if (hits.length >= 8) break;
  }
  return hits;
}

function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const JUNK_SEARCH_RESULT_REGEX =
  /\b(find your phone|find my device|google account help|recover your google account|sign in\s*[-–]\s*google accounts|how to find your lost phone)\b/i;

function matchesEntityToken(haystackLower: string, entity: string): boolean {
  const variants = CITY_ENTITY_ALIASES[entity] ?? [entity];
  for (const v of variants) {
    if (v.includes(' ')) {
      if (haystackLower.includes(v)) return true;
      continue;
    }
    if (/^[a-z0-9]+$/i.test(v)) {
      if (v.length <= 5) {
        const re = new RegExp(`(?:^|[^a-z0-9])${v}(?:$|[^a-z0-9])`, 'i');
        if (re.test(haystackLower)) return true;
      } else if (haystackLower.includes(v) || haystackLower.includes(v.slice(0, 5))) {
        return true;
      }
    } else if (haystackLower.includes(v)) {
      return true;
    }
  }
  return false;
}

export function filterRelevantWebResults<T extends { title: string; snippet: string; url: string }>(
  hits: T[],
  query: string
): T[] {
  const plan = buildCanonicalPublicSearchPlan(query);
  const nonJunk = hits.filter((h) => !JUNK_SEARCH_RESULT_REGEX.test(`${h.title} ${h.snippet} ${h.url}`));

  if (plan.isIndianPmQuery) {
    return nonJunk.filter((h) => {
      const haystack = `${h.title} ${h.snippet} ${h.url}`.toLowerCase();
      const mentionsPmOffice =
        haystack.includes('prime minister') ||
        haystack.includes('pradhan mantri') ||
        haystack.includes('pmindia.gov.in') ||
        haystack.includes('narendra modi');
      if (!mentionsPmOffice) return false;
      const isOffTopicForeignPolicy =
        /\b(bilateral ties|state visit|diplomatic talks|ambassador|foreign secretary|embassy|trade tariff)\b/i.test(
          haystack
        ) && !/\b(incumbent|assumed office|since 2014|current prime minister|office of the prime minister|list of prime ministers)\b/i.test(haystack);
      return !isOffTopicForeignPolicy;
    });
  }

  if (plan.cityPlaceEntity) {
    const cityVariants = CITY_ENTITY_ALIASES[plan.cityPlaceEntity] ?? [plan.cityPlaceEntity];
    return nonJunk.filter((h) => {
      const haystack = `${h.title} ${h.snippet} ${h.url}`.toLowerCase();
      return cityVariants.some((tok) => matchesEntityToken(haystack, tok));
    });
  }

  const queryHasCjk = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(query);
  const langSafeNonJunk = queryHasCjk
    ? nonJunk
    : nonJunk.filter((h) => !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(`${h.title} ${h.snippet}`));

  if (plan.requiredEntities.length === 0) {
    const coreStopwords = new Set([
      'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'when', 'where', 'which', 'who', 'how', 'why',
      'are', 'was', 'were', 'has', 'have', 'had', 'will', 'would', 'about', 'into', 'over', 'under', 'after', 'before',
      'latest', 'news', 'update', 'updates', 'today', 'verified', 'source', 'sources', 'tell', 'give', 'show', 'please',
      'kya', 'hai', 'hain', 'kaun', 'kaise', 'kab', 'kahan', 'batao', 'bataye', 'bataiye', 'saath', 'sath', 'mein',
      'karo', 'karke', 'aaj', 'taaza', 'khabar', 'samachar', 'hindi', 'english', 'hinglish', 'mujhe', 'mere', 'iska',
      'क्या', 'है', 'हैं', 'कौन', 'कैसे', 'कब', 'बताओ', 'बताइए', 'साथ', 'में', 'आज', 'ताजा', 'खबर', 'समाचार',
    ]);
    const topicTokens = query
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !coreStopwords.has(t) && !/^\d{4}$/.test(t));
    if (topicTokens.length === 0) return langSafeNonJunk;
    return langSafeNonJunk.filter((h) => {
      const haystack = `${h.title} ${h.snippet} ${h.url}`.toLowerCase();
      // Reject dictionary definitions unless the user actually asked for a word meaning/definition
      const askedDefinition = /\b(meaning|define|definition|synonyms?|antonyms?|dictionary|matlab|arth)\b|मतलब|अर्थ/iu.test(query);
      if (!askedDefinition && /merriam-webster\.com|dictionary\.cambridge\.org|dictionary\.com|collinsdictionary\.com|thefreedictionary\.com/i.test(h.url)) {
        return false;
      }
      const matches = topicTokens.filter((tok) => matchesEntityToken(haystack, tok)).length;
      const requiredMatches = topicTokens.length >= 2 ? 2 : 1;
      return matches >= requiredMatches;
    });
  }

  return langSafeNonJunk.filter((h) => {
    const haystack = `${h.title} ${h.snippet} ${h.url}`.toLowerCase();
    return plan.requiredEntities.some((tok) => matchesEntityToken(haystack, tok));
  });
}

export function filterRelevantNewsItems(items: LiveNewsItem[], query: string): LiveNewsItem[] {
  const plan = buildCanonicalPublicSearchPlan(query);
  const nonJunk = items.filter((item) => !JUNK_SEARCH_RESULT_REGEX.test(`${item.title} ${item.url}`));

  if (plan.isIndianPmQuery) {
    return nonJunk.filter((item) => {
      const hay = `${item.title} ${item.url}`.toLowerCase();
      return (
        (hay.includes('prime minister') || hay.includes('pradhan mantri') || hay.includes('modi') || hay.includes('pmindia')) &&
        !/\b(state visit|bilateral ties|diplomatic talks|ambassador)\b/i.test(hay)
      );
    });
  }

  if (plan.cityPlaceEntity) {
    const cityVariants = CITY_ENTITY_ALIASES[plan.cityPlaceEntity] ?? [plan.cityPlaceEntity];
    return nonJunk.filter((item) => {
      const hay = `${item.title} ${item.url}`.toLowerCase();
      return cityVariants.some((tok) => matchesEntityToken(hay, tok));
    });
  }

  if (plan.requiredEntities.length === 0) return nonJunk;
  return nonJunk.filter((item) => {
    const hay = `${item.title} ${item.url}`.toLowerCase();
    return plan.requiredEntities.some((tok) => matchesEntityToken(hay, tok));
  });
}

function unwrapDuckDuckGoUrl(rawHref: string): string {
  const decoded = decodeXmlEntities(rawHref).trim();
  const full = decoded.startsWith('//') ? `https:${decoded}` : decoded;
  try {
    const u = new URL(full);
    if (u.hostname.includes('duckduckgo.com') && u.searchParams.has('uddg')) {
      return u.searchParams.get('uddg') || full;
    }
    return full;
  } catch {
    return full;
  }
}

export function parseDuckDuckGoHtmlResults(html: string): WebSearchResult[] {
  if (!html || !html.includes('result__a')) return [];
  const anchors = [...html.matchAll(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  const snippets = [...html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/g)].map((m) =>
    decodeXmlEntities(m[1])
  );

  const hits: WebSearchResult[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < anchors.length; i += 1) {
    const url = unwrapDuckDuckGoUrl(anchors[i][1]);
    const title = decodeXmlEntities(anchors[i][2]);
    const snippet = (snippets[i] ?? '').slice(0, 380);
    if (!title || !isSafePublicHttpUrl(url) || seen.has(url)) continue;
    seen.add(url);
    hits.push({
      title,
      url,
      snippet,
      engine: 'DuckDuckGo Web',
    });
    if (hits.length >= 8) break;
  }
  return hits;
}

export function parseBingWebRssXml(xml: string): WebSearchResult[] {
  if (!xml || !xml.includes('<item>')) return [];
  const hits: WebSearchResult[] = [];
  const seen = new Set<string>();
  const matches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g);

  for (const match of matches) {
    const block = match[1];
    const title = decodeXmlEntities(/<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? '');
    const url = decodeXmlEntities(/<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? '');
    const snippet = decodeXmlEntities(/<description>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? '');
    const pubDate = decodeXmlEntities(/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] ?? '');

    if (!title || !url || !isSafePublicHttpUrl(url) || seen.has(url)) continue;
    seen.add(url);
    hits.push({
      title,
      url,
      snippet: snippet.slice(0, 360),
      pubDate: pubDate || undefined,
      engine: 'Bing Web',
    });
    if (hits.length >= 8) break;
  }
  return hits;
}

function htmlBodyToCleanMarkdown(html: string): string {
  if (!html) return '';
  const codeBlocks: string[] = [];
  const text = html
    .replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_m, code) => {
      const decoded = code
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();
      const idx = codeBlocks.length;
      codeBlocks.push(`\n\`\`\`\n${decoded.slice(0, 700)}\n\`\`\`\n`);
      return `__CODE_BLOCK_${idx}__`;
    })
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<\/(?:p|div|li|h[1-6]|br)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/__CODE_BLOCK_(\d+)__/g, (_m, idx) => codeBlocks[Number(idx)] ?? '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text.slice(0, 1100);
}

export function parseStackOverflowResults(
  questionsPayload: unknown,
  acceptedAnswerHtmlById: Record<number, string> = {}
): StackOverflowHit[] {
  if (!questionsPayload || typeof questionsPayload !== 'object') return [];
  const items = (questionsPayload as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];

  const hits: StackOverflowHit[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const q = raw as Record<string, unknown>;
    const title = typeof q.title === 'string' ? decodeXmlEntities(q.title) : '';
    const url = typeof q.link === 'string' ? q.link.trim() : '';
    const score = typeof q.score === 'number' ? q.score : 0;
    const isAnswered = Boolean(q.is_answered);
    const acceptedId = typeof q.accepted_answer_id === 'number' ? q.accepted_answer_id : undefined;
    const tags = Array.isArray(q.tags) ? q.tags.filter((t): t is string => typeof t === 'string') : [];
    if (!title || !isSafePublicHttpUrl(url)) continue;

    const rawAnsHtml =
      (acceptedId && acceptedAnswerHtmlById[acceptedId]) ||
      (typeof q.body === 'string' ? q.body : '');
    const answerExcerpt = rawAnsHtml ? htmlBodyToCleanMarkdown(rawAnsHtml) : undefined;

    hits.push({
      title,
      url,
      score,
      isAnswered,
      tags: tags.slice(0, 5),
      answerExcerpt,
    });
    if (hits.length >= 3) break;
  }
  return hits;
}

export function parseArxivAtomXml(xml: string): ArxivHit[] {
  if (!xml || !xml.includes('<entry>')) return [];
  const hits: ArxivHit[] = [];
  const entries = xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g);
  for (const match of entries) {
    const block = match[1];
    const title = decodeXmlEntities(/<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? '');
    const summary = decodeXmlEntities(/<summary>([\s\S]*?)<\/summary>/i.exec(block)?.[1] ?? '').slice(0, 360);
    const url = decodeXmlEntities(/<id>([\s\S]*?)<\/id>/i.exec(block)?.[1] ?? '');
    const publishedRaw = decodeXmlEntities(/<published>([\s\S]*?)<\/published>/i.exec(block)?.[1] ?? '');
    if (!title || !url.startsWith('http')) continue;
    hits.push({
      title,
      summary,
      url,
      publishedIso: publishedRaw || undefined,
    });
    if (hits.length >= 4) break;
  }
  return hits;
}

export function parseDuckDuckGoImagesJson(payload: unknown): ImageSearchResult[] {
  if (!payload || typeof payload !== 'object') return [];
  const results = (payload as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];

  const hits: ImageSearchResult[] = [];
  const seen = new Set<string>();
  for (const raw of results) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const imageUrl = typeof item.image === 'string' ? item.image.trim() : '';
    const rawThumb = typeof item.thumbnail === 'string' ? item.thumbnail.trim() : '';
    const thumbnailUrl = isSafePublicHttpUrl(rawThumb) ? rawThumb : imageUrl;
    const rawPage = typeof item.url === 'string' ? item.url.trim() : '';
    const pageUrl = isSafePublicHttpUrl(rawPage) ? rawPage : imageUrl;
    const title = typeof item.title === 'string' ? decodeXmlEntities(item.title) : '';
    const sourceLabel = typeof item.source === 'string' && item.source.trim() ? item.source.trim() : 'DuckDuckGo Images';
    const width = typeof item.width === 'number' && Number.isFinite(item.width) ? item.width : undefined;
    const height = typeof item.height === 'number' && Number.isFinite(item.height) ? item.height : undefined;

    if (!title || !isSafePublicHttpUrl(imageUrl) || !isSafePublicHttpUrl(thumbnailUrl) || seen.has(imageUrl)) {
      continue;
    }
    seen.add(imageUrl);
    hits.push({
      title: title.slice(0, 140),
      imageUrl,
      thumbnailUrl,
      pageUrl,
      source: sourceLabel,
      width,
      height,
    });
    if (hits.length >= 6) break;
  }
  return hits;
}

export function parseWikimediaCommonsJson(payload: unknown): ImageSearchResult[] {
  if (!payload || typeof payload !== 'object') return [];
  const pages = (payload as { query?: { pages?: Record<string, unknown> } }).query?.pages;
  if (!pages || typeof pages !== 'object') return [];

  const hits: ImageSearchResult[] = [];
  const seen = new Set<string>();
  for (const rawPage of Object.values(pages)) {
    if (!rawPage || typeof rawPage !== 'object') continue;
    const page = rawPage as {
      title?: string;
      imageinfo?: Array<{
        url?: string;
        thumburl?: string;
        descriptionurl?: string;
        mime?: string;
        width?: number;
        height?: number;
      }>;
    };
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const mime = (info.mime ?? '').toLowerCase();
    if (mime && !mime.startsWith('image/')) continue;

    const imageUrl = (info.url ?? '').trim();
    const thumbnailUrl = (info.thumburl ?? info.url ?? '').trim();
    const pageUrl = (info.descriptionurl ?? info.url ?? '').trim();
    if (
      !isSafePublicHttpUrl(imageUrl) ||
      !isSafePublicHttpUrl(thumbnailUrl) ||
      !isSafePublicHttpUrl(pageUrl) ||
      seen.has(imageUrl)
    ) {
      continue;
    }
    seen.add(imageUrl);

    const rawTitle = (page.title ?? 'Wikimedia Image')
      .replace(/^File:/i, '')
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/_/g, ' ')
      .trim();

    hits.push({
      title: (rawTitle || 'Wikimedia Image').slice(0, 140),
      imageUrl,
      thumbnailUrl,
      pageUrl,
      source: 'Wikimedia Commons',
      width: typeof info.width === 'number' ? info.width : undefined,
      height: typeof info.height === 'number' ? info.height : undefined,
    });
    if (hits.length >= 4) break;
  }
  return hits;
}

function extractBalancedJsonObject(text: string, markerRegex: RegExp): string | null {
  const match = markerRegex.exec(text);
  if (!match) return null;
  const start = match.index + match[0].length - 1;
  if (text[start] !== '{') return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inString) {
      if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

export function parseYouTubeSearchHtml(html: string): VideoSearchResult[] {
  if (!html) return [];
  const jsonStr = extractBalancedJsonObject(
    html,
    /(?:var\s+ytInitialData|window\["ytInitialData"\])\s*=\s*\{/
  );
  if (!jsonStr) return [];

  let data: unknown;
  try {
    data = JSON.parse(jsonStr);
  } catch {
    return [];
  }

  const sections = (
    data as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{ videoRenderer?: Record<string, unknown> }>;
                };
              }>;
            };
          };
        };
      };
    }
  )?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents;

  if (!Array.isArray(sections)) return [];

  const hits: VideoSearchResult[] = [];
  const seen = new Set<string>();
  for (const sec of sections) {
    const items = sec?.itemSectionRenderer?.contents;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const vr = item?.videoRenderer;
      if (!vr) continue;
      const videoId = typeof vr.videoId === 'string' ? vr.videoId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId) || seen.has(videoId)) continue;

      const titleObj = vr.title as { simpleText?: string; runs?: Array<{ text?: string }> } | undefined;
      const title =
        titleObj?.simpleText ||
        (Array.isArray(titleObj?.runs) ? titleObj.runs.map((r) => r.text ?? '').join('') : '');
      if (!title.trim()) continue;

      const ownerObj = (vr.ownerText || vr.longBylineText) as
        | { runs?: Array<{ text?: string }> }
        | undefined;
      const channel = ownerObj?.runs?.[0]?.text?.trim();
      const lengthObj = vr.lengthText as { simpleText?: string } | undefined;
      const viewsObj = (vr.shortViewCountText || vr.viewCountText) as { simpleText?: string } | undefined;
      const thumbs = (vr.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails;
      const rawThumb = thumbs?.[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      const thumbnailUrl = isSafePublicHttpUrl(rawThumb)
        ? rawThumb
        : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      seen.add(videoId);
      hits.push({
        title: decodeXmlEntities(title).slice(0, 160),
        videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnailUrl,
        channel: channel || 'YouTube',
        duration: lengthObj?.simpleText?.trim(),
        views: viewsObj?.simpleText?.trim(),
        source: 'YouTube',
      });
      if (hits.length >= 5) break;
    }
    if (hits.length >= 5) break;
  }
  return hits;
}

export function parseArchiveVideosJson(payload: unknown): VideoSearchResult[] {
  if (!payload || typeof payload !== 'object') return [];
  const docs = (payload as { response?: { docs?: unknown } }).response?.docs;
  if (!Array.isArray(docs)) return [];

  const hits: VideoSearchResult[] = [];
  const seen = new Set<string>();
  for (const raw of docs) {
    if (!raw || typeof raw !== 'object') continue;
    const d = raw as Record<string, unknown>;
    const identifier = typeof d.identifier === 'string' ? d.identifier.trim() : '';
    const titleRaw = Array.isArray(d.title)
      ? String(d.title[0] ?? '')
      : typeof d.title === 'string'
        ? d.title
        : '';
    if (!identifier || !/^[a-zA-Z0-9._-]+$/.test(identifier) || !titleRaw.trim() || seen.has(identifier)) {
      continue;
    }
    seen.add(identifier);
    hits.push({
      title: decodeXmlEntities(titleRaw).slice(0, 150),
      videoUrl: `https://archive.org/details/${encodeURIComponent(identifier)}`,
      thumbnailUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      source: 'Internet Archive',
    });
    if (hits.length >= 3) break;
  }
  return hits;
}

export function parseOpenAlexWorksJson(payload: unknown): OpenAlexPaperHit[] {
  if (!payload || typeof payload !== 'object') return [];
  const results = (payload as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];

  const hits: OpenAlexPaperHit[] = [];
  const seen = new Set<string>();
  for (const raw of results) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as {
      title?: unknown;
      publication_year?: unknown;
      doi?: unknown;
      cited_by_count?: unknown;
      primary_location?: { landing_page_url?: unknown; source?: { display_name?: unknown } };
    };
    const title = typeof item.title === 'string' ? decodeXmlEntities(item.title) : '';
    const landing = typeof item.primary_location?.landing_page_url === 'string' ? item.primary_location.landing_page_url.trim() : '';
    const doi = typeof item.doi === 'string' ? item.doi.trim() : '';
    const url = isSafePublicHttpUrl(landing) ? landing : isSafePublicHttpUrl(doi) ? doi : '';
    if (!title || !url || seen.has(url)) continue;

    seen.add(url);
    hits.push({
      title: title.slice(0, 180),
      year: typeof item.publication_year === 'number' ? item.publication_year : undefined,
      url,
      venue:
        typeof item.primary_location?.source?.display_name === 'string'
          ? item.primary_location.source.display_name
          : undefined,
      citedByCount: typeof item.cited_by_count === 'number' ? item.cited_by_count : undefined,
    });
    if (hits.length >= 4) break;
  }
  return hits;
}

export function parseGitHubReposJson(payload: unknown): GitHubRepoHit[] {
  if (!payload || typeof payload !== 'object') return [];
  const items = (payload as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];

  const hits: GitHubRepoHit[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const repo = raw as Record<string, unknown>;
    const fullName = typeof repo.full_name === 'string' ? repo.full_name.trim() : '';
    const url = typeof repo.html_url === 'string' ? repo.html_url.trim() : '';
    const description = typeof repo.description === 'string' ? decodeXmlEntities(repo.description).slice(0, 220) : undefined;
    const stars = typeof repo.stargazers_count === 'number' ? repo.stargazers_count : 0;
    const language = typeof repo.language === 'string' ? repo.language : undefined;

    if (!fullName || !isSafePublicHttpUrl(url) || seen.has(url)) continue;
    seen.add(url);
    hits.push({
      fullName,
      url,
      description,
      stars,
      language,
    });
    if (hits.length >= 4) break;
  }
  return hits;
}

export async function fetchSearxngSearch(
  query: string,
  baseEndpoint?: string
): Promise<{ hits: SearxngHit[]; error?: string }> {
  const endpointRaw =
    baseEndpoint || process.env.SEARXNG_URL?.trim() || process.env.SEARCH_API_URL?.trim();
  const validation = validateConfiguredSearchEndpoint(endpointRaw);
  if (!validation.valid || !validation.normalizedUrl) {
    return { hits: [], error: validation.reason };
  }

  const searchTopic = extractCleanSearchTopic(query);
  const url = `${validation.normalizedUrl}/search?q=${encodeURIComponent(searchTopic)}&format=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-Research/1.0', Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { hits: [], error: `SearXNG HTTP ${res.status}` };
    }
    const json = (await res.json()) as unknown;
    return { hits: parseSearxngJson(json) };
  } catch (err) {
    return {
      hits: [],
      error: err instanceof Error ? err.message : 'Unable to reach configured SearXNG endpoint',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveNewsRss(
  query: string,
  languageCode: 'english' | 'hindi' | 'hinglish' = 'english'
): Promise<{ items: LiveNewsItem[]; searchTopic: string; error?: string }> {
  const plan = buildCanonicalPublicSearchPlan(query);
  const searchTopic = plan.isIndianPmQuery || plan.isOfficeHolderQuery ? plan.searchTopic : extractCleanSearchTopic(query);
  const hl = languageCode === 'hindi' ? 'hi' : 'en-IN';
  const ceid = languageCode === 'hindi' ? 'IN:hi' : 'IN:en';
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(searchTopic)}&hl=${hl}&gl=IN&ceid=${ceid}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-Research/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { items: [], searchTopic, error: `News feed HTTP ${res.status}` };
    }
    const xml = await res.text();
    const parsed = filterRelevantNewsItems(parseGoogleNewsRssXml(xml), query);
    return { items: groupCorroboratedNews(parsed).slice(0, 12), searchTopic };
  } catch (err) {
    return {
      items: [],
      searchTopic,
      error: err instanceof Error ? err.message : 'Unable to reach live news feed',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikipediaFromHost(
  host: 'en.wikipedia.org' | 'hi.wikipedia.org',
  searchTopic: string
): Promise<{ hits: WikipediaHit[]; error?: string }> {
  const searchUrl = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    searchTopic
  )}&utf8=&format=json&srlimit=4`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(searchUrl, {
      headers: { 'User-Agent': 'OMEGAX-Knowledge/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { hits: [], error: `Wikipedia API HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      query?: { search?: Array<{ title: string; snippet: string }> };
    };
    const rawHits = data.query?.search ?? [];
    if (rawHits.length === 0) {
      return { hits: [] };
    }

    // Fetch clean multi-sentence intro extracts for the top matched articles
    const topTitles = rawHits.slice(0, 3).map((h) => h.title);
    const extractMap = new Map<string, string>();
    try {
      const extractUrl = `https://${host}/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exsentences=5&redirects=1&titles=${encodeURIComponent(
        topTitles.join('|')
      )}&utf8=&format=json`;
      const extractRes = await fetch(extractUrl, {
        headers: { 'User-Agent': 'OMEGAX-Knowledge/1.0' },
        signal: controller.signal,
      });
      if (extractRes.ok) {
        const extractData = (await extractRes.json()) as {
          query?: { pages?: Record<string, { title?: string; extract?: string }> };
        };
        const pages = extractData.query?.pages ?? {};
        for (const page of Object.values(pages)) {
          if (page.title && page.extract?.trim()) {
            extractMap.set(page.title, page.extract.replace(/\s+/g, ' ').trim().slice(0, 900));
          }
        }
      }
    } catch {
      // Fallback gracefully to search snippets if extract call fails
    }

    const hits: WikipediaHit[] = rawHits.map((h) => ({
      title: h.title,
      snippet: extractMap.get(h.title) || decodeXmlEntities(h.snippet),
      url: `https://${host}/wiki/${encodeURIComponent(h.title.replace(/ /g, '_')).replace(/\(/g, '%28').replace(/\)/g, '%29')}`,
    }));
    return { hits };
  } catch (err) {
    return {
      hits: [],
      error: err instanceof Error ? err.message : 'Unable to reach Wikipedia knowledge API',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWikipediaKnowledge(
  query: string,
  languageCode: 'english' | 'hindi' | 'hinglish' = 'english'
): Promise<{ hits: WikipediaHit[]; error?: string }> {
  const plan = buildCanonicalPublicSearchPlan(query);
  const hiTopic = plan.isIndianPmQuery || plan.isOfficeHolderQuery ? plan.searchTopic : extractCleanSearchTopic(query);
  const enTopic = plan.englishTopic || hiTopic;

  if (languageCode === 'hindi' && !plan.isIndianPmQuery) {
    const [hiRes, enRes] = await Promise.all([
      fetchWikipediaFromHost('hi.wikipedia.org', hiTopic),
      enTopic !== hiTopic ? fetchWikipediaFromHost('en.wikipedia.org', enTopic) : Promise.resolve({ hits: [] as WikipediaHit[] }),
    ]);
    const combined: WikipediaHit[] = [];
    const seen = new Set<string>();
    for (const hit of [...hiRes.hits.slice(0, 2), ...enRes.hits.slice(0, 2), ...hiRes.hits.slice(2)]) {
      if (!seen.has(hit.url)) {
        seen.add(hit.url);
        combined.push(hit);
      }
    }
    if (combined.length > 0) return { hits: combined.slice(0, 4) };
    return hiRes.hits.length > 0 ? hiRes : enRes;
  }

  const enRes = await fetchWikipediaFromHost('en.wikipedia.org', enTopic);
  if (enRes.hits.length > 0) return enRes;
  const hiFallback = await fetchWikipediaFromHost('hi.wikipedia.org', hiTopic);
  if (hiFallback.hits.length > 0) return hiFallback;
  return enRes;
}

export async function fetchDuckDuckGoInstant(
  query: string
): Promise<{ hit: DuckDuckGoHit | null; error?: string }> {
  const plan = buildCanonicalPublicSearchPlan(query);
  const searchTopic = plan.englishTopic || extractCleanSearchTopic(query);
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(searchTopic)}&format=json&no_html=1&skip_disambig=1`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-Knowledge/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { hit: null, error: `DDG HTTP ${res.status}` };
    const data = (await res.json()) as {
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
    };
    if (!data.AbstractText || !data.AbstractURL) {
      return { hit: null };
    }
    return {
      hit: {
        heading: data.Heading || searchTopic,
        abstractText: data.AbstractText.slice(0, 420),
        url: data.AbstractURL,
      },
    };
  } catch (err) {
    return { hit: null, error: err instanceof Error ? err.message : 'DDG unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchArxivPapers(
  query: string
): Promise<{ hits: ArxivHit[]; error?: string }> {
  const plan = buildCanonicalPublicSearchPlan(query);
  const searchTopic = plan.englishTopic || extractCleanSearchTopic(query);
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
    searchTopic
  )}&start=0&max_results=4`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-Research/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { hits: [], error: `arXiv HTTP ${res.status}` };
    const xml = await res.text();
    return { hits: parseArxivAtomXml(xml) };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'arXiv unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

function shouldFetchAcademicArxiv(query: string): boolean {
  const classification = classifyResearchNeedAndDepth(query);
  return (
    classification.depth === 'scientific' ||
    classification.depth === 'complex_multi_step' ||
    /\b(paper|arxiv|study|journal|quantum|relativity|black\s*hole|physics|neural|llm|benchmark|astronomy|exoplanet|algorithm|research|theorem|science|biology|medicine|climate|astrophysics|gravity)\b|ब्लैक\s*होल|क्वांटम|विज्ञान|वैज्ञानिक|शोध|अंतरिक्ष|रिसर्च/iu.test(
      query
    )
  );
}

function shouldFetchStackOverflow(query: string): boolean {
  return (
    /```[\s\S]*```/.test(query) ||
    /\b(typescript|javascript|python|kotlin|java|rust|react|sql|css|html|node|express|docker|regex|api|code|program|function|error|exception|bug|compile|algorithm|sort|search|async|promise|hook)\b/i.test(
      query
    )
  );
}

function shouldFetchGitHubRepos(query: string): boolean {
  return (
    shouldFetchStackOverflow(query) ||
    /\b(github|repo|repository|open source|library|framework|sdk|package|npm|pip|cli|tool)\b/i.test(query)
  );
}

function shouldFetchWorldBankOpenData(query: string): boolean {
  const classification = classifyResearchNeedAndDepth(query);
  return (
    classification.isEconomicQuery ||
    /\b(gdp|population|inflation|literacy|unemployment|renewable energy|world bank|economic indicator|economy|per capita|economic data)\b|अर्थव्यवस्था|अर्थव्यस्था|जीडीपी|महंगाई|मुद्रास्फीति|बेरोजगारी/iu.test(
      query
    )
  );
}

function shouldFetchArchiveReports(query: string): boolean {
  return /\b(public report|government report|whitepaper|white paper|annual report|open dataset|pdf report|internet archive|census|economic survey|policy document)\b|आर्थिक\s*सर्वेक्षण|सरकारी\s*रिपोर्ट/iu.test(
    query
  );
}

function extractSafeUrlsFromQuery(query: string): string[] {
  const matches = query.match(/https?:\/\/[^\s<>)"']+/gi) ?? [];
  const valid: string[] = [];
  for (const raw of matches) {
    const clean = raw.replace(/[.,;!?]+$/, '');
    if (isSafePublicHttpUrl(clean) && !valid.includes(clean)) {
      valid.push(clean);
    }
  }
  return valid.slice(0, 2);
}

function extractDictionaryCandidate(query: string): string | null {
  const match = query
    .trim()
    .match(/^(?:define|definition of|meaning of|what does)\s+([a-zA-Z]{2,32})(?:\s+mean)?[?!.]*$/i);
  if (match?.[1]) return match[1].toLowerCase();
  const hiMatch = query
    .trim()
    .match(/^([a-zA-Z]{2,32})\s+(?:ka matlab|meaning|definition)[?!.]*$/i);
  if (hiMatch?.[1]) return hiMatch[1].toLowerCase();
  return null;
}

const WORLD_BANK_COUNTRY_MAP: Array<[RegExp, string, string]> = [
  [/\bindia\b|\bbharat\b|\bhindustan\b|भारत|इंडिया|हिंदुस्तान/iu, 'IND', 'India'],
  [/\b(united states|usa|us|america)\b|अमेरिका/iu, 'USA', 'United States'],
  [/\bchina\b|चीन/iu, 'CHN', 'China'],
  [/\b(united kingdom|uk|britain|england)\b|ब्रिटेन/iu, 'GBR', 'United Kingdom'],
  [/\bgermany\b|जर्मनी/iu, 'DEU', 'Germany'],
  [/\bjapan\b|जापान/iu, 'JPN', 'Japan'],
  [/\bfrance\b|फ्रांस/iu, 'FRA', 'France'],
  [/\bbrazil\b|ब्राज़ील/iu, 'BRA', 'Brazil'],
  [/\bcanada\b|कनाडा/iu, 'CAN', 'Canada'],
  [/\baustralia\b|ऑस्ट्रेलिया/iu, 'AUS', 'Australia'],
  [/\bworld\b|\bglobal\b|विश्व/iu, 'WLD', 'World'],
];

const WORLD_BANK_INDICATOR_SPECS: Record<
  EconomicIndicatorKey,
  { id: string; label: string; kind: 'currency_usd' | 'count' | 'percent' }
> = {
  GDP_USD: { id: 'NY.GDP.MKTP.CD', label: 'GDP (current US$)', kind: 'currency_usd' },
  GDP_GROWTH: { id: 'NY.GDP.MKTP.KD.ZG', label: 'GDP growth (annual %)', kind: 'percent' },
  INFLATION_CPI: { id: 'FP.CPI.TOTL.ZG', label: 'Inflation, consumer prices (annual %)', kind: 'percent' },
  POPULATION: { id: 'SP.POP.TOTL', label: 'Total Population', kind: 'count' },
  UNEMPLOYMENT: { id: 'SL.UEM.TOTL.ZS', label: 'Unemployment (% of labor force)', kind: 'percent' },
  LITERACY: { id: 'SE.ADT.LITR.ZS', label: 'Literacy rate, adult total (%)', kind: 'percent' },
};

const WORLD_BANK_INDICATOR_MAP: Array<[RegExp, string, string, 'currency_usd' | 'count' | 'percent']> = [
  [/\bgdp\s+growth\b|विकास\s*दर/iu, 'NY.GDP.MKTP.KD.ZG', 'GDP growth (annual %)', 'percent'],
  [/\bgdp\b|gross domestic product|जीडीपी|सकल\s*घरेलू/iu, 'NY.GDP.MKTP.CD', 'GDP (current US$)', 'currency_usd'],
  [/\bpopulation\b|janasankhya|जनसंख्या/iu, 'SP.POP.TOTL', 'Total Population', 'count'],
  [/\binflation\b|cpi|महंगाई|मुद्रास्फीति/iu, 'FP.CPI.TOTL.ZG', 'Inflation, consumer prices (annual %)', 'percent'],
  [/\bliteracy\b|saksharta|साक्षरता/iu, 'SE.ADT.LITR.ZS', 'Literacy rate, adult total (%)', 'percent'],
  [/\bunemployment\b|बेरोजगारी/iu, 'SL.UEM.TOTL.ZS', 'Unemployment, total (% of labor force)', 'percent'],
  [/\brenewable\b/i, 'EG.FEC.RNEW.ZS', 'Renewable energy consumption (% of total)', 'percent'],
];

function formatWorldBankValue(val: number, kind: 'currency_usd' | 'count' | 'percent'): string {
  if (kind === 'percent') return `${val.toFixed(2)}%`;
  if (kind === 'currency_usd') {
    if (val >= 1e12) return `$${(val / 1e12).toFixed(2)} trillion`;
    if (val >= 1e9) return `$${(val / 1e9).toFixed(2)} billion`;
    return `$${val.toLocaleString('en-US')}`;
  }
  if (val >= 1e9) return `${(val / 1e9).toFixed(3)} billion`;
  if (val >= 1e6) return `${(val / 1e6).toFixed(2)} million`;
  return val.toLocaleString('en-US');
}

async function fetchSingleWorldBankIndicator(params: {
  iso: string;
  countryLabel: string;
  indId: string;
  indLabel: string;
  fmtKind: 'currency_usd' | 'count' | 'percent';
  maxRows?: number;
}): Promise<{ hits: WorldBankDatum[]; error?: string }> {
  const apiUrl = `https://api.worldbank.org/v2/country/${params.iso}/indicator/${params.indId}?format=json&per_page=8`;
  const portalUrl = `https://data.worldbank.org/indicator/${params.indId}?locations=${params.iso}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'OMEGAX-PublicData/1.0', Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { hits: [], error: `World Bank HTTP ${res.status}` };
    }
    const payload = (await res.json()) as unknown;
    const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
    const hits: WorldBankDatum[] = [];
    for (const r of rows) {
      if (!r || typeof r !== 'object') continue;
      const row = r as {
        date?: string;
        value?: number | null;
        country?: { value?: string };
        indicator?: { value?: string };
      };
      if (typeof row.value !== 'number' || !Number.isFinite(row.value) || !row.date) continue;
      hits.push({
        country: row.country?.value || params.countryLabel,
        indicatorId: params.indId,
        indicatorName: row.indicator?.value || params.indLabel,
        year: row.date,
        valueFormatted: formatWorldBankValue(row.value, params.fmtKind),
        url: portalUrl,
      });
      if (hits.length >= (params.maxRows ?? 3)) break;
    }
    return { hits };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'World Bank API unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWorldBankOpenData(
  query: string
): Promise<{ hits: WorldBankDatum[]; error?: string }> {
  const classification = classifyResearchNeedAndDepth(query);
  const countryMatch = WORLD_BANK_COUNTRY_MAP.find(([rx]) => rx.test(query)) ?? [
    null,
    classification.economicCountryIso || 'WLD',
    classification.economicCountryLabel || 'World',
  ];
  const [, iso, countryLabel] = countryMatch;

  const allowedSlot = await publicSourceMonitor.waitForHostSlot('api.worldbank.org', 700, 1200);
  if (!allowedSlot) {
    publicSourceMonitor.recordOutcome('worldbank_open_data', {
      ok: false,
      status: 'throttled',
      error: 'Host throttle active for api.worldbank.org',
    });
    return { hits: [], error: 'World Bank Open Data throttle cooldown active' };
  }

  // Multi-indicator economic bundle for broad economy prompts (e.g., "भारत की वर्तमान अर्थव्यवस्था समझाओ।")
  if (classification.isEconomicQuery && classification.economicIndicatorsNeeded.length > 1) {
    const keys = classification.economicIndicatorsNeeded.slice(0, 4);
    const results = await Promise.all(
      keys.map((k) => {
        const spec = WORLD_BANK_INDICATOR_SPECS[k];
        return fetchSingleWorldBankIndicator({
          iso,
          countryLabel,
          indId: spec.id,
          indLabel: spec.label,
          fmtKind: spec.kind,
          maxRows: 2,
        });
      })
    );
    const bundledHits = results.flatMap((r) => r.hits);
    if (bundledHits.length > 0) {
      publicSourceMonitor.recordOutcome('worldbank_open_data', {
        ok: true,
        freshnessLabel: `Latest year ${bundledHits[0].year}`,
      });
      publicSourceMonitor.recordQuotaStat({ openDatasetHits: bundledHits.length });
      return { hits: bundledHits };
    }
    const firstErr = results.find((r) => r.error)?.error;
    publicSourceMonitor.recordOutcome('worldbank_open_data', { ok: false, error: firstErr });
    return { hits: [], error: firstErr };
  }

  const indicatorMatch = WORLD_BANK_INDICATOR_MAP.find(([rx]) => rx.test(query)) ?? [
    null,
    'NY.GDP.MKTP.CD',
    'GDP (current US$)',
    'currency_usd' as const,
  ];
  const [, indId, indLabel, fmtKind] = indicatorMatch;
  const single = await fetchSingleWorldBankIndicator({
    iso,
    countryLabel,
    indId,
    indLabel,
    fmtKind,
    maxRows: 4,
  });
  if (single.hits.length > 0) {
    publicSourceMonitor.recordOutcome('worldbank_open_data', {
      ok: true,
      freshnessLabel: `Latest year ${single.hits[0].year}`,
    });
    publicSourceMonitor.recordQuotaStat({ openDatasetHits: single.hits.length });
  } else if (single.error) {
    publicSourceMonitor.recordOutcome('worldbank_open_data', {
      ok: false,
      status: single.error.includes('429') ? 'throttled' : 'unavailable',
      error: single.error,
    });
  }
  return single;
}

export async function fetchWikidataFacts(
  query: string
): Promise<{ hits: WikidataHit[]; error?: string }> {
  const plan = buildCanonicalPublicSearchPlan(query);
  const topic = plan.englishTopic || extractCleanSearchTopic(query);
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
    topic
  )}&language=en&format=json&limit=3`;
  const allowedSlot = await publicSourceMonitor.waitForHostSlot('www.wikidata.org', 700, 1200);
  if (!allowedSlot) {
    publicSourceMonitor.recordOutcome('wikidata', { ok: false, status: 'throttled', error: 'Wikidata throttled' });
    return { hits: [] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-PublicKnowledge/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) {
      publicSourceMonitor.recordOutcome('wikidata', { ok: false, error: `HTTP ${res.status}` });
      return { hits: [], error: `Wikidata HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      search?: Array<{ id?: string; label?: string; description?: string; concepturi?: string }>;
    };
    const hits: WikidataHit[] = [];
    for (const item of json.search ?? []) {
      if (!item.id || !item.label || !item.description) continue;
      hits.push({
        id: item.id,
        label: item.label,
        description: item.description,
        url: `https://www.wikidata.org/wiki/${encodeURIComponent(item.id)}`,
      });
    }
    publicSourceMonitor.recordOutcome('wikidata', { ok: true });
    if (hits.length > 0) publicSourceMonitor.recordQuotaStat({ openDatasetHits: hits.length });
    return { hits };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Wikidata unavailable';
    publicSourceMonitor.recordOutcome('wikidata', { ok: false, error: msg });
    return { hits: [], error: msg };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchArchiveOrgPublicReports(
  query: string
): Promise<{ hits: ArchiveReportHit[]; error?: string }> {
  const topic = extractCleanSearchTopic(query);
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
    `${topic} AND mediatype:texts`
  )}&fl[]=identifier,title,description,year,creator&rows=4&output=json`;
  const allowedSlot = await publicSourceMonitor.waitForHostSlot('archive.org', 900, 1200);
  if (!allowedSlot) {
    publicSourceMonitor.recordOutcome('archive_org', { ok: false, status: 'throttled', error: 'Archive.org throttled' });
    return { hits: [] };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-PublicReports/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) {
      publicSourceMonitor.recordOutcome('archive_org', { ok: false, error: `HTTP ${res.status}` });
      return { hits: [], error: `Archive.org HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      response?: { docs?: Array<Record<string, unknown>> };
    };
    const hits: ArchiveReportHit[] = [];
    for (const d of json.response?.docs ?? []) {
      const id = typeof d.identifier === 'string' ? d.identifier.trim() : '';
      const title = Array.isArray(d.title)
        ? String(d.title[0] ?? '')
        : typeof d.title === 'string'
          ? d.title
          : '';
      if (!id || !/^[a-zA-Z0-9._-]+$/.test(id) || !title.trim()) continue;
      const desc = Array.isArray(d.description)
        ? String(d.description[0] ?? '')
        : typeof d.description === 'string'
          ? d.description
          : '';
      const creator = Array.isArray(d.creator)
        ? String(d.creator[0] ?? '')
        : typeof d.creator === 'string'
          ? d.creator
          : undefined;
      hits.push({
        identifier: id,
        title: decodeXmlEntities(title).slice(0, 160),
        creator: creator ? decodeXmlEntities(creator).slice(0, 80) : undefined,
        year: typeof d.year === 'string' || typeof d.year === 'number' ? String(d.year) : undefined,
        snippet: desc ? decodeXmlEntities(desc).slice(0, 240) : undefined,
        url: `https://archive.org/details/${encodeURIComponent(id)}`,
      });
    }
    publicSourceMonitor.recordOutcome('archive_org', { ok: true });
    if (hits.length > 0) publicSourceMonitor.recordQuotaStat({ openDatasetHits: hits.length });
    return { hits };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Archive.org texts unavailable';
    publicSourceMonitor.recordOutcome('archive_org', { ok: false, error: msg });
    return { hits: [], error: msg };
  } finally {
    clearTimeout(timer);
  }
}

export function extractPdfTextBufferKeyFree(buffer: Buffer): string {
  const latin = buffer.toString('latin1');
  const collected: string[] = [];

  // 1. Decompress FlateDecode content streams safely up to bounded limits
  const streamMatches = latin.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g);
  let streamsProcessed = 0;
  for (const m of streamMatches) {
    if (streamsProcessed >= 24) break;
    streamsProcessed += 1;
    const rawStream = Buffer.from(m[1], 'latin1');
    let textStream = rawStream.toString('latin1');
    try {
      const inflated = inflateSync(rawStream, { maxOutputLength: 512 * 1024 });
      textStream = inflated.toString('latin1');
    } catch {
      // Stream may already be uncompressed or use another encoding
    }
    const tjRuns = textStream.match(/\(([^()\\]{2,220})\)/g) ?? [];
    for (const run of tjRuns) {
      const inner = run.slice(1, -1).replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
      if (inner.length >= 2 && /[a-zA-Z0-9]{2,}/.test(inner)) {
        collected.push(inner);
      }
      if (collected.length >= 300) break;
    }
    if (collected.length >= 300) break;
  }

  // 2. Fallback scan if no stream text captured
  if (collected.length === 0) {
    const literals = latin.match(/\(([^()\\]{4,180})\)/g) ?? [];
    for (const run of literals.slice(0, 260)) {
      const inner = run.slice(1, -1).replace(/[^\x20-\x7E]/g, ' ').trim();
      if (/[a-zA-Z0-9]{3,}/.test(inner)) collected.push(inner);
    }
  }

  return collected.join(' ').replace(/\s+/g, ' ').trim().slice(0, 2600);
}

async function checkTargetOriginRobotsTxt(targetUrl: string): Promise<{
  allowed: boolean;
  crawlDelaySec?: number;
  matchedRule?: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return { allowed: false, matchedRule: 'invalid_url' };
  }
  const robotsUrl = `${parsed.origin}/robots.txt`;
  const cached = robotsCache.get(parsed.origin);
  if (cached && cached.expiresAt > Date.now()) {
    return isUrlAllowedByRobots(targetUrl, cached.content, 'OMEGAX');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(robotsUrl, {
      headers: { 'User-Agent': 'OMEGAX-PublicReader/1.0' },
      signal: controller.signal,
    });
    const text = res.ok ? (await res.text()).slice(0, 64 * 1024) : '';
    robotsCache.set(parsed.origin, { content: text, expiresAt: Date.now() + ROBOTS_CACHE_TTL_MS });
    return isUrlAllowedByRobots(targetUrl, text, 'OMEGAX');
  } catch {
    // If robots.txt fails due to transient timeout, allow only conservative single read unless disallowed
    return { allowed: true };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPublicWebpageOrReport(rawUrl: string): Promise<PublicPageReadResult> {
  if (!isSafePublicHttpUrl(rawUrl)) {
    return {
      url: rawUrl,
      ok: false,
      contentKind: 'blocked',
      robotsAllowed: false,
      statusCategory: 'unavailable',
      error: 'URL failed public HTTPS/SSRF safety check.',
    };
  }

  const parsed = new URL(rawUrl.trim());
  const robotsCheck = await checkTargetOriginRobotsTxt(parsed.toString());
  if (!robotsCheck.allowed) {
    publicSourceMonitor.recordOutcome('public_webpage_reader', {
      ok: false,
      status: 'robots_disallowed',
      error: `Disallowed by robots.txt (${robotsCheck.matchedRule || '/'}) on ${parsed.hostname}`,
    });
    return {
      url: parsed.toString(),
      ok: false,
      contentKind: 'blocked',
      robotsAllowed: false,
      statusCategory: 'robots_disallowed',
      error: `Access skipped cleanly in compliance with ${parsed.hostname}/robots.txt (${robotsCheck.matchedRule || 'Disallow'}).`,
    };
  }

  const minWait = robotsCheck.crawlDelaySec ? Math.min(3000, robotsCheck.crawlDelaySec * 1000) : 1000;
  const hostReady = await publicSourceMonitor.waitForHostSlot(parsed.hostname, minWait, 1800);
  if (!hostReady) {
    publicSourceMonitor.recordOutcome('public_webpage_reader', {
      ok: false,
      status: 'throttled',
      error: `Throttled request to ${parsed.hostname}`,
    });
    return {
      url: parsed.toString(),
      ok: false,
      contentKind: 'unavailable',
      robotsAllowed: true,
      statusCategory: 'rate_limited',
      error: `Host ${parsed.hostname} is currently throttled/cooling down.`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'OMEGAX-PublicResearch/1.0 (Respectful Key-Free Reader)',
        Accept: 'text/html,application/pdf,text/plain;q=0.9,*/*;q=0.5',
      },
      signal: controller.signal,
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isPdf = contentType.includes('application/pdf') || parsed.pathname.toLowerCase().endsWith('.pdf');

    if (!res.ok) {
      const sample = await res.text().catch(() => '');
      const safety = inspectPublicResponseSafety(res.status, sample);
      if (safety.statusCategory === 'rate_limited') {
        publicSourceMonitor.setHostCooldown(parsed.hostname, 120_000);
      }
      const mappedStatus =
        safety.statusCategory === 'rate_limited' ? 'throttled' : safety.statusCategory;
      publicSourceMonitor.recordOutcome('public_webpage_reader', {
        ok: false,
        status: mappedStatus,
        error: safety.reason || `HTTP ${res.status}`,
      });
      return {
        url: parsed.toString(),
        ok: false,
        contentKind: 'blocked',
        robotsAllowed: true,
        statusCategory: safety.statusCategory,
        error: safety.reason || `HTTP ${res.status} on ${parsed.hostname}`,
      };
    }

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength > 2.5 * 1024 * 1024) {
      return {
        url: parsed.toString(),
        ok: false,
        contentKind: 'unavailable',
        robotsAllowed: true,
        statusCategory: 'unavailable',
        error: 'Public report exceeded 2.5 MB key-free download safety cap.',
      };
    }
    const buf = Buffer.from(arrayBuf);

    if (isPdf || buf.subarray(0, 5).toString('ascii') === '%PDF-') {
      const pdfText = extractPdfTextBufferKeyFree(buf);
      if (!pdfText) {
        return {
          url: parsed.toString(),
          ok: false,
          contentKind: 'pdf',
          robotsAllowed: true,
          statusCategory: 'unavailable',
          error: 'Public PDF appears scanned/image-only or contains no extractable plain text.',
        };
      }
      publicSourceMonitor.recordOutcome('public_webpage_reader', { ok: true, freshnessLabel: 'Live PDF read' });
      publicSourceMonitor.recordQuotaStat({ publicDocumentsRead: 1 });
      return {
        url: parsed.toString(),
        ok: true,
        contentKind: 'pdf',
        title: decodeURIComponent(parsed.pathname.split('/').pop() || 'Public PDF Report'),
        excerpt: pdfText,
        robotsAllowed: true,
        statusCategory: 'healthy',
      };
    }

    const rawText = buf.toString('utf8');
    const safety = inspectPublicResponseSafety(res.status, rawText);
    if (!safety.ok) {
      const mappedStatus =
        safety.statusCategory === 'rate_limited' ? 'throttled' : safety.statusCategory;
      publicSourceMonitor.recordOutcome('public_webpage_reader', {
        ok: false,
        status: mappedStatus,
        error: safety.reason,
      });
      return {
        url: parsed.toString(),
        ok: false,
        contentKind: 'blocked',
        robotsAllowed: true,
        statusCategory: safety.statusCategory,
        error: safety.reason,
      };
    }

    if (contentType.includes('text/plain')) {
      publicSourceMonitor.recordOutcome('public_webpage_reader', { ok: true });
      publicSourceMonitor.recordQuotaStat({ publicDocumentsRead: 1 });
      return {
        url: parsed.toString(),
        ok: true,
        contentKind: 'text',
        title: parsed.hostname,
        excerpt: rawText.slice(0, 2200).trim(),
        robotsAllowed: true,
        statusCategory: 'healthy',
      };
    }

    const extracted = extractHtmlTitleAndReadableText(rawText);
    publicSourceMonitor.recordOutcome('public_webpage_reader', { ok: true, freshnessLabel: 'Live HTML read' });
    publicSourceMonitor.recordQuotaStat({ publicDocumentsRead: 1 });
    return {
      url: parsed.toString(),
      ok: true,
      contentKind: 'html',
      title: extracted.title,
      publishedAt: extracted.publishedAt,
      excerpt: extracted.excerpt,
      robotsAllowed: true,
      statusCategory: 'healthy',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch public URL';
    publicSourceMonitor.recordOutcome('public_webpage_reader', { ok: false, error: msg });
    return {
      url: parsed.toString(),
      ok: false,
      contentKind: 'unavailable',
      robotsAllowed: true,
      statusCategory: 'unavailable',
      error: msg,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDuckDuckGoWebSearch(
  query: string,
  languageCode: 'english' | 'hindi' | 'hinglish' = 'english'
): Promise<{ hits: WebSearchResult[]; error?: string }> {
  const plan = buildCanonicalPublicSearchPlan(query);
  const rawClean = extractCleanSearchTopic(query);
  const topic =
    plan.isIndianPmQuery || plan.isOfficeHolderQuery
      ? plan.searchTopic
      : plan.englishTopic || rawClean;
  const queryHasCjk = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(query);
  const topicHasDevanagari = /[\u0900-\u097f]/.test(topic);
  const searchStr =
    languageCode === 'hindi' && !plan.isIndianPmQuery && topicHasDevanagari
      ? `${topic}`
      : topic;
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(searchStr)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': languageCode === 'hindi' ? 'hi-IN,hi;q=0.9,en-US;q=0.8' : 'en-US,en;q=0.9',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { hits: [], error: `DuckDuckGo Web HTTP ${res.status}` };
    }
    const html = await res.text();
    let hits = filterRelevantWebResults(parseDuckDuckGoHtmlResults(html), query);
    if (!queryHasCjk) {
      const nonCjk = hits.filter(
        (h) => !/[\u4e00-\u9fff\u3040-\u30ff]/.test(`${h.title} ${h.snippet}`)
      );
      if (nonCjk.length > 0) hits = nonCjk;
    }
    return { hits };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'DuckDuckGo Web Search unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchBingWebSearch(
  query: string,
  languageCode: 'english' | 'hindi' | 'hinglish' = 'english'
): Promise<{ hits: WebSearchResult[]; error?: string }> {
  const plan = buildCanonicalPublicSearchPlan(query);
  const topic =
    plan.isIndianPmQuery || plan.isOfficeHolderQuery
      ? plan.searchTopic
      : plan.englishTopic || extractCleanSearchTopic(query);
  const queryHasCjk = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(query);
  const searchStr = topic.trim();
  const url = `https://www.bing.com/search?q=${encodeURIComponent(searchStr)}&format=rss&cc=IN`;
  const globalUrl = `https://www.bing.com/search?q=${encodeURIComponent(searchStr)}&format=rss`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: 'application/rss+xml, application/xml, text/xml, */*',
      'Accept-Language': languageCode === 'hindi' ? 'hi-IN,hi;q=0.9,en-IN;q=0.8' : 'en-US,en;q=0.9',
    };
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      return { hits: [], error: `Bing Web HTTP ${res.status}` };
    }
    let xml = await res.text();
    let parsed = parseBingWebRssXml(xml);
    if (parsed.length === 0) {
      const globalRes = await fetch(globalUrl, { headers, signal: controller.signal });
      if (globalRes.ok) {
        xml = await globalRes.text();
        parsed = parseBingWebRssXml(xml);
      }
    }
    let hits = filterRelevantWebResults(parsed, query);
    if (hits.length === 0 && parsed.length > 0) {
      hits = parsed.slice(0, 6);
    }
    if (!queryHasCjk) {
      const nonCjk = hits.filter(
        (h) => !/[\u4e00-\u9fff\u3040-\u30ff]/.test(`${h.title} ${h.snippet}`)
      );
      if (nonCjk.length > 0) hits = nonCjk;
    }
    return { hits };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'Bing Web Search unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchStackOverflowAnswers(
  query: string
): Promise<{ hits: StackOverflowHit[]; error?: string }> {
  const topic = extractCleanSearchTopic(query);
  const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&accepted=True&site=stackoverflow&q=${encodeURIComponent(
    topic
  )}&pagesize=3&filter=withbody`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-CodeSearch/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { hits: [], error: `StackExchange HTTP ${res.status}` };
    const qJson = (await res.json()) as {
      items?: Array<{ accepted_answer_id?: number }>;
    };
    const answerIds = (qJson.items ?? [])
      .map((i) => i.accepted_answer_id)
      .filter((id): id is number => typeof id === 'number')
      .slice(0, 2);

    const acceptedHtmlMap: Record<number, string> = {};
    if (answerIds.length > 0) {
      try {
        const ansRes = await fetch(
          `https://api.stackexchange.com/2.3/answers/${answerIds.join(';')}?site=stackoverflow&filter=withbody`,
          { headers: { 'User-Agent': 'OMEGAX-CodeSearch/1.0' }, signal: controller.signal }
        );
        if (ansRes.ok) {
          const ansJson = (await ansRes.json()) as {
            items?: Array<{ answer_id?: number; body?: string }>;
          };
          for (const item of ansJson.items ?? []) {
            if (typeof item.answer_id === 'number' && typeof item.body === 'string') {
              acceptedHtmlMap[item.answer_id] = item.body;
            }
          }
        }
      } catch {
        // Fallback to question body excerpts if answer fetch fails
      }
    }

    return { hits: parseStackOverflowResults(qJson, acceptedHtmlMap) };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'StackOverflow unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDictionaryDefinition(
  query: string
): Promise<{ hit: DictionaryHit | null; error?: string }> {
  const word = extractDictionaryCandidate(query);
  if (!word) return { hit: null };
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-Dictionary/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { hit: null };
    const data = (await res.json()) as Array<{
      word?: string;
      phonetic?: string;
      meanings?: Array<{
        partOfSpeech?: string;
        definitions?: Array<{ definition?: string; example?: string }>;
      }>;
    }>;
    const entry = data?.[0];
    const meaning = entry?.meanings?.[0];
    const def = meaning?.definitions?.[0];
    if (!entry?.word || !def?.definition) return { hit: null };
    return {
      hit: {
        word: entry.word,
        phonetic: entry.phonetic,
        partOfSpeech: meaning?.partOfSpeech,
        definition: def.definition,
        example: def.example,
        url: `https://en.wiktionary.org/wiki/${encodeURIComponent(entry.word)}`,
      },
    };
  } catch {
    return { hit: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDuckDuckGoImages(
  query: string
): Promise<{ hits: ImageSearchResult[]; error?: string }> {
  const topic = extractCleanSearchTopic(query);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  const ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  try {
    const landingRes = await fetch(
      `https://duckduckgo.com/?q=${encodeURIComponent(topic)}&iax=images&ia=images`,
      {
        headers: { 'User-Agent': ua, 'Accept-Language': 'en-US,en;q=0.9' },
        signal: controller.signal,
      }
    );
    if (!landingRes.ok) {
      return { hits: [], error: `DuckDuckGo Images landing HTTP ${landingRes.status}` };
    }
    const landingHtml = await landingRes.text();
    const vqdMatch = /vqd=([0-9-]+)|"vqd":"([^"]+)"/i.exec(landingHtml);
    const vqd = vqdMatch?.[1] || vqdMatch?.[2];
    if (!vqd) {
      return { hits: [], error: 'DuckDuckGo Images token unavailable' };
    }

    const apiUrl = `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(
      topic
    )}&vqd=${encodeURIComponent(vqd)}&f=,,,,,&p=1`;
    const apiRes = await fetch(apiUrl, {
      headers: {
        'User-Agent': ua,
        Referer: 'https://duckduckgo.com/',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!apiRes.ok) {
      return { hits: [], error: `DuckDuckGo Images API HTTP ${apiRes.status}` };
    }
    const json = (await apiRes.json()) as unknown;
    return { hits: parseDuckDuckGoImagesJson(json) };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'DuckDuckGo Images unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWikimediaCommonsImages(
  query: string
): Promise<{ hits: ImageSearchResult[]; error?: string }> {
  const topic = extractCleanSearchTopic(query);
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    topic
  )}&gsrlimit=5&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=640&format=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-MediaSearch/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { hits: [], error: `Wikimedia Commons HTTP ${res.status}` };
    const json = (await res.json()) as unknown;
    return { hits: parseWikimediaCommonsJson(json) };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'Wikimedia Commons unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchYouTubeVideos(
  query: string
): Promise<{ hits: VideoSearchResult[]; error?: string }> {
  const topic = extractCleanSearchTopic(query);
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(topic)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: controller.signal,
    });
    if (!res.ok) return { hits: [], error: `YouTube Search HTTP ${res.status}` };
    const html = await res.text();
    return { hits: parseYouTubeSearchHtml(html) };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'YouTube Search unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchArchiveOrgVideos(
  query: string
): Promise<{ hits: VideoSearchResult[]; error?: string }> {
  const topic = extractCleanSearchTopic(query);
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
    `${topic} AND mediatype:movies`
  )}&fl[]=identifier,title,description&rows=3&output=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-MediaSearch/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return { hits: [], error: `Archive.org HTTP ${res.status}` };
    const json = (await res.json()) as unknown;
    return { hits: parseArchiveVideosJson(json) };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'Archive.org unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOpenAlexPapers(
  query: string
): Promise<{ hits: OpenAlexPaperHit[]; error?: string }> {
  const plan = buildCanonicalPublicSearchPlan(query);
  const topic = plan.englishTopic || extractCleanSearchTopic(query);
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(
    topic
  )}&per-page=4&select=title,publication_year,doi,cited_by_count,primary_location`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'OMEGAX-Research/1.0 (mailto:omegax@research.local)' },
      signal: controller.signal,
    });
    if (res.ok) {
      const json = (await res.json()) as unknown;
      const hits = parseOpenAlexWorksJson(json);
      if (hits.length > 0) return { hits };
    }

    // Open-Data Academic Fallback: Crossref API (free, zero API key required)
    const crossrefUrl = `https://api.crossref.org/works?query=${encodeURIComponent(topic)}&rows=4`;
    const crRes = await fetch(crossrefUrl, {
      headers: { 'User-Agent': 'OMEGAX-Research/1.0 (mailto:omegax@research.local)' },
      signal: controller.signal,
    });
    if (!crRes.ok) {
      return { hits: [], error: `OpenAlex HTTP ${res.status} & Crossref HTTP ${crRes.status}` };
    }
    const crJson = (await crRes.json()) as {
      message?: {
        items?: Array<{
          title?: string[];
          URL?: string;
          DOI?: string;
          'is-referenced-by-count'?: number;
          'container-title'?: string[];
          published?: { 'date-parts'?: number[][] };
          created?: { 'date-parts'?: number[][] };
        }>;
      };
    };
    const crItems = crJson.message?.items ?? [];
    const fallbackHits: OpenAlexPaperHit[] = [];
    for (const item of crItems) {
      const title = Array.isArray(item.title) ? decodeXmlEntities(item.title[0] ?? '') : '';
      const rawUrl = item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : '');
      if (!title || !rawUrl || !isSafePublicHttpUrl(rawUrl)) continue;
      const year =
        item.published?.['date-parts']?.[0]?.[0] ??
        item.created?.['date-parts']?.[0]?.[0] ??
        undefined;
      fallbackHits.push({
        title: title.slice(0, 180),
        year: typeof year === 'number' ? year : undefined,
        url: rawUrl,
        venue: Array.isArray(item['container-title']) ? item['container-title'][0] : 'Crossref Open Data',
        citedByCount:
          typeof item['is-referenced-by-count'] === 'number' ? item['is-referenced-by-count'] : undefined,
      });
    }
    if (fallbackHits.length > 0) {
      return { hits: fallbackHits };
    }
    return { hits: [], error: res.ok ? undefined : `OpenAlex HTTP ${res.status}` };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'OpenAlex unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGitHubRepositories(
  query: string
): Promise<{ hits: GitHubRepoHit[]; error?: string }> {
  const topic = extractCleanSearchTopic(query);
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(topic)}&per_page=4`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'OMEGAX-CodeSearch/1.0',
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return { hits: [], error: `GitHub API HTTP ${res.status}` };
    const json = (await res.json()) as unknown;
    return { hits: parseGitHubReposJson(json) };
  } catch (err) {
    return { hits: [], error: err instanceof Error ? err.message : 'GitHub API unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchBraveApiSearch(
  _query: string
): Promise<{ hits: WebSearchResult[]; error?: string; requiresApiKey?: boolean; disabledByZeroApiKeyPolicy?: boolean }> {
  return {
    hits: [],
    requiresApiKey: true,
    disabledByZeroApiKeyPolicy: true,
    error: 'Brave Paid JSON API disabled by Strict Zero-API-Key policy; using direct Brave browser URL & key-free public sources.',
  };
}

export async function fetchSerpApiSearch(
  _query: string
): Promise<{ hits: WebSearchResult[]; error?: string; requiresApiKey?: boolean; disabledByZeroApiKeyPolicy?: boolean }> {
  return {
    hits: [],
    requiresApiKey: true,
    disabledByZeroApiKeyPolicy: true,
    error: 'SerpApi JSON API requires a paid API key and is disabled under Strict Zero-API-Key policy.',
  };
}

export async function fetchGoogleCustomSearch(
  _query: string
): Promise<{ hits: WebSearchResult[]; error?: string; requiresApiKey?: boolean; disabledByZeroApiKeyPolicy?: boolean }> {
  return {
    hits: [],
    requiresApiKey: true,
    disabledByZeroApiKeyPolicy: true,
    error: 'Google Custom Search JSON API disabled under Strict Zero-API-Key policy; using direct Google browser URL & key-free public sources.',
  };
}

export async function fetchAggregatedPublicNewsRss(
  query: string,
  languageCode: 'english' | 'hindi' | 'hinglish' = 'english'
): Promise<{ items: LiveNewsItem[]; searchTopic: string; feedsUsed: string[]; newsPlan?: NewsIntentPlan; error?: string }> {
  const plan = buildCanonicalPublicSearchPlan(query);
  const newsPlan = detectNewsIntent(query, languageCode);
  const topic = plan.isIndianPmQuery || plan.isOfficeHolderQuery ? plan.searchTopic : extractCleanSearchTopic(query);
  const relevanceTokens =
    plan.cityPlaceEntity
      ? CITY_ENTITY_ALIASES[plan.cityPlaceEntity] ?? [plan.cityPlaceEntity]
      : plan.requiredEntities.length > 0
        ? plan.requiredEntities
        : [];

  const feedSpecs: Array<{ id: string; label: string; url: string; filterByTopic: boolean }> = [];
  const seenSpecUrls = new Set<string>();
  const addFeedSpec = (spec: { id: string; label: string; url: string; filterByTopic: boolean }) => {
    if (seenSpecUrls.has(spec.url)) return;
    seenSpecUrls.add(spec.url);
    feedSpecs.push(spec);
  };

  // Integrate rich querySpecs from newsIntelligence (Google News HI/EN-IN + BBC Hindi + PIB + regional boosts)
  if (newsPlan.isNewsQuery && newsPlan.querySpecs.length > 0) {
    for (const qSpec of newsPlan.querySpecs.slice(0, 4)) {
      for (const gq of qSpec.googleNewsQueries.slice(0, 2)) {
        const gUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(gq.q)}&hl=${gq.hl}&gl=${gq.gl}&ceid=${gq.ceid}`;
        addFeedSpec({
          id: 'google_news_rss',
          label: `Google News (${gq.hl === 'hi' ? 'Hindi' : 'India'})`,
          url: gUrl,
          filterByTopic: Boolean(plan.cityPlaceEntity),
        });
      }
      for (const dr of qSpec.directRssFeeds) {
        addFeedSpec({
          id: dr.id,
          label: dr.label,
          url: dr.url,
          filterByTopic: Boolean(plan.cityPlaceEntity || relevanceTokens.length > 0),
        });
      }
    }
  }

  if (
    /\b(india|bharat|delhi|mumbai|rbi|isro|gov|government|pib|ministry|cabinet|policy|scheme|pradhan\s*mantri|prime\s*minister|pm|rajasthan|economy)\b|भारत|अर्थव्यवस्था|सरकार|आरबीआई|राजस्थान/iu.test(
      query
    )
  ) {
    addFeedSpec({
      id: 'pib_india_rss',
      label: 'PIB Gov of India',
      url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3',
      filterByTopic: Boolean(plan.cityPlaceEntity || relevanceTokens.length > 0),
    });
  }
  if (/\b(space|nasa|orbit|rocket|moon|mars|satellite|isro|astronomy|climate|planet|black\s*hole)\b|ब्लैक\s*होल|अंतरिक्ष|नासा|इसरो/iu.test(query)) {
    addFeedSpec({
      id: 'nasa_rss',
      label: 'NASA News',
      url: 'https://www.nasa.gov/rss/dyn/breaking_news.rss',
      filterByTopic: true,
    });
  }
  if (/\b(tech|ai|software|chip|cyber|programming|open source|cloud|developer|startup|linux|google|apple|microsoft)\b/i.test(query)) {
    addFeedSpec({
      id: 'bbc_world_rss',
      label: 'BBC Technology',
      url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
      filterByTopic: true,
    });
    addFeedSpec({
      id: 'hackernews_rss',
      label: 'Hacker News',
      url: 'https://hnrss.org/frontpage',
      filterByTopic: true,
    });
  }

  const requestedSiteCount = extractRequestedWebsiteCount(query);
  const expandMultiPublisherFeeds = requestedSiteCount >= 5 || newsPlan.isNewsQuery;
  if (expandMultiPublisherFeeds && !plan.cityPlaceEntity) {
    const multiSiteFeeds: Array<{ id: string; label: string; url: string; filterByTopic: boolean }> = [
      { id: 'bbc_world_rss', label: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'bbc_business_rss', label: 'BBC Business', url: 'https://feeds.bbci.co.uk/news/business/rss.xml', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'bbc_tech_rss', label: 'BBC Technology', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'bbc_sport_rss', label: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/rss.xml', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'npr_rss', label: 'NPR News', url: 'https://feeds.npr.org/1001/rss.xml', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'guardian_rss', label: 'The Guardian', url: 'https://www.theguardian.com/world/rss', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'aljazeera_rss', label: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'hindu_rss', label: 'The Hindu', url: 'https://www.thehindu.com/news/national/feeder/default.rss', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'indianexpress_rss', label: 'The Indian Express', url: 'https://indianexpress.com/feed/', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'toi_rss', label: 'Times of India', url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms', filterByTopic: Boolean(relevanceTokens.length > 0) },
      { id: 'hackernews_rss', label: 'Hacker News', url: 'https://hnrss.org/frontpage', filterByTopic: true },
    ];
    if (languageCode === 'hindi' || /[\u0900-\u097f]/.test(query)) {
      multiSiteFeeds.unshift({
        id: 'bbc_hindi_rss',
        label: 'BBC Hindi',
        url: 'https://feeds.bbci.co.uk/hindi/rss.xml',
        filterByTopic: Boolean(relevanceTokens.length > 0),
      });
    }
    for (const mf of multiSiteFeeds) {
      addFeedSpec(mf);
    }
  } else if (!plan.cityPlaceEntity && feedSpecs.length < 4) {
    if (languageCode === 'hindi' || /[\u0900-\u097f]/.test(query)) {
      addFeedSpec({
        id: 'bbc_world_rss',
        label: 'BBC Hindi',
        url: 'https://feeds.bbci.co.uk/hindi/rss.xml',
        filterByTopic: Boolean(relevanceTokens.length > 0),
      });
    }
    addFeedSpec({
      id: 'bbc_world_rss',
      label: 'BBC World',
      url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
      filterByTopic: Boolean(relevanceTokens.length > 0),
    });
  }

  const maxFeedsToFetch = requestedSiteCount >= 6 ? Math.min(12, Math.max(10, requestedSiteCount)) : 8;

  const [googleRes, ...extraFeeds] = await Promise.all([
    fetchLiveNewsRss(query, languageCode),
    ...feedSpecs.slice(0, maxFeedsToFetch).map(async (spec) => {
      const parsedHost = new URL(spec.url).hostname;
      const slot = await publicSourceMonitor.waitForHostSlot(parsedHost, 500, 1000);
      if (!slot) {
        publicSourceMonitor.recordOutcome(spec.id, { ok: false, status: 'throttled', error: 'Host throttled' });
        return { label: spec.label, items: [] as LiveNewsItem[] };
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(spec.url, {
          headers: { 'User-Agent': 'OMEGAX-PublicRSS/1.0' },
          signal: controller.signal,
        });
        if (!res.ok) {
          publicSourceMonitor.recordOutcome(spec.id, { ok: false, error: `HTTP ${res.status}` });
          return { label: spec.label, items: [] as LiveNewsItem[] };
        }
        const xml = await res.text();
        const isGoogle = spec.url.includes('news.google.com/rss');
        const parsedRaw = isGoogle
          ? parseGoogleNewsRssXml(xml)
          : parsePublicFeedXml(
              xml,
              spec.label,
              spec.filterByTopic ? relevanceTokens : []
            );
        const items = filterRelevantNewsItems(parsedRaw, query);
        publicSourceMonitor.recordOutcome(spec.id, {
          ok: true,
          freshnessLabel: items[0]?.freshness || 'checked',
        });
        return { label: spec.label, items };
      } catch (err) {
        publicSourceMonitor.recordOutcome(spec.id, {
          ok: false,
          error: err instanceof Error ? err.message : 'Feed unavailable',
        });
        return { label: spec.label, items: [] as LiveNewsItem[] };
      } finally {
        clearTimeout(timer);
      }
    }),
  ]);

  if (googleRes.items.length > 0) {
    publicSourceMonitor.recordOutcome('google_news_rss', {
      ok: true,
      freshnessLabel: googleRes.items[0]?.freshness,
    });
  } else if (googleRes.error) {
    publicSourceMonitor.recordOutcome('google_news_rss', { ok: false, error: googleRes.error });
  }

  const combined: LiveNewsItem[] = [];
  const seenUrls = new Set<string>();
  const feedsUsed: string[] = [];
  if (googleRes.items.length > 0) feedsUsed.push('Google News RSS');

  for (const item of googleRes.items) {
    if (!seenUrls.has(item.url)) {
      seenUrls.add(item.url);
      combined.push(item);
    }
  }
  for (const extra of extraFeeds) {
    if (extra.items.length > 0 && !feedsUsed.includes(extra.label)) {
      feedsUsed.push(extra.label);
    }
    for (const item of extra.items) {
      if (!seenUrls.has(item.url)) {
        seenUrls.add(item.url);
        combined.push(item);
      }
    }
  }

  const filteredCombined = filterRelevantNewsItems(combined, query);
  const corroborated = groupCorroboratedNews(filteredCombined)
    .sort((a, b) => (a.ageHours ?? 99999) - (b.ageHours ?? 99999))
    .slice(0, 16);
  if (corroborated.length > 0) {
    publicSourceMonitor.recordQuotaStat({ rssItems: corroborated.length });
  }
  return {
    items: corroborated,
    searchTopic: googleRes.searchTopic || topic,
    feedsUsed,
    newsPlan: newsPlan.isNewsQuery ? newsPlan : undefined,
    error: googleRes.error,
  };
}

export type GatheredWebContextResult = CachedWebContext['value'];
const inFlightWebRequests = new Map<string, Promise<GatheredWebContextResult>>();

function isCachedWebContextRelevant(cached: GatheredWebContextResult, query: string): boolean {
  const plan = buildCanonicalPublicSearchPlan(query);
  const haystack = [
    cached.contextText,
    ...cached.sources.map((s) => `${s.title} ${s.url}`),
  ]
    .join(' ')
    .toLowerCase();
  if (JUNK_SEARCH_RESULT_REGEX.test(haystack)) return false;
  if (plan.cityPlaceEntity) {
    const cityVariants = CITY_ENTITY_ALIASES[plan.cityPlaceEntity] ?? [plan.cityPlaceEntity];
    if (cached.newsItems.length === 0 && cached.webHits.length === 0) return true;
    return cityVariants.some((tok) => matchesEntityToken(haystack, tok));
  }
  if (plan.isIndianPmQuery) {
    return (
      haystack.includes('prime minister') ||
      haystack.includes('pradhan mantri') ||
      haystack.includes('narendra modi') ||
      haystack.includes('pmindia.gov.in')
    );
  }
  return true;
}

export async function fetchWeatherContextKeyFree(
  weatherIntent: WeatherQueryIntent,
  rawQuery: string,
  onProgress?: (phase: string) => void
): Promise<WeatherReportData> {
  if (!weatherIntent.location) {
    return {
      missingLocation: true,
      sources: [],
      error: 'No city or region was specified for the live weather forecast.',
    };
  }

  const loc = weatherIntent.location.trim();
  const sources: GroundingSource[] = [];
  const secondaryObservations: Array<{ source: string; summary: string; url: string }> = [];
  onProgress?.(getActivityMessage('checking_weather'));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      loc
    )}&count=1&language=en&format=json`;
    const geoRes = await fetch(geoUrl, {
      headers: { 'User-Agent': 'OMEGAX-Weather/1.0' },
      signal: controller.signal,
    });
    if (!geoRes.ok) {
      throw new Error(`Weather geocoding HTTP ${geoRes.status}`);
    }
    const geoJson = (await geoRes.json()) as {
      results?: Array<{
        name: string;
        country?: string;
        admin1?: string;
        latitude: number;
        longitude: number;
        timezone?: string;
      }>;
    };
    const place = geoJson.results?.[0];
    if (!place) {
      return {
        missingLocation: false,
        sources: [],
        error: `Could not resolve coordinates for "${loc}". Please check the city name.`,
      };
    }

    onProgress?.(getActivityMessage('searching_weather_sources'));
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`;

    const [forecastRes, wttrRes, ddgWeatherRes, bingWeatherRes] = await Promise.allSettled([
      fetch(forecastUrl, { headers: { 'User-Agent': 'OMEGAX-Weather/1.0' }, signal: controller.signal }),
      fetch(`https://wttr.in/${encodeURIComponent(place.name)}?format=j1`, {
        headers: { 'User-Agent': 'OMEGAX-Weather/1.0' },
        signal: controller.signal,
      }),
      weatherIntent.requestedMultiSite
        ? fetchDuckDuckGoWebSearch(`${place.name} weather forecast today`, 'english')
        : Promise.resolve({ hits: [] as WebSearchResult[] }),
      weatherIntent.requestedMultiSite
        ? fetchBingWebSearch(`${place.name} today weather temperature`, 'english')
        : Promise.resolve({ hits: [] as WebSearchResult[] }),
    ]);

    if (forecastRes.status !== 'fulfilled' || !forecastRes.value.ok) {
      throw new Error('Open-Meteo weather forecast unavailable.');
    }

    onProgress?.(getActivityMessage('comparing_forecasts'));
    const forecast = (await forecastRes.value.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        relative_humidity_2m?: number;
        apparent_temperature?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
      daily?: {
        time?: string[];
        weather_code?: number[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
      };
    };

    const resolvedLocation = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
    const openMeteoPageUrl = `https://open-meteo.com/`;
    sources.push({
      title: `Open-Meteo Live Weather Forecast — ${place.name}`,
      url: openMeteoPageUrl,
      publisher: 'Open-Meteo',
      domain: 'open-meteo.com',
      publishedAt: forecast.current?.time,
    });

    if (wttrRes.status === 'fulfilled' && wttrRes.value.ok) {
      try {
        const wJson = (await wttrRes.value.json()) as {
          current_condition?: Array<{
            temp_C?: string;
            FeelsLikeC?: string;
            humidity?: string;
            windspeedKmph?: string;
            weatherDesc?: Array<{ value?: string }>;
          }>;
        };
        const cc = wJson.current_condition?.[0];
        if (cc?.temp_C) {
          const wttrSummary = `${cc.temp_C}°C (feels like ${cc.FeelsLikeC ?? cc.temp_C}°C), ${cc.weatherDesc?.[0]?.value ?? 'observed'}, humidity ${cc.humidity ?? '--'}%, wind ${cc.windspeedKmph ?? '--'} km/h`;
          secondaryObservations.push({
            source: 'wttr.in',
            summary: wttrSummary,
            url: `https://wttr.in/${encodeURIComponent(place.name)}`,
          });
          sources.push({
            title: `wttr.in Weather Station — ${place.name}`,
            url: `https://wttr.in/${encodeURIComponent(place.name)}`,
            publisher: 'wttr.in',
            domain: 'wttr.in',
            publishedAt: forecast.current?.time,
          });
        }
      } catch {
        // Optional secondary source failed gracefully
      }
    }

    const webWeatherHits: WebSearchResult[] = [];
    if (ddgWeatherRes.status === 'fulfilled') webWeatherHits.push(...ddgWeatherRes.value.hits);
    if (bingWeatherRes.status === 'fulfilled') webWeatherHits.push(...bingWeatherRes.value.hits);

    const seenDomains = new Set<string>(['open-meteo.com', 'wttr.in']);
    for (const hit of webWeatherHits) {
      if (!hit.url) continue;
      let domain = '';
      try {
        domain = new URL(hit.url).hostname.replace(/^www\./i, '');
      } catch {
        domain = '';
      }
      if (!domain || seenDomains.has(domain)) continue;
      seenDomains.add(domain);
      secondaryObservations.push({
        source: domain,
        summary: hit.snippet || hit.title,
        url: hit.url,
      });
      sources.push({
        title: hit.title,
        url: hit.url,
        publisher: domain,
        domain,
        publishedAt: hit.pubDate,
        snippet: hit.snippet,
      });
      if (secondaryObservations.length >= 10) break;
    }

    const dailyForecast = (forecast.daily?.time ?? []).map((date, idx) => ({
      date,
      condition: wmoWeatherCodeToText(forecast.daily?.weather_code?.[idx]),
      tempMaxC: Number(forecast.daily?.temperature_2m_max?.[idx] ?? 0),
      tempMinC: Number(forecast.daily?.temperature_2m_min?.[idx] ?? 0),
      precipProbPct: forecast.daily?.precipitation_probability_max?.[idx],
    }));

    return {
      resolvedLocation,
      country: place.country,
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: place.timezone,
      temperatureC: forecast.current?.temperature_2m,
      feelsLikeC: forecast.current?.apparent_temperature,
      humidityPct: forecast.current?.relative_humidity_2m,
      windKmh: forecast.current?.wind_speed_10m,
      condition: wmoWeatherCodeToText(forecast.current?.weather_code),
      observedAt: forecast.current?.time,
      dailyForecast,
      secondaryObservations,
      sources: enrichGroundingSources(sources),
    };
  } catch (err) {
    return {
      sources,
      error: err instanceof Error ? err.message : `Weather retrieval failed for "${rawQuery}"`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function gatherPreInferenceWebContext(params: {
  query: string;
  language: LanguageAnalysis;
  bypassCache?: boolean;
  forceDeepResearch?: boolean;
  onProgress?: (phase: string) => void;
}): Promise<GatheredWebContextResult> {
  const { exactKey, canonicalTopicKey } = normalizeResearchCacheKey(
    params.query,
    params.language.language
  );
  publicSourceMonitor.recordQuotaStat({ queryIncrement: 1 });

  if (!params.bypassCache) {
    const exactCached = webContextCache.get(exactKey);
    if (
      exactCached &&
      exactCached.expiresAt > Date.now() &&
      isCachedWebContextRelevant(exactCached.value, params.query)
    ) {
      publicSourceMonitor.recordQuotaStat({ cacheHit: true });
      const cacheNotice = `[CACHED SNAPSHOT NOTICE: Data below is reused from temporary cache fetched at ${exactCached.value.fetchedAt} — NOT a fresh live network fetch at this exact moment. Mention the cached timestamp honestly and never pretend it was just fetched live.]`;
      return {
        ...exactCached.value,
        cacheReused: true,
        contextText: exactCached.value.contextText
          ? `${cacheNotice}\n\n${exactCached.value.contextText}`
          : cacheNotice,
      };
    }
    const aliasKey = canonicalTopicToCacheKey.get(canonicalTopicKey);
    if (aliasKey) {
      const semanticCached = webContextCache.get(aliasKey);
      if (
        semanticCached &&
        semanticCached.expiresAt > Date.now() &&
        isCachedWebContextRelevant(semanticCached.value, params.query)
      ) {
        publicSourceMonitor.recordQuotaStat({ cacheHit: true, duplicateAvoided: true });
        const cacheNotice = `[CACHED SNAPSHOT NOTICE: Data below is reused from temporary cache fetched at ${semanticCached.value.fetchedAt} — NOT a fresh live network fetch at this exact moment. Mention the cached timestamp honestly and never pretend it was just fetched live.]`;
        return {
          ...semanticCached.value,
          cacheReused: true,
          contextText: semanticCached.value.contextText
            ? `${cacheNotice}\n\n${semanticCached.value.contextText}`
            : cacheNotice,
        };
      }
    }
    const pending = inFlightWebRequests.get(canonicalTopicKey) ?? inFlightWebRequests.get(exactKey);
    if (pending) {
      publicSourceMonitor.recordQuotaStat({ duplicateAvoided: true });
      return pending;
    }
  }

  const runPromise = (async (): Promise<GatheredWebContextResult> => {
    const weatherIntent = detectWeatherIntent(params.query);
    if (weatherIntent.isWeatherQuery) {
      params.onProgress?.(getActivityMessage('checking_weather'));
      const weatherReport = await fetchWeatherContextKeyFree(weatherIntent, params.query, params.onProgress);
      const fetchedAt = new Date().toISOString();
      const blocks: string[] = [];
      if (weatherReport.missingLocation) {
        blocks.push(
          'Weather Location Required: The user asked for today’s weather without specifying a city or region. Ask clearly which city or location they want checked (never fabricate temperatures or forecasts).'
        );
      } else if (weatherReport.error) {
        blocks.push(`Live Weather Notice: ${weatherReport.error}`);
      } else {
        blocks.push(
          [
            `Live Weather Report for ${weatherReport.resolvedLocation} (Observed: ${weatherReport.observedAt || fetchedAt}):`,
            `- Condition: ${weatherReport.condition}`,
            `- Temperature: ${weatherReport.temperatureC}°C (Feels like ${weatherReport.feelsLikeC}°C)`,
            `- Humidity: ${weatherReport.humidityPct}% · Wind: ${weatherReport.windKmh} km/h`,
            weatherReport.dailyForecast && weatherReport.dailyForecast.length > 0
              ? `Upcoming Outlook:\n${weatherReport.dailyForecast
                  .map(
                    (d) =>
                      `- ${d.date}: ${d.condition}, Low ${d.tempMinC}°C / High ${d.tempMaxC}°C${typeof d.precipProbPct === 'number' ? `, Precip chance ${d.precipProbPct}%` : ''}`
                  )
                  .join('\n')}`
              : '',
            weatherReport.secondaryObservations && weatherReport.secondaryObservations.length > 0
              ? `Cross-Checked Weather Sources (${weatherReport.secondaryObservations.length + 1} checked):\n${weatherReport.secondaryObservations
                  .map((o) => `- ${o.source}: ${o.summary}`)
                  .join('\n')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')
        );
      }

      return {
        contextText: blocks.join('\n\n'),
        sources: weatherReport.sources,
        images: [],
        videos: [],
        newsItems: [],
        weatherReport,
        wikiHits: [],
        wikidataHits: [],
        worldBankHits: [],
        archiveReportHits: [],
        publicPages: [],
        webHits: [],
        searxngHits: [],
        arxivHits: [],
        openAlexHits: [],
        githubHits: [],
        stackHits: [],
        dictionaryHit: null,
        ddgHit: null,
        temporalType: 'current_news',
        researchDepth: 'brief',
        connectorsUsed: ['Open-Meteo Weather API'],
        fetchedAt,
        cacheReused: false,
      };
    }

    const classification = classifyResearchNeedAndDepth(params.query, { searchFirst: true });
    const researchDepth: ResearchDepth = params.forceDeepResearch ? 'complex_multi_step' : classification.depth;
    const temporalType =
      researchDepth === 'current_news' ? 'current_news' : classifyTemporalIntent(params.query);
    const searchPlan = buildCanonicalPublicSearchPlan(params.query);
    const connectors = getConfiguredSearchConnectorsStatus();
    const useArxiv = shouldFetchAcademicArxiv(params.query);
    const useStack = shouldFetchStackOverflow(params.query);
    const useGitHub = shouldFetchGitHubRepos(params.query);
    const useWorldBank = shouldFetchWorldBankOpenData(params.query);
    const useArchiveReports = shouldFetchArchiveReports(params.query);
    const explicitUrls = Array.from(
      new Set([...extractSafeUrlsFromQuery(params.query), ...searchPlan.officialUrls])
    ).slice(0, 3);
    const dictCandidate = extractDictionaryCandidate(params.query);
    const fetchImages = isExplicitImageDiscoveryRequest(params.query);
    const fetchVideos = isExplicitVideoDiscoveryRequest(params.query);
    const allowKnowledgeEncyclopedia =
      researchDepth === 'scientific' ||
      researchDepth === 'detailed' ||
      researchDepth === 'complex_multi_step' ||
      temporalType === 'historical' ||
      temporalType === 'general' ||
      temporalType === 'future_outlook' ||
      searchPlan.isOfficeHolderQuery;
    const runMultiEngineWeb =
      researchDepth === 'scientific' ||
      researchDepth === 'detailed' ||
      researchDepth === 'complex_multi_step';

    if (params.forceDeepResearch) {
      params.onProgress?.(getActivityMessage('researching_sources'));
    } else if (runMultiEngineWeb || extractRequestedWebsiteCount(params.query) >= 3 || temporalType === 'current_news') {
      params.onProgress?.(getActivityMessage('searching_multiple_sites'));
    } else {
      params.onProgress?.(getActivityMessage('searching_web'));
    }

    const [
      newsRes,
      wikiRes,
      wikidataRes,
      worldBankRes,
      archiveReportsRes,
      publicPagesRes,
      webRes,
      searxngRes,
      ddgRes,
      arxivRes,
      openAlexRes,
      stackRes,
      githubRes,
      dictRes,
      ddgImgRes,
      commonsImgRes,
      ytVidRes,
      archiveVidRes,
    ] = await Promise.all([
      temporalType === 'current_news' || temporalType === 'future_outlook' || researchDepth === 'detailed'
        ? fetchAggregatedPublicNewsRss(
            researchDepth === 'detailed' && classification.isEconomicQuery
              ? `${classification.economicCountryLabel} economy RBI inflation GDP news`
              : params.query,
            params.language.language
          )
        : Promise.resolve({
            items: [] as LiveNewsItem[],
            searchTopic: params.query,
            feedsUsed: [] as string[],
            newsPlan: undefined as NewsIntentPlan | undefined,
          }),
      allowKnowledgeEncyclopedia
        ? fetchWikipediaKnowledge(
            classification.anchoredTopic || params.query,
            params.language.language
          ).then((r) => {
            publicSourceMonitor.recordOutcome('wikipedia', {
              ok: !r.error,
              error: r.error,
            });
            return r;
          })
        : Promise.resolve({ hits: [] as WikipediaHit[] }),
      allowKnowledgeEncyclopedia
        ? fetchWikidataFacts(searchPlan.englishTopic || searchPlan.searchTopic)
        : Promise.resolve({ hits: [] as WikidataHit[] }),
      useWorldBank
        ? fetchWorldBankOpenData(params.query)
        : Promise.resolve({ hits: [] as WorldBankDatum[] }),
      useArchiveReports
        ? fetchArchiveOrgPublicReports(params.query)
        : Promise.resolve({ hits: [] as ArchiveReportHit[] }),
      explicitUrls.length > 0
        ? Promise.all(explicitUrls.map((u) => fetchPublicWebpageOrReport(u)))
        : Promise.resolve([] as PublicPageReadResult[]),
      (async () => {
        if (runMultiEngineWeb) {
          const secondarySubQuery = classification.subQueries[1];
          const [ddgWeb, bingWeb, extraSubWeb] = await Promise.all([
            fetchDuckDuckGoWebSearch(params.query, params.language.language),
            fetchBingWebSearch(params.query, params.language.language),
            researchDepth === 'complex_multi_step' && secondarySubQuery
              ? fetchBingWebSearch(secondarySubQuery, 'english')
              : Promise.resolve({ hits: [] as WebSearchResult[] }),
          ]);
          publicSourceMonitor.recordOutcome('duckduckgo_web', {
            ok: !ddgWeb.error,
            status: ddgWeb.error?.includes('429') ? 'throttled' : undefined,
            error: ddgWeb.error,
          });
          publicSourceMonitor.recordOutcome('bing_web_rss', {
            ok: !bingWeb.error,
            status: bingWeb.error?.includes('429') ? 'throttled' : undefined,
            error: bingWeb.error,
          });
          const merged: WebSearchResult[] = [];
          const seenWebUrls = new Set<string>();
          for (const hit of [...ddgWeb.hits, ...bingWeb.hits, ...extraSubWeb.hits]) {
            if (!seenWebUrls.has(hit.url)) {
              seenWebUrls.add(hit.url);
              merged.push(hit);
            }
          }
          return {
            hits: merged,
            error: merged.length === 0 ? ddgWeb.error || bingWeb.error : undefined,
          };
        }

        const ddgWeb = await fetchDuckDuckGoWebSearch(params.query, params.language.language);
        publicSourceMonitor.recordOutcome('duckduckgo_web', {
          ok: !ddgWeb.error,
          status: ddgWeb.error?.includes('429') ? 'throttled' : undefined,
          error: ddgWeb.error,
        });
        if (ddgWeb.hits.length > 0) return ddgWeb;
        const bingWeb = await fetchBingWebSearch(params.query, params.language.language);
        publicSourceMonitor.recordOutcome('bing_web_rss', {
          ok: !bingWeb.error,
          status: bingWeb.error?.includes('429') ? 'throttled' : undefined,
          error: bingWeb.error,
        });
        return bingWeb;
      })(),
      connectors.searxngConfigured
        ? fetchSearxngSearch(classification.englishQuery || params.query)
        : Promise.resolve({ hits: [] as SearxngHit[] }),
      allowKnowledgeEncyclopedia
        ? fetchDuckDuckGoInstant(searchPlan.englishTopic || searchPlan.searchTopic)
        : Promise.resolve({ hit: null as DuckDuckGoHit | null }),
      useArxiv
        ? fetchArxivPapers(classification.anchoredTopic || params.query).then((r) => {
            publicSourceMonitor.recordOutcome('arxiv_atom', { ok: !r.error, error: r.error });
            return r;
          })
        : Promise.resolve({ hits: [] as ArxivHit[] }),
      useArxiv
        ? fetchOpenAlexPapers(classification.anchoredTopic || params.query).then((r) => {
            publicSourceMonitor.recordOutcome('openalex', { ok: !r.error, error: r.error });
            return r;
          })
        : Promise.resolve({ hits: [] as OpenAlexPaperHit[] }),
      useStack
        ? fetchStackOverflowAnswers(params.query).then((r) => {
            publicSourceMonitor.recordOutcome('stackexchange', { ok: !r.error, error: r.error });
            return r;
          })
        : Promise.resolve({ hits: [] as StackOverflowHit[] }),
      useGitHub
        ? fetchGitHubRepositories(params.query).then((r) => {
            publicSourceMonitor.recordOutcome('github_public', { ok: !r.error, error: r.error });
            return r;
          })
        : Promise.resolve({ hits: [] as GitHubRepoHit[] }),
      dictCandidate
        ? fetchDictionaryDefinition(params.query)
        : Promise.resolve({ hit: null as DictionaryHit | null }),
      fetchImages
        ? fetchDuckDuckGoImages(params.query)
        : Promise.resolve({ hits: [] as ImageSearchResult[] }),
      fetchImages
        ? fetchWikimediaCommonsImages(params.query).then((r) => {
            publicSourceMonitor.recordOutcome('wikimedia_commons', { ok: !r.error, error: r.error });
            return r;
          })
        : Promise.resolve({ hits: [] as ImageSearchResult[] }),
      fetchVideos
        ? fetchYouTubeVideos(params.query)
        : Promise.resolve({ hits: [] as VideoSearchResult[] }),
      fetchVideos
        ? fetchArchiveOrgVideos(params.query)
        : Promise.resolve({ hits: [] as VideoSearchResult[] }),
    ]);

    params.onProgress?.(
      params.forceDeepResearch
        ? getActivityMessage('analyzing_research')
        : getActivityMessage('reviewing_recent_info')
    );

    // Selective public webpage inspection for deeper research without violating robots.txt
    const allPublicPages: PublicPageReadResult[] = [...publicPagesRes];
    if (
      explicitUrls.length === 0 &&
      (researchDepth === 'detailed' || researchDepth === 'complex_multi_step' || researchDepth === 'scientific')
    ) {
      const seenPageUrls = new Set<string>(wikiRes.hits.map((w) => w.url));
      const candidateUrls: string[] = [];
      for (const hit of [...webRes.hits, ...searxngRes.hits]) {
        if (
          hit.url &&
          isSafePublicHttpUrl(hit.url) &&
          !seenPageUrls.has(hit.url) &&
          !/youtube\.com|youtu\.be|facebook\.com|instagram\.com|x\.com|twitter\.com|linkedin\.com/i.test(hit.url)
        ) {
          seenPageUrls.add(hit.url);
          candidateUrls.push(hit.url);
        }
        if (candidateUrls.length >= 4) break;
      }
      if (candidateUrls.length > 0) {
        const settledPages = await Promise.allSettled(
          candidateUrls.map((u) => fetchPublicWebpageOrReport(u))
        );
        for (const item of settledPages) {
          if (item.status === 'fulfilled' && item.value?.ok && item.value.excerpt) {
            allPublicPages.push(item.value);
          }
        }
      }
    }

    const fetchedAt = new Date().toISOString();
    const sources: GroundingSource[] = [];
    const blocks: string[] = [];
    const connectorsUsed: string[] = [];
    const evidenceRecords: EvidenceRecordInput[] = [];

    if (allPublicPages.length > 0) {
      for (const page of allPublicPages) {
        if (page.ok && page.excerpt) {
          connectorsUsed.push(`Public ${page.contentKind.toUpperCase()} Reader`);
          blocks.push(
            `Direct Public ${page.contentKind.toUpperCase()} Report (${page.title || page.url}${page.publishedAt ? ` · ${page.publishedAt}` : ''}):\n${page.excerpt}\nSource: ${page.url}`
          );
          sources.push({ title: page.title || page.url, url: page.url });
          evidenceRecords.push({
            title: page.title || page.url,
            url: page.url,
            snippet: page.excerpt.slice(0, 320),
            publishedIso: page.publishedAt,
            kind: 'official_report',
          });
        } else if (page.error) {
          blocks.push(
            `Public URL Access Notice (${page.url}): ${page.error}`
          );
        }
      }
    }

    if (worldBankRes.hits.length > 0) {
      connectorsUsed.push('World Bank Open Data');
      const byIndicator = new Map<string, WorldBankDatum[]>();
      for (const d of worldBankRes.hits) {
        const arr = byIndicator.get(d.indicatorId) ?? [];
        arr.push(d);
        byIndicator.set(d.indicatorId, arr);
      }
      const indicatorBlocks: string[] = [];
      for (const [, rows] of byIndicator) {
        const first = rows[0];
        indicatorBlocks.push(
          `Official World Bank Open Dataset (${first.country} — ${first.indicatorName}):\n${rows
            .map((d) => `- **${d.year}**: ${d.valueFormatted}`)
            .join('\n')}\nSource: ${first.url}`
        );
        sources.push({
          title: `${first.country} ${first.indicatorName} — World Bank`,
          url: first.url,
        });
        evidenceRecords.push({
          title: `${first.country} ${first.indicatorName}`,
          url: first.url,
          snippet: rows.map((r) => `${r.year}: ${r.valueFormatted}`).join(', '),
          publishedIso: first.year,
          kind: 'dataset',
        });
      }
      blocks.push(...indicatorBlocks);
    }

    if (archiveReportsRes.hits.length > 0) {
      connectorsUsed.push('Internet Archive Public Reports');
      blocks.push(
        `Internet Archive Public Texts & Reports:\n${archiveReportsRes.hits
          .map(
            (r) =>
              `- **${r.title}**${r.year ? ` (${r.year})` : ''}${r.creator ? ` by ${r.creator}` : ''}: ${r.snippet || 'Public text archive'} | ${r.url}`
          )
          .join('\n')}`
      );
      for (const r of archiveReportsRes.hits) {
        sources.push({ title: `${r.title} — Internet Archive`, url: r.url });
      }
    }

    if (newsRes.items.length > 0) {
      for (const feedName of newsRes.feedsUsed) {
        if (!connectorsUsed.includes(feedName)) connectorsUsed.push(feedName);
      }
      if (newsRes.feedsUsed.length === 0) connectorsUsed.push('Public RSS Feeds');
      const currentItems = newsRes.items.filter(
        (i) => !i.speculative && (i.freshness === 'today' || i.freshness === 'this_week')
      );
      const speculativeItems = newsRes.items.filter((i) => i.speculative);
      const olderItems = newsRes.items.filter(
        (i) => !i.speculative && (i.freshness === 'older' || i.freshness === 'unknown')
      );
      const formatLine = (i: LiveNewsItem) =>
        `- [${i.freshness.toUpperCase()}] ${i.title} — ${i.source} (${i.pubDate}${i.corroboratedBy && i.corroboratedBy > 1 ? `, corroborated by ${i.corroboratedBy} sources` : ''}) | ${i.url}`;

      if (currentItems.length > 0) {
        blocks.push(
          `Live Verified Recent News (Checked ${fetchedAt.slice(0, 10)} — ALWAYS separate Published Date from Event Date):\n${currentItems.slice(0, 7).map(formatLine).join('\n')}`
        );
      }
      if (speculativeItems.length > 0) {
        blocks.push(
          `Forecast / Commentary / Unconfirmed Items:\n${speculativeItems.slice(0, 3).map(formatLine).join('\n')}`
        );
      }
      if (olderItems.length > 0) {
        blocks.push(
          `Older Archived News (CRITICAL: Published >7 days ago — NEVER present as today's news; explicitly cite Published Date):\n${olderItems.slice(0, 3).map(formatLine).join('\n')}`
        );
      }
      for (const item of newsRes.items.slice(0, 12)) {
        sources.push({
          title: item.title,
          url: item.url,
          publisher: item.source,
          publishedAt: item.pubDate || item.publishedIso,
          snippet: item.snippet,
        });
        evidenceRecords.push({
          title: item.title,
          url: item.url,
          snippet: item.snippet,
          sourceName: item.source,
          publishedIso: item.publishedIso,
          freshness: item.freshness,
          kind: 'news',
        });
      }
    }

    if (dictRes.hit) {
      connectorsUsed.push('Dictionary');
      blocks.push(
        `Dictionary Definition (${dictRes.hit.word}${dictRes.hit.partOfSpeech ? ` · ${dictRes.hit.partOfSpeech}` : ''}): ${dictRes.hit.definition}`
      );
      sources.push({ title: `${dictRes.hit.word} — Wiktionary`, url: dictRes.hit.url });
      evidenceRecords.push({
        title: dictRes.hit.word,
        url: dictRes.hit.url,
        snippet: dictRes.hit.definition,
        kind: 'encyclopedia',
      });
    }

    if (stackRes.hits.length > 0) {
      connectorsUsed.push('StackOverflow');
      blocks.push(
        `StackOverflow Engineering Q&A:\n${stackRes.hits
          .map(
            (s) =>
              `- **${s.title}** (score ${s.score}${s.isAnswered ? ', accepted answer' : ''}): ${(s.answerExcerpt ?? '').slice(0, 360)} | ${s.url}`
          )
          .join('\n')}`
      );
      for (const s of stackRes.hits) {
        sources.push({ title: `${s.title} — StackOverflow`, url: s.url });
        evidenceRecords.push({ title: s.title, url: s.url, snippet: s.answerExcerpt, kind: 'web' });
      }
    }

    if (webRes.hits.length > 0) {
      for (const hit of webRes.hits) {
        if (!connectorsUsed.includes(hit.engine)) connectorsUsed.push(hit.engine);
      }
      blocks.push(
        `Live Public Web Search Results (${Array.from(new Set(webRes.hits.map((h) => h.engine))).join(' + ')}):\n${webRes.hits
          .slice(0, 8)
          .map((h) => `- **${h.title}**: ${h.snippet} | ${h.url}`)
          .join('\n')}`
      );
      for (const hit of webRes.hits.slice(0, 8)) {
        sources.push({ title: hit.title, url: hit.url });
        evidenceRecords.push({
          title: hit.title,
          url: hit.url,
          snippet: hit.snippet,
          publishedIso: hit.pubDate,
          kind: 'web',
        });
      }
    }

    if (searxngRes.hits.length > 0) {
      connectorsUsed.push('SearXNG');
      blocks.push(
        `SearXNG Multi-Engine Search Findings:\n${searxngRes.hits
          .slice(0, 7)
          .map(
            (h) =>
              `- **${h.title}**${h.publishedDate ? ` (${h.publishedDate})` : ''}: ${h.snippet} | ${h.url}`
          )
          .join('\n')}`
      );
      for (const hit of searxngRes.hits.slice(0, 7)) {
        sources.push({ title: hit.title, url: hit.url });
        evidenceRecords.push({
          title: hit.title,
          url: hit.url,
          snippet: hit.snippet,
          publishedIso: hit.publishedDate,
          kind: 'web',
        });
      }
    }

    if (arxivRes.hits.length > 0) {
      connectorsUsed.push('arXiv');
      blocks.push(
        `arXiv Preprint Research References:\n${arxivRes.hits
          .map(
            (p) =>
              `- **${p.title}** (${p.publishedIso?.slice(0, 10) ?? 'Date n/a'}): ${p.summary} | ${p.url}`
          )
          .join('\n')}`
      );
      for (const p of arxivRes.hits) {
        sources.push({ title: `${p.title} — arXiv`, url: p.url });
        evidenceRecords.push({
          title: p.title,
          url: p.url,
          snippet: p.summary,
          publishedIso: p.publishedIso,
          kind: 'academic',
        });
      }
    }

    if (openAlexRes.hits.length > 0) {
      connectorsUsed.push('OpenAlex');
      blocks.push(
        `OpenAlex Peer-Reviewed Academic Literature:\n${openAlexRes.hits
          .map(
            (p) =>
              `- **${p.title}** (${p.year ?? 'Year n/a'}${p.venue ? `, ${p.venue}` : ''}${typeof p.citedByCount === 'number' ? `, ${p.citedByCount} citations` : ''}) | ${p.url}`
          )
          .join('\n')}`
      );
      for (const p of openAlexRes.hits) {
        sources.push({ title: `${p.title} — OpenAlex`, url: p.url });
        evidenceRecords.push({
          title: p.title,
          url: p.url,
          publishedIso: p.year ? String(p.year) : undefined,
          kind: 'academic',
        });
      }
    }

    if (githubRes.hits.length > 0) {
      connectorsUsed.push('GitHub');
      blocks.push(
        `Open-Source Repositories (GitHub):\n${githubRes.hits
          .map(
            (r) =>
              `- **${r.fullName}** (${r.stars}★${r.language ? `, ${r.language}` : ''}): ${r.description || 'Repository'} | ${r.url}`
          )
          .join('\n')}`
      );
      for (const r of githubRes.hits) {
        sources.push({ title: `${r.fullName} — GitHub`, url: r.url });
        evidenceRecords.push({ title: r.fullName, url: r.url, snippet: r.description, kind: 'web' });
      }
    }

    if (ddgRes.hit) {
      connectorsUsed.push('DuckDuckGo Instant');
      blocks.push(
        `Public Reference Summary (${ddgRes.hit.heading}):\n- ${ddgRes.hit.abstractText} (${ddgRes.hit.url})`
      );
      sources.push({ title: ddgRes.hit.heading, url: ddgRes.hit.url });
      evidenceRecords.push({
        title: ddgRes.hit.heading,
        url: ddgRes.hit.url,
        snippet: ddgRes.hit.abstractText,
        kind: 'encyclopedia',
      });
    }

    if (wikidataRes.hits.length > 0) {
      connectorsUsed.push('Wikidata');
      blocks.push(
        `Wikidata Structured Knowledge:\n${wikidataRes.hits
          .map((w) => `- **${w.label}** (${w.id}): ${w.description} | ${w.url}`)
          .join('\n')}`
      );
      sources.push({ title: `${wikidataRes.hits[0].label} — Wikidata`, url: wikidataRes.hits[0].url });
      evidenceRecords.push({
        title: wikidataRes.hits[0].label,
        url: wikidataRes.hits[0].url,
        snippet: wikidataRes.hits[0].description,
        kind: 'encyclopedia',
      });
    }

    if (wikiRes.hits.length > 0) {
      connectorsUsed.push('Wikipedia');
      blocks.push(
        `Wikipedia Reference Summaries:\n${wikiRes.hits
          .map((h) => `- **${h.title}**: ${h.snippet} (${h.url})`)
          .join('\n')}`
      );
      for (const hit of wikiRes.hits.slice(0, 4)) {
        sources.push({ title: `${hit.title} — Wikipedia`, url: hit.url });
        evidenceRecords.push({
          title: hit.title,
          url: hit.url,
          snippet: hit.snippet,
          kind: 'encyclopedia',
        });
      }
    }

    const dedupedImages: ImageSearchResult[] = [];
    const seenImageUrls = new Set<string>();
    const combinedImageOrder = [
      ...commonsImgRes.hits.slice(0, 2),
      ...ddgImgRes.hits.slice(0, 4),
      ...commonsImgRes.hits.slice(2),
      ...ddgImgRes.hits.slice(4),
    ];
    for (const img of combinedImageOrder) {
      if (!seenImageUrls.has(img.imageUrl)) {
        seenImageUrls.add(img.imageUrl);
        dedupedImages.push(img);
      }
    }
    const finalImages = dedupedImages.slice(0, 6);
    if (ddgImgRes.hits.length > 0) connectorsUsed.push('DuckDuckGo Images');
    if (commonsImgRes.hits.length > 0) connectorsUsed.push('Wikimedia Commons');

    const dedupedVideos: VideoSearchResult[] = [];
    const seenVideoUrls = new Set<string>();
    const combinedVideoOrder = [
      ...ytVidRes.hits.slice(0, 3),
      ...archiveVidRes.hits.slice(0, 1),
      ...ytVidRes.hits.slice(3),
      ...archiveVidRes.hits.slice(1),
    ];
    for (const vid of combinedVideoOrder) {
      if (!seenVideoUrls.has(vid.videoUrl)) {
        seenVideoUrls.add(vid.videoUrl);
        dedupedVideos.push(vid);
      }
    }
    const finalVideos = dedupedVideos.slice(0, 5);
    if (ytVidRes.hits.length > 0) connectorsUsed.push('YouTube');
    if (archiveVidRes.hits.length > 0) connectorsUsed.push('Internet Archive Videos');

    if (finalImages.length > 0) {
      blocks.push(
        `Verified Image URLs:\n${finalImages
          .slice(0, 4)
          .map((img) => `- ${img.title} (${img.source}): ${img.imageUrl}`)
          .join('\n')}`
      );
    }
    if (finalVideos.length > 0) {
      blocks.push(
        `Verified Video URLs:\n${finalVideos
          .slice(0, 4)
          .map(
            (vid) =>
              `- ${vid.title} (${vid.source}${vid.duration ? ` · ${vid.duration}` : ''}): ${vid.videoUrl}`
          )
          .join('\n')}`
      );
      for (const vid of finalVideos.slice(0, 3)) {
        sources.push({ title: `${vid.title} (${vid.source})`, url: vid.videoUrl });
      }
    }

    const enrichedSources = enrichGroundingSources(sources);
    params.onProgress?.(
      params.forceDeepResearch
        ? getActivityMessage('cross_checking')
        : getActivityMessage('comparing_sources')
    );

    const verification = crossVerifyMultiSourceEvidence({
      query: params.query,
      depth: researchDepth,
      evidence: evidenceRecords,
    });
    if (enrichedSources.length > 0 && !params.forceDeepResearch) {
      params.onProgress?.(getActivityMessage('verifying_facts'));
    }

    blocks.push(
      [
        `Cross-Source Verification Report (Depth: ${researchDepth}):`,
        `- Posture: ${verification.posture} | allowVerifiedLabel: ${verification.allowVerifiedLabel ? 'TRUE' : 'FALSE (NEVER claim Verified)'}${typeof verification.evidenceQualityScore === 'number' ? ` | Evidence Quality: ${verification.evidenceQualityScore}/100` : ''}`,
        `- Independent Root Domains (${verification.independentDomains.length}): ${verification.independentDomains.join(', ') || 'None'}`,
        verification.outdatedSignals.length > 0
          ? `- Freshness / Outdated Notices: ${verification.outdatedSignals.join(' | ')}`
          : '',
        verification.contradictionSignals.length > 0
          ? `- Contradiction / Divergence Notices: ${verification.contradictionSignals.join(' | ')}`
          : '',
        `- Summary: ${verification.verificationSummaryEn}`,
      ]
        .filter(Boolean)
        .join('\n')
    );

    if (enrichedSources.length === 0 && newsRes.items.length === 0) {
      blocks.unshift(
        `[LIVE RESEARCH INCOMPLETE / 0 VERIFIED RESULTS: Public web connectors returned zero verified live sources for this query right now. Clearly tell the user "लाइव रिसर्च पूरी नहीं हो सकी" / "Live research could not retrieve verified results right now", do NOT fabricate recent news or URLs, and only distinguish general background knowledge if appropriate.]`
      );
    }

    const result: CachedWebContext['value'] = {
      contextText: blocks.join('\n\n'),
      sources: enrichedSources.slice(0, 18),
      images: finalImages,
      videos: finalVideos,
      newsItems: newsRes.items,
      wikiHits: wikiRes.hits,
      wikidataHits: wikidataRes.hits,
      worldBankHits: worldBankRes.hits,
      archiveReportHits: archiveReportsRes.hits,
      publicPages: allPublicPages,
      webHits: webRes.hits,
      searxngHits: searxngRes.hits,
      arxivHits: arxivRes.hits,
      openAlexHits: openAlexRes.hits,
      githubHits: githubRes.hits,
      stackHits: stackRes.hits,
      dictionaryHit: dictRes.hit,
      ddgHit: ddgRes.hit,
      temporalType,
      researchDepth,
      verification,
      connectorsUsed: Array.from(new Set(connectorsUsed)),
      fetchedAt,
      cacheReused: false,
      newsPlan: newsRes.newsPlan,
    };

    if (webContextCache.size > 150) {
      const oldest = webContextCache.keys().next().value;
      if (oldest) webContextCache.delete(oldest);
    }
    const ttl = temporalType === 'current_news' ? WEB_NEWS_CACHE_TTL_MS : WEB_CACHE_TTL_MS;
    webContextCache.set(exactKey, {
      fetchedAt,
      expiresAt: Date.now() + ttl,
      value: result,
    });
    canonicalTopicToCacheKey.set(canonicalTopicKey, exactKey);

    return result;
  })();

  if (!params.bypassCache) {
    inFlightWebRequests.set(exactKey, runPromise);
    inFlightWebRequests.set(canonicalTopicKey, runPromise);
  }
  try {
    return await runPromise;
  } finally {
    inFlightWebRequests.delete(exactKey);
    inFlightWebRequests.delete(canonicalTopicKey);
  }
}

export async function runLiveWebResearchFallback(params: {
  query: string;
  language: LanguageAnalysis;
  cloudError?: string;
  intentMode?: 'fallback' | 'search_engine';
  preGathered?: GatheredWebContextResult | null;
}): Promise<ProviderOutput> {
  const ctx =
    params.preGathered ??
    (await gatherPreInferenceWebContext({
      query: params.query,
      language: params.language,
    }));

  const sections: string[] = [];
  const todayLabel = ctx.fetchedAt
    ? new Date(ctx.fetchedAt).toUTCString()
    : new Date().toUTCString();
  const sourceLabel = ctx.connectorsUsed.join(', ') || 'live web sources';

  if (ctx.weatherReport) {
    const w = ctx.weatherReport;
    if (w.missingLocation) {
      const askLoc =
        params.language.language === 'hindi'
          ? 'कृपया बताएं कि आप किस शहर या स्थान का मौसम जानना चाहते हैं (जैसे जयपुर, दिल्ली, मुंबई)?'
          : params.language.language === 'hinglish'
            ? 'Kripya batayein aap kis shehar (city) ka weather dekhna chahte hain (jaise Jaipur, Delhi, Mumbai)?'
            : 'Please let me know which city or location you would like the live weather forecast for.';
      return {
        text: askLoc,
        inputTokens: Math.ceil(params.query.length / 4),
        outputTokens: Math.ceil(askLoc.length / 4),
      };
    }
    if (w.error && !w.resolvedLocation) {
      return {
        text: `Unable to fetch live weather right now: ${w.error}`,
        inputTokens: Math.ceil(params.query.length / 4),
        outputTokens: 20,
      };
    }
    const weatherLines = [
      `### Live Weather — ${w.resolvedLocation}`,
      `- **Condition:** ${w.condition}`,
      `- **Temperature:** ${w.temperatureC}°C (Feels like ${w.feelsLikeC}°C)`,
      `- **Humidity:** ${w.humidityPct}% · **Wind:** ${w.windKmh} km/h`,
    ];
    if (w.dailyForecast && w.dailyForecast.length > 0) {
      weatherLines.push(
        `\n### 3-Day Forecast\n${w.dailyForecast
          .map(
            (d) =>
              `- **${d.date}:** ${d.condition} · ${d.tempMinC}°C to ${d.tempMaxC}°C${typeof d.precipProbPct === 'number' ? ` · ${d.precipProbPct}% rain chance` : ''}`
          )
          .join('\n')}`
      );
    }
    if (w.secondaryObservations && w.secondaryObservations.length > 0) {
      weatherLines.push(
        `\n### Cross-Checked Weather Sources\n${w.secondaryObservations
          .slice(0, 6)
          .map((o) => `- **${o.source}:** ${o.summary}`)
          .join('\n')}`
      );
    }
    const wText = weatherLines.join('\n');
    return {
      text: wText,
      inputTokens: Math.ceil(params.query.length / 4),
      outputTokens: Math.ceil(wText.length / 4),
      sources: w.sources,
    };
  }

  if (params.cloudError && params.intentMode !== 'search_engine') {
    const noteText =
      params.language.language === 'hindi'
        ? `लाइव वेब स्रोतों (${sourceLabel}) से संकलित जानकारी:`
        : params.language.language === 'hinglish'
          ? `Live public sources (${sourceLabel}) se verified jankari:`
          : `Compiled from live public sources (${sourceLabel}):`;
    sections.push(`*${noteText}*`);
  }

  if (ctx.verification && ctx.verification.contradictionSignals.length > 0) {
    sections.push(`> **Cross-Source Comparison:** ${ctx.verification.contradictionSignals.join(' ')}`);
  }

  if (ctx.publicPages.length > 0) {
    for (const page of ctx.publicPages) {
      if (page.ok && page.excerpt) {
        sections.push(
          `### Public ${page.contentKind.toUpperCase()} Report — ${page.title || page.url}\n${
            page.publishedAt ? `*Published / Updated: \`${page.publishedAt}\`*\n\n` : ''
          }${page.excerpt}\n\n[Open Public Document](${page.url})`
        );
      } else if (page.error) {
        sections.push(
          `### Public URL Access Notice\n- **Target**: ${page.url}\n- **Status**: ${page.statusCategory ?? 'unavailable'} (${page.error})`
        );
      }
    }
  }

  if (ctx.worldBankHits.length > 0) {
    const byIndicator = new Map<string, WorldBankDatum[]>();
    for (const d of ctx.worldBankHits) {
      const arr = byIndicator.get(d.indicatorId) ?? [];
      arr.push(d);
      byIndicator.set(d.indicatorId, arr);
    }
    const rowsMarkdown: string[] = [];
    for (const [, rows] of byIndicator) {
      const f = rows[0];
      rowsMarkdown.push(
        `- **${f.indicatorName}** (${f.country}): ${rows.map((r) => `\`${r.year}\`: ${r.valueFormatted}`).join(' · ')} ([World Bank](${f.url}))`
      );
    }
    sections.push(
      `### ${params.language.language === 'hindi' ? 'आधिकारिक आर्थिक आँकड़े — World Bank Open Data' : 'Official Economic Indicators — World Bank Open Data'}\n${rowsMarkdown.join('\n')}`
    );
  }

  if (ctx.dictionaryHit) {
    const d = ctx.dictionaryHit;
    sections.push(
      `### ${d.word}${d.phonetic ? ` \`${d.phonetic}\`` : ''}${d.partOfSpeech ? ` (*${d.partOfSpeech}*)` : ''}\n${d.definition}${d.example ? `\n\n> Example: *"${d.example}"*` : ''}`
    );
  }

  if (ctx.temporalType === 'current_news' || ctx.newsItems.length > 0) {
    const todayItems = ctx.newsItems.filter((i) => !i.speculative && i.freshness === 'today');
    const weekItems = ctx.newsItems.filter((i) => !i.speculative && i.freshness === 'this_week');
    const speculativeItems = ctx.newsItems.filter((i) => i.speculative);
    const olderItems = ctx.newsItems.filter(
      (i) => !i.speculative && (i.freshness === 'older' || i.freshness === 'unknown')
    );

    if (ctx.newsItems.length === 0) {
      const searchPlan = buildCanonicalPublicSearchPlan(params.query);
      const topicLabel = searchPlan.cityPlaceEntity
        ? `${searchPlan.cityPlaceEntity.charAt(0).toUpperCase()}${searchPlan.cityPlaceEntity.slice(1)}`
        : extractCleanSearchTopic(params.query);
      const noNewsText =
        params.language.language === 'hindi'
          ? `### लाइव समाचार जांच (${todayLabel})\n"${topicLabel}" से संबंधित कोई सत्यापित (verified) लाइव समाचार अभी सार्वजनिक RSS फ़ीड में नहीं मिला। गलत या अन्य शहर/विषय की खबरें नहीं दिखाई गई हैं।`
          : params.language.language === 'hinglish'
            ? `### Live News Verification (${todayLabel})\n"${topicLabel}" ke liye abhi public RSS news feeds mein koi verified headline nahi mili. Galat ya unrelated headlines include nahi ki gayi hain.`
            : `### Live News Verification (${todayLabel})\nNo verified live RSS headlines matched "${topicLabel}" right now. Unrelated articles were filtered out rather than shown as ${topicLabel} news.`;
      sections.push(noNewsText);
    } else {
      if (todayItems.length > 0) {
        sections.push(
          `### Verified Current Facts (Within 48h as of ${todayLabel})\n${todayItems
            .map(
              (i) =>
                `- **${i.title}** — *${i.source}* · Published: \`${i.pubDate}\`${
                  i.corroboratedBy && i.corroboratedBy > 1
                    ? ` · Cross-checked across ${i.corroboratedBy} outlets`
                    : ''
                } · [Read Source](${i.url})`
            )
            .join('\n')}`
        );
      } else {
        sections.push(
          `### Current & Latest News Check (${todayLabel})\nNo verified articles published within the last 48 hours matched "${extractCleanSearchTopic(params.query)}". See recent or background coverage below.`
        );
      }

      if (weekItems.length > 0) {
        sections.push(
          `### This Week's Coverage (2–7 Days Ago)\n${weekItems
            .map(
              (i) =>
                `- **${i.title}** — *${i.source}* · Published: \`${i.pubDate}\`${
                  i.corroboratedBy && i.corroboratedBy > 1
                    ? ` · Cross-checked (${i.corroboratedBy} outlets)`
                    : ''
                } · [Read Source](${i.url})`
            )
            .join('\n')}`
        );
      }

      if (speculativeItems.length > 0) {
        sections.push(
          `### Commentary & Forecasts (Treat as Speculation / Opinion)\n${speculativeItems
            .slice(0, 4)
            .map(
              (i) =>
                `- **${i.title}** — *${i.source}* · Published: \`${i.pubDate}\` · [Read Source](${i.url})`
            )
            .join('\n')}`
        );
      }

      if (olderItems.length > 0) {
        sections.push(
          `### Older Background Coverage (>7 Days Ago — Not Today's News)\n${olderItems
            .slice(0, 4)
            .map(
              (i) =>
                `- **${i.title}** — *${i.source}* · Published: \`${i.pubDate}\` · [Read Source](${i.url})`
            )
            .join('\n')}`
        );
      }
    }
  }

  if (ctx.stackHits.length > 0) {
    const [topCode, ...otherCode] = ctx.stackHits;
    sections.push(
      `### Verified Coding Solution — ${topCode.title}\n${topCode.answerExcerpt || 'See full community solution on StackOverflow.'}\n\n[Open on StackOverflow](${topCode.url})`
    );
    if (otherCode.length > 0) {
      sections.push(
        `### Related Developer Threads\n${otherCode
          .map((c) => `- **${c.title}** (score ${c.score}) · [StackOverflow](${c.url})`)
          .join('\n')}`
      );
    }
  }

  const normalizedWikiUrls = new Set(
    ctx.wikiHits.map((w) => decodeURIComponent(w.url).toLowerCase())
  );
  const ddgDuplicateOfWiki =
    ctx.ddgHit && normalizedWikiUrls.has(decodeURIComponent(ctx.ddgHit.url).toLowerCase());

  if (ctx.ddgHit && !ddgDuplicateOfWiki) {
    sections.push(
      `### ${ctx.ddgHit.heading}\n${ctx.ddgHit.abstractText} ([Reference](${ctx.ddgHit.url.replace(/\(/g, '%28').replace(/\)/g, '%29')}))`
    );
  }

  if (ctx.wikidataHits.length > 0 && ctx.wikiHits.length === 0) {
    sections.push(
      `### Structured Knowledge Entities (Wikidata)\n${ctx.wikidataHits
        .map((w) => `- **${w.label}** (\`${w.id}\`): ${w.description} · [Wikidata](${w.url})`)
        .join('\n')}`
    );
  }

  if (ctx.wikiHits.length > 0) {
    const [primaryHit, ...moreHits] = ctx.wikiHits;
    sections.push(
      `### ${primaryHit.title}\n${primaryHit.snippet} ([Wikipedia](${primaryHit.url}))`
    );
    if (moreHits.length > 0) {
      sections.push(
        `### Related Verified References\n${moreHits
          .map((h) => `- **${h.title}**: ${h.snippet.slice(0, 260)}${h.snippet.length > 260 ? '...' : ''} · [Wikipedia](${h.url})`)
          .join('\n')}`
      );
    }
  }

  const filteredWebHits = ctx.webHits.filter(
    (h) => !normalizedWikiUrls.has(decodeURIComponent(h.url).toLowerCase())
  );

  if (filteredWebHits.length > 0) {
    const enginesList = Array.from(new Set(filteredWebHits.map((h) => h.engine))).join(' + ');
    sections.push(
      `### Multi-Engine Web Findings (${enginesList})\n${filteredWebHits
        .slice(0, 6)
        .map((h) => `- **${h.title}**: ${h.snippet || 'Web result'} · [${h.engine}](${h.url})`)
        .join('\n')}`
    );
  }

  if (ctx.archiveReportHits.length > 0) {
    sections.push(
      `### Public Reports & Archive Texts (Internet Archive)\n${ctx.archiveReportHits
        .map(
          (r) =>
            `- **${r.title}**${r.year ? ` (\`${r.year}\`)` : ''}${r.creator ? ` · ${r.creator}` : ''}: ${r.snippet || 'Public text archive'} · [Archive.org](${r.url})`
        )
        .join('\n')}`
    );
  }

  if (ctx.searxngHits.length > 0) {
    sections.push(
      `### Multi-Engine Web Search Results (Self-Hosted SearXNG)\n${ctx.searxngHits
        .slice(0, 5)
        .map(
          (h) =>
            `- **${h.title}**${h.publishedDate ? ` (\`${h.publishedDate}\`)` : ''}: ${h.snippet} · [Open](${h.url})`
        )
        .join('\n')}`
    );
  }

  if (ctx.arxivHits.length > 0) {
    sections.push(
      `### Scientific Preprint Sources (arXiv)\n${ctx.arxivHits
        .map(
          (p) =>
            `- **${p.title}** (\`${p.publishedIso?.slice(0, 10) ?? 'Date n/a'}\`): ${p.summary} · [arXiv](${p.url})`
        )
        .join('\n')}`
    );
  }

  if (ctx.openAlexHits.length > 0) {
    sections.push(
      `### Peer-Reviewed Research (OpenAlex)\n${ctx.openAlexHits
        .map(
          (p) =>
            `- **${p.title}**${p.year ? ` (\`${p.year}\`)` : ''}${p.venue ? ` · *${p.venue}*` : ''}${typeof p.citedByCount === 'number' ? ` · ${p.citedByCount} citations` : ''} · [Read Paper](${p.url})`
        )
        .join('\n')}`
    );
  }

  if (ctx.githubHits.length > 0) {
    sections.push(
      `### Open-Source Repositories (GitHub)\n${ctx.githubHits
        .map(
          (r) =>
            `- **${r.fullName}** (${r.stars}★${r.language ? ` · ${r.language}` : ''}): ${r.description || 'Open-source repository'} · [GitHub](${r.url})`
        )
        .join('\n')}`
    );
  }

  if (ctx.temporalType === 'future_outlook') {
    sections.push(
      `### Future Outlook & Uncertainty Boundary\nFuture events cannot be verified as settled facts. Verified baseline trends and recent announcements above provide grounded context, while outcomes remain subject to technological, economic, and policy variables.`
    );
  }

  const explicitMediaLinksRequested =
    /\b(url|urls|link|links|image|images|photo|photos|pic|video|videos|youtube)\b/i.test(params.query) ||
    sections.filter((s) => !s.startsWith('*')).length === 0;

  if (explicitMediaLinksRequested && (ctx.images.length > 0 || ctx.videos.length > 0)) {
    const mediaLines: string[] = [];
    if (ctx.images.length > 0) {
      mediaLines.push(
        ...ctx.images.slice(0, 4).map((img) => `- **Image (${img.source})**: [${img.title}](${img.imageUrl})`)
      );
    }
    if (ctx.videos.length > 0) {
      mediaLines.push(
        ...ctx.videos.slice(0, 4).map(
          (vid) =>
            `- **Video (${vid.source}${vid.duration ? ` · ${vid.duration}` : ''})**: [${vid.title}](${vid.videoUrl})`
        )
      );
    }
    if (mediaLines.length > 0) {
      sections.push(`### Direct Image & Video URLs\n${mediaLines.join('\n')}`);
    }
  }

  if (sections.filter((s) => !s.startsWith('*')).length === 0) {
    sections.push(
      `Unable to retrieve live public web results for "${params.query}". Ensure outbound internet connectivity is active or try more specific keywords.`
    );
  }

  const text = sections.join('\n\n');
  return {
    text,
    inputTokens: Math.ceil(params.query.length / 4),
    outputTokens: Math.ceil(text.length / 4),
    sources: ctx.sources.length > 0 ? ctx.sources : undefined,
    images: ctx.images.length > 0 ? ctx.images : undefined,
    videos: ctx.videos.length > 0 ? ctx.videos : undefined,
  };
}
