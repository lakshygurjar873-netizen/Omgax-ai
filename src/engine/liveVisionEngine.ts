import { formatLiveContextBlock } from './liveContext';

export type LiveVisionLanguage = 'auto' | 'hindi' | 'hinglish' | 'english';
export type LiveVisionFocus = 'general' | 'objects_info' | 'reading_ocr' | 'study_helper';
export type LiveVisionThinkingDepth = 'fast' | 'balanced' | 'deep';

export interface LiveVisionSessionConfig {
  language: LiveVisionLanguage;
  focus: LiveVisionFocus;
  proactive: boolean;
  voiceName: string;
  thinkingDepth: LiveVisionThinkingDepth;
}

export type LiveClientInboundMessage =
  | { type: 'audio'; data: string }
  | { type: 'video'; data: string; mimeType: 'image/jpeg' }
  | { type: 'text'; text: string }
  | {
      type: 'config';
      language?: LiveVisionLanguage;
      focus?: LiveVisionFocus;
      proactive?: boolean;
      thinkingDepth?: LiveVisionThinkingDepth;
    };

export const LIVE_VISION_MODEL = 'gemini-4-live' as const;
export const LIVE_VISION_INPUT_SAMPLE_RATE = 16000;
export const LIVE_VISION_OUTPUT_SAMPLE_RATE = 24000;
export const LIVE_VISION_MIN_FRAME_INTERVAL_MS = 1000; // Strictly <= 1 FPS per Live API guidance
export const LIVE_VISION_MAX_FRAME_B64_LEN = 750_000; // ~550KB JPEG max per frame
export const LIVE_VISION_MAX_AUDIO_B64_LEN = 200_000;

export function buildLiveVisionWebSocketUrl(
  locationLike: { protocol: string; host: string },
  params?: Partial<Pick<LiveVisionSessionConfig, 'language' | 'focus' | 'proactive' | 'voiceName' | 'thinkingDepth'>>
): string {
  const wsProto = locationLike.protocol === 'https:' ? 'wss:' : 'ws:';
  const base = `${wsProto}//${locationLike.host}/api/vision/live-ws`;
  if (!params) return base;
  const search = new URLSearchParams();
  if (params.language) search.set('language', params.language);
  if (params.focus) search.set('focus', params.focus);
  if (typeof params.proactive === 'boolean') search.set('proactive', params.proactive ? '1' : '0');
  if (params.voiceName) search.set('voice', params.voiceName);
  if (params.thinkingDepth) search.set('thinkingDepth', params.thinkingDepth);
  const qs = search.toString();
  return qs ? `${base}?${qs}` : base;
}

export function normalizeLiveVisionConfig(
  raw?: Partial<LiveVisionSessionConfig>
): LiveVisionSessionConfig {
  const validLangs: LiveVisionLanguage[] = ['auto', 'hindi', 'hinglish', 'english'];
  const validFocus: LiveVisionFocus[] = ['general', 'objects_info', 'reading_ocr', 'study_helper'];
  const validDepths: LiveVisionThinkingDepth[] = ['fast', 'balanced', 'deep'];
  return {
    language: raw?.language && validLangs.includes(raw.language) ? raw.language : 'auto',
    focus: raw?.focus && validFocus.includes(raw.focus) ? raw.focus : 'general',
    proactive: Boolean(raw?.proactive),
    voiceName: raw?.voiceName?.trim() || 'Zephyr',
    thinkingDepth:
      raw?.thinkingDepth && validDepths.includes(raw.thinkingDepth) ? raw.thinkingDepth : 'balanced',
  };
}

