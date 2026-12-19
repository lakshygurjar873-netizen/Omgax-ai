import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearLiveWebCache,
  gatherPreInferenceWebContext,
  getPublicWebTelemetry,
  validateConfiguredSearchEndpoint,
} from '../server/liveWebSearch';
import { detectLanguage } from './languageDetector';
import { classifyResearchNeedAndDepth } from './universalResearchEngine';
import { detectNewsIntent } from './newsIntelligence';

test('V13 Search endpoint validation blocks private/metadata IPs and accepts safe endpoints', () => {
  const bad1 = validateConfiguredSearchEndpoint('http://169.254.169.254/latest/meta-data');
  assert.equal(bad1.valid, false);

  const okLocal = validateConfiguredSearchEndpoint('http://localhost:8080/search');
  assert.equal(okLocal.valid, true);

  const okSecure = validateConfiguredSearchEndpoint('https://searx.be/search?q=');
  assert.equal(okSecure.valid, true);
});

test('V13 News intent and temporal research classification', () => {
  const newsQ = 'latest news on ISRO space mission';
  const newsIntent = detectNewsIntent(newsQ);
  assert.equal(newsIntent.isNewsQuery, true);

  const researchDepth = classifyResearchNeedAndDepth(newsQ, { forceDeepResearch: true });
  assert.equal(researchDepth.needsInternetResearch, true);
});

test('V13 Multilingual Hindi and English web context gathering preparation', async () => {
  clearLiveWebCache();
  const lang = detectLanguage('भारत की अंतरिक्ष एजेंसी इसरो के बारे में ताजा जानकारी');
  assert.equal(lang.language, 'hindi');

  const context = await gatherPreInferenceWebContext({
    query: 'ISRO Chandrayaan mission updates',
    language: lang,
  });

  assert.ok(context);
  assert.ok(Array.isArray(context.sources));
  assert.ok(Array.isArray(context.newsItems));
  assert.ok(context.temporalType);
  assert.ok(context.researchDepth);

  const telemetry = getPublicWebTelemetry();
  assert.ok(Array.isArray(telemetry.sources));
  assert.ok(telemetry.zeroApiKeyPolicy === true);
});
