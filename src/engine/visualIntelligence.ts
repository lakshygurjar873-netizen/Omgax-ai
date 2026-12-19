import { ImageSearchResult, TaskCategory, VisualChartPoint, VisualChartSpec } from './types';

export type VisualCategory =
  | 'ai_tech'
  | 'design_ui'
  | 'data_chart'
  | 'science'
  | 'historical_place'
  | 'product'
  | 'geography'
  | 'architecture_diagram'
  | 'none';

export interface VisualNeedPlan {
  shouldAttachVisuals: boolean;
  visualCategory: VisualCategory;
  explicitVisualAsk: boolean;
  shouldGenerateChart: boolean;
  searchQueries: string[];
  maxImages: number;
  reason: string;
}

const EXPLICIT_VISUAL_REGEX =
  /\b(?:show\s+(?:me\s+)?(?:an?\s+)?(?:image|images|photo|photos|picture|pictures|diagram|chart|graph|visual|screenshot|example|mockup|map)|diagram\s+of|chart\s+of|graph\s+of|visual\s+of|screenshot\s+of|looks?\s+like)\b|दिखाओ|दिखाइए|तस्वीर|चित्र|डायग्राम|चार्ट|ग्राफ|फोटो/i;

const CASUAL_OR_IDENTITY_REGEX =
  /^(?:hi+|hello+|hey+|hii+|namaste|namaskar|good\s+(?:morning|afternoon|evening|night)|kaise\s+ho|kya\s+haal|how\s+are\s+you|thanks?|thank\s+you|dhanyawad|shukriya|ok(?:ay)?|cool|bye|goodbye|who\s+(?:are|made|built|created)\s+you|what\s+is\s+your\s+name|tum\s+kaun\s+ho|tumhe\s+kisne\s+banaya|what\s+time\s+is\s+it|kitne\s+baje\s+hain?)[!?. ]*$/i;

const PURE_ARITHMETIC_REGEX =
  /^(?:calculate|compute|solve|what\s+is|kitna\s+hota\s+hai|kitna\s+hai)?\s*[\d\s+\-*/%^().=×÷]+(?:\s*(?:ka|of)\s*[\d.]+%?)?[?!. ]*$/i;

const DATA_CHART_REGEX =
  /\b(?:data\s+analysis|chart|charts|graph|graphs|dashboard|analytics|benchmark|benchmarks|statistics|statistical|market\s+share|gdp|revenue|growth\s+rate|population\s+trend|comparison\s+of|compare\s+.*\b(?:metrics|performance|sales|growth|prices|scores|benchmarks|speed|market)|quarterly|annual\s+trend|breakdown)\b|डेटा\s*विश्लेषण|चार्ट|ग्राफ|आंकड़े|तुलना|जीडीपी/i;

const DESIGN_UI_REGEX =
  /\b(?:website\s+design|web\s+design|ui\s+design|ux\s+design|landing\s+page|dashboard\s+(?:ui|design|layout)|mobile\s+app\s+design|portfolio\s+website|design\s+inspiration|wireframe|saas\s+ui|ecommerce\s+design|typography\s+layout)\b|वेबसाइट\s*डिज़ाइन|वेब\s*डिज़ाइन|यूआई\s*डिज़ाइन/i;

const AI_TECH_REGEX =
  /\b(?:artificial\s+intelligence|machine\s+learning|deep\s+learning|neural\s+network|transformer\s+(?:architecture|attention)|large\s+language\s+models?|llms?|generative\s+ai|computer\s+vision|robotics|humanoid\s+robot|ai\s+chip|gpu\s+cluster|autonomous\s+(?:car|vehicle)|quantum\s+processor|ai\s+technology)\b|आर्टिफिशियल\s*इंटेलिजेंस|न्यूरल\s*नेटवर्क|रोबोटिक्स/i;

const SCIENCE_REGEX =
  /\b(?:photosynthesis|solar\s+system|black\s+hole|milky\s+way|nebula|dna(?:\s+double)?\s+(?:structure|helix)|double\s+helix|cell\s+structure|mitochondria|human\s+(?:heart|brain|eye|skeleton|anatomy)|atom\s+structure|molecule|periodic\s+table|volcano|tectonic\s+plates|water\s+cycle|prism|refraction|electromagnetic|microscope|quantum\s+computing|superconductor|fission|fusion|rocket\s+engine|james\s+webb|hubble)\b|प्रकाश\s*संश्लेषण|सौर\s*मंडल|ब्लैक\s*होल|डीएनए|ज्वालामुखी|परमाणु|मानव\s*(?:हृदय|मस्तिष्क)/i;

