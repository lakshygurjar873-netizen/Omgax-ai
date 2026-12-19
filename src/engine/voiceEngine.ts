import { detectLanguage } from './languageDetector';
import {
  VoiceHistoryEntry,
  VoiceModId,
  VoicePreferences,
  VoiceTranscriptSegment,
} from './types';
import { detectTranslationIntent, detectVoiceModSwitchCommand } from './voiceNlpEngine';

export type VoiceCommandType =
  | 'new_conversation'
  | 'open_screen'
  | 'web_search'
  | 'document_query'
  | 'summarize'
  | 'read_aloud'
  | 'stop_speaking'
  | 'speed_change'
  | 'switch_voice_mod'
  | 'translate'
  | 'set_reminder'
  | 'none';

export interface ParsedVoiceCommand {
  command: VoiceCommandType;
  targetScreen?: string;
  voiceMod?: VoiceModId;
  argument?: string;
  speedDelta?: number;
  requiresConfirmation: boolean;
  summary: string;
}

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = {
  voice: 'Zephyr',
  voiceMod: 'natural_assistant',
  speed: 1.0,
  pitch: 1.0,
  style: 'Realistic, fluid everyday conversational voice',
  autoDetectLanguage: true,
  continuousMode: false,
  vadAutoStop: true,
  silenceTimeoutMs: 1400,
  saveTranscriptHistory: true,
  retentionDays: 30,
  latencyBudgetMs: 3500,
};

export function parseVoiceCommand(transcript: string): ParsedVoiceCommand {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();

  if (/^(stop|ruko|band karo|quiet|silence|chup)\b|^(?:रुको|रुक\s*जाओ|बंद\s*करो|चुप\s*हो\s*जाओ)/iu.test(clean)) {
    return {
      command: 'stop_speaking',
      requiresConfirmation: false,
      summary: 'Stop active voice playback',
    };
  }

  if (/\b(new conversation|new chat|naya chat|nayi baat)\b|(?:नई\s*बातचीत|नया\s*चैट)/iu.test(clean)) {
    return {
      command: 'new_conversation',
      requiresConfirmation: false,
      summary: 'Start a fresh conversation session',
    };
  }

  const modMatch = detectVoiceModSwitchCommand(clean);
  if (modMatch.matched && modMatch.voiceMod) {
    return {
      command: 'switch_voice_mod',
      voiceMod: modMatch.voiceMod.id,
      argument: modMatch.voiceMod.name,
      requiresConfirmation: false,
      summary: `Switch Voice Mode to ${modMatch.voiceMod.name} (${modMatch.voiceMod.hindiName})`,
    };
  }

  if (/\b(speak faster|faster voice|tez bolo|speed up)\b|(?:तेज़\s*बोलो|जल्दी\s*बोलो)/iu.test(clean)) {
    return {
      command: 'speed_change',
      speedDelta: 0.15,
      requiresConfirmation: false,
      summary: 'Increase speech playback speed',
    };
  }

  if (/\b(speak slower|slower voice|dheere bolo|slow down)\b|(?:धीरे\s*बोलो|आराम\s*से\s*बोलो)/iu.test(clean)) {
    return {
      command: 'speed_change',
      speedDelta: -0.15,
      requiresConfirmation: false,
      summary: 'Decrease speech playback speed',
    };
  }

  const openMatch =
    /\b(?:open|go to|show|kholo)\s+(chat|research|memory|voice|documents?|agents?|coding|code|tutor|education|market|stocks|security|router|vision|decisions?|creative|studio|computer|browser|desktop|architecture)\b/.exec(
      lower
    );
  if (openMatch) {
    const raw = openMatch[1];
    const screenMap: Record<string, string> = {
      chat: 'chat',
      research: 'research',
      memory: 'memory',
      voice: 'voice',
      document: 'documents',
      documents: 'documents',
      agent: 'agents',
      agents: 'agents',
      coding: 'coding',
      code: 'coding',
      tutor: 'education',
      education: 'education',
      market: 'market',
      stocks: 'market',
      security: 'security',
      router: 'router',
      vision: 'vision',
      decision: 'decision',
      decisions: 'decision',
      creative: 'creative',
      studio: 'creative',
      computer: 'computer',
      browser: 'computer',
      desktop: 'computer',
      architecture: 'architecture',
    };
    const targetScreen = screenMap[raw] ?? 'chat';
    return {
      command: 'open_screen',
      targetScreen,
      requiresConfirmation: false,
      summary: `Navigate to ${targetScreen} workspace`,
    };
  }

  if (/\b(set a? ?reminder|remind me|yaad dilana)\b|(?:याद\s*दिलाना)/iu.test(clean)) {
    return {
      command: 'set_reminder',
      argument: clean,
      requiresConfirmation: true,
      summary: `Save reminder to Memory Brain: "${clean}"`,
    };
  }

  if (/^(ask document|check document|document mein dekho|from my document)\b/.test(lower)) {
    const query = clean.replace(/^(ask document|check document|document mein dekho|from my document)\s*:?\s*/i, '');
    return {
      command: 'document_query',
      argument: query || clean,
      requiresConfirmation: false,
      summary: `Query uploaded documents: "${query || clean}"`,
    };
  }

  if (/^(search the web|web search|search for|research)\b/.test(lower)) {
    const query = clean.replace(/^(search the web|web search|search for|research)\s*(for|about)?\s*/i, '');
    return {
      command: 'web_search',
      argument: query || clean,
      requiresConfirmation: false,
      summary: `Run grounded web research: "${query || clean}"`,
    };
  }

  if (/^(read aloud|read the document|padh ke sunao)\b|(?:पढ़\s*कर\s*सुनाओ)/iu.test(clean)) {
    return {
      command: 'read_aloud',
      requiresConfirmation: false,
      summary: 'Read latest assistant response aloud',
    };
  }

  if (/^(summarize|summary|saaransh)\b|(?:सारांश)/iu.test(clean)) {
    return {
      command: 'summarize',
      argument: clean,
      requiresConfirmation: false,
      summary: 'Summarize current context',
    };
  }

  const translationIntent = detectTranslationIntent(clean);
  if (translationIntent.isTranslationRequest) {
    return {
      command: 'translate',
      argument: translationIntent.sourceText,
      requiresConfirmation: false,
      summary: `Translate (${translationIntent.targetLanguage ?? 'bilingual'}): "${translationIntent.sourceText.slice(0, 60)}"`,
    };
  }

  return {
    command: 'none',
    requiresConfirmation: false,
    summary: 'Conversational voice prompt',
  };
}

