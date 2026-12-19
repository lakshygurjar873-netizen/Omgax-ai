import {
  auditMathAndEvaluatorClaims,
  evaluateExactArithmetic,
} from './mathVerification';
import {
  classifyMemoryProjectNamespace,
  detectProjectNamespacesInText,
} from './memoryEngine';
import {
  GroundingSource,
  HallucinationAuditReport,
  HallucinationFlag,
  KnowledgeBoundaryTier,
  MemoryItem,
  SelfCheckFinding,
  SelfCheckReport,
} from './types';

const RELEVANCE_STOPWORDS = new Set([
  'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how', 'is', 'are', 'was', 'were',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'had', 'can', 'could', 'would',
  'should', 'will', 'please', 'tell', 'give', 'show', 'explain', 'about', 'into', 'your', 'mine',
  'kya', 'hai', 'hain', 'kaise', 'kaisa', 'kaisi', 'mujhe', 'batao', 'bataiye', 'samjhao', 'karo',
  'aaj', 'taaza', 'ke', 'ki', 'ka', 'mein', 'aur', 'par', 'se', 'ko',
]);

export function verifyAnswerAddressesQuestion(
  query: string,
  responseText: string
): { addressesQuestion: boolean; coverageScore: number; missingTopics: string[] } {
  const cleanQuery = query.trim();
  const cleanResp = responseText.trim();
  if (!cleanResp) {
    return { addressesQuestion: false, coverageScore: 0, missingTopics: [cleanQuery] };
  }
  if (/^(hi|hello|hey|namaste|thanks|thank you|shukriya|ok|okay)[!.\s]*$/i.test(cleanQuery)) {
    return { addressesQuestion: true, coverageScore: 1, missingTopics: [] };
  }

  const queryTokens = Array.from(
    new Set(
      cleanQuery
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !RELEVANCE_STOPWORDS.has(t))
    )
  );

  if (queryTokens.length === 0) {
    return { addressesQuestion: true, coverageScore: 1, missingTopics: [] };
  }

  const lowerResp = cleanResp.toLowerCase();
  const matched: string[] = [];
  const missing: string[] = [];

  for (const tok of queryTokens) {
    if (lowerResp.includes(tok) || (tok.length >= 5 && lowerResp.includes(tok.slice(0, Math.min(tok.length - 1, 5))))) {
      matched.push(tok);
    } else {
      missing.push(tok);
    }
  }

  const coverageScore = Number((matched.length / queryTokens.length).toFixed(2));
  const acknowledgesGap =
    /\b(cannot verify|unable to|missing information|local deterministic engine|not available|unavailable|insufficient)\b/i.test(
      lowerResp
    );
  const addressesQuestion =
    matched.length > 0 || acknowledgesGap || (cleanResp.length < 40 && coverageScore >= 0.5);

  return {
    addressesQuestion,
    coverageScore,
    missingTopics: missing.slice(0, 5),
  };
}

export function classifyKnowledgeBoundaries(params: {
  verifiedClaims: string[];
  estimates: string[];
  assumptions: string[];
  unsupportedClaims: string[];
  sources: GroundingSource[];
  missingTopics: string[];
  isOfflineFallback?: boolean;
}): Array<{ tier: KnowledgeBoundaryTier; summary: string }> {
  const boundaries: Array<{ tier: KnowledgeBoundaryTier; summary: string }> = [];

  if (params.sources.length > 0) {
    boundaries.push({
      tier: 'verified_current',
      summary: `${params.sources.length} external reference source(s) attached for current or factual verification.`,
    });
  }

  if (params.verifiedClaims.length > 0) {
    boundaries.push({
      tier: 'known_fact',
      summary: `${params.verifiedClaims.length} claim(s) backed by deterministic math, stored user memory, or cited evidence.`,
    });
  }

  if (params.estimates.length > 0 || params.assumptions.length > 0) {
    boundaries.push({
      tier: 'inference',
      summary: `${params.estimates.length} numeric estimate(s) and ${params.assumptions.length} conditional assumption(s) derived from context.`,
    });
  }

  if (params.unsupportedClaims.length > 0 || params.isOfflineFallback) {
    boundaries.push({
      tier: 'uncertainty',
      summary:
        params.unsupportedClaims.length > 0
          ? `${params.unsupportedClaims.length} claim(s) lack direct citations and should be treated cautiously.`
          : 'Generated via offline deterministic fallback without live cloud synthesis.',
    });
  }

  if (params.missingTopics.length > 0 && params.sources.length === 0) {
    boundaries.push({
      tier: 'missing_info',
      summary: `Query terms needing stronger verification or context: ${params.missingTopics.join(', ')}.`,
    });
  }

  return boundaries;
}

export function normalizeSpokenArithmeticText(text: string): string {
  return text
    .replace(/\b(\d+(?:,\d{3})*(?:\.\d+)?)\s+(?:plus)\s+(?=\d)/gi, '$1 + ')
    .replace(/\b(\d+(?:,\d{3})*(?:\.\d+)?)\s+(?:minus)\s+(?=\d)/gi, '$1 - ')
    .replace(/\b(\d+(?:,\d{3})*(?:\.\d+)?)\s+(?:times|multiplied\s+by|guna)\s+(?=\d)/gi, '$1 * ')
    .replace(/\b(\d+(?:,\d{3})*(?:\.\d+)?)\s+(?:divided\s+by|bhaag)\s+(?=\d)/gi, '$1 / ')
    .replace(/\b(\d+(?:,\d{3})*(?:\.\d+)?)\s+(?:modulo)\s+(?=\d)/gi, '$1 % ');
}

