import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildVerifiedUrlSet,
  getNoLiveClockReply,
  normalizeComparableUrl,
  stripUnverifiedUrls,
} from './truthGuard';

test('normalizeComparableUrl normalizes host/www/slash and rejects invalid schemes', () => {
  assert.equal(normalizeComparableUrl('https://www.ASI.nic.in/'), 'asi.nic.in/');
  assert.equal(normalizeComparableUrl('https://asi.nic.in/monuments/taj.'), 'asi.nic.in/monuments/taj');
  assert.equal(normalizeComparableUrl('javascript:alert(1)'), null);
  assert.equal(normalizeComparableUrl('not a url'), null);
});

test('stripUnverifiedUrls keeps only verified links and turns unverified markdown links into plain org names', () => {
  const verified = buildVerifiedUrlSet({
    sources: [{ url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=123' }],
    userQuery: 'Check https://user-provided.example.org/info',
  });

  const input = [
    'Report by [Archaeological Survey of India](https://asi.nic.in/made-up-page).',
    'Verified update: [PIB India](https://www.pib.gov.in/PressReleasePage.aspx?PRID=123).',
    'See fake subpage https://www.pib.gov.in/fake-subpage or www.fake-news.example.com!',
    'User link preserved: https://user-provided.example.org/info',
    'Raw label link: [https://guessed.org/doc](https://guessed.org/doc)',
  ].join('\n');

  const out = stripUnverifiedUrls(input, verified);
  assert.ok(out.text.includes('Report by Archaeological Survey of India.'));
  assert.ok(!out.text.includes('asi.nic.in/made-up-page'));
  assert.ok(out.text.includes('[PIB India](https://www.pib.gov.in/PressReleasePage.aspx?PRID=123)'));
  assert.ok(!out.text.includes('fake-subpage'));
  assert.ok(!out.text.includes('fake-news.example.com'));
  assert.ok(out.text.includes('https://user-provided.example.org/info'));
  assert.ok(!out.text.includes('guessed.org/doc'));
  assert.equal(out.strippedUrls.length, 4);
});

test('stripUnverifiedUrls preserves fenced code blocks, inline code, and local generated media links', () => {
  const verified = buildVerifiedUrlSet({});
  const input = [
    'Generated image: [Chart](/api/media/generated/gen-img-1-abc.png)',
    'Inline example: `https://api.example.com/v1`',
    '```ts',
    'await fetch("https://api.example.com/users");',
    '```',
    'Unverified prose link: (https://hallucinated.site/x)',
  ].join('\n');

  const out = stripUnverifiedUrls(input, verified);
  assert.ok(out.text.includes('/api/media/generated/gen-img-1-abc.png'));
  assert.ok(out.text.includes('`https://api.example.com/v1`'));
  assert.ok(out.text.includes('await fetch("https://api.example.com/users");'));
  assert.ok(!out.text.includes('hallucinated.site'));
  assert.ok(!out.text.includes('()'));
  assert.deepEqual(out.strippedUrls, ['https://hallucinated.site/x']);
});

test('stripUnverifiedUrls cleans dangling Hinglish/English link lead-in lines cleanly', () => {
  const verified = buildVerifiedUrlSet({});
  const input = [
    '**Archaeological Survey of India (ASI):**',
    'Aap zyada jaankari aur details ke liye yahan visit kar sakte hain: https://asi.nic.in/fake',
  ].join('\n');
  const out = stripUnverifiedUrls(input, verified);
  assert.equal(out.text, '**Archaeological Survey of India (ASI):**');
  assert.equal(out.strippedUrls.length, 1);
});

test('getNoLiveClockReply returns exact requested honesty strings per language', () => {
  assert.equal(getNoLiveClockReply('hindi'), 'मुझे सटीक समय नहीं पता, कृपया अपनी डिवाइस देखें।');
  assert.equal(getNoLiveClockReply('hinglish'), 'Mujhe sateek samay nahi pata, kripya apni device dekhein.');
  assert.equal(getNoLiveClockReply('english'), 'I don’t know the exact time — please check your device.');
});
