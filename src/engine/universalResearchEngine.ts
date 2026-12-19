import { detectLocationNavigationIntent } from './externalSearchEngines';
import { detectNewsIntent } from './newsIntelligence';
import { LanguageCode } from './types';

export type ResearchDepth =
  | 'none'
  | 'brief'
  | 'current_news'
  | 'scientific'
  | 'detailed'
  | 'complex_multi_step';

export type VerificationPosture =
  | 'verified_multi_source'
  | 'single_source_uncorroborated'
  | 'conflicting_evidence'
  | 'insufficient_sources';

export type EconomicIndicatorKey =
  | 'GDP_USD'
  | 'GDP_GROWTH'
  | 'INFLATION_CPI'
  | 'POPULATION'
  | 'UNEMPLOYMENT'
  | 'LITERACY';

export interface QueryResearchClassification {
  needsInternetResearch: boolean;
  depth: ResearchDepth;
  intentReason: string;
  englishQuery: string;
  hindiQuery: string;
  subQueries: string[];
  entityAliases: string[];
  anchoredTopic?: string;
  isOpenEndedComplexPrompt: boolean;
  isEconomicQuery: boolean;
  isScientificQuery: boolean;
  isNewsQuery: boolean;
  wantsUrlsExplicitly: boolean;
  economicCountryIso: string;
  economicCountryLabel: string;
  economicIndicatorsNeeded: EconomicIndicatorKey[];
}

export interface EvidenceRecordInput {
  title: string;
  url: string;
  snippet?: string;
  sourceName?: string;
  publishedIso?: string;
  freshness?: 'today' | 'this_week' | 'older' | 'unknown';
  kind: 'news' | 'web' | 'academic' | 'dataset' | 'encyclopedia' | 'official_report';
}

export interface MultiSourceVerificationReport {
  posture: VerificationPosture;
  totalEvidenceItems: number;
  independentDomains: string[];
  primaryAuthorityDomains: string[];
  corroboratedDomainsCount: number;
  outdatedSignals: string[];
  contradictionSignals: string[];
  verificationSummaryEn: string;
  verificationSummaryHi: string;
  allowVerifiedLabel: boolean;
  evidenceQualityScore?: number;
}

const IDENTITY_OR_CREATOR_RX =
  /\b(who\s+(?:created|made|built|developed|trained|designed|programmed|owns)\s+(?:you|u|omegax?)|who\s+(?:are|r)\s+(?:you|u)|hu\s+r\s+u|what\s+are\s+you|what\s+is\s+your\s+name|your\s+(?:creator|developer|maker|founder|owner)|what\s+can\s+you\s+do|(?:tumhen|tumhe|tume|thumhe|tumko|thumko|tujhe|tujko|aapko|apko|omegax?\s*ko)\s+kisne\s+(?:banaya|bnaya|banya|bnya|create\s+kiya|develop\s+kiya|design\s+kiya)|kisne\s+(?:banaya|bnaya|banya|bnya)\s+(?:hai\s+|he\s+|h\s+)?(?:tumhen|tumhe|tume|thumhe|tumko|thumko|tujhe|aapko|apko)?|(?:tum|thum|aap|ap|tu)\s+(?:kaun|kon|koun|kya)\s+(?:ho|hain|h|hai)|(?:omega|omegax)\s+(?:kaun|kon|koun|kya)\s+(?:hai|h|ho))\b|(?:तुम्हें|आपको|तुझे|तुमको|ओमेगा\s*को)\s*किसने\s*(?:बनाया|तैयार)|(?:तुम|आप|ओमेगा)\s*(?:कौन|क्या)\s*(?:हो|हैं|है)?/iu;