// Safe recursive-descent arithmetic expression parser (no eval or Function)
export function evaluateSafeArithmetic(expr: string): number | null {
  const sanitized = normalizeSpokenArithmeticText(expr)
    .replace(/,/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .trim();
  if (!/^[0-9+\-*/().\s^%]+$/.test(sanitized) || sanitized.length === 0 || sanitized.length > 120) {
    return null;
  }

  let pos = 0;

  const skipWhitespace = () => {
    while (pos < sanitized.length && /\s/.test(sanitized[pos])) pos += 1;
  };

  const parseExpression = (): number => {
    let value = parseTerm();
    while (true) {
      skipWhitespace();
      if (sanitized[pos] === '+') {
        pos += 1;
        value += parseTerm();
      } else if (sanitized[pos] === '-') {
        pos += 1;
        value -= parseTerm();
      } else {
        break;
      }
    }
    return value;
  };

  const parseTerm = (): number => {
    let value = parsePower();
    while (true) {
      skipWhitespace();
      if (sanitized[pos] === '*') {
        pos += 1;
        value *= parsePower();
      } else if (sanitized[pos] === '/') {
        pos += 1;
        const divisor = parsePower();
        if (divisor === 0) throw new Error('Division by zero');
        value /= divisor;
      } else if (sanitized[pos] === '%') {
        pos += 1;
        const divisor = parsePower();
        if (divisor === 0) throw new Error('Modulo by zero');
        value %= divisor;
      } else {
        break;
      }
    }
    return value;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWhitespace();
    if (sanitized[pos] === '^') {
      pos += 1;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWhitespace();
    if (sanitized[pos] === '-') {
      pos += 1;
      return -parseUnary();
    }
    if (sanitized[pos] === '+') {
      pos += 1;
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWhitespace();
    if (sanitized[pos] === '(') {
      pos += 1;
      const val = parseExpression();
      skipWhitespace();
      if (sanitized[pos] !== ')') throw new Error('Unmatched parenthesis');
      pos += 1;
      return val;
    }

    const start = pos;
    let sawDigit = false;
    let sawDot = false;
    while (pos < sanitized.length) {
      const ch = sanitized[pos];
      if (ch >= '0' && ch <= '9') {
        sawDigit = true;
        pos += 1;
      } else if (ch === '.' && !sawDot) {
        sawDot = true;
        pos += 1;
      } else {
        break;
      }
    }

    if (!sawDigit) throw new Error('Expected number');
    const num = Number(sanitized.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number');
    return num;
  };

  try {
    const result = parseExpression();
    skipWhitespace();
    if (pos !== sanitized.length || !Number.isFinite(result)) {
      return null;
    }
    return Number(result.toFixed(6));
  } catch {
    return null;
  }
}

export function extractArithmeticExpressions(text: string): Array<{ expression: string; expected: number }> {
  const results: Array<{ expression: string; expected: number }> = [];
  const seen = new Set<string>();

  const spokenNormalized = normalizeSpokenArithmeticText(text);
  const pctRegex = /(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:,\d{3})*(?:\.\d+)?)/gi;
  const substitutedFragments = new Set<string>();
  const normalizedForCompound = spokenNormalized.replace(pctRegex, (_full, pctRaw: string, baseRaw: string) => {
    const cleanBase = baseRaw.replace(/,/g, '');
    const sub = `((${pctRaw} / 100) * ${cleanBase})`;
    substitutedFragments.add(sub);
    return sub;
  });

  let pctMatch: RegExpExecArray | null;
  pctRegex.lastIndex = 0;
  while ((pctMatch = pctRegex.exec(text)) !== null) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2].replace(/,/g, ''));
    if (Number.isFinite(pct) && Number.isFinite(base)) {
      const expected = Number(((pct / 100) * base).toFixed(6));
      const expr = `${pct}% of ${base}`;
      if (!seen.has(expr)) {
        seen.add(expr);
        results.push({ expression: expr, expected });
      }
    }
  }

  const exprRegex = /(?:\(\s*)*\d+(?:,\d{3})*(?:\.\d+)?(?:\s*\))*(?:\s*[+\-*/^×÷]\s*(?:\(\s*)*\d+(?:,\d{3})*(?:\.\d+)?(?:\s*\))*)+/g;
  let match: RegExpExecArray | null;
  while ((match = exprRegex.exec(normalizedForCompound)) !== null) {
    const candidate = match[0].trim();
    if (substitutedFragments.has(candidate)) {
      continue;
    }
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(candidate) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(candidate)) {
      continue;
    }
    const evaluated = evaluateSafeArithmetic(candidate);
    if (evaluated !== null && !seen.has(candidate)) {
      seen.add(candidate);
      results.push({ expression: candidate, expected: evaluated });
    }
  }

  return results.slice(0, 6);
}

function extractNumbersFromText(text: string): number[] {
  const matches = text.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/g) ?? [];
  return matches.map(Number).filter(Number.isFinite);
}

