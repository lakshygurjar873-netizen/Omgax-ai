import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import {
  extractHtmlTitleAndReadableText,
  inspectPublicResponseSafety,
  isUrlAllowedByRobots,
  normalizeResearchCacheKey,
  parsePublicFeedXml,
  parseRobotsTxt,
  PublicSourceHealthMonitor,
} from './publicWebPolicy';
import {
  isExplicitImageDiscoveryRequest,
  isExplicitVideoDiscoveryRequest,
} from './externalSearchEngines';
import { classifySituationalQueryMode } from './unifiedOrchestrator';
import { extractPdfTextBufferKeyFree } from '../server/liveWebSearch';

test('robots.txt parser enforces Disallow, Allow longest-match, and Crawl-delay cleanly', () => {
  const robots = `
User-agent: *
Disallow: /private/
Disallow: /wiki/Special:
Allow: /wiki/Special:PublicReport
Crawl-delay: 2

User-agent: OMEGAX
Disallow: /admin/
Allow: /admin/public-status
Crawl-delay: 1.5
`;

  const parsed = parseRobotsTxt(robots, 'OMEGAX');
  assert.equal(parsed.crawlDelaySec, 1.5);

  const adminStatus = isUrlAllowedByRobots('https://example.org/admin/public-status', robots, 'OMEGAX');
  assert.equal(adminStatus.allowed, true);

  const adminSecret = isUrlAllowedByRobots('https://example.org/admin/users', robots, 'OMEGAX');
  assert.equal(adminSecret.allowed, false);

  const genericSpecial = isUrlAllowedByRobots('https://en.wikipedia.org/wiki/Special:Random', `
User-agent: *
Disallow: /wiki/Special:
Allow: /wiki/Special:PublicSummary
`, 'OMEGAX');
  assert.equal(genericSpecial.allowed, false);
});

test('Public response safety guard detects CAPTCHA, paywalls, auth walls, and 429 limits without bypassing', () => {
  assert.equal(inspectPublicResponseSafety(401, 'Unauthorized').statusCategory, 'auth_or_paywall');
  assert.equal(inspectPublicResponseSafety(429, 'Too many requests').statusCategory, 'rate_limited');
  assert.equal(inspectPublicResponseSafety(403, 'Forbidden').statusCategory, 'blocked_anti_bot');

  const captcha = inspectPublicResponseSafety(200, '<html><body>Just a moment... cf-challenge verify you are human</body></html>');
  assert.equal(captcha.ok, false);
  assert.equal(captcha.statusCategory, 'blocked_anti_bot');

  const paywall = inspectPublicResponseSafety(200, '<div>This content is behind a paywall. Subscribe to continue reading.</div>');
  assert.equal(paywall.ok, false);
  assert.equal(paywall.statusCategory, 'auth_or_paywall');

  const clean = inspectPublicResponseSafety(200, '<html><body><h1>Public Open Report</h1><p>Open scientific data.</p></body></html>');
  assert.equal(clean.ok, true);
  assert.equal(clean.statusCategory, 'healthy');

  const largeWikiLikeHtml =
    `<html><head><title>ISRO - Wikipedia</title><script>var cfg={"hcaptcha":false};</script></head><body><article>` +
    `<p>Indian Space Research Organisation is India's national space agency. </p>`.repeat(900) +
    `</article></body></html>`;
  const wikiCheck = inspectPublicResponseSafety(200, largeWikiLikeHtml);
  assert.equal(wikiCheck.ok, true);
  assert.equal(wikiCheck.statusCategory, 'healthy');
});

test('Semantic duplicate query canonicalization maps equivalent phrasing to the same cache key', () => {
  const q1 = normalizeResearchCacheKey('What is India GDP according to World Bank?', 'english');
  const q2 = normalizeResearchCacheKey('Please tell me about World Bank GDP of India', 'english');
  assert.equal(q1.canonicalTopicKey, q2.canonicalTopicKey);

  const newsQ = normalizeResearchCacheKey('Latest ISRO launch news today', 'english');
  assert.notEqual(q1.canonicalTopicKey, newsQ.canonicalTopicKey);
});

