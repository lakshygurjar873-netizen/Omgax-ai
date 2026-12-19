import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLanguage } from './languageDetector';
import { buildSmartFollowUps } from './followUpEngine';
import {
  buildUnifiedLocalFallbackResponse,
  classifySituationalQueryMode,
  planUnifiedOrchestration,
} from './unifiedOrchestrator';
import { DEFAULT_VOICE_PREFERENCES, parseVoiceCommand } from './voiceEngine';
import {
  getSpeechRecognitionLocale,
  getTtsSpeechLocale,
  inspectBrowserVoiceDiversity,
  selectBestSpeechSynthesisVoice,
} from './voiceHud';
import {
  ALL_VOICE_PRESETS,
  VOICE_MODS,
  buildDeterministicTranslationReply,
  buildVoiceModPromptDirective,
  detectTranslationIntent,
  detectVoiceModSwitchCommand,
  getVoiceModByVoicePreset,
  getVoiceModProfile,
  getVoiceModSampleText,
  normalizeBilingualVoiceInput,
} from './voiceNlpEngine';

test('10 distinct Voice Modes are defined with unique IDs, unique voice presets, speed/pitch, and Hindi titles', () => {
  assert.equal(VOICE_MODS.length, 10);
  const ids = new Set(VOICE_MODS.map((m) => m.id));
  assert.equal(ids.size, 10);

  const uniqueVoices = new Set(VOICE_MODS.map((m) => m.voice));
  assert.equal(uniqueVoices.size, 10);

  const femaleCount = VOICE_MODS.filter((m) => m.voiceGender === 'female').length;
  const maleCount = VOICE_MODS.filter((m) => m.voiceGender === 'male').length;
  assert.ok(femaleCount >= 4 && maleCount >= 4);

  for (const mod of VOICE_MODS) {
    assert.ok(mod.name.length >= 4);
    assert.ok(mod.hindiName.length >= 3);
    assert.ok(mod.samplePreviewText.length >= 12);
    assert.ok(getVoiceModSampleText(mod.id, 'english').length >= 12);
    assert.ok(getVoiceModSampleText(mod.id, 'hindi').length >= 12);
    assert.ok(getVoiceModSampleText(mod.id, 'hinglish').length >= 12);
    assert.ok(ALL_VOICE_PRESETS.includes(mod.voice));
    assert.ok(mod.speed >= 0.75 && mod.speed <= 1.5);
    assert.ok(mod.pitch >= 0.55 && mod.pitch <= 1.45);
    assert.ok(['hi-IN', 'en-IN', 'en-US'].includes(mod.preferredLocale));
    assert.equal(getVoiceModProfile(mod.id).id, mod.id);
    assert.equal(getVoiceModByVoicePreset(mod.voice).id, mod.id);
  }
  assert.equal(getVoiceModProfile(null).id, 'natural_assistant');
  assert.equal(DEFAULT_VOICE_PREFERENCES.voiceMod, 'natural_assistant');
  assert.equal(DEFAULT_VOICE_PREFERENCES.voice, 'Zephyr');
  assert.equal(DEFAULT_VOICE_PREFERENCES.pitch, 1.0);
});

test('Spoken Voice Mod switching works across English, Hinglish, Hindi Devanagari, personality names, and slot numbers', () => {
  const m1 = detectVoiceModSwitchCommand('Translator mode lagao');
  assert.equal(m1.matched, true);
  assert.equal(m1.voiceMod?.id, 'translator_bridge');

  const m2 = detectVoiceModSwitchCommand('Switch to news anchor voice mode');
  assert.equal(m2.matched, true);
  assert.equal(m2.voiceMod?.id, 'news_anchor');

  const m3 = detectVoiceModSwitchCommand('हिंदी साथी मोड चालू करो');
  assert.equal(m3.matched, true);
  assert.equal(m3.voiceMod?.id, 'hindi_saathi');

  const m4 = detectVoiceModSwitchCommand('Activate voice mod 7');
  assert.equal(m4.matched, true);
  assert.equal(m4.voiceMod?.id, 'executive_brief');

  const m5 = detectVoiceModSwitchCommand('Deep voice lagao');
  assert.equal(m5.matched, true);
  assert.equal(m5.voiceMod?.id, 'coder_architect');

  const m6 = detectVoiceModSwitchCommand('Use Friendly voice');
  assert.equal(m6.matched, true);
  assert.equal(m6.voiceMod?.id, 'hinglish_buddy');

  const m7 = detectVoiceModSwitchCommand('Soft voice chalu karo');
  assert.equal(m7.matched, true);
  assert.equal(m7.voiceMod?.id, 'focus_whisper');

  const m8 = detectVoiceModSwitchCommand('Switch to Professional voice');
  assert.equal(m8.matched, true);
  assert.equal(m8.voiceMod?.id, 'executive_brief');

  const cmd = parseVoiceCommand('Hinglish buddy mode lagao');
  assert.equal(cmd.command, 'switch_voice_mod');
  assert.equal(cmd.voiceMod, 'hinglish_buddy');

  const devStop = parseVoiceCommand('रुको');
  assert.equal(devStop.command, 'stop_speaking');
});

