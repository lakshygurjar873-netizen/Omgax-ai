import { analyzeCodeQuality, detectCodeLanguage, parseStackTrace } from './codingEngine';
import { detectDecisionContradictions } from './decisionEngine';
import { checkCreativePromptSafety } from './creativeEngine';
import { detectUnsupportedDesktopGoal } from './computerUseEngine';
import { analyzeEmotionalContext } from './emotionalIntelligence';
import { detectLocationNavigationIntent } from './externalSearchEngines';
import { retrieveRelevantMemories } from './memoryEngine';
import { detectNewsIntent } from './newsIntelligence';
import { ProviderOutput, runLocalDeterministicEngine } from './routerResilience';
import { classifyKnowledgeDomain, classifyTask } from './taskRouter';
import {
  classifyResearchNeedAndDepth,
  QueryResearchClassification,
  ResearchDepth,
} from './universalResearchEngine';
import {
  buildDeterministicTranslationReply,
  detectTranslationIntent,
} from './voiceNlpEngine';
import {
  AttachmentInput,
  DocumentChunk,
  KnowledgeDomain,
  LanguageAnalysis,
  MemoryItem,
  TaskCategory,
  ToolRequirement,
  TopicMastery,
} from './types';

export type UnifiedCapabilityId =
  | 'memory'
  | 'documents'
  | 'vision'
  | 'web_research'
  | 'coding'
  | 'voice'
  | 'agent'
  | 'creative'
  | 'decision'
  | 'computer_use'
  | 'education'
  | 'market'
  | 'calculations';

export interface UnifiedOrchestrationPlan {
  capabilities: UnifiedCapabilityId[];
  needsLiveResearch: boolean;
  researchDepth: ResearchDepth;
  researchClassification: QueryResearchClassification;
  needsDocumentRag: boolean;
  hasImageAttachments: boolean;
  hasDocumentAttachments: boolean;
  hasStackTrace: boolean;
  hasCodeSnippet: boolean;
  wantsDecisionFraming: boolean;
  wantsCreativeFraming: boolean;
  wantsComputerInspection: boolean;
  wantsEducationContext: boolean;
  wantsMarketContext: boolean;
  wantsAgentPlanning: boolean;
  knowledgeDomain?: KnowledgeDomain;
  desktopUnsupportedReason?: string | null;
}

