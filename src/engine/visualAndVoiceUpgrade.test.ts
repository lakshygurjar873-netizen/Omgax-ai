import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeVisualNeed,
  extractVisualChartsFromText,
  selectRelevantVisuals,
} from './visualIntelligence';
import {
  detectVoiceExpressionProfile,
  formatTextForNaturalSpeech,
  splitTextIntoSpeechChunks,
} from './voiceSpeechFormatter';
import {
  assembleSpeechRecognitionTranscript,
  classifyMicrophoneError,
  classifySpeechRecognitionError,
  prepareNaturalSpeechChunks,
  selectVoiceCaptureStrategy,
} from './voiceHud';
import { VOICE_MODS } from './voiceNlpEngine';
import { ImageSearchResult } from './types';

test('Visual Intelligence: 20+ diverse queries accurately enable visuals where helpful and keep casual/math/identity turns clean', () => {
  const cases: Array<{
    query: string;
    expectedVisual: boolean;
    expectedCategory?: string;
    expectedChart?: boolean;
  }> = [
    // Visual-beneficial categories (13 queries)
    { query: 'Explain neural network architecture in modern AI technology', expectedVisual: true, expectedCategory: 'ai_tech' },
    { query: 'How does transformer attention work in large language models?', expectedVisual: true, expectedCategory: 'ai_tech' },
    { query: 'Give me modern SaaS website design and landing page inspiration', expectedVisual: true, expectedCategory: 'design_ui' },
    { query: 'Show clean ecommerce dashboard UI design patterns', expectedVisual: true, expectedCategory: 'design_ui' },
    { query: 'Run data analysis comparing AI inference benchmarks and latency', expectedVisual: true, expectedCategory: 'data_chart', expectedChart: true },
    { query: 'Compare annual revenue growth rate chart across Q1 to Q4', expectedVisual: true, expectedCategory: 'data_chart', expectedChart: true },
    { query: 'Explain how photosynthesis works inside plant cells', expectedVisual: true, expectedCategory: 'science' },
    { query: 'Describe the structure of DNA double helix and black hole event horizon', expectedVisual: true, expectedCategory: 'science' },
    { query: 'Tell me the history of Taj Mahal and Red Fort architecture', expectedVisual: true, expectedCategory: 'historical_place' },
    { query: 'When was Machu Picchu built and why is Angkor Wat famous?', expectedVisual: true, expectedCategory: 'historical_place' },
    { query: 'Compare NVIDIA RTX 4090 and Apple MacBook M4 hardware design', expectedVisual: true, expectedCategory: 'product' },
    { query: 'Tell me fascinating facts about Mount Everest and Amazon rainforest', expectedVisual: true, expectedCategory: 'geography' },
    { query: 'Explain microservices architecture and RAG pipeline architecture', expectedVisual: true, expectedCategory: 'architecture_diagram' },

    // Non-visual conversational / math / identity / debug queries (9 queries)
    { query: 'Hi, kaise ho aaj?', expectedVisual: false },
    { query: 'Good morning! Thanks for helping earlier.', expectedVisual: false },
    { query: 'Who made you? Tumhe kisne banaya hai?', expectedVisual: false },
    { query: '245 * 18 + 120', expectedVisual: false },
    { query: 'Calculate 15% of 4800', expectedVisual: false },
    { query: 'Translate "Good luck for your exam" to Hindi', expectedVisual: false },
    { query: 'I feel stressed and anxious about work today', expectedVisual: false },
    { query: 'Fix this TypeScript syntax error in my async loop', expectedVisual: false },
    { query: 'Kitne baje hain?', expectedVisual: false },
  ];

  assert.ok(cases.length >= 20, 'Must test at least 20 diverse questions');

  for (const c of cases) {
    const plan = analyzeVisualNeed({ query: c.query });
    assert.equal(plan.shouldAttachVisuals, c.expectedVisual, `Visual trigger mismatch for: ${c.query}`);
    if (c.expectedCategory) {
      assert.equal(plan.visualCategory, c.expectedCategory, `Category mismatch for: ${c.query}`);
    }
    if (c.expectedChart) {
      assert.equal(plan.shouldGenerateChart, true, `Expected chart trigger for: ${c.query}`);
    }
  }
});

