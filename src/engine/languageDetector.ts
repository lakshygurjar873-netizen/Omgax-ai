import { LanguageAnalysis, LanguageCode } from './types';

const HINGLISH_MARKERS = new Set([
  'kya', 'hai', 'hain', 'kaise', 'kaisa', 'kaisi', 'mujhe', 'mujhko', 'chahiye',
  'batao', 'bataiye', 'samjhao', 'samjha', 'samjhaiye', 'bhai', 'yaar', 'nahi', 'nahin', 'haan',
  'aur', 'lekin', 'magar', 'agar', 'toh', 'karo', 'karna', 'karein', 'kar', 'karke',
  'hoga', 'hogi', 'honge', 'mein', 'mera', 'meri', 'mere', 'tumhara', 'aapka',
  'apna', 'sab', 'kuch', 'kuchh', 'bahut', 'zyada', 'kam', 'achha', 'accha', 'theek',
  'sahi', 'galat', 'banaya', 'banana', 'banao', 'kaam', 'waqt', 'samay',
  'zaroori', 'kyunki', 'isliye', 'kab', 'kahan', 'kaun', 'kon', 'koun', 'kitna', 'kitne',
  'kitni', 'kyu', 'kyon', 'matlab', 'dekho', 'suno', 'likho', 'padho',
  'yaad', 'madad', 'plan', 'hisab', 'ganit', 'faisla', 'jaankari', 'kripaya',
  'dhanyawad', 'shukriya', 'namaste', 'pehle', 'baad', 'abhi', 'kal', 'aaj',
  'wale', 'wala', 'wali', 'isse', 'usko', 'unka', 'hamara', 'hum', 'aap', 'tum',
  'tumhen', 'tumhe', 'tumko', 'tujhe', 'kisne', 'hu', 'hoon', 'ho', 'sakte',
  'sakta', 'sakti', 'rajdhani', 'vartaman', 'bharat', 'pradhan', 'mantri',
  'khabar', 'samachar', 'rasta', 'tak', 'dikhao', 'baare', 'bare', 'chutkula',
  'sunao', 'se', 'ka', 'ki', 'ko', 'anuvaad', 'bhasha', 'badlo', 'bolo', 'bolna',
  'samjho', 'bata', 'batana', 'badhiya', 'shuru', 'band', 'chalu', 'aawaz', 'awaz',
  'lagao', 'kholo', 'nikalo', 'padh', 'sun', 'dheere', 'tez', 'ruko', 'karwa',
  'fir', 'phir', 'yeh', 'woh', 'thoda', 'jaldi', 'zaroor', 'bilkul', 'aage',
  'dubara', 'dobara', 'aasan', 'asaan', 'sirf', 'chalo', 'vala', 'uska', 'iska',
]);

const ENGLISH_STOPWORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'what', 'how', 'why', 'when', 'where',
  'which', 'who', 'can', 'could', 'would', 'should', 'please', 'explain',
  'calculate', 'analyze', 'compare', 'create', 'build', 'write', 'about',
  'with', 'from', 'that', 'this', 'have', 'for', 'and', 'but', 'not',
]);

export function detectExplicitLanguageOverride(text: string): LanguageCode | null {
  const cleaned = text.trim();
  if (!cleaned) return null;

  // Explicit Hindi target language request (written in English, Hinglish, or Devanagari)
  if (
    /\b(?:in|into|use|reply\s+in|answer\s+in|explain\s+in|write\s+in|speak\s+in|translate\s+to)\s+(?:pure\s+|shuddh\s+)?hindi\b/i.test(
      cleaned
    ) ||
    /\bhindi\s+(?:mein|me|me\s+batao|mein\s+batao|mein\s+samjhao|me\s+samjhao|bhasha\s+mein)\b/i.test(
      cleaned
    ) ||
    /(?:हिंदी|हिन्दी)\s*(?:में|मे)\s*(?:बताओ|बताइए|समझाओ|समझाइए|लिखो|उत्तर)/iu.test(cleaned)
  ) {
    return 'hindi';
  }

  // Explicit Hinglish target language request
  if (
    /\b(?:in|into|use|reply\s+in|answer\s+in|explain\s+in|write\s+in)\s+hinglish\b/i.test(cleaned) ||
    /\bhinglish\s+(?:mein|me)\b/i.test(cleaned)
  ) {
    return 'hinglish';
  }

  // Explicit English target language request (written in Hindi/Hinglish/English)
  if (
    /\b(?:in|into|use|reply\s+in|answer\s+in|explain\s+in|write\s+in|translate\s+to)\s+english\b/i.test(
      cleaned
    ) ||
    /\benglish\s+(?:mein|me|me\s+batao|mein\s+batao|mein\s+samjhao|me\s+samjhao|bhasha\s+mein)\b/i.test(
      cleaned
    ) ||
    /(?:अंग्रेजी|अंग्रेज़ी|इंग्लिश)\s*(?:में|मे)\s*(?:बताओ|बताइए|समझाओ|समझाइए|लिखो|उत्तर)/iu.test(
      cleaned
    )
  ) {
    return 'english';
  }

  return null;
}

