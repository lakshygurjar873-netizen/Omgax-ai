import { classifyIstFreshness, CONVERSATIONAL_NEWS_FILLERS } from './newsIntelligence';

export type PublicSourceStatus =
  | 'healthy'
  | 'throttled'
  | 'blocked_anti_bot'
  | 'robots_disallowed'
  | 'auth_or_paywall'
  | 'unavailable'
  | 'disabled_requires_api_key';

export interface RobotsRules {
  allowsAll: boolean;
  disallows: string[];
  allows: string[];
  crawlDelaySec?: number;
}

export interface RobotsCheckResult {
  allowed: boolean;
  matchedRule?: string;
  crawlDelaySec?: number;
}

export interface PublicSourceMetric {
  id: string;
  name: string;
  category:
    | 'public_search'
    | 'rss_atom_feed'
    | 'open_dataset'
    | 'academic_reports'
    | 'public_reader'
    | 'media_discovery'
    | 'direct_browser_url'
    | 'disabled_paid_api';
  apiKeyFree: boolean;
  status: PublicSourceStatus;
  requests: number;
  successes: number;
  failures: number;
  throttledCount: number;
  robotsBlockedCount: number;
  lastFetchedAt?: string;
  lastFreshness?: string;
  lastError?: string;
  note: string;
}

export interface PublicQuotaOptimizationStats {
  totalQueries: number;
  cacheHits: number;
  duplicateQueriesAvoided: number;
  rssItemsAggregated: number;
  openDatasetHits: number;
  publicDocumentsRead: number;
  throttledHostWaits: number;
  robotsDisallowedSkips: number;
  lastUpdatedAt: string;
}

export interface ParsedFeedItem {
  title: string;
  source: string;
  url: string;
  pubDate: string;
  publishedIso?: string;
  ageHours?: number;
  freshness: 'today' | 'this_week' | 'older' | 'unknown';
  snippet?: string;
  speculative?: boolean;
  corroboratedBy?: number;
}

export interface ResponseSafetyCheck {
  ok: boolean;
  statusCategory: 'healthy' | 'blocked_anti_bot' | 'auth_or_paywall' | 'rate_limited';
  reason?: string;
}

const DEFAULT_PUBLIC_SOURCES: Array<
  Omit<
    PublicSourceMetric,
    'requests' | 'successes' | 'failures' | 'throttledCount' | 'robotsBlockedCount'
  >