export function verifyInlineEquationsInResponse(
  responseText: string
): Array<{ expression: string; claimed: number; expected: number; claimedExact?: string; expectedExact?: string }> {
  const prose = responseText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ');

  const corrections: Array<{ expression: string; claimed: number; expected: number; claimedExact?: string; expectedExact?: string }> = [];
  const seen = new Set<string>();

  const eqRegex =
    /(?:^|[\s(:*])((?:\(\s*)*\d+(?:,\d{3})*(?:\.\d+)?(?:\s*\))*(?:\s*[+\-*/^×÷]\s*(?:\(\s*)*\d+(?:,\d{3})*(?:\.\d+)?(?:\s*\))*)+)\s*=\s*(-?\d+(?:,\d{3})*(?:\.\d+)?)(?![\w=/%]|\.\d)/g;

  let match: RegExpExecArray | null;
  while ((match = eqRegex.exec(prose)) !== null) {
    const rawExpr = match[1].trim();
    const claimedRaw = match[2].replace(/,/g, '');
    const claimed = Number(claimedRaw);

    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(rawExpr) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(rawExpr)) {
      continue;
    }

    const lookbehind = prose.slice(Math.max(0, match.index - 12), match.index).toLowerCase();
    if (/(?:approx|roughly|~|≈)/.test(lookbehind)) {
      continue;
    }

    const exact = evaluateExactArithmetic(rawExpr);
    const expected = exact?.approxNumber ?? evaluateSafeArithmetic(rawExpr);
    if (expected === null) continue;

    let mismatch = false;
    if (exact?.isExactInteger && /^-?\d+$/.test(claimedRaw)) {
      mismatch = BigInt(claimedRaw) !== exact.num;
    } else if (Number.isFinite(claimed)) {
      const tolerance = exact?.isExactInteger
        ? 0.001
        : Math.min(0.5, Math.max(0.001, Math.abs(expected) * 0.001));
      mismatch = Math.abs(expected - claimed) > tolerance;
    }

    if (mismatch && !seen.has(rawExpr)) {
      seen.add(rawExpr);
      corrections.push({
        expression: rawExpr,
        claimed: Number.isFinite(claimed) ? claimed : 0,
        expected,
        claimedExact: claimedRaw,
        expectedExact: exact?.exactString ?? String(expected),
      });
    }
  }

  return corrections.slice(0, 6);
}

const CONTRADICTION_PAIRS: Array<[string[], string[]]> = [
  [['postgresql', 'postgres'], ['mongodb', 'mysql', 'sqlite']],
  [['kotlin', 'jetpack compose'], ['flutter', 'react native']],
  [['hindi'], ['french only', 'spanish only']],
  [['vegetarian', 'veg'], ['non-veg', 'chicken', 'beef', 'mutton']],
  [['dark mode'], ['light mode only']],
  [['offline first', 'local first'], ['cloud only']],
];

export function detectMemoryContradictions(
  responseText: string,
  memories: MemoryItem[],
  query = ''
): Array<{ memoryId: string; memoryTitle: string; detail: string }> {
  const lowerResponse = responseText.toLowerCase();
  const contradictions: Array<{ memoryId: string; memoryTitle: string; detail: string }> = [];
  const queryNamespaces = query ? detectProjectNamespacesInText(query) : [];

  for (const mem of memories) {
    if (!mem.approved) continue;

    // Cross-project leakage detection when prompt targets a specific single project (e.g. OMEGAX vs JARVIS)
    const memNs = classifyMemoryProjectNamespace(mem);
    if (
      queryNamespaces.length === 1 &&
      memNs &&
      memNs !== queryNamespaces[0] &&
      !new RegExp(`\\b(?:excluded|not|unrelated|separate|अलग)\\b[\\s\\S]{0,60}\\b${memNs}\\b`, 'i').test(lowerResponse)
    ) {
      if (new RegExp(`\\b${memNs}\\b`, 'i').test(lowerResponse)) {
        contradictions.push({
          memoryId: mem.id,
          memoryTitle: mem.title,
          detail: `Response leaked unrelated project "${memNs.toUpperCase()}" context into "${queryNamespaces[0].toUpperCase()}" scoped query.`,
        });
      }
    }

    if (mem.category !== 'decision' && mem.category !== 'preference' && mem.category !== 'project') {
      continue;
    }
    const lowerMem = `${mem.title} ${mem.content}`.toLowerCase();

    for (const [groupA, groupB] of CONTRADICTION_PAIRS) {
      const memInA = groupA.some((kw) => lowerMem.includes(kw));
      const memInB = groupB.some((kw) => lowerMem.includes(kw));

      if (memInA && groupB.some((kw) => lowerResponse.includes(kw))) {
        const hit = groupB.find((kw) => lowerResponse.includes(kw));
        contradictions.push({
          memoryId: mem.id,
          memoryTitle: mem.title,
          detail: `Response mentions "${hit}", which may conflict with stored ${mem.category} "${mem.title}".`,
        });
      } else if (memInB && groupA.some((kw) => lowerResponse.includes(kw))) {
        const hit = groupA.find((kw) => lowerResponse.includes(kw));
        contradictions.push({
          memoryId: mem.id,
          memoryTitle: mem.title,
          detail: `Response mentions "${hit}", which may conflict with stored ${mem.category} "${mem.title}".`,
        });
      }
    }
  }

  return contradictions;
}

