import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGoogleHomeUrl,
  buildPerplexitySearchUrl,
  planExternalServiceRouting,
} from './externalSearchEngines';
import { detectLanguage } from './languageDetector';
import {
  buildVerifiedPersonalMemoryReply,
  retrieveRelevantMemories,
} from './memoryEngine';
import { parsePublicFeedXml } from './publicWebPolicy';
import {
  CACHE_SCHEMA_VERSION,
  ResponseCache,
  runLocalDeterministicEngine,
} from './routerResilience';
import { evaluateSafeArithmetic, extractArithmeticExpressions } from './selfCheck';
import { classifyTask } from './taskRouter';
import { MemoryItem } from './types';
import {
  classifySituationalQueryMode,
  isCreatorQuestion,
} from './unifiedOrchestrator';
import {
  createAdaptiveVadState,
  stepAdaptiveVad,
} from './voiceEngine';
import {
  assembleSpeechRecognitionTranscript,
  classifyMicrophoneError,
  classifySpeechRecognitionError,
  computeWaveformBars,
  getSpeechRecognitionLocale,
  getVoiceHudStateCopy,
  isAndroidOrMobileUserAgent,
  prepareConciseSpeechText,
  resolveVoiceCaptureOutcome,
  selectVoiceCaptureStrategy,
  stripMarkdownForSpeech,
} from './voiceHud';
import {
  buildCanonicalPublicSearchPlan,
  classifyTemporalIntent,
  filterRelevantNewsItems,
  filterRelevantWebResults,
  getConfiguredSearchConnectorsStatus,
} from '../server/liveWebSearch';

test('Intent router classifies all 10 mandatory regression scenarios accurately', () => {
  assert.equal(classifySituationalQueryMode({ query: 'Hi', category: 'general_conversation' }).mode, 'conversational_casual');
  assert.equal(classifySituationalQueryMode({ query: 'Me kon hu?', category: 'general_conversation' }).mode, 'personal_memory');
  assert.equal(classifySituationalQueryMode({ query: 'Tum kya-kya kar sakte ho?', category: 'general_conversation' }).mode, 'assistant_identity');
  assert.equal(classifySituationalQueryMode({ query: 'Tum kon ho?', category: 'general_conversation' }).mode, 'assistant_identity');
  assert.equal(classifySituationalQueryMode({ query: 'Tumhen kisne banaya hai?', category: 'general_conversation' }).mode, 'assistant_identity');

  const pmIntent = classifySituationalQueryMode({
    query: 'Bharat ka vartaman Pradhan Mantri kaun hai?',
    category: 'deep_research',
    knowledgeDomain: 'current_affairs',
    requiredTools: ['web_research'],
  });
  assert.equal(pmIntent.mode, 'web_search_direct');
  assert.equal(pmIntent.shouldFetchWebContext, true);

  const capitalIntent = classifySituationalQueryMode({
    query: 'Bharat ki rajdhani kya hai?',
    category: 'general_conversation',
  });
  assert.equal(capitalIntent.mode, 'gemini_reasoning');
  assert.equal(capitalIntent.shouldFetchWebContext, false);
  assert.equal(capitalIntent.shouldUseSearchEngine, false);

  const tonkIntent = classifySituationalQueryMode({
    query: 'Aaj Rajasthan ke Tonk ki news batao.',
    category: 'deep_research',
    knowledgeDomain: 'current_affairs',
    requiredTools: ['web_research'],
  });
  assert.equal(tonkIntent.mode, 'web_search_direct');

  const mapsIntent = classifySituationalQueryMode({
    query: 'Jaipur se Kota ka Google Maps route do.',
    category: 'general_conversation',
  });
  assert.equal(mapsIntent.mode, 'location_maps');
  assert.equal(mapsIntent.shouldFetchWebContext, false);
});