const HISTORICAL_PLACE_REGEX =
  /\b(?:taj\s+mahal|red\s+fort|lal\s+qila|qutub\s+minar|hawa\s+mahal|gateway\s+of\s+india|golden\s+temple|konark|ajanta|ellora|hampi|sanchi\s+stupa|fatehpur\s+sikri|amber\s+fort|mysore\s+palace|khajuraho|pyramids?\s+of\s+giza|sphinx|eiffel\s+tower|colosseum|machu\s+picchu|petra|angkor\s+wat|great\s+wall\s+of\s+china|acropolis|parthenon|stonehenge|alhambra|historical\s+place|monument|ancient\s+wonder|heritage\s+site|fort|palace)\b|ताज\s*महल|लाल\s*किला|कुतुब\s*मीनार|हवा\s*महल|ऐतिहासिक|स्मारक|किला|मंदिर/i;

const PRODUCT_REGEX =
  /\b(?:iphone\s+\d+|macbook|ipad|pixel\s+\d+|galaxy\s+s\d+|rtx\s+\d+|nvidia\s+(?:rtx|h100|b200)|playstation|ps5|xbox|apple\s+vision\s+pro|airpods|sony\s+wh|canon\s+eos|dji\s+(?:mavic|mini|drone)|tesla\s+(?:model|cybertruck)|smartwatch|mechanical\s+keyboard|oled\s+monitor|product\s+review|unboxing)\b/i;

const GEOGRAPHY_REGEX =
  /\b(?:mount\s+everest|himalayas|amazon\s+rainforest|great\s+barrier\s+reef|grand\s+canyon|sahara\s+desert|antarctica|nile\s+river|mariana\s+trench|aurora\s+borealis|northern\s+lights|victoria\s+falls|niagara\s+falls|mount\s+fuji|pangong|ladakh|varanasi\s+ghats|jaipur|kerala\s+backwaters)\b|एवरेस्ट|हिमालय|अमेज़न|रेगिस्तान|झरना|नदी/i;

const ARCHITECTURE_DIAGRAM_REGEX =
  /\b(?:system\s+architecture|microservices?\s+architecture|cloud\s+architecture|kubernetes\s+architecture|load\s+balancer|database\s+sharding|ci\/cd\s+pipeline|oauth\s+2\.0\s+flow|tcp\/ip\s+model|osi\s+model|rag\s+pipeline|event[- ]driven\s+architecture)\b/i;

const SUPPRESSED_NO_VISUAL_TOPICS =
  /\b(?:translate|translation|meaning\s+of\s+word|synonym|antonym|spellcheck|proofread|write\s+(?:a|an|me)\s+(?:poem|story|essay|email|letter|cover\s+letter|resume|bio)|feel\s+(?:sad|anxious|stressed|depressed|lonely|tired)|fix\s+this\s+(?:bug|error|typescript|javascript|python)|syntax\s+(?:error|for)|debug\s+this)\b|अनुवाद|मतलब\s+बताओ|कविता\s+लिखो|कहानी\s+सुनाओ|ईमेल\s+लिखो|उदास|परेशान/i;

const BLOCKED_STOCK_IMAGE_DOMAINS = [
  'shutterstock.com',
  'gettyimages.',
  'alamy.com',
  '123rf.com',
  'istockphoto.com',
  'dreamstime.com',
  'depositphotos.com',
  'vecteezy.com',
  'vectorstock.com',
  'cleanpng.com',
  'pngwing.com',
  'clipartmax.com',
  'stockcake.com',
  'freepik.com/free-vector',
];

