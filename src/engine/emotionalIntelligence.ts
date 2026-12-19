export type UserEmotion =
  | 'happiness'
  | 'excitement'
  | 'sadness'
  | 'frustration'
  | 'anger'
  | 'confusion'
  | 'stress'
  | 'nervousness'
  | 'disappointment'
  | 'curiosity'
  | 'humor'
  | 'seriousness'
  | 'loneliness'
  | 'calmness'
  | 'gratitude'
  | 'neutral';

export type AdaptiveTone =
  | 'enthusiastic'
  | 'gentle'
  | 'calm'
  | 'step_by_step'
  | 'manageable'
  | 'humorous'
  | 'thoughtful'
  | 'natural';

export type PersonalConversationMode = 'advice' | 'venting' | 'conversational' | 'learning' | 'goal_planning';

export interface EmotionalSignalAnalysis {
  detectedEmotions: UserEmotion[];
  primaryEmotion: UserEmotion;
  confidence: number;
  isUncertain: boolean;
  isEmotionFirstTurn: boolean;
  suppressUnsolicitedResearch: boolean;
  suppressStructuredTables: boolean;
  suggestedClarifyingQuestion?: string;
  recommendedTone: AdaptiveTone;
  conversationMode: PersonalConversationMode;
  empathyGuidance: string;
}

export interface EmotionalContextSummary {
  totalAnalyzedTurns: number;
  primaryActiveMood: UserEmotion | null;
  primaryActiveMode: PersonalConversationMode | null;
  moodDistribution: Array<{ emotion: UserEmotion; count: number; percentage: number }>;
  toneDistribution: Array<{ tone: AdaptiveTone; count: number; percentage: number }>;
  recentSignals: Array<{
    textPreview: string;
    primaryEmotion: UserEmotion;
    recommendedTone: AdaptiveTone;
    conversationMode: PersonalConversationMode;
    isUncertain: boolean;
  }>;
  hasData: boolean;
}

export interface PersonalCommunicationPreferences {
  language: 'english' | 'hindi' | 'hinglish' | 'auto';
  formality: 'formal' | 'casual' | 'natural';
  responseLength: 'short' | 'detailed' | 'balanced';
  tone: 'friendly' | 'professional' | 'empathetic' | 'direct';
  allowHumor: boolean;
  dataRetentionDays: number;
  allowSensitiveMemory: boolean;
}

export const DEFAULT_COMMUNICATION_PREFERENCES: PersonalCommunicationPreferences = {
  language: 'auto',
  formality: 'natural',
  responseLength: 'balanced',
  tone: 'empathetic',
  allowHumor: true,
  dataRetentionDays: 30,
  allowSensitiveMemory: false,
};

const EXPLICIT_SCIENCE_OR_RESEARCH_REQUEST_RX =
  /\b(scientific\s+explanation|science\s+behind|research\s+paper|studies\s+show|with\s+citations|deep\s+research|psychology\s+of|neuroscience\s+of|brain\s+chemistry|explain\s+the\s+science|research\s+karo|source\s+links?)\b|(?:वैज्ञानिक\s*कारण|रिसर्च\s*करो|शोध\s*बताओ)/iu;