function buildOverrideGuidance(target: LanguageCode, inputLang: LanguageCode): string {
  if (target === 'hindi') {
    return `User requested the reply in Hindi (input was ${inputLang}). Respond naturally in clear, polite, accurate Hindi (Devanagari script), keeping technical identifiers accurate.`;
  }
  if (target === 'hinglish') {
    return `User requested the reply in Hinglish (input was ${inputLang}). Respond naturally in clear Romanized Hinglish (Hindi + English technical terms).`;
  }
  return `User requested the reply in English (input was ${inputLang}). Respond clearly, accurately, and naturally in English.`;
}

export function detectLanguage(text: string): LanguageAnalysis {
  const cleaned = text.trim();
  if (!cleaned) {
    return {
      language: 'english',
      confidence: 0.5,
      devanagariRatio: 0,
      hinglishHits: [],
      guidance: 'Respond clearly in natural English.',
    };
  }

  let devanagariCount = 0;
  let latinCount = 0;

  for (const ch of cleaned) {
    const code = ch.charCodeAt(0);
    if (code >= 0x0900 && code <= 0x097f) {
      devanagariCount += 1;
    } else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      latinCount += 1;
    }
  }

  const totalAlpha = devanagariCount + latinCount;
  const devanagariRatio = totalAlpha > 0 ? devanagariCount / totalAlpha : 0;

  const tokens = cleaned
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const hinglishHits = Array.from(
    new Set(tokens.filter((token) => HINGLISH_MARKERS.has(token)))
  );
  const englishHits = tokens.filter((token) => ENGLISH_STOPWORDS.has(token));

  let detectedInput: LanguageAnalysis;

  // Pure or predominantly Devanagari Hindi
  if (devanagariRatio >= 0.45) {
    const isMixed = latinCount > 4 && englishHits.length >= 2;
    detectedInput = {
      language: isMixed ? 'hinglish' : 'hindi',
      confidence: Number(Math.min(0.98, 0.7 + devanagariRatio * 0.28).toFixed(2)),
      devanagariRatio: Number(devanagariRatio.toFixed(2)),
      hinglishHits,
      guidance: isMixed
        ? 'User wrote mixed Hindi (Devanagari) and English. Respond naturally in clear Hindi/Hinglish matching their technical terms.'
        : 'User wrote in Hindi (Devanagari). Respond naturally in clear, polite, accurate Hindi (Devanagari), preserving technical terms cleanly.',
    };
  } else if (devanagariCount > 0 && latinCount > 0) {
    detectedInput = {
      language: 'hinglish',
      confidence: 0.88,
      devanagariRatio: Number(devanagariRatio.toFixed(2)),
      hinglishHits,
      guidance:
        'User wrote in Hinglish (Hindi + English mix). Respond naturally in clear Hinglish so technical clarity and conversational warmth stay aligned.',
    };
  } else {
    const hinglishScore = tokens.length > 0 ? hinglishHits.length / tokens.length : 0;
    if (hinglishHits.length >= 2 || (hinglishHits.length === 1 && tokens.length <= 5 && hinglishScore >= 0.2)) {
      const confidence = Math.min(0.96, 0.65 + hinglishHits.length * 0.08);
      detectedInput = {
        language: 'hinglish',
        confidence: Number(confidence.toFixed(2)),
        devanagariRatio: 0,
        hinglishHits,
        guidance:
          'User wrote in Romanized Hinglish. Respond naturally in crisp, intelligible Hinglish (Roman Hindi + English technical terms).',
      };
    } else {
      detectedInput = {
        language: 'english',
        confidence: Number(Math.min(0.97, 0.72 + Math.min(englishHits.length, 5) * 0.05).toFixed(2)),
        devanagariRatio: 0,
        hinglishHits: [],
        guidance: 'Respond clearly and concisely in natural English.',
      };
    }
  }

  const explicitTarget = detectExplicitLanguageOverride(cleaned);
  if (explicitTarget && explicitTarget !== detectedInput.language) {
    return {
      ...detectedInput,
      inputLanguage: detectedInput.language,
      language: explicitTarget,
      requestedOverride: true,
      guidance: buildOverrideGuidance(explicitTarget, detectedInput.language),
    };
  }

  return {
    ...detectedInput,
    inputLanguage: detectedInput.language,
    requestedOverride: false,
  };
}