> = [
  {
    id: 'duckduckgo_web',
    name: 'DuckDuckGo Public Search & Instant',
    category: 'public_search',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Key-free public web & instant summary interface with host throttling.',
  },
  {
    id: 'bing_web_rss',
    name: 'Bing Public Web RSS',
    category: 'public_search',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Public RSS search feed; zero API credentials required.',
  },
  {
    id: 'google_news_rss',
    name: 'Google News Public RSS',
    category: 'rss_atom_feed',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Live query-specific public RSS headlines with freshness timestamps.',
  },
  {
    id: 'bbc_world_rss',
    name: 'BBC News World & Tech RSS',
    category: 'rss_atom_feed',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Official public news RSS feeds aggregated for corroboration.',
  },
  {
    id: 'pib_india_rss',
    name: 'PIB Government of India RSS',
    category: 'rss_atom_feed',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Official Government of India press releases public RSS feed.',
  },
  {
    id: 'nasa_rss',
    name: 'NASA Breaking News RSS',
    category: 'rss_atom_feed',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Official NASA public space & science RSS feed.',
  },
  {
    id: 'hackernews_rss',
    name: 'Hacker News Public RSS',
    category: 'rss_atom_feed',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Public developer & technology RSS feed.',
  },
  {
    id: 'wikipedia',
    name: 'Wikipedia EN & HI Public API',
    category: 'open_dataset',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Free public MediaWiki search & extracts API.',
  },
  {
    id: 'wikidata',
    name: 'Wikidata Structured Entities',
    category: 'open_dataset',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Free open structured knowledge graph lookup.',
  },
  {
    id: 'worldbank_open_data',
    name: 'World Bank Open Data v2',
    category: 'open_dataset',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Official public economic & demographic indicators (no key required).',
  },
  {
    id: 'arxiv_atom',
    name: 'arXiv Public Atom API',
    category: 'academic_reports',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Open scientific preprints & research papers Atom feed.',
  },
  {
    id: 'openalex',
    name: 'OpenAlex Scholarly Works',
    category: 'academic_reports',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Open scholarly citation & publication catalog.',
  },
  {
    id: 'archive_org',
    name: 'Internet Archive Public Texts & Media',
    category: 'academic_reports',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Public digital library reports, PDFs, and archival media.',
  },
  {
    id: 'github_public',
    name: 'GitHub Public Repository Search',
    category: 'open_dataset',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Unauthenticated public repository metadata (rate-limit respected).',
  },
  {
    id: 'stackexchange',
    name: 'StackOverflow Public Q&A',
    category: 'open_dataset',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Public engineering Q&A lookup with accepted answer extracts.',
  },
  {
    id: 'public_webpage_reader',
    name: 'Public Webpage & PDF Report Reader',
    category: 'public_reader',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Reads permitted public webpages & PDFs while obeying robots.txt, rate limits, and paywalls.',
  },
  {
    id: 'wikimedia_commons',
    name: 'Wikimedia Commons & DuckDuckGo Images',
    category: 'media_discovery',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Triggered only when existing image search is requested.',
  },
  {
    id: 'google_maps_direct',
    name: 'Google Maps Official Browser URL',
    category: 'direct_browser_url',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Keyless official Maps search & directions links; no scraped Places data.',
  },
  {
    id: 'brave_direct',
    name: 'Brave Search Browser URL',
    category: 'direct_browser_url',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Direct browser search link only (automated scraping blocked cleanly without bypass).',
  },
  {
    id: 'google_search_direct',
    name: 'Google Search Browser URL',
    category: 'direct_browser_url',
    apiKeyFree: true,
    status: 'healthy',
    note: 'Direct encoded Google Search link only (protected pages are never scraped).',
  },
  {
    id: 'serpapi_json',
    name: 'SerpApi JSON Endpoint',
    category: 'disabled_paid_api',
    apiKeyFree: false,
    status: 'disabled_requires_api_key',
    note: 'Requires paid API key — disabled by Strict Zero-API-Key policy.',
  },
];

export function parseRobotsTxt(content: string, botUserAgent = 'OMEGAX'): RobotsRules {
  if (!content || !content.trim()) {
    return { allowsAll: true, disallows: [], allows: [] };
  }

  const lines = content.split(/\r?\n/);
  const targetUa = botUserAgent.toLowerCase();

  interface Group {
    agents: string[];
    disallows: string[];
    allows: string[];
    crawlDelaySec?: number;
  }

  const groups: Group[] = [];
  let currentGroup: Group | null = null;
  let lastDirectiveWasAgent = false;

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf('#');
    const clean = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (!clean) continue;

    const colonIdx = clean.indexOf(':');
    if (colonIdx <= 0) continue;

    const directive = clean.slice(0, colonIdx).trim().toLowerCase();
    const value = clean.slice(colonIdx + 1).trim();

    if (directive === 'user-agent') {
      if (!currentGroup || !lastDirectiveWasAgent) {
        currentGroup = { agents: [], disallows: [], allows: [] };
        groups.push(currentGroup);
      }
      currentGroup.agents.push(value.toLowerCase());
      lastDirectiveWasAgent = true;
      continue;
    }

    lastDirectiveWasAgent = false;
    if (!currentGroup) continue;

    if (directive === 'disallow' && value) {
      currentGroup.disallows.push(value);
    } else if (directive === 'allow' && value) {
      currentGroup.allows.push(value);
    } else if (directive === 'crawl-delay') {
      const sec = Number.parseFloat(value);
      if (Number.isFinite(sec) && sec > 0 && sec <= 30) {
        currentGroup.crawlDelaySec = sec;
      }
    }
  }

  const exactMatches = groups.filter((g) =>
    g.agents.some((a) => a === targetUa || targetUa.startsWith(a))
  );
  const wildcardMatches = groups.filter((g) => g.agents.includes('*'));
  const selected = exactMatches.length > 0 ? exactMatches : wildcardMatches;

  if (selected.length === 0) {
    return { allowsAll: true, disallows: [], allows: [] };
  }

  const disallows = Array.from(new Set(selected.flatMap((g) => g.disallows)));
  const allows = Array.from(new Set(selected.flatMap((g) => g.allows)));
  const crawlDelays = selected
    .map((g) => g.crawlDelaySec)
    .filter((d): d is number => typeof d === 'number');

  return {
    allowsAll: disallows.length === 0,
    disallows,
    allows,
    crawlDelaySec: crawlDelays.length > 0 ? Math.max(...crawlDelays) : undefined,
  };
}

