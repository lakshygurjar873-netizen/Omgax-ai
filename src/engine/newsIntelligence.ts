import { LanguageCode } from './types';

export type NewsCategorySection =
  | 'national'
  | 'rajasthan'
  | 'local'
  | 'international'
  | 'business'
  | 'science_tech'
  | 'sports';

export type NewsScope =
  | 'national_india_broad'
  | 'regional_state'
  | 'local_city'
  | 'world'
  | 'technology'
  | 'sports'
  | 'business_economy'
  | 'science'
  | 'topic_specific';

export interface NewsQuerySpec {
  id: string;
  section: NewsCategorySection;
  labelHi: string;
  labelEn: string;
  googleNewsQueries: Array<{ q: string; hl: 'hi' | 'en-IN'; gl: 'IN'; ceid: 'IN:hi' | 'IN:en' }>;
  directRssFeeds: Array<{ id: string; label: string; url: string; section: NewsCategorySection }>;
}

export interface NewsIntentPlan {
  isNewsQuery: boolean;
  cleanTopic: string;
  scope: NewsScope;
  requestedCount: number;
  requestedWindowHours: number;
  strict24Hours: boolean;
  targetLanguage: LanguageCode;
  prefersHindiPresentation: boolean;
  explicitLocation?: string;
  cityEntity?: string;
  cityAliases: string[];
  stateEntity?: string;
  stateAliases: string[];
  requiredTokens: string[];
  querySpecs: NewsQuerySpec[];
  generatedSearchQueries: string[];
  cacheScopeKey: string;
}

export interface IstFreshnessResult {
  valid: boolean;
  publishedMs?: number;
  publishedIso?: string;
  ageHours?: number;
  isSameIstDay: boolean;
  withinRequestedWindow: boolean;
  freshness: 'today' | 'this_week' | 'older' | 'unknown';
  istFormattedEn: string;
  istFormattedHi: string;
  istCalendarDate: string;
}

export interface VerifiedNewsArticle {
  id: string;
  title: string;
  summary: string;
  publisher: string;
  url: string;
  pubDateRaw: string;
  publishedIso: string;
  publishedMs: number;
  istDateTimeEn: string;
  istDateTimeHi: string;
  istCalendarDate: string;
  ageHours: number;
  freshness: 'today' | 'this_week' | 'older' | 'unknown';
  section: NewsCategorySection;
  languageHint: 'hi' | 'en';
  authorityScore: number;
  corroboratedBy: number;
  corroboratingPublishers: string[];
  speculative: boolean;
}

const IST_TIMEZONE = 'Asia/Kolkata';

const HINDI_MONTHS = [
  'जनवरी',
  'फ़रवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितम्बर',
  'अक्टूबर',
  'नवम्बर',
  'दिसम्बर',
];

const ENGLISH_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const CONVERSATIONAL_NEWS_FILLERS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'from', 'by', 'with', 'about',
  'is', 'are', 'was', 'were', 'what', 'which', 'who', 'happened', 'happening', 'tell',
  'me', 'give', 'show', 'please', 'pls', 'kindly', 'find', 'get', 'latest', 'breaking',
  'today', "today's", 'todays', 'top', 'major', 'main', 'headline', 'headlines', 'news',
  'update', 'updates', 'report', 'reports', 'current', 'affairs', 'last', 'past', 'hour',
  'hours', 'recent',
  'aaj', 'kal', 'abhi', 'taaja', 'taja', 'taaza', 'taza', 'khabar', 'khabren', 'khabrein',
  'khabarein', 'khabron', 'samachar', 'samaachaar', 'badi', 'bade', 'mukhya', 'pramukh',
  'mukhy', 'mujhe', 'mujhko', 'hamko', 'humko', 'hume', 'mera', 'meri', 'mere', 'apna',
  'batao', 'bataiye', 'bataye', 'batayein', 'sunao', 'sunaiye', 'dikhao', 'dijiye', 'do',
  'de', 'dena', 'karo', 'kijiye', 'ki', 'ka', 'ke', 'ko', 'se', 'mein', 'me', 'par', 'pe',
  'kya', 'hua', 'hai', 'hain', 'ho', 'raha', 'rahi', 'pichhle', 'pichle', 'picchle', 'ghante',
  'ghanton', 'jagat', 'ke', 'baare', 'bare', 'bhai', 'yaar',
  'आज', 'कल', 'अभी', 'ताजा', 'ताज़ा', 'खबर', 'खबरें', 'ख़बर', 'ख़बरें', 'समाचार',
  'बड़ी', 'बड़े', 'मुख्य', 'प्रमुख', 'मुझे', 'मुझको', 'हमको', 'हमें', 'बताओ', 'बताइए',
  'बताएं', 'बतायें', 'सुनाओ', 'सुनाइए', 'दिखाओ', 'दीजिए', 'दो', 'की', 'के', 'का',
  'को', 'से', 'में', 'पर', 'क्या', 'हुआ', 'है', 'हैं', 'पिछले', 'घंटे', 'घंटों', 'जगत',
  'राष्ट्रीय', 'और', 'व',
]);

export const KNOWN_CITIES_AND_ALIASES: Record<string, string[]> = {
  tonk: ['tonk', 'टोंक'],
  jaipur: ['jaipur', 'जयपुर'],
  jodhpur: ['jodhpur', 'जोधपुर'],
  kota: ['kota', 'कोटा'],
  udaipur: ['udaipur', 'उदयपुर'],
  ajmer: ['ajmer', 'अजमेर'],
  bikaner: ['bikaner', 'बीकानेर'],
  alwar: ['alwar', 'अलवर'],
  sikr: ['sikar', 'सीकर'],
  sikar: ['sikar', 'सीकर'],
  bhilwara: ['bhilwara', 'भीलवाड़ा'],
  delhi: ['delhi', 'new delhi', 'दिल्ली', 'नई दिल्ली'],
  mumbai: ['mumbai', 'मुंबई'],
  bengaluru: ['bengaluru', 'bangalore', 'बेंगलुरु'],
  lucknow: ['lucknow', 'लखनऊ'],
  patna: ['patna', 'पटना'],
  bhopal: ['bhopal', 'भोपाल'],
  indore: ['indore', 'इंदौर'],
  ahmedabad: ['ahmedabad', 'अहमदाबाद'],
  kolkata: ['kolkata', 'कोलकाता'],
  chennai: ['chennai', 'चेन्नई'],
  hyderabad: ['hyderabad', 'हैदराबाद'],
  pune: ['pune', 'पुणे'],
};

