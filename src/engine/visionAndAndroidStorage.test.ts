import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildVisionMarkdownReport,
  buildVisionPrompt,
  computeCropPixels,
  normalizeBoundingBoxes,
  normalizeImageMimeType,
  parseVisionJsonResponse,
  validateVisionUpload,
} from './visionEngine';
import {
  buildLiveVisionQuickPrompts,
  buildLiveVisionSystemInstruction,
  buildLiveVisionWebSocketUrl,
  base64PcmToFloat32,
  float32ToInt16PcmBase64,
  formatLiveToolSummary,
  normalizeLiveVisionConfig,
  parseClientLiveMessage,
  shouldSendVideoFrame,
  stripImageDataUrlPrefix,
} from './liveVisionEngine';
import { analyzeAndroidArtifacts } from './codingEngine';
import { scanSourceContent } from './securityCrypto';
import { scanAndroidManifestOrGradle } from './securityPosture';

const PNG_1X1_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const JPEG_MAGIC_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48]).toString('base64');

test('Vision Engine: normalizeImageMimeType normalizes image/jpg and parameters', () => {
  assert.equal(normalizeImageMimeType('image/jpg'), 'image/jpeg');
  assert.equal(normalizeImageMimeType(' IMAGE/JPG ; charset=utf-8 '), 'image/jpeg');
  assert.equal(normalizeImageMimeType('image/png'), 'image/png');
  assert.equal(normalizeImageMimeType('image/webp'), 'image/webp');
});

test('Vision Engine: validateVisionUpload accepts normalized JPEG/PNG and blocks malformed/spoofed payloads', () => {
  const okPng = validateVisionUpload({ mimeType: 'image/png', base64Data: PNG_1X1_B64 });
  assert.equal(okPng.valid, true);
  assert.equal(okPng.detectedMime, 'image/png');

  const okJpg = validateVisionUpload({
    mimeType: 'image/jpg',
    base64Data: `data:image/jpg;base64,${JPEG_MAGIC_B64}`,
  });
  assert.equal(okJpg.valid, true);
  assert.equal(okJpg.detectedMime, 'image/jpeg');

  const badMime = validateVisionUpload({ mimeType: 'image/svg+xml', base64Data: PNG_1X1_B64 });
  assert.equal(badMime.valid, false);

  const spoofedPng = validateVisionUpload({
    mimeType: 'image/png',
    base64Data: Buffer.from('MZ\x90\x00not_a_real_png_header').toString('base64'),
  });
  assert.equal(spoofedPng.valid, false);
});

test('Vision Engine: parseVisionJsonResponse strips markdown code fences and extracts structured sections', () => {
  const fenced = [
    '```json',
    JSON.stringify({
      summary: 'Receipt parsed cleanly.',
      visibleFacts: ['Store header: Bharat Mart', 'Total amount: INR 420.00'],
      uncertainObservations: ['Bottom stamp date partially smudged'],
      ocrText: 'Bharat Mart\nTotal: ₹420.00',
      structuredData: [
        { key: 'Merchant', value: 'Bharat Mart' },
        { key: 'Total', value: '₹420.00' },
      ],
      stepByStepBreakdown: ['Read header line', 'Verified subtotal + GST = ₹420.00'],
      comparisonDiffs: {
        added: ['Discount line -₹20'],
        removed: [],
        changed: ['Total updated from ₹440 to ₹420'],
        unchanged: ['Merchant name'],
      },
      suggestedFollowUps: ['Verify GST rate breakdown', 'Save total to memory'],
      objects: [{ label: 'Receipt', confidence: 0.95, box2d: [50, 100, 950, 900] }],
    }),
    '```',
  ].join('\n');

  const parsed = parseVisionJsonResponse(fenced);
  assert.equal(parsed.summary, 'Receipt parsed cleanly.');
  assert.equal(parsed.structuredData?.length, 2);
  assert.equal(parsed.structuredData?.[1]?.value, '₹420.00');
  assert.equal(parsed.stepByStepBreakdown?.length, 2);
  assert.equal(parsed.comparisonDiffs?.added[0], 'Discount line -₹20');
  assert.equal(parsed.suggestedFollowUps?.length, 2);
  assert.equal(parsed.objects.length, 1);

  assert.throws(() => parseVisionJsonResponse('not valid json'), /malformed structured JSON/);
});

