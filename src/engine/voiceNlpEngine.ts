import { detectLanguage } from './languageDetector';
import { LanguageCode, VoiceModId, VoicePreset } from './types';

export const ALL_VOICE_PRESETS: readonly VoicePreset[] = [
  'Zephyr',
  'Puck',
  'Sulafat',
  'Kore',
  'Sadaltager',
  'Schedar',
  'Gacrux',
  'Rasalgethi',
  'Algenib',
  'Achernar',
  'Aoede',
  'Charon',
  'Fenrir',
  'Callirrhoe',
  'Iapetus',
  'Leda',
  'Algieba',
] as const;

export const DISTINCT_VOICE_MOD_PRESETS: readonly VoicePreset[] = [
  'Zephyr',
  'Puck',
  'Sulafat',
  'Kore',
  'Sadaltager',
  'Schedar',
  'Gacrux',
  'Rasalgethi',
  'Algenib',
  'Achernar',
] as const;

export function normalizeVoicePreset(
  raw?: string | null,
  fallback: VoicePreset = 'Zephyr'
): VoicePreset {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const matched = ALL_VOICE_PRESETS.find((v) => v.toLowerCase() === trimmed.toLowerCase());
  return matched ?? fallback;
}

export interface VoiceModProfile {
  id: VoiceModId;
  name: string;
  hindiName: string;
  tagline: string;
  voice: VoicePreset;
  voiceGender: 'female' | 'male';
  voiceCharacter: string;
  speed: number;
  pitch: number;
  style: string;
  geminiStyle: string;
  preferredLocale: 'en-US' | 'en-IN' | 'hi-IN';
  samplePreviewText: string;
  sampleTexts: {
    english: string;
    hindi: string;
    hinglish: string;
  };
  aliases: string[];
  llmDirective: string;
}

