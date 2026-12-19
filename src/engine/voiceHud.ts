import { LanguageCode, VoiceModId } from './types';
import { getVoiceModProfile } from './voiceNlpEngine';
import {
  formatTextForNaturalSpeech,
  splitTextIntoSpeechChunks,
} from './voiceSpeechFormatter';

export type VoiceHudLanguageMode = 'auto' | LanguageCode;

export interface AndroidVoiceBridge {
  isAvailable?: () => boolean;
  startListening?: (locale: string) => void;
  stopListening?: () => void;
  speak?: (text: string, locale: string, rate: number, pitch: number, voiceMod: string) => void;
  stopSpeaking?: () => void;
  setVoiceMod?: (voiceMod: string) => void;
  getVoiceModsJson?: () => string;
}

export function getAndroidVoiceBridge(): AndroidVoiceBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { OmegaxAndroidVoice?: AndroidVoiceBridge }).OmegaxAndroidVoice;
  if (!candidate || typeof candidate.speak !== 'function') return null;
  if (typeof candidate.isAvailable === 'function' && !candidate.isAvailable()) return null;
  return candidate;
}

export type VoiceHudState =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'error';

export type VoiceCaptureStrategy =
  | 'speech_recognition_primary'
  | 'hybrid'
  | 'media_recorder_only'
  | 'text_only';

export function isAndroidOrMobileUserAgent(userAgent?: string): {
  isAndroid: boolean;
  isMobile: boolean;
} {
  const ua = (userAgent || '').toLowerCase();
  const isAndroid = /android/.test(ua);
  const isMobile = isAndroid || /iphone|ipad|ipod|mobile/.test(ua);
  return { isAndroid, isMobile };
}

export function selectVoiceCaptureStrategy(params: {
  hasMediaDevices: boolean;
  hasMediaRecorder: boolean;
  hasSpeechRecognition: boolean;
  isAndroid: boolean;
  isMobile: boolean;
}): VoiceCaptureStrategy {
  // On Android / mobile browsers, running getUserMedia + SpeechRecognition concurrently
  // triggers OS audio-focus contention and drops recognized speech.
  if ((params.isAndroid || params.isMobile) && params.hasSpeechRecognition) {
    return 'speech_recognition_primary';
  }
  if (params.hasMediaDevices && params.hasMediaRecorder && params.hasSpeechRecognition) {
    return 'hybrid';
  }
  if (params.hasSpeechRecognition) {
    return 'speech_recognition_primary';
  }
  if (params.hasMediaDevices && params.hasMediaRecorder) {
    return 'media_recorder_only';
  }
  return 'text_only';
}

export function getSpeechRecognitionLocale(
  mode: VoiceHudLanguageMode,
  detectedSessionLanguage?: LanguageCode,
  voiceMod?: VoiceModId
): string {
  switch (mode) {
    case 'hindi':
      return 'hi-IN';
    case 'hinglish':
      return 'hi-IN';
    case 'english':
      return 'en-US';
    case 'auto':
    default:
      if (detectedSessionLanguage === 'hindi' || detectedSessionLanguage === 'hinglish') {
        return 'hi-IN';
      }
      if (voiceMod) {
        return getVoiceModProfile(voiceMod).preferredLocale;
      }
      return 'en-IN';
  }
}

export function getTtsSpeechLocale(
  mode: VoiceHudLanguageMode,
  detectedLang?: LanguageCode,
  voiceMod?: VoiceModId
): string {
  const effective = mode === 'auto' ? detectedLang ?? 'english' : mode;
  if (effective === 'hindi' || effective === 'hinglish') {
    return 'hi-IN';
  }
  if (voiceMod) {
    const modLocale = getVoiceModProfile(voiceMod).preferredLocale;
    if (modLocale !== 'hi-IN') return modLocale;
  }
  return 'en-US';
}

export interface BrowserVoiceDiversityReport {
  totalVoices: number;
  matchingVoices: number;
  distinctVoiceNames: string[];
  limitedOsVoices: boolean;
  summary: string;
}