test('Vision Engine: ROI crop math, prompt builder, bounding box clamping, and Markdown report', () => {
  const { boxes, counts } = normalizeBoundingBoxes([
    { label: 'Resistor R1', confidence: 0.91, box2d: [-10, 250, 300, 1200] },
    { label: 'Tiny Noise', confidence: 0.5, box2d: [10, 10, 11, 11] },
  ]);
  assert.equal(boxes.length, 1);
  assert.deepEqual(boxes[0].box2d, [0, 250, 300, 1000]);
  assert.equal(counts['Resistor R1'], 1);

  const crop = computeCropPixels(1200, 800, [250, 100, 750, 600]);
  assert.deepEqual(crop, { x: 120, y: 200, width: 600, height: 400 });

  const prompt = buildVisionPrompt({
    mode: 'ocr',
    domain: 'component',
    roiLabel: 'Resistor R1',
    userQuestion: 'What is the color code?',
  });
  assert.ok(prompt.includes('Resistor R1'));
  assert.ok(prompt.includes('structuredData'));

  const md = buildVisionMarkdownReport({
    id: 'vis-test',
    title: 'Hardware Board',
    mode: 'objects',
    domain: 'component',
    imageWidth: 1200,
    imageHeight: 800,
    summary: 'Detected main microcontroller.',
    visibleFacts: ['ESP32-S3 silkscreen visible'],
    uncertainObservations: [],
    structuredData: [{ key: 'MCU', value: 'ESP32-S3' }],
    stepByStepBreakdown: ['Step 1: Locate RF shield'],
    objects: boxes,
    objectCounts: counts,
    modelUsed: 'gemini-3.8-flash',
    latencyMs: 310,
    createdAt: new Date().toISOString(),
  });
  assert.ok(md.includes('# Hardware Board'));
  assert.ok(md.includes('**MCU:** ESP32-S3'));
  assert.ok(md.includes('gemini-3.8-flash'));
});

test('Android SQLCipher + Room Modules: verify schema features, Keystore encryption, and zero security findings', () => {
  const androidDir = path.resolve(process.cwd(), 'src/android');
  const expectedFiles = [
    'OmegaxKeystoreCrypto.kt',
    'OmegaxEncryptedDatabase.kt',
    'RoomSemanticMemoryModule.kt',
    'SqlCipherRoomDependencies.gradle.kts',
  ];

  for (const name of expectedFiles) {
    const fullPath = path.join(androidDir, name);
    assert.ok(fs.existsSync(fullPath), `Expected Android file ${name} to exist`);
    const content = fs.readFileSync(fullPath, 'utf8');

    const secFindings = scanSourceContent(`src/android/${name}`, content);
    assert.equal(
      secFindings.length,
      0,
      `Expected zero static security findings in ${name}, found: ${JSON.stringify(secFindings)}`
    );

    if (name.endsWith('.gradle.kts')) {
      const gradleFindings = scanAndroidManifestOrGradle(name, content);
      assert.equal(gradleFindings.length, 0);
      const report = analyzeAndroidArtifacts(name, content);
      assert.equal(report.isAndroidFile, true);
      assert.equal(report.artifactType, 'gradle');
      assert.equal(report.recommendations.length, 0);
    } else {
      const report = analyzeAndroidArtifacts(name, content);
      assert.equal(report.isAndroidFile, true);
      assert.equal(report.artifactType, 'kotlin_compose');
      assert.equal(report.recommendations.length, 0);
    }
  }

  const dbContent = fs.readFileSync(path.join(androidDir, 'OmegaxEncryptedDatabase.kt'), 'utf8');
  const dbReport = analyzeAndroidArtifacts('OmegaxEncryptedDatabase.kt', dbContent);
  assert.ok(dbReport.detectedFeatures.includes('Room Persistence'));
  assert.ok(dbReport.detectedFeatures.includes('SQLCipher AES-256 Encryption'));
  assert.ok(dbContent.includes('user_preferences'));
  assert.ok(dbContent.includes('conversation_sessions'));
  assert.ok(dbContent.includes('conversation_messages'));
  assert.ok(dbContent.includes('MemoryRecordEntity'));
  assert.ok(dbContent.includes('MemoryVectorEntity'));
  assert.ok(dbContent.includes('SupportOpenHelperFactory'));
});