export const VOICE_MODS: VoiceModProfile[] = [
  {
    id: 'natural_assistant',
    name: 'Natural Conversational Voice',
    hindiName: 'सहज संवाद वॉइस',
    tagline: 'Realistic everyday conversation across English, Hindi, and Hinglish.',
    voice: 'Zephyr',
    voiceGender: 'female',
    voiceCharacter: 'Bright, natural conversational female timbre',
    speed: 1.0,
    pitch: 1.0,
    style: 'Warm, expressive human conversation like ChatGPT Voice with natural breathing pauses',
    geminiStyle:
      'Speak like ChatGPT Voice: deeply warm, genuinely present, fluid human conversational cadence with subtle emotional inflection, gentle breath pauses, and zero robotic stiffness across English, Hindi, and Hinglish',
    preferredLocale: 'en-IN',
    samplePreviewText: 'Namaste! Main OMEGAX hoon — aapki daily conversation ke liye ekdum natural aur clear voice.',
    sampleTexts: {
      english: 'Hello! I am OMEGAX speaking in Natural Conversational Voice — clear, warm, and effortless.',
      hindi: 'नमस्ते! मैं ओमेगा एक्स हूँ — आपकी रोज़मर्रा की बातचीत के लिए बिल्कुल स्वाभाविक और स्पष्ट आवाज़।',
      hinglish: 'Namaste! Main OMEGAX hoon — aapki daily conversation ke liye ekdum natural aur clear voice.',
    },
    aliases: [
      'natural',
      'natural assistant',
      'natural conversational',
      'conversational',
      'conversational voice',
      'default',
      'normal',
      'everyday',
      'mod 1',
    ],
    llmDirective:
      'Active Voice Personality: Natural Conversational Voice. Sound like a realistic everyday conversation partner — warm, attentive, expressive, concise, and naturally fluent in English, Hindi, and Hinglish.',
  },
  {
    id: 'hindi_saathi',
    name: 'Energetic Voice',
    hindiName: 'ऊर्जावान हिंदी साथी',
    tagline: 'Expressive, upbeat, and enthusiastic delivery in Hindi & Hinglish.',
    voice: 'Puck',
    voiceGender: 'male',
    voiceCharacter: 'Upbeat, bright energetic male timbre',
    speed: 1.08,
    pitch: 1.04,
    style: 'Smiling, expressive, genuinely upbeat human delivery with lively energy',
    geminiStyle:
      'Speak with authentic smiling enthusiasm, lively conversational warmth, sparkling curiosity, and natural Indian Hindi/Hinglish expressive cadence like an excited trusted friend',
    preferredLocale: 'hi-IN',
    samplePreviewText: 'नमस्ते दोस्त! आज का दिन कमाल का होने वाला है — बताइए, कौन सा बड़ा काम साथ मिलकर शुरू करें?',
    sampleTexts: {
      english: 'Hey there! Energetic Voice is ready — let us tackle today with momentum and sharp focus!',
      hindi: 'नमस्ते दोस्त! आज का दिन कमाल का होने वाला है — बताइए, कौन सा बड़ा काम साथ मिलकर शुरू करें?',
      hinglish: 'Namaste dost! Aaj full energy ke saath kaam shuru karte hain — batao kya banana hai?',
    },
    aliases: [
      'energetic',
      'energetic voice',
      'hindi saathi',
      'hindi',
      'saathi',
      'hindi mode',
      'हिंदी साथी',
      'हिंदी',
      'ऊर्जावान',
      'mod 2',
    ],
    llmDirective:
      'Active Voice Personality: Energetic Voice (Hindi Saathi). Speak with lively enthusiasm, upbeat momentum, and natural Devanagari Hindi or Hinglish warmth.',
  },
  {
    id: 'hinglish_buddy',
    name: 'Friendly Voice',
    hindiName: 'दोस्ताना हिंग्लिश वॉइस',
    tagline: 'Natural, warm, and approachable companion for everyday dialogue.',
    voice: 'Sulafat',
    voiceGender: 'female',
    voiceCharacter: 'Warm, approachable friendly female timbre',
    speed: 1.03,
    pitch: 1.03,
    style: 'Caring, relatable, friendly companion with natural emotional warmth',
    geminiStyle:
      'Warm, affectionate, relatable best-friend voice with relaxed breathing, gentle smiles in tone, empathetic softness when needed, and seamless natural Hinglish rhythm',
    preferredLocale: 'hi-IN',
    samplePreviewText: 'Hey there! Main bilkul friendly aur relaxed tone mein aapke saath kaam karne ke liye ready hoon.',
    sampleTexts: {
      english: 'Hi friend! Friendly Voice is here — relaxed, warm, and always happy to help you figure things out.',
      hindi: 'नमस्ते दोस्त! मैं दोस्ताना अंदाज़ में आपके साथ हूँ — आराम से पूछिए जो भी जानना है।',
      hinglish: 'Hey there! Main bilkul friendly aur relaxed tone mein aapke saath kaam karne ke liye ready hoon.',
    },
    aliases: [
      'friendly',
      'friendly voice',
      'hinglish',
      'hinglish buddy',
      'buddy',
      'dost',
      'casual',
      'warm',
      'हिंग्लिश',
      'mod 3',
    ],
    llmDirective:
      'Active Voice Personality: Friendly Voice (Hinglish Buddy). Use a warm, supportive, friendly conversational tone mixing natural English and conversational Hindi seamlessly when appropriate.',
  },
  {
    id: 'news_anchor',
    name: 'News Voice',
    hindiName: 'समाचार प्रसारण वॉइस',
    tagline: 'Crisp, authoritative broadcast-style newsroom delivery.',
    voice: 'Kore',
    voiceGender: 'female',
    voiceCharacter: 'Firm, crisp broadcast female timbre',
    speed: 1.03,
    pitch: 0.97,
    style: 'Engaging, natural broadcast journalism with human cadence and poised emphasis',
    geminiStyle:
      'Engaging, poised, articulate prime-time news presenter with natural human inflection, purposeful emphasis on key facts, smooth sentence transitions, and zero robotic stiffness',
    preferredLocale: 'hi-IN',
    samplePreviewText: 'Good evening. Here is the verified broadcast briefing with clear facts, key developments, and exact context.',
    sampleTexts: {
      english: 'Good evening. Here is the verified broadcast briefing with clear facts, key developments, and exact context.',
      hindi: 'नमस्कार, मुख्य समाचार बुलेटिन में आपका स्वागत है। आइए जानते हैं आज की प्रमुख और सत्यापित खबरें।',
      hinglish: 'Good evening! Aaj ke verified news briefing mein aapka swagat hai — seedhe mudde par chalte hain.',
    },
    aliases: [
      'news',
      'news voice',
      'news anchor',
      'anchor',
      'reporter',
      'broadcast',
      'समाचार',
      'न्यूज़',
      'mod 4',
    ],
    llmDirective:
      'Active Voice Personality: News Voice (News Anchor). Deliver updates in structured, factual broadcast-style bullets with journalistic clarity and zero filler.',
  },
  {
    id: 'teacher_tutor',
    name: 'Teacher Voice',
    hindiName: 'शिक्षक एवं मार्गदर्शक वॉइस',
    tagline: 'Patient educational explanations with step-by-step examples.',
    voice: 'Sadaltager',
    voiceGender: 'male',
    voiceCharacter: 'Knowledgeable, steady mentor male timbre',
    speed: 0.94,
    pitch: 0.99,
    style: 'Patient, inspiring, emotionally encouraging mentor with natural teaching pauses',
    geminiStyle:
      'Patient, encouraging, genuinely inspiring personal mentor with warm curiosity, thoughtful micro-pauses after key concepts, gentle reassurance, and clear conversational flow',
    preferredLocale: 'en-IN',
    samplePreviewText: 'Let us break this concept down calmly, one clear step at a time, with a simple real-world example.',
    sampleTexts: {
      english: 'Let us break this concept down calmly, one clear step at a time, with a simple real-world example.',
      hindi: 'आइए इस विषय को बिल्कुल शांत और आसान तरीके से एक-एक कदम करके समझते हैं।',
      hinglish: 'Chaliye is concept ko step-by-step, ek simple example ke saath aaram se samajhte hain.',
    },
    aliases: [
      'teacher',
      'teacher voice',
      'tutor',
      'guru',
      'mentor',
      'padhai',
      'explain',
      'शिक्षक',
      'गुरु',
      'mod 5',
    ],
    llmDirective:
      'Active Voice Personality: Teacher Voice. Explain concepts patiently step-by-step with intuitive analogies and encouraging comprehension checks.',
  },
  {
    id: 'translator_bridge',
    name: 'Assistant Voice',
    hindiName: 'स्मार्ट असिस्टेंट व अनुवादक',
    tagline: 'Efficient, intelligent, and neutral daily assistant & translator.',
    voice: 'Schedar',
    voiceGender: 'male',
    voiceCharacter: 'Even, balanced neutral assistant male timbre',
    speed: 1.0,
    pitch: 1.0,
    style: 'Attentive, fluid, emotionally balanced conversational assistant like ChatGPT Voice',
    geminiStyle:
      'Attentive, warm, smooth conversational assistant voice with natural everyday phrasing, genuine presence, fluid bilingual pronunciation, and calm clarity',
    preferredLocale: 'hi-IN',
    samplePreviewText: 'Assistant mode active. Ready to execute tasks, organize answers, and translate across English and Hindi.',
    sampleTexts: {
      english: 'Assistant mode active. Ready to execute tasks, organize answers, and translate across English and Hindi.',
      hindi: 'असिस्टेंट मोड सक्रिय है। मैं सटीक उत्तर देने और भाषा अनुवाद करने के लिए तैयार हूँ।',
      hinglish: 'Assistant mode active hai. Aapke tasks organize karne aur exact translation ke liye ready hoon.',
    },
    aliases: [
      'assistant',
      'assistant voice',
      'translator',
      'translate',
      'bhasha',
      'bridge',
      'anuvad',
      'अनुवाद',
      'mod 6',
    ],
    llmDirective:
      'Active Voice Personality: Assistant Voice (Live Translator). Deliver efficient, warm, high-precision answers and smooth English-Hindi/Hinglish translations with natural cadence.',
  },
  {
    id: 'executive_brief',
    name: 'Professional Voice',
    hindiName: 'प्रोफेशनल एवं संक्षिप्त वॉइस',
    tagline: 'Clear, confident, and polished boardroom delivery.',
    voice: 'Gacrux',
    voiceGender: 'female',
    voiceCharacter: 'Mature, authoritative professional female timbre',
    speed: 1.03,
    pitch: 0.97,
    style: 'Confident, empathetic, articulate executive conversation with human poise',
    geminiStyle:
      'Composed, confident, articulate executive advisor with subtle warmth, thoughtful emphasis, natural conversational phrasing, and effortless leadership poise',
    preferredLocale: 'en-IN',
    samplePreviewText: 'Here is your executive summary: three priorities, measurable impact, and immediate next steps.',
    sampleTexts: {
      english: 'Here is your executive summary: three priorities, measurable impact, and immediate next steps.',
      hindi: 'यहाँ आपका संक्षिप्त और सटीक कार्यकारी सारांश प्रस्तुत है — प्रमुख निर्णय और अगले कदम स्पष्ट हैं।',
      hinglish: 'Yeh raha aapka crisp executive summary — teen top priorities aur immediate next actions.',
    },
    aliases: [
      'professional',
      'professional voice',
      'executive',
      'brief',
      'pro',
      'summary',
      'boardroom',
      'संक्षिप्त',
      'mod 7',
    ],
    llmDirective:
      'Active Voice Personality: Professional Voice. Lead with the core decision, keep phrasing crisp, confident, and warm, and frame concrete action items.',
  },
  {
    id: 'storyteller_calm',
    name: 'Storytelling Voice',
    hindiName: 'भावपूर्ण कथावाचक वॉइस',
    tagline: 'Rich, expressive narration with atmospheric pacing.',
    voice: 'Rasalgethi',
    voiceGender: 'male',
    voiceCharacter: 'Measured, expressive narrator male timbre',
    speed: 0.92,
    pitch: 0.96,
    style: 'Deeply evocative, emotionally rich storytelling with cinematic breathing and warmth',
    geminiStyle:
      'Deeply expressive, warm, atmospheric human storyteller with rich emotional modulation, vivid dramatic pacing, gentle breath pauses, and heartfelt nuance',
    preferredLocale: 'hi-IN',
    samplePreviewText: 'Once upon a quiet monsoon evening, a single lantern lit the doorway between memory and discovery.',
    sampleTexts: {
      english: 'Once upon a quiet monsoon evening, a single lantern lit the doorway between memory and discovery.',
      hindi: 'मानसून की एक शांत शाम थी, जब एक अकेली लालटेन ने यादों और नई खोज के बीच का रास्ता रोशन किया।',
      hinglish: 'Ek shaant monsoon ki shaam thi, jab ek chhoti si kahaani ne poore safar ko yaadgaar bana diya.',
    },
    aliases: [
      'storytelling',
      'storytelling voice',
      'storyteller',
      'story',
      'kahani',
      'narrator',
      'कहानी',
      'कथा',
      'mod 8',
    ],
    llmDirective:
      'Active Voice Personality: Storytelling Voice. Narrate with evocative imagery, expressive emotional rhythm, and graceful spoken cadence.',
  },
  {
    id: 'coder_architect',
    name: 'Deep Voice',
    hindiName: 'गंभीर एवं गहन वॉइस',
    tagline: 'Rich, resonant, and mature voice character for focused depth.',
    voice: 'Algenib',
    voiceGender: 'male',
    voiceCharacter: 'Gravelly, deep resonant bass male timbre',
    speed: 0.96,
    pitch: 0.89,
    style: 'Rich, grounded, reassuring deep human voice with calm emotional depth',
    geminiStyle:
      'Deep, rich, resonant, mature human voice with grounded calm assurance, thoughtful conversational warmth, steady breathing, and natural studio clarity',
    preferredLocale: 'en-US',
    samplePreviewText: 'System architecture aligned. I speak with steady authority, deep resonance, and clear technical precision.',
    sampleTexts: {
      english: 'System architecture aligned. I speak with steady authority, deep resonance, and clear technical precision.',
      hindi: 'सिस्टम आर्किटेक्चर तैयार है। मैं गहरी, गंभीर और स्पष्ट आवाज़ के साथ सटीक मार्गदर्शन दूँगा।',
      hinglish: 'Architecture aligned hai. Deep aur steady resonance ke saath hum complex engineering solve karenge.',
    },
    aliases: [
      'deep',
      'deep voice',
      'mature',
      'coder',
      'architect',
      'developer',
      'code',
      'debug',
      'कोडर',
      'गंभीर',
      'mod 9',
    ],
    llmDirective:
      'Active Voice Personality: Deep Voice. Speak with measured authority, grounded warmth, and clear technical or analytical precision.',
  },
  {
    id: 'focus_whisper',
    name: 'Soft Voice',
    hindiName: 'सौम्य एवं शांत वॉइस',
    tagline: 'Calm, gentle, and soothing low-stress delivery.',
    voice: 'Achernar',
    voiceGender: 'female',
    voiceCharacter: 'Soft, gentle soothing calm female timbre',
    speed: 0.90,
    pitch: 1.02,
    style: 'Tender, soothing, gentle emotional warmth like a comforting quiet conversation',
    geminiStyle:
      'Soft, tender, soothing, emotionally gentle human voice with calm reassuring warmth, unhurried breathing, and intimate low-stress clarity',
    preferredLocale: 'hi-IN',
    samplePreviewText: 'Take a slow breath. Everything is calm, gentle, and easy to follow at your own pace.',
    sampleTexts: {
      english: 'Take a slow breath. Everything is calm, gentle, and easy to follow at your own pace.',
      hindi: 'एक गहरी और शांत सांस लीजिए। सब कुछ सहज, सौम्य और बिल्कुल शांतिपूर्ण गति से आगे बढ़ेगा।',
      hinglish: 'Ek aaram bhari saans lijiye. Sab kuch bilkul soft, shaant aur easy pace mein chalega.',
    },
    aliases: [
      'soft',
      'soft voice',
      'gentle',
      'calm',
      'focus',
      'whisper',
      'quiet',
      'meditation',
      'शांत',
      'सौम्य',
      'mod 10',
    ],
    llmDirective:
      'Active Voice Personality: Soft Voice. Speak softly, gently, and calmly with soothing emotional warmth and zero harshness.',
  },
];

