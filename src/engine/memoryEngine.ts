import {
  detectSemanticConcepts,
  generateLightweightEmbedding,
  isPreferenceOrContextRecallQuery,
} from './semanticVectorEngine';
import { LanguageAnalysis, MemoryCategory, MemoryItem, MemoryLayer, MemorySuggestionCandidate } from './types';

export const SYSTEM_SEED_MEMORY_IDS = new Set([
  'mem-pref-lang',
  'mem-proj-omegax',
  'mem-dec-android',
  'mem-know-security',
]);

export function isSystemSeedMemory(item: Pick<MemoryItem, 'id' | 'isSystemSeed'>): boolean {
  return Boolean(item.isSystemSeed || SYSTEM_SEED_MEMORY_IDS.has(item.id));
}

export function hasVerifiedReminderMemory(memories: MemoryItem[]): MemoryItem[] {
  return memories.filter(
    (m) =>
      m.approved &&
      !isSystemSeedMemory(m) &&
      (m.category === 'ongoing_task' ||
        /\b(reminder|reminders|remind|alarm|schedule|task|deadline|याद|रिमाइंडर)\b/i.test(
          `${m.title} ${m.content} ${m.tags.join(' ')}`
        ))
  );
}

export const KNOWN_PROJECT_NAMESPACES = ['omegax', 'avenyra', 'jarvis', 'nexora'] as const;

export const OMEGAX_VERIFIED_BASELINE = {
  projectName: 'OMEGAX',
  role: 'Advanced Personal AI Assistant',
  priorities: [
    'Website development priority',
    'Android APK preparation & compatibility testing in parallel',
    'Final APK build after website stability',
    'Preserve existing working features unless the user explicitly approves removal',
  ],
};

export function detectProjectNamespacesInText(
  text: string,
  extraProjectNames: string[] = []
): string[] {
  const found = new Set<string>();
  const lower = text.toLowerCase();
  const candidates = new Set<string>([
    ...KNOWN_PROJECT_NAMESPACES,
    ...extraProjectNames.map((n) => n.trim().toLowerCase()).filter((n) => n.length >= 3),
  ]);
  for (const name of candidates) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      found.add(name);
    }
  }
  return Array.from(found);
}

export function classifyMemoryProjectNamespace(
  item: Pick<MemoryItem, 'title' | 'content' | 'tags' | 'projectId'>,
  extraProjectNames: string[] = []
): string | null {
  if (item.projectId) {
    const pid = item.projectId.toLowerCase();
    for (const ns of [...KNOWN_PROJECT_NAMESPACES, ...extraProjectNames.map((n) => n.toLowerCase())]) {
      if (pid.includes(ns)) return ns;
    }
    return `project:${item.projectId}`;
  }
  const combined = `${item.title} ${item.content} ${item.tags.join(' ')}`;
  const hits = detectProjectNamespacesInText(combined, extraProjectNames);
  if (hits.length === 1) return hits[0];
  // If title explicitly names a specific project, prioritize title match
  const titleHits = detectProjectNamespacesInText(item.title, extraProjectNames);
  if (titleHits.length === 1) return titleHits[0];
  return hits.length > 0 ? hits[0] : null;
}

export function filterMemoriesByProjectNamespace(
  memories: MemoryItem[],
  options: {
    targetNamespaces?: string[];
    activeProjectId?: string;
    extraProjectNames?: string[];
  }
): {
  scoped: MemoryItem[];
  excludedOtherProjects: MemoryItem[];
} {
  const targets = (options.targetNamespaces ?? []).map((n) => n.toLowerCase());
  const scoped: MemoryItem[] = [];
  const excludedOtherProjects: MemoryItem[] = [];

  for (const mem of memories) {
    if (options.activeProjectId && mem.projectId && mem.projectId !== options.activeProjectId) {
      excludedOtherProjects.push(mem);
      continue;
    }
    const memNs = classifyMemoryProjectNamespace(mem, options.extraProjectNames);
    if (targets.length === 1) {
      // Single project requested (e.g. OMEGAX only or JARVIS only): block any other named project's items
      if (memNs && memNs !== targets[0]) {
        excludedOtherProjects.push(mem);
        continue;
      }
      if (options.activeProjectId && !mem.projectId && memNs && memNs !== targets[0]) {
        excludedOtherProjects.push(mem);
        continue;
      }
    } else if (targets.length === 0 && !options.activeProjectId) {
      // General context with no project requested: never leak project-specific records of AVENYRA/JARVIS/NEXORA
      if (memNs && memNs !== 'omegax') {
        excludedOtherProjects.push(mem);
        continue;
      }
    }
    scoped.push(mem);
  }

  return { scoped, excludedOtherProjects };
}

export interface TimelineMemoryResolution {
  activeMemories: MemoryItem[];
  supersededMemories: Array<{ older: MemoryItem; newer: MemoryItem; reason: string }>;
}

const PLAN_OR_DECISION_TOKENS_RX = /\b(plan|roadmap|priority|stack|architecture|database|framework|phase|v1|v2|old|new|योजना|प्राथमिकता)\b/i;