test('Public RSS & Atom parser handles RSS 2.0, Atom 1.0, relevance filtering, and freshness classification', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const rss = `<?xml version="1.0"?>
<rss version="2.0"><channel>
  <item>
    <title>ISRO announces next lunar mission update</title>
    <link>https://pib.gov.in/PressRelease.aspx?ID=12345</link>
    <pubDate>Wed, 09 Dec 2026 08:00:00 GMT</pubDate>
    <description>Official press release on space mission readiness.</description>
  </item>
  <item>
    <title>Unrelated local sports score</title>
    <link>https://example.org/sports</link>
    <pubDate>Wed, 09 Dec 2026 08:00:00 GMT</pubDate>
  </item>
</channel></rss>`;

  const rssItems = parsePublicFeedXml(rss, 'PIB India', ['isro', 'space'], now);
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].freshness, 'today');
  assert.equal(rssItems[0].source, 'PIB India');

  const atom = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>NASA Artemis orbital test report</title>
    <link rel="alternate" href="https://www.nasa.gov/artemis-report" />
    <updated>2026-12-05T10:00:00Z</updated>
    <summary>Detailed public mission summary.</summary>
  </entry>
</feed>`;

  const atomItems = parsePublicFeedXml(atom, 'NASA', ['artemis'], now);
  assert.equal(atomItems.length, 1);
  assert.equal(atomItems[0].freshness, 'this_week');
});

test('HTML reader extracts title, publication date, and clean readable prose', () => {
  const html = `<!doctype html><html><head>
    <title>Public Economic Survey 2026 | Gov Portal</title>
    <meta property="article:published_time" content="2026-12-01" />
    <script>console.log('ignore script');</script>
  </head><body>
    <article><p>India renewable electricity capacity grew steadily across solar and wind corridors in 2026.</p></article>
  </body></html>`;

  const parsed = extractHtmlTitleAndReadableText(html);
  assert.equal(parsed.title, 'Public Economic Survey 2026 | Gov Portal');
  assert.equal(parsed.publishedAt, '2026-12-01');
  assert.ok(parsed.excerpt.includes('renewable electricity capacity'));
  assert.equal(parsed.excerpt.includes('ignore script'), false);
});

test('Key-free PDF extractor inflates FlateDecode streams without external binaries or API keys', () => {
  const compressed = deflateSync(Buffer.from('BT (World Bank Open Data Annual Economic Report 2026) Tj ET', 'latin1'));
  const fakePdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length 100 /Filter /FlateDecode >>\nstream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);

  const extracted = extractPdfTextBufferKeyFree(fakePdf);
  assert.ok(extracted.includes('World Bank Open Data Annual Economic Report 2026'));
});

test('PublicSourceHealthMonitor tracks host throttling, cooldowns, robots skips, and disabled SerpApi honestly', () => {
  const monitor = new PublicSourceHealthMonitor();
  monitor.recordQuotaStat({ queryIncrement: 2, cacheHit: true, duplicateAvoided: true, rssItems: 5 });
  monitor.recordOutcome('public_webpage_reader', {
    ok: false,
    status: 'robots_disallowed',
    error: 'Disallowed by robots.txt',
  });
  monitor.setHostCooldown('rate-limited.example.org', 15000);
  const check = monitor.canRequestHost('rate-limited.example.org', 1000);
  assert.equal(check.allowed, false);
  assert.equal(check.reason, 'Host in temporary rate-limit cooldown');

  const snap = monitor.getSnapshot();
  assert.equal(snap.zeroApiKeyPolicy, true);
  assert.equal(snap.optimization.cacheHits, 1);
  assert.equal(snap.optimization.duplicateQueriesAvoided, 1);
  assert.equal(snap.optimization.robotsDisallowedSkips, 1);
  const serp = snap.sources.find((s) => s.id === 'serpapi_json');
  assert.equal(serp?.status, 'disabled_requires_api_key');
  assert.equal(serp?.apiKeyFree, false);
});

test('Intent router strictly separates general AI, maps, image creation, image discovery, and video discovery', () => {
  const general = classifySituationalQueryMode({
    query: 'Tumhe kisne banaya hai?',
    category: 'general_conversation',
  });
  assert.equal(general.mode, 'assistant_identity');
  assert.equal(general.shouldFetchWebContext, false);

  const webUrl = classifySituationalQueryMode({
    query: 'Read https://en.wikipedia.org/wiki/Indian_Space_Research_Organisation',
    category: 'general_conversation',
  });
  assert.equal(webUrl.shouldFetchWebContext, true);

  assert.equal(isExplicitImageDiscoveryRequest('Find image URLs of Taj Mahal sunrise'), true);
  assert.equal(isExplicitImageDiscoveryRequest('Generate a futuristic image of Mars'), false);
  assert.equal(isExplicitVideoDiscoveryRequest('Find video URLs of ISRO Gaganyaan test'), true);
  assert.equal(isExplicitVideoDiscoveryRequest('What is World Bank GDP of India?'), false);
});