export function inspectBrowserVoiceDiversity<T extends { lang?: string; name?: string }>(
  voices: T[],
  locale = 'en-US'
): BrowserVoiceDiversityReport {
  const safeVoices = Array.isArray(voices) ? voices : [];
  const baseLang = locale.toLowerCase().split('-')[0];
  const matching = safeVoices.filter((v) => (v.lang || '').toLowerCase().startsWith(baseLang));
  const pool = matching.length > 0 ? matching : safeVoices;
  const distinctVoiceNames = Array.from(
    new Set(pool.map((v) => (v.name || '').trim()).filter(Boolean))
  );
  const limitedOsVoices = distinctVoiceNames.length < 2;
  const summary =
    safeVoices.length === 0
      ? 'Browser OS exposes 0 speech synthesis voices.'
      : limitedOsVoices
        ? `Browser OS only exposes ${distinctVoiceNames.length} voice (${distinctVoiceNames[0] || 'default'}); fallback cannot separate 10 personalities cleanly.`
        : `Browser OS exposes ${distinctVoiceNames.length} distinct matching voices (${safeVoices.length} total).`;
  return {
    totalVoices: safeVoices.length,
    matchingVoices: matching.length,
    distinctVoiceNames,
    limitedOsVoices,
    summary,
  };
}

export function selectBestSpeechSynthesisVoice<T extends { lang?: string; name?: string; localService?: boolean }>(
  voices: T[],
  locale: string,
  voiceMod?: VoiceModId
): T | undefined {
  if (!voices || voices.length === 0) return undefined;
  const targetLang = locale.toLowerCase();
  const baseLang = targetLang.split('-')[0];
  const profile = voiceMod ? getVoiceModProfile(voiceMod) : null;

  const exactMatches = voices.filter((v) => (v.lang || '').toLowerCase() === targetLang);
  const baseMatches = voices.filter((v) => (v.lang || '').toLowerCase().startsWith(baseLang));
  const pool = exactMatches.length > 0 ? exactMatches : baseMatches.length > 0 ? baseMatches : voices;

  // Prefer natural / Google / India voices when available, and match feminine/masculine hint accurately
  const wantFemaleHint = profile ? profile.voiceGender === 'female' : true;
  const wantMaleHint = profile ? profile.voiceGender === 'male' : false;
  const scored = pool
    .map((voice) => {
      const name = (voice.name || '').toLowerCase();
      let score = 0;
      if ((voice.lang || '').toLowerCase() === targetLang) score += 6;
      if (name.includes('google') || name.includes('natural') || name.includes('neural')) score += 4;
      if (name.includes('india') || (voice.lang || '').toLowerCase().endsWith('-in')) score += 3;
      if (wantFemaleHint && /(female|kalpana|heera|swara|lekha|veena|aditi|raveena|samantha|aria)/i.test(name)) score += 3;
      if (wantMaleHint && /(male|madhur|prabhat|rishi|daniel|guy|david|aaron)/i.test(name)) score += 3;
      return { voice, score };
    })
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return voices[0];
  const modIds = [
    'natural_assistant',
    'hindi_saathi',
    'hinglish_buddy',
    'news_anchor',
    'teacher_tutor',
    'translator_bridge',
    'executive_brief',
    'storyteller_calm',
    'coder_architect',
    'focus_whisper',
  ];
  const modIndex = voiceMod ? modIds.indexOf(voiceMod) : 0;
  const targetIdx = modIndex >= 0 ? modIndex % scored.length : 0;
  return scored[targetIdx]?.voice ?? scored[0]?.voice;
}

export function assembleSpeechRecognitionTranscript(
  results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }>,
  isAndroid: boolean
): {
  finalText: string;
  interimText: string;
  combined: string;
} {
  const finalSegments: string[] = [];
  let interimText = '';

  for (let i = 0; i < results.length; i += 1) {
    const r = results[i];
    const txt = (r?.[0]?.transcript ?? '').replace(/\s+/g, ' ').trim();
    if (!txt) continue;

    if (r.isFinal) {
      // Android Chrome sometimes repeats earlier cumulative segments when continuous=true
      const prev = finalSegments[finalSegments.length - 1];
      if (isAndroid && prev) {
        const lowerTxt = txt.toLowerCase();
        const lowerPrev = prev.toLowerCase();
        if (lowerTxt === lowerPrev) {
          continue;
        }
        if (lowerTxt.startsWith(lowerPrev)) {
          finalSegments[finalSegments.length - 1] = txt;
          continue;
        }
      }
      if (finalSegments[finalSegments.length - 1]?.toLowerCase() !== txt.toLowerCase()) {
        finalSegments.push(txt);
      }
    } else {
      interimText = txt;
    }
  }

  const finalText = finalSegments.join(' ').trim();
  const combined = [finalText, interimText].filter(Boolean).join(' ').trim();
  return { finalText, interimText, combined };
}