test('Language detector accurately identifies Hinglish without false positives on English', () => {
  assert.equal(detectLanguage('Tum kon ho?').language, 'hinglish');
  assert.equal(detectLanguage('Me kon hu?').language, 'hinglish');
  assert.equal(detectLanguage('Bharat ki rajdhani kya hai?').language, 'hinglish');
  assert.equal(detectLanguage('Help me explain quantum mechanics').language, 'english');
});

test('Google Maps route extractor handles "Jaipur se Kota ka Google Maps route do." cleanly and suppresses links for chat/identity', () => {
  const routePlan = planExternalServiceRouting({
    query: 'Jaipur se Kota ka Google Maps route do.',
    category: 'general_conversation',
    situationalMode: 'location_maps',
    isMediaGeneration: false,
    isNewsQuery: false,
  });
  assert.equal(routePlan.intentCategory, 'location_navigation');
  assert.ok(routePlan.links.length > 0);
  const dirsLink = routePlan.links[0];
  assert.ok(dirsLink.url.includes('google.com/maps/dir/'));
  assert.ok(dirsLink.url.includes('Jaipur'));
  assert.ok(dirsLink.url.includes('Kota'));

  const identityPlan = planExternalServiceRouting({
    query: 'Tum kon ho?',
    category: 'general_conversation',
    situationalMode: 'assistant_identity',
    isMediaGeneration: false,
    isNewsQuery: false,
  });
  assert.equal(identityPlan.intentCategory, 'direct_ai');
  assert.equal(identityPlan.links.length, 0);
});