export function buildEmotionalSpeechStyle(
  voiceModId: VoiceModId | string | undefined | null,
  emotionalStyle?: string
): string {
  const mod = getVoiceModProfile(voiceModId);
  if (!emotionalStyle || !emotionalStyle.trim()) {
    return mod.geminiStyle;
  }
  return `${mod.geminiStyle}. Emotional tone for this moment: ${emotionalStyle.trim()}`;
}

export function getVoiceModProfile(modId?: VoiceModId | string | null): VoiceModProfile {
  if (!modId) return VOICE_MODS[0];
  return VOICE_MODS.find((m) => m.id === modId) ?? VOICE_MODS[0];
}

export function getVoiceModByVoicePreset(voice?: VoicePreset | string | null): VoiceModProfile {
  if (!voice) return VOICE_MODS[0];
  const lower = voice.trim().toLowerCase();
  return VOICE_MODS.find((m) => m.voice.toLowerCase() === lower) ?? VOICE_MODS[0];
}

export function getVoiceModSampleText(
  modId: VoiceModId | string | null | undefined,
  language: 'english' | 'hindi' | 'hinglish'
): string {
  const mod = getVoiceModProfile(modId);
  return mod.sampleTexts[language] || mod.samplePreviewText;
}

export function detectVoiceModSwitchCommand(transcript: string): {
  matched: boolean;
  voiceMod?: VoiceModProfile;
} {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();
  const hasSwitchVerb =
    /\b(switch|change|set|use|activate|enable|lagao|laga do|chalu karo|badlo|mode|mod|voice)\b|(?:बदलो|मोड|चालू\s*करो|लगाओ|वॉइस)/iu.test(
      clean
    );

  if (!hasSwitchVerb) return { matched: false };

  const numMatch = /\b(?:mod|mode|voice|नंबर)\s*(\d{1,2})\b/iu.exec(lower);
  if (numMatch) {
    const idx = Number.parseInt(numMatch[1], 10) - 1;
    if (idx >= 0 && idx < VOICE_MODS.length) {
      return { matched: true, voiceMod: VOICE_MODS[idx] };
    }
  }

  for (const mod of VOICE_MODS) {
    for (const alias of mod.aliases) {
      if (lower.includes(alias.toLowerCase())) {
        return { matched: true, voiceMod: mod };
      }
    }
  }

  return { matched: false };
}