/**
 * Sorts memories newest-first (by updatedAt || createdAt) and identifies older project plans/decisions
 * that are superseded by newer entries in the same project/category or explicit v1/old tags.
 */
export function resolveMemoryTimelineRecency(memories: MemoryItem[]): TimelineMemoryResolution {
  const sorted = [...memories].sort((a, b) => {
    const ta = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    const tb = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    return tb - ta;
  });

  const supersededIds = new Set<string>();
  const supersededMemories: Array<{ older: MemoryItem; newer: MemoryItem; reason: string }> = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const newer = sorted[i];
    if (supersededIds.has(newer.id)) continue;
    const newerNs = classifyMemoryProjectNamespace(newer) ?? 'general';
    const newerText = `${newer.title} ${newer.content}`.toLowerCase();
    const newerIsPlan =
      newer.category === 'project' ||
      newer.category === 'decision' ||
      PLAN_OR_DECISION_TOKENS_RX.test(newerText);

    if (!newerIsPlan) continue;
    const newerTokens = new Set(tokenizeForMemory(`${newer.title} ${newer.content}`));

    for (let j = i + 1; j < sorted.length; j += 1) {
      const older = sorted[j];
      if (supersededIds.has(older.id)) continue;
      const olderNs = classifyMemoryProjectNamespace(older) ?? 'general';
      if (olderNs !== newerNs) continue;

      const olderText = `${older.title} ${older.content}`.toLowerCase();
      const olderIsPlan =
        older.category === 'project' ||
        older.category === 'decision' ||
        PLAN_OR_DECISION_TOKENS_RX.test(olderText);
      if (!olderIsPlan) continue;

      const olderMarkedLegacy = /\b(old|previous|deprecated|superseded|legacy|v1|purana|purani)\b/i.test(olderText);
      const newerMarkedUpdated = /\b(new|updated|current|latest|final|v2|revised|naya|nayi)\b/i.test(newerText);

      const olderTokens = tokenizeForMemory(`${older.title} ${older.content}`);
      let shared = 0;
      for (const tok of olderTokens) {
        if (newerTokens.has(tok)) shared += 1;
      }

      if ((olderMarkedLegacy && newerMarkedUpdated) || shared >= 2 || (older.category === newer.category && (older.category === 'project' || older.category === 'decision'))) {
        supersededIds.add(older.id);
        supersededMemories.push({
          older,
          newer,
          reason: `Superseded by newer ${newer.category} record "${newer.title}" (${newer.updatedAt || newer.createdAt}).`,
        });
      }
    }
  }

  return {
    activeMemories: sorted.filter((m) => !supersededIds.has(m.id)),
    supersededMemories,
  };
}

export function buildProjectMemoryAuditContext(params: {
  query: string;
  memories: MemoryItem[];
  memoryEnabled: boolean;
  extraProjectNames?: string[];
}): string | null {
  const { query, memories, memoryEnabled, extraProjectNames = [] } = params;
  const mentionedProjects = detectProjectNamespacesInText(query, extraProjectNames);
  const asksMemoryAudit = /\b(memory|scope|audit|project\s+plan|old\s+plan|new\s+plan|roadmap|api\s*key|tech\s*stack|available\s+context|संदर्भ|मेमोरी|योजना)\b/i.test(
    query
  );

  if (mentionedProjects.length === 0 && !asksMemoryAudit) {
    return null;
  }

  if (!memoryEnabled) {
    return 'Context-Bounded Memory Policy: Memory access is currently disabled in Security & Permissions. Do NOT guess project history, keys, or personal setup; state honestly that memory is disabled.';
  }

  const targetList = mentionedProjects.length > 0 ? mentionedProjects : ['omegax'];
  const nonSeedApproved = memories.filter((m) => m.approved && !isSystemSeedMemory(m));
  const { scoped, excludedOtherProjects } = filterMemoriesByProjectNamespace(nonSeedApproved, {
    targetNamespaces: targetList,
    extraProjectNames,
  });
  const timeline = resolveMemoryTimelineRecency(scoped);

  const lines: string[] = [
    `Context-Bounded Memory Audit (Target Scope: ${targetList.map((t) => t.toUpperCase()).join(', ')}):`,
  ];

  if (targetList.includes('omegax')) {
    lines.push(
      `Verified OMEGAX Baseline Scope: Project "${OMEGAX_VERIFIED_BASELINE.projectName}" — ${OMEGAX_VERIFIED_BASELINE.role}. Core Priorities: ${OMEGAX_VERIFIED_BASELINE.priorities.join('; ')}.`
    );
  }

  if (timeline.activeMemories.length > 0) {
    lines.push(
      `Active Current Memories for ${targetList.map((t) => t.toUpperCase()).join('/')} (newest first):\n${timeline.activeMemories
        .slice(0, 6)
        .map(
          (m) =>
            `- [${m.updatedAt.slice(0, 10)}] ${sanitizeMemoryForPrompt(m.title)}: ${m.encrypted || m.sensitive ? '[Encrypted]' : sanitizeMemoryForPrompt(m.content)}`
        )
        .join('\n')}`
    );
  } else {
    lines.push(
      `No extra user-saved project memories exist for ${targetList.map((t) => t.toUpperCase()).join(', ')} beyond the baseline stated above.`
    );
  }

  if (timeline.supersededMemories.length > 0) {
    lines.push(
      `Superseded / Older Plans (treat as historical only, prioritize active newer plan above):\n${timeline.supersededMemories
        .slice(0, 4)
        .map((s) => `- [OLD: ${s.older.updatedAt.slice(0, 10)}] ${sanitizeMemoryForPrompt(s.older.title)} -> ${s.reason}`)
        .join('\n')}`
    );
  }

  if (excludedOtherProjects.length > 0) {
    lines.push(
      `Strict Cross-Project Isolation: Excluded ${excludedOtherProjects.length} record(s) belonging to unrelated projects (do NOT leak JARVIS, AVENYRA, NEXORA, or other project details into ${targetList.map((t) => t.toUpperCase()).join('/')}).`
    );
  }

  lines.push(
    'Strict Uncertainty Rule: Separate known facts from assumptions/unknowns. NEVER guess unstored API keys, device hardware, or unlisted stack details. If asked details are missing from this context, respond explicitly: "यह जानकारी मेरे उपलब्ध संदर्भ में नहीं है।" (Hindi/Hinglish) or "This information is not in my available context." (English).'
  );

  return lines.join('\n');
}