export const KNOWN_STATES_AND_ALIASES: Record<string, string[]> = {
  rajasthan: ['rajasthan', 'राजस्थान', 'jaipur', 'जयपुर', 'marwar', 'mewar', 'hadoti'],
  'uttar pradesh': ['uttar pradesh', 'उत्तर प्रदेश', 'up news', 'lucknow', 'लखनऊ'],
  maharashtra: ['maharashtra', 'महाराष्ट्र', 'mumbai', 'मुंबई', 'pune'],
  bihar: ['bihar', 'बिहार', 'patna', 'पटना'],
  'madhya pradesh': ['madhya pradesh', 'मध्य प्रदेश', 'bhopal', 'indore'],
  gujarat: ['gujarat', 'गुजरात', 'ahmedabad', 'गांधीनगर'],
  delhi: ['delhi', 'दिल्ली', 'new delhi'],
};

const CITY_DEVANAGARI_LABELS: Record<string, string> = {
  tonk: 'टोंक',
  jaipur: 'जयपुर',
  jodhpur: 'जोधपुर',
  kota: 'कोटा',
  udaipur: 'उदयपुर',
  ajmer: 'अजमेर',
  bikaner: 'बीकानेर',
  alwar: 'अलवर',
  sikar: 'सीकर',
  bhilwara: 'भीलवाड़ा',
  delhi: 'दिल्ली',
  mumbai: 'मुंबई',
  lucknow: 'लखनऊ',
  patna: 'पटना',
  bhopal: 'भोपाल',
  indore: 'इंदौर',
  ahmedabad: 'अहमदाबाद',
  kolkata: 'कोलकाता',
  chennai: 'चेन्नई',
  hyderabad: 'हैदराबाद',
  pune: 'पुणे',
};

const STATE_DEVANAGARI_LABELS: Record<string, string> = {
  rajasthan: 'राजस्थान',
  'uttar pradesh': 'उत्तर प्रदेश',
  maharashtra: 'महाराष्ट्र',
  bihar: 'बिहार',
  'madhya pradesh': 'मध्य प्रदेश',
  gujarat: 'गुजरात',
  delhi: 'दिल्ली',
};

const NEWS_INTENT_REGEX =
  /\b(latest\s+news|breaking\s+news|world\s+news|national\s+news|technology\s+news|tech\s+news|sports?\s+news|business\s+news|news\s+today|today'?s?\s+news|headlines?|current\s+affairs|last\s+24\s+hours?\s+(?:news|headlines?)|(?:taaja|taja|taaza)\s+(?:khabar|khabren|khabrein|samachar|news)|aaj\s+(?:ki|ka|ke)\s+(?:.{0,45}\s+)?(?:taaja|taja|taaza|badi|mukhya|pramukh|latest|breaking)?\s*(?:khabar|khabren|khabrein|samachar|news)|(?:khabar|khabren|khabrein|samachar)\s+(?:batao|bataiye|sunao|dikhao|do))\b|(?:ताजा\s*(?:खबर|खबरें|समाचार)|ताज़ा\s*(?:खबर|खबरें|समाचार)|बड़ी\s*खबरें|प्रमुख\s*खबरें|मुख्य\s*समाचार|आज\s*भारत\s*में\s*क्या\s*हुआ|पिछले\s*24\s*घंटे\s*की\s*(?:प्रमुख\s*|बड़ी\s*|ताजा\s*)?(?:खबरें|खबर|समाचार)|खेल\s*जगत\s*की\s*खबरें|(?:खबरें|खबर|समाचार)\s*(?:बताओ|बताइए|सुनाओ|दिखाओ))/iu;

const NON_NEWS_EXCLUSION_REGEX =
  /\b(weather|mausam|temperature|forecast|gold\s+rate|silver\s+rate|petrol|diesel|stock\s+price|write\s+(?:a|an)\s+(?:code|essay|poem|story)|google\s+maps|directions?\s+from|calculate)\b/i;

export function getIstDateParts(ms: number): {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour24: number;
  minute: number;
  calendarDate: string; // YYYY-MM-DD
} {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = dtf.formatToParts(new Date(ms));
  const lookup: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') lookup[p.type] = p.value;
  }
  const year = Number.parseInt(lookup.year || '1970', 10);
  const month = Number.parseInt(lookup.month || '1', 10);
  const day = Number.parseInt(lookup.day || '1', 10);
  const hour24 = Number.parseInt(lookup.hour || '0', 10) % 24;
  const minute = Number.parseInt(lookup.minute || '0', 10);
  const calendarDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour24, minute, calendarDate };
}

export function formatIstTimestamp(
  ms: number,
  locale: 'hi' | 'en' = 'hi'
): string {
  const { year, month, day, hour24, minute } = getIstDateParts(ms);
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const hh = String(hour12).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  if (locale === 'hi') {
    const monthName = HINDI_MONTHS[Math.max(0, Math.min(11, month - 1))];
    return `${dd} ${monthName} ${year}, ${hh}:${mm} ${ampm} IST`;
  }
  const monthName = ENGLISH_MONTHS[Math.max(0, Math.min(11, month - 1))];
  return `${dd} ${monthName} ${year}, ${hh}:${mm} ${ampm} IST`;
}

export function classifyIstFreshness(
  pubDateInput: string | number | undefined,
  referenceNowMs = Date.now(),
  requestedMaxHours = 24,
  strictWindowOnly = false
): IstFreshnessResult {
  const parsedMs =
    typeof pubDateInput === 'number'
      ? pubDateInput
      : typeof pubDateInput === 'string' && pubDateInput.trim()
        ? Date.parse(pubDateInput.trim())
        : Number.NaN;

  if (!Number.isFinite(parsedMs)) {
    return {
      valid: false,
      isSameIstDay: false,
      withinRequestedWindow: false,
      freshness: 'unknown',
      istFormattedEn: 'Timestamp unavailable',
      istFormattedHi: 'समय उपलब्ध नहीं',
      istCalendarDate: '',
    };
  }

  // Guard against corrupt timestamps far in the future (>3 hours)
  if (parsedMs - referenceNowMs > 3 * 3600 * 1000) {
    return {
      valid: false,
      isSameIstDay: false,
      withinRequestedWindow: false,
      freshness: 'unknown',
      istFormattedEn: 'Invalid future date',
      istFormattedHi: 'अमान्य भविष्य की तिथि',
      istCalendarDate: '',
    };
  }

  const ageHours = Math.max(
    0,
    Math.round(((referenceNowMs - parsedMs) / (1000 * 60 * 60)) * 10) / 10
  );
  const pubIst = getIstDateParts(parsedMs);
  const nowIst = getIstDateParts(referenceNowMs);
  const isSameIstDay = pubIst.calendarDate === nowIst.calendarDate;

  const withinRequestedWindow = strictWindowOnly
    ? ageHours <= requestedMaxHours
    : isSameIstDay || ageHours <= requestedMaxHours;

  let freshness: IstFreshnessResult['freshness'];
  if (withinRequestedWindow || ageHours <= 30) {
    freshness = 'today';
  } else if (ageHours <= 24 * 7) {
    freshness = 'this_week';
  } else {
    freshness = 'older';
  }

  return {
    valid: true,
    publishedMs: parsedMs,
    publishedIso: new Date(parsedMs).toISOString(),
    ageHours,
    isSameIstDay,
    withinRequestedWindow,
    freshness,
    istFormattedEn: formatIstTimestamp(parsedMs, 'en'),
    istFormattedHi: formatIstTimestamp(parsedMs, 'hi'),
    istCalendarDate: pubIst.calendarDate,
  };
}