function robotsRuleMatchesPath(rulePattern: string, pathAndQuery: string): boolean {
  if (!rulePattern) return false;
  const endAnchored = rulePattern.endsWith('$');
  const rawBody = endAnchored ? rulePattern.slice(0, -1) : rulePattern;
  const escaped = rawBody
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  const regexStr = `^${escaped}${endAnchored ? '$' : ''}`;
  try {
    return new RegExp(regexStr).test(pathAndQuery);
  } catch {
    return pathAndQuery.startsWith(rawBody);
  }
}

export function isUrlAllowedByRobots(
  targetUrl: string,
  robotsContent: string,
  botUserAgent = 'OMEGAX'
): RobotsCheckResult {
  const rules = parseRobotsTxt(robotsContent, botUserAgent);
  if (rules.allowsAll) {
    return { allowed: true, crawlDelaySec: rules.crawlDelaySec };
  }

  let pathAndQuery = '/';
  try {
    const u = new URL(targetUrl);
    pathAndQuery = `${u.pathname || '/'}${u.search || ''}`;
  } catch {
    pathAndQuery = targetUrl.startsWith('/') ? targetUrl : `/${targetUrl}`;
  }

  let bestAllowLen = -1;
  let bestAllowRule: string | undefined;
  for (const allowRule of rules.allows) {
    if (robotsRuleMatchesPath(allowRule, pathAndQuery) && allowRule.length > bestAllowLen) {
      bestAllowLen = allowRule.length;
      bestAllowRule = allowRule;
    }
  }

  let bestDisallowLen = -1;
  let bestDisallowRule: string | undefined;
  for (const disallowRule of rules.disallows) {
    if (robotsRuleMatchesPath(disallowRule, pathAndQuery) && disallowRule.length > bestDisallowLen) {
      bestDisallowLen = disallowRule.length;
      bestDisallowRule = disallowRule;
    }
  }

  if (bestDisallowLen < 0) {
    return { allowed: true, matchedRule: bestAllowRule, crawlDelaySec: rules.crawlDelaySec };
  }
  if (bestAllowLen >= bestDisallowLen) {
    return { allowed: true, matchedRule: bestAllowRule, crawlDelaySec: rules.crawlDelaySec };
  }
  return {
    allowed: false,
    matchedRule: bestDisallowRule,
    crawlDelaySec: rules.crawlDelaySec,
  };
}

export function inspectPublicResponseSafety(
  status: number,
  bodySample: string
): ResponseSafetyCheck {
  if (status === 401 || status === 402) {
    return {
      ok: false,
      statusCategory: 'auth_or_paywall',
      reason: `HTTP ${status}: authentication or subscription required — not bypassing.`,
    };
  }
  if (status === 429) {
    return {
      ok: false,
      statusCategory: 'rate_limited',
      reason: 'HTTP 429: public host rate limit reached; cooling down respectfully.',
    };
  }
  if (status === 403) {
    return {
      ok: false,
      statusCategory: 'blocked_anti_bot',
      reason: 'HTTP 403: automated access restricted by site policy — not bypassing.',
    };
  }

  const isSmallChallengeBody = bodySample.length < 45_000;
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(bodySample.slice(0, 4000));
  const titleLower = (titleMatch?.[1] || '').toLowerCase();
  const challengeTitle = /\b(just a moment|attention required|verify you are human|captcha|access denied|robot check|security check)\b/i.test(
    titleLower
  );
  const head = bodySample.slice(0, 6000).toLowerCase();
  if (
    challengeTitle ||
    (isSmallChallengeBody &&
      /\b(cf-challenge|challenge-platform|just a moment\.\.\.|verify you are human|g-recaptcha|hcaptcha|unusual traffic from your computer|bot detection)\b/i.test(
        head
      ))
  ) {
    return {
      ok: false,
      statusCategory: 'blocked_anti_bot',
      reason: 'Anti-bot / CAPTCHA verification detected — cannot and will not bypass.',
    };
  }

  if (
    head.length < 1800 &&
    /\b(subscribe to continue reading|members-only article|create a free account to continue|sign in to view this page|this content is behind a paywall)\b/i.test(
      head
    )
  ) {
    return {
      ok: false,
      statusCategory: 'auth_or_paywall',
      reason: 'Paywall or login wall detected — respecting access restriction.',
    };
  }

  return { ok: status >= 200 && status < 400, statusCategory: 'healthy' };
}