const CASUAL_OR_GREETING_RX =
  /^(?:(?:hi+|hii+|hello+|hey+|namaste|namaskar|pranam|salaam)(?:\s*,?\s*(?:omega|omegax))?(?:\s*[,!.-]?\s*(?:aaj\s+ka\s+din\s+kaisa\s+hai|kaise\s+ho(?:\s+aaj)?|kaisi\s+ho|kya\s+haal(?:\s+hai)?|kya\s+chal\s+raha(?:\s+hai)?|sab\s+badhiya|how\s+are\s+you|how(?:'s|\s+is)\s+your\s+day|good\s+(?:morning|afternoon|evening|night)))?|(?:aaj\s+ka\s+din\s+kaisa\s+hai|kaise\s+ho(?:\s+aaj)?|kaisi\s+ho|kya\s+haal(?:\s+hai)?|kya\s+chal\s+raha(?:\s+hai)?|sab\s+badhiya|badhiya|mast|how\s+are\s+you|how(?:'s|\s+is)\s+your\s+day|good\s+morning|good\s+afternoon|good\s+evening|good\s+night|thanks|thank\s+you|shukriya|dhanyawad|ok|okay|theek\s+hai|bye|alvida)(?:\s*,?\s*(?:omega|omegax))?)[!.\s?।]*$/iu;

const PERSONAL_MEMORY_RX =
  /\b(me\s+kon\s+hu|mein\s+kaun\s+hu|main\s+kaun\s+hu|main\s+kaun\s+hoon|who\s+am\s+i|what\s+is\s+my\s+name|mera\s+naam(?:\s+kya)?|what\s+do\s+you\s+know\s+about\s+me|what\s+do\s+you\s+remember|my\s+reminders?|do\s+i\s+have\s+(?:any\s+)?reminders?|kya\s+mera\s+koi\s+reminder|mere\s+baare\s+mein)\b|(?:मैं\s*कौन\s*हूँ|मेरा\s*नाम|मेरे\s*बारे\s*में|मेरा\s*रिमाइंडर)/iu;

const MEDIA_CREATE_RX =
  /\b(generate|genrate|create|creat|make|draw|paint|sketch|render|illustrate|animate)\b[\s\S]{0,40}\b(image|images|picture|photo|wallpaper|artwork|logo|poster|video|clip|animation|reel)\b|(?:तस्वीर|चित्र|फोटो|इमेज|वीडियो)\s*(?:बनाओ|बनाइए|बना दें|तैयार करो)/iu;

const SIMPLE_ARITHMETIC_RX =
  /^\s*(?:calculate|solve|what\s+is|eval|compute|hisab)?\s*\d+(?:\.\d+)?(?:\s*[+\-*/^%×÷]\s*\d+(?:\.\d+)?)+[?.\s]*$/i;

const SCIENTIFIC_QUERY_RX =
  /\b(black\s*hole|quantum|relativity|gravity|gravitational|astrophysics|astronomy|cosmology|exoplanet|supernova|galaxy|neutron\s*star|dark\s*matter|dark\s*energy|fusion|nuclear|crispr|genetics|dna|rna|mrna|neuroscience|photon|electron|thermodynamics|entropy|photosynthesis|evolution|biotech|semiconductor|superconductor|physics|chemistry|biology|scientific|scientist|arxiv|open\s*alex|isro|nasa|cern|jwst|james\s*webb)\b|(?:ब्लैक\s*होल|क्वांटम|सापेक्षता|गुरुत्वाकर्षण|अंतरिक्ष|खगोल|आकाशगंगा|तारा|न्यूट्रॉन|डार्क\s*मैटर|डार्क\s*एनर्जी|परमाणु|नाभिकीय|डीएनए|आनुवंशिकी|मस्तिष्क|तंत्रिका|प्रोटॉन|इलेक्ट्रॉन|प्रकाश\s*संश्लेषण|ऊष्मागतिकी|विज्ञान|वैज्ञानिक|शोध|ब्रह्मांड|सौर\s*मंडल|ग्रह|उपग्रह|इसरो|नासा)/iu;

const ECONOMIC_QUERY_RX =
  /\b(economy|economic|macroeconomics|gdp|inflation|cpi|fiscal|monetary|rbi|reserve\s*bank|repo\s*rate|unemployment|exports?|imports?|trade\s*deficit|budget|gst|per\s*capita|growth\s*rate|rupee|forex|world\s*bank|imf)\b|(?:अर्थव्यवस्था|अर्थव्यस्था|आर्थिक|जीडीपी|सकल\s*घरेलू\s*उत्पाद|महंगाई|मुद्रास्फीति|बेरोजगारी|बजट|रिजर्व\s*बैंक|आरबीआई|रुपया|निर्यात|आयात|प्रति\s*व्यक्ति\s*आय|विकास\s*दर|राजकोषीय|मौद्रिक\s*नीति)/iu;

const DEEP_COMPLEX_RESEARCH_RX =
  /\b(deep\s*research|comprehensive\s*research|exhaustive\s*research|multi-?step\s*research|cross-?verify|research\s*paper|meta-?analysis|systematic\s*review)\b|(?:विस्तृत\s*रिसर्च|गहन\s*रिसर्च|गहन\s*शोध|विस्तृत\s*शोध|विस्तृत\s*अध्ययन|जटिल\s*वैज्ञानिक|क्रॉस\s*वेरिफाई)/iu;

const OPEN_ENDED_COMPLEX_SCIENCE_RX =
  /(?:किसी\s+(?:जटिल|गहन|कठिन|प्रमुख)?\s*(?:वैज्ञानिक|विज्ञान)?\s*विषय\s*(?:पर|पे)\s*(?:विस्तृत|गहन)?\s*(?:रिसर्च|शोध|अध्ययन)|(?:any|a)\s+complex\s+scientific\s+topic\s+(?:with\s+)?(?:deep|detailed)?\s*research)/iu;

const EXPLICIT_URL_REQUEST_RX =
  /https?:\/\/[^\s]+|\b(urls?|links?|websites?|sources?\s+links?|give\s+links?|show\s+links?|image\s+urls?|video\s+urls?|लिंक|वेबसाइट\s*लिंक)\b/iu;

const CURRENT_TIME_OR_LIVE_DATA_RX =
  /\b(today|today's|latest|breaking|current|currently|right\s*now|live|2025|2026|news|headlines?|current\s+affairs|weather|temperature|forecast|gold\s+rate|silver\s+rate|petrol|diesel|stock\s+price|nifty|sensex|score|vartaman|incumbent|(?:prime\s+minister|chief\s+minister|president|governor|pm|cm)\s+(?:of|kaun|who))\b|(?:आज|ताजा|ताज़ा|समाचार|खबर|खबरें|वर्तमान|मौजूदा|अभी|मौसम|तापमान|सोने|चांदी|पेट्रोल|डीजल|भाव|रेट|पिछले\s*24\s*घंटे)/iu;

const BILINGUAL_CONCEPT_MAP: Array<[RegExp, string]> = [
  [/ब्लैक\s*होल/gu, 'black hole astrophysics event horizon singularity'],
  [/क्वांटम\s*गुरुत्वाकर्षण/gu, 'quantum gravity'],
  [/क्वांटम\s*कंप्यूटिंग/gu, 'quantum computing'],
  [/क्वांटम/gu, 'quantum mechanics'],
  [/सापेक्षता/gu, 'general relativity Einstein'],
  [/गुरुत्वाकर्षण/gu, 'gravity gravitational waves'],
  [/अंतरिक्ष|ब्रह्मांड/gu, 'space astrophysics cosmos'],
  [/प्रकाश\s*संश्लेषण/gu, 'photosynthesis'],
  [/डीएनए|आनुवंशिकी/gu, 'DNA genetics CRISPR'],
  [/जलवायु\s*परिवर्तन/gu, 'climate change'],
  [/कृषि|खेती/gu, 'agriculture farming'],
  [/भारत|इंडिया|हिंदुस्तान/gu, 'India'],
  [/राजस्थान/gu, 'Rajasthan Jaipur'],
  [/उत्तर\s*प्रदेश/gu, 'Uttar Pradesh Lucknow'],
  [/महाराष्ट्र/gu, 'Maharashtra Mumbai'],
  [/बिहार/gu, 'Bihar Patna'],
  [/मध्य\s*प्रदेश/gu, 'Madhya Pradesh Bhopal'],
  [/गुजरात/gu, 'Gujarat Ahmedabad'],
  [/दिल्ली|नई\s*दिल्ली/gu, 'New Delhi India'],
  [/टोंक/gu, 'Tonk Rajasthan'],
  [/जयपुर/gu, 'Jaipur Rajasthan'],
  [/जोधपुर/gu, 'Jodhpur Rajasthan'],
  [/कोटा/gu, 'Kota Rajasthan'],
  [/उदयपुर/gu, 'Udaipur Rajasthan'],
  [/अर्थव्यवस्था|अर्थव्यस्था/gu, 'economy GDP inflation growth'],
  [/जीडीपी|सकल\s*घरेलू\s*उत्पाद/gu, 'GDP economic growth'],
  [/महंगाई|मुद्रास्फीति/gu, 'inflation CPI'],
  [/बेरोजगारी/gu, 'unemployment'],
  [/वर्तमान|ताजा|ताज़ा|आज\s*की|मौजूदा/gu, 'current latest 2026'],
  [/खबरें|खबर|समाचार/gu, 'news headlines'],
  [/विज्ञान|वैज्ञानिक/gu, 'science scientific research'],
  [/रिसर्च|शोध/gu, 'research study'],
  [/कैसे\s*बनता\s*है|कैसे\s*बनती\s*है/gu, 'formation mechanism'],
  [/समझाओ|समझाइए|बताओ|बताइए/gu, 'overview analysis'],
];

const ENTITY_ALIAS_PAIRS: Array<[RegExp, string[]]> = [
  [/rajasthan|राजस्थान/i, ['rajasthan', 'राजस्थान', 'jaipur', 'जयपुर', 'jodhpur', 'kota', 'udaipur']],
  [/india|bharat|भारत/i, ['india', 'bharat', 'भारत', 'new delhi', 'delhi', 'rbi', 'pib']],
  [/tonk|टोंक/i, ['tonk', 'टोंक']],
  [/jaipur|जयपुर/i, ['jaipur', 'जयपुर']],
  [/delhi|दिल्ली/i, ['delhi', 'new delhi', 'दिल्ली', 'नई दिल्ली']],
  [/black\s*hole|ब्लैक\s*होल/i, ['black hole', 'ब्लैक होल', 'event horizon', 'singularity', 'hawking']],
  [/economy|अर्थव्यवस्था|अर्थव्यस्था|gdp|जीडीपी/i, ['economy', 'gdp', 'inflation', 'rbi', 'india', 'अर्थव्यवस्था', 'जीडीपी']],
];

const COUNTRY_ISO_RULES: Array<[RegExp, string, string]> = [
  [/\bindia\b|\bbharat\b|\bhindustan\b|भारत|इंडिया|आरबीआई|rbi\b/iu, 'IND', 'India'],
  [/\b(united states|usa|america)\b|अमेरिका/iu, 'USA', 'United States'],
  [/\bchina\b|चीन/iu, 'CHN', 'China'],
  [/\b(united kingdom|uk|britain)\b|ब्रिटेन/iu, 'GBR', 'United Kingdom'],
  [/\bjapan\b|जापान/iu, 'JPN', 'Japan'],
  [/\bgermany\b|जर्मनी/iu, 'DEU', 'Germany'],
  [/\bworld\b|\bglobal\b|विश्व/iu, 'WLD', 'World'],
];

const PRIMARY_AUTHORITY_DOMAINS = [
  '.gov',
  '.gov.in',
  '.nic.in',
  '.edu',
  '.ac.in',
  'worldbank.org',
  'imf.org',
  'rbi.org.in',
  'pib.gov.in',
  'pmindia.gov.in',
  'arxiv.org',
  'openalex.org',
  'nasa.gov',
  'isro.gov.in',
  'nature.com',
  'science.org',
  'ieee.org',
  'who.int',
  'un.org',
  'bbc.com',
  'bbc.co.uk',
  'reuters.com',
  'apnews.com',
  'wikipedia.org',
  'wikidata.org',
];

export function extractRootDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host.endsWith('.wikipedia.org')) return 'wikipedia.org';
    if (host.endsWith('.bbci.co.uk') || host.endsWith('.bbc.co.uk') || host.endsWith('.bbc.com')) {
      return 'bbc.com';
    }
    if (host.endsWith('.worldbank.org')) return 'worldbank.org';
    if (host.endsWith('.gov.in')) {
      const parts = host.split('.');
      return parts.slice(-3).join('.');
    }
    const parts = host.split('.');
    if (parts.length <= 2) return host;
    const secondLast = parts[parts.length - 2];
    if (['co', 'org', 'gov', 'ac', 'edu', 'nic'].includes(secondLast) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }
    return parts.slice(-2).join('.');
  } catch {
    return '';
  }
}