test('Live Vision Engine: PCM Int16 round-trip, 1 FPS throttling, WS URL, quick prompts, and tool labels', () => {
  const input = new Float32Array([0, 0.5, -0.5, 1.4, -1.4]);
  const b64 = float32ToInt16PcmBase64(input);
  const decoded = base64PcmToFloat32(b64);
  assert.equal(decoded.length, 5);
  assert.ok(Math.abs(decoded[0]) < 0.001);
  assert.ok(Math.abs(decoded[1] - 0.5) < 0.01);
  assert.ok(Math.abs(decoded[2] + 0.5) < 0.01);
  assert.ok(decoded[3] <= 1.0 && decoded[3] > 0.99);
  assert.ok(decoded[4] >= -1.0 && decoded[4] < -0.99);

  assert.equal(shouldSendVideoFrame(1000, 1500), false);
  assert.equal(shouldSendVideoFrame(1000, 2000), true);
  assert.equal(stripImageDataUrlPrefix('data:image/jpeg;base64,QUJD RA=='), 'QUJDRA==');

  assert.equal(
    buildLiveVisionWebSocketUrl({ protocol: 'https:', host: 'omegax.app' }),
    'wss://omegax.app/api/vision/live-ws'
  );
  assert.equal(
    buildLiveVisionWebSocketUrl({ protocol: 'http:', host: 'localhost:3000' }),
    'ws://localhost:3000/api/vision/live-ws'
  );
  assert.equal(
    buildLiveVisionWebSocketUrl(
      { protocol: 'https:', host: 'omegax.app' },
      { language: 'hinglish', focus: 'study_helper', proactive: true, voiceName: 'Puck', thinkingDepth: 'deep' }
    ),
    'wss://omegax.app/api/vision/live-ws?language=hinglish&focus=study_helper&proactive=1&voice=Puck&thinkingDepth=deep'
  );

  const cfg = normalizeLiveVisionConfig({
    language: 'hindi',
    focus: 'objects_info',
    proactive: true,
    thinkingDepth: 'deep',
  });
  assert.equal(cfg.voiceName, 'Zephyr');
  assert.equal(cfg.thinkingDepth, 'deep');
  const sys = buildLiveVisionSystemInstruction(cfg);
  assert.ok(sys.includes('Hindi'));
  assert.ok(sys.includes('Proactive vision mode'));
  assert.ok(sys.includes('Deep visual reasoning mode'));
  assert.ok(sys.includes('recallUserMemory'));
  assert.ok(sys.includes('searchLiveWeb'));

  const generalPrompts = buildLiveVisionQuickPrompts('general');
  assert.equal(generalPrompts.length, 4);
  assert.equal(generalPrompts[0].label, 'Yeh kya hai?');

  const studyPrompts = buildLiveVisionQuickPrompts('study_helper');
  assert.ok(studyPrompts.some((p) => p.label === 'Step-by-step samjhao'));

  assert.ok(
    formatLiveToolSummary('searchLiveWeb', { query: 'ESP32 pinout' }).includes('ESP32 pinout')
  );
  assert.ok(
    formatLiveToolSummary('saveVisualObservation', { title: 'Resistor 10k' }).includes('Resistor 10k')
  );

  const parsedVid = parseClientLiveMessage(
    JSON.stringify({ type: 'video', data: 'data:image/jpeg;base64,/9j/4AAQ' })
  );
  assert.deepEqual(parsedVid, { type: 'video', data: '/9j/4AAQ', mimeType: 'image/jpeg' });
  assert.deepEqual(
    parseClientLiveMessage(JSON.stringify({ type: 'config', thinkingDepth: 'fast', focus: 'reading_ocr' })),
    { type: 'config', language: undefined, focus: 'reading_ocr', proactive: undefined, thinkingDepth: 'fast' }
  );
  assert.equal(parseClientLiveMessage('{"type":"text","text":"   "}'), null);
  assert.equal(parseClientLiveMessage('{invalid'), null);
});

test('Android Voice Engine: SpeechRecognizer, TextToSpeech, 10 Voice Mods, and WebView bridge', () => {
  const voiceKtPath = path.resolve(process.cwd(), 'src/android/OmegaxVoiceEngine.kt');
  const voiceKt = fs.readFileSync(voiceKtPath, 'utf8');
  assert.ok(voiceKt.includes('SpeechRecognizer'));
  assert.ok(voiceKt.includes('RecognitionListener'));
  assert.ok(voiceKt.includes('RecognizerIntent.ACTION_RECOGNIZE_SPEECH'));
  assert.ok(voiceKt.includes('TextToSpeech'));
  assert.ok(voiceKt.includes('UtteranceProgressListener'));
  assert.ok(voiceKt.includes('@JavascriptInterface'));
  assert.ok(voiceKt.includes('OmegaxAndroidVoiceBridge'));
  for (const modId of [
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
  ]) {
    assert.ok(voiceKt.includes(`"${modId}"`), `Expected OmegaxVoiceEngine.kt to define mod "${modId}"`);
  }
});

