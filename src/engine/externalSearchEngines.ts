import { detectNewsIntent } from './newsIntelligence';
import {
  DirectExternalServiceLink,
  ExternalSearchServiceId,
  LanguageAnalysis,
  TaskCategory,
} from './types';

export type ExternalSearchIntentCategory =
  | 'location_navigation'
  | 'web_research'
  | 'current_news'
  | 'image_discovery'
  | 'video_discovery'
  | 'image_generation'
  | 'direct_ai';

export type MapsTravelMode = 'driving' | 'walking' | 'bicycling' | 'transit';

export interface LocationNavigationIntent {
  isLocationQuery: boolean;
  isDirectionsRequest: boolean;
  placeQuery: string;
  origin?: string;
  destination?: string;
  travelMode?: MapsTravelMode;
  confidence: number;
}

export interface ExternalServiceCapabilitySummary {
  zeroApiKeyPolicy: true;
  googleMapsUrlAvailable: boolean;
  braveSearchUrlAvailable: boolean;
  googleSearchUrlAvailable: boolean;
  perplexitySearchUrlAvailable: boolean;
  serpapiAvailableKeyFree: false;
}

export interface ExternalServiceRoutingPlan {
  intentCategory: ExternalSearchIntentCategory;
  selectedServices: ExternalSearchServiceId[];
  locationIntent?: LocationNavigationIntent;
  links: DirectExternalServiceLink[];
  rationale: string;
}