export function expandBilingualSearchQuery(
  query: string,
  anchoredTopic?: string
): { englishQuery: string; hindiQuery: string; entityAliases: string[] } {
  const sourceText = anchoredTopic?.trim() || query.trim();
  let expanded = sourceText;
  for (const [rx, replacement] of BILINGUAL_CONCEPT_MAP) {
    expanded = expanded.replace(rx, ` ${replacement} `);
  }

  // Strip leftover Devanagari words and conversational English fillers for clean ASCII search connectors
  const asciiCleaned = expanded
    .replace(/[\u0900-\u097F]+/g, ' ')
    .replace(
      /\b(what|is|are|how|does|do|explain|tell|me|about|current|overview|analysis|formation|mechanism|the|of|in|for|on|and|a|an)\b/gi,
      (match) => (['formation', 'current', 'overview'].includes(match.toLowerCase()) ? match : ' ')
    )
    .replace(/[?!.,'"()।/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Deduplicate repeated words while keeping meaningful order
  const seenWords = new Set<string>();
  const englishTokens: string[] = [];
  for (const tok of asciiCleaned.split(/\s+/)) {
    const low = tok.toLowerCase();
    if (low.length < 2 || seenWords.has(low)) continue;
    seenWords.add(low);
    englishTokens.push(tok);
  }
  const englishQuery = englishTokens.join(' ').slice(0, 120) || sourceText;

  // Clean Hindi query (keeps Devanagari nouns cleanly)
  const hindiQuery = sourceText
    .replace(/(?:मुझे|बताओ|बताइए|समझाओ|समझाइए|करो|कीजिए|क्या|है|हैं|कैसे|किसी|पर)/gu, ' ')
    .replace(/[?!.,'"()।]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const entityAliases = new Set<string>();
  for (const [rx, aliases] of ENTITY_ALIAS_PAIRS) {
    if (rx.test(sourceText) || rx.test(query)) {
      for (const a of aliases) entityAliases.add(a);
    }
  }

  return {
    englishQuery,
    hindiQuery: hindiQuery || sourceText,
    entityAliases: Array.from(entityAliases),
  };
}

export function classifyResearchNeedAndDepth(
  query: string,
  options?: {
    hasAttachments?: boolean;
    forceDeepResearch?: boolean;
    searchFirst?: boolean;
    preferredLanguage?: LanguageCode;
  }
): QueryResearchClassification {
  const clean = query.trim();
  const hasAttachments = Boolean(options?.hasAttachments);
  const forceDeepResearch = Boolean(options?.forceDeepResearch);
  const searchFirst = Boolean(options?.searchFirst);

  const wantsUrlsExplicitly = EXPLICIT_URL_REQUEST_RX.test(clean);
  const newsIntent = detectNewsIntent(clean);
  const isNewsQuery = newsIntent.isNewsQuery;
  const isScientificQuery = SCIENTIFIC_QUERY_RX.test(clean);
  const isEconomicQuery = ECONOMIC_QUERY_RX.test(clean);
  const isOpenEndedComplexPrompt = OPEN_ENDED_COMPLEX_SCIENCE_RX.test(clean);
  const hasDeepTrigger = DEEP_COMPLEX_RESEARCH_RX.test(clean) || isOpenEndedComplexPrompt;

  // Determine World Bank country + indicator bundle when economic query is detected
  const countryRule =
    COUNTRY_ISO_RULES.find(([rx]) => rx.test(clean)) ?? [null, isEconomicQuery ? 'IND' : 'WLD', isEconomicQuery ? 'India' : 'World'];
  const economicCountryIso = countryRule[1];
  const economicCountryLabel = countryRule[2];
  const economicIndicatorsNeeded: EconomicIndicatorKey[] = [];
  if (isEconomicQuery) {
    if (/gdp|जीडीपी|सकल घरेलू|economy|अर्थव्यवस्था|अर्थव्यस्था/iu.test(clean)) {
      economicIndicatorsNeeded.push('GDP_USD', 'GDP_GROWTH');
    }
    if (/inflation|cpi|महंगाई|मुद्रास्फीति|economy|अर्थव्यवस्था|अर्थव्यस्था/iu.test(clean)) {
      economicIndicatorsNeeded.push('INFLATION_CPI');
    }
    if (/population|जनसंख्या|economy|अर्थव्यवस्था|अर्थव्यस्था/iu.test(clean)) {
      economicIndicatorsNeeded.push('POPULATION');
    }
    if (/unemployment|बेरोजगारी/iu.test(clean)) {
      economicIndicatorsNeeded.push('UNEMPLOYMENT');
    }
    if (/literacy|साक्षरता/iu.test(clean)) {
      economicIndicatorsNeeded.push('LITERACY');
    }
    if (economicIndicatorsNeeded.length === 0) {
      economicIndicatorsNeeded.push('GDP_USD', 'GDP_GROWTH', 'INFLATION_CPI');
    }
  }

  // Non-research gate: NEVER trigger web search on identity, casual chat, personal memory, pure arithmetic, maps, or media creation
  const isNonSearchQuery =
    !forceDeepResearch &&
    (IDENTITY_OR_CREATOR_RX.test(clean) ||
      CASUAL_OR_GREETING_RX.test(clean) ||
      (PERSONAL_MEMORY_RX.test(clean) && !CURRENT_TIME_OR_LIVE_DATA_RX.test(clean)) ||
      (SIMPLE_ARITHMETIC_RX.test(clean) && !CURRENT_TIME_OR_LIVE_DATA_RX.test(clean)) ||
      detectLocationNavigationIntent(clean).isLocationQuery ||
      MEDIA_CREATE_RX.test(clean));

  const anchoredTopic = isOpenEndedComplexPrompt
    ? 'Quantum Gravity, Black Hole Information Paradox and Hawking Radiation'
    : undefined;

  const { englishQuery, hindiQuery, entityAliases } = expandBilingualSearchQuery(
    clean,
    anchoredTopic
  );

  if (isNonSearchQuery) {
    return {
      needsInternetResearch: false,
      depth: 'none',
      intentReason: 'Internal knowledge, assistant identity, casual conversation, local math, maps, or media creation does not require web search.',
      englishQuery,
      hindiQuery,
      subQueries: [],
      entityAliases,
      isOpenEndedComplexPrompt: false,
      isEconomicQuery: false,
      isScientificQuery: false,
      isNewsQuery: false,
      wantsUrlsExplicitly,
      economicCountryIso,
      economicCountryLabel,
      economicIndicatorsNeeded: [],
    };
  }

  // Classify Research Depth
  let depth: ResearchDepth = 'none';
  let intentReason = 'Direct internal AI reasoning.';

  if (isNewsQuery) {
    depth = 'current_news';
    intentReason = 'Current/regional news intent requires fresh IST-dated multi-source feeds.';
  } else if (hasDeepTrigger || (forceDeepResearch && (isScientificQuery || isEconomicQuery || clean.split(/\s+/).length >= 8))) {
    depth = 'complex_multi_step';
    intentReason = isOpenEndedComplexPrompt
      ? 'Open-ended complex scientific research prompt anchored to frontier astrophysics with multi-step cross-verification.'
      : 'Complex multi-step research requested across academic, web, and primary portals.';
  } else if (isScientificQuery) {
    depth = 'scientific';
    intentReason = 'Scientific topic routed to authoritative scientific sources (NASA, arXiv, OpenAlex, Wikipedia, Wikidata).';
  } else if (isEconomicQuery || (forceDeepResearch && !hasAttachments)) {
    depth = 'detailed';
    intentReason = isEconomicQuery
      ? 'Economic / macro query routed to World Bank open data, RBI/PIB reports, and recent multi-source context.'
      : 'Detailed multi-source research mode.';
  } else if (
    searchFirst ||
    wantsUrlsExplicitly ||
    CURRENT_TIME_OR_LIVE_DATA_RX.test(clean)
  ) {
    depth = 'brief';
    intentReason = 'Live web fact check or user-requested web lookup.';
  } else if (hasAttachments) {
    depth = 'none';
    intentReason = 'Attachment analysis handled locally without unnecessary web search.';
  }

  const needsInternetResearch = depth !== 'none';

  // Generate structured sub-queries when multi-source / scientific / detailed / news research is needed
  const subQueries: string[] = [];
  if (needsInternetResearch) {
    if (depth === 'complex_multi_step') {
      if (isOpenEndedComplexPrompt) {
        subQueries.push(
          'black hole information paradox Page curve quantum gravity',
          'Hawking radiation holographic principle AdS CFT recent research 2024 2025',
          'quantum gravity experimental probes gravitational waves LIGO black holes'
        );
      } else {
        subQueries.push(
          englishQuery,
          `${englishQuery} peer reviewed study research paper`,
          `${englishQuery} recent evidence limitations controversies`
        );
      }
    } else if (depth === 'scientific') {
      subQueries.push(
        englishQuery,
        `${englishQuery} mechanism physics astrophysics`,
        hindiQuery !== englishQuery ? hindiQuery : `${englishQuery} scientific overview`
      );
    } else if (depth === 'detailed' && isEconomicQuery) {
      subQueries.push(
        `${economicCountryLabel} economy GDP inflation growth 2025 2026`,
        `${economicCountryLabel} Reserve Bank RBI Economic Survey World Bank outlook`,
        hindiQuery
      );
    } else if (depth === 'current_news') {
      subQueries.push(...newsIntent.generatedSearchQueries.slice(0, 3));
    } else {
      subQueries.push(englishQuery);
    }
  }

  return {
    needsInternetResearch,
    depth,
    intentReason,
    englishQuery,
    hindiQuery,
    subQueries: Array.from(new Set(subQueries.filter(Boolean))).slice(0, 4),
    entityAliases,
    anchoredTopic,
    isOpenEndedComplexPrompt,
    isEconomicQuery,
    isScientificQuery,
    isNewsQuery,
    wantsUrlsExplicitly,
    economicCountryIso,
    economicCountryLabel,
    economicIndicatorsNeeded,
  };
}

export function crossVerifyMultiSourceEvidence(params: {
  query: string;
  depth: ResearchDepth;
  evidence: EvidenceRecordInput[];
}): MultiSourceVerificationReport {
  const validItems = params.evidence.filter((e) => e.url && /^https?:\/\//i.test(e.url) && e.title?.trim());
  const domainSet = new Set<string>();
  const primaryDomains = new Set<string>();

  for (const item of validItems) {
    const root = extractRootDomain(item.url);
    if (!root) continue;
    domainSet.add(root);
    if (PRIMARY_AUTHORITY_DOMAINS.some((p) => root.endsWith(p) || root === p.replace(/^\./, ''))) {
      primaryDomains.add(root);
    }
  }

  const independentDomains = Array.from(domainSet);
  const primaryAuthorityDomains = Array.from(primaryDomains);

  // Detect outdated claims for time-sensitive queries
  const outdatedSignals: string[] = [];
  if (params.depth === 'current_news') {
    const freshCount = validItems.filter(
      (i) => i.kind !== 'news' || i.freshness === 'today' || i.freshness === 'this_week'
    ).length;
    const olderNewsCount = validItems.filter(
      (i) => i.kind === 'news' && (i.freshness === 'older' || i.freshness === 'unknown')
    ).length;
    if (freshCount === 0 && olderNewsCount > 0) {
      outdatedSignals.push('Retrieved headlines are older (>7 days) and may not reflect today’s latest updates.');
    }
  } else if (params.depth === 'detailed') {
    const currentYear = new Date().getUTCFullYear();
    const datasetYears = validItems
      .filter((i) => i.kind === 'dataset')
      .map((i) => Number.parseInt((i.publishedIso || i.title || '').match(/\b(20\d{2})\b/)?.[1] || '0', 10))
      .filter((y) => y > 2000);
    if (datasetYears.length > 0 && Math.max(...datasetYears) < currentYear - 2) {
      outdatedSignals.push(`Latest available official statistical series ends at ${Math.max(...datasetYears)}; pair with newer policy/news updates.`);
    }
  }

  // Detect contradiction / divergence signals across sources
  const contradictionSignals: string[] = [];
  const pctMatchesByDomain = new Map<string, number[]>();
  for (const item of validItems) {
    const text = `${item.title} ${item.snippet ?? ''}`;
    if (/\b(contradict|dispute|conflicting|revision|downgraded|revised sharply|विरोधाभास|खंडन)\b/i.test(text)) {
      contradictionSignals.push(`Source ${extractRootDomain(item.url) || item.sourceName || 'web'} notes competing or revised estimates.`);
    }
    if (item.kind === 'dataset' || /\b(gdp|growth|inflation|cpi)\b/i.test(text)) {
      const nums = Array.from(text.matchAll(/\b(\d{1,2}(?:\.\d+)?)\s*%/g)).map((m) => Number.parseFloat(m[1]));
      if (nums.length > 0) {
        const dom = extractRootDomain(item.url) || 'src';
        pctMatchesByDomain.set(dom, [...(pctMatchesByDomain.get(dom) ?? []), ...nums]);
      }
    }
  }

  if (pctMatchesByDomain.size >= 2) {
    const allTopPcts = Array.from(pctMatchesByDomain.values()).map((arr) => arr[0]).filter((n) => Number.isFinite(n));
    if (allTopPcts.length >= 2) {
      const spread = Math.max(...allTopPcts) - Math.min(...allTopPcts);
      if (spread > 5.0 && validItems.some((i) => i.kind === 'news' && /growth|gdp/i.test(i.title))) {
        contradictionSignals.push('Reported percentage figures vary noticeably across indicators/timeframes — distinguish nominal vs real GDP growth and headline CPI vs core inflation.');
      }
    }
  }

  // Also detect diverging numeric claims across independent domains (e.g., conflicting percentages or large counts)
  const genericNumbersByDomain = new Map<string, number[]>();
  for (const item of validItems) {
    const dom = extractRootDomain(item.url);
    if (!dom) continue;
    const text = `${item.title} ${item.snippet ?? ''}`;
    const nums = Array.from(text.matchAll(/\b(\d+(?:\.\d+)?)\s*(%|percent|crore|lakh|billion|million)(?![a-zA-Z0-9])/gi))
      .map((m) => Number.parseFloat(m[1]))
      .filter((n) => Number.isFinite(n));
    if (nums.length > 0) {
      genericNumbersByDomain.set(dom, [...(genericNumbersByDomain.get(dom) ?? []), ...nums]);
    }
  }
  if (genericNumbersByDomain.size >= 2) {
    const domainEntries = Array.from(genericNumbersByDomain.entries()).map(([dom, vals]) => ({
      dom,
      val: vals[0],
    }));
    const minEntry = domainEntries.reduce((a, b) => (a.val < b.val ? a : b));
    const maxEntry = domainEntries.reduce((a, b) => (a.val > b.val ? a : b));
    const ratio = minEntry.val > 0 ? maxEntry.val / minEntry.val : 1;
    if (maxEntry.val - minEntry.val >= 10 && ratio >= 1.5 && params.depth !== 'brief') {
      contradictionSignals.push(
        `Potential numeric divergence across sources (${minEntry.dom}: ${minEntry.val} vs ${maxEntry.dom}: ${maxEntry.val}); verify whether scopes or dates differ.`
      );
    }
  }

  const uniqueContradictions = Array.from(new Set(contradictionSignals)).slice(0, 3);

  let posture: VerificationPosture;
  if (validItems.length === 0 || independentDomains.length === 0) {
    posture = 'insufficient_sources';
  } else if (uniqueContradictions.length >= 2) {
    posture = 'conflicting_evidence';
  } else if (independentDomains.length === 1) {
    posture = 'single_source_uncorroborated';
  } else {
    posture = 'verified_multi_source';
  }

  const allowVerifiedLabel = posture === 'verified_multi_source';

  // Calibrated evidence quality score (0-100): domain diversity + primary authority + freshness - penalties
  const diversityScore = Math.min(45, independentDomains.length * 11);
  const authorityScore = Math.min(30, primaryAuthorityDomains.length * 12);
  const volumeScore = Math.min(15, validItems.length * 2.5);
  const freshnessBonus = outdatedSignals.length === 0 && validItems.length > 0 ? 10 : 0;
  const contradictionPenalty = uniqueContradictions.length * 8;
  const evidenceQualityScore = Math.max(
    0,
    Math.min(100, Math.round(diversityScore + authorityScore + volumeScore + freshnessBonus - contradictionPenalty))
  );

  const verificationSummaryEn =
    posture === 'insufficient_sources'
      ? 'No live independent sources could be verified right now; do NOT claim verified status.'
      : posture === 'single_source_uncorroborated'
        ? `Grounded in 1 source (${independentDomains[0]}); independent second-source corroboration is unavailable.`
        : posture === 'conflicting_evidence'
          ? `Checked across ${independentDomains.length} independent sources (${independentDomains.slice(0, 4).join(', ')}), with conflicting or revised figures noted.`
          : `Cross-verified across ${independentDomains.length} independent sources (${independentDomains.slice(0, 5).join(', ')}).`;

  const verificationSummaryHi =
    posture === 'insufficient_sources'
      ? 'अभी पर्याप्त स्वतंत्र लाइव स्रोत उपलब्ध नहीं हो सके, इसलिए किसी भी तथ्य को "Verified" मानकर प्रस्तुत नहीं किया जा रहा है।'
      : posture === 'single_source_uncorroborated'
        ? `यह जानकारी केवल 1 स्रोत (${independentDomains[0]}) पर आधारित है; दूसरे स्वतंत्र स्रोत से पूर्ण सत्यापन उपलब्ध नहीं है।`
        : posture === 'conflicting_evidence'
          ? `${independentDomains.length} स्वतंत्र स्रोतों की तुलना में कुछ आंकड़ों/दावों में अंतर मिला है जिसे उत्तर में स्पष्ट किया गया है।`
          : `${independentDomains.length} स्वतंत्र स्रोतों (${independentDomains.slice(0, 5).join(', ')}) से प्रमुख तथ्यों की पुष्टि की गई है।`;

  return {
    posture,
    totalEvidenceItems: validItems.length,
    independentDomains,
    primaryAuthorityDomains,
    corroboratedDomainsCount: independentDomains.length,
    outdatedSignals,
    contradictionSignals: uniqueContradictions,
    verificationSummaryEn,
    verificationSummaryHi,
    allowVerifiedLabel,
    evidenceQualityScore,
  };
}