const BAD_IMAGE_URL_PATTERN =
  /\.(?:svg|ico)(?:$|[?#])|favicon|sprite|placeholder|blank\.gif|1x1|pixel\.gif|spacer|badge|logo[_-]?(?:small|tiny|icon)/i;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'about',
  'what',
  'which',
  'where',
  'when',
  'how',
  'why',
  'explain',
  'tell',
  'show',
  'give',
  'make',
  'create',
  'between',
  'into',
  'from',
  'that',
  'this',
  'these',
  'those',
  'examples',
  'example',
  'image',
  'images',
  'photo',
  'photos',
  'picture',
  'diagram',
  'chart',
  'graph',
  'visual',
  'kya',
  'hai',
  'kaise',
  'batao',
  'dikhao',
  'samjhao',
  'ke',
  'ka',
  'ki',
  'mein',
  'aur',
  'se',
  'compare',
  'comparison',
  'table',
  'breakdown',
  'quarterly',
  'annual',
  'revenue',
  'metrics',
  'performance',
  'growth',
  'rate',
  'trend',
  'analysis',
  'q1',
  'q2',
  'q3',
  'q4',
  'structure',
  'system',
  'overview',
]);

function normalizeUrlForDedup(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    const dropParams = ['w', 'h', 'width', 'height', 'fit', 'auto', 'q', 'quality', 'utm_source', 'utm_medium'];
    for (const p of dropParams) {
      parsed.searchParams.delete(p);
    }
    return `${parsed.hostname.replace(/^www\./, '').toLowerCase()}${parsed.pathname.toLowerCase()}${parsed.search}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function normalizeTitleStem(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(' ');
}

function extractSubjectKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !STOP_WORDS.has(w));
}

export function buildVisualSearchQueries(query: string, category: VisualCategory): string[] {
  const cleaned = query
    .replace(
      /\b(?:explain|describe|tell\s+me\s+(?:about|fascinating\s+facts\s+about|facts\s+about)?|when\s+was|who\s+built|why\s+is|why\s+are|what\s+is|what\s+are|how\s+does|how\s+do|how\s+to|how|show\s+me|show|give\s+me|compare|comparison\s+of|overview\s+and\s+key\s+features|key\s+features|best\s+practices|history\s+and\s+architecture\s+of|history\s+of|structure\s+of|facts\s+about|fascinating|famous|modern|clean|built|hardware\s+design|design\s+patterns|principles|patterns|ecosystem\s+overview|images?\s+of|photos?\s+of|pictures?\s+of|examples?\s+of|inspiration|samjhao|batao|dikhao|kya\s+hai|works?\s+inside|works?|inside|in\s+modern|work\s+in|and\s+key)\b/gi,
      ' '
    )
    .replace(/[?!।,:;()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Split multi-subject prompts ("X and Y") so search targets crisp individual concepts
  const segments = cleaned
    .split(/\s+(?:and|vs\.?|versus|or)\s+/i)
    .map((seg) =>
      seg
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !['the', 'for', 'with', 'into', 'from', 'of', 'in', 'to', 'a', 'an'].includes(w.toLowerCase()))
    )
    .filter((tokens) => tokens.length > 0);

  const primaryTokens = segments[0] ?? [];
  const secondaryTokens = segments[1] ?? [];
  const primaryCore = (primaryTokens.slice(0, 4).join(' ') || cleaned || query).trim();
  const shortTopic = (primaryTokens.slice(0, 2).join(' ') || primaryCore).trim();
  const secondaryTopic = secondaryTokens.slice(0, 2).join(' ').trim();

  switch (category) {
    case 'ai_tech':
      return [`${primaryCore} diagram`, shortTopic];
    case 'design_ui':
      return [
        /\bui\b/i.test(primaryCore) ? `${primaryCore} design` : `${primaryCore} UI design`,
        secondaryTopic || shortTopic,
      ];
    case 'data_chart':
      return [`${primaryCore} chart analytics`, shortTopic];
    case 'science':
      return [primaryCore, secondaryTopic || shortTopic];
    case 'historical_place':
      return [shortTopic, secondaryTopic || primaryCore];
    case 'product':
      return [primaryCore, secondaryTopic || shortTopic];
    case 'geography':
      return [shortTopic, secondaryTopic || primaryCore];
    case 'architecture_diagram':
      return [`${shortTopic} diagram`, secondaryTopic || shortTopic];
    default:
      return [shortTopic];
  }
}

export function analyzeVisualNeed(params: {
  query: string;
  category?: TaskCategory;
  situationalMode?: string;
  hasAttachments?: boolean;
  isMediaGeneration?: boolean;
}): VisualNeedPlan {
  const trimmed = params.query.trim();
  const explicitVisualAsk = EXPLICIT_VISUAL_REGEX.test(trimmed);

  if (
    !trimmed ||
    trimmed.length < 3 ||
    params.isMediaGeneration ||
    CASUAL_OR_IDENTITY_REGEX.test(trimmed) ||
    PURE_ARITHMETIC_REGEX.test(trimmed) ||
    params.situationalMode === 'assistant_identity' ||
    params.situationalMode === 'conversational_casual' ||
    params.situationalMode === 'personal_memory' ||
    params.situationalMode === 'mathematics_local' ||
    params.situationalMode === 'location_maps'
  ) {
    return {
      shouldAttachVisuals: false,
      visualCategory: 'none',
      explicitVisualAsk,
      shouldGenerateChart: false,
      searchQueries: [],
      maxImages: 0,
      reason: 'Casual, identity, local math, or maps turn should stay clean without extra images.',
    };
  }

  if (SUPPRESSED_NO_VISUAL_TOPICS.test(trimmed) && !explicitVisualAsk) {
    return {
      shouldAttachVisuals: false,
      visualCategory: 'none',
      explicitVisualAsk: false,
      shouldGenerateChart: false,
      searchQueries: [],
      maxImages: 0,
      reason: 'Conversational/text/debugging prompt does not benefit from decorative visuals.',
    };
  }

  let visualCategory: VisualCategory = 'none';
  if (DESIGN_UI_REGEX.test(trimmed)) {
    visualCategory = 'design_ui';
  } else if (DATA_CHART_REGEX.test(trimmed)) {
    visualCategory = 'data_chart';
  } else if (ARCHITECTURE_DIAGRAM_REGEX.test(trimmed)) {
    visualCategory = 'architecture_diagram';
  } else if (HISTORICAL_PLACE_REGEX.test(trimmed)) {
    visualCategory = 'historical_place';
  } else if (SCIENCE_REGEX.test(trimmed)) {
    visualCategory = 'science';
  } else if (AI_TECH_REGEX.test(trimmed)) {
    visualCategory = 'ai_tech';
  } else if (PRODUCT_REGEX.test(trimmed)) {
    visualCategory = 'product';
  } else if (GEOGRAPHY_REGEX.test(trimmed)) {
    visualCategory = 'geography';
  } else if (explicitVisualAsk) {
    visualCategory =
      params.category === 'science'
        ? 'science'
        : params.category === 'coding'
          ? 'architecture_diagram'
          : 'geography';
  }

  if (visualCategory === 'none') {
    return {
      shouldAttachVisuals: false,
      visualCategory: 'none',
      explicitVisualAsk,
      shouldGenerateChart: false,
      searchQueries: [],
      maxImages: 0,
      reason: 'Text-only response communicates this answer more clearly than adding images.',
    };
  }

  const shouldGenerateChart = visualCategory === 'data_chart';
  const maxImages = visualCategory === 'data_chart' ? 2 : 3;

  return {
    shouldAttachVisuals: true,
    visualCategory,
    explicitVisualAsk,
    shouldGenerateChart,
    searchQueries: buildVisualSearchQueries(trimmed, visualCategory),
    maxImages,
    reason: `Automatic visual intelligence selected category "${visualCategory}".`,
  };
}

export function selectRelevantVisuals(params: {
  query: string;
  visualCategory: VisualCategory;
  candidates: ImageSearchResult[];
  maxImages?: number;
}): ImageSearchResult[] {
  const limit = Math.max(1, Math.min(4, params.maxImages ?? 3));
  const queryKeywords = extractSubjectKeywords(params.query);

  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const scored: Array<{ item: ImageSearchResult; score: number }> = [];

  for (const cand of params.candidates) {
    if (!cand || !cand.imageUrl || !cand.pageUrl) continue;
    const rawImgUrl = cand.imageUrl.trim();
    const rawThumbUrl = (cand.thumbnailUrl || '').trim();
    const imgUrl =
      BAD_IMAGE_URL_PATTERN.test(rawImgUrl) &&
      /^https?:\/\//i.test(rawThumbUrl) &&
      !BAD_IMAGE_URL_PATTERN.test(rawThumbUrl)
        ? rawThumbUrl
        : rawImgUrl;
    const pageUrl = cand.pageUrl.trim();
    if (!/^https?:\/\//i.test(imgUrl) || !/^https?:\/\//i.test(pageUrl)) continue;
    if (BAD_IMAGE_URL_PATTERN.test(imgUrl)) continue;

    const lowerAll = `${imgUrl} ${pageUrl} ${cand.source || ''} ${cand.title || ''}`.toLowerCase();
    if (BLOCKED_STOCK_IMAGE_DOMAINS.some((dom) => lowerAll.includes(dom))) {
      continue;
    }

    if (typeof cand.width === 'number' && cand.width > 0 && cand.width < 220) continue;
    if (typeof cand.height === 'number' && cand.height > 0 && cand.height < 140) continue;

    const dedupUrl = normalizeUrlForDedup(imgUrl);
    if (seenUrls.has(dedupUrl)) continue;

    const titleStem = normalizeTitleStem(cand.title || '');
    if (titleStem && seenTitles.has(titleStem)) continue;

    let score = 0;
    const hay = `${cand.title || ''} ${cand.source || ''} ${pageUrl}`.toLowerCase();
    const hayTokens = new Set(hay.replace(/[^a-z0-9\u0900-\u097f]+/g, ' ').split(/\s+/).filter(Boolean));
    let keywordMatches = 0;
    for (const kw of queryKeywords) {
      const matched = kw.length <= 4 ? hayTokens.has(kw) : hay.includes(kw);
      if (matched) {
        keywordMatches += 1;
        score += 3;
      }
    }

    // Always require genuine topical keyword relevance (never pass unrelated Wikipedia hits)
    const isWikiPrimary = /wikipedia/i.test(cand.source || '') || /upload\.wikimedia\.org/i.test(imgUrl);
    if (queryKeywords.length > 0 && keywordMatches === 0) {
      continue;
    }
    if (queryKeywords.length === 0 && params.visualCategory === 'data_chart') {
      continue;
    }

    if (isWikiPrimary) score += 1.5;
    if (typeof cand.width === 'number' && cand.width >= 640) score += 2;
    if (typeof cand.height === 'number' && cand.height >= 400) score += 1.5;
    if (cand.width && cand.height) {
      const ratio = cand.width / Math.max(1, cand.height);
      if (ratio >= 1.0 && ratio <= 2.3) score += 1.5;
    }

    if (params.visualCategory === 'design_ui' && /\b(?:ui|ux|design|layout|dashboard|web|dribbble|behance)\b/i.test(hay)) {
      score += 2.5;
    }
    if (params.visualCategory === 'science' && /\b(?:diagram|illustration|structure|nasa|eso|wikimedia)\b/i.test(hay)) {
      score += 2.5;
    }
    if (params.visualCategory === 'data_chart' && /\b(?:chart|graph|dashboard|analytics|statistics|trend|benchmark)\b/i.test(hay)) {
      score += 2;
    }

    seenUrls.add(dedupUrl);
    if (titleStem) seenTitles.add(titleStem);

    scored.push({
      item: {
        ...cand,
        thumbnailUrl: cand.thumbnailUrl && /^https?:\/\//i.test(cand.thumbnailUrl) ? cand.thumbnailUrl : imgUrl,
        originType: cand.originType ?? 'web_search',
      },
      score,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}

function parseNumericToken(raw: string): { value: number; unit?: string; displayValue: string } | null {
  const cleaned = raw
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .trim();
  // Reject ranges like "2020-2025" or dates like "2025-04-12"
  if (/^\d{4}\s*[-–]\s*\d{2,4}$/.test(cleaned) || /\d{4}-\d{2}-\d{2}/.test(cleaned)) {
    return null;
  }
  const match = /^([₹$€£])?\s*(-?\d{1,3}(?:,\d{3})+|-?\d+(?:\.\d+)?)\s*(%|k|m|b|cr|lakh|ms|s|gb|tb|x)?\b/i.exec(
    cleaned
  );
  if (!match) return null;
  const prefix = match[1] || '';
  const numStr = match[2].replace(/,/g, '');
  const num = Number(numStr);
  if (!Number.isFinite(num)) return null;
  const suffix = match[3] || '';
  const unit = suffix === '%' ? '%' : prefix || suffix || undefined;
  return {
    value: num,
    unit,
    displayValue: `${prefix}${match[2]}${suffix}`,
  };
}

function looksChronological(labels: string[]): boolean {
  if (labels.length < 3) return false;
  let hits = 0;
  for (const label of labels) {
    if (
      /^(?:19|20)\d{2}$/.test(label.trim()) ||
      /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|q[1-4]|day\s*\d+|week\s*\d+|month\s*\d+|year\s*\d+|phase\s*\d+)/i.test(
        label.trim()
      )
    ) {
      hits += 1;
    }
  }
  return hits >= Math.ceil(labels.length * 0.65);
}

export function extractVisualChartsFromText(
  query: string,
  responseText: string,
  visualCategory: VisualCategory
): VisualChartSpec[] {
  if (!responseText || responseText.length < 30) return [];
  const charts: VisualChartSpec[] = [];

  // Strategy 1: Parse Markdown tables with numeric columns
  const lines = responseText.split('\n');
  for (let i = 0; i < lines.length - 2; i += 1) {
    const headerLine = lines[i].trim();
    const sepLine = lines[i + 1].trim();
    if (!headerLine.includes('|') || !/^\|?[\s:-]+\|/.test(sepLine)) continue;

    const splitCells = (row: string) =>
      row
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.replace(/\*\*/g, '').trim());

    const headers = splitCells(headerLine);
    if (headers.length < 2) continue;

    const rows: string[][] = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim().includes('|') && rows.length < 12) {
      const cells = splitCells(lines[j].trim());
      if (cells.length >= 2) rows.push(cells);
      j += 1;
    }

    if (rows.length >= 3) {
      // Find first numeric column (column index >= 1)
      for (let colIdx = 1; colIdx < headers.length; colIdx += 1) {
        const points: VisualChartPoint[] = [];
        let detectedUnit: string | undefined;
        for (const r of rows) {
          const label = (r[0] || '').trim();
          const parsed = parseNumericToken(r[colIdx] || '');
          if (label && parsed) {
            points.push({
              label: label.slice(0, 32),
              value: parsed.value,
              displayValue: parsed.displayValue,
            });
            if (!detectedUnit && parsed.unit) detectedUnit = parsed.unit;
          }
        }
        if (points.length >= 3) {
          const labels = points.map((p) => p.label);
          charts.push({
            id: `chart-tbl-${i}-${colIdx}`,
            kind: looksChronological(labels) ? 'line' : 'bar',
            title: `${headers[colIdx]} by ${headers[0]}`.slice(0, 72),
            subtitle: query.slice(0, 80),
            unit: detectedUnit,
            data: points,
            sourceLabel: 'Generated from verified response table',
          });
          if (charts.length >= 2) return charts;
        }
      }
    }
    i = j;
  }

  // Strategy 2: Only for explicit data/chart/benchmark queries, parse "Label: Number" bullet/list rows
  if (charts.length === 0 && (visualCategory === 'data_chart' || DATA_CHART_REGEX.test(query))) {
    const bulletPoints: VisualChartPoint[] = [];
    let unitFound: string | undefined;
    for (const rawLine of lines) {
      const m = /^\s*(?:[-*•]|\d+[.)])\s+\**([^:\n|]{2,42}?)\**\s*[:\-–]\s*(.+)$/.exec(rawLine);
      if (!m) continue;
      const parsed = parseNumericToken(m[2].trim());
      if (parsed) {
        bulletPoints.push({
          label: m[1].trim().slice(0, 32),
          value: parsed.value,
          displayValue: parsed.displayValue,
        });
        if (!unitFound && parsed.unit) unitFound = parsed.unit;
      }
      if (bulletPoints.length >= 10) break;
    }

    if (bulletPoints.length >= 3) {
      charts.push({
        id: 'chart-series-1',
        kind: looksChronological(bulletPoints.map((p) => p.label)) ? 'line' : 'bar',
        title: query.replace(/[?!।]+/g, '').trim().slice(0, 68) || 'Quantitative Comparison',
        unit: unitFound,
        data: bulletPoints,
        sourceLabel: 'Extracted from verified metrics in response',
      });
    }
  }

  return charts;
}