const PERSONAL_EMOTIONAL_DISCLOSURE_RX =
  /\b(i\s+(?:am|'m)\s+(?:feeling\s+)?(?:sad|upset|lonely|stressed|anxious|depressed|heartbroken|tired|overwhelmed|angry|frustrated|scared|nervous|happy|excited|hurt)|mera\s+(?:dil|mood|man|mann)|aaj\s+(?:mera|bohot|bahut)|ro\s+raha|ro\s+rahi|dil\s+(?:bahut\s+)?dukh|udaas\s+hoon|pareshan\s+hoon|gussa\s+aa\s+raha|akela\s+lag|koi\s+nahi\s+samajhta|baat\s+karni\s+hai|sun\s+lo|advice\s+mat\s+dena|normal\s+baat\s+karo|bas\s+baat|meri\s+baat\s+pehle\s+poori\s+sun(?:o|lo|iye)?|phas\s+gaya|phas\s+gayi|dar\s+lag\s+raha|tension\s+ho\s+rahi)\b|(?:मेरा\s*दिल|मन\s*उदास|बहुत\s*दुखी|परेशान\s*हूँ|अकेला\s*लग|बात\s*करनी\s*है|मेरी\s*बात\s*सुनो)/iu;

export function analyzeEmotionalContext(message: string, previousMood?: UserEmotion): EmotionalSignalAnalysis {
  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();
  const detected: UserEmotion[] = [];

  if (/\b(happy|yay|awesome|great|fantastic|mast|badiya|khushi|khush|bahut\s+accha)\b/i.test(lower)) {
    detected.push('happiness');
  }
  if (/\b(excited|can't wait|woah|amazing|excited hoon|gazab|bahut\s+excited)\b/i.test(lower)) {
    detected.push('excitement');
  }
  if (/\b(sad|ro raha|ro rahi|dukh|dukha|dukhi|upset|heartbroken|crying|udaas|dil.*dukh|bura\s+lag|bura\s+laga|man\s+nahi\s+lag)\b/i.test(lower) || /(?:दुख|दुखी|उदास|रो\s*रहा|बुरा\s*लग)/u.test(trimmed)) {
    detected.push('sadness');
  }
  if (/\b(frustrated|annoyed|pareshan|stuck|irritated|tang\s+aa|pak\s+gaya)\b/i.test(lower) || /(?:परेशान|तंग)/u.test(trimmed)) {
    detected.push('frustration');
  }
  if (/\b(angry|mad|furious|gussa|hate|bahut\s+gussa)\b/i.test(lower) || /(?:गुस्सा)/u.test(trimmed)) {
    detected.push('anger');
  }
  if (/\b(confused|samajh nahi|don't understand|puzzled|confuse\s+ho)\b/i.test(lower) || /(?:समझ\s*नहीं|कन्फ्यूज)/u.test(trimmed)) {
    detected.push('confusion');
  }
  if (/\b(stressed|pressure|tension|overwhelmed|bohot kaam|bahut kaam|phas gaya|phas gayi)\b/i.test(lower) || /(?:तनाव|टेंशन|फँस\s*गया)/u.test(trimmed)) {
    detected.push('stress');
  }
  if (/\b(nervous|anxious|scared|dar lag raha|darr lag raha|worried|ghabrahat)\b/i.test(lower) || /(?:डर\s*लग|घबराहट|चिंता)/u.test(trimmed)) {
    detected.push('nervousness');
  }
  if (/\b(disappointed|let down|bekar|umeed\s+toot|nirash)\b/i.test(lower) || /(?:निराश)/u.test(trimmed)) {
    detected.push('disappointment');
  }
  if (/\b(curious|wondering|why\s+do\s+people|how\s+come|kya\s+lagta\s+hai|kya\s+sochte\s+ho|interesting)\b/i.test(lower)) {
    detected.push('curiosity');
  }
  if (/\b(haha|lol|joke|funny|mazak|chutkula|lmao)\b/i.test(lower)) {
    detected.push('humor');
  }
  if (/\b(serious|important|urgent|critical|gambhir)\b/i.test(lower)) {
    detected.push('seriousness');
  }
  if (/\b(lonely|alone|koi nahi|akela|akeli|baat karni hai|misunderstood)\b/i.test(lower) || /(?:अकेला|कोई\s*नहीं)/u.test(trimmed)) {
    detected.push('loneliness');
  }
  if (/\b(calm|peaceful|relax|shant|sukoon)\b/i.test(lower)) {
    detected.push('calmness');
  }
  if (/\b(thanks|thank you|grateful|shukriya|dhanyawad|thank\s+u)\b/i.test(lower)) {
    detected.push('gratitude');
  }

  const primaryEmotion: UserEmotion =
    detected.length > 0 ? detected[0] : previousMood && previousMood !== 'neutral' ? previousMood : 'neutral';
  const isUncertain = detected.length === 0 || (trimmed.length < 10 && detected.length === 0);

  const explicitlyWantsScienceOrResearch = EXPLICIT_SCIENCE_OR_RESEARCH_REQUEST_RX.test(trimmed);
  const explicitlyNoAdvice = /\b(advice\s+mat\s+dena|no\s+advice|bas\s+suno|just\s+listen|normal\s+baat\s+karo|meri\s+baat\s+pehle\s+poori\s+sun(?:o|lo|iye)?)\b/i.test(lower);
  const hasPersonalDisclosure = PERSONAL_EMOTIONAL_DISCLOSURE_RX.test(trimmed);

  const vulnerableEmotion =
    detected.includes('sadness') ||
    detected.includes('loneliness') ||
    detected.includes('stress') ||
    detected.includes('nervousness') ||
    detected.includes('frustration') ||
    detected.includes('anger') ||
    detected.includes('disappointment');

  let conversationMode: PersonalConversationMode = 'conversational';
  if (
    !explicitlyNoAdvice &&
    /\b(advice|solution|kya karu|kya karoon|what should i do|help me fix|sujhav)\b/i.test(lower)
  ) {
    conversationMode = 'advice';
  } else if (
    explicitlyNoAdvice ||
    /\b(just want to talk|sun lo|baat karni hai|vent|listener|normal baat karo|meri baat pehle poori sun(?:o|lo|iye)?|dil.*dukh|udaas|bura lag)\b/i.test(lower) ||
    (vulnerableEmotion && !explicitlyWantsScienceOrResearch)
  ) {
    conversationMode = 'venting';
  } else if (explicitlyWantsScienceOrResearch || /\b(learn|study|padhna|samjhao|explain|why do people)\b/i.test(lower)) {
    conversationMode = 'learning';
  } else if (/\b(goal|plan|roadmap|target)\b/i.test(lower)) {
    conversationMode = 'goal_planning';
  }

  const isEmotionFirstTurn =
    (vulnerableEmotion || hasPersonalDisclosure || explicitlyNoAdvice) &&
    !explicitlyWantsScienceOrResearch;

  const suppressUnsolicitedResearch = isEmotionFirstTurn;
  const suppressStructuredTables = isEmotionFirstTurn && conversationMode === 'venting';

  let recommendedTone: AdaptiveTone = 'natural';
  let empathyGuidance = 'Respond naturally and attentively.';

  switch (primaryEmotion) {
    case 'happiness':
    case 'excitement':
      recommendedTone = 'enthusiastic';
      empathyGuidance = 'Match the positive energy warmly and naturally without sounding exaggerated.';
      break;
    case 'sadness':
    case 'loneliness':
    case 'disappointment':
      recommendedTone = 'gentle';
      empathyGuidance =
        'Respond gently, warmly, and empathetically FIRST in the user’s language before anything else. Do NOT dump scientific reports, brain chemistry, citations, or generic motivational speeches unless explicitly asked.';
      break;
    case 'anger':
    case 'frustration':
      recommendedTone = 'calm';
      empathyGuidance =
        'Remain calm, respectful, non-defensive, and validating. Listen first without lecturing.';
      break;
    case 'confusion':
      recommendedTone = 'step_by_step';
      empathyGuidance = 'Break down explanations clearly into simple, step-by-step guidance.';
      break;
    case 'stress':
    case 'nervousness':
      recommendedTone = 'manageable';
      empathyGuidance =
        'Keep the response soothing and uncluttered. Avoid overwhelming lists unless requested; offer calm, manageable support.';
      break;
    case 'humor':
      recommendedTone = 'humorous';
      empathyGuidance = 'Acknowledge the humor naturally and keep the mood light.';
      break;
    case 'seriousness':
      recommendedTone = 'thoughtful';
      empathyGuidance = 'Maintain a focused, respectful, and thoughtful tone.';
      break;
    case 'curiosity':
      recommendedTone = 'thoughtful';
      empathyGuidance = 'Provide a thoughtful, clear, and informative explanation.';
      break;
    default:
      recommendedTone = 'natural';
      empathyGuidance = 'Listen attentively and provide clear, helpful support.';
      break;
  }

  let suggestedClarifyingQuestion: string | undefined;
  if (isUncertain && hasPersonalDisclosure) {
    suggestedClarifyingQuestion = 'Agar batana chaho toh thoda aur share karoge — main sun raha hoon.';
  } else if (detected.length >= 2 && conversationMode === 'venting') {
    suggestedClarifyingQuestion = 'Kya tum abhi sirf baat share karna chahte ho, ya saath mein koi practical idea bhi dekhna chahte ho?';
  }

  return {
    detectedEmotions: detected.length > 0 ? detected : ['neutral'],
    primaryEmotion,
    confidence: detected.length > 0 ? (detected.length >= 2 ? 0.88 : 0.82) : 0.4,
    isUncertain,
    isEmotionFirstTurn,
    suppressUnsolicitedResearch,
    suppressStructuredTables,
    suggestedClarifyingQuestion,
    recommendedTone,
    conversationMode,
    empathyGuidance,
  };
}

export function formatEmpatheticResponseInstruction(analysis: EmotionalSignalAnalysis): string {
  const parts = [
    `[Emotional Context: Possible mood signal is ${analysis.primaryEmotion} (treat as contextual, never a confirmed diagnosis). Adaptive tone: ${analysis.recommendedTone}. Conversation mode: ${analysis.conversationMode}. Guidance: ${analysis.empathyGuidance}]`,
  ];
  if (analysis.isEmotionFirstTurn) {
    parts.push(
      '[Emotion-First Rule: Respond directly to the user’s feelings in warm natural language (Hindi/Hinglish/English matching user). Do NOT output Markdown tables, scientific lectures, research reports, citations, or unsolicited advice lists unless the user explicitly asked for them.]'
    );
  }
  return parts.join('\n');
}

export function computeEmotionalContextSummary(
  userMessages: Array<{ content: string; createdAt?: string }>
): EmotionalContextSummary {
  const cleaned = userMessages
    .map((m) => ({ content: (m.content || '').trim(), createdAt: m.createdAt }))
    .filter((m) => m.content.length > 0);

  if (cleaned.length === 0) {
    return {
      totalAnalyzedTurns: 0,
      primaryActiveMood: null,
      primaryActiveMode: null,
      moodDistribution: [],
      toneDistribution: [],
      recentSignals: [],
      hasData: false,
    };
  }

  const moodCounts = new Map<UserEmotion, number>();
  const toneCounts = new Map<AdaptiveTone, number>();
  const modeCounts = new Map<PersonalConversationMode, number>();
  const analyses: Array<{ textPreview: string; analysis: EmotionalSignalAnalysis }> = [];

  let prevMood: UserEmotion | undefined;
  for (const msg of cleaned) {
    const analysis = analyzeEmotionalContext(msg.content, prevMood);
    if (analysis.primaryEmotion !== 'neutral') {
      prevMood = analysis.primaryEmotion;
    }
    moodCounts.set(analysis.primaryEmotion, (moodCounts.get(analysis.primaryEmotion) ?? 0) + 1);
    toneCounts.set(analysis.recommendedTone, (toneCounts.get(analysis.recommendedTone) ?? 0) + 1);
    modeCounts.set(analysis.conversationMode, (modeCounts.get(analysis.conversationMode) ?? 0) + 1);
    analyses.push({
      textPreview: msg.content.length > 80 ? `${msg.content.slice(0, 77)}...` : msg.content,
      analysis,
    });
  }

  const total = cleaned.length;
  const moodDistribution = Array.from(moodCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([emotion, count]) => ({
      emotion,
      count,
      percentage: Math.round((count / total) * 100),
    }));

  const toneDistribution = Array.from(toneCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tone, count]) => ({
      tone,
      count,
      percentage: Math.round((count / total) * 100),
    }));

  const sortedModes = Array.from(modeCounts.entries()).sort((a, b) => b[1] - a[1]);
  const lastNonNeutral = [...analyses].reverse().find((a) => a.analysis.primaryEmotion !== 'neutral');

  return {
    totalAnalyzedTurns: total,
    primaryActiveMood: lastNonNeutral?.analysis.primaryEmotion ?? moodDistribution[0]?.emotion ?? null,
    primaryActiveMode: sortedModes[0]?.[0] ?? null,
    moodDistribution,
    toneDistribution,
    recentSignals: analyses
      .slice(-6)
      .reverse()
      .map(({ textPreview, analysis }) => ({
        textPreview,
        primaryEmotion: analysis.primaryEmotion,
        recommendedTone: analysis.recommendedTone,
        conversationMode: analysis.conversationMode,
        isUncertain: analysis.isUncertain,
      })),
    hasData: true,
  };
}