export interface ClassifiedVoiceError {
  code: string;
  message: string;
  permissionDenied: boolean;
  recoverableSilence: boolean;
}

export function classifyMicrophoneError(
  err: unknown,
  isSecureContext = true
): ClassifiedVoiceError {
  if (!isSecureContext) {
    return {
      code: 'insecure_context',
      message: 'Microphone requires a secure HTTPS or localhost connection. Type your turn below to continue.',
      permissionDenied: true,
      recoverableSilence: false,
    };
  }

  const name = err instanceof Error ? err.name : '';
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    msg.includes('permission denied') ||
    msg.includes('not allowed')
  ) {
    return {
      code: 'permission_denied',
      message: 'Microphone permission was denied. Enable mic access in your browser site settings and tap Start Listening again, or type below.',
      permissionDenied: true,
      recoverableSilence: false,
    };
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    msg.includes('requested device not found')
  ) {
    return {
      code: 'device_not_found',
      message: 'No microphone was detected on this device. Connect a microphone or type your turn below.',
      permissionDenied: false,
      recoverableSilence: false,
    };
  }

  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    name === 'AbortError' ||
    msg.includes('could not start audio source')
  ) {
    return {
      code: 'device_busy',
      message: 'Microphone is busy in another app or browser tab. Close other audio apps and retry, or type below.',
      permissionDenied: false,
      recoverableSilence: false,
    };
  }

  return {
    code: 'mic_unavailable',
    message: 'Microphone capture could not start in this browser. You can retry or type your turn below.',
    permissionDenied: false,
    recoverableSilence: false,
  };
}

export function classifySpeechRecognitionError(errorCode?: string): ClassifiedVoiceError {
  const code = (errorCode || 'unknown').toLowerCase();
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return {
      code,
      message: 'Speech recognition permission was denied. Allow microphone access in browser settings and retry.',
      permissionDenied: true,
      recoverableSilence: false,
    };
  }
  if (code === 'no-speech' || code === 'aborted') {
    return {
      code,
      message: 'No speech detected. Tap Start Listening when ready to speak, or type below.',
      permissionDenied: false,
      recoverableSilence: true,
    };
  }
  if (code === 'audio-capture') {
    return {
      code,
      message: 'Audio capture failed while listening. Check your microphone connection and try again.',
      permissionDenied: false,
      recoverableSilence: false,
    };
  }
  if (code === 'network') {
    return {
      code,
      message: 'Browser speech service hit a network error. Falling back to audio recording or text input.',
      permissionDenied: false,
      recoverableSilence: false,
    };
  }
  if (code === 'language-not-supported') {
    return {
      code,
      message: 'Selected voice language is not supported by this browser recognizer; switching to Auto is recommended.',
      permissionDenied: false,
      recoverableSilence: false,
    };
  }
  return {
    code,
    message: 'Voice recognition was interrupted. Tap Start Listening to retry or type below.',
    permissionDenied: false,
    recoverableSilence: false,
  };
}

export function resolveVoiceCaptureOutcome(params: {
  speechRecognitionText: string;
  serverTranscript: string;
  serverError?: string | null;
  speechRecognitionError?: ClassifiedVoiceError | null;
  hasHeardSpeech: boolean;
  isHandsFree: boolean;
}):
  | { action: 'submit'; transcript: string }
  | { action: 'silence'; autoResume: boolean; message: string }
  | { action: 'error'; message: string; permissionDenied?: boolean } {
  const rec = params.speechRecognitionText.trim();
  const srv = params.serverTranscript.trim();

  // Never show an error if speech was actually recognized by either engine
  if (srv || rec) {
    return {
      action: 'submit',
      transcript: srv || rec,
    };
  }

  if (params.speechRecognitionError && !params.speechRecognitionError.recoverableSilence) {
    return {
      action: 'error',
      message: params.speechRecognitionError.message,
      permissionDenied: params.speechRecognitionError.permissionDenied,
    };
  }

  if (params.serverError) {
    return {
      action: 'error',
      message: params.serverError,
    };
  }

  if (!params.hasHeardSpeech) {
    return {
      action: 'silence',
      autoResume: params.isHandsFree,
      message: 'No speech was detected during that pause. Tap Start Listening when ready, or type below.',
    };
  }

  return {
    action: 'error',
    message: 'Audio was too faint or noisy to transcribe. Try speaking slightly closer or type below.',
  };
}

