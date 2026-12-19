import { LanguageCode, VoiceModId } from './types';

export type VoiceExpressionTone =
  | 'happy_warm'
  | 'calm_reassuring'
  | 'serious_professional'
  | 'curious_energetic'
  | 'empathetic_supportive'
  | 'conversational_neutral';

export interface VoiceExpressionProfile {
  tone: VoiceExpressionTone;
  geminiStyle: string;
  rateMultiplier: number;
  pitchOffset: number;
}

const ABBREV_SPOKEN_MAP: Array<[RegExp, string]> = [
  [/\bAPI\b/g, 'A P I'],
  [/\bAPIs\b/g, 'A P Is'],
  [/\bURL\b/g, 'U R L'],
  [/\bURLs\b/g, 'U R Ls'],
  [/\bGDP\b/g, 'G D P'],
  [/\bPDF\b/g, 'P D F'],
  [/\bUI\b/g, 'U I'],
  [/\bUX\b/g, 'U X'],
  [/\bCPU\b/g, 'C P U'],
  [/\bGPU\b/g, 'G P U'],
  [/\bRAM\b/g, 'ram'],
  [/\bHTML\b/g, 'H T M L'],
  [/\bCSS\b/g, 'C S S'],
  [/\bSQL\b/g, 'S Q L'],
  [/\bISRO\b/g, 'Isro'],
  [/\bNASA\b/g, 'Nasa'],
  [/\bRBI\b/g, 'R B I'],
  [/\bAI\b/g, 'A I'],
  [/\bTTS\b/g, 'T T S'],
];

const TECHNICAL_SERIOUS_REGEX =
  /\b(?:warning|error|critical|security|vulnerability|medical|diagnosis|dosage|legal|contract|financial\s+risk|compliance|outage|incident|architecture|encryption|audit|blocked)\b|चेतावनी|खतरा|सुरक्षा|चिकित्सा|कानूनी/i;

const EMPATHETIC_SUPPORTIVE_REGEX =
  /\b(?:i\s+understand\s+how\s+hard|i'?m\s+sorry|sorry\s+you'?re|take\s+a\s+deep\s+breath|don'?t\s+worry|you'?re\s+not\s+alone|feeling\s+(?:sad|stressed|anxious|overwhelmed|lonely|tired|hurt|upset)|my\s+heart\s+goes\s+out|here\s+for\s+you)\b|परेशान\s+मत|चिंता\s+मत|मैं\s+समझ\s+सकता|दुख|तनाव|घबराएं\s+नहीं|उदास|दिल\s+से|मैं\s+साथ\s+हूँ/i;

const HAPPY_WARM_REGEX =
  /\b(?:congratulations|great\s+news|awesome|happy\s+to\s+help|wonderful|well\s+done|cheers|celebrate|amazing|brilliant|glad\s+to|love\s+that|excited|namaste|welcome)\b|बधाई|शानदार|बहुत\s+बढ़िया|खुशी\s+हुई|मजा\s+आ\s+गया|कमाल|स्वागत|नमस्ते/i;

const CURIOUS_DISCOVERY_REGEX =
  /\b(?:fascinating|imagine|here'?s\s+how|step\s+by\s+step|break\s+it\s+down|let'?s\s+explore|interestingly|fun\s+fact|discover|wonder|why\s+does|how\s+does)\b|आइए\s+समझते|रोचक\s+बात|कदम\s+दर\s+कदम|सोचिए/i;

export function formatTextForExpressiveFlashTts(
  cleanSpokenText: string,
  tone: VoiceExpressionTone
): string {
  const trimmed = cleanSpokenText.trim();
  if (!trimmed) return '';
  // Subtle natural <breath> cues ONLY supported on gemini-3.8-flash-tts after warm openers / major pauses
  if (tone === 'storyteller_calm' as VoiceExpressionTone || tone === 'calm_reassuring' || tone === 'empathetic_supportive') {
    return trimmed.replace(/([.।!?])\s+(?=[A-Z\u0900-\u097F])/, '$1 <breath> ');
  }
  if (tone === 'happy_warm' || tone === 'curious_energetic') {
    return trimmed.replace(/^([^.!?।]{4,40}[!?।])\s+/, '$1 <breath> ');
  }
  return trimmed;
}