export function planUnifiedOrchestration(params: {
  query: string;
  attachments?: Array<Pick<AttachmentInput, 'name' | 'mimeType' | 'sizeBytes'>>;
  hasStoredDocuments?: boolean;
  forceDeepResearch?: boolean;
}): UnifiedOrchestrationPlan {
  const query = params.query.trim();
  const atts = params.attachments ?? [];

  const hasImageAttachments = atts.some((a) => a.mimeType.startsWith('image/'));
  const hasDocumentAttachments = atts.some((a) => !a.mimeType.startsWith('image/'));

  const capabilities = new Set<UnifiedCapabilityId>(['memory']);
  const { category } = classifyTask(query, atts.length > 0, Boolean(params.forceDeepResearch));
  const knowledgeDomain = classifyKnowledgeDomain(query, category);

  const researchClassification = classifyResearchNeedAndDepth(query, {
    hasAttachments: atts.length > 0,
    forceDeepResearch: Boolean(params.forceDeepResearch),
    searchFirst: Boolean(params.forceDeepResearch),
  });

  const translationCheck = detectTranslationIntent(query);
  const isNonSearchConversational =
    ASSISTANT_IDENTITY_REGEX.test(query) ||
    CASUAL_CONVERSATION_REGEX.test(query) ||
    PERSONAL_MEMORY_RX_SAFE(query) ||
    translationCheck.isTranslationRequest;

  const needsLiveResearch = Boolean(
    !isNonSearchConversational &&
      (researchClassification.needsInternetResearch ||
        params.forceDeepResearch ||
        knowledgeDomain === 'current_affairs' ||
        detectNewsIntent(query).isNewsQuery)
  );
  if (needsLiveResearch) capabilities.add('web_research');

  const hasStackTrace =
    /Traceback \(most recent call last\)|^\s*at\s+.+\([^)]+:\d+(?::\d+)?\)|\b(?:TypeError|ReferenceError|SyntaxError|NullPointerException|Exception in thread)\b/m.test(
      query
    );

  const hasCodeSnippet =
    /```[\s\S]*```/.test(query) ||
    /\b(typescript|javascript|kotlin|python|rust|react|compose|sql|api|endpoint|bug|debug|refactor|function|class|algorithm|regex|gradle|docker|html|css|stack trace|unit test|compile|architecture)\b/i.test(
      query
    );

  if (hasStackTrace || hasCodeSnippet) capabilities.add('coding');

  const needsDocumentRag = Boolean(
    hasDocumentAttachments ||
      (params.hasStoredDocuments &&
        /\b(document|file|pdf|docx|xlsx|pptx|csv|uploaded|attached|report|spreadsheet|slide|summarize file|according to the file|page \d+)\b/i.test(
          query
        ))
  );
  if (needsDocumentRag || hasDocumentAttachments) capabilities.add('documents');

  if (
    hasImageAttachments ||
    /\b(image|photo|picture|screenshot|diagram|ocr|read text from image|tasveer|photo dekho|what is in this image)\b/i.test(
      query
    )
  ) {
    capabilities.add('vision');
  }

  const wantsDecisionFraming = /\b(decide|decision|trade-?off|pros and cons|compare|should i|choose between|roadmap|strategy|faisla|yojana|matrix)\b/i.test(
    query
  );
  if (wantsDecisionFraming) capabilities.add('decision');

  const wantsCreativeFraming = /\b(storyboard|script|story|poem|kahani|kavita|dialogue|tagline|slogan|screenplay|scene by scene|creative concept|generate image|video concept|music lyrics)\b/i.test(
    query
  );
  if (wantsCreativeFraming) capabilities.add('creative');

  const wantsComputerInspection = /\b(sandbox:\/\/|https?:\/\/|open website|inspect page|browser workflow|automate browser|click button|fill form|workspace file|\.omegax-workspace)\b/i.test(
    query
  );
  const desktopUnsupportedReason = detectUnsupportedDesktopGoal(query);
  if (wantsComputerInspection || desktopUnsupportedReason) {
    capabilities.add('computer_use');
  }

  const wantsEducationContext = /\b(tutor|teach me|explain like|study plan|quiz|syllabus|revision|mastery|samjhao|padhao|exam prep)\b/i.test(
    query
  );
  if (wantsEducationContext) capabilities.add('education');

  const wantsMarketContext = /\b(nse|bse|nifty|banknifty|sensex|indian stock|paper trade|watchlist|portfolio|rsi|sma|ema|share market)\b/i.test(
    query
  );
  if (wantsMarketContext) capabilities.add('market');

  const wantsAgentPlanning = /\b(step by step workflow|multi-step task|automate|schedule and save|plan and execute)\b/i.test(
    query
  );
  if (wantsAgentPlanning) capabilities.add('agent');

  if (
    /\d+\s*[+\-*/^%×÷]\s*\d+/.test(query) ||
    /\b(calculate|solve|equation|percentage|emi|compound interest|hisab|ganit|budget|kharch)\b/i.test(query)
  ) {
    capabilities.add('calculations');
  }

  return {
    capabilities: Array.from(capabilities),
    needsLiveResearch,
    researchDepth: researchClassification.depth,
    researchClassification,
    needsDocumentRag,
    hasImageAttachments,
    hasDocumentAttachments,
    hasStackTrace,
    hasCodeSnippet,
    wantsDecisionFraming,
    wantsCreativeFraming,
    wantsComputerInspection,
    wantsEducationContext,
    wantsMarketContext,
    wantsAgentPlanning,
    knowledgeDomain,
    desktopUnsupportedReason,
  };
}

function PERSONAL_MEMORY_RX_SAFE(query: string): boolean {
  return PERSONAL_MEMORY_REGEX.test(query);
}

export type SituationalQueryMode =
  | 'assistant_identity'
  | 'conversational_casual'
  | 'personal_memory'
  | 'mathematics_local'
  | 'location_maps'
  | 'gemini_reasoning'
  | 'web_search_direct';

export const CREATOR_QUESTION_REGEX =
  /\b(who\s+(?:created|made|built|developed|trained|designed|programmed|owns)\s+(?:you|u|omegax?)|your\s+(?:creator|developer|maker|founder|owner)|(?:tumhen|tumhe|tume|thumhe|tumko|thumko|tujhe|tujko|aapko|apko|omegax?\s*ko)\s+kisne\s+(?:banaya|bnaya|banya|bnya|create\s+kiya|develop\s+kiya|design\s+kiya)|kisne\s+(?:banaya|bnaya|banya|bnya)\s+(?:hai\s+|he\s+|h\s+)?(?:tumhen|tumhe|tume|thumhe|tumko|thumko|tujhe|aapko|apko)?|(?:tumhara|thumhara|aapka|apka)\s+(?:creator|developer|maker)\s+(?:kaun|kon|koun|who))\b|(?:तुम्हें|आपको|तुझे|तुमको|ओमेगा\s*को)\s*किसने\s*बनाया/iu;