export function stripMarkdownForSpeech(markdownText: string): string {
  return markdownText
    .replace(/^\*(?:Key-Free Public Search Answer|Search Engine Direct Answer|सार्वजनिक वेब उत्तर)\s*\([^)]+\)\*\s*/gim, '')
    .replace(/\*Freshness Check:[\s\S]*$/gim, '')
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted. ')
    .replace(/\[(?:Read Source|Open|View[^\]]*)\]\((https?:\/\/[^)]+)\)/gi, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/·\s*Published:\s*`[^`]+`/gi, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`~>]/g, '')
    .replace(/([.!?।])\s*\n{2,}/g, '$1 ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function prepareConciseSpeechText(markdownText: string, maxChars = 480): string {
  const cleaned = stripMarkdownForSpeech(markdownText)
    .replace(/\b(?:Public HTML Report|News Aggregator)\s*[—–-]\s*/gi, '')
    .replace(/\bSources checked:.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;

  const sentences = cleaned.match(/[^.!?।]+(?:[.!?।]+|$)/g) ?? [cleaned];
  const selected: string[] = [];
  let totalLen = 0;

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    const nextLen = totalLen === 0 ? sentence.length : totalLen + 1 + sentence.length;
    if (nextLen <= maxChars) {
      selected.push(sentence);
      totalLen = nextLen;
      if (selected.length >= 4) break;
    } else {
      break;
    }
  }

  if (selected.length > 0) {
    return selected.join(' ').trim();
  }

  const slice = cleaned.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const trimmed = lastSpace > Math.floor(maxChars * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${trimmed.replace(/[.,;:\s-]+$/g, '')}.`;
}

export function prepareNaturalSpeechChunks(
  markdownText: string,
  language: LanguageCode = 'english',
  maxChunkChars = 850,
  maxChunks = 4
): string[] {
  const normalized = formatTextForNaturalSpeech(markdownText, language)
    .replace(/\b(?:Public HTML Report|News Aggregator)\s*[—–-]\s*/gi, '')
    .replace(/\bSources checked:.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!normalized) return [];
  return splitTextIntoSpeechChunks(normalized, maxChunkChars, maxChunks);
}

export { formatTextForNaturalSpeech, splitTextIntoSpeechChunks };

export function createAudioBlobUrlFromBase64(
  base64Audio: string,
  mimeType = 'audio/wav'
): { blob: Blob; objectUrl: string; byteLength: number } | null {
  if (!base64Audio || typeof atob !== 'function' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }
  try {
    const clean = base64Audio.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    return { blob, objectUrl, byteLength: bytes.byteLength };
  } catch {
    return null;
  }
}

export function getVoiceHudStateCopy(
  state: VoiceHudState,
  lang: VoiceHudLanguageMode
): { headline: string; subline: string } {
  const isHindi = lang === 'hindi';
  const isHinglish = lang === 'hinglish';

  switch (state) {
    case 'listening':
      if (isHindi) {
        return {
          headline: 'सुन रहा हूँ...',
          subline: 'स्पष्ट रूप से बोलें। रुकने पर या Stop दबाने पर संदेश अपने आप भेजा जाएगा।',
        };
      }
      if (isHinglish) {
        return {
          headline: 'Sun raha hoon...',
          subline: 'Boliye — rukne par ya Stop dabane par aapka message automatically bhej diya jayega.',
        };
      }
      return {
        headline: 'Listening...',
        subline: 'Speak naturally. Pause briefly or press Stop to send your turn.',
      };
    case 'transcribing':
      return isHindi
        ? { headline: 'आवाज़ समझ रहा हूँ...', subline: 'आपका वाक्य प्रोसेस हो रहा है।' }
        : isHinglish
          ? { headline: 'Voice transcribe ho rahi hai...', subline: 'Bas ek second.' }
          : { headline: 'Transcribing speech...', subline: 'Converting your voice turn to text.' };
    case 'thinking':
      return isHindi
        ? { headline: 'विचार कर रहा हूँ...', subline: 'OMEGAX सही उत्तर तैयार कर रहा है।' }
        : isHinglish
          ? { headline: 'Soch raha hoon...', subline: 'OMEGAX aapke sawal ka jawab taiyar kar raha hai.' }
          : { headline: 'Thinking...', subline: 'OMEGAX is preparing your response.' };
    case 'speaking':
      return isHindi
        ? { headline: 'बोल रहा हूँ...', subline: 'बीच में टोकने या रोकने के लिए Stop दबाएं।' }
        : isHinglish
          ? { headline: 'Bol raha hoon...', subline: 'Rokne ke liye Stop Speaking dabaye.' }
          : { headline: 'Speaking...', subline: 'Press Stop Speaking at any time to interrupt.' };
    case 'error':
      return isHindi
        ? { headline: 'माइक या ऑडियो त्रुटि', subline: 'नीचे टाइप करके या फिर से प्रयास करके बातचीत जारी रखें।' }
        : isHinglish
          ? { headline: 'Mic ya audio unavailable hai', subline: 'Neeche text se baat jaari rakhein ya dobara try karein.' }
          : { headline: 'Audio attention needed', subline: 'Retry microphone or type a turn below to continue.' };
    case 'idle':
    default:
      if (isHindi) {
        return {
          headline: 'बातचीत के लिए तैयार',
          subline: 'Start Listening दबाएं और हिंदी, Hinglish या English में बोलें।',
        };
      }
      if (isHinglish) {
        return {
          headline: 'Baat karne ke liye taiyar',
          subline: 'Start Listening dabaye aur English, Hindi, ya Hinglish mein baat karein.',
        };
      }
      return {
        headline: 'Ready for Voice Conversation',
        subline: 'Hands-free dialogue across English, Hindi, and Hinglish.',
      };
  }
}

export function computeWaveformBars(params: {
  samples?: ArrayLike<number> | null;
  barCount: number;
  state: VoiceHudState;
  phaseRad: number;
  reducedMotion: boolean;
}): number[] {
  const count = Math.max(8, Math.min(96, Math.round(params.barCount)));
  const bars: number[] = [];

  if (params.reducedMotion) {
    const baseLevel =
      params.state === 'listening' || params.state === 'speaking'
        ? 0.42
        : params.state === 'thinking' || params.state === 'transcribing'
          ? 0.24
          : 0.12;
    for (let i = 0; i < count; i += 1) {
      const centerDist = Math.abs(i - (count - 1) / 2) / Math.max(1, count / 2);
      bars.push(Math.max(0.08, Math.min(0.95, baseLevel * (1 - centerDist * 0.45))));
    }
    return bars;
  }

  const samples = params.samples;
  if (
    samples &&
    samples.length > 0 &&
    (params.state === 'listening' || params.state === 'speaking')
  ) {
    const stride = Math.max(1, Math.floor(samples.length / count));
    for (let i = 0; i < count; i += 1) {
      const start = Math.min(samples.length - 1, i * stride);
      const end = Math.min(samples.length, start + stride);
      let peak = 0;
      for (let j = start; j < end; j += 1) {
        const centered = Math.abs((samples[j] - 128) / 128);
        if (centered > peak) peak = centered;
      }
      const centerWeight = 1 - Math.abs(i - (count - 1) / 2) / (count * 0.72);
      const modulated = Math.min(
        1,
        Math.max(0.08, peak * 2.2 * (0.65 + 0.35 * centerWeight) + 0.08)
      );
      bars.push(Number(modulated.toFixed(3)));
    }
    return bars;
  }

  const amplitude =
    params.state === 'speaking'
      ? 0.74
      : params.state === 'listening'
        ? 0.48
        : params.state === 'thinking' || params.state === 'transcribing'
          ? 0.34
          : 0.14;
  const freqScale =
    params.state === 'speaking' ? 0.42 : params.state === 'thinking' ? 0.32 : 0.24;

  for (let i = 0; i < count; i += 1) {
    const normPos = i / Math.max(1, count - 1);
    const bellEnvelope = Math.sin(Math.PI * normPos);
    const wave1 = Math.sin(params.phaseRad + i * freqScale);
    const wave2 = Math.cos(params.phaseRad * 1.35 - i * freqScale * 0.65);
    const combined = (0.5 + 0.5 * ((wave1 + wave2) * 0.5)) * amplitude * (0.35 + 0.65 * bellEnvelope);
    bars.push(Number(Math.max(0.08, Math.min(1, 0.08 + combined)).toFixed(3)));
  }

  return bars;
}