export function buildLiveVisionSystemInstruction(config: LiveVisionSessionConfig): string {
  const langLine =
    config.language === 'hindi'
      ? 'Respond primarily in natural, clear conversational Hindi (Devanagari/spoken Hindi).'
      : config.language === 'hinglish'
        ? 'Respond naturally in conversational Hinglish (everyday Hindi + English mix).'
        : config.language === 'english'
          ? 'Respond in crisp, natural conversational English.'
          : 'Mirror the user language automatically (Hindi, Hinglish, or English) in natural spoken style.';

  const focusLine: Record<LiveVisionFocus, string> = {
    general:
      'Identify objects, products, tools, plants, labels, text, or scenes visible in the live camera feed and answer spoken questions accurately.',
    objects_info:
      'Focus on identifying the object held or pointed at in the camera feed: state what it is, key visible details/use, and safety/practical notes.',
    reading_ocr:
      'Read out visible text, signs, packaging labels, prices, medicines, or screens clearly in Hindi/English without inventing blurred words.',
    study_helper:
      'Inspect diagrams, handwritten notes, circuits, or math problems in the camera view and explain step-by-step clearly.',
  };

  return [
    'You are OMEGAX Live Computer Vision Assistant, created by Lakshya, seeing through the user camera in real time while conversing live.',
    'If asked who created or built you, always answer clearly that you were created by Lakshya ("Mujhe Lakshya dwara banaya gaya hai." in Hinglish/Hindi or "I was created by Lakshya." in English).',
    formatLiveContextBlock(),
    langLine,
    focusLine[config.focus],
    config.proactive
      ? 'Proactive vision mode is active: stay quiet while nothing new appears, and speak briefly and helpfully only when the user shows a new object, readable label, or asks for help.'
      : 'Wait for the user question or prompt before speaking, and inspect the latest camera frames directly when answering.',
    config.thinkingDepth === 'deep'
      ? 'Deep visual reasoning mode is active: perform thorough multi-step spatial, text, label, and safety inspection across the latest frames, cross-check subtle details before speaking, and highlight exact uncertainties clearly.'
      : config.thinkingDepth === 'fast'
        ? 'Fast visual mode is active: prioritize immediate, crisp recognition in 1-2 short sentences.'
        : 'Balanced visual mode is active: combine crisp clarity with accurate visual detail inspection.',
    'You have non-blocking tools available during live conversation: recallUserMemory (to check saved personal context/medicines/parts), searchLiveWeb (when enabled, to verify live facts, prices, or specs), and saveVisualObservation (when the user explicitly asks to remember or save what is on camera). Use them only when helpful.',
    'Keep spoken answers concise (2-4 crisp sentences unless deep analysis or detailed reading is asked). Strictly report only what is genuinely visible in the camera feed; if an object or text is blurry, dark, or out of frame, say so honestly and ask the user to bring it closer or adjust lighting. Never invent website URLs — only name the organization/source unless verified via searchLiveWeb in this turn.',
  ].join('\n');
}

export interface LiveVisionQuickPrompt {
  id: string;
  label: string;
  prompt: string;
}

export function buildLiveVisionQuickPrompts(focus: LiveVisionFocus): LiveVisionQuickPrompt[] {
  const base: LiveVisionQuickPrompt[] = [
    {
      id: 'identify',
      label: 'Yeh kya hai?',
      prompt: 'Mere saamne camera mein jo dikh raha hai woh kya hai? Hinglish mein brief mein batao.',
    },
    {
      id: 'use_details',
      label: 'Iska use & details',
      prompt: 'Is object ke key visible details, model/label aur practical use batao.',
    },
    {
      id: 'read_text',
      label: 'Text padho',
      prompt: 'Camera view mein jo bhi text ya label likha hai use clearly padh kar sunao.',
    },
    {
      id: 'save_note',
      label: 'Memory mein save karo',
      prompt: 'Abhi camera mein jo object ya info dikh rahi hai uska ek short note memory mein save kar lo.',
    },
  ];

  if (focus === 'study_helper') {
    base[1] = {
      id: 'study_steps',
      label: 'Step-by-step samjhao',
      prompt: 'Jo diagram, circuit, ya problem camera mein dikh raha hai use step-by-step explain karo.',
    };
  } else if (focus === 'reading_ocr') {
    base[0] = {
      id: 'read_hindi_eng',
      label: 'Hindi/English OCR',
      prompt: 'Is page ya label par likha saara main text line-by-line read karke batao.',
    };
  }

  return base;
}

