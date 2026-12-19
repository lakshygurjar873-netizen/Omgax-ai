import fs from 'node:fs';
import path from 'node:path';
import { ImageSearchResult, LanguageCode } from '../engine/types';
import {
  VisualNeedPlan,
  selectRelevantVisuals,
} from '../engine/visualIntelligence';
import {
  fetchDuckDuckGoImages,
  fetchWikimediaCommonsImages,
} from './liveWebSearch';
import { generateNativeAiImageDetailed } from './geminiService';
import { generateLocalPngBuffer } from './localMediaGenerator';

const VISUAL_CACHE_TTL_MS = 20 * 60 * 1000;
const MAX_VISUAL_CACHE_ENTRIES = 120;

interface CachedVisualResult {
  images: ImageSearchResult[];
  visualNotice?: string;
  cachedAtMs: number;
}

const visualSearchCache = new Map<string, CachedVisualResult>();

interface WikipediaSearchResponse {
  query?: {
    pages?: Record<
      string,
      {
        title?: string;
        fullurl?: string;
        canonicalurl?: string;
        thumbnail?: { source?: string; width?: number; height?: number };
        original?: { source?: string; width?: number; height?: number };
      }
    >;
  };
}

export async function fetchWikipediaRestSummaryImage(
  topic: string
): Promise<{ hits: ImageSearchResult[]; error?: string }> {
  const cleanTopic = topic
    .replace(/[?!।]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanTopic) return { hits: [] };

  // Wikipedia REST summary expects Title_Case slug for reliable exact redirects
  const slug = cleanTopic
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join('_');
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2800);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'OMEGAX-VisualIntelligence/1.0 (https://omegax.local)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { hits: [], error: `Wikipedia REST HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      title?: string;
      type?: string;
      thumbnail?: { source?: string; width?: number; height?: number };
      originalimage?: { source?: string; width?: number; height?: number };
      content_urls?: { desktop?: { page?: string } };
    };
    if (json.type === 'disambiguation') return { hits: [] };
    const img = json.thumbnail?.source || json.originalimage?.source;
    const thumb = json.thumbnail?.source || json.originalimage?.source;
    const pageUrl =
      json.content_urls?.desktop?.page ||
      `https://en.wikipedia.org/wiki/${encodeURIComponent(slug)}`;
    if (!img || !thumb || !json.title) return { hits: [] };
    if (/\.svg(?:\?|$)/i.test(img)) return { hits: [] };
    return {
      hits: [
        {
          title: json.title,
          imageUrl: img,
          thumbnailUrl: thumb,
          pageUrl,
          source: 'Wikipedia Commons',
          width: json.thumbnail?.width ?? json.originalimage?.width,
          height: json.thumbnail?.height ?? json.originalimage?.height,
          originType: 'web_search',
        },
      ],
    };
  } catch (err) {
    return {
      hits: [],
      error: err instanceof Error ? err.message : 'Wikipedia REST failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOpenverseImages(
  query: string
): Promise<{ hits: ImageSearchResult[]; error?: string }> {
  const cleanQuery = query.replace(/[?!।]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!cleanQuery) return { hits: [] };

  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
    cleanQuery
  )}&page_size=6`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3200);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'OMEGAX-VisualIntelligence/1.0 (https://omegax.local)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { hits: [], error: `Openverse HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        thumbnail?: string;
        foreign_landing_url?: string;
        width?: number;
        height?: number;
        source?: string;
      }>;
    };
    const hits: ImageSearchResult[] = [];
    for (const item of json.results ?? []) {
      const img = (item.url || '').trim();
      const thumb = (item.thumbnail || item.url || '').trim();
      const pageUrl = (item.foreign_landing_url || item.url || '').trim();
      if (!img || !pageUrl) continue;
      hits.push({
        title: (item.title || cleanQuery).slice(0, 110),
        imageUrl: img,
        thumbnailUrl: thumb || img,
        pageUrl,
        source: item.source ? `Openverse · ${item.source}` : 'Openverse',
        width: item.width,
        height: item.height,
        originType: 'web_search',
      });
    }
    return { hits };
  } catch (err) {
    return {
      hits: [],
      error: err instanceof Error ? err.message : 'Openverse image lookup failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWikipediaPageImages(
  query: string
): Promise<{ hits: ImageSearchResult[]; error?: string }> {
  const cleanQuery = query.replace(/[?!।]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!cleanQuery) return { hits: [] };

  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrnamespace=0&gsrlimit=6&gsrsearch=${encodeURIComponent(
    cleanQuery
  )}&prop=pageimages|info&piprop=original|thumbnail&pithumbsize=900&inprop=url&format=json&origin=*`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3200);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'OMEGAX-VisualIntelligence/1.0 (https://omegax.local)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { hits: [], error: `Wikipedia API HTTP ${res.status}` };
    }
    const json = (await res.json()) as WikipediaSearchResponse;
    const pages = Object.values(json.query?.pages ?? {});
    const hits: ImageSearchResult[] = [];
    for (const p of pages) {
      const img = p.thumbnail?.source || p.original?.source;
      const thumb = p.thumbnail?.source || p.original?.source;
      const pageUrl = p.fullurl || p.canonicalurl || `https://en.wikipedia.org/wiki/${encodeURIComponent((p.title || '').replace(/\s+/g, '_'))}`;
      if (!img || !thumb || !p.title) continue;
      if (/\.svg(?:\?|$)/i.test(img)) continue;
      hits.push({
        title: p.title,
        imageUrl: img,
        thumbnailUrl: thumb,
        pageUrl,
        source: 'Wikipedia Commons',
        width: p.thumbnail?.width ?? p.original?.width,
        height: p.thumbnail?.height ?? p.original?.height,
        originType: 'web_search',
      });
    }
    return { hits };
  } catch (err) {
    return {
      hits: [],
      error: err instanceof Error ? err.message : 'Wikipedia image lookup failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface ResolveAutomaticVisualsResult {
  images: ImageSearchResult[];
  visualNotice?: string;
}

export async function resolveAutomaticVisuals(params: {
  query: string;
  plan: VisualNeedPlan;
  language: LanguageCode;
  allowWebSearch: boolean;
  allowCreativeGeneration: boolean;
  offlineMode: boolean;
  publicOrigin?: string;
  workspaceRoot?: string;
}): Promise<ResolveAutomaticVisualsResult> {
  if (!params.plan.shouldAttachVisuals) {
    return { images: [] };
  }

  const primarySearch = (params.plan.searchQueries[0] || params.query).trim();
  const cacheKey = `${params.plan.visualCategory}::${primarySearch.toLowerCase()}::${params.plan.maxImages}`;
  const now = Date.now();
  const cached = visualSearchCache.get(cacheKey);
  if (cached && now - cached.cachedAtMs < VISUAL_CACHE_TTL_MS) {
    visualSearchCache.delete(cacheKey);
    visualSearchCache.set(cacheKey, cached);
    return { images: cached.images, visualNotice: cached.visualNotice };
  }

  const allCandidates: ImageSearchResult[] = [];

  if (params.allowWebSearch && !params.offlineMode) {
    const fallbackSearch = params.plan.searchQueries[1] || primarySearch;
    const primaryWikiQuery = primarySearch
      .replace(/\s+(?:diagram|chart\s+analytics|UI\s+design|design)$/i, '')
      .trim();
    const openverseQuery =
      params.plan.visualCategory === 'design_ui' || params.plan.visualCategory === 'ai_tech'
        ? primarySearch
        : primaryWikiQuery || fallbackSearch;

    const withTimeout = <T>(p: Promise<T>, fallback: T, ms = 3600): Promise<T> =>
      Promise.race([
        p,
        new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
      ]);

    const primarySettled = await Promise.allSettled([
      withTimeout(fetchWikipediaRestSummaryImage(primaryWikiQuery || fallbackSearch), { hits: [] }, 2800),
      withTimeout(fetchOpenverseImages(openverseQuery), { hits: [] }, 3200),
      withTimeout(fetchDuckDuckGoImages(primarySearch), { hits: [] }, 3400),
    ]);

    for (const res of primarySettled) {
      if (res.status === 'fulfilled' && Array.isArray(res.value.hits)) {
        allCandidates.push(...res.value.hits);
      }
    }

    const earlySelected = selectRelevantVisuals({
      query: params.query,
      visualCategory: params.plan.visualCategory,
      candidates: allCandidates,
      maxImages: params.plan.maxImages,
    });

    // Only hit MediaWiki search API & Commons if fast primary providers found zero relevant hits
    if (earlySelected.length === 0) {
      const secondarySettled = await Promise.allSettled([
        withTimeout(fetchWikipediaPageImages(fallbackSearch), { hits: [] }, 3000),
        withTimeout(fetchWikimediaCommonsImages(primaryWikiQuery || fallbackSearch), { hits: [] }, 3000),
      ]);
      for (const res of secondarySettled) {
        if (res.status === 'fulfilled' && Array.isArray(res.value.hits)) {
          allCandidates.push(...res.value.hits);
        }
      }
    }
  }

  let selected = selectRelevantVisuals({
    query: params.query,
    visualCategory: params.plan.visualCategory,
    candidates: allCandidates,
    maxImages: params.plan.maxImages,
  });

  let visualNotice: string | undefined;

  // Honest AI image generation ONLY when explicitly requested AND search found 0 crisp visuals
  if (
    selected.length === 0 &&
    params.plan.explicitVisualAsk &&
    !params.plan.shouldGenerateChart &&
    params.allowCreativeGeneration &&
    !params.offlineMode
  ) {
    try {
      const detailedNative = await Promise.race([
        generateNativeAiImageDetailed({
          prompt: `Clean, accurate educational visual illustration for: ${primarySearch}`,
          aspectRatio: '16:9',
        }),
        new Promise<{ image: null; requiresPaidKey: boolean; errorReason?: string }>((resolve) =>
          setTimeout(
            () => resolve({ image: null, requiresPaidKey: false, errorReason: 'Native AI image timeout' }),
            16000
          )
        ),
      ]);

      const genDir = params.workspaceRoot
        ? path.resolve(params.workspaceRoot, '.omegax-workspace', 'generated')
        : null;

      if (detailedNative.image?.base64Data && genDir) {
        fs.mkdirSync(genDir, { recursive: true });
        const ext = detailedNative.image.mimeType.includes('jpeg')
          ? 'jpg'
          : detailedNative.image.mimeType.includes('webp')
            ? 'webp'
            : 'png';
        const fileName = `gen-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
        fs.writeFileSync(
          path.join(genDir, fileName),
          Buffer.from(detailedNative.image.base64Data, 'base64')
        );
        const relUrl = `/api/media/generated/${fileName}`;
        const absUrl = params.publicOrigin ? `${params.publicOrigin}${relUrl}` : relUrl;
        selected = [
          {
            title: primarySearch.slice(0, 72),
            imageUrl: absUrl,
            thumbnailUrl: absUrl,
            pageUrl: absUrl,
            source: detailedNative.image.generator,
            originType: 'ai_generated',
          },
        ];
      } else {
        // Render local educational scene PNG cleanly so visual requests still deliver a real non-broken image
        if (genDir) {
          fs.mkdirSync(genDir, { recursive: true });
          const localPng = await generateLocalPngBuffer({
            prompt: primarySearch,
            aspectRatio: '16:9',
          });
          const fileName = `gen-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`;
          fs.writeFileSync(path.join(genDir, fileName), localPng.buffer);
          const relUrl = `/api/media/generated/${fileName}`;
          const absUrl = params.publicOrigin ? `${params.publicOrigin}${relUrl}` : relUrl;
          selected = [
            {
              title: primarySearch.slice(0, 72),
              imageUrl: absUrl,
              thumbnailUrl: absUrl,
              pageUrl: absUrl,
              source: 'OMEGAX Local Visual Studio',
              originType: 'web_search',
            },
          ];
        }
        visualNotice = detailedNative.requiresPaidKey
          ? params.language === 'hindi'
            ? 'नेटिव Gemini AI इमेज मॉडल (gemini-3.1-flash-lite-image / nano-banana) के लिए पेड Gemini API टियर आवश्यक है; लोकल विज़ुअल इलस्ट्रेशन तैयार किया गया है।'
            : params.language === 'hinglish'
              ? 'Native Gemini AI image model (gemini-3.1-flash-lite-image / nano-banana) ke liye Paid Gemini API tier zaroori hai; local visual illustration render kiya gaya hai.'
              : 'Native Gemini AI image generation (gemini-3.1-flash-lite-image / nano-banana) requires a Paid Gemini API key tier; rendered a local visual illustration instead.'
          : detailedNative.errorReason;
      }
    } catch {
      // Non-blocking fallback
    }
  }

  if (selected.length > 0) {
    if (visualSearchCache.size >= MAX_VISUAL_CACHE_ENTRIES) {
      const oldest = visualSearchCache.keys().next().value;
      if (oldest) visualSearchCache.delete(oldest);
    }
    visualSearchCache.set(cacheKey, {
      images: selected,
      visualNotice,
      cachedAtMs: now,
    });
  }

  return { images: selected, visualNotice };
}