export interface TranslationIntentResult {
  isTranslationRequest: boolean;
  targetLanguage?: 'hindi' | 'english' | 'hinglish';
  sourceText: string;
}

export function detectTranslationIntent(transcript: string): TranslationIntentResult {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();

  const hindiTarget =
    /\b(?:translate\s+(?:this\s+|it\s+)?(?:to|into)\s+hindi|in\s+hindi|hindi\s+mein\s+(?:batao|translate(?:\s+karo)?|bolo)|hindi\s+translate)\b|(?:हिंदी\s*में\s*(?:बताओ|अनुवाद(?:\s*करो)?|बोलो))/iu.test(
      clean
    );
  const englishTarget =
    /\b(?:translate\s+(?:this\s+|it\s+)?(?:to|into)\s+english|in\s+english|english\s+mein\s+(?:batao|translate(?:\s+karo)?|bolo)|english\s+translate|angrezi\s+mein)\b|(?:अंग्रेजी\s*में\s*(?:बताओ|अनुवाद(?:\s*करो)?|बोलो))/iu.test(
      clean
    );
  const hinglishTarget =
    /\b(?:translate\s+(?:this\s+|it\s+)?(?:to|into)\s+hinglish|in\s+hinglish|hinglish\s+mein(?:\s+(?:batao|translate(?:\s+karo)?|bolo))?|hinglish\s+translate)\b/iu.test(
      clean
    );

  if (!hindiTarget && !englishTarget && !hinglishTarget && !/^translate\b/i.test(lower)) {
    return { isTranslationRequest: false, sourceText: clean };
  }

  // Handle patterns like "Is sentence ko English mein translate karo: मुझे आपकी मदद चाहिए"
  const colonIdx = clean.indexOf(':');
  let extractedSource = clean;
  if (colonIdx !== -1 && colonIdx < clean.length - 2) {
    const prefix = clean.slice(0, colonIdx).toLowerCase();
    if (/translate|anuvad|anuvaad|hindi|english|hinglish|हिंदी|अंग्रेजी/.test(prefix)) {
      extractedSource = clean.slice(colonIdx + 1).trim();
    }
  }

  const stripped = extractedSource
    .replace(/\b(?:is\s+(?:sentence|line|baat)\s+ko\s+)?(?:translate(?:\s+this|\s+it)?(?:\s+to|\s+into)?\s+(?:hindi|english|hinglish))\b/gi, '')
    .replace(/\b(?:in\s+(?:hindi|english|hinglish)|(?:hindi|english|hinglish)\s+mein\s+(?:batao|translate(?:\s+karo)?|bolo))\b/gi, '')
    .replace(/(?:हिंदी|अंग्रेजी)\s*में\s*(?:बताओ|अनुवाद(?:\s*करो)?|बोलो)/giu, '')
    .replace(/^[:\-\s,]+|[:\-\s,]+$/g, '')
    .trim();

  return {
    isTranslationRequest: true,
    targetLanguage: hinglishTarget
      ? 'hinglish'
      : englishTarget
        ? 'english'
        : hindiTarget
          ? 'hindi'
          : 'hindi',
    sourceText: stripped || clean,
  };
}