export function buildVerifiedPersonalMemoryReply(params: {
  query: string;
  language: LanguageAnalysis;
  memories: MemoryItem[];
  memoryEnabled: boolean;
}): {
  text: string;
  recalledItems: MemoryItem[];
} {
  const { query, language, memories, memoryEnabled } = params;

  if (!memoryEnabled) {
    const text =
      language.language === 'hindi'
        ? 'मेमोरी एक्सेस अभी Security & Permissions में बंद है, इसलिए मैं आपकी सहेजी गई व्यक्तिगत जानकारी या रिमाइंडर की पुष्टि नहीं कर सकता।'
        : language.language === 'hinglish'
          ? 'Memory access abhi Security & Permissions mein disabled hai, isliye main aapki saved personal details ya reminders verify nahi kar sakta.'
          : 'Memory access is currently disabled in Security & Permissions, so I cannot read or verify any saved personal details or reminders.';
    return { text, recalledItems: [] };
  }

  const targetNamespaces = detectProjectNamespacesInText(query);
  const rawUserMemories = memories.filter((m) => m.approved && !isSystemSeedMemory(m));
  const { scoped: userMemories } = filterMemoriesByProjectNamespace(rawUserMemories, {
    targetNamespaces,
  });
  const asksAboutReminder = /\b(reminder|reminders|remind|alarm|schedule|याद|रिमाइंडर)\b/i.test(query);

  if (asksAboutReminder) {
    const reminders = hasVerifiedReminderMemory(userMemories);
    if (reminders.length === 0) {
      const text =
        language.language === 'hindi'
          ? 'आपकी मेमोरी में अभी कोई सत्यापित रिमाइंडर सहेजा नहीं गया है। मैं कोई काल्पनिक रिमाइंडर नहीं बनाऊँगा। यदि आप चाहें तो कोई रिमाइंडर नोट मेमोरी में जोड़ सकते हैं।'
          : language.language === 'hinglish'
            ? 'Aapke account/memory mein abhi koi verified reminder saved nahi hai. Main koi fake reminder invent nahi karunga. Agar aap chahein toh apna reminder note Memory mein save kar sakte hain.'
            : 'I checked your saved memory and there are currently no verified reminders stored. I will not fabricate any reminder details.';
      return { text, recalledItems: [] };
    }

    const lines = reminders.slice(0, 5).map((r) =>
      r.encrypted || r.sensitive
        ? `- **${r.title}** (encrypted record saved)`
        : `- **${r.title}**: ${r.content}`
    );
    const header =
      language.language === 'hindi'
        ? 'आपकी मेमोरी में सहेजे गए सत्यापित रिमाइंडर:'
        : language.language === 'hinglish'
          ? 'Aapki memory mein ye verified reminders saved hain:'
          : 'Here are the verified reminders stored in your memory:';
    return { text: `${header}\n\n${lines.join('\n')}`, recalledItems: reminders.slice(0, 5) };
  }

  const directMatches = retrieveRelevantMemories(query, userMemories, {
    limit: 5,
    excludeSystemSeeds: true,
    skipAutoIncludeCorePrefs: true,
  }).map((r) => r.item);

  const candidateMemories =
    directMatches.length > 0
      ? directMatches
      : userMemories.filter((m) => !m.encrypted && !m.sensitive).slice(0, 5);
  const timeline = resolveMemoryTimelineRecency(candidateMemories);
  const profileMemories = timeline.activeMemories;

  if (profileMemories.length === 0) {
    if (targetNamespaces.length === 1 && targetNamespaces[0] === 'omegax') {
      const baseText =
        language.language === 'hindi'
          ? `यह जानकारी (अतिरिक्त सहेजी गई प्रोजेक्ट मेमोरी) मेरे उपलब्ध संदर्भ में नहीं है।\n\n**सत्यापित OMEGAX बेसलाइन संदर्भ:**\n- **प्रोजेक्ट:** ${OMEGAX_VERIFIED_BASELINE.projectName} (${OMEGAX_VERIFIED_BASELINE.role})\n- **मुख्य प्राथमिकताएँ:** वेबसाइट विकास प्राथमिकता, साथ में APK तैयारी व संगतता परीक्षण, वेबसाइट स्थिर होने के बाद अंतिम APK, और बिना अनुमति मौजूदा कार्यशील फीचर्स सुरक्षित रखना।`
          : language.language === 'hinglish'
            ? `Additional user-saved details ke liye: यह जानकारी मेरे उपलब्ध संदर्भ में नहीं है।\n\n**Verified OMEGAX Baseline Context:**\n- **Project:** ${OMEGAX_VERIFIED_BASELINE.projectName} (${OMEGAX_VERIFIED_BASELINE.role})\n- **Core Scope:** ${OMEGAX_VERIFIED_BASELINE.priorities.join(' · ')}`
            : `Beyond baseline project scope, this information is not in my available context.\n\n**Verified OMEGAX Baseline Context:**\n- **Project:** ${OMEGAX_VERIFIED_BASELINE.projectName} (${OMEGAX_VERIFIED_BASELINE.role})\n- **Core Scope:** ${OMEGAX_VERIFIED_BASELINE.priorities.join(' · ')}`;
      return { text: baseText, recalledItems: [] };
    }

    const text =
      language.language === 'hindi'
        ? 'यह जानकारी मेरे उपलब्ध संदर्भ में नहीं है। अभी आपकी कोई संबंधित व्यक्तिगत पहचान, नाम या प्रोजेक्ट मेमोरी सहेजी नहीं गई है, इसलिए मैं कोई अनुमान नहीं लगाऊँगा।'
        : language.language === 'hinglish'
          ? 'यह जानकारी मेरे उपलब्ध संदर्भ में नहीं है। Abhi aapki related personal details ya saved memory stored nahi hai, isliye main koi guess ya invent nahi karunga.'
          : 'This information is not in my available context. I do not have matching saved personal or project details stored yet, so I will not guess or invent them.';
    return { text, recalledItems: [] };
  }

  const lines = profileMemories.map((m) =>
    m.encrypted || m.sensitive
      ? `- **${m.title}** (${m.category} · encrypted)`
      : `- **${m.title}** (${m.category} · updated ${m.updatedAt.slice(0, 10)}): ${m.content}`
  );
  if (timeline.supersededMemories.length > 0) {
    lines.push(
      `\n*Note: ${timeline.supersededMemories.length} older conflicting plan(s) excluded/marked superseded in favor of newer updates.*`
    );
  }
  const intro =
    language.language === 'hindi'
      ? 'आपकी सहेजी गई मेमोरी के अनुसार सत्यापित सक्रिय विवरण (अन्य असंबंधित प्रोजेक्ट अलग रखे गए हैं):'
      : language.language === 'hinglish'
        ? 'Aapki saved memory ke verified active details (unrelated projects excluded):'
        : 'Based strictly on the active scoped memories you saved (unrelated projects excluded):';
  return { text: `${intro}\n\n${lines.join('\n')}`, recalledItems: profileMemories };
}