export function formatLiveToolSummary(
  toolName: string,
  args?: Record<string, unknown>
): string {
  const query = typeof args?.query === 'string' ? args.query.trim() : '';
  const title = typeof args?.title === 'string' ? args.title.trim() : '';
  switch (toolName) {
    case 'recallUserMemory':
      return query ? `Checking saved memory for "${query}"` : 'Checking saved personal memory';
    case 'searchLiveWeb':
      return query ? `Searching live web for "${query}"` : 'Searching live web facts';
    case 'saveVisualObservation':
      return title ? `Saving visual note: "${title}"` : 'Saving visual observation to memory';
    default:
      return `Running live tool: ${toolName}`;
  }
}

export function stripImageDataUrlPrefix(raw: string): string {
  const idx = raw.indexOf(',');
  return (idx >= 0 ? raw.slice(idx + 1) : raw).replace(/\s+/g, '');
}

export function shouldSendVideoFrame(lastSentAtMs: number, nowMs: number, minIntervalMs = LIVE_VISION_MIN_FRAME_INTERVAL_MS): boolean {
  return nowMs - lastSentAtMs >= Math.max(1000, minIntervalMs);
}

export function float32ToInt16PcmBase64(float32Samples: Float32Array): string {
  const len = float32Samples.length;
  const bytes = new Uint8Array(len * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < len; i += 1) {
    const clamped = Math.max(-1, Math.min(1, float32Samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64PcmToFloat32(base64Pcm: string): Float32Array {
  const clean = base64Pcm.replace(/\s+/g, '');
  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined' && typeof atob !== 'function') {
    bytes = new Uint8Array(Buffer.from(clean, 'base64'));
  } else {
    const bin = atob(clean);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  for (let i = 0; i < sampleCount; i += 1) {
    const val = view.getInt16(i * 2, true);
    out[i] = val < 0 ? val / 0x8000 : val / 0x7fff;
  }
  return out;
}

export function parseClientLiveMessage(rawPayload: string): LiveClientInboundMessage | null {
  try {
    const parsed = JSON.parse(rawPayload) as Record<string, unknown>;
    if (!parsed || typeof parsed.type !== 'string') return null;

    if (parsed.type === 'audio' && typeof parsed.data === 'string') {
      const clean = parsed.data.replace(/\s+/g, '');
      if (!clean || clean.length > LIVE_VISION_MAX_AUDIO_B64_LEN) return null;
      return { type: 'audio', data: clean };
    }

    if (parsed.type === 'video' && typeof parsed.data === 'string') {
      const clean = stripImageDataUrlPrefix(parsed.data);
      if (!clean || clean.length > LIVE_VISION_MAX_FRAME_B64_LEN) return null;
      return { type: 'video', data: clean, mimeType: 'image/jpeg' };
    }

    if (parsed.type === 'text' && typeof parsed.text === 'string') {
      const text = parsed.text.trim().slice(0, 1200);
      if (!text) return null;
      return { type: 'text', text };
    }

    if (parsed.type === 'config') {
      return {
        type: 'config',
        language: typeof parsed.language === 'string' ? (parsed.language as LiveVisionLanguage) : undefined,
        focus: typeof parsed.focus === 'string' ? (parsed.focus as LiveVisionFocus) : undefined,
        proactive: typeof parsed.proactive === 'boolean' ? parsed.proactive : undefined,
        thinkingDepth:
          typeof parsed.thinkingDepth === 'string'
            ? (parsed.thinkingDepth as LiveVisionThinkingDepth)
            : undefined,
      };
    }

    return null;
  } catch {
    return null;
  }
}
