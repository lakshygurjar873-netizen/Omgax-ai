export interface VerifiedUrlInput {
  sources?: Array<{ url?: string }>;
  externalLinks?: Array<{ url?: string }>;
  images?: Array<{ imageUrl?: string; pageUrl?: string }>;
  videos?: Array<{ videoUrl?: string; sourceUrl?: string }>;
  generatedMedia?: Array<{ url?: string }>;
  userQuery?: string;
  extraUrls?: string[];
}

export interface UrlSanitizeResult {
  text: string;
  strippedUrls: string[];
}

const TRAILING_PUNCT_RE = /[.,;:!?'"\])}>।]+$/;
const FENCED_CODE_RE = /```[\s\S]*?```/g;
const INLINE_CODE_RE = /`[^`\n]+`/g;
const MARKDOWN_LINK_RE = /\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const BARE_URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;

export function normalizeComparableUrl(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim().replace(TRAILING_PUNCT_RE, '');
  if (!trimmed) return null;
  const candidate = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!host || !host.includes('.')) return null;
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${host}${pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

export function extractHttpUrlsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(BARE_URL_RE) ?? [];
  return matches.map((m) => m.replace(TRAILING_PUNCT_RE, '')).filter(Boolean);
}

export function buildVerifiedUrlSet(input: VerifiedUrlInput): Set<string> {
  const verified = new Set<string>();
  const add = (url?: string) => {
    if (!url) return;
    const norm = normalizeComparableUrl(url);
    if (norm) verified.add(norm);
  };

  for (const s of input.sources ?? []) add(s.url);
  for (const l of input.externalLinks ?? []) add(l.url);
  for (const img of input.images ?? []) {
    add(img.imageUrl);
    add(img.pageUrl);
  }
  for (const vid of input.videos ?? []) {
    add(vid.videoUrl);
    add(vid.sourceUrl);
  }
  for (const m of input.generatedMedia ?? []) add(m.url);
  for (const extra of input.extraUrls ?? []) add(extra);
  if (input.userQuery) {
    for (const userUrl of extractHttpUrlsFromText(input.userQuery)) add(userUrl);
  }

  return verified;
}

function isVerifiedRelativeUrl(url: string): boolean {
  return url.startsWith('/api/media/') && !url.includes('..');
}

function cleanLabelWhenStrippingLink(label: string): string {
  const trimmed = label.trim();
  if (/^(?:https?:\/\/|www\.)/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

export function stripUnverifiedUrls(text: string, verifiedUrls: Set<string>): UrlSanitizeResult {
  if (!text) return { text, strippedUrls: [] };

  const strippedUrls: string[] = [];
  const placeholders: string[] = [];
  const stash = (segment: string) => {
    const token = `\u0000CODE_${placeholders.length}\u0000`;
    placeholders.push(segment);
    return token;
  };

  // Preserve fenced code blocks and inline code spans so real code examples stay intact.
  let working = text.replace(FENCED_CODE_RE, stash);
  working = working.replace(INLINE_CODE_RE, stash);

  // 1. Markdown links: [Label](url)
  working = working.replace(MARKDOWN_LINK_RE, (full, label: string, rawUrl: string) => {
    if (isVerifiedRelativeUrl(rawUrl)) return full;
    if (!/^(?:https?:\/\/|www\.)/i.test(rawUrl)) {
      // Allow anchors/mailto? Strip unsafe javascript:/data: links, preserve label.
      if (/^(?:javascript|data|vbscript):/i.test(rawUrl)) {
        strippedUrls.push(rawUrl);
        return cleanLabelWhenStrippingLink(label);
      }
      return full;
    }
    const norm = normalizeComparableUrl(rawUrl);
    if (norm && verifiedUrls.has(norm)) return full;
    strippedUrls.push(rawUrl);
    return cleanLabelWhenStrippingLink(label);
  });

  // 2. Bare http(s):// or www. URLs
  working = working.replace(BARE_URL_RE, (rawMatch) => {
    const cleanUrl = rawMatch.replace(TRAILING_PUNCT_RE, '');
    const trailing = rawMatch.slice(cleanUrl.length);
    const norm = normalizeComparableUrl(cleanUrl);
    if (norm && verifiedUrls.has(norm)) return rawMatch;
    strippedUrls.push(cleanUrl);
    return trailing;
  });

  if (strippedUrls.length > 0) {
    // Clean up awkward empty parens, dangling lead-in lines where a URL was the only content, and extra inline spaces.
    working = working
      .replace(/\(\s*\)/g, '')
      .replace(/\[\s*\]/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(
        /^.*?(?:yahan\s+visit\s+kar\s+sakte\s+hain|is\s+link\s+par\s+(?:click|visit)\s+karein|official\s+link\s+yahan\s+hai|visit\s+(?:it\s+)?here|click\s+here|यहाँ\s+(?:विज़िट\s+कर\s+सकते\s+हैं|देखें)|इस\s+लिंक\s+पर\s+(?:क्लिक\s+करें|जाएं))[:.\s]*$/gim,
        ''
      )
      .replace(/^[ \t]*(?:[-*•]|(?:\d+\.))[ \t]*:?[ \t]*$/gm, '')
      .replace(/([^\n \t])[ \t]{2,}/g, '$1 ')
      .replace(/\(\s*([,.;:])/g, '$1')
      .replace(/[ \t]+([,.;:!?।])/g, '$1')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/:\s*$/g, '.');
  }

  // Restore code blocks and inline code spans verbatim.
  working = working.replace(/\u0000CODE_(\d+)\u0000/g, (_m, idxStr: string) => {
    return placeholders[Number(idxStr)] ?? '';
  });

  return { text: working.trim(), strippedUrls };
}

export function getNoLiveClockReply(language: 'hindi' | 'hinglish' | 'english'): string {
  if (language === 'hindi') {
    return 'मुझे सटीक समय नहीं पता, कृपया अपनी डिवाइस देखें।';
  }
  if (language === 'hinglish') {
    return 'Mujhe sateek samay nahi pata, kripya apni device dekhein.';
  }
  return 'I don’t know the exact time — please check your device.';
}