test('Memory integrity excludes system seed memories and never hallucinates reminders or personal profile', () => {
  const now = '2026-12-09T00:00:00Z';
  const seedMemories: MemoryItem[] = [
    {
      id: 'mem-pref-lang',
      category: 'preference',
      layer: 'long_term',
      title: 'Bilingual Communication Style',
      content: 'Reply warmly in Hindi, Hinglish, or English matching the user.',
      tags: ['language', 'hindi', 'hinglish'],
      importance: 5,
      approved: true,
      isSystemSeed: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem-dec-android',
      category: 'decision',
      layer: 'project',
      title: 'Kotlin Compose Persistence',
      content: 'Use Room + DataStore + encrypted SQLite.',
      tags: ['android', 'kotlin'],
      importance: 5,
      approved: true,
      isSystemSeed: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem-task-deploy',
      category: 'ongoing_task',
      layer: 'short_term',
      title: 'Deploy OMEGAX rules',
      content: 'Verify OMEGAX safety pipeline before deploy.',
      tags: ['deploy'],
      importance: 4,
      approved: true,
      isSystemSeed: true,
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const retrieved = retrieveRelevantMemories('Me kon hu?', seedMemories, {
    excludeSystemSeeds: true,
    skipAutoIncludeCorePrefs: true,
  });
  assert.equal(retrieved.length, 0);

  const reply = buildVerifiedPersonalMemoryReply({
    query: 'Me kon hu?',
    language: detectLanguage('Me kon hu?'),
    memories: seedMemories,
    memoryEnabled: true,
  });
  assert.ok(!reply.text.includes('Kotlin Compose'));
  assert.ok(!reply.text.includes('Deploy OMEGAX'));
  assert.ok(!reply.text.includes('Beyond Intelligence'));

  const localRes = runLocalDeterministicEngine({
    query: 'Tumhen kisne banaya hai?',
    language: detectLanguage('Tumhen kisne banaya hai?'),
    memories: seedMemories,
  });
  assert.ok(!localRes.text.includes('Beyond Intelligence'));
  assert.ok(!localRes.text.includes('super intelligence'));
});

test('Cache validation keys by intent/language/sourceContext and rejects stale v1 or irrelevant entries', () => {
  const cache = new ResponseCache(24 * 60 * 60 * 1000);
  cache.importEntries([
    {
      key: 'legacy::me kon hu',
      modelUsed: 'gemini-3.5-flash',
      output: {
        text: 'Aapka active project Kotlin Compose Persistence hai aur Deploy OMEGAX rules reminder pending hai.',
        inputTokens: 5,
        outputTokens: 20,
      },
      expiresAt: Date.now() + 600_000,
    },
    {
      key: 'v2::web_search_direct::hinglish::public_web:web_search::none::bharat ka vartaman pradhan mantri kaun hai',
      schemaVersion: CACHE_SCHEMA_VERSION,
      intentMode: 'web_search_direct',
      language: 'hinglish',
      sourceContext: 'public_web:web_search',
      normalizedQuery: 'bharat ka vartaman pradhan mantri kaun hai',
      memoryDigest: 'none',
      isTimeSensitive: true,
      modelUsed: 'local-deterministic',
      output: {
        text: 'Verified PM result',
        inputTokens: 10,
        outputTokens: 10,
        sources: [{ title: 'Find your phone - Google Account', url: 'https://myaccount.google.com/intro/find-your-phone' }],
      },
      createdAtMs: Date.now(),
      expiresAt: Date.now() + 600_000,
    },
  ]);

  assert.equal(
    cache.findMatch('Me kon hu?', 'none', true, {
      intentMode: 'personal_memory',
      language: 'hinglish',
      sourceContext: 'ai_direct:direct_ai',
    }),
    null
  );

  assert.equal(
    cache.findMatch('Bharat ka vartaman Pradhan Mantri kaun hai?', 'none', true, {
      intentMode: 'web_search_direct',
      language: 'hinglish',
      sourceContext: 'public_web:web_search',
    }),
    null
  );
});

test('Search relevance rejects junk links, foreign-policy off-topic articles, and non-Tonk headlines', () => {
  const pmPlan = buildCanonicalPublicSearchPlan('Bharat ka vartaman Pradhan Mantri kaun hai?');
  assert.equal(pmPlan.isIndianPmQuery, true);
  assert.ok(pmPlan.officialUrls.includes('https://www.pmindia.gov.in/en/'));
  assert.equal(classifyTemporalIntent('Bharat ka vartaman Pradhan Mantri kaun hai?'), 'current_news');

  const filteredPm = filterRelevantWebResults(
    [
      {
        title: 'Find your phone - Google Account',
        snippet: 'Lost your phone? Try recovery steps.',
        url: 'https://myaccount.google.com/intro/find-your-phone',
      },
      {
        title: 'India and Italy bilateral ties advance after diplomatic talks',
        snippet: 'Delegations discussed ambassadorial cooperation and trade tariffs.',
        url: 'https://example.org/foreign-policy',
      },
      {
        title: 'Prime Minister of India - Official Portal',
        snippet: 'Narendra Modi is the incumbent Prime Minister of India.',
        url: 'https://www.pmindia.gov.in/en/',
      },
    ],
    'Bharat ka vartaman Pradhan Mantri kaun hai?'
  );
  assert.equal(filteredPm.length, 1);
  assert.equal(filteredPm[0].url, 'https://www.pmindia.gov.in/en/');

  const filteredTonk = filterRelevantNewsItems(
    [
      {
        title: 'Jaipur metro phase 2 approved by cabinet',
        source: 'Example News',
        url: 'https://example.org/jaipur',
        pubDate: 'Wed, 09 Dec 2026 08:00:00 GMT',
        freshness: 'today',
      },
      {
        title: 'Tonk district collector inspects Banas river bridge repair',
        source: 'Rajasthan Patrika',
        url: 'https://example.org/tonk',
        pubDate: 'Wed, 09 Dec 2026 08:30:00 GMT',
        freshness: 'today',
      },
    ],
    'Aaj Rajasthan ke Tonk ki news batao.'
  );
  assert.equal(filteredTonk.length, 1);
  assert.ok(filteredTonk[0].title.includes('Tonk'));

  const feedXml = `<?xml version="1.0"?><rss><channel>
    <item><title>Latest Rajasthan sports meet in Udaipur</title><link>https://example.org/1</link><pubDate>Wed, 09 Dec 2026 08:00:00 GMT</pubDate></item>
    <item><title>टोंक में प्रशासनिक समीक्षा बैठक आयोजित</title><link>https://example.org/2</link><pubDate>Wed, 09 Dec 2026 08:00:00 GMT</pubDate></item>
  </channel></rss>`;
  const parsedTonk = parsePublicFeedXml(feedXml, 'Google News', ['aaj', 'rajasthan', 'tonk', 'news']);
  assert.equal(parsedTonk.length, 1);
  assert.ok(parsedTonk[0].title.includes('टोंक'));
});

test('Voice HUD helpers produce valid waveform bars, locales, copy, and TTS-clean text', () => {
  assert.equal(getSpeechRecognitionLocale('hindi'), 'hi-IN');
  assert.equal(getSpeechRecognitionLocale('hinglish'), 'hi-IN');
  assert.equal(getSpeechRecognitionLocale('english'), 'en-US');

  const bars = computeWaveformBars({
    samples: null,
    barCount: 32,
    state: 'speaking',
    phaseRad: 1.2,
    reducedMotion: false,
  });
  assert.equal(bars.length, 32);
  assert.ok(bars.every((b) => b >= 0.08 && b <= 1.0));

  const reduced = computeWaveformBars({
    samples: null,
    barCount: 24,
    state: 'listening',
    phaseRad: 0,
    reducedMotion: true,
  });
  assert.equal(reduced.length, 24);

  const spoken = stripMarkdownForSpeech(
    '*Key-Free Public Search Answer (Google News · Zero LLM Quota Used)*\n### Answer\nSee [PM India](https://www.pmindia.gov.in/en/) **today**. [Read Source](https://example.org)\n*Freshness Check: checked today*'
  );
  assert.ok(!spoken.includes('https://'));
  assert.ok(!spoken.includes('###'));
  assert.ok(!spoken.includes('Key-Free Public Search Answer'));
  assert.ok(!spoken.includes('Freshness Check'));
  assert.ok(spoken.includes('Answer'));
  const hindiSpoken = stripMarkdownForSpeech(
    '*सार्वजनिक वेब उत्तर (Google News RSS · लाइव रीड)*\nआज जयपुर में मौसम साफ रहेगा।'
  );
  assert.ok(!hindiSpoken.includes('सार्वजनिक वेब उत्तर'));
  assert.ok(hindiSpoken.includes('जयपुर'));
  assert.ok(getVoiceHudStateCopy('listening', 'hindi').headline.includes('सुन'));
});

test('Adaptive VAD ignores transient clicks, calibrates ambient noise, detects speech, and stops after silence', () => {
  let vad = createAdaptiveVadState(1000);
  const quietRoom = new Float32Array(128).fill(0.004);
  for (let i = 0; i < 6; i += 1) {
    vad = stepAdaptiveVad(vad, quietRoom, 1000 + i * 30, 1400).nextState;
  }
  assert.equal(vad.hasHeardSpeech, false);

  // Single transient click frame must NOT permanently lock hasHeardSpeech=true
  const clickSpike = new Float32Array(128).fill(0.03);
  const clickRes = stepAdaptiveVad(vad, clickSpike, 1200, 1400);
  assert.equal(clickRes.nextState.hasHeardSpeech, false);
  vad = stepAdaptiveVad(clickRes.nextState, quietRoom, 1230, 1400).nextState;
  assert.equal(vad.consecutiveSpeechFrames, 0);

  // Sustained speech (3+ frames) sets hasHeardSpeech=true
  const speechSignal = new Float32Array(128).fill(0.045);
  for (let i = 0; i < 4; i += 1) {
    vad = stepAdaptiveVad(vad, speechSignal, 1300 + i * 40, 1400).nextState;
  }
  assert.equal(vad.hasHeardSpeech, true);

  // Short pause (400ms) does not auto-stop yet; 1500ms pause does
  const shortPause = stepAdaptiveVad(vad, quietRoom, vad.lastSpeechAtMs + 400, 1400);
  assert.equal(shortPause.shouldAutoStop, false);
  const endPause = stepAdaptiveVad(vad, quietRoom, vad.lastSpeechAtMs + 1500, 1400);
  assert.equal(endPause.shouldAutoStop, true);
});

test('Voice capture strategy prevents Android Chrome dual-mic contention and resolves errors vs silence safely', () => {
  const androidUa = isAndroidOrMobileUserAgent(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36'
  );
  assert.equal(androidUa.isAndroid, true);
  assert.equal(androidUa.isMobile, true);
  assert.equal(
    selectVoiceCaptureStrategy({
      hasMediaDevices: true,
      hasMediaRecorder: true,
      hasSpeechRecognition: true,
      ...androidUa,
    }),
    'speech_recognition_primary'
  );

  assert.equal(
    selectVoiceCaptureStrategy({
      hasMediaDevices: true,
      hasMediaRecorder: true,
      hasSpeechRecognition: true,
      isAndroid: false,
      isMobile: false,
    }),
    'hybrid'
  );

  // Android Chrome cumulative final segments are deduplicated cleanly
  const assembled = assembleSpeechRecognitionTranscript(
    [
      { isFinal: true, 0: { transcript: 'Aaj' } },
      { isFinal: true, 0: { transcript: 'Aaj Jaipur ka mausam' } },
      { isFinal: false, 0: { transcript: 'batao' } },
    ],
    true
  );
  assert.equal(assembled.finalText, 'Aaj Jaipur ka mausam');
  assert.equal(assembled.combined, 'Aaj Jaipur ka mausam batao');

  // Auto locale adapts to session Hindi/Hinglish history
  assert.equal(getSpeechRecognitionLocale('auto', 'hindi'), 'hi-IN');
  assert.equal(getSpeechRecognitionLocale('auto', 'english'), 'en-IN');

  // Never show error when speech was recognized even if a companion channel errored
  const withSpeech = resolveVoiceCaptureOutcome({
    speechRecognitionText: 'Bharat ke PM kaun hain',
    serverTranscript: '',
    serverError: 'Temporary HTTP 429',
    hasHeardSpeech: true,
    isHandsFree: true,
  });
  assert.equal(withSpeech.action, 'submit');

  // Temporary silence produces recoverable silence status, never a hard failure
  const silenceOnly = resolveVoiceCaptureOutcome({
    speechRecognitionText: '',
    serverTranscript: '',
    speechRecognitionError: classifySpeechRecognitionError('no-speech'),
    hasHeardSpeech: false,
    isHandsFree: true,
  });
  assert.equal(silenceOnly.action, 'silence');
  assert.equal(silenceOnly.autoResume, true);

  // Explicit mic denial surfaces clear actionable guidance
  const denied = classifyMicrophoneError(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }));
  assert.equal(denied.permissionDenied, true);
  assert.ok(denied.message.toLowerCase().includes('permission'));
});