export interface BilingualVoiceNormalization {
  normalizedText: string;
  detectedLanguage: LanguageCode;
  translationIntent: TranslationIntentResult;
  preferredSpeechLocale: 'hi-IN' | 'en-IN' | 'en-US';
}

export function normalizeBilingualVoiceInput(
  rawTranscript: string,
  activeModId?: VoiceModId
): BilingualVoiceNormalization {
  const normalizedText = rawTranscript
    .replace(/\s+/g, ' ')
    .replace(/\b(?:omega\s*x|omegha\s*x|ओमेगा\s*एक्स|ओमेगाक्स)\b/giu, 'OMEGAX')
    .replace(/\b(?:hinglis|hingish)\b/gi, 'Hinglish')
    .trim();

  const langInfo = detectLanguage(normalizedText);
  const modProfile = getVoiceModProfile(activeModId);

  let translationIntent = detectTranslationIntent(normalizedText);
  if (!translationIntent.isTranslationRequest && modProfile.id === 'translator_bridge' && normalizedText.length > 0) {
    const targetLanguage: 'hindi' | 'english' =
      langInfo.language === 'hindi' || langInfo.language === 'hinglish' ? 'english' : 'hindi';
    translationIntent = {
      isTranslationRequest: true,
      targetLanguage,
      sourceText: normalizedText,
    };
  }

  const preferredSpeechLocale: 'hi-IN' | 'en-IN' | 'en-US' =
    langInfo.language === 'hindi' || langInfo.language === 'hinglish'
      ? 'hi-IN'
      : modProfile.preferredLocale;

  return {
    normalizedText,
    detectedLanguage: langInfo.language,
    translationIntent,
    preferredSpeechLocale,
  };
}