export function cleanConversationalNewsQuery(rawQuery: string): string {
  const normalized = rawQuery
    .replace(/[?!.,'"()।]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return '';
  const kept = normalized
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => {
      if (!t || t.length < 2) return false;
      const low = t.toLowerCase();
      if (/^\d+$/.test(low)) return false;
      return !CONVERSATIONAL_NEWS_FILLERS.has(low);
    });

  return kept.join(' ').trim();
}

export function extractRequestedHeadlineCount(query: string): number {
  const match = /\b(\d{1,2})\s*(?:बड़ी\s*खबरें|प्रमुख\s*खबरें|मुख्य\s*समाचार|खबरें|ताजा\s*खबरें|top|latest|breaking|headlines?|news)\b/iu.exec(
    query
  ) || /\b(?:top|latest)\s+(\d{1,2})\b/i.exec(query);
  if (match?.[1]) {
    const n = Number.parseInt(match[1], 10);
    if (Number.isFinite(n) && n >= 3 && n <= 15) return n;
  }
  return 10;
}

function detectExplicitGeoEntities(query: string): {
  cityEntity?: string;
  cityAliases: string[];
  stateEntity?: string;
  stateAliases: string[];
} {
  const lower = query.toLowerCase();
  let cityEntity: string | undefined;
  let cityAliases: string[] = [];
  for (const [key, aliases] of Object.entries(KNOWN_CITIES_AND_ALIASES)) {
    for (const alias of aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = /^[a-z\s]+$/.test(alias)
        ? new RegExp(`(?:^|[^a-z])${escaped}(?:$|[^a-z])`, 'i')
        : new RegExp(escaped, 'iu');
      if (re.test(lower)) {
        cityEntity = key;
        cityAliases = aliases;
        break;
      }
    }
    if (cityEntity) break;
  }

  let stateEntity: string | undefined;
  let stateAliases: string[] = [];
  for (const [key, aliases] of Object.entries(KNOWN_STATES_AND_ALIASES)) {
    for (const alias of aliases) {
      // Only match the primary state name or Hindi state name directly (not secondary cities)
      if (alias !== key && alias !== STATE_DEVANAGARI_LABELS[key] && alias !== 'up news') continue;
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = /^[a-z\s]+$/.test(alias)
        ? new RegExp(`(?:^|[^a-z])${escaped}(?:$|[^a-z])`, 'i')
        : new RegExp(escaped, 'iu');
      if (re.test(lower)) {
        stateEntity = key;
        stateAliases = aliases;
        break;
      }
    }
    if (stateEntity) break;
  }

  return { cityEntity, cityAliases, stateEntity, stateAliases };
}

export function detectNewsIntent(
  rawQuery: string,
  languageCode: LanguageCode = 'english',
  verifiedUserLocation?: string
): NewsIntentPlan {
  const query = rawQuery.trim();
  const isNewsQuery =
    Boolean(query) &&
    NEWS_INTENT_REGEX.test(query) &&
    !NON_NEWS_EXCLUSION_REGEX.test(query);

  const requestedCount = extractRequestedHeadlineCount(query);
  const strict24Hours =
    /\b(?:last|past)\s*24\s*hours?\b|(?:पिछले|बीते)\s*24\s*घंटे|24\s*(?:hours?|घंटे)/iu.test(query);
  const requestedWindowHours = strict24Hours
    ? 24
    : /\b(?:48\s*hours?|2\s*days)\b|48\s*घंटे/iu.test(query)
      ? 48
      : /\b(?:this\s*week|last\s*7\s*days)\b|इस\s*सप्ताह|इस\s*हफ्ते/iu.test(query)
        ? 168
        : 24;

  const prefersHindiPresentation =
    languageCode === 'hindi' ||
    languageCode === 'hinglish' ||
    /[\u0900-\u097f]/.test(query);

  if (!isNewsQuery) {
    return {
      isNewsQuery: false,
      cleanTopic: cleanConversationalNewsQuery(query),
      scope: 'topic_specific',
      requestedCount,
      requestedWindowHours,
      strict24Hours,
      targetLanguage: languageCode,
      prefersHindiPresentation,
      cityAliases: [],
      stateAliases: [],
      requiredTokens: [],
      querySpecs: [],
      generatedSearchQueries: [],
      cacheScopeKey: 'not_news',
    };
  }

  const geo = detectExplicitGeoEntities(query);
  let verifiedStateEntity: string | undefined;
  let verifiedStateAliases: string[] = [];
  if (!geo.cityEntity && !geo.stateEntity && verifiedUserLocation?.trim()) {
    const verifiedGeo = detectExplicitGeoEntities(verifiedUserLocation);
    if (verifiedGeo.stateEntity) {
      verifiedStateEntity = verifiedGeo.stateEntity;
      verifiedStateAliases = verifiedGeo.stateAliases;
    }
  }

  const wantsWorld =
    /\b(world|global|international|geopolitics|videsh|vishwa|duniya)\b|(?:विश्व|दुनिया|अंतर्राष्ट्रीय|अंतरराष्ट्रीय|विदेश)/iu.test(
      query
    );
  const wantsTech =
    /\b(tech|technology|ai|software|semiconductor|startup|cyber|science|vigyan|digital)\b|(?:टेक्नोलॉजी|तकनीक|विज्ञान|प्रौद्योगिकी|एआई)/iu.test(
      query
    );
  const wantsSports =
    /\b(sports?|cricket|ipl|bcci|football|hockey|tennis|badminton|olympics|khel)\b|(?:खेल|क्रिकेट|मैच)/iu.test(
      query
    );
  const wantsBusiness =
    /\b(business|economy|economic|market|markets|finance|rbi|sensex|nifty|vyapar|arthvyavastha)\b|(?:व्यापार|अर्थव्यवस्था|बाजार|बिजनेस)/iu.test(
      query
    );
  const explicitIndiaOnly =
    /\b(india|indian|bharat|national)\b|(?:भारत|देश|राष्ट्रीय)/iu.test(query) &&
    !wantsWorld &&
    !wantsTech &&
    !wantsSports &&
    !wantsBusiness;

  const cleanTopicRaw = cleanConversationalNewsQuery(query);
  let scope: NewsScope = 'national_india_broad';
  const querySpecs: NewsQuerySpec[] = [];
  const generatedSearchQueries: string[] = [];

  if (geo.cityEntity) {
    scope = 'local_city';
    const cityEn = geo.cityEntity.charAt(0).toUpperCase() + geo.cityEntity.slice(1);
    const cityHi = CITY_DEVANAGARI_LABELS[geo.cityEntity] || cityEn;
    const contextState = geo.stateEntity === 'rajasthan' || geo.cityEntity === 'tonk' || geo.cityEntity === 'jaipur' || geo.cityEntity === 'kota' || geo.cityEntity === 'udaipur' || geo.cityEntity === 'ajmer' || geo.cityEntity === 'jodhpur' || geo.cityEntity === 'bikaner' ? 'Rajasthan' : '';
    const stateHi = contextState === 'Rajasthan' ? 'राजस्थान' : '';

    const gqHi = `${cityHi}${stateHi ? ` ${stateHi}` : ''} समाचार`;
    const gqHiDual = `${cityHi}${stateHi ? ` ${stateHi}` : ''} OR ${cityEn}${contextState ? ` ${contextState}` : ''} when:2d`;
    const gqEn = `${cityEn}${contextState ? ` ${contextState}` : ''} news when:2d`;
    generatedSearchQueries.push(gqHi, gqHiDual, gqEn);

    querySpecs.push({
      id: `city_${geo.cityEntity}`,
      section: 'local',
      labelHi: `${cityHi} समाचार`,
      labelEn: `${cityEn} Local News`,
      googleNewsQueries: [
        { q: gqHi, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: gqHiDual, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: gqEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
      ],
      directRssFeeds: [],
    });
  } else if (geo.stateEntity) {
    scope = 'regional_state';
    const stateEn = geo.stateEntity.replace(/\b\w/g, (c) => c.toUpperCase());
    const stateHi = STATE_DEVANAGARI_LABELS[geo.stateEntity] || stateEn;
    const qHi = `${stateHi} समाचार`;
    const qEn = `${stateEn} latest news today when:1d`;
    const qHiCityBoost =
      geo.stateEntity === 'rajasthan'
        ? `${stateHi} जयपुर जोधपुर कोटा न्यूज़`
        : `${stateHi} मुख्य समाचार`;
    generatedSearchQueries.push(qHi, qEn, qHiCityBoost);

    querySpecs.push({
      id: `state_${geo.stateEntity.replace(/\s+/g, '_')}`,
      section: geo.stateEntity === 'rajasthan' ? 'rajasthan' : 'local',
      labelHi: `${stateHi} की प्रमुख खबरें`,
      labelEn: `${stateEn} News`,
      googleNewsQueries: [
        { q: qHi, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: qHiCityBoost, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: qEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
      ],
      directRssFeeds: [],
    });
  } else if (wantsTech && !wantsWorld && !wantsSports) {
    scope = 'technology';
    const qHi = 'टेक्नोलॉजी AI न्यूज़ भारत';
    const qEn = 'India technology AI semiconductor startup news today when:1d';
    const qEnGlobal = 'technology AI cybersecurity latest news when:1d';
    generatedSearchQueries.push(qHi, qEn, qEnGlobal);

    querySpecs.push({
      id: 'tech_news',
      section: 'science_tech',
      labelHi: 'टेक्नोलॉजी और विज्ञान',
      labelEn: 'Technology & AI',
      googleNewsQueries: [
        { q: qHi, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: 'टेक्नोलॉजी विज्ञान समाचार', hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: qEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
        { q: qEnGlobal, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
      ],
      directRssFeeds: [
        {
          id: 'bbc_world_rss',
          label: 'BBC Technology',
          url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
          section: 'science_tech',
        },
        {
          id: 'hackernews_rss',
          label: 'Hacker News',
          url: 'https://hnrss.org/frontpage',
          section: 'science_tech',
        },
      ],
    });
  } else if (wantsSports && !wantsWorld && !wantsTech) {
    scope = 'sports';
    const qHi = 'खेल क्रिकेट समाचार भारत';
    const qEn = 'India cricket sports news today when:1d';
    generatedSearchQueries.push(qHi, qEn);

    querySpecs.push({
      id: 'sports_news',
      section: 'sports',
      labelHi: 'खेल जगत की खबरें',
      labelEn: 'Sports News',
      googleNewsQueries: [
        { q: qHi, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: 'क्रिकेट आईपीएल खेल ताजा खबर', hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: qEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
      ],
      directRssFeeds: [
        {
          id: 'bbc_world_rss',
          label: 'BBC Sport',
          url: 'https://feeds.bbci.co.uk/sport/rss.xml',
          section: 'sports',
        },
      ],
    });
  } else if (wantsWorld && !explicitIndiaOnly) {
    scope = 'world';
    const qHi = 'विश्व अंतरराष्ट्रीय समाचार';
    const qEn = 'World breaking international news today when:1d';
    generatedSearchQueries.push(qHi, qEn);

    querySpecs.push({
      id: 'world_news',
      section: 'international',
      labelHi: 'अंतर्राष्ट्रीय / विश्व खबरें',
      labelEn: 'World News',
      googleNewsQueries: [
        { q: qHi, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: qEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
      ],
      directRssFeeds: [
        {
          id: 'bbc_world_rss',
          label: 'BBC World',
          url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
          section: 'international',
        },
        ...(prefersHindiPresentation
          ? [
              {
                id: 'bbc_world_rss',
                label: 'BBC Hindi',
                url: 'https://feeds.bbci.co.uk/hindi/rss.xml',
                section: 'international' as const,
              },
            ]
          : []),
      ],
    });
  } else if (wantsBusiness && !explicitIndiaOnly) {
    scope = 'business_economy';
    const qHi = 'भारत व्यापार अर्थव्यवस्था शेयर बाजार समाचार';
    const qEn = 'India business economy RBI markets news today when:1d';
    generatedSearchQueries.push(qHi, qEn);

    querySpecs.push({
      id: 'business_news',
      section: 'business',
      labelHi: 'व्यापार व अर्थव्यवस्था',
      labelEn: 'Business & Economy',
      googleNewsQueries: [
        { q: qHi, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
        { q: qEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
      ],
      directRssFeeds: [
        {
          id: 'bbc_world_rss',
          label: 'BBC Business',
          url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
          section: 'business',
        },
      ],
    });
  } else {
    // Check if clean topic has a non-generic specific entity (e.g. "ISRO budget", "Parliament bill")
    const strippedNational = cleanTopicRaw
      .toLowerCase()
      .replace(/\b(india|indian|bharat|national|world|global|hindustan)\b|भारत|देश|राष्ट्रीय|विश्व|दुनिया/giu, '')
      .trim();

    if (strippedNational.length >= 3 && !explicitIndiaOnly) {
      scope = 'topic_specific';
      const qHi = `${cleanTopicRaw} समाचार`;
      const qEn = `${cleanTopicRaw} latest news India when:1d`;
      generatedSearchQueries.push(qHi, qEn);
      querySpecs.push({
        id: 'topic_news',
        section: 'national',
        labelHi: 'प्रमुख खबरें',
        labelEn: 'Verified Headlines',
        googleNewsQueries: [
          { q: qHi, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
          { q: qEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
        ],
        directRssFeeds: [],
      });
    } else {
      // Broad India & multi-category news plan (or verified state if stored)
      scope = 'national_india_broad';
      const qNationalEn = 'India latest breaking news today when:1d';
      const qNationalHi = 'भारत बड़ी खबरें समाचार';
      const qBusinessEn = 'India economy business RBI news today when:1d';
      const qTechEn = 'India science technology ISRO news today when:1d';
      const qSportsEn = 'India cricket sports news today when:1d';
      const qWorldEn = 'World breaking news today when:1d';

      generatedSearchQueries.push(
        qNationalEn,
        qNationalHi,
        qBusinessEn,
        qTechEn,
        qSportsEn
      );
      if (!explicitIndiaOnly) {
        generatedSearchQueries.push(qWorldEn);
      }
      if (verifiedStateEntity === 'rajasthan') {
        generatedSearchQueries.push('Rajasthan latest news today when:1d');
      }

      querySpecs.push({
        id: 'national_india',
        section: 'national',
        labelHi: 'राष्ट्रीय समाचार (भारत)',
        labelEn: 'National News (India)',
        googleNewsQueries: [
          { q: qNationalHi, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
          { q: qNationalEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
        ],
        directRssFeeds: [
          // Top Google News RSS Editions (HI + EN-IN) + BBC Hindi + PIB Gov of India
          {
            id: 'google_news_rss',
            label: 'Google News Hindi',
            url: 'https://news.google.com/rss?hl=hi&gl=IN&ceid=IN:hi',
            section: 'national',
          },
          {
            id: 'google_news_rss',
            label: 'Google News India',
            url: 'https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en',
            section: 'national',
          },
          {
            id: 'bbc_world_rss',
            label: 'BBC Hindi',
            url: 'https://feeds.bbci.co.uk/hindi/rss.xml',
            section: 'national',
          },
          {
            id: 'pib_india_rss',
            label: 'PIB India',
            url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3',
            section: 'national',
          },
        ],
      });

      querySpecs.push({
        id: 'business_india',
        section: 'business',
        labelHi: 'व्यापार व अर्थव्यवस्था',
        labelEn: 'Business & Economy',
        googleNewsQueries: [
          { q: 'भारत अर्थव्यवस्था व्यापार समाचार', hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
          { q: qBusinessEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
        ],
        directRssFeeds: [],
      });

      querySpecs.push({
        id: 'science_tech_india',
        section: 'science_tech',
        labelHi: 'विज्ञान व टेक्नोलॉजी',
        labelEn: 'Science & Technology',
        googleNewsQueries: [
          { q: 'भारत टेक्नोलॉजी विज्ञान समाचार', hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
          { q: qTechEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
        ],
        directRssFeeds: [
          {
            id: 'bbc_world_rss',
            label: 'BBC Technology',
            url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
            section: 'science_tech',
          },
        ],
      });

      querySpecs.push({
        id: 'sports_india',
        section: 'sports',
        labelHi: 'खेल जगत',
        labelEn: 'Sports',
        googleNewsQueries: [
          { q: 'भारत खेल क्रिकेट समाचार', hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
          { q: qSportsEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
        ],
        directRssFeeds: [
          {
            id: 'bbc_world_rss',
            label: 'BBC Sport',
            url: 'https://feeds.bbci.co.uk/sport/rss.xml',
            section: 'sports',
          },
        ],
      });

      if (!explicitIndiaOnly) {
        querySpecs.push({
          id: 'world_broad',
          section: 'international',
          labelHi: 'अंतर्राष्ट्रीय समाचार',
          labelEn: 'International News',
          googleNewsQueries: [
            { q: 'विश्व अंतरराष्ट्रीय समाचार', hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
            { q: qWorldEn, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
          ],
          directRssFeeds: [
            {
              id: 'bbc_world_rss',
              label: 'BBC World',
              url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
              section: 'international',
            },
          ],
        });
      }

      if (verifiedStateEntity) {
        const stEn = verifiedStateEntity.replace(/\b\w/g, (c) => c.toUpperCase());
        const stHi = STATE_DEVANAGARI_LABELS[verifiedStateEntity] || stEn;
        querySpecs.push({
          id: `verified_state_${verifiedStateEntity}`,
          section: verifiedStateEntity === 'rajasthan' ? 'rajasthan' : 'local',
          labelHi: `${stHi} समाचार`,
          labelEn: `${stEn} News`,
          googleNewsQueries: [
            { q: `${stHi} समाचार`, hl: 'hi', gl: 'IN', ceid: 'IN:hi' },
            { q: `${stEn} latest news today when:1d`, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
          ],
          directRssFeeds: [],
        });
      }
    }
  }

  const effectiveTopic =
    geo.cityEntity
      ? `${CITY_DEVANAGARI_LABELS[geo.cityEntity] || geo.cityEntity} News`
      : geo.stateEntity
        ? `${STATE_DEVANAGARI_LABELS[geo.stateEntity] || geo.stateEntity} News`
        : scope === 'technology'
          ? 'Technology & AI News'
          : scope === 'sports'
            ? 'Sports & Cricket News'
            : scope === 'world'
              ? 'World News'
              : scope === 'business_economy'
                ? 'Business & Economy News'
                : scope === 'topic_specific' && cleanTopicRaw
                  ? cleanTopicRaw
                  : 'India Latest Breaking News';

  const requiredTokens = geo.cityEntity
    ? geo.cityAliases
    : geo.stateEntity
      ? geo.stateAliases
      : scope === 'topic_specific' && cleanTopicRaw
        ? cleanTopicRaw
            .toLowerCase()
            .split(/\s+/)
            .filter((t) => t.length >= 3)
        : [];

  const explicitLocation =
    geo.cityEntity && geo.stateEntity
      ? `${geo.cityEntity}, ${geo.stateEntity}`
      : geo.cityEntity || geo.stateEntity || verifiedStateEntity;

  const cacheScopeKey = [
    scope,
    geo.cityEntity || geo.stateEntity || verifiedStateEntity || 'all',
    strict24Hours ? '24h' : `${requestedWindowHours}h`,
    prefersHindiPresentation ? 'hi_pref' : 'en_pref',
    scope === 'topic_specific' ? cleanTopicRaw.toLowerCase() : 'broad',
  ].join('::');

  return {
    isNewsQuery: true,
    cleanTopic: effectiveTopic,
    scope,
    requestedCount,
    requestedWindowHours,
    strict24Hours,
    targetLanguage: languageCode,
    prefersHindiPresentation,
    explicitLocation,
    cityEntity: geo.cityEntity,
    cityAliases: geo.cityAliases,
    stateEntity: geo.stateEntity ?? verifiedStateEntity,
    stateAliases: geo.stateAliases.length > 0 ? geo.stateAliases : verifiedStateAliases,
    requiredTokens,
    querySpecs,
    generatedSearchQueries: Array.from(new Set(generatedSearchQueries)),
    cacheScopeKey,
  };
}

const TRUSTED_PUBLISHER_SCORES: Array<[RegExp, number]> = [
  [/\b(pib|press information bureau|pmindia|gov\.in|nic\.in)\b/i, 100],
  [/\b(reuters|bbc news|bbc hindi|bbc sport|bbc|associated press|ap news|pti)\b/i, 96],
  [/\b(the hindu|indian express|hindustan times|times of india|ndtv|livemint|economic times|business standard)\b/i, 90],
  [/\b(amar ujala|dainik bhaskar|rajasthan patrika|patrika|navbharat times|dainik jagran|jansatta|aaj tak|abp news|zee news|news18|punjab kesari|prabhat khabar|oneindia hindi|bhaskar|live hindustan|hindustan)\b/i, 86],
  [/\b(ani|moneycontrol|cnbctv18|espncricinfo|cricbuzz|techcrunch|wired|ars technica|the verge)\b/i, 82],
];

export function scorePublisherAuthority(publisher: string, url: string): number {
  const hay = `${publisher} ${url}`.toLowerCase();
  for (const [re, score] of TRUSTED_PUBLISHER_SCORES) {
    if (re.test(hay)) return score;
  }
  return 60;
}

export function normalizeNewsTitleTokens(title: string): Set<string> {
  const cleaned = title
    .toLowerCase()
    .replace(/\s+[-–|]\s+[^-–|]{2,45}$/u, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = cleaned
    .split(' ')
    .filter((t) => t.length >= 3 && !CONVERSATIONAL_NEWS_FILLERS.has(t));
  return new Set(tokens);
}

function canonicalTitleString(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+[-–|]\s+[^-–|]{2,45}$/u, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSameNewsStory(aTitle: string, bTitle: string, aUrl?: string, bUrl?: string): boolean {
  if (aUrl && bUrl) {
    try {
      const ua = new URL(aUrl);
      const ub = new URL(bUrl);
      if (ua.hostname === ub.hostname && ua.pathname === ub.pathname && ua.search === ub.search) {
        return true;
      }
    } catch {
      if (aUrl === bUrl) return true;
    }
  }
  const ca = canonicalTitleString(aTitle);
  const cb = canonicalTitleString(bTitle);
  if (!ca || !cb) return false;
  if (ca === cb) return true;

  const ta = normalizeNewsTitleTokens(aTitle);
  const tb = normalizeNewsTitleTokens(bTitle);
  if (ta.size === 0 || tb.size === 0) return false;

  let overlap = 0;
  for (const w of ta) {
    if (tb.has(w)) overlap += 1;
  }
  const minSize = Math.min(ta.size, tb.size);
  const unionSize = new Set([...ta, ...tb]).size;
  const jaccard = unionSize > 0 ? overlap / unionSize : 0;
  const containment = minSize > 0 ? overlap / minSize : 0;

  return (overlap >= 4 && jaccard >= 0.55) || (overlap >= 4 && containment >= 0.78);
}

export function deduplicateNewsArticles(
  articles: VerifiedNewsArticle[],
  preferHindi = false
): VerifiedNewsArticle[] {
  const clusters: VerifiedNewsArticle[][] = [];

  for (const article of articles) {
    let matchedCluster: VerifiedNewsArticle[] | undefined;
    for (const cluster of clusters) {
      if (
        cluster.some((existing) =>
          isSameNewsStory(existing.title, article.title, existing.url, article.url)
        )
      ) {
        matchedCluster = cluster;
        break;
      }
    }
    if (matchedCluster) {
      matchedCluster.push(article);
    } else {
      clusters.push([article]);
    }
  }

  return clusters.map((cluster) => {
    const sorted = [...cluster].sort((a, b) => {
      const langBoostA = preferHindi && a.languageHint === 'hi' ? 18 : 0;
      const langBoostB = preferHindi && b.languageHint === 'hi' ? 18 : 0;
      const specPenaltyA = a.speculative ? -15 : 0;
      const specPenaltyB = b.speculative ? -15 : 0;
      const scoreA = a.authorityScore + langBoostA + specPenaltyA - a.ageHours * 0.4;
      const scoreB = b.authorityScore + langBoostB + specPenaltyB - b.ageHours * 0.4;
      return scoreB - scoreA;
    });
    const winner = { ...sorted[0] };
    const publishers = Array.from(
      new Set(cluster.map((c) => c.publisher.trim()).filter(Boolean))
    );
    const bestSummary =
      cluster
        .map((c) => c.summary)
        .filter((s) => s && s.length > 25 && !/^https?:\/\//i.test(s))
        .sort((x, y) => {
          const xHi = preferHindi && /[\u0900-\u097f]/.test(x) ? 200 : 0;
          const yHi = preferHindi && /[\u0900-\u097f]/.test(y) ? 200 : 0;
          return y.length + yHi - (x.length + xHi);
        })[0] || winner.summary;

    winner.summary = bestSummary;
    winner.corroboratingPublishers = publishers;
    winner.corroboratedBy = Math.max(1, publishers.length);
    return winner;
  });
}

export class VerifiedArticleCache {
  private articleByUrl = new Map<string, { article: VerifiedNewsArticle; cachedAtMs: number }>();
  private scopeIndex = new Map<string, { urls: string[]; cachedAtMs: number; expiresAtMs: number }>();
  private scopeTtlMs: number;

  constructor(scopeTtlMs = 4 * 60 * 1000) {
    this.scopeTtlMs = scopeTtlMs;
  }

  setScopeArticles(
    scopeKey: string,
    articles: VerifiedNewsArticle[],
    nowMs = Date.now()
  ): void {
    const urls: string[] = [];
    for (const art of articles) {
      if (!art.publishedIso || !Number.isFinite(art.publishedMs)) continue;
      // Preserve immutable publication timestamp on insert; never mutate original publishedIso
      this.articleByUrl.set(art.url, { article: { ...art }, cachedAtMs: nowMs });
      urls.push(art.url);
    }
    this.scopeIndex.set(scopeKey, {
      urls,
      cachedAtMs: nowMs,
      expiresAtMs: nowMs + this.scopeTtlMs,
    });
    if (this.articleByUrl.size > 600) {
      const oldestKey = this.articleByUrl.keys().next().value;
      if (oldestKey) this.articleByUrl.delete(oldestKey);
    }
  }

  getFreshArticlesForScope(
    scopeKey: string,
    requestedMaxHours: number,
    strict24Hours: boolean,
    nowMs = Date.now()
  ): VerifiedNewsArticle[] | null {
    const indexRec = this.scopeIndex.get(scopeKey);
    if (!indexRec || nowMs > indexRec.expiresAtMs) {
      if (indexRec) this.scopeIndex.delete(scopeKey);
      return null;
    }

    const fresh: VerifiedNewsArticle[] = [];
    for (const url of indexRec.urls) {
      const stored = this.articleByUrl.get(url);
      if (!stored) continue;
      // Re-verify freshness against current `nowMs` and immutable `publishedMs`
      const check = classifyIstFreshness(
        stored.article.publishedMs,
        nowMs,
        requestedMaxHours,
        strict24Hours
      );
      if (!check.valid || !check.withinRequestedWindow) {
        continue;
      }
      fresh.push({
        ...stored.article,
        ageHours: check.ageHours ?? stored.article.ageHours,
        freshness: check.freshness,
      });
    }

    return fresh.length > 0 ? fresh : null;
  }

  clear(): void {
    this.articleByUrl.clear();
    this.scopeIndex.clear();
  }
}

export function extractBestFactualSummary(
  title: string,
  rawSnippet?: string,
  publisher?: string
): string {
  const cleanSnippet = (rawSnippet || '')
    .replace(/\s+/g, ' ')
    .trim();
  const normTitle = canonicalTitleString(title);
  const normSnip = canonicalTitleString(cleanSnippet);

  // Google News RSS <description> often just repeats `<a href>Headline</a> Publisher`
  const isDuplicateSnippet =
    !cleanSnippet ||
    cleanSnippet.length < 18 ||
    normSnip === normTitle ||
    normSnip.startsWith(normTitle) ||
    (publisher &&
      normSnip.replace(publisher.toLowerCase(), '').trim() === normTitle);

  if (!isDuplicateSnippet) {
    return cleanSnippet.slice(0, 220);
  }
  return '';
}

const SECTION_HEADINGS_HI: Record<NewsCategorySection, string> = {
  national: 'राष्ट्रीय समाचार (भारत)',
  rajasthan: 'राजस्थान समाचार',
  local: 'स्थानीय / क्षेत्रीय समाचार',
  international: 'अंतर्राष्ट्रीय समाचार',
  business: 'व्यापार व अर्थव्यवस्था',
  science_tech: 'विज्ञान व टेक्नोलॉजी',
  sports: 'खेल जगत',
};

const SECTION_HEADINGS_EN: Record<NewsCategorySection, string> = {
  national: 'National News (India)',
  rajasthan: 'Rajasthan News',
  local: 'Regional / Local News',
  international: 'International News',
  business: 'Business & Economy',
  science_tech: 'Science & Technology',
  sports: 'Sports',
};

export function formatVerifiedNewsResponse(params: {
  plan: NewsIntentPlan;
  articles: VerifiedNewsArticle[];
  pibBulletins?: Array<{ title: string; url: string }>;
  cacheReused: boolean;
  nowMs?: number;
}): {
  text: string;
  usedArticles: VerifiedNewsArticle[];
  rejectedOldCount: number;
} {
  const nowMs = params.nowMs ?? Date.now();
  const isHindiMode = params.plan.prefersHindiPresentation;
  const nowIstLabel = formatIstTimestamp(nowMs, isHindiMode ? 'hi' : 'en');
  const limit = Math.max(8, Math.min(12, params.plan.requestedCount || 10));

  // Filter strictly for recent/within-window verified articles
  const recentNonSpec = params.articles.filter((a) => {
    const check = classifyIstFreshness(
      a.publishedMs,
      nowMs,
      params.plan.requestedWindowHours,
      params.plan.strict24Hours
    );
    return check.valid && check.withinRequestedWindow && !a.speculative;
  });

  const rejectedOldCount = params.articles.length - recentNonSpec.length;

  // Diversify sections for broad queries while prioritizing Hindi sources when Hindi/Hinglish asked
  let selected: VerifiedNewsArticle[] = [];
  if (params.plan.scope === 'national_india_broad') {
    const bySection = new Map<NewsCategorySection, VerifiedNewsArticle[]>();
    for (const item of recentNonSpec) {
      const list = bySection.get(item.section) ?? [];
      list.push(item);
      bySection.set(item.section, list);
    }

    const sectionOrder: NewsCategorySection[] = [
      'national',
      'business',
      'science_tech',
      'sports',
      'international',
      'rajasthan',
      'local',
    ];
    const quotas: Partial<Record<NewsCategorySection, number>> = {
      national: 4,
      business: 2,
      science_tech: 2,
      sports: 2,
      international: 2,
      rajasthan: 2,
      local: 2,
    };

    const chosenUrls = new Set<string>();
    for (const sec of sectionOrder) {
      const list = bySection.get(sec) ?? [];
      const cap = quotas[sec] ?? 2;
      for (const art of list.slice(0, cap)) {
        if (!chosenUrls.has(art.url) && selected.length < limit) {
          chosenUrls.add(art.url);
          selected.push(art);
        }
      }
    }
    for (const art of recentNonSpec) {
      if (selected.length >= limit) break;
      if (!chosenUrls.has(art.url)) {
        chosenUrls.add(art.url);
        selected.push(art);
      }
    }
  } else {
    selected = recentNonSpec.slice(0, limit);
  }

  const lines: string[] = [];
  const headerPrefix = isHindiMode
    ? `*सार्वजनिक समाचार अपडेट (${params.plan.cleanTopic} · बिना Search API Key · ${params.cacheReused ? 'वेरिफाइड कैश' : 'लाइव RSS'} · समय: ${nowIstLabel})*`
    : `*Key-Free Live News (${params.plan.cleanTopic} · ${params.cacheReused ? 'Verified Cache' : 'Live RSS'} · Checked: ${nowIstLabel})*`;
  lines.push(headerPrefix);

  if (selected.length === 0) {
    const emptyNotice = isHindiMode
      ? `### ताज़ा समाचार सत्यापन (${nowIstLabel})\n"${params.plan.cleanTopic}" के लिए पिछले ${params.plan.requestedWindowHours} घंटे (${params.plan.strict24Hours ? '24 घंटे की सीमा' : 'आज की IST तिथि'}) में कोई सत्यापित (timestamp-verified) ताज़ा समाचार सार्वजनिक RSS फ़ीड में नहीं मिला।\n\nपुरानी या बिना-तारीख़ वाली खबरें आज की खबरों के रूप में नहीं दिखाई गई हैं।`
      : `### Live News Freshness Verification (${nowIstLabel})\nNo timestamp-verified articles matching "${params.plan.cleanTopic}" were found within the requested ${params.plan.requestedWindowHours}-hour IST window.\n\nOlder background articles were strictly excluded rather than labeled as today's news.`;
    lines.push(emptyNotice);
    return { text: lines.join('\n\n'), usedArticles: [], rejectedOldCount };
  }

  const shouldGroupBySections =
    params.plan.scope === 'national_india_broad' &&
    new Set(selected.map((s) => s.section)).size > 1;

  if (shouldGroupBySections) {
    const sectionOrder: NewsCategorySection[] = [
      'national',
      'rajasthan',
      'local',
      'business',
      'science_tech',
      'sports',
      'international',
    ];
    let counter = 1;
    for (const sec of sectionOrder) {
      const group = selected.filter((s) => s.section === sec);
      if (group.length === 0) continue;
      const heading = isHindiMode ? SECTION_HEADINGS_HI[sec] : SECTION_HEADINGS_EN[sec];
      const itemBlocks = group.map((art) => {
        const idx = counter;
        counter += 1;
        return formatSingleHeadlineBlock(art, idx, isHindiMode);
      });
      lines.push(`### ${heading}\n\n${itemBlocks.join('\n\n')}`);
    }
  } else {
    const singleTitle =
      isHindiMode
        ? `### ${params.plan.cleanTopic} — शीर्ष ${selected.length} सत्यापित खबरें`
        : `### ${params.plan.cleanTopic} — Top ${selected.length} Verified Headlines`;
    const itemBlocks = selected.map((art, i) =>
      formatSingleHeadlineBlock(art, i + 1, isHindiMode)
    );
    lines.push(`${singleTitle}\n\n${itemBlocks.join('\n\n')}`);
  }

  if (params.pibBulletins && params.pibBulletins.length > 0 && params.plan.scope === 'national_india_broad') {
    const pibTitle = isHindiMode
      ? '### आधिकारिक सरकारी सूचनाएं — PIB भारत (तिथि रहित फ़ीड)'
      : '### Official Government Bulletins — PIB India (Feed omits item timestamp)';
    const pibRows = params.pibBulletins
      .slice(0, 3)
      .map((p) => `- **${p.title}** — *PIB India (Gov. of India)* · [आधिकारिक विज्ञप्ति / Release](${p.url})`)
      .join('\n');
    lines.push(`${pibTitle}\n${pibRows}`);
  }

  const footerNote = isHindiMode
    ? `*सत्यापन नोट: ऊपर दिखाई गई सभी ${selected.length} खबरें IST (Asia/Kolkata) प्रकाशन समय के साथ सत्यापित हैं${rejectedOldCount > 0 ? ` (${rejectedOldCount} पुरानी/अमान्य खबरें हटाई गईं)` : ''}। खोज क्वेरी: ${params.plan.generatedSearchQueries.slice(0, 4).join(' | ')}*`
    : `*Freshness Verification: All ${selected.length} headlines verified against Asia/Kolkata (IST) publication timestamps${rejectedOldCount > 0 ? ` (${rejectedOldCount} older items excluded)` : ''}. Queries: ${params.plan.generatedSearchQueries.slice(0, 4).join(' | ')}*`;
  lines.push(footerNote);

  return {
    text: lines.join('\n\n'),
    usedArticles: selected,
    rejectedOldCount,
  };
}

function formatSingleHeadlineBlock(
  art: VerifiedNewsArticle,
  index: number,
  isHindiMode: boolean
): string {
  const pubTime = isHindiMode ? art.istDateTimeHi : art.istDateTimeEn;
  const factualSummary = extractBestFactualSummary(art.title, art.summary, art.publisher);
  const summaryLine = factualSummary
    ? isHindiMode
      ? `\n   - **सारांश:** ${factualSummary}`
      : `\n   - **Summary:** ${factualSummary}`
    : '';
  const multiSourceNote =
    art.corroboratedBy > 1
      ? isHindiMode
        ? ` · ${art.corroboratedBy} स्रोतों से पुष्ट`
        : ` · Confirmed across ${art.corroboratedBy} outlets`
      : '';

  if (isHindiMode) {
    return (
      `${index}. **${art.title}**${summaryLine}\n` +
      `   - **प्रकाशक:** ${art.publisher}${multiSourceNote} | **प्रकाशन समय:** \`${pubTime}\`\n` +
      `   - **स्रोत लिंक:** [पूरी खबर पढ़ें](${art.url})`
    );
  }
  return (
    `${index}. **${art.title}**${summaryLine}\n` +
    `   - **Publisher:** ${art.publisher}${multiSourceNote} | **Published:** \`${pubTime}\`\n` +
    `   - **Source:** [Read Full Article](${art.url})`
  );
}