export function isCreatorQuestion(query: string): boolean {
  return CREATOR_QUESTION_REGEX.test(query.trim());
}

export const ASSISTANT_IDENTITY_REGEX =
  /\b(who\s+(?:created|made|built|developed|trained|designed|programmed|owns)\s+(?:you|u|omegax?)|who\s+(?:are|r)\s+(?:you|u)|hu\s+r\s+u|what\s+are\s+you|what\s+is\s+your\s+name|your\s+(?:creator|developer|maker|founder|owner)|are\s+you\s+(?:an?\s+)?(?:ai|human|real|gemini|chatgpt|bot|robot)|what\s+can\s+you\s+do|tell\s+me\s+about\s+yourself|introduce\s+yourself|(?:tumhen|tumhe|tume|thumhe|tumko|thumko|tujhe|tujko|aapko|apko|omegax?\s*ko)\s+kisne\s+(?:banaya|bnaya|banya|bnya|create\s+kiya|develop\s+kiya|design\s+kiya)|kisne\s+(?:banaya|bnaya|banya|bnya)\s+(?:hai\s+|he\s+|h\s+)?(?:tumhen|tumhe|tume|thumhe|tumko|thumko|tujhe|aapko|apko)?|(?:tum|thum|aap|ap|tu)\s+(?:kaun|kon|koun|kya)\s+(?:ho|hain|h|hai)|(?:kaun|kon|koun)\s+(?:ho|hain)\s+(?:tum|thum|aap|ap)|(?:omega|omegax)\s+(?:kaun|kon|koun|kya)\s+(?:hai|h|ho)|(?:tumhara|thumhara|aapka|apka)\s+(?:naam|creator|developer)|(?:tum|thum|aap)\s+kya(?:[-\s]+kya)?\s+(?:kar\s+sakte|kaam\s+kar\s+sakte)|kya\s+(?:tum|thum|aap)\s+(?:ai|insaan|human|gemini|robot)\s+(?:ho|h)|apne\s+baare\s+mein\s+batao)\b|(?:तुम्हें|आपको|तुझे|तुमको|ओमेगा\s*को)\s*किसने\s*बनाया|(?:तुम|आप|ओमेगा)\s*(?:कौन|क्या)\s*(?:हो|हैं|है)?|(?:तुम्हारा|आपका)\s*(?:नाम|परिचय)|(?:तुम|आप)\s*क्या(?:[-\s]+क्या)?\s*(?:कर\s*सकते|काम\s*कर\s*सकते)/iu;