export function buildVoiceModPromptDirective(params: {
  voiceMod?: VoiceModId;
  detectedLanguage: LanguageCode;
  translationIntent?: TranslationIntentResult;
  isVoiceTurn?: boolean;
}): string {
  const mod = getVoiceModProfile(params.voiceMod);
  const lines: string[] = [mod.llmDirective];

  if (params.detectedLanguage === 'hindi') {
    lines.push('User spoke/wrote in Hindi. Reply clearly in natural Hindi.');
  } else if (params.detectedLanguage === 'hinglish') {
    lines.push('User spoke/wrote in Hinglish. Reply in natural conversational Hinglish matching their rhythm.');
  } else {
    lines.push('Reply clearly in English unless Hindi or Hinglish translation is asked.');
  }

  if (params.translationIntent?.isTranslationRequest) {
    lines.push(
      `Bi-Directional Translation Active: Translate directly into ${params.translationIntent.targetLanguage ?? 'hindi'} for "${params.translationIntent.sourceText}". Include natural pronunciation when helpful.`
    );
  }

  if (params.isVoiceTurn) {
    lines.push(
      'Voice Output Formatting: Keep sentences natural for spoken playback, avoid cluttered symbols, and preserve warmth and accuracy.'
    );
  }

  return lines.join(' ');
}