test('Visual Intelligence: filters watermarked stock, tiny icons, duplicates, and irrelevant titles while keeping top 1-4 relevant visuals', () => {
  const candidates: ImageSearchResult[] = [
    {
      title: 'Watermarked Getty Photo of Neural Network',
      imageUrl: 'https://media.gettyimages.com/photos/neural-network-123.jpg',
      thumbnailUrl: 'https://media.gettyimages.com/photos/neural-network-123.jpg',
      pageUrl: 'https://www.gettyimages.com/detail/123',
      source: 'Getty Images',
      width: 1200,
      height: 800,
    },
    {
      title: 'Tiny Favicon Neural Network',
      imageUrl: 'https://example.com/favicon.svg',
      thumbnailUrl: 'https://example.com/favicon.svg',
      pageUrl: 'https://example.com',
      source: 'Example',
      width: 64,
      height: 64,
    },
    {
      title: 'Cat Sleeping on Sofa (Unrelated)',
      imageUrl: 'https://cdn.example.com/cat.jpg',
      thumbnailUrl: 'https://cdn.example.com/cat.jpg',
      pageUrl: 'https://example.com/cat',
      source: 'Random Blog',
      width: 1000,
      height: 700,
    },
    {
      title: 'Artificial Neural Network Layer Diagram',
      imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/e/e4/Artificial_neural_network.png',
      thumbnailUrl: 'https://upload.wikimedia.org/wikipedia/commons/e/e4/Artificial_neural_network.png',
      pageUrl: 'https://en.wikipedia.org/wiki/Artificial_neural_network',
      source: 'Wikipedia Commons',
      width: 900,
      height: 560,
    },
    {
      title: 'Artificial Neural Network Layer Diagram Duplicate',
      imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/e/e4/Artificial_neural_network.png?w=600',
      thumbnailUrl: 'https://upload.wikimedia.org/wikipedia/commons/e/e4/Artificial_neural_network.png?w=600',
      pageUrl: 'https://en.wikipedia.org/wiki/Artificial_neural_network',
      source: 'Wikipedia Commons',
      width: 600,
      height: 400,
    },
    {
      title: 'Transformer Attention Architecture AI Diagram',
      imageUrl: 'https://arxiv.org/html/transformer-architecture-diagram.png',
      thumbnailUrl: 'https://arxiv.org/html/transformer-architecture-diagram.png',
      pageUrl: 'https://arxiv.org/abs/1706.03762',
      source: 'arXiv Research',
      width: 1024,
      height: 640,
    },
  ];

  const selected = selectRelevantVisuals({
    query: 'Explain neural network architecture diagram',
    visualCategory: 'ai_tech',
    candidates,
    maxImages: 3,
  });

  assert.equal(selected.length, 2);
  assert.ok(selected.every((item) => item.originType === 'web_search'));
  assert.ok(selected[0].title.includes('Neural Network'));

  // Regression guard: generic financial/quarter queries must reject unrelated Wikipedia hits
  const unrelatedFiltered = selectRelevantVisuals({
    query: 'Compare Q1 to Q4 revenue data analysis chart and table: Q1 ₹120 Cr, Q2 ₹165 Cr',
    visualCategory: 'data_chart',
    candidates: [
      {
        title: 'Air Arabia',
        imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Air_Arabia.jpg',
        thumbnailUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Air_Arabia.jpg',
        pageUrl: 'https://en.wikipedia.org/wiki/Air_Arabia',
        source: 'Wikipedia Commons',
        width: 900,
        height: 550,
      },
      {
        title: 'Trump Media & Technology Group',
        imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/b/bc/Tmtg.jpg',
        thumbnailUrl: 'https://upload.wikimedia.org/wikipedia/commons/b/bc/Tmtg.jpg',
        pageUrl: 'https://en.wikipedia.org/wiki/Trump_Media',
        source: 'Wikipedia Commons',
        width: 900,
        height: 550,
      },
    ],
    maxImages: 2,
  });
  assert.equal(unrelatedFiltered.length, 0);
});

test('Visual Intelligence: extracts accurate Bar & Line SVG charts from verified tables and numeric series without inventing numbers', () => {
  const tableResponse = `
Here is a breakdown of quarterly revenue performance:

| Quarter | Revenue (Cr) | Growth |
| --- | --- | --- |
| Q1 | ₹120 Cr | 12% |
| Q2 | ₹165 Cr | 18% |
| Q3 | ₹210 Cr | 24% |
| Q4 | ₹275 Cr | 31% |
`;

  const charts = extractVisualChartsFromText(
    'Compare quarterly revenue growth chart for Q1 to Q4',
    tableResponse,
    'data_chart'
  );
  assert.ok(charts.length >= 1);
  assert.equal(charts[0].kind, 'line');
  assert.deepEqual(
    charts[0].data.map((d) => ({ label: d.label, value: d.value })),
    [
      { label: 'Q1', value: 120 },
      { label: 'Q2', value: 165 },
      { label: 'Q3', value: 210 },
      { label: 'Q4', value: 275 },
    ]
  );

  // Casual response with no quantitative table must NOT fabricate a chart
  const emptyCharts = extractVisualChartsFromText('Hi how are you?', 'Hello! Doing well, how can I help today?', 'none');
  assert.equal(emptyCharts.length, 0);
});