export const CASUAL_CONVERSATION_REGEX =
  /^(?:(?:hi+|hii+|hello+|hey+|namaste|namaskar|pranam|salaam)(?:\s*,?\s*(?:omega|omegax))?(?:\s*[,!.-]?\s*(?:aaj\s+ka\s+din\s+kaisa\s+hai|kaise\s+ho(?:\s+aaj)?|kaisi\s+ho|kya\s+haal(?:\s+hai)?|kya\s+chal\s+raha(?:\s+hai)?|sab\s+badhiya|how\s+are\s+you|how(?:'s|\s+is)\s+your\s+day|good\s+(?:morning|afternoon|evening|night)))?|(?:aaj\s+ka\s+din\s+kaisa\s+hai|kaise\s+ho(?:\s+aaj)?|kaisi\s+ho|kya\s+haal(?:\s+hai)?|kya\s+chal\s+raha(?:\s+hai)?|sab\s+badhiya|badhiya|badiya|mast|accha|acha|hanji|ji|how\s+are\s+you|how(?:'s|\s+is)\s+your\s+day|good\s+morning|good\s+afternoon|good\s+evening|good\s+night|shubh\s+ratri|thanks|thank\s+you|shukriya|dhanyawad|ok|okay|theek\s+hai|aur\s+batao|kya\s+kar\s+rahe\s+ho|bye|alvida|tata)(?:\s*,?\s*(?:omega|omegax))?)[!.\s?।]*$/iu;

export function isRawWebLinksRequest(query: string): boolean {
  return /https?:\/\/[^\s]+|\b(image\s+urls?|video\s+urls?|youtube\s+links?|download\s+link|find\s+(?:urls?|links?|websites?|images?|photos?|videos?)|search\s+links)\b/i.test(
    query
  );
}

const SMALL_TALK_OR_ENTERTAINMENT_REGEX =
  /\b(tell me a joke|joke sunao|ek joke|chutkula|shayari|motivate me|motivation|i am (?:sad|bored|tired|lonely|stressed)|bore ho raha|mood off|can you help me|meri madad karoge|will you be my friend|do you have feelings|how was your day|kuchh achha batao)\b|(?:चुटकुला|शायरी|मोटिवेशन|मदद कर सकते)/iu;

export const PERSONAL_MEMORY_REGEX =
  /\b(me\s+kon\s+hu|mein\s+kaun\s+hu|main\s+kaun\s+hu|main\s+kaun\s+hoon|mai\s+kaun\s+hu|who\s+am\s+i|what\s+is\s+my\s+name|mera\s+naam(?:\s+kya)?|what\s+do\s+you\s+know\s+about\s+me|what\s+do\s+you\s+remember|my\s+reminders?|do\s+i\s+have\s+(?:any\s+)?reminders?|kya\s+mera\s+koi\s+reminder|mere\s+bare\s+mein|mere\s+baare\s+mein)\b|(?:मैं\s*कौन\s*हूँ|मेरा\s*नाम|मेरे\s*बारे\s*में|मेरा\s*रिमाइंडर)/iu;

const CREATIVE_OR_WRITING_REGEX =
  /\b(write\s+(?:a|an|me|some)|draft\s+(?:a|an|me)|compose\s+(?:a|an)|poem|story|kahani|kavita|essay|letter|application|email|speech|caption|slogan|dialogue|script|lyrics|resume|cover letter|timetable|time table|study plan|roadmap|likho|likh do|banao\s+(?:ek\s+)?(?:plan|roadmap|timetable|email|letter|story|poem))\b|(?:लिखो|कहानी|कविता|निबंध|पत्र)/iu;

const EXPLICIT_WEB_OR_NEWS_REGEX =
  /https?:\/\/[^\s]+|\b(today|today's|latest|breaking|news|current affairs|world news|live price|live rate|weather|temperature|forecast|score|stock price|nifty|sensex|taaza|taaja|taja|aaj ki|aaj ka|aaj ke|aaj\s+.{0,40}\s+(?:news|rate|price|bhav|mausam)|ki news|samachar|mukhya samachar|khabar|khabren|khabrein|mausam|bhav|gold\s+(?:rate|price|ka\s+rate|ka\s+bhav)|silver\s+(?:rate|price|ka\s+rate|ka\s+bhav)|petrol\s+(?:price|rate)|diesel\s+(?:price|rate)|sona\s+chandi|search online|web search|google|image\s+urls?|video\s+urls?|youtube|find\s+(?:online|website|urls?|links?|images?|photos?|videos?|reports?)|download\s+link|wikipedia|wikidata|arxiv|github\s+repo|world\s+bank|open\s+datasets?|public\s+reports?|government\s+reports?|archive\s+reports?|public\s+archive|research\s+reports?|pib\b|rss\s+feed|gdp\s+of|population\s+of|literacy\s+rate|unemployment\s+rate|inflation\s+rate|renewable\s+energy\s+share|vartaman|incumbent|current\s+(?:pm|prime\s+minister|president|chief\s+minister|cm|governor)|(?:pradhan\s+mantri|prime\s+minister|mukhyamantri|chief\s+minister|rashtrapati)\s+(?:kaun|kon|koun|who)|who\s+is\s+(?:the\s+)?(?:current|present)|2025|2026)\b|(?:ताजा|ताज़ा|समाचार|खबर|खबरें|बड़ी\s*खबरें|प्रमुख\s*खबरें|पिछले\s*24\s*घंटे|खेल\s*जगत|मौसम|कीमत|वर्तमान|भाव|आज\s*का\s*(?:भाव|रेट|मौसम)|आज\s*की\s*(?:खबर|ताजा|ताज़ा|खेल))/iu;

export function classifySituationalQueryMode(params: {
  query: string;
  category: TaskCategory;
  knowledgeDomain?: KnowledgeDomain;
  requiredTools?: ToolRequirement[];
  hasAttachments?: boolean;
  hasHistory?: boolean;
  forceDeepResearch?: boolean;
}): {
  mode: SituationalQueryMode;
  shouldUseSearchEngine: boolean;
  shouldFetchWebContext: boolean;
  reason: string;
} {
  const query = params.query.trim();
  const tools = params.requiredTools ?? [];

  if (ASSISTANT_IDENTITY_REGEX.test(query)) {
    return {
      mode: 'assistant_identity',
      shouldUseSearchEngine: false,
      shouldFetchWebContext: false,
      reason: 'Assistant identity/creator question routed to direct AI persona.',
    };
  }

  if (CASUAL_CONVERSATION_REGEX.test(query) || SMALL_TALK_OR_ENTERTAINMENT_REGEX.test(query)) {
    return {
      mode: 'conversational_casual',
      shouldUseSearchEngine: false,
      shouldFetchWebContext: false,
      reason: 'Casual conversation or social prompt routed to natural Gemini-style chat.',
    };
  }

  if (!params.forceDeepResearch && !params.hasAttachments) {
    const emo = analyzeEmotionalContext(query);
    if (emo.isEmotionFirstTurn && emo.suppressUnsolicitedResearch && !EXPLICIT_WEB_OR_NEWS_REGEX.test(query)) {
      return {
        mode: 'conversational_casual',
        shouldUseSearchEngine: false,
        shouldFetchWebContext: false,
        reason: `Emotion-first personal turn (${emo.primaryEmotion} / ${emo.conversationMode}) protected from unsolicited web research.`,
      };
    }
  }

  if (
    PERSONAL_MEMORY_REGEX.test(query) ||
    (tools.includes('memory_retrieval') && !tools.includes('web_research'))
  ) {
    return {
      mode: 'personal_memory',
      shouldUseSearchEngine: false,
      shouldFetchWebContext: false,
      reason: 'Personal memory query handled locally + Gemini without external search.',
    };
  }

  const hasHybridAnalyticalOrCodeGoal =
    params.category === 'coding' ||
    params.category === 'planning_decision' ||
    params.category === 'deep_research' ||
    params.category === 'creative' ||
    tools.includes('coding') ||
    /\b(compare|versus|vs|trade-?off|pros\s+and\s+cons|architecture|system\s+design|monolith|microservices|strategy|roadmap|recommend|explain\s+why|tulna|antar)\b/iu.test(
      query
    );

  if (
    (params.category === 'mathematics' || tools.includes('calculations')) &&
    !EXPLICIT_WEB_OR_NEWS_REGEX.test(query) &&
    !hasHybridAnalyticalOrCodeGoal
  ) {
    return {
      mode: 'mathematics_local',
      shouldUseSearchEngine: false,
      shouldFetchWebContext: false,
      reason: 'Mathematical calculation verified deterministically.',
    };
  }

  if (params.hasAttachments) {
    return {
      mode: 'gemini_reasoning',
      shouldUseSearchEngine: false,
      shouldFetchWebContext: Boolean(params.forceDeepResearch),
      reason: 'Attachment analysis routed to multimodal/document AI.',
    };
  }

  const locationIntent = detectLocationNavigationIntent(query);
  if (locationIntent.isLocationQuery) {
    return {
      mode: 'location_maps',
      shouldUseSearchEngine: false,
      shouldFetchWebContext: false,
      reason: 'Location, directions, or place query routed to Google Maps official direct URL integration.',
    };
  }

  const translationIntent = detectTranslationIntent(query);
  if (translationIntent.isTranslationRequest) {
    return {
      mode: 'gemini_reasoning',
      shouldUseSearchEngine: false,
      shouldFetchWebContext: false,
      reason: 'Bilingual translation request routed directly to language intelligence without external web search.',
    };
  }

  const researchCheck = classifyResearchNeedAndDepth(query, {
    hasAttachments: params.hasAttachments,
    forceDeepResearch: params.forceDeepResearch,
  });

  const isFactualScienceLookup =
    (params.category === 'science' &&
      /^(?:what\s+(?:is|are)|define|explain|meaning\s+of|who\s+(?:was|invented|discovered))\b/i.test(
        query
      )) ||
    researchCheck.depth === 'scientific' ||
    researchCheck.depth === 'complex_multi_step' ||
    researchCheck.depth === 'detailed';

  const wantsExplicitWebOrNews =
    Boolean(params.forceDeepResearch) ||
    params.knowledgeDomain === 'current_affairs' ||
    detectNewsIntent(query).isNewsQuery ||
    EXPLICIT_WEB_OR_NEWS_REGEX.test(query) ||
    researchCheck.needsInternetResearch ||
    isFactualScienceLookup;

  if (wantsExplicitWebOrNews) {
    return {
      mode: 'web_search_direct',
      shouldUseSearchEngine: true,
      shouldFetchWebContext: true,
      reason: `Universal research routing (${researchCheck.depth}): ${researchCheck.intentReason}`,
    };
  }

  const isCodingOrWritingOrDecision =
    params.category === 'coding' ||
    params.category === 'creative' ||
    params.category === 'planning_decision' ||
    tools.includes('coding') ||
    CREATIVE_OR_WRITING_REGEX.test(query);

  if (isCodingOrWritingOrDecision) {
    return {
      mode: 'gemini_reasoning',
      shouldUseSearchEngine: false,
      shouldFetchWebContext: false,
      reason: 'Coding, writing, or planning question routed to Gemini conversational reasoning.',
    };
  }

  const wordCount = query.split(/\s+/).filter(Boolean).length;
  const isConversationalFollowUp = Boolean(params.hasHistory) && wordCount <= 9;

  if (isConversationalFollowUp) {
    return {
      mode: 'gemini_reasoning',
      shouldUseSearchEngine: false,
      shouldFetchWebContext: false,
      reason: 'Conversational follow-up routed to Gemini context-aware dialogue.',
    };
  }

  return {
    mode: 'gemini_reasoning',
    shouldUseSearchEngine: false,
    shouldFetchWebContext: false,
    reason: 'Evergreen general knowledge or conversational question routed to direct AI reasoning.',
  };
}

export interface UnifiedTaskRecord {
  requestId: string;
  sessionId: string;
  status: 'queued' | 'running' | 'completed' | 'cancelled' | 'failed';
  startedAt: string;
  updatedAt: string;
  controller: AbortController;
}

export class UnifiedTaskRegistry {
  private tasks = new Map<string, UnifiedTaskRecord>();
  private maxConcurrentPerSession: number;
  private maxGlobalConcurrent: number;

  constructor(maxConcurrentPerSession = 2, maxGlobalConcurrent = 12) {
    this.maxConcurrentPerSession = maxConcurrentPerSession;
    this.maxGlobalConcurrent = maxGlobalConcurrent;
  }

  register(sessionId: string, requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`): {
    allowed: boolean;
    reason?: string;
    record?: UnifiedTaskRecord;
  } {
    this.pruneCompleted();
    const active = Array.from(this.tasks.values()).filter(
      (t) => t.status === 'queued' || t.status === 'running'
    );
    if (active.length >= this.maxGlobalConcurrent) {
      return { allowed: false, reason: 'Concurrent execution capacity reached. Please wait a moment.' };
    }
    const sessionActive = active.filter((t) => t.sessionId === sessionId);
    if (sessionActive.length >= this.maxConcurrentPerSession) {
      return {
        allowed: false,
        reason: 'Another request is already running in this conversation. Wait or cancel it first.',
      };
    }

    const now = new Date().toISOString();
    const record: UnifiedTaskRecord = {
      requestId,
      sessionId,
      status: 'running',
      startedAt: now,
      updatedAt: now,
      controller: new AbortController(),
    };
    this.tasks.set(requestId, record);
    return { allowed: true, record };
  }

  cancelBySession(sessionId: string): number {
    let cancelled = 0;
    const now = new Date().toISOString();
    for (const task of this.tasks.values()) {
      if (task.sessionId === sessionId && (task.status === 'queued' || task.status === 'running')) {
        task.status = 'cancelled';
        task.updatedAt = now;
        task.controller.abort();
        cancelled += 1;
      }
    }
    return cancelled;
  }

  cancelByRequestId(requestId: string): boolean {
    const task = this.tasks.get(requestId);
    if (!task || (task.status !== 'queued' && task.status !== 'running')) {
      return false;
    }
    task.status = 'cancelled';
    task.updatedAt = new Date().toISOString();
    task.controller.abort();
    return true;
  }

  complete(requestId: string): void {
    const task = this.tasks.get(requestId);
    if (task && task.status === 'running') {
      task.status = 'completed';
      task.updatedAt = new Date().toISOString();
    }
  }

  fail(requestId: string): void {
    const task = this.tasks.get(requestId);
    if (task && task.status === 'running') {
      task.status = 'failed';
      task.updatedAt = new Date().toISOString();
    }
  }

  listActive(): Array<Pick<UnifiedTaskRecord, 'requestId' | 'sessionId' | 'status' | 'startedAt'>> {
    return Array.from(this.tasks.values())
      .filter((t) => t.status === 'queued' || t.status === 'running')
      .map(({ requestId, sessionId, status, startedAt }) => ({
        requestId,
        sessionId,
        status,
        startedAt,
      }));
  }

  private pruneCompleted(): void {
    if (this.tasks.size <= 50) return;
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [id, task] of this.tasks.entries()) {
      if (task.status !== 'running' && task.status !== 'queued' && Date.parse(task.updatedAt) < cutoff) {
        this.tasks.delete(id);
      }
    }
  }
}

export function buildPreInferenceContextBlock(params: {
  query: string;
  plan: UnifiedOrchestrationPlan;
  parsedDocumentsText: string[];
  retrievedDocChunks: Array<{ documentName: string; chunk: DocumentChunk; score: number }>;
  recalledMemories: MemoryItem[];
  topicMastery?: TopicMastery[];
  marketWatchlist?: string[];
  marketCashInr?: number;
  sandboxPreviewNote?: string;
}): string {
  const sections: string[] = [];

  if (params.parsedDocumentsText.length > 0) {
    sections.push(`Uploaded Attachment Extracted Content:\n${params.parsedDocumentsText.join('\n\n')}`);
  }

  if (params.retrievedDocChunks.length > 0) {
    const chunkLines = params.retrievedDocChunks.map(
      (c) => `[${c.documentName}, Page ${c.chunk.page} · ${c.chunk.heading}]\n${c.chunk.text}`
    );
    sections.push(`Relevant Document Evidence:\n${chunkLines.join('\n\n')}`);
  }

  if (params.plan.hasStackTrace) {
    const trace = parseStackTrace(params.query);
    sections.push(
      `Stack Trace Static Analysis (${trace.runtime}):\nError: ${trace.errorType}: ${trace.message}\nRoot Cause Hint: ${trace.rootCauseHint}\nSuggested Checks:\n- ${trace.suggestedFixSteps.join('\n- ')}`
    );
  } else if (params.plan.hasCodeSnippet) {
    const codeBlockMatch = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/.exec(params.query);
    if (codeBlockMatch?.[2]) {
      const extHint = codeBlockMatch[1] ? `snippet.${codeBlockMatch[1]}` : 'snippet.ts';
      const lang = detectCodeLanguage(extHint, codeBlockMatch[2]);
      const findings = analyzeCodeQuality(extHint, codeBlockMatch[2]);
      if (findings.length > 0) {
        sections.push(
          `Static Code Quality Findings (${lang}):\n${findings
            .map((f) => `- [${f.severity.toUpperCase()}] ${f.title}: ${f.suggestion}`)
            .join('\n')}`
        );
      }
    }
  }

  if (params.plan.wantsDecisionFraming) {
    const check = detectDecisionContradictions({
      question: params.query,
      constraints: [],
      memoryHints: params.recalledMemories.map((m) => m.content),
    });
    if (check.contradictions.length > 0 || check.missingInformation.length > 0) {
      sections.push(
        `Decision Pre-Check:\n${[
          ...check.contradictions.map((c) => `- Constraint Conflict: ${c}`),
          ...check.missingInformation.map((m) => `- Missing Context: ${m}`),
        ].join('\n')}`
      );
    }
  }

  if (params.plan.wantsCreativeFraming) {
    const safety = checkCreativePromptSafety(params.query);
    if (!safety.allowed) {
      sections.push(`Creative Guardrail Notice: ${safety.reason}`);
    }
  }

  if (params.plan.desktopUnsupportedReason) {
    sections.push(`Runtime Environment Boundary: ${params.plan.desktopUnsupportedReason}`);
  }

  if (params.sandboxPreviewNote) {
    sections.push(`Live Browser Inspection Summary:\n${params.sandboxPreviewNote}`);
  }

  if (params.plan.wantsEducationContext && params.topicMastery && params.topicMastery.length > 0) {
    const masteryLines = params.topicMastery
      .slice(0, 5)
      .map((t) => `- ${t.subject} / ${t.topic}: ${t.masteryScore}% mastery`);
    sections.push(`Learner Progress Context:\n${masteryLines.join('\n')}`);
  }

  if (params.plan.wantsMarketContext && params.marketWatchlist?.length) {
    sections.push(
      `Paper Portfolio Context (Simulated Only): Watchlist [${params.marketWatchlist.join(', ')}]${typeof params.marketCashInr === 'number' ? `, Cash Balance ₹${params.marketCashInr.toLocaleString('en-IN')}` : ''}. Never fabricate live NSE/BSE prices.`
    );
  }

  return sections.join('\n\n');
}

export function buildUnifiedLocalFallbackResponse(params: {
  query: string;
  language: LanguageAnalysis;
  memories: MemoryItem[];
  plan: UnifiedOrchestrationPlan;
  parsedDocumentsText?: string[];
  retrievedDocChunks?: Array<{ documentName: string; chunk: DocumentChunk; score: number }>;
  reasonForFallback?: string;
  contextHint?: string;
}): ProviderOutput {
  const translationIntent = detectTranslationIntent(params.query);
  if (translationIntent.isTranslationRequest) {
    const translated = buildDeterministicTranslationReply({
      sourceText: translationIntent.sourceText,
      targetLanguage: translationIntent.targetLanguage ?? 'hindi',
    });
    return {
      text: translated.replyText,
      inputTokens: Math.ceil(params.query.length / 4),
      outputTokens: Math.ceil(translated.replyText.length / 4),
    };
  }

  const base = runLocalDeterministicEngine({
    query: params.query,
    language: params.language,
    memories: params.memories,
    reasonForFallback: params.reasonForFallback,
    contextHint: params.contextHint,
  });

  const extraSections: string[] = [];

  if (params.parsedDocumentsText && params.parsedDocumentsText.length > 0) {
    extraSections.push(
      `### Extracted Document Content\n${params.parsedDocumentsText.map((t) => t.slice(0, 1200)).join('\n\n')}`
    );
  }

  if (params.retrievedDocChunks && params.retrievedDocChunks.length > 0) {
    extraSections.push(
      `### Relevant Document Excerpts\n${params.retrievedDocChunks
        .slice(0, 3)
        .map((c) => `- **${c.documentName}** (Page ${c.chunk.page}): ${c.chunk.text.slice(0, 320)}`)
        .join('\n')}`
    );
  }

  if (params.plan.hasStackTrace) {
    const trace = parseStackTrace(params.query);
    extraSections.push(
      `### Stack Trace Diagnosis (${trace.runtime})\n- **Error:** \`${trace.errorType}: ${trace.message}\`\n- **Likely Cause:** ${trace.rootCauseHint}\n- **Next Checks:**\n${trace.suggestedFixSteps
        .map((s) => `  - ${s}`)
        .join('\n')}`
    );
  }

  if (params.plan.desktopUnsupportedReason) {
    extraSections.push(`### Environment Boundary\n${params.plan.desktopUnsupportedReason}`);
  }

  if (params.plan.wantsDecisionFraming) {
    const check = detectDecisionContradictions({
      question: params.query,
      constraints: [],
      memoryHints: params.memories.map((m) => m.content),
    });
    const decisionLines = [
      '### Structured Decision Framework',
      '- **Step 1 — Clarify Objective & Constraints:** Define measurable success criteria, budget, and timeline.',
      '- **Step 2 — Compare Alternatives:** Score options across accuracy, cost, speed, and operational risk.',
      ...(check.contradictions.length > 0
        ? [`- **Constraint Conflicts Detected:** ${check.contradictions.join('; ')}`]
        : []),
      ...(check.missingInformation.length > 0
        ? [`- **Missing Information to Verify:** ${check.missingInformation.join('; ')}`]
        : []),
    ];
    extraSections.push(decisionLines.join('\n'));
  }

  if (params.plan.hasCodeSnippet && !params.plan.hasStackTrace) {
    extraSections.push(
      `### Engineering Review Checklist\n- Verify edge-case inputs, async error propagation, and clean resource cleanup.\n- Keep secrets strictly in server-side environment variables and run unit tests before deployment.`
    );
  }

  if (params.plan.wantsMarketContext) {
    extraSections.push(
      `### Market Analysis Boundary\nTo prevent fabricating live NSE/BSE prices or financial figures while cloud synthesis is throttled, use the **Market & Trading** panel in Explore for deterministic technical indicators (SMA, EMA, RSI, drawdown) and simulated INR paper trading.`
    );
  }

  if (params.plan.wantsEducationContext) {
    extraSections.push(
      `### Study & Tutoring Guidance\nBreak this topic into: (1) core definition, (2) underlying principle or formula, (3) one concrete everyday example, and (4) self-test questions.`
    );
  }

  if (extraSections.length === 0) {
    return base;
  }

  const recalled = retrieveRelevantMemories(params.query, params.memories, {
    limit: 3,
    excludeSystemSeeds: true,
    skipAutoIncludeCorePrefs: true,
  });
  const cleanedBase =
    recalled.length === 0 && !base.text.includes('Computed Result') && !base.text.includes('Verified Local Calculations')
      ? params.reasonForFallback
        ? `Note: Cloud synthesis is temporarily rate-limited (${params.reasonForFallback}). Here is the verified structured response:`
        : ''
      : base.text;

  const text = [cleanedBase, ...extraSections].filter(Boolean).join('\n\n');
  return {
    text,
    inputTokens: base.inputTokens,
    outputTokens: Math.ceil(text.length / 4),
  };
}
