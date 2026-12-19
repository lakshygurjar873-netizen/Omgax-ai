import { DirectExternalServiceLink, GroundingSource } from './types';
import { SituationalQueryMode } from './unifiedOrchestrator';
import { ExecutionModeId } from './activityStatus';

const EXPLICIT_SOURCES_REQUEST_RX =
  /\b(sources?|citations?|cite|references?|bibliography|which\s+websites?|where\s+did\s+you\s+get|proof|verify\s+sources)\b|(?:स्रोत|रेफरेंस|उद्धरण|कहाँ\s*से\s*मिला)/iu;

const EXPLICIT_LINKS_REQUEST_RX =
  /\b(links?|urls?|websites?|web\s+links?|give\s+(?:me\s+)?links?|show\s+(?:me\s+)?links?|original\s+articles?|open\s+(?:website|article|link)|video\s+urls?|image\s+urls?|youtube\s+links?)\b|(?:लिंक|वेबसाइट\s*लिंक|यूआरएल|आर्टिकल\s*लिंक)/iu;

export function isExplicitSourcesRequested(query: string): boolean {
  return EXPLICIT_SOURCES_REQUEST_RX.test(query);
}

export function isExplicitLinksRequested(query: string): boolean {
  return EXPLICIT_LINKS_REQUEST_RX.test(query);
}

export function shouldExposeSourcesPanel(params: {
  query: string;
  executionMode: ExecutionModeId;
  situationalMode: SituationalQueryMode;
  temporalIntent: 'current_news' | 'historical' | 'future_outlook' | 'general';
  isWeatherQuery: boolean;
  usedLiveWebResearch: boolean;
  sources: GroundingSource[] | undefined;
}): boolean {
  const {
    query,
    executionMode,
    situationalMode,
    temporalIntent,
    isWeatherQuery,
    usedLiveWebResearch,
    sources,
  } = params;

  if (!sources || sources.length === 0) return false;

  if (isExplicitSourcesRequested(query) || isExplicitLinksRequested(query)) {
    return true;
  }

  // Ordinary chat, math, coding, identity, casual, or personal memory should NOT show unnecessary source panels
  if (
    situationalMode === 'assistant_identity' ||
    situationalMode === 'conversational_casual' ||
    situationalMode === 'personal_memory' ||
    situationalMode === 'mathematics_local' ||
    situationalMode === 'location_maps'
  ) {
    return false;
  }

  if (executionMode === 'deep_research' && usedLiveWebResearch) return true;
  if (temporalIntent === 'current_news' || isWeatherQuery) return true;
  if (executionMode === 'web_search' && usedLiveWebResearch) return true;

  // For coding or general textbook explanations in Auto mode, suppress source panel unless deep research/live web explicitly used
  if (situationalMode === 'gemini_reasoning' && !usedLiveWebResearch) {
    return false;
  }

  return usedLiveWebResearch && (situationalMode === 'web_search_direct' || temporalIntent === 'future_outlook');
}

export function shouldExposeExternalNavigationCards(params: {
  query: string;
  isLocationMapsQuery: boolean;
  links?: DirectExternalServiceLink[];
}): boolean {
  if (!params.links || params.links.length === 0) return false;
  if (params.isLocationMapsQuery) return true;
  // Never show raw search-engine cards ("Brave News Search", "Google News Search", etc.) unless user explicitly asked for external search links
  return /\b(google\s+search|brave\s+search|perplexity|search\s+engine\s+links?)\b/i.test(params.query);
}

export function extractDomainFromUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function enrichGroundingSources(sources: GroundingSource[]): GroundingSource[] {
  const seen = new Set<string>();
  const out: GroundingSource[] = [];
  for (const s of sources) {
    if (!s?.url || !/^https?:\/\//i.test(s.url.trim())) continue;
    const cleanUrl = s.url.trim();
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    const domain = s.domain || extractDomainFromUrl(cleanUrl);
    const inferredPublisher =
      s.publisher ||
      (domain
        ? domain
            .split('.')[0]
            .replace(/[-_]/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase())
        : 'Web Source');
    out.push({
      title: (s.title || inferredPublisher || cleanUrl).trim(),
      url: cleanUrl,
      publisher: inferredPublisher,
      domain,
      publishedAt: s.publishedAt,
      snippet: s.snippet,
    });
  }
  return out;
}