test('Voice Upgrade: formats Hindi, Hinglish, English, numbers, currencies, math, abbreviations, and code naturally without Markdown noise', () => {
  const hindiRaw = '### गणना परिणाम\n`₹45,000 × 6` = ₹2,70,000 और **15%** बफ़र के साथ लगभग 3,10,500 रुपये होंगे। [1]';
  const hindiSpoken = formatTextForNaturalSpeech(hindiRaw, 'hindi');
  assert.ok(!hindiSpoken.includes('###'));
  assert.ok(!hindiSpoken.includes('**'));
  assert.ok(!hindiSpoken.includes('[1]'));
  assert.ok(hindiSpoken.includes('45000 रुपये'));
  assert.ok(hindiSpoken.includes('गुणा'));
  assert.ok(hindiSpoken.includes('15 प्रतिशत'));

  const englishRaw = 'Call the REST API at https://example.com/v1/users for **25% GDP** insight:\n```ts\nconst x = a * b;\n```\nRemember `x²` ≈ 100 and `$50`.';
  const englishSpoken = formatTextForNaturalSpeech(englishRaw, 'english');
  assert.ok(!englishSpoken.includes('https://example.com'));
  assert.ok(!englishSpoken.includes('const x = a * b'));
  assert.ok(englishSpoken.includes('A P I'));
  assert.ok(englishSpoken.includes('25 percent'));
  assert.ok(englishSpoken.includes('G D P'));
  assert.ok(englishSpoken.includes('x squared'));
  assert.ok(englishSpoken.includes('50 dollars'));
});

test('Voice Upgrade: splits 1800+ char long-form explanations cleanly at sentence boundaries without cutting mid-word', () => {
  const paragraph = Array.from({ length: 18 }, (_, i) =>
    `Sentence number ${i + 1} explains how neural voice synthesis blends natural rhythm, punctuation pauses, and bilingual Hindi-English pronunciation seamlessly.`
  ).join(' ');

  const chunks = prepareNaturalSpeechChunks(paragraph, 'english', 850, 4);
  assert.ok(chunks.length >= 2 && chunks.length <= 4);
  for (const ch of chunks) {
    assert.ok(ch.length <= 850, `Chunk exceeded max chars: ${ch.length}`);
    assert.ok(ch.endsWith('.'), `Chunk split awkwardly mid-sentence: ${ch.slice(-20)}`);
  }

  // Short answers remain 1 cohesive chunk to save TTS daily quota
  const shortChunks = splitTextIntoSpeechChunks('Namaste Lakshya! Main bilkul theek hoon, bataiye kya help karun?', 850, 4);
  assert.equal(shortChunks.length, 1);
});

test('Voice Upgrade: contextual emotion & style adapts gently across empathetic, warm, serious, and curious topics plus all 10 VOICE_MODS', () => {
  assert.equal(VOICE_MODS.length, 10);
  const distinctVoices = new Set(VOICE_MODS.map((v) => v.voice));
  assert.ok(distinctVoices.size >= 8);

  const empathetic = detectVoiceExpressionProfile({
    userQuery: 'I feel very stressed today',
    responseText: "Take a deep breath, I'm sorry you're feeling stressed.",
    language: 'english',
  });
  assert.equal(empathetic.tone, 'empathetic_supportive');
  assert.ok(empathetic.rateMultiplier < 1.0 && empathetic.rateMultiplier >= 0.92);

  const technical = detectVoiceExpressionProfile({
    userQuery: 'Explain critical security vulnerability in auth',
    responseText: 'Critical security risk detected in encryption config.',
    language: 'english',
  });
  assert.equal(technical.tone, 'serious_professional');

  const hindiWarm = detectVoiceExpressionProfile({
    userQuery: 'बहुत बढ़िया खबर मिली है',
    responseText: 'बधाई हो! सुनकर बहुत खुशी हुई।',
    language: 'hindi',
  });
  assert.equal(hindiWarm.tone, 'happy_warm');
});

test('Voice Upgrade: preserves Android Chrome single-owner SpeechRecognition fix, transcript assembly, mic denial & network classification', () => {
  assert.equal(
    selectVoiceCaptureStrategy({
      hasMediaDevices: true,
      hasMediaRecorder: true,
      hasSpeechRecognition: true,
      isAndroid: true,
      isMobile: true,
    }),
    'speech_recognition_primary'
  );

  // Android duplicate cumulative segment dedup
  const assembled = assembleSpeechRecognitionTranscript(
    [
      { isFinal: true, 0: { transcript: 'hello omega' } },
      { isFinal: true, 0: { transcript: 'hello omega how are you' } },
    ],
    true
  );
  assert.equal(assembled.combined, 'hello omega how are you');

  const deniedErr = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
  const denied = classifyMicrophoneError(deniedErr, true);
  assert.equal(denied.permissionDenied, true);

  const netErr = classifySpeechRecognitionError('network');
  assert.equal(netErr.code, 'network');
  assert.equal(netErr.permissionDenied, false);
  assert.ok(netErr.message.toLowerCase().includes('network'));
});
