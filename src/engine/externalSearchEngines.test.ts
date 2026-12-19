import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBraveSearchUrl,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsSearchUrl,
  buildGoogleSearchUrl,
  buildKeylessMapsResponseText,
  buildSerpApiReferenceUrl,
  detectLocationNavigationIntent,
  isSafeExternalHttpUrl,
  planExternalServiceRouting,
} from './externalSearchEngines';
import { classifySituationalQueryMode } from './unifiedOrchestrator';
import { detectLanguage } from './languageDetector';
import {
  fetchBraveApiSearch,
  fetchGoogleCustomSearch,
  fetchSerpApiSearch,
  getConfiguredSearchConnectorsStatus,
} from '../server/liveWebSearch';

test('Google Maps URL builders create valid official keyless Search & Directions URLs', () => {
  const searchUrl = buildGoogleMapsSearchUrl('Seven Wonders Park, Kota Rajasthan');
  assert.equal(
    searchUrl,
    'https://www.google.com/maps/search/?api=1&query=Seven%20Wonders%20Park%2C%20Kota%20Rajasthan'
  );
  assert.equal(isSafeExternalHttpUrl(searchUrl), true);

  const dirUrl = buildGoogleMapsDirectionsUrl({
    origin: 'Jaipur Junction',
    destination: 'Kota Junction',
    travelMode: 'driving',
  });
  const parsed = new URL(dirUrl);
  assert.equal(parsed.origin, 'https://www.google.com');
  assert.equal(parsed.pathname, '/maps/dir/');
  assert.equal(parsed.searchParams.get('api'), '1');
  assert.equal(parsed.searchParams.get('origin'), 'Jaipur Junction');
  assert.equal(parsed.searchParams.get('destination'), 'Kota Junction');
  assert.equal(parsed.searchParams.get('travelmode'), 'driving');
});

test('Location intent parser extracts English & Hinglish origin/destination without coding false positives', () => {
  const enDir = detectLocationNavigationIntent('Directions from Jaipur to Kota Rajasthan on Google Maps');
  assert.equal(enDir.isLocationQuery, true);
  assert.equal(enDir.isDirectionsRequest, true);
  assert.equal(enDir.origin, 'Jaipur');
  assert.equal(enDir.destination, 'Kota Rajasthan');

  const hiDir = detectLocationNavigationIntent('Jaipur se Kota tak route dikhao');
  assert.equal(hiDir.isLocationQuery, true);
  assert.equal(hiDir.isDirectionsRequest, true);
  assert.equal(hiDir.origin, 'Jaipur');
  assert.equal(hiDir.destination, 'Kota');

  const placeSearch = detectLocationNavigationIntent('Find Seven Wonders Park Kota on Google Maps');
  assert.equal(placeSearch.isLocationQuery, true);
  assert.equal(placeSearch.isDirectionsRequest, false);
  assert.ok(placeSearch.placeQuery.toLowerCase().includes('seven wonders park kota'));

  // Must NOT trigger on JS .map(), roadmap, or assistant identity
  assert.equal(detectLocationNavigationIntent('Explain Array.prototype.map in JavaScript').isLocationQuery, false);
  assert.equal(detectLocationNavigationIntent('Create a 6 month product roadmap').isLocationQuery, false);
  assert.equal(detectLocationNavigationIntent('Tumhe kisne banaya hai?').isLocationQuery, false);
});

test('Brave Search and Google Search URL builders handle web, images, and news verticals safely', () => {
  assert.equal(buildBraveSearchUrl('quantum computing 2026', 'web'), 'https://search.brave.com/search?q=quantum%20computing%202026');
  assert.equal(buildBraveSearchUrl('Chambal riverfront', 'images'), 'https://search.brave.com/images?q=Chambal%20riverfront');
  assert.equal(buildBraveSearchUrl('AI policy India', 'news'), 'https://search.brave.com/news?q=AI%20policy%20India');

  const googleWeb = new URL(buildGoogleSearchUrl('TypeScript 5.8 release', 'web'));
  assert.equal(googleWeb.origin, 'https://www.google.com');
  assert.equal(googleWeb.searchParams.get('q'), 'TypeScript 5.8 release');
  assert.equal(googleWeb.searchParams.get('tbm'), null);

  const googleImg = new URL(buildGoogleSearchUrl('Chambal riverfront', 'images'));
  assert.equal(googleImg.searchParams.get('tbm'), 'isch');

  const googleNews = new URL(buildGoogleSearchUrl('ISRO launch news', 'news'));
  assert.equal(googleNews.searchParams.get('tbm'), 'nws');

  assert.equal(isSafeExternalHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalHttpUrl('http://search.brave.com/search?q=test'), false);
});