export function formatTextForNaturalSpeech(rawText: string, language: LanguageCode = 'english'): string {
  if (!rawText || !rawText.trim()) return '';

  let text = rawText;

  // Replace fenced code blocks with one concise natural summary so raw code syntax is never read aloud
  const codeBlockNotice =
    language === 'hindi'
      ? ' मैंने पूरा कोड चैट में लिख दिया है। '
      : language === 'hinglish'
        ? ' Maine poora code chat mein likh diya hai. '
        : ' I have written the code snippet in the chat for you. ';
  text = text.replace(/```[\s\S]*?```/g, codeBlockNotice);

  // Strip Markdown images & convert Markdown links [Label](url) -> Label
  text = text.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi, '$1');

  // Remove bare raw URLs so TTS never reads "h t t p s colon slash slash..."
  text = text.replace(/https?:\/\/[^\s)>\]]+/gi, '');

  // Strip citation brackets [1], [1, 2]
  text = text.replace(/\[\d+(?:\s*,\s*\d+)*\]/g, '');

  // Simplify Markdown table separators & pipes cleanly
  text = text.replace(/^\|?[\s:-]+\|[\s|:-]*$/gm, '');
  text = text.replace(/\|/g, ', ');

  // Remove Markdown heading symbols, blockquotes, and bold/italic/inline-code ticks
  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/^\s*>\s?/gm, '');
  text = text.replace(/`([^`]+)`/g, '$1');
  text = text.replace(/(\*{1,3}|_{1,3}|~~)/g, '');

  // Turn bullet markers into natural spoken pauses
  text = text.replace(/^\s*[-*•]\s+/gm, '');
  text = text.replace(/^\s*(\d+)\.\s+/gm, '$1, ');

  // Convert math operators, roots, exponents & comparisons cleanly
  const isHindiOrHinglish = language === 'hindi' || language === 'hinglish';
  const mulWord = language === 'hindi' ? ' गुणा ' : ' times ';
  const divWord = language === 'hindi' ? ' भाग ' : ' divided by ';
  const eqWord = language === 'hindi' ? ' बराबर ' : ' equals ';
  const approxWord = language === 'hindi' ? ' लगभग ' : ' approximately ';
  const pctWord = language === 'hindi' ? ' प्रतिशत' : ' percent';
  const rupeeWord = language === 'hindi' ? ' रुपये' : language === 'hinglish' ? ' rupaye' : ' rupees';
  const dollarWord = language === 'hindi' ? ' डॉलर' : ' dollars';

  // Currency normalization: ₹1,500 -> 1500 rupees / रुपये ; $45 -> 45 dollars
  text = text.replace(/₹\s*(\d[\d,]*(?:\.\d+)?)/g, (_m, n) => `${String(n).replace(/,/g, '')}${rupeeWord}`);
  text = text.replace(/\$\s*(\d[\d,]*(?:\.\d+)?)/g, (_m, n) => `${String(n).replace(/,/g, '')}${dollarWord}`);

  // Common units & symbols
  text = text.replace(/(\d)\s*%/g, `$1${pctWord}`);
  text = text.replace(/(\d)\s*°\s*C\b/gi, `$1 ${language === 'hindi' ? 'डिग्री सेल्सियस' : 'degrees Celsius'}`);
  text = text.replace(/(\d)\s*°\s*F\b/gi, `$1 ${language === 'hindi' ? 'डिग्री फ़ारेनहाइट' : 'degrees Fahrenheit'}`);
  text = text.replace(/km\/h/gi, language === 'hindi' ? 'किलोमीटर प्रति घंटा' : 'kilometers per hour');

  // Math symbols
  text = text.replace(/×/g, mulWord);
  text = text.replace(/(?<=\d)\s*\*\s*(?=\d)/g, mulWord);
  text = text.replace(/÷/g, divWord);
  text = text.replace(/≈/g, approxWord);
  text = text.replace(/±/g, isHindiOrHinglish ? ' plus minus ' : ' plus or minus ');
  text = text.replace(/≥/g, ' greater than or equal to ');
  text = text.replace(/≤/g, ' less than or equal to ');
  text = text.replace(/√\s*\(([^)]+)\)/g, 'square root of $1');
  text = text.replace(/√\s*(\d+(?:\.\d+)?)/g, 'square root of $1');
  text = text.replace(/(\w|\))²/g, '$1 squared');
  text = text.replace(/(\w|\))³/g, '$1 cubed');
  text = text.replace(/(?<=[\d\w)\s])\s*=\s*(?=[\d\w(-\s])/g, eqWord);
  text = text.replace(/(?:\s*->\s*|\s*→\s*)/g, ', then ');

  // Remove emojis & dingbats so no engine spells out "rocket emoji"
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '');

  // Natural spoken spacing for uppercase technical abbreviations
  for (const [pattern, replacement] of ABBREV_SPOKEN_MAP) {
    text = text.replace(pattern, replacement);
  }

  // Collapse multi-newlines into crisp sentence stops and clean whitespace
  text = text.replace(/\n{2,}/g, '. ');
  text = text.replace(/\n+/g, ', ');
  text = text.replace(/,\s*,+/g, ', ');
  text = text.replace(/\.\s*\./g, '. ');
  text = text.replace(/\s+/g, ' ').trim();

  return text;
}

export function detectVoiceExpressionProfile(params: {
  userQuery?: string;
  responseText: string;
  voiceModId?: VoiceModId;
  language: LanguageCode;
}): VoiceExpressionProfile {
  const combined = `${params.userQuery || ''} ${params.responseText}`.trim();

  // Preserve distinct voice mod personality overrides while keeping genuine human warmth & emotion
  if (params.voiceModId === 'storyteller_calm' || params.voiceModId === 'focus_whisper') {
    return {
      tone: 'calm_reassuring',
      geminiStyle:
        params.voiceModId === 'focus_whisper'
          ? 'Soft, tender, calming ChatGPT-Voice whisper clarity with gentle breathing pauses and low-stress warmth'
          : 'Calm, emotionally rich, evocative storyteller cadence with heartfelt warmth and natural dramatic pauses',
      rateMultiplier: 0.96,
      pitchOffset: -0.02,
    };
  }

  if (EMPATHETIC_SUPPORTIVE_REGEX.test(combined)) {
    return {
      tone: 'empathetic_supportive',
      geminiStyle:
        'Deeply gentle, caring, empathetic human voice like ChatGPT Voice comforting a friend — soft warmth, sincere inflection, and thoughtful unhurried pauses',
      rateMultiplier: 0.95,
      pitchOffset: -0.02,
    };
  }

  if (HAPPY_WARM_REGEX.test(combined) || params.voiceModId === 'hinglish_buddy') {
    return {
      tone: 'happy_warm',
      geminiStyle:
        'Warm, gently smiling, genuinely delighted everyday conversational voice like ChatGPT Voice — lively affection, natural micro-laughs in tone, and effortless flow',
      rateMultiplier: 1.03,
      pitchOffset: 0.03,
    };
  }

  if (
    TECHNICAL_SERIOUS_REGEX.test(combined) ||
    params.voiceModId === 'executive_brief' ||
    params.voiceModId === 'coder_architect' ||
    params.voiceModId === 'news_anchor'
  ) {
    return {
      tone: 'serious_professional',
      geminiStyle:
        'Composed, confident, engaging human advisor voice — crisp diction balanced with warm conversational naturalness and purposeful emphasis',
      rateMultiplier: 0.99,
      pitchOffset: 0,
    };
  }

  if (
    CURIOUS_DISCOVERY_REGEX.test(combined) ||
    params.voiceModId === 'teacher_tutor' ||
    params.voiceModId === 'hindi_saathi'
  ) {
    return {
      tone: 'curious_energetic',
      geminiStyle:
        'Engaging, curious, expressive human mentor cadence like ChatGPT Voice — bright enthusiasm, warm encouragement, and natural conversational emphasis',
      rateMultiplier: 1.01,
      pitchOffset: 0.02,
    };
  }

  return {
    tone: 'conversational_neutral',
    geminiStyle:
      params.language === 'hindi'
        ? 'Natural, warm, expressive everyday Hindi conversation like ChatGPT Voice speaking live with a friend — gentle breath rhythm and heartfelt warmth'
        : params.language === 'hinglish'
          ? 'Natural, warm, expressive Indian bilingual Hindi-English voice like ChatGPT Voice — relaxed, smiling, and effortless'
          : 'Natural, warm, expressive human conversation like ChatGPT Voice — subtle emotional melody, gentle breathing pauses, and zero robotic stiffness',
    rateMultiplier: 1.0,
    pitchOffset: 0,
  };
}

export function splitTextIntoSpeechChunks(
  spokenText: string,
  maxChunkChars = 850,
  maxChunks = 4
): string[] {
  const clean = spokenText.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChunkChars) return [clean];

  // Tokenize cleanly at sentence endings (supports English .!? and Hindi purna viram ।)
  const rawSentences = clean
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushChunk = (value: string) => {
    const trimmed = value.trim();
    if (trimmed) chunks.push(trimmed);
  };

  for (const sentence of rawSentences) {
    if (chunks.length >= maxChunks) break;

    // If a single long sentence exceeds maxChunkChars, split safely at commas/words
    if (sentence.length > maxChunkChars) {
      if (current) {
        pushChunk(current);
        current = '';
        if (chunks.length >= maxChunks) break;
      }
      const words = sentence.split(/\s+/);
      let sliceBuf = '';
      for (const word of words) {
        if (chunks.length >= maxChunks) break;
        const candidate = sliceBuf ? `${sliceBuf} ${word}` : word;
        if (candidate.length > maxChunkChars && sliceBuf) {
          pushChunk(sliceBuf);
          sliceBuf = word;
        } else {
          sliceBuf = candidate;
        }
      }
      if (sliceBuf && chunks.length < maxChunks) {
        current = sliceBuf;
      }
      continue;
    }

    const combined = current ? `${current} ${sentence}` : sentence;
    if (combined.length > maxChunkChars && current) {
      pushChunk(current);
      current = sentence;
    } else {
      current = combined;
    }
  }

  if (current && chunks.length < maxChunks) {
    pushChunk(current);
  }

  return chunks;
}