const STOP_FILLER_WORDS = new Set([
  'please',
  'tell',
  'me',
  'about',
  'according',
  'to',
  'from',
  'show',
  'data',
  'what',
  'is',
  'the',
  'of',
  'a',
  'an',
  'latest',
  'today',
  'news',
  'batao',
  'bataiye',
  'sunao',
  'mujhe',
  'mujhko',
  'taaja',
  'taja',
  'taaza',
  'khabar',
  'khabren',
  'khabrein',
  'badi',
  'mukhya',
  'pramukh',
  'kya',
  'hai',
  'hain',
  'ke',
  'baare',
  'mein',
  ...CONVERSATIONAL_NEWS_FILLERS,
]);

export function normalizeResearchCacheKey(query: string, languageCode: string): {
  exactKey: string;
  canonicalTopicKey: string;
} {
  const cleanExact = query
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const tokens = cleanExact
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_FILLER_WORDS.has(t));
  const canonical =
    tokens.length > 0 ? Array.from(new Set(tokens)).sort().join(' ') : cleanExact;
  return {
    exactKey: `${languageCode}::${cleanExact}`,
    canonicalTopicKey: `${languageCode}::${canonical}`,
  };
}

function decodeXmlSimple(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FEED_NOISE_TOKENS = new Set([
  'aaj',
  'find',
  'news',
  'latest',
  'today',
  'todays',
  'current',
  'breaking',
  'public',
  'reports',
  'report',
  'archive',
  'vartaman',
  'batao',
  'bataiye',
  'sunao',
  'mujhe',
  'mujhko',
  'samachar',
  'khabar',
  'khabren',
  'khabrein',
  'taaja',
  'taaza',
  'taja',
  'badi',
  'mukhya',
  'pramukh',
  'update',
  'updates',
  'kaun',
  'india',
  'bharat',
  'rajasthan',
  'world',
  'pradesh',
  'hindi',
  'english',
  ...CONVERSATIONAL_NEWS_FILLERS,
]);

const CITY_TRANSLITERATION_MAP: Record<string, string[]> = {
  tonk: ['tonk', 'टोंक'],
  kota: ['kota', 'कोटा'],
  jaipur: ['jaipur', 'जयपुर'],
  ajmer: ['ajmer', 'अजमेर'],
  udaipur: ['udaipur', 'उदयपुर'],
  jodhpur: ['jodhpur', 'जोधपुर'],
  bikaner: ['bikaner', 'बीकानेर'],
};

function matchesFeedToken(haystackLower: string, tok: string): boolean {
  const variants = CITY_TRANSLITERATION_MAP[tok] ?? [tok];
  for (const v of variants) {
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

export function parsePublicFeedXml(
  xml: string,
  defaultSourceLabel: string,
  relevanceTokens: string[] = [],
  referenceNowMs = Date.now()
): ParsedFeedItem[] {
  if (!xml) return [];
  const isRss = xml.includes('<item>');
  const isAtom = !isRss && xml.includes('<entry>');
  if (!isRss && !isAtom) return [];

  const items: ParsedFeedItem[] = [];
  const seenUrls = new Set<string>();
  const normalizedTokens = relevanceTokens
    .map((t) => t.toLowerCase().trim())
    .filter((t) => t.length >= 3);
  const substantiveTokens = normalizedTokens.filter((t) => !FEED_NOISE_TOKENS.has(t));
  const activeTokens = substantiveTokens.length > 0 ? substantiveTokens : normalizedTokens;

  const blocks = isRss
    ? [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => m[1])
    : [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map((m) => m[1]);

  for (const block of blocks) {
    const titleRaw = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? '';
    let linkRaw = '';
    if (isAtom) {
      const altHref =
        /<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["']/i.exec(block)?.[1] ||
        /<link[^>]+href=["']([^"']+)["']/i.exec(block)?.[1] ||
        /<id>([\s\S]*?)<\/id>/i.exec(block)?.[1] ||
        '';
      linkRaw = altHref;
    } else {
      linkRaw = /<link[^>]*>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? '';
    }
    const pubDateRaw =
      /<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] ||
      /<updated[^>]*>([\s\S]*?)<\/updated>/i.exec(block)?.[1] ||
      /<published[^>]*>([\s\S]*?)<\/published>/i.exec(block)?.[1] ||
      '';
    const descRaw =
      /<description[^>]*>([\s\S]*?)<\/description>/i.exec(block)?.[1] ||
      /<summary[^>]*>([\s\S]*?)<\/summary>/i.exec(block)?.[1] ||
      '';
    const sourceRaw = /<source[^>]*>([\s\S]*?)<\/source>/i.exec(block)?.[1] ?? '';

    const fullTitle = decodeXmlSimple(titleRaw);
    const url = decodeXmlSimple(linkRaw);
    const pubDate = decodeXmlSimple(pubDateRaw);
    const snippet = decodeXmlSimple(descRaw).slice(0, 260);
    let source = decodeXmlSimple(sourceRaw) || defaultSourceLabel;
    let title = fullTitle;

    const sepIdx = fullTitle.lastIndexOf(' - ');
    if (!sourceRaw && defaultSourceLabel === 'Google News' && sepIdx > 10) {
      source = fullTitle.slice(sepIdx + 3).trim();
      title = fullTitle.slice(0, sepIdx).trim();
    }

    if (!title || !url || !/^https?:\/\//i.test(url) || seenUrls.has(url)) continue;

    if (activeTokens.length > 0) {
      const hay = `${title} ${snippet}`.toLowerCase();
      const matched = activeTokens.some((tok) => matchesFeedToken(hay, tok));
      if (!matched) continue;
    }

    seenUrls.add(url);

    const istCheck = classifyIstFreshness(pubDate, referenceNowMs, 24, false);
    const ageHours = istCheck.ageHours;
    const publishedIso = istCheck.publishedIso;
    const freshness: ParsedFeedItem['freshness'] = istCheck.freshness;

    items.push({
      title,
      source,
      url,
      pubDate: pubDate || 'Date unavailable',
      publishedIso,
      ageHours,
      freshness,
      snippet: snippet || undefined,
      speculative: /\b(rumour|rumor|speculation|opinion|editorial|unconfirmed|alleged)\b/i.test(
        title
      ),
    });
  }

  return items.sort((a, b) => (a.ageHours ?? 99999) - (b.ageHours ?? 99999));
}

export function extractHtmlTitleAndReadableText(html: string): {
  title: string;
  description?: string;
  publishedAt?: string;
  excerpt: string;
} {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = decodeXmlSimple(titleMatch?.[1] ?? '').slice(0, 180) || 'Public Webpage';

  const descMatch =
    /<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([\s\S]*?)["']/i.exec(
      html
    );
  const description = descMatch?.[1] ? decodeXmlSimple(descMatch[1]).slice(0, 320) : undefined;

  const pubMatch =
    /<meta[^>]+(?:property|name)=["'](?:article:published_time|date|pubdate|DC\.date\.issued)["'][^>]+content=["']([^"']+)["']/i.exec(
      html
    );
  const publishedAt = pubMatch?.[1]?.trim();

  const bodyOnly = html
    .replace(/<(script|style|noscript|svg|header|footer|nav|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(?:p|div|h[1-6]|li|section|article|tr|br)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const lines = decodeXmlSimple(bodyOnly)
    .replace(/\s{2,}/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 30);

  const excerpt = lines.slice(0, 12).join(' ').slice(0, 2200);
  return { title, description, publishedAt, excerpt: excerpt || description || '' };
}

export class PublicSourceHealthMonitor {
  private metrics = new Map<string, PublicSourceMetric>();
  private hostLastHitMs = new Map<string, number>();
  private hostCooldownUntilMs = new Map<string, number>();
  private stats: PublicQuotaOptimizationStats = {
    totalQueries: 0,
    cacheHits: 0,
    duplicateQueriesAvoided: 0,
    rssItemsAggregated: 0,
    openDatasetHits: 0,
    publicDocumentsRead: 0,
    throttledHostWaits: 0,
    robotsDisallowedSkips: 0,
    lastUpdatedAt: new Date().toISOString(),
  };

  constructor() {
    for (const def of DEFAULT_PUBLIC_SOURCES) {
      this.metrics.set(def.id, {
        ...def,
        requests: 0,
        successes: 0,
        failures: 0,
        throttledCount: 0,
        robotsBlockedCount: 0,
      });
    }
  }

  canRequestHost(host: string, minIntervalMs = 1100, nowMs = Date.now()): {
    allowed: boolean;
    waitMs: number;
    reason?: string;
  } {
    const key = host.toLowerCase();
    const cooldownUntil = this.hostCooldownUntilMs.get(key) ?? 0;
    if (cooldownUntil > nowMs) {
      return {
        allowed: false,
        waitMs: cooldownUntil - nowMs,
        reason: 'Host in temporary rate-limit cooldown',
      };
    }
    const lastHit = this.hostLastHitMs.get(key) ?? 0;
    const elapsed = nowMs - lastHit;
    if (elapsed < minIntervalMs) {
      return {
        allowed: false,
        waitMs: minIntervalMs - elapsed,
        reason: 'Per-host request throttle active',
      };
    }
    return { allowed: true, waitMs: 0 };
  }

  async waitForHostSlot(host: string, minIntervalMs = 900, maxWaitMs = 1400): Promise<boolean> {
    const key = host.toLowerCase();
    const check = this.canRequestHost(key, minIntervalMs);
    if (check.allowed) {
      this.hostLastHitMs.set(key, Date.now());
      return true;
    }
    if (check.reason === 'Host in temporary rate-limit cooldown' || check.waitMs > maxWaitMs) {
      this.stats.throttledHostWaits += 1;
      return false;
    }
    this.stats.throttledHostWaits += 1;
    await new Promise((r) => setTimeout(r, check.waitMs));
    this.hostLastHitMs.set(key, Date.now());
    return true;
  }

  setHostCooldown(host: string, durationMs: number): void {
    const key = host.toLowerCase();
    this.hostCooldownUntilMs.set(key, Date.now() + Math.min(10 * 60 * 1000, Math.max(5000, durationMs)));
  }

  recordOutcome(
    sourceId: string,
    outcome: {
      ok: boolean;
      status?: PublicSourceStatus;
      error?: string;
      freshnessLabel?: string;
    }
  ): void {
    const rec = this.metrics.get(sourceId);
    if (!rec) return;
    const nowIso = new Date().toISOString();
    rec.requests += 1;
    rec.lastFetchedAt = nowIso;
    if (outcome.freshnessLabel) rec.lastFreshness = outcome.freshnessLabel;

    if (outcome.ok) {
      rec.successes += 1;
      rec.status = 'healthy';
      rec.lastError = undefined;
    } else {
      const nextStatus = outcome.status ?? 'unavailable';
      if (nextStatus === 'robots_disallowed') {
        rec.robotsBlockedCount += 1;
        this.stats.robotsDisallowedSkips += 1;
        // Respecting robots.txt means the reader itself is functioning properly
        rec.status = 'healthy';
      } else {
        rec.failures += 1;
        rec.status = nextStatus;
        if (nextStatus === 'throttled') rec.throttledCount += 1;
      }
      rec.lastError = outcome.error?.slice(0, 180);
    }
    this.stats.lastUpdatedAt = nowIso;
  }

  recordQuotaStat(patch: {
    queryIncrement?: number;
    cacheHit?: boolean;
    duplicateAvoided?: boolean;
    rssItems?: number;
    openDatasetHits?: number;
    publicDocumentsRead?: number;
  }): void {
    if (patch.queryIncrement) this.stats.totalQueries += patch.queryIncrement;
    if (patch.cacheHit) this.stats.cacheHits += 1;
    if (patch.duplicateAvoided) this.stats.duplicateQueriesAvoided += 1;
    if (patch.rssItems) this.stats.rssItemsAggregated += patch.rssItems;
    if (patch.openDatasetHits) this.stats.openDatasetHits += patch.openDatasetHits;
    if (patch.publicDocumentsRead) this.stats.publicDocumentsRead += patch.publicDocumentsRead;
    this.stats.lastUpdatedAt = new Date().toISOString();
  }

  getSnapshot(): {
    zeroApiKeyPolicy: true;
    sources: PublicSourceMetric[];
    optimization: PublicQuotaOptimizationStats;
  } {
    return {
      zeroApiKeyPolicy: true,
      sources: Array.from(this.metrics.values()).map((m) => ({ ...m })),
      optimization: { ...this.stats },
    };
  }
}