export function analyzeClaimsAndAssumptions(params: {
  query: string;
  responseText: string;
  calculatedChecks: Array<{ expression: string; expected: number; matchedInText: boolean }>;
  memories: MemoryItem[];
  sources: GroundingSource[];
  isOfflineFallback?: boolean;
}): {
  verifiedClaims: string[];
  estimates: string[];
  assumptions: string[];
  unsupportedClaims: string[];
} {
  const verifiedClaims: string[] = [];
  const estimates: string[] = [];
  const assumptions: string[] = [];
  const unsupportedClaims: string[] = [];

  const prose = params.responseText.replace(/```[\s\S]*?```/g, ' ');
  const sentences = prose
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.replace(/^[-*#\d.)\s]+/, '').trim())
    .filter((s) => s.length >= 16);

  const hasGroundedSources = params.sources.length > 0;
  const approvedMemTokens = params.memories
    .filter((m) => m.approved && !m.encrypted)
    .map((m) => ({
      title: m.title.toLowerCase(),
      words: m.content
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length >= 4),
    }));

  for (const calc of params.calculatedChecks) {
    if (calc.matchedInText) {
      verifiedClaims.push(`Calculated ${calc.expression} = ${calc.expected} (verified independently).`);
    }
  }

  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();

    if (
      /\b(i have set (?:an?|your) alarm|i (?:have )?called|i sent (?:an?|the) sms|alarm has been set on your phone|opened whatsapp on your device)\b/i.test(
        sentence
      )
    ) {
      unsupportedClaims.push(
        `Claimed direct Android device execution without a native bridge confirmation: "${sentence.slice(0, 120)}"`
      );
      continue;
    }

    if (
      /\b(roughly|approximately|approx|estimated|estimate|around|between\s+\d+\s+and\s+\d+|projected|forecast|lagbhag|andazan)\b/i.test(
        lower
      ) &&
      /\d/.test(sentence)
    ) {
      estimates.push(sentence.slice(0, 160));
      continue;
    }

    if (
      /\b(assume|assuming|might|could|likely|probably|typically|depends on|may vary|roughly|approximately|approx|estimated|maan lete|shayad|ho sakta)\b/i.test(
        lower
      )
    ) {
      assumptions.push(sentence.slice(0, 160));
      continue;
    }

    const backedBySource =
      hasGroundedSources &&
      (/\b(according to|source|reported|study|docs|cited|http)\b/i.test(lower) ||
        /\[\d+\]/.test(sentence) ||
        /\b\d+(?:\.\d+)?%\b/.test(sentence));

    const backedByMemory = approvedMemTokens.some(
      (mem) =>
        lower.includes(mem.title) ||
        mem.words.filter((w) => lower.includes(w)).length >= 2
    );

    if (backedBySource || backedByMemory) {
      verifiedClaims.push(sentence.slice(0, 160));
      continue;
    }

    const assertiveStatOrRecentFact =
      (/\b\d+(?:\.\d+)?%\b/.test(sentence) ||
        /\b(2025|2026|benchmark|market share|latest release|ranked #?1|studies show|research proves)\b/i.test(lower)) &&
      !params.calculatedChecks.some((c) => sentence.includes(String(c.expected)));

    if (assertiveStatOrRecentFact && (!hasGroundedSources || params.isOfflineFallback)) {
      unsupportedClaims.push(sentence.slice(0, 160));
    }
  }

  return {
    verifiedClaims: Array.from(new Set(verifiedClaims)).slice(0, 5),
    estimates: Array.from(new Set(estimates)).slice(0, 5),
    assumptions: Array.from(new Set(assumptions)).slice(0, 5),
    unsupportedClaims: Array.from(new Set(unsupportedClaims)).slice(0, 5),
  };
}

const KNOWN_SAFE_LINK_HOSTS = new Set([
  'www.google.com',
  'google.com',
  'search.brave.com',
  'www.perplexity.ai',
  'perplexity.ai',
  'maps.google.com',
  'en.wikipedia.org',
  'hi.wikipedia.org',
]);

export function detectHallucinations(params: {
  query: string;
  responseText: string;
  sources?: GroundingSource[];
  verifiedClaims?: string[];
  unsupportedClaims?: string[];
  correctedEquations?: Array<{ expression: string; claimed: number; expected: number; claimedExact?: string; expectedExact?: string }>;
  memoryContradictions?: Array<{ memoryId: string; memoryTitle: string; detail: string }>;
  usedSearchGrounding?: boolean;
  codeExecuted?: boolean;
}): HallucinationAuditReport {
  const flags: HallucinationFlag[] = [];
  const sources = params.sources ?? [];
  const allowedHosts = new Set<string>(KNOWN_SAFE_LINK_HOSTS);

  const addUrlsFromText = (text: string) => {
    const matches = text.match(/https?:\/\/[^\s)\]>'"`]+/gi) ?? [];
    for (const raw of matches) {
      try {
        const cleaned = raw.replace(/[.,;!?]+$/, '');
        allowedHosts.add(new URL(cleaned).hostname.toLowerCase().replace(/^www\./, ''));
      } catch {
        // ignore invalid url
      }
    }
  };

  for (const s of sources) {
    try {
      const host = new URL(s.url).hostname.toLowerCase().replace(/^www\./, '');
      allowedHosts.add(host);
    } catch {
      // ignore invalid source url
    }
  }
  addUrlsFromText(params.query);

  // 1. Detect unverified URLs cited inside assistant prose that never came from sources or query
  const proseNoCode = params.responseText.replace(/```[\s\S]*?```/g, ' ');
  const citedUrls = proseNoCode.match(/https?:\/\/[^\s)\]>'"`]+/gi) ?? [];
  const flaggedHosts = new Set<string>();
  for (const rawUrl of citedUrls) {
    try {
      const cleaned = rawUrl.replace(/[.,;!?]+$/, '');
      const u = new URL(cleaned);
      const host = u.hostname.toLowerCase().replace(/^www\./, '');
      if (host === 'localhost' || host === '127.0.0.1') continue;
      if (!allowedHosts.has(host) && !flaggedHosts.has(host)) {
        flaggedHosts.add(host);
        flags.push({
          type: 'unverified_url',
          severity: 'high',
          claim: cleaned.slice(0, 120),
          reason: `Cited external URL host (${host}) was not present in verified retrieved sources or user prompt.`,
        });
      }
    } catch {
      // skip malformed url fragments
    }
  }

  // 2. Inline arithmetic errors / numeric fabrications (supports exact BigInt string display)
  for (const eq of params.correctedEquations ?? []) {
    flags.push({
      type: 'internal_contradiction',
      severity: 'high',
      claim: `${eq.expression} = ${eq.claimedExact ?? eq.claimed}`,
      reason: `Independent evaluator computed ${eq.expectedExact ?? eq.expected} instead of ${eq.claimedExact ?? eq.claimed}.`,
    });
  }

  // 2b. Modulo-9 / digit-sum verification errors inside response
  const responseModAudit = auditMathAndEvaluatorClaims(proseNoCode);
  for (const issue of responseModAudit.issues) {
    if (issue.kind === 'invalid_mod9_verification' || issue.kind === 'invalid_digit_sum' || issue.kind === 'unproven_verification') {
      flags.push({
        type: 'internal_contradiction',
        severity: 'high',
        claim: issue.claimed,
        reason: issue.detail,
      });
    }
  }

  // 3. Memory & decision contradictions / cross-project leakage
  for (const mc of params.memoryContradictions ?? []) {
    flags.push({
      type: 'internal_contradiction',
      severity: 'medium',
      claim: mc.memoryTitle,
      reason: mc.detail,
    });
  }

  // 4. Unsupported assertive stats / device claims
  let hasDeviceFlag = false;
  for (const uc of params.unsupportedClaims ?? []) {
    const isDeviceClaim = uc.toLowerCase().includes('android device execution');
    if (isDeviceClaim) hasDeviceFlag = true;
    flags.push({
      type: isDeviceClaim ? 'device_claim' : 'ungrounded_recent_claim',
      severity: isDeviceClaim ? 'high' : 'medium',
      claim: uc.slice(0, 120),
      reason: isDeviceClaim
        ? 'Response claimed device execution without verified OS bridge confirmation.'
        : 'Assertive statistic or time-sensitive claim appears without retrieved source backing.',
    });
  }

  if (
    !hasDeviceFlag &&
    /\b(?:i\s+have\s+|i['’]ve\s+|already\s+)(?:opened|launched|turned\s+off|turned\s+on|disabled|enabled|sent|called|set)\b[\s\S]{0,40}\b(?:whatsapp|wi-?fi|bluetooth|alarm|sms|flashlight|camera|settings|phone)\b/i.test(
      proseNoCode
    )
  ) {
    flags.push({
      type: 'device_claim',
      severity: 'high',
      claim: 'Claimed local device/OS action execution',
      reason: 'Response claimed device/OS state modification without verified execution bridge confirmation.',
    });
  }

  // 4b. False success / unexecuted completion claims
  const notNegativeGuard = !/\b(not\s+(?:yet\s+)?(?:tested|executed|run|compiled|built)|untested|unable\s+to|could\s+not|cannot\s+(?:run|compile|build|verify)|नहीं\s+(?:चला|हुआ|सका))\b/i.test(
    proseNoCode
  );
  if (
    params.codeExecuted === false &&
    notNegativeGuard &&
    /\b(all\s+tests?\s+passed|tests?\s+executed\s+and\s+passed|verified\s+by\s+running\s+tests?|tested\s+and\s+production[- ]ready|code\s+ran\s+cleanly\s+with\s+zero\s+errors)\b/i.test(
      proseNoCode
    )
  ) {
    flags.push({
      type: 'device_claim',
      severity: 'high',
      claim: 'Claimed unexecuted code passed tests / was runtime-verified',
      reason: 'Response claimed runtime test execution passed without sandbox execution evidence.',
    });
  }

  if (
    notNegativeGuard &&
    /\b(apk\s+(?:has\s+been\s+|is\s+now\s+|was\s+)?(?:generated|built|compiled)|generated\s+the\s+(?:signed\s+|release\s+|debug\s+)?apk)\b/i.test(
      proseNoCode
    )
  ) {
    flags.push({
      type: 'device_claim',
      severity: 'high',
      claim: 'Claimed Android APK binary was built/generated',
      reason: 'Container runtime does not have Android SDK/Gradle to compile APK binaries directly.',
    });
  }

  if (
    (params.usedSearchGrounding === false || sources.length === 0) &&
    notNegativeGuard &&
    /\b(live\s+web\s+search\s+(?:completed|verified|fetched)|checked\s+live\s+websites?\s+(?:just\s+now|successfully)|verified\s+from\s+today['’]?s?\s+live\s+search)\b/i.test(
      proseNoCode
    )
  ) {
    flags.push({
      type: 'ungrounded_recent_claim',
      severity: 'high',
      claim: 'Claimed live web search succeeded when no live search sources exist',
      reason: 'Live search was disabled, skipped, or returned 0 sources, yet response claimed live web verification.',
    });
  }

  // 5. Deprecated or commonly hallucinated code API signatures (when coding is discussed without deprecation warning)
  if (
    !/deprecated|legacy|do not use|avoid|instead of/i.test(proseNoCode) &&
    /\b(openai\.Completion\.create|text-bison-001|gemini-1\.0-pro|ReactDOM\.render)\b/.test(
      params.responseText
    )
  ) {
    const match = params.responseText.match(
      /\b(openai\.Completion\.create|text-bison-001|gemini-1\.0-pro|ReactDOM\.render)\b/
    );
    if (match) {
      flags.push({
        type: 'hallucinated_code_api',
        severity: 'medium',
        claim: match[1],
        reason: `References deprecated or outdated API identifier "${match[1]}" as current code.`,
      });
    }
  }

  // Compute calibrated risk score (0 = zero hallucination signals, 100 = severe)
  let riskScore = 0;
  for (const flag of flags) {
    riskScore += flag.severity === 'high' ? 35 : flag.severity === 'medium' ? 18 : 8;
  }
  riskScore = Math.min(100, riskScore);

  const riskLevel: HallucinationAuditReport['riskLevel'] =
    riskScore >= 45 ? 'high' : riskScore >= 18 ? 'medium' : 'low';

  const verifiedCount = (params.verifiedClaims?.length ?? 0) + (sources.length > 0 ? 1 : 0);
  const totalAudited = Math.max(1, verifiedCount + (params.unsupportedClaims?.length ?? 0) + flags.length);
  const groundedRatio = Number(Math.max(0, Math.min(1, (totalAudited - flags.length) / totalAudited)).toFixed(2));

  const summary =
    flags.length === 0
      ? 'No unverified URLs, fabricated claims, or mathematical contradictions detected.'
      : `Detected ${flags.length} potential hallucination/grounding signal(s): ${flags.map((f) => f.type.replace(/_/g, ' ')).join(', ')}.`;

  return {
    riskLevel,
    hallucinationRiskScore: riskScore,
    groundedRatio,
    flags: flags.slice(0, 8),
    summary,
  };
}

export function runSelfCheck(params: {
  query: string;
  responseText: string;
  memories: MemoryItem[];
  sources?: GroundingSource[];
  usedSearchGrounding?: boolean;
  isOfflineFallback?: boolean;
  codeExecuted?: boolean;
}): SelfCheckReport {
  const findings: SelfCheckFinding[] = [];
  const calculatedChecks: Array<{ expression: string; expected: number; matchedInText: boolean }> = [];

  // 1. Independent exact calculation check across query + response (BigInt-safe)
  const queryExprs = extractArithmeticExpressions(params.query);
  const responseNumbers = extractNumbersFromText(params.responseText);
  const normalizedRespDigits = params.responseText.replace(/,/g, '');

  for (const item of queryExprs) {
    const exact = evaluateExactArithmetic(item.expression);
    const matched = exact
      ? normalizedRespDigits.includes(exact.exactString) ||
        responseNumbers.some((n) => Math.abs(n - (exact.approxNumber ?? item.expected)) < 0.01)
      : responseNumbers.some((n) => Math.abs(n - item.expected) < 0.01);
    calculatedChecks.push({
      expression: item.expression,
      expected: exact?.approxNumber ?? item.expected,
      matchedInText: matched,
    });
  }

  // 1b. Inline equation & Modulo-9 consistency check across response prose + prompt evaluator claims
  const correctedEquations = verifyInlineEquationsInResponse(params.responseText);
  const queryMathAudit = auditMathAndEvaluatorClaims(params.query);
  const responseMathAudit = auditMathAndEvaluatorClaims(params.responseText);
  const responseUnflaggedEvaluatorError =
    queryMathAudit.evaluatorMistakesDetected &&
    !/\b(wrong|incorrect|error|mistake|false|invalid|mismatch|galat|truti|सही नहीं|गलत)\b/i.test(
      params.responseText
    );

  if (
    calculatedChecks.length > 0 ||
    correctedEquations.length > 0 ||
    responseMathAudit.issues.length > 0 ||
    responseUnflaggedEvaluatorError
  ) {
    const allQueryMatched = calculatedChecks.every((c) => c.matchedInText);
    const allInlineValid = correctedEquations.length === 0;
    const noRespModErrors = responseMathAudit.issues.filter(
      (i) => i.kind !== 'wrong_arithmetic'
    ).length === 0;
    const issues: string[] = [];
    if (!allQueryMatched) {
      issues.push(
        `expected ${calculatedChecks
          .filter((c) => !c.matchedInText)
          .map((c) => `${c.expression} = ${c.expected}`)
          .join('; ')}`
      );
    }
    if (!allInlineValid) {
      issues.push(
        `inline equation error(s): ${correctedEquations
          .map((e) => `${e.expression} claimed ${e.claimedExact ?? e.claimed}, actual ${e.expectedExact ?? e.expected}`)
          .join('; ')}`
      );
    }
    if (!noRespModErrors) {
      issues.push(
        responseMathAudit.issues
          .filter((i) => i.kind !== 'wrong_arithmetic')
          .map((i) => i.detail)
          .join('; ')
      );
    }
    if (responseUnflaggedEvaluatorError) {
      issues.push(`evaluator/prompt math or Modulo-9 error not caught: ${queryMathAudit.summary}`);
    }
    findings.push({
      check: 'Independent Calculation Verification',
      status: allQueryMatched && allInlineValid && noRespModErrors && !responseUnflaggedEvaluatorError ? 'passed' : 'failed',
      detail:
        allQueryMatched && allInlineValid && noRespModErrors && !responseUnflaggedEvaluatorError
          ? `Verified ${calculatedChecks.length} expression(s) and Modulo-9 checks independently.`
          : `Discrepancy detected: ${issues.join(' | ')}.`,
    });
  } else {
    findings.push({
      check: 'Independent Calculation Verification',
      status: 'passed',
      detail: 'No arithmetic discrepancy found.',
    });
  }

  // 2. Memory & Decision Contradiction Check (including cross-project isolation)
  const memoryContradictions = detectMemoryContradictions(params.responseText, params.memories, params.query);
  findings.push({
    check: 'Memory & Decision Alignment',
    status: memoryContradictions.length > 0 ? 'warning' : 'passed',
    detail:
      memoryContradictions.length > 0
        ? `${memoryContradictions.length} potential contradiction(s) or project scope leak(s) against stored memory.`
        : 'Consistent with stored user preferences and project decisions.',
  });

  // 3. Factual Grounding & Assumption Check
  const sources = params.sources ?? [];
  const asksRecentFact = /\b(today|latest|current|2026|2025|price|news|score|winner|taaza|abhi)\b/i.test(
    params.query
  );
  const expressesUncertainty = /\b(uncertain|cannot verify|not enough information|may vary|might|approx|depends|unverified|confirm nahi)\b/i.test(
    params.responseText
  );

  let groundingStatus: 'passed' | 'warning' | 'failed' = 'passed';
  let groundingDetail = 'Claims appear bounded and internally consistent.';

  if (params.isOfflineFallback) {
    groundingStatus = 'warning';
    groundingDetail = 'Generated by Local Deterministic Engine without live cloud verification.';
  } else if (asksRecentFact && sources.length === 0 && !expressesUncertainty) {
    groundingStatus = 'warning';
    groundingDetail = 'Time-sensitive query answered without external search citations; verify current figures.';
  } else if (sources.length > 0) {
    groundingDetail = `Grounded with ${sources.length} external web source(s).`;
  }

  findings.push({
    check: 'Assumption & Grounding Audit',
    status: groundingStatus,
    detail: groundingDetail,
  });

  // 4. Fact vs. Assumption & Unsupported Claim Analysis
  const claimAudit = analyzeClaimsAndAssumptions({
    query: params.query,
    responseText: params.responseText,
    calculatedChecks,
    memories: params.memories,
    sources,
    isOfflineFallback: params.isOfflineFallback,
  });

  if (claimAudit.unsupportedClaims.length > 0) {
    findings.push({
      check: 'Fact vs. Estimate vs. Assumption Separation',
      status: 'warning',
      detail: `${claimAudit.unsupportedClaims.length} assertive claim(s) lack grounded citations or tool output (${claimAudit.verifiedClaims.length} verified, ${claimAudit.estimates.length} estimate(s), ${claimAudit.assumptions.length} assumption(s)).`,
    });
  } else {
    findings.push({
      check: 'Fact vs. Estimate vs. Assumption Separation',
      status: 'passed',
      detail: `${claimAudit.verifiedClaims.length} verified fact(s), ${claimAudit.estimates.length} estimate(s), ${claimAudit.assumptions.length} assumption(s), 0 unsupported claims.`,
    });
  }

  // 4b. Question-Answer Relevance Audit
  const relevance = verifyAnswerAddressesQuestion(params.query, params.responseText);
  findings.push({
    check: 'Question-Answer Relevance Audit',
    status: relevance.addressesQuestion ? 'passed' : 'warning',
    detail: relevance.addressesQuestion
      ? `Response directly addresses key query terms (${Math.round(relevance.coverageScore * 100)}% topic overlap).`
      : `Low query-topic alignment (${Math.round(relevance.coverageScore * 100)}%); missing focus on: ${relevance.missingTopics.join(', ')}.`,
  });

  // 4c. Structural Completeness & Trade-Off Balance Audit
  const asksComparisonOrPlan =
    /\b(compare|vs|versus|pros and cons|trade-?off|difference|roadmap|plan|step[- ]by[- ]step|tulna|antar)\b/i.test(
      params.query
    );
  if (asksComparisonOrPlan) {
    const hasStructuredLayout =
      /(?:^|\n)\s*(?:#{2,3}\s+|\d+\.\s+|[-*]\s+|\|.+\|)/m.test(params.responseText) &&
      params.responseText.trim().length >= 90;
    findings.push({
      check: 'Analytical Structure & Trade-Off Audit',
      status: hasStructuredLayout ? 'passed' : 'warning',
      detail: hasStructuredLayout
        ? 'Analytical response presents structured sections, steps, or comparison trade-offs clearly.'
        : 'Comparison or planning request could benefit from clearer structured steps or side-by-side trade-offs.',
    });
  }

  // 4d. Dedicated Hallucination & Fabrication Guard
  const hallucinationAudit = detectHallucinations({
    query: params.query,
    responseText: params.responseText,
    sources,
    verifiedClaims: claimAudit.verifiedClaims,
    unsupportedClaims: claimAudit.unsupportedClaims,
    correctedEquations,
    memoryContradictions,
    usedSearchGrounding: params.usedSearchGrounding,
    codeExecuted: params.codeExecuted,
  });

  findings.push({
    check: 'Hallucination & Fabrication Guard',
    status:
      hallucinationAudit.riskLevel === 'high'
        ? 'failed'
        : hallucinationAudit.riskLevel === 'medium'
          ? 'warning'
          : 'passed',
    detail: `${hallucinationAudit.summary} (Risk: ${hallucinationAudit.riskLevel.toUpperCase()} · ${hallucinationAudit.hallucinationRiskScore}/100)`,
  });

  // 5. Overall status & calibrated confidence
  const hasFailed = findings.some((f) => f.status === 'failed');
  const hasWarning = findings.some((f) => f.status === 'warning');

  let overallStatus: SelfCheckReport['overallStatus'] = 'verified';
  let confidenceScore = 0.92;
  let uncertaintyNotice: string | null = null;

  if (hasFailed) {
    overallStatus = 'contradiction_detected';
    confidenceScore = 0.45;
    uncertaintyNotice =
      hallucinationAudit.riskLevel === 'high'
        ? hallucinationAudit.summary
        : 'Self-check detected an arithmetic or logical mismatch against independent evaluation. Review verified calculation values.';
  } else if (memoryContradictions.length > 0) {
    overallStatus = 'contradiction_detected';
    confidenceScore = 0.62;
    uncertaintyNotice = memoryContradictions.map((c) => c.detail).join(' ');
  } else if (!relevance.addressesQuestion) {
    overallStatus = 'caution';
    confidenceScore = 0.56;
    uncertaintyNotice = `Response may not fully answer the requested topic (${relevance.missingTopics.join(', ')}).`;
  } else if (hasWarning || expressesUncertainty) {
    overallStatus = expressesUncertainty ? 'uncertain' : 'caution';
    confidenceScore = params.isOfflineFallback ? 0.65 : 0.74;
    uncertaintyNotice = expressesUncertainty
      ? 'Response explicitly notes uncertainty or missing context.'
      : claimAudit.unsupportedClaims.length > 0
        ? 'Some numeric or time-sensitive claims could not be verified against cited sources and are flagged as ungrounded.'
        : groundingDetail;
  }

  if (hallucinationAudit.riskLevel === 'high') {
    confidenceScore = Math.min(confidenceScore, 0.42);
  } else if (hallucinationAudit.riskLevel === 'medium') {
    confidenceScore = Math.min(confidenceScore, 0.72);
  }

  const knowledgeBoundaries = classifyKnowledgeBoundaries({
    verifiedClaims: claimAudit.verifiedClaims,
    estimates: claimAudit.estimates,
    assumptions: claimAudit.assumptions,
    unsupportedClaims: claimAudit.unsupportedClaims,
    sources,
    missingTopics: relevance.missingTopics,
    isOfflineFallback: params.isOfflineFallback,
  });

  const retryRecommended =
    !params.isOfflineFallback &&
    (hasFailed ||
      !relevance.addressesQuestion ||
      (asksRecentFact && sources.length === 0 && Boolean(params.usedSearchGrounding)));

  const retryReason = hasFailed
    ? 'Arithmetic, verification contradiction, or hallucination flag detected.'
    : !relevance.addressesQuestion
      ? `Answer missed core prompt topics (${relevance.missingTopics.join(', ')}).`
      : asksRecentFact && sources.length === 0 && Boolean(params.usedSearchGrounding)
        ? 'Time-sensitive query returned without grounded citations.'
        : undefined;

  return {
    overallStatus,
    confidenceScore: Number(confidenceScore.toFixed(2)),
    calculatedChecks,
    memoryContradictions,
    findings,
    uncertaintyNotice,
    verifiedClaims: claimAudit.verifiedClaims,
    estimates: claimAudit.estimates,
    assumptions: claimAudit.assumptions,
    unsupportedClaims: claimAudit.unsupportedClaims,
    addressesQuestion: relevance.addressesQuestion,
    questionCoverageScore: relevance.coverageScore,
    knowledgeBoundaries,
    correctedEquations: correctedEquations.length > 0 ? correctedEquations : undefined,
    hallucinationAudit,
    retryRecommended,
    retryReason,
  };
}