test('Spoken live-information Hindi/Hinglish voice questions route to live internet while ordinary turns skip search', () => {
  assert.equal(
    classifySituationalQueryMode({ query: 'Aaj Jaipur ka mausam kaisa hai', category: 'general_conversation' }).mode,
    'web_search_direct'
  );
  assert.equal(
    classifySituationalQueryMode({ query: 'Gold ka aaj ka rate kya hai', category: 'general_conversation' }).mode,
    'web_search_direct'
  );
  assert.equal(
    classifySituationalQueryMode({ query: 'Aaj Tonk ki taaja khabar batao', category: 'general_conversation' }).mode,
    'web_search_direct'
  );
  assert.equal(
    classifySituationalQueryMode({ query: 'Hi', category: 'general_conversation' }).shouldUseSearchEngine,
    false
  );
  assert.equal(
    classifySituationalQueryMode({ query: 'Tum kon ho?', category: 'general_conversation' }).shouldUseSearchEngine,
    false
  );
});

test('Spoken simple mathematics ("15 plus 27", "25 times 4", "100 divided by 5") evaluates locally without triggering search', () => {
  for (const query of ['What is 15 plus 27?', 'What is 25 times 4?', '100 divided by 5', '45 minus 12']) {
    const cls = classifyTask(query);
    assert.equal(cls.category, 'mathematics', `Expected mathematics category for "${query}"`);
    const mode = classifySituationalQueryMode({ query, category: cls.category });
    assert.equal(mode.mode, 'mathematics_local');
    assert.equal(mode.shouldUseSearchEngine, false);
    assert.equal(mode.shouldFetchWebContext, false);
  }
  assert.equal(evaluateSafeArithmetic('15 plus 27'), 42);
  assert.equal(evaluateSafeArithmetic('25 times 4'), 100);
  assert.equal(extractArithmeticExpressions('What is 100 divided by 5?')[0]?.expected, 20);
});