const DETERMINISTIC_PHRASEBOOK: Array<{
  pattern: RegExp;
  hindi: string;
  english: string;
  hinglish: string;
}> = [
  {
    pattern: /^(?:how are you|kaise ho|kya haal hai|आप कैसे हैं)\??$/iu,
    hindi: 'आप कैसे हैं?',
    english: 'How are you?',
    hinglish: 'Aap kaise hain?',
  },
  {
    pattern: /^(?:good morning|suprabhat|सुप्रभात)\.?$/iu,
    hindi: 'सुप्रभात!',
    english: 'Good morning!',
    hinglish: 'Good morning! Aapka din shubh ho.',
  },
  {
    pattern: /^(?:thank you|thanks|shukriya|dhanyawad|धन्यवाद)\.?$/iu,
    hindi: 'धन्यवाद!',
    english: 'Thank you!',
    hinglish: 'Shukriya / Thank you!',
  },
  {
    pattern: /^(?:मुझे आपकी मदद चाहिए|i need your help|mujhe aapki madad chahiye)\.?$/iu,
    hindi: 'मुझे आपकी मदद चाहिए।',
    english: 'I need your help.',
    hinglish: 'Mujhe aapki help chahiye.',
  },
];

export function buildDeterministicTranslationReply(params: {
  sourceText: string;
  targetLanguage: 'hindi' | 'english' | 'hinglish';
}): { replyText: string; translatedText: string } {
  const clean = params.sourceText.trim();
  const match = DETERMINISTIC_PHRASEBOOK.find((entry) => entry.pattern.test(clean));
  if (match) {
    const translated =
      params.targetLanguage === 'english'
        ? match.english
        : params.targetLanguage === 'hinglish'
          ? match.hinglish
          : match.hindi;
    return {
      translatedText: translated,
      replyText: `Translation (${params.targetLanguage}): ${translated}`,
    };
  }
  const translated = `[${params.targetLanguage.toUpperCase()}] ${clean}`;
  return {
    translatedText: translated,
    replyText: `Translation (${params.targetLanguage}): ${clean}`,
  };
}