test('Bilingual Hindi / Hinglish / English NLP and translation intent routing works cleanly', () => {
  const hinglishLang = detectLanguage('Bhai anuvaad bhasha badlo aur samjhao');
  assert.equal(hinglishLang.language, 'hinglish');

  const t1 = detectTranslationIntent('Translate to Hindi: How are you?');
  assert.equal(t1.isTranslationRequest, true);
  assert.equal(t1.targetLanguage, 'hindi');
  assert.equal(t1.sourceText, 'How are you?');

  const t2 = detectTranslationIntent('Is sentence ko English mein translate karo: मुझे आपकी मदद चाहिए');
  assert.equal(t2.isTranslationRequest, true);
  assert.equal(t2.targetLanguage, 'english');

  const norm = normalizeBilingualVoiceInput('omega x hinglis translation karo: thank you', 'natural_assistant');
  assert.ok(norm.normalizedText.includes('OMEGAX'));
  assert.ok(norm.normalizedText.includes('Hinglish'));

  // Translator bridge mode treats standalone phrases as translation automatically
  const bridge = normalizeBilingualVoiceInput('Good morning', 'translator_bridge');
  assert.equal(bridge.translationIntent.isTranslationRequest, true);
  assert.equal(bridge.translationIntent.targetLanguage, 'hindi');

  const detReply = buildDeterministicTranslationReply({
    sourceText: 'How are you?',
    targetLanguage: 'hindi',
  });
  assert.ok(detReply.replyText.includes('आप कैसे हैं'));

  // Translation prompts skip unnecessary live web search in unified orchestrator
  const plan = planUnifiedOrchestration({ query: 'Translate to Hindi: Good morning' });
  assert.equal(plan.needsLiveResearch, false);

  const mode = classifySituationalQueryMode({
    query: 'Translate to Hindi: Good morning',
    category: 'general_conversation',
  });
  assert.equal(mode.shouldUseSearchEngine, false);
  assert.equal(mode.shouldFetchWebContext, false);

  const fallbackOut = buildUnifiedLocalFallbackResponse({
    query: 'Translate to Hindi: How are you?',
    language: detectLanguage('How are you?'),
    memories: [],
    plan,
  });
  assert.ok(fallbackOut.text.includes('आप कैसे हैं'));

  const followUps = buildSmartFollowUps({
    query: 'Translate to Hindi: How are you?',
    responseText: fallbackOut.text,
    category: 'general_conversation',
    language: 'hinglish',
  });
  assert.equal(followUps.length, 3);
  assert.ok(followUps.some((q) => q.toLowerCase().includes('hinglish')));
});

test('Voice HUD locale routing, directive generation, diversity inspection, and browser TTS voice matching handle all 10 modes', () => {
  assert.equal(getSpeechRecognitionLocale('auto', undefined, 'hindi_saathi'), 'hi-IN');
  assert.equal(getSpeechRecognitionLocale('auto', undefined, 'coder_architect'), 'en-US');
  assert.equal(getTtsSpeechLocale('auto', 'hinglish', 'natural_assistant'), 'hi-IN');
  assert.equal(getTtsSpeechLocale('auto', 'english', 'coder_architect'), 'en-US');

  const directive = buildVoiceModPromptDirective({
    voiceMod: 'translator_bridge',
    detectedLanguage: 'hinglish',
    translationIntent: detectTranslationIntent('Translate to Hindi: thank you'),
    isVoiceTurn: true,
  });
  assert.ok(directive.includes('Live Translator'));
  assert.ok(directive.includes('Bi-Directional Translation Active'));

  const voicesPool = [
    { lang: 'hi-IN', name: 'Google हिन्दी' },
    { lang: 'hi-IN', name: 'Microsoft Swara Natural - Hindi (India)' },
    { lang: 'hi-IN', name: 'Microsoft Madhur Natural - Hindi (India)' },
  ];
  const picked1 = selectBestSpeechSynthesisVoice(voicesPool, 'hi-IN', 'natural_assistant');
  const picked2 = selectBestSpeechSynthesisVoice(voicesPool, 'hi-IN', 'hindi_saathi');
  assert.ok(picked1 !== undefined);
  assert.ok(picked2 !== undefined);
  assert.ok(picked1?.name !== picked2?.name);

  const lowDiv = inspectBrowserVoiceDiversity([{ lang: 'en-US', name: 'Only Voice' }], 'en-US');
  assert.equal(lowDiv.limitedOsVoices, true);
  assert.equal(lowDiv.distinctVoiceNames.length, 1);
  assert.ok(lowDiv.summary.length > 10);
});