test('prepareConciseSpeechText bounds oversized research replies cleanly at sentence boundaries for fast low-memory TTS', () => {
  const verboseReport = [
    '*Key-Free Public Search Answer (verified)*',
    '### Public HTML Report — Bharat ke Pradhan Mantri',
    'Narendra Modi is the incumbent Prime Minister of India.',
    'He has served in office following the 2024 general election results.',
    'Additional background bulletin: Parliament session updates covered economic reforms, infrastructure projects, digital public goods, and rural connectivity across states.',
    'Supplementary headline 3: Press Information Bureau published multiple ministerial notices regarding national highways, rail electrification, and renewable solar capacity targets for upcoming fiscal quarters across eastern and western corridors.',
    'Sources checked: PIB India, BBC News.',
    '[Read Source](https://www.pib.gov.in)',
  ].join('\n\n');

  const spoken = prepareConciseSpeechText(verboseReport, 480);
  assert.ok(spoken.length <= 480);
  assert.ok(spoken.includes('Narendra Modi is the incumbent Prime Minister of India.'));
  assert.ok(!spoken.includes('https://'));
  assert.ok(!spoken.includes('Sources checked'));
  assert.ok(!spoken.includes('Public HTML Report'));
});

test('Google home (https://www.google.com) and Perplexity AI (https://www.perplexity.ai) connect via direct keyless URLs', () => {
  assert.equal(buildGoogleHomeUrl(), 'https://www.google.com');
  assert.equal(buildPerplexitySearchUrl(), 'https://www.perplexity.ai/');
  assert.equal(
    buildPerplexitySearchUrl('India quantum computing'),
    'https://www.perplexity.ai/search?q=India%20quantum%20computing'
  );

  const perplexityPlan = planExternalServiceRouting({
    query: 'Search on perplexity.ai for India renewable energy 2026',
  });
  assert.equal(perplexityPlan.intentCategory, 'web_research');
  assert.ok(perplexityPlan.selectedServices.includes('perplexity_search'));
  assert.ok(perplexityPlan.links.some((l) => l.url.startsWith('https://www.perplexity.ai/search?q=')));

  const status = getConfiguredSearchConnectorsStatus();
  assert.equal(status.googleSearchUrl, true);
  assert.equal(status.perplexityUrl, true);
  assert.equal(status.zeroApiKeyPolicy, true);
});

test('Creator questions across Hinglish, Hindi, and English trigger creator attribution to Lakshya', () => {
  const variants = [
    'thumhe kisne bnaya he',
    'Tumhe kisne banaya hai?',
    'Who created you?',
    'Who built OMEGAX?',
    'मुझे बताओ तुम्हें किसने बनाया है?',
  ];
  for (const q of variants) {
    assert.equal(isCreatorQuestion(q), true, `Expected creator question match for "${q}"`);
    const mode = classifySituationalQueryMode({ query: q, category: 'general_conversation' });
    assert.equal(mode.mode, 'assistant_identity');
    assert.equal(mode.shouldUseSearchEngine, false);
    const localOut = runLocalDeterministicEngine({
      query: q,
      language: detectLanguage(q),
      memories: [],
    });
    assert.ok(
      localOut.text.includes('Lakshya'),
      `Expected Lakshya creator attribution in deterministic reply for "${q}", got: ${localOut.text}`
    );
  }
});