test('Intelligent router selects only relevant services and never fires all 4 engines indiscriminately', () => {
  const mapPlan = planExternalServiceRouting({
    query: 'Directions from Jaipur to Kota Rajasthan on Google Maps',
  });
  assert.equal(mapPlan.intentCategory, 'location_navigation');
  assert.deepEqual(mapPlan.selectedServices, ['google_maps']);
  assert.ok(mapPlan.links.some((l) => l.mode === 'directions'));
  assert.ok(mapPlan.links.some((l) => l.mode === 'place_search'));

  const identityPlan = planExternalServiceRouting({
    query: 'Tumhe kisne banaya hai?',
    situationalMode: 'assistant_identity',
  });
  assert.equal(identityPlan.intentCategory, 'direct_ai');
  assert.equal(identityPlan.selectedServices.length, 0);
  assert.equal(identityPlan.links.length, 0);

  const imgGenPlan = planExternalServiceRouting({
    query: 'Generate an image of sunset over Kota lake',
    isMediaGeneration: true,
  });
  assert.equal(imgGenPlan.intentCategory, 'image_generation');
  assert.equal(imgGenPlan.selectedServices.length, 0);

  const imgFindPlan = planExternalServiceRouting({
    query: 'Find image URLs of Kota Chambal riverfront',
  });
  assert.equal(imgFindPlan.intentCategory, 'image_discovery');
  assert.deepEqual(imgFindPlan.selectedServices, ['brave_search', 'google_search']);
  assert.ok(imgFindPlan.links.every((l) => l.mode === 'image_search'));

  const newsPlan = planExternalServiceRouting({
    query: 'Latest news about India space mission today',
    isNewsQuery: true,
  });
  assert.equal(newsPlan.intentCategory, 'current_news');
  assert.deepEqual(newsPlan.selectedServices, ['brave_search', 'google_search']);
  assert.ok(newsPlan.links.every((l) => l.mode === 'news_search' || l.mode === 'api_powered'));
  const vidFindPlan = planExternalServiceRouting({
    query: 'Find video URLs of ISRO Chandrayaan launch',
  });
  assert.equal(vidFindPlan.intentCategory, 'video_discovery');
  assert.deepEqual(vidFindPlan.selectedServices, ['google_search', 'brave_search']);
  assert.ok(vidFindPlan.links.some((l) => l.url.includes('tbm=vid')));
});

test('Unified orchestrator routes location queries to location_maps without hijacking JS .map()', () => {
  const mapsMode = classifySituationalQueryMode({
    query: 'Directions from Delhi to Agra on Google Maps',
    category: 'general_conversation',
  });
  assert.equal(mapsMode.mode, 'location_maps');
  assert.equal(mapsMode.shouldFetchWebContext, false);

  const jsMapMode = classifySituationalQueryMode({
    query: 'Explain Array.prototype.map in JavaScript',
    category: 'coding',
  });
  assert.notEqual(jsMapMode.mode, 'location_maps');
});

test('Keyless Maps response explicitly discloses API-key boundaries without fabricating ETAs or Places data', () => {
  const plan = planExternalServiceRouting({
    query: 'Directions from Jaipur to Kota',
  });
  const reply = buildKeylessMapsResponseText({
    query: 'Directions from Jaipur to Kota',
    language: detectLanguage('Directions from Jaipur to Kota'),
    locationIntent: plan.locationIntent!,
    links: plan.links,
  });
  assert.ok(reply.includes('https://www.google.com/maps/dir/'));
  assert.ok(reply.toLowerCase().includes('keyless google maps urls'));
  assert.ok(reply.toLowerCase().includes('fabricated'));
});

test('SerpApi, Brave JSON API, and Google CSE remain strictly disabled under Zero-API-Key policy without fabricating results', async () => {
  const serpRes = await fetchSerpApiSearch('Kota Rajasthan');
  assert.equal(serpRes.hits.length, 0);
  assert.equal(serpRes.requiresApiKey, true);
  assert.equal(serpRes.disabledByZeroApiKeyPolicy, true);

  const braveRes = await fetchBraveApiSearch('Kota Rajasthan');
  assert.equal(braveRes.hits.length, 0);
  assert.equal(braveRes.requiresApiKey, true);
  assert.equal(braveRes.disabledByZeroApiKeyPolicy, true);

  const cseRes = await fetchGoogleCustomSearch('Kota Rajasthan');
  assert.equal(cseRes.hits.length, 0);
  assert.equal(cseRes.requiresApiKey, true);
  assert.equal(cseRes.disabledByZeroApiKeyPolicy, true);

  const status = getConfiguredSearchConnectorsStatus();
  assert.equal(status.zeroApiKeyPolicy, true);
  assert.equal(status.googleMapsUrl, true);
  assert.equal(status.braveSearchUrl, true);
  assert.equal(status.googleSearchUrl, true);
  assert.equal(status.serpapiAvailableKeyFree, false);
  assert.equal(status.worldBankOpenData, true);
  assert.equal(status.publicWebpageAndPdfReader, true);
  assert.equal(buildSerpApiReferenceUrl(), 'https://serpapi.com/');
});

