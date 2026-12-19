import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyResearchNeedAndDepth,
  crossVerifyMultiSourceEvidence,
  expandBilingualSearchQuery,
  extractRootDomain,
} from './universalResearchEngine';
import { detectMediaGenerationIntent } from '../server/localMediaGenerator';

test('Intelligent Query Understanding routes all 6 core Hindi intents accurately', () => {
  const creatorQ = classifyResearchNeedAndDepth('तुम्हें किसने बनाया?');
  assert.equal(creatorQ.needsInternetResearch, false);
  assert.equal(creatorQ.depth, 'none');

  const todayNews = classifyResearchNeedAndDepth('आज की ताजा खबरें बताओ।');
  assert.equal(todayNews.needsInternetResearch, true);
  assert.equal(todayNews.depth, 'current_news');
  assert.equal(todayNews.isNewsQuery, true);

  const rajNews = classifyResearchNeedAndDepth('राजस्थान की आज की खबरें बताओ।');
  assert.equal(rajNews.needsInternetResearch, true);
  assert.equal(rajNews.depth, 'current_news');
  assert.ok(rajNews.entityAliases.includes('rajasthan'));
  assert.ok(rajNews.entityAliases.includes('jaipur'));

  const blackHole = classifyResearchNeedAndDepth('ब्लैक होल कैसे बनता है?');
  assert.equal(blackHole.needsInternetResearch, true);
  assert.equal(blackHole.depth, 'scientific');
  assert.equal(blackHole.isScientificQuery, true);
  assert.match(blackHole.englishQuery.toLowerCase(), /black hole/);

  const indiaEcon = classifyResearchNeedAndDepth('भारत की वर्तमान अर्थव्यवस्था समझाओ।');
  assert.equal(indiaEcon.needsInternetResearch, true);
  assert.equal(indiaEcon.depth, 'detailed');
  assert.equal(indiaEcon.isEconomicQuery, true);
  assert.equal(indiaEcon.economicCountryIso, 'IND');
  assert.ok(indiaEcon.economicIndicatorsNeeded.includes('GDP_USD'));
  assert.ok(indiaEcon.economicIndicatorsNeeded.includes('GDP_GROWTH'));
  assert.ok(indiaEcon.economicIndicatorsNeeded.includes('INFLATION_CPI'));

  const complexSci = classifyResearchNeedAndDepth('किसी जटिल वैज्ञानिक विषय पर विस्तृत रिसर्च करो।');
  assert.equal(complexSci.needsInternetResearch, true);
  assert.equal(complexSci.depth, 'complex_multi_step');
  assert.equal(complexSci.isOpenEndedComplexPrompt, true);
  assert.ok(complexSci.anchoredTopic && complexSci.anchoredTopic.length > 10);
  assert.ok(complexSci.subQueries.length >= 2);
});

test('Casual greetings and simple arithmetic stay internal without unnecessary web search', () => {
  const hello = classifyResearchNeedAndDepth('Namaste Omega, kaise ho?');
  assert.equal(hello.needsInternetResearch, false);
  assert.equal(hello.depth, 'none');

  const math = classifyResearchNeedAndDepth('125 * 48');
  assert.equal(math.needsInternetResearch, false);
  assert.equal(math.depth, 'none');
});

test('Bilingual query expansion translates Devanagari science/region concepts to clean English search terms', () => {
  const expanded = expandBilingualSearchQuery('ब्लैक होल और गुरुत्वाकर्षण तरंगें');
  assert.match(expanded.englishQuery.toLowerCase(), /black hole/);
  assert.match(expanded.englishQuery.toLowerCase(), /gravity/);
});

test('Multi-source verification enforces strict allowVerifiedLabel honesty rules', () => {
  assert.equal(extractRootDomain('https://hi.wikipedia.org/wiki/Black_hole'), 'wikipedia.org');
  assert.equal(extractRootDomain('https://feeds.bbci.co.uk/hindi/rss.xml'), 'bbc.com');

  const emptyReport = crossVerifyMultiSourceEvidence({
    query: 'test',
    depth: 'brief',
    evidence: [],
  });
  assert.equal(emptyReport.posture, 'insufficient_sources');
  assert.equal(emptyReport.allowVerifiedLabel, false);

  const singleReport = crossVerifyMultiSourceEvidence({
    query: 'test',
    depth: 'scientific',
    evidence: [
      {
        title: 'Black Hole Overview',
        url: 'https://en.wikipedia.org/wiki/Black_hole',
        kind: 'encyclopedia',
      },
    ],
  });
  assert.equal(singleReport.posture, 'single_source_uncorroborated');
  assert.equal(singleReport.allowVerifiedLabel, false);

  const multiReport = crossVerifyMultiSourceEvidence({
    query: 'Black hole formation',
    depth: 'scientific',
    evidence: [
      { title: 'Black hole', url: 'https://en.wikipedia.org/wiki/Black_hole', kind: 'encyclopedia' },
      { title: 'Black Holes', url: 'https://www.nasa.gov/universe/black-holes/', kind: 'official_report' },
      { title: 'Kerr Black Hole Paper', url: 'https://arxiv.org/abs/2401.00001', kind: 'academic' },
    ],
  });
  assert.equal(multiReport.posture, 'verified_multi_source');
  assert.equal(multiReport.allowVerifiedLabel, true);
  assert.equal(multiReport.corroboratedDomainsCount, 3);

  const outdatedNews = crossVerifyMultiSourceEvidence({
    query: 'आज की खबरें',
    depth: 'current_news',
    evidence: [
      { title: 'Old report', url: 'https://www.bbc.com/news/1', freshness: 'older', kind: 'news' },
      { title: 'Archive item', url: 'https://www.reuters.com/2', freshness: 'older', kind: 'news' },
    ],
  });
  assert.ok(outdatedNews.outdatedSignals.length > 0);
});

test('Media generation intent handles "image creat URL" and keeps pure URL search distinct', () => {
  const createWithTypo = detectMediaGenerationIntent('solar system image creat URL');
  assert.equal(createWithTypo.isGenerationRequest, true);
  assert.equal(createWithTypo.wantsImage, true);

  const pureSearch = detectMediaGenerationIntent('find image urls of taj mahal');
  assert.equal(pureSearch.isGenerationRequest, false);
  assert.equal(pureSearch.wantsImage, false);
});