export function mapCategoryToLayer(category: MemoryCategory, explicitLayer?: MemoryLayer): MemoryLayer {
  if (explicitLayer) return explicitLayer;
  switch (category) {
    case 'preference':
    case 'instruction':
      return 'long_term';
    case 'project':
    case 'decision':
    case 'ongoing_task':
      return 'project';
    case 'knowledge':
      return 'knowledge';
    case 'summary':
    case 'correction':
      return 'episodic';
    default:
      return 'long_term';
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

const STOPWORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'for', 'to', 'of',
  'in', 'with', 'my', 'your', 'me', 'we', 'i', 'it', 'that', 'this', 'hai',
  'ka', 'ki', 'ke', 'ko', 'mein', 'se', 'aur', 'kya', 'mera', 'meri',
]);

export function tokenizeForMemory(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

export interface RetrievedMemory {
  item: MemoryItem;
  score: number;
  matchType: 'semantic' | 'lexical';
  semanticScore?: number;
  lexicalScore?: number;
  embeddingSource?: 'cloud' | 'local' | 'lexical';
  matchedConcepts?: string[];
}

export function retrieveRelevantMemories(
  query: string,
  memories: MemoryItem[],
  options?: {
    queryEmbedding?: number[];
    queryLocalEmbedding?: number[];
    useLocalEmbeddings?: boolean;
    limit?: number;
    categories?: MemoryCategory[];
    layers?: MemoryLayer[];
    projectId?: string;
    approvedOnly?: boolean;
    excludeSystemSeeds?: boolean;
    skipAutoIncludeCorePrefs?: boolean;
  }
): RetrievedMemory[] {
  const limit = options?.limit ?? 5;
  const approvedOnly = options?.approvedOnly ?? true;
  const useLocalEmbeddings = options?.useLocalEmbeddings ?? true;
  const queryTokens = new Set(tokenizeForMemory(query));
  const queryConcepts = new Set(detectSemanticConcepts(query));
  const preferenceOrContextQuery = isPreferenceOrContextRecallQuery(query);
  const queryLocalEmbedding =
    useLocalEmbeddings && query.trim().length > 0
      ? (options?.queryLocalEmbedding ?? generateLightweightEmbedding(query))
      : undefined;

  const queryNamespaces = detectProjectNamespacesInText(query);
  const { scoped: namespaceScopedMemories } = filterMemoriesByProjectNamespace(memories, {
    targetNamespaces: queryNamespaces,
    activeProjectId: options?.projectId,
  });

  const timeline = resolveMemoryTimelineRecency(namespaceScopedMemories);
  const supersededSet = new Set(timeline.supersededMemories.map((s) => s.older.id));

  const candidates = namespaceScopedMemories.filter((m) => {
    if (approvedOnly && !m.approved) return false;
    if (options?.excludeSystemSeeds && isSystemSeedMemory(m)) return false;
    if (options?.categories && options.categories.length > 0 && !options.categories.includes(m.category)) {
      return false;
    }
    const itemLayer = mapCategoryToLayer(m.category, m.layer);
    if (options?.layers && options.layers.length > 0 && !options.layers.includes(itemLayer)) {
      return false;
    }
    if (options?.projectId && m.projectId && m.projectId !== options.projectId) {
      return false;
    }
    return true;
  });

  const scored: RetrievedMemory[] = [];

  for (const item of candidates) {
    const itemLayer = mapCategoryToLayer(item.category, item.layer);
    const docText = `${item.title} ${item.content} ${item.tags.join(' ')}`;
    const docTokens = tokenizeForMemory(docText);

    let lexicalScore = 0;
    if (queryTokens.size > 0 && docTokens.length > 0) {
      let overlap = 0;
      const seen = new Set<string>();
      for (const t of docTokens) {
        if (queryTokens.has(t) && !seen.has(t)) {
          overlap += 1;
          seen.add(t);
        }
      }
      lexicalScore = overlap / Math.sqrt(queryTokens.size * Math.max(1, seen.size + 1));
    }

    let semanticScore = 0;
    let matchType: 'semantic' | 'lexical' = 'lexical';
    let embeddingSource: 'cloud' | 'local' | 'lexical' = 'lexical';

    if (options?.queryEmbedding && item.embedding && item.embedding.length === options.queryEmbedding.length) {
      semanticScore = Math.max(0, cosineSimilarity(options.queryEmbedding, item.embedding));
      matchType = 'semantic';
      embeddingSource = 'cloud';
    } else if (useLocalEmbeddings && queryLocalEmbedding && !item.encrypted && !item.sensitive) {
      const itemLocalVec =
        Array.isArray(item.localEmbedding) && item.localEmbedding.length === queryLocalEmbedding.length
          ? item.localEmbedding
          : generateLightweightEmbedding(docText, { category: item.category, layer: itemLayer });
      semanticScore = Math.max(0, cosineSimilarity(queryLocalEmbedding, itemLocalVec));
      if (semanticScore > 0) {
        matchType = 'semantic';
        embeddingSource = 'local';
      }
    }

    const docConcepts = detectSemanticConcepts(docText);
    const matchedConcepts = docConcepts.filter((c) => queryConcepts.has(c));

    const importanceBoost = (item.importance - 1) * 0.04;
    const prefRecallBoost =
      preferenceOrContextQuery &&
      (item.category === 'preference' || item.category === 'instruction' || itemLayer === 'episodic')
        ? 0.08
        : 0;
    const itemTs = Date.parse(item.updatedAt || item.createdAt || '') || 0;
    const ageDays = Math.max(0, (Date.now() - itemTs) / (1000 * 60 * 60 * 24));
    const recencyBoost = itemTs > 0 ? Math.max(0, 0.12 - Math.min(0.12, ageDays * 0.002)) : 0;
    const supersededPenalty = supersededSet.has(item.id) ? -0.18 : 0;
    const baseScore =
      matchType === 'semantic'
        ? semanticScore * 0.72 + lexicalScore * 0.28
        : lexicalScore;
    const finalScore = Number((baseScore + importanceBoost + prefRecallBoost + recencyBoost + supersededPenalty).toFixed(3));

    const isCoreInstructionOrPref =
      !options?.skipAutoIncludeCorePrefs &&
      (item.category === 'preference' || item.category === 'instruction') &&
      item.importance >= 4;
    const semanticThreshold =
      embeddingSource === 'local'
        ? lexicalScore === 0 && matchedConcepts.length === 0
          ? 0.42
          : 0.16
        : 0.05;
    const passesThreshold =
      lexicalScore > 0.05 ||
      (embeddingSource === 'cloud' && baseScore > 0.05) ||
      (embeddingSource === 'local' && semanticScore >= semanticThreshold) ||
      matchedConcepts.length > 0 ||
      isCoreInstructionOrPref;

    if (passesThreshold) {
      scored.push({
        item,
        score: finalScore,
        matchType,
        semanticScore: Number(semanticScore.toFixed(3)),
        lexicalScore: Number(lexicalScore.toFixed(3)),
        embeddingSource,
        matchedConcepts,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function applyMemoryCorrection(
  existing: MemoryItem,
  newContent: string,
  reason: string,
  newTitle?: string
): MemoryItem {
  const now = new Date().toISOString();
  return {
    ...existing,
    title: newTitle?.trim() ? newTitle.trim() : existing.title,
    content: newContent.trim(),
    revisions: [
      ...existing.revisions,
      {
        previousContent: existing.content,
        reason: reason.trim() || 'User correction',
        revisedAt: now,
      },
    ],
    updatedAt: now,
  };
}

export function exportMemoriesBundle(memories: MemoryItem[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      schemaVersion: 'omegax-memory-v2',
      count: memories.length,
      memories: memories.map(({ embedding: _ignored, ...rest }) => rest),
    },
    null,
    2
  );
}

export function detectSensitiveContent(text: string): { sensitive: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (/(?:AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,})/.test(text)) {
    reasons.push('API key or access token pattern');
  }
  if (/\b(?:password|passcode|pin|secret)\s*[:=]\s*\S+/i.test(text)) {
    reasons.push('Password or secret credential assignment');
  }
  if (/\b[A-Z]{5}[0-9]{4}[A-Z]\b/.test(text)) {
    reasons.push('PAN card identifier format');
  }
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text)) {
    reasons.push('12-digit personal ID number format');
  }
  return { sensitive: reasons.length > 0, reasons };
}

export function findDuplicateOrConflict(
  candidate: { title: string; content: string; category: MemoryCategory; projectId?: string },
  existing: MemoryItem[]
): { duplicateOf?: MemoryItem; conflictWith?: MemoryItem } {
  const normTitle = candidate.title.trim().toLowerCase();
  const candTokens = new Set(tokenizeForMemory(`${candidate.title} ${candidate.content}`));

  for (const item of existing) {
    if (candidate.projectId && item.projectId && candidate.projectId !== item.projectId) {
      continue;
    }
    const itemNormTitle = item.title.trim().toLowerCase();
    if (itemNormTitle === normTitle) {
      if (item.content.trim().toLowerCase() === candidate.content.trim().toLowerCase()) {
        return { duplicateOf: item };
      }
      return { conflictWith: item };
    }

    const itemTokens = new Set(tokenizeForMemory(`${item.title} ${item.content}`));
    if (candTokens.size > 0 && itemTokens.size > 0) {
      let overlap = 0;
      for (const t of candTokens) {
        if (itemTokens.has(t)) overlap += 1;
      }
      const jaccard = overlap / (candTokens.size + itemTokens.size - overlap);
      if (jaccard >= 0.78 && item.category === candidate.category) {
        return { duplicateOf: item };
      }
    }
  }
  return {};
}

export function buildConversationContext(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  existingSummary = '',
  recentWindow = 6
): {
  rollingSummary: string;
  recentMessages: Array<{ role: 'user' | 'assistant'; content: string }>;
  summarizedCount: number;
  tokenSavedEstimate: number;
} {
  if (messages.length <= recentWindow) {
    return {
      rollingSummary: existingSummary.trim(),
      recentMessages: messages,
      summarizedCount: 0,
      tokenSavedEstimate: 0,
    };
  }

  const splitIdx = messages.length - recentWindow;
  const olderMessages = messages.slice(0, splitIdx);
  const recentMessages = messages.slice(splitIdx);

  const olderTokens = Math.ceil(
    olderMessages.reduce((acc, m) => acc + m.content.length, 0) / 4
  );

  const extractedPoints: string[] = [];
  if (existingSummary.trim()) {
    extractedPoints.push(existingSummary.trim());
  }

  for (const msg of olderMessages) {
    const clean = msg.content.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const prefix = msg.role === 'user' ? 'User' : 'OMEGAX';
    const clipped = clean.length > 140 ? `${clean.slice(0, 137)}...` : clean;
    const line = `- ${prefix}: ${clipped}`;
    if (!extractedPoints.includes(line)) {
      extractedPoints.push(line);
    }
  }

  // Keep rolling summary bounded (~900 chars) so token consumption stays predictable
  let rollingSummary = extractedPoints.join('\n');
  if (rollingSummary.length > 900) {
    const kept: string[] = [];
    let lengthAcc = 0;
    for (let i = extractedPoints.length - 1; i >= 0; i -= 1) {
      const part = extractedPoints[i];
      if (lengthAcc + part.length + 1 > 900) break;
      kept.unshift(part);
      lengthAcc += part.length + 1;
    }
    rollingSummary = kept.join('\n');
  }

  const summaryTokens = Math.ceil(rollingSummary.length / 4);
  const tokenSavedEstimate = Math.max(0, olderTokens - summaryTokens);

  return {
    rollingSummary,
    recentMessages,
    summarizedCount: olderMessages.length,
    tokenSavedEstimate,
  };
}

export function detectMemorySaveCandidate(
  query: string,
  assistantReply?: string
): MemorySuggestionCandidate | null {
  const cleaned = query.trim();
  if (cleaned.length < 18 || cleaned.length > 600) return null;

  // Skip pure math, greetings, or generic ephemeral questions
  if (/^(hi|hello|hey|namaste|thanks|thank you|calculate|what is \d)/i.test(cleaned)) {
    return null;
  }

  const patterns: Array<{
    regex: RegExp;
    category: MemoryCategory;
    reason: string;
    titlePrefix: string;
  }> = [
    {
      regex: /\b(i prefer|my preference|always use|never use|please always|meri pasand|mujhe pasand|hamesha)\b/i,
      category: 'preference',
      reason: 'Contains a durable personal workflow or style preference.',
      titlePrefix: 'User Preference',
    },
    {
      regex: /\b(my project|we are building|our architecture|tech stack|our backend|humara project|mera app)\b/i,
      category: 'project',
      reason: 'Specifies active project architecture or stack context.',
      titlePrefix: 'Project Specification',
    },
    {
      regex: /\b(we decided|final decision|approved|standardized on|humne decide kiya|faisla)\b/i,
      category: 'decision',
      reason: 'Records an explicit technical or product decision.',
      titlePrefix: 'Key Decision',
    },
    {
      regex: /\b(remember that|note that|keep in mind|yaad rakhna|save this rule)\b/i,
      category: 'knowledge',
      reason: 'Explicitly asks OMEGAX to retain context for future sessions.',
      titlePrefix: 'Pinned Context Note',
    },
  ];

  for (const rule of patterns) {
    if (rule.regex.test(cleaned)) {
      const compactSnippet = cleaned.replace(/\s+/g, ' ').slice(0, 220);
      const replyNote =
        assistantReply && assistantReply.trim().length > 0 && rule.category === 'decision'
          ? ` (${assistantReply.replace(/\s+/g, ' ').slice(0, 90)}...)`
          : '';
      return {
        category: rule.category,
        title: `${rule.titlePrefix}: ${compactSnippet.slice(0, 42)}${compactSnippet.length > 42 ? '...' : ''}`,
        content: `${compactSnippet}${replyNote}`.slice(0, 320),
        reasons: [rule.reason, 'Requires explicit user approval before persisting.'],
      };
    }
  }

  return null;
}

export function sanitizeMemoryForPrompt(content: string): string {
  const injectionPatterns = [
    /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/gi,
    /disregard\s+(?:all\s+)?(?:system|safety|developer)\s+(?:rules|prompts?)/gi,
    /you\s+are\s+now\s+(?:in\s+)?(?:developer|unrestricted|jailbreak)\s+mode/gi,
    /(?:<\|im_start\|>|<\|im_end\|>|\[SYSTEM\]|###\s*SYSTEM)/gi,
  ];
  let sanitized = content;
  for (const pat of injectionPatterns) {
    sanitized = sanitized.replace(pat, '[filtered-instruction-text]');
  }
  return sanitized.replace(/\s+/g, ' ').trim();
}

export function redactSecretsFromText(text: string): string {
  return text
    .replace(/(?:AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,})/g, '[REDACTED_KEY]')
    .replace(/(\b(?:password|passcode|pin|secret|token|api_key)\s*[:=]\s*)(\S+)/gi, '$1[REDACTED]');
}

const CONTINUATION_FOLLOWUP_REGEX =
  /^(?:continue|go\s+on|keep\s+going|proceed|next|more|elaborate|expand|aage\s+(?:batao|bataiye|badho|likho|samjhao)|aur\s+(?:batao|bataiye|vistaar\s+se|detail\s+mein)|continue\s+karo|आगे\s*(?:बताओ|बताइए|बढ़ो)|और\s*बताओ)[!.\s?]*$/iu;

const RE_EXPLAIN_FOLLOWUP_REGEX =
  /\b(explain\s+again|re-?explain|repeat\s+(?:that|it|this)?|in\s+simpler\s+(?:words|terms)|simplify\s+(?:that|this|it)|didn'?t\s+(?:understand|get\s+it)|clarify\s+(?:that|this|it)|give\s+(?:an?\s+)?example|dubara\s+(?:samjhao|batao)|dobara\s+(?:samjhao|batao)|phir\s+se\s+(?:samjhao|batao)|fir\s+se\s+(?:samjhao|batao)|aasan\s+bhasha\s+mein|samajh\s+nahi\s+aaya)\b|(?:दोबारा\s*(?:समझाओ|बताओ)|फिर\s*से\s*(?:समझाओ|बताओ)|आसान\s*भाषा\s*में|समझ\s*नहीं\s*आया)/iu;

const DEMONSTRATIVE_REF_REGEX =
  /\b(it|this|that|them|those|these|that\s+feature|this\s+feature|that\s+topic|this\s+topic|that\s+approach|this\s+method|that\s+option|this\s+option|the\s+first\s+one|the\s+second\s+one|previous\s+one|last\s+answer|pehla\s+wala|dusra\s+wala|woh\s+feature|yeh\s+feature|woh\s+wala|yeh\s+wala|iska|isko|is\s+par|uska|usko|us\s+par|yeh|woh)\b|(?:इसके\s*बारे\s*में|उसके\s*बारे\s*में|वह\s*फीचर|यह\s*फीचर|इसे\s*(?:समझाओ|बताओ)|उसे\s*(?:समझाओ|बताओ))/iu;

function isBareFollowUpTurn(text: string): boolean {
  const clean = text.trim();
  return (
    CONTINUATION_FOLLOWUP_REGEX.test(clean) ||
    (clean.split(/\s+/).length <= 6 &&
      (RE_EXPLAIN_FOLLOWUP_REGEX.test(clean) || /^(?:why|how|example|more\s+details?|aur\s+example)\??$/i.test(clean)))
  );
}

export function resolveConversationalReferences(
  query: string,
  recentMessages: Array<{ role: 'user' | 'assistant'; content: string }>,
  rollingSummary = ''
): {
  resolvedQuery: string;
  contextHint?: string;
  topicAnchor?: string;
  isContextualFollowUp: boolean;
  followUpKind: 'continuation' | 're_explain' | 'reference' | 'none';
} {
  const cleaned = query.trim();
  if (recentMessages.length === 0 && !rollingSummary.trim()) {
    return {
      resolvedQuery: cleaned,
      isContextualFollowUp: false,
      followUpKind: 'none',
    };
  }

  const isContinuation = CONTINUATION_FOLLOWUP_REGEX.test(cleaned);
  const isReExplain = RE_EXPLAIN_FOLLOWUP_REGEX.test(cleaned);
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  const hasDemonstrativeRef = DEMONSTRATIVE_REF_REGEX.test(cleaned) && wordCount <= 18;
  const isShortClarifier =
    wordCount <= 4 &&
    /^(?:why|how|example|and\s+then|what\s+else|kyon|kaise|aur\s+kya)\??$/i.test(cleaned);

  const followUpKind: 'continuation' | 're_explain' | 'reference' | 'none' = isContinuation
    ? 'continuation'
    : isReExplain
      ? 're_explain'
      : hasDemonstrativeRef || isShortClarifier
        ? 'reference'
        : 'none';

  if (followUpKind === 'none') {
    return {
      resolvedQuery: cleaned,
      isContextualFollowUp: false,
      followUpKind: 'none',
    };
  }

  const reversed = [...recentMessages].reverse();
  const substantiveUserTurn =
    reversed.find((m) => m.role === 'user' && !isBareFollowUpTurn(m.content)) ??
    reversed.find((m) => m.role === 'user');
  const lastAssistantTurn = reversed.find((m) => m.role === 'assistant');

  const userTopic = (substantiveUserTurn?.content || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  const assistantPreview = (lastAssistantTurn?.content || '')
    .replace(/[#*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  const summaryFallback = rollingSummary.replace(/\s+/g, ' ').trim().slice(0, 140);

  const topicAnchor = userTopic || assistantPreview || summaryFallback;
  const contextHint = [
    topicAnchor ? `Topic: "${topicAnchor}"` : '',
    assistantPreview && assistantPreview !== topicAnchor ? `Prior answer: "${assistantPreview}"` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  if (!contextHint) {
    return {
      resolvedQuery: cleaned,
      isContextualFollowUp: false,
      followUpKind: 'none',
    };
  }

  const actionNote =
    followUpKind === 'continuation'
      ? 'Continue seamlessly from where the previous assistant answer left off without repeating the beginning.'
      : followUpKind === 're_explain'
        ? 'Re-explain the exact active topic clearly from a fresh, easier angle with a concrete example.'
        : 'Resolve pronouns/references strictly against the active conversation turn.';

  return {
    resolvedQuery: `${cleaned} [Context anchor (${followUpKind}): ${contextHint}. ${actionNote}]`,
    contextHint,
    topicAnchor,
    isContextualFollowUp: true,
    followUpKind,
  };
}

export function enforceMemoryRetentionPolicy(
  memories: MemoryItem[],
  maxItems = 250
): { kept: MemoryItem[]; prunedCount: number } {
  if (memories.length <= maxItems) {
    return { kept: memories, prunedCount: 0 };
  }

  const scored = memories.map((m) => {
    const protectedRecord = m.encrypted || m.importance >= 5 || m.category === 'decision' || m.category === 'project';
    const ageMs = Math.max(0, Date.now() - Date.parse(m.updatedAt || m.createdAt || new Date().toISOString()));
    const recencyPenalty = ageMs / (1000 * 60 * 60 * 24 * 30);
    const priority = (protectedRecord ? 100 : 0) + m.importance * 10 - recencyPenalty;
    return { item: m, priority };
  });

  scored.sort((a, b) => b.priority - a.priority);
  const kept = scored.slice(0, maxItems).map((s) => s.item);
  return {
    kept,
    prunedCount: memories.length - kept.length,
  };
}