const CODE_OR_FIGURATIVE_MAP_EXCLUSION_REGEX =
  /\b(array\.prototype\.map|\.map\s*\(|hashmap|hash\s+map|sitemap|site\s+map|heatmap|heat\s+map|mind\s*map|roadmap|road\s*map|concept\s+map|memory\s+map|source\s+map|uv\s+map|bit\s*map|bitmap|reduce\s+and\s+map|map\s+over|map\s+function|map\s+method|geojson\s+schema)\b/i;

const EXPLICIT_LOCATION_OR_MAPS_REGEX =
  /\b(google\s+maps?|maps?\s+link|open\s+(?:in\s+)?maps?|show\s+(?:on\s+)?(?:google\s+)?maps?|directions?\s+(?:from|to|for)|route\s+(?:from|to|between)|distance\s+between|how\s+(?:far|to\s+reach|to\s+get\s+to)|navigate\s+to|navigation\s+to|nearby|near\s+me|nearest|restaurants?\s+(?:in|near)|hospitals?\s+(?:in|near)|hotels?\s+(?:in|near)|petrol\s+pump\s+(?:in|near)|atm\s+(?:in|near)|railway\s+station\s+(?:in|near)|airport\s+(?:in|near)|where\s+is\s+[a-z0-9\s]{3,}|locate\s+[a-z0-9\s]{3,}|find\s+location\s+of|on\s+google\s+maps|rasta\s+batao|kaise\s+(?:pahunche|pahunchu|jaye|jaaye|jaen)|kahan\s+hai|location\s+dikhao|google\s+maps\s+(?:pe|par)\s+dikhao|.{2,60}\s+se\s+.{2,60}\s+(?:tak\s+(?:route|rasta|directions?|dikhao)|(?:ka|ke|ki)\s+(?:google\s+maps?\s+)?(?:rasta|route|directions?)|ki\s+doori|(?:google\s+maps?\s+)?route\b|directions?\b))\b|(?:गूगल\s*मैप्स|मैप्स\s*पर|रास्ता\s*बताओ|कैसे\s*(?:जाएं|पहुँचें)|कहाँ\s*है|नज़दीकी|पास\s*(?:में|के))/iu;

export function isSafeExternalHttpUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeQueryFragment(value: string): string {
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

function stripLocationCommandScaffold(rawQuery: string): string {
  const cleaned = rawQuery
    .replace(
      /\b(show\s+me|show|open|search|find|locate|look\s+up|get|give\s+me|please|check|tell\s+me)\b/gi,
      ' '
    )
    .replace(/\b(on\s+google\s+maps|in\s+google\s+maps|via\s+google\s+maps|google\s+maps\s*(?:pe|par)?)\b/gi, ' ')
    .replace(/\b(where\s+is|location\s+of|maps?\s+link\s+for|kahan\s+hai|dikhao|batao|bataiye)\b/gi, ' ')
    .replace(/(?:गूगल\s*मैप्स|मैप्स\s*पर|दिखाओ|बताओ|कहाँ\s*है)/gu, ' ')
    .replace(/[?!.,'"]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.length >= 2 ? cleaned : normalizeQueryFragment(rawQuery);
}

function detectTravelMode(query: string): MapsTravelMode | undefined {
  if (/\b(walk|walking|on foot|paidal)\b/i.test(query)) return 'walking';
  if (/\b(transit|bus|metro|train|public transport)\b/i.test(query)) return 'transit';
  if (/\b(bicycle|bicycling|cycling|cycle)\b/i.test(query)) return 'bicycling';
  if (/\b(drive|driving|car|cab|taxi|road)\b/i.test(query)) return 'driving';
  return undefined;
}

function cleanEndpointPlace(raw: string): string {
  return raw
    .replace(
      /\b(on\s+google\s+maps|in\s+google\s+maps|via\s+google\s+maps|by\s+(?:car|road|train|bus|foot)|directions?|route|distance|rasta|map|link|please)\b/gi,
      ' '
    )
    .replace(/[?!.,'"]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

export function detectLocationNavigationIntent(rawQuery: string): LocationNavigationIntent {
  const query = normalizeQueryFragment(rawQuery);
  if (!query || CODE_OR_FIGURATIVE_MAP_EXCLUSION_REGEX.test(query)) {
    return {
      isLocationQuery: false,
      isDirectionsRequest: false,
      placeQuery: '',
      confidence: 0,
    };
  }

  const matchesLocationRegex = EXPLICIT_LOCATION_OR_MAPS_REGEX.test(query);
  if (!matchesLocationRegex) {
    return {
      isLocationQuery: false,
      isDirectionsRequest: false,
      placeQuery: '',
      confidence: 0,
    };
  }

  // Avoid stealing coding/encyclopedic questions unless they genuinely ask about places/maps/routes
  if (
    /\b(what is a|define|explain|algorithm|syntax|implementation)\b/i.test(query) &&
    !/\b(google\s+maps?|directions?|route\s+(?:from|to|between)|distance\s+between|near\s+me)\b/i.test(query)
  ) {
    return {
      isLocationQuery: false,
      isDirectionsRequest: false,
      placeQuery: '',
      confidence: 0,
    };
  }

  const travelMode = detectTravelMode(query);

  // Pattern 1: "from <origin> to <destination>"
  const fromToMatch =
    /\bfrom\s+(.{2,90}?)\s+to\s+(.{2,90}?)(?:\s+(?:on|in|via)\s+google\s+maps|\s+directions|\s+route|\s+by\s+\w+|[?!.]*$|$)/i.exec(
      query
    );
  if (fromToMatch?.[1] && fromToMatch?.[2]) {
    const origin = cleanEndpointPlace(fromToMatch[1]);
    const destination = cleanEndpointPlace(fromToMatch[2]);
    if (origin.length >= 2 && destination.length >= 2) {
      return {
        isLocationQuery: true,
        isDirectionsRequest: true,
        placeQuery: `${origin} to ${destination}`,
        origin,
        destination,
        travelMode,
        confidence: 0.94,
      };
    }
  }

  // Pattern 2: "between <origin> and <destination>"
  const betweenMatch =
    /\b(?:route|distance|directions?)\s+between\s+(.{2,80}?)\s+and\s+(.{2,80}?)(?:\s+(?:on|in|via)\s+google\s+maps|[?!.]*$|$)/i.exec(
      query
    );
  if (betweenMatch?.[1] && betweenMatch?.[2]) {
    const origin = cleanEndpointPlace(betweenMatch[1]);
    const destination = cleanEndpointPlace(betweenMatch[2]);
    if (origin.length >= 2 && destination.length >= 2) {
      return {
        isLocationQuery: true,
        isDirectionsRequest: true,
        placeQuery: `${origin} to ${destination}`,
        origin,
        destination,
        travelMode,
        confidence: 0.92,
      };
    }
  }

  // Pattern 3: Hindi / Hinglish "<origin> se <destination> (tak|ka rasta|ka Google Maps route|route)"
  const seTakMatch =
    /^(.{2,70}?)\s+se\s+(.{2,70}?)\s+(?:tak|(?:ka|ke|ki)\s+(?:google\s+maps?\s+)?(?:rasta|route|directions?)|ki\s+doori|(?:google\s+maps?\s+)?route|directions?)\b/i.exec(
      query
    );
  if (seTakMatch?.[1] && seTakMatch?.[2]) {
    const origin = cleanEndpointPlace(seTakMatch[1]);
    const destination = cleanEndpointPlace(seTakMatch[2]);
    if (origin.length >= 2 && destination.length >= 2) {
      return {
        isLocationQuery: true,
        isDirectionsRequest: true,
        placeQuery: `${origin} to ${destination}`,
        origin,
        destination,
        travelMode,
        confidence: 0.9,
      };
    }
  }

  // Pattern 4: Destination-only directions ("directions to X", "how to get to X", "route to X")
  const destOnlyMatch =
    /\b(?:directions?\s+(?:to|for)|route\s+(?:to|for)|navigate\s+to|navigation\s+to|how\s+to\s+(?:reach|get\s+to))\s+(.{2,100}?)(?:\s+(?:on|in|via)\s+google\s+maps|[?!.]*$|$)/i.exec(
      query
    );
  if (destOnlyMatch?.[1]) {
    const destination = cleanEndpointPlace(destOnlyMatch[1]);
    if (destination.length >= 2) {
      return {
        isLocationQuery: true,
        isDirectionsRequest: true,
        placeQuery: destination,
        destination,
        travelMode,
        confidence: 0.89,
      };
    }
  }

  // Pattern 5: Place / nearby / "where is" / "on Google Maps"
  const placeQuery = stripLocationCommandScaffold(query);
  return {
    isLocationQuery: true,
    isDirectionsRequest: /\b(directions?|route|rasta|navigate|how\s+to\s+reach)\b/i.test(query),
    placeQuery,
    confidence: 0.86,
  };
}

export function buildGoogleMapsSearchUrl(placeQuery: string): string {
  const clean = normalizeQueryFragment(placeQuery);
  if (!clean) return 'https://www.google.com/maps/';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}

export function buildGoogleMapsDirectionsUrl(params: {
  origin?: string;
  destination: string;
  travelMode?: MapsTravelMode;
}): string {
  const dest = normalizeQueryFragment(params.destination);
  if (!dest) return 'https://www.google.com/maps/';
  const qs = new URLSearchParams({ api: '1', destination: dest });
  if (params.origin && normalizeQueryFragment(params.origin)) {
    qs.set('origin', normalizeQueryFragment(params.origin));
  }
  if (params.travelMode) {
    qs.set('travelmode', params.travelMode);
  }
  return `https://www.google.com/maps/dir/?${qs.toString()}`;
}

export function buildBraveSearchUrl(
  query: string,
  subType: 'web' | 'images' | 'news' = 'web'
): string {
  const clean = normalizeQueryFragment(query);
  const basePath =
    subType === 'images'
      ? 'https://search.brave.com/images'
      : subType === 'news'
        ? 'https://search.brave.com/news'
        : 'https://search.brave.com/search';
  if (!clean) return 'https://search.brave.com/';
  return `${basePath}?q=${encodeURIComponent(clean)}`;
}

export function buildGoogleSearchUrl(
  query: string,
  subType: 'web' | 'images' | 'news' | 'videos' = 'web'
): string {
  const clean = normalizeQueryFragment(query);
  if (!clean) return 'https://www.google.com/search';
  const qs = new URLSearchParams({ q: clean });
  if (subType === 'images') {
    qs.set('tbm', 'isch');
  } else if (subType === 'news') {
    qs.set('tbm', 'nws');
  } else if (subType === 'videos') {
    qs.set('tbm', 'vid');
  }
  return `https://www.google.com/search?${qs.toString()}`;
}

export function buildGoogleHomeUrl(): string {
  return 'https://www.google.com';
}

export function buildPerplexitySearchUrl(query = ''): string {
  const clean = normalizeQueryFragment(query);
  if (!clean) return 'https://www.perplexity.ai/';
  return `https://www.perplexity.ai/search?q=${encodeURIComponent(clean)}`;
}

export function buildSerpApiReferenceUrl(): string {
  return 'https://serpapi.com/';
}

const MEDIA_CREATION_VERB_REGEX =
  /\b(generate|create|draw|paint|sketch|render|illustrate|design|make\s+an?\s+(?:image|photo|picture|video|clip|animation)|banao|banaye|bana\s+do|tayyar\s+karo)\b/i;

const EXPLICIT_DISCOVERY_OVERRIDE_REGEX = /\b(find|search|discover|url|urls|links?|existing)\b/i;

export function isExplicitImageDiscoveryRequest(query: string): boolean {
  if (MEDIA_CREATION_VERB_REGEX.test(query) && !EXPLICIT_DISCOVERY_OVERRIDE_REGEX.test(query)) {
    return false;
  }
  return /\b(find|search|show|get|fetch|discover|give\s+me)\b[\s\S]{0,45}\b(image\s+urls?|images?|photos?|pictures?|pics?|wallpapers?)\b|\b(images?|photos?|pictures?)\s+(?:of|for)\b/i.test(
    query
  );
}

export function isExplicitVideoDiscoveryRequest(query: string): boolean {
  if (MEDIA_CREATION_VERB_REGEX.test(query) && !EXPLICIT_DISCOVERY_OVERRIDE_REGEX.test(query)) {
    return false;
  }
  return /\b(find|search|show|get|fetch|watch|discover|give\s+me)\b[\s\S]{0,45}\b(video\s+urls?|videos?|youtube|tutorials?|clips?|documentaries?)\b|\b(videos?|youtube)\s+(?:of|for|about|on)\b/i.test(
    query
  );
}

export function planExternalServiceRouting(params: {
  query: string;
  category?: TaskCategory;
  situationalMode?: string;
  isMediaGeneration?: boolean;
  isNewsQuery?: boolean;
  isImageDiscovery?: boolean;
  isVideoDiscovery?: boolean;
  forceExternalSearchLinks?: boolean;
  capabilities?: Partial<ExternalSearchServiceCapabilityInput>;
}): ExternalServiceRoutingPlan {
  const query = normalizeQueryFragment(params.query);

  if (params.isMediaGeneration) {
    return {
      intentCategory: 'image_generation',
      selectedServices: [],
      links: [],
      rationale: 'Media creation routed to OMEGAX Local Media Studio without external search calls.',
    };
  }

  if (
    params.situationalMode === 'assistant_identity' ||
    params.situationalMode === 'conversational_casual' ||
    params.situationalMode === 'personal_memory' ||
    params.situationalMode === 'mathematics_local'
  ) {
    return {
      intentCategory: 'direct_ai',
      selectedServices: [],
      links: [],
      rationale: 'Identity, casual conversation, personal memory, and local math never invoke external search URLs.',
    };
  }

  const mentionsMaps = /\b(google\s+maps?|maps?)\b/i.test(query);
  const mentionsBrave = /\b(brave\s*search|search\.brave\.com|\bbrave\b)/i.test(query);
  const mentionsGoogleSearch = /\b(google\s*search|www\.google\.com(?:\/search)?)\b/i.test(query);
  const mentionsPerplexity = /\b(perplexity(?:\.ai)?)\b/i.test(query);

  const locationIntent = detectLocationNavigationIntent(query);
  if (locationIntent.isLocationQuery) {
    const links: DirectExternalServiceLink[] = [];
    if (locationIntent.isDirectionsRequest && locationIntent.destination) {
      links.push({
        service: 'google_maps',
        label: locationIntent.origin
          ? `Directions: ${locationIntent.origin} to ${locationIntent.destination}`
          : `Directions to ${locationIntent.destination}`,
        url: buildGoogleMapsDirectionsUrl({
          origin: locationIntent.origin,
          destination: locationIntent.destination,
          travelMode: locationIntent.travelMode,
        }),
        mode: 'directions',
        requiresApiKey: false,
        note: 'Opens official Google Maps directions directly with zero API keys.',
      });
    }

    const searchTarget = locationIntent.destination || locationIntent.placeQuery || query;
    links.push({
      service: 'google_maps',
      label: `View "${searchTarget}" on Google Maps`,
      url: buildGoogleMapsSearchUrl(searchTarget),
      mode: 'place_search',
      requiresApiKey: false,
      note: 'Direct keyless Google Maps place/location search URL.',
    });

    const selectedServices: ExternalSearchServiceId[] = ['google_maps'];
    if (mentionsBrave) {
      selectedServices.push('brave_search');
      links.push({
        service: 'brave_search',
        label: `Search Brave for "${searchTarget}"`,
        url: buildBraveSearchUrl(searchTarget, 'web'),
        mode: 'web_search',
        requiresApiKey: false,
      });
    }
    if (mentionsGoogleSearch && !mentionsMaps) {
      selectedServices.push('google_search');
      links.push({
        service: 'google_search',
        label: `Search Google for "${searchTarget}"`,
        url: buildGoogleSearchUrl(searchTarget, 'web'),
        mode: 'web_search',
        requiresApiKey: false,
      });
    }

    return {
      intentCategory: 'location_navigation',
      selectedServices,
      locationIntent,
      links,
      rationale: 'Location/navigation query routed selectively to Google Maps official direct URLs.',
    };
  }

  const imageDiscoveryDetected =
    Boolean(params.isImageDiscovery) || isExplicitImageDiscoveryRequest(query);

  if (imageDiscoveryDetected) {
    const cleanTopic =
      query
        .replace(/\b(find|search|show|get|fetch|me|url|urls|links?)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim() || query;
    const links: DirectExternalServiceLink[] = [
      {
        service: 'brave_search',
        label: `Brave Image Search: ${cleanTopic}`,
        url: buildBraveSearchUrl(cleanTopic, 'images'),
        mode: 'image_search',
        requiresApiKey: false,
        note: 'Direct public Brave Search image results URL (keyless).',
      },
      {
        service: 'google_search',
        label: `Google Image Search: ${cleanTopic}`,
        url: buildGoogleSearchUrl(cleanTopic, 'images'),
        mode: 'image_search',
        requiresApiKey: false,
        note: 'Direct Google Image Search browser URL (keyless).',
      },
    ];
    return {
      intentCategory: 'image_discovery',
      selectedServices: ['brave_search', 'google_search'],
      links,
      rationale: 'Existing image discovery routed selectively to keyless image search & direct URLs.',
    };
  }

  const videoDiscoveryDetected =
    Boolean(params.isVideoDiscovery) || isExplicitVideoDiscoveryRequest(query);

  if (videoDiscoveryDetected) {
    const cleanTopic =
      query
        .replace(/\b(find|search|show|get|fetch|me|url|urls|links?)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim() || query;
    const links: DirectExternalServiceLink[] = [
      {
        service: 'google_search',
        label: `Google Video Search: ${cleanTopic}`,
        url: buildGoogleSearchUrl(cleanTopic, 'videos'),
        mode: 'web_search',
        requiresApiKey: false,
        note: 'Direct Google Video Search URL (keyless); YouTube & Internet Archive also searched publicly.',
      },
      {
        service: 'brave_search',
        label: `Brave Web/Video Search: ${cleanTopic}`,
        url: buildBraveSearchUrl(cleanTopic, 'web'),
        mode: 'web_search',
        requiresApiKey: false,
        note: 'Direct public Brave Search browser URL (keyless).',
      },
    ];
    return {
      intentCategory: 'video_discovery',
      selectedServices: ['google_search', 'brave_search'],
      links,
      rationale: 'Video discovery intent routed to public video feeds & keyless browser URLs.',
    };
  }

  const newsPlan = detectNewsIntent(query);
  const newsDetected = Boolean(params.isNewsQuery) || newsPlan.isNewsQuery;

  if (newsDetected) {
    const cleanNewsQuery = (
      newsPlan.generatedSearchQueries[0]?.replace(/\s+when:\S+/gi, '').trim() ||
      newsPlan.cleanTopic ||
      query
    ).slice(0, 120);
    const links: DirectExternalServiceLink[] = [
      {
        service: 'brave_search',
        label: `Brave News: ${cleanNewsQuery}`,
        url: buildBraveSearchUrl(cleanNewsQuery, 'news'),
        mode: 'news_search',
        requiresApiKey: false,
        note: 'Direct Brave News browser search link (zero API keys).',
      },
      {
        service: 'google_search',
        label: `Google News Search: ${cleanNewsQuery}`,
        url: buildGoogleSearchUrl(cleanNewsQuery, 'news'),
        mode: 'news_search',
        requiresApiKey: false,
        note: 'Direct Google News vertical browser link (zero API keys).',
      },
    ];
    return {
      intentCategory: 'current_news',
      selectedServices: ['brave_search', 'google_search'],
      links,
      rationale: 'Current affairs/news query routed to aggregated public RSS feeds + keyless news browser URLs.',
    };
  }

  const webSearchIntent =
    Boolean(params.forceExternalSearchLinks) ||
    params.situationalMode === 'web_search_direct' ||
    mentionsBrave ||
    mentionsGoogleSearch ||
    mentionsPerplexity ||
    params.category === 'deep_research';

  if (webSearchIntent) {
    const selectedServices: ExternalSearchServiceId[] = [];
    const links: DirectExternalServiceLink[] = [];

    const explicitEngineOnly = mentionsBrave || mentionsGoogleSearch || mentionsPerplexity;
    const includeBrave = mentionsBrave || !explicitEngineOnly;
    const includeGoogle = mentionsGoogleSearch || !explicitEngineOnly;
    const includePerplexity = mentionsPerplexity || !explicitEngineOnly;

    if (includeBrave) {
      selectedServices.push('brave_search');
      links.push({
        service: 'brave_search',
        label: `Open on Brave Search: ${query}`,
        url: buildBraveSearchUrl(query, 'web'),
        mode: 'web_search',
        requiresApiKey: false,
        note: 'Direct public Brave Search browser URL (no API key required).',
      });
    }

    if (includeGoogle) {
      selectedServices.push('google_search');
      links.push({
        service: 'google_search',
        label: `Open on Google Search: ${query}`,
        url: buildGoogleSearchUrl(query, 'web'),
        mode: 'web_search',
        requiresApiKey: false,
        note: 'Direct encoded Google Search browser URL (https://www.google.com, no API key required).',
      });
    }

    if (includePerplexity) {
      selectedServices.push('perplexity_search');
      links.push({
        service: 'perplexity_search',
        label: `Ask on Perplexity AI: ${query}`,
        url: buildPerplexitySearchUrl(query),
        mode: 'web_search',
        requiresApiKey: false,
        note: 'Direct Perplexity AI browser search URL (https://www.perplexity.ai, zero API key required).',
      });
    }

    return {
      intentCategory: 'web_research',
      selectedServices,
      links,
      rationale: 'Web research intent routed to key-free public search feeds + direct Google/Perplexity/Brave browser URLs.',
    };
  }

  return {
    intentCategory: 'direct_ai',
    selectedServices: [],
    links: [],
    rationale: 'General knowledge, identity, casual chat, coding, or math handled directly without unnecessary search.',
  };
}

export interface ExternalSearchServiceCapabilityInput {
  zeroApiKeyPolicy?: boolean;
}

export function buildKeylessMapsResponseText(params: {
  query: string;
  language: LanguageAnalysis;
  locationIntent: LocationNavigationIntent;
  links: DirectExternalServiceLink[];
}): string {
  const { locationIntent, language, links } = params;
  const target = locationIntent.destination || locationIntent.placeQuery || params.query;
  const dirLink = links.find((l) => l.mode === 'directions');
  const placeLink = links.find((l) => l.mode === 'place_search');

  const disclaimerEn =
    'Note: OMEGAX uses official keyless Google Maps URLs so you can view live map pins, distances, traffic, and turn-by-turn routes in your browser—no live Places ratings, coordinates, or ETAs are fabricated here.';

  const disclaimerHi =
    'नोट: OMEGAX आधिकारिक बिना-API-key Google Maps लिंक सीधे खोलता है ताकि आप ब्राउज़र में लाइव पिन, दूरी, ट्रैफ़िक और रूट देख सकें—यहाँ कोई नकली ETA या Places डेटा नहीं बनाया गया है।';

  const disclaimerHinglish =
    'Note: OMEGAX official keyless Google Maps URLs use karta hai taaki aap browser me live pins, distance, traffic aur route dekh sakein—yahan koi fake ETA ya Places data nahi banaya gaya hai.';

  if (language.language === 'hindi') {
    const lines = [
      locationIntent.isDirectionsRequest && locationIntent.origin
        ? `**${locationIntent.origin}** से **${locationIntent.destination}** के लिए Google Maps रूट तैयार है:`
        : `**${target}** के लिए Google Maps लिंक तैयार है:`,
    ];
    if (dirLink) lines.push(`- [दिशा-निर्देश खोलें (Google Maps Directions)](${dirLink.url})`);
    if (placeLink) lines.push(`- [मैप पर स्थान देखें (Google Maps Search)](${placeLink.url})`);
    lines.push('', disclaimerHi);
    return lines.join('\n');
  }

  if (language.language === 'hinglish') {
    const lines = [
      locationIntent.isDirectionsRequest && locationIntent.origin
        ? `**${locationIntent.origin}** se **${locationIntent.destination}** ke liye Google Maps directions ready hain:`
        : `**${target}** ke liye Google Maps direct link ready hai:`,
    ];
    if (dirLink) lines.push(`- [Google Maps Directions Kholen](${dirLink.url})`);
    if (placeLink) lines.push(`- [Google Maps Par Location Dekhen](${placeLink.url})`);
    lines.push('', disclaimerHinglish);
    return lines.join('\n');
  }

  const lines = [
    locationIntent.isDirectionsRequest && locationIntent.origin
      ? `Google Maps directions from **${locationIntent.origin}** to **${locationIntent.destination}** are ready:`
      : `Direct Google Maps link for **${target}** is ready:`,
  ];
  if (dirLink) lines.push(`- [Open Directions in Google Maps](${dirLink.url})`);
  if (placeLink) lines.push(`- [Search "${target}" on Google Maps](${placeLink.url})`);
  lines.push('', disclaimerEn);
  return lines.join('\n');
}