export interface VoiceNlpAnalysis {
  cleanedText: string;
  normalizedHinglishPreview: string;
  detectedLanguage: LanguageCode;
  speechLocale: 'hi-IN' | 'en-IN' | 'en-US';
  confidence: number;
  isQuestion: boolean;
  intent:
    | 'voice_mod_switch'
    | 'translation'
    | 'command'
    | 'knowledge_query'
    | 'conversational';
  translationIntent: TranslationIntentResult;
  suggestedVoiceMod?: VoiceModProfile;
  reasoningSummary: string;
}

const HINGLISH_PHRASE_NORMALIZATIONS: Array<[RegExp, string]> = [
  [/\bkya haal hai\b/gi, 'kya haal hai (how are you)'],
  [/\bsamjhao\b/gi, 'samjhao (explain)'],
  [/\bbatao\b/gi, 'batao (tell me)'],
  [/\bmad[ae]d karo\b/gi, 'madad karo (help me)'],
  [/\bshukriya\b/gi, 'shukriya (thank you)'],
  [/\bdhanyawad\b/gi, 'dhanyawad (thank you)'],
];

export function analyzeVoiceNlp(
  transcript: string,
  activeModId?: VoiceModId
): VoiceNlpAnalysis {
  const norm = normalizeBilingualVoiceInput(transcript, activeModId);
  const cleanedText = norm.normalizedText;
  const langResult = detectLanguage(cleanedText);
  const modSwitch = detectVoiceModSwitchCommand(cleanedText);
  const translation = norm.translationIntent;

  let normalizedHinglishPreview = cleanedText;
  for (const [pattern, replacement] of HINGLISH_PHRASE_NORMALIZATIONS) {
    normalizedHinglishPreview = normalizedHinglishPreview.replace(pattern, replacement);
  }

  const isQuestion =
    /[?？]$/.test(cleanedText) ||
    /^(what|why|how|when|where|who|which|can|could|explain|tell me|kya|kaise|kyon|kab|kahan|kaun|batao|samjhao)\b/i.test(
      cleanedText
    );

  const speechLocale = norm.preferredSpeechLocale;

  let intent: VoiceNlpAnalysis['intent'] = 'conversational';
  let reasoningSummary = `Detected ${langResult.language.toUpperCase()} speech (${speechLocale}).`;

  if (modSwitch.matched && modSwitch.voiceMod) {
    intent = 'voice_mod_switch';
    reasoningSummary = `Voice personality switch requested -> ${modSwitch.voiceMod.name}.`;
  } else if (translation.isTranslationRequest) {
    intent = 'translation';
    reasoningSummary = `Translation request detected -> target ${translation.targetLanguage ?? 'bilingual'}.`;
  } else if (
    /\b(open|search|remind|new chat|stop|ruko|band karo|faster|slower)\b/i.test(cleanedText)
  ) {
    intent = 'command';
    reasoningSummary = `Executable voice command detected in ${langResult.language.toUpperCase()}.`;
  } else if (isQuestion) {
    intent = 'knowledge_query';
    reasoningSummary = `Direct ${langResult.language.toUpperCase()} question routed to intelligent response engine.`;
  }

  return {
    cleanedText,
    normalizedHinglishPreview,
    detectedLanguage: langResult.language,
    speechLocale,
    confidence: langResult.confidence,
    isQuestion,
    intent,
    translationIntent: translation,
    suggestedVoiceMod: modSwitch.voiceMod,
    reasoningSummary,
  };
}

export function buildVoiceModSystemInstruction(
  modId?: VoiceModId,
  nlp?: VoiceNlpAnalysis
): string {
  return buildVoiceModPromptDirective({
    voiceMod: modId,
    detectedLanguage: nlp?.detectedLanguage ?? 'english',
    translationIntent: nlp?.translationIntent,
    isVoiceTurn: true,
  });
}