export function normalizeTranscriptAndSegment(raw: string): {
  cleaned: string;
  segments: VoiceTranscriptSegment[];
} {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return { cleaned: '', segments: [] };

  const withPunctuation = /[.?!।]$/.test(trimmed) ? trimmed : `${trimmed}.`;
  const capitalized = withPunctuation.charAt(0).toUpperCase() + withPunctuation.slice(1);

  const rawParts = capitalized
    .split(/(?<=[.?!।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const segments: VoiceTranscriptSegment[] = rawParts.map((part) => ({
    text: part,
    language: detectLanguage(part).language,
  }));

  return { cleaned: capitalized, segments };
}

export function estimateAudioActivityRms(samples: ArrayLike<number>): {
  rms: number;
  db: number;
  isSpeechLikely: boolean;
} {
  if (!samples || samples.length === 0) {
    return { rms: 0, db: -100, isSpeechLikely: false };
  }
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    sumSq += v * v;
  }
  const rms = Number(Math.sqrt(sumSq / samples.length).toFixed(4));
  const db = rms > 0 ? Number((20 * Math.log10(rms)).toFixed(1)) : -100;
  return {
    rms,
    db,
    isSpeechLikely: rms >= 0.015,
  };
}

export interface AdaptiveVadState {
  noiseFloorRms: number;
  frameCount: number;
  consecutiveSpeechFrames: number;
  totalSpeechFrames: number;
  peakRms: number;
  hasHeardSpeech: boolean;
  lastSpeechAtMs: number;
}

export function createAdaptiveVadState(nowMs = Date.now()): AdaptiveVadState {
  return {
    noiseFloorRms: 0.005,
    frameCount: 0,
    consecutiveSpeechFrames: 0,
    totalSpeechFrames: 0,
    peakRms: 0,
    hasHeardSpeech: false,
    lastSpeechAtMs: nowMs,
  };
}

export function stepAdaptiveVad(
  state: AdaptiveVadState,
  samples: ArrayLike<number>,
  nowMs = Date.now(),
  silenceTimeoutMs = 1500
): {
  nextState: AdaptiveVadState;
  rms: number;
  db: number;
  threshold: number;
  isSpeechFrame: boolean;
  shouldAutoStop: boolean;
} {
  const activity = estimateAudioActivityRms(samples);
  const frameCount = state.frameCount + 1;
  const peakRms = Math.max(state.peakRms, activity.rms);

  // Dynamic speech threshold adapts smoothly to background room noise
  const dynamicThreshold = Math.max(0.012, Math.min(0.08, state.noiseFloorRms * 2.4));
  const isSpeechFrame = activity.rms >= dynamicThreshold;

  const noiseFloorRms = isSpeechFrame
    ? state.noiseFloorRms
    : frameCount <= 12
      ? Number(((state.noiseFloorRms * 0.7) + (activity.rms * 0.3)).toFixed(5))
      : Number(((state.noiseFloorRms * 0.94) + (activity.rms * 0.06)).toFixed(5));

  const consecutiveSpeechFrames = isSpeechFrame ? state.consecutiveSpeechFrames + 1 : 0;
  const totalSpeechFrames = state.totalSpeechFrames + (isSpeechFrame ? 1 : 0);

  // Require at least 3 consecutive speech frames (~80-150ms) to ignore short clicks/taps
  const hasHeardSpeech = state.hasHeardSpeech || consecutiveSpeechFrames >= 3;
  const lastSpeechAtMs = isSpeechFrame ? nowMs : state.lastSpeechAtMs;

  const shouldAutoStop =
    hasHeardSpeech &&
    !isSpeechFrame &&
    nowMs - lastSpeechAtMs >= Math.max(700, silenceTimeoutMs);

  return {
    nextState: {
      noiseFloorRms,
      frameCount,
      consecutiveSpeechFrames,
      totalSpeechFrames,
      peakRms,
      hasHeardSpeech,
      lastSpeechAtMs,
    },
    rms: activity.rms,
    db: activity.db,
    threshold: Number(dynamicThreshold.toFixed(4)),
    isSpeechFrame,
    shouldAutoStop,
  };
}

export function isRepeatedTurnDuplicate(
  transcript: string,
  history: VoiceHistoryEntry[],
  windowMs = 6000
): boolean {
  const latest = history[0];
  if (!latest) return false;
  const elapsed = Math.abs(Date.now() - Date.parse(latest.createdAt));
  return (
    elapsed <= windowMs &&
    latest.userText.trim().toLowerCase() === transcript.trim().toLowerCase()
  );
}

export function applyVoiceRetentionPolicy(
  history: VoiceHistoryEntry[],
  retentionDays: number
): VoiceHistoryEntry[] {
  if (retentionDays <= 0) return [];
  const cutoff = Date.now() - retentionDays * 86400 * 1000;
  return history.filter((item) => Date.parse(item.createdAt) >= cutoff);
}

