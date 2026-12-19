import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatLiveClockForTimezone,
  formatLiveContextBlock,
  isLiveClockTimeQuery,
  sanitizeLiveClientContext,
} from './liveContext';

test('isLiveClockTimeQuery detects Hindi, Hinglish, and English live clock/date questions', () => {
  assert.equal(isLiveClockTimeQuery('अभी कितने बजे हैं?'), true);
  assert.equal(isLiveClockTimeQuery('What time is it right now?'), true);
  assert.equal(isLiveClockTimeQuery('abhi kitne baje hain?'), true);
  assert.equal(isLiveClockTimeQuery('aaj kaun sa din hai?'), true);
  assert.equal(isLiveClockTimeQuery('time kya hua hai'), true);
  assert.equal(isLiveClockTimeQuery('Photosynthesis kya hota hai?'), false);
});

test('sanitizeLiveClientContext validates timezone and coordinates and rejects bad payloads', () => {
  const fixedNowMs = Date.parse('2026-12-19T14:00:00.000Z');
  assert.equal(sanitizeLiveClientContext(null, fixedNowMs), undefined);
  assert.equal(sanitizeLiveClientContext({ isoTimestamp: 'not-a-date', timezone: 'Asia/Kolkata' }, fixedNowMs), undefined);
  assert.equal(sanitizeLiveClientContext({ isoTimestamp: '2026-12-19T14:00:00.000Z', timezone: 'Bad/Zone' }, fixedNowMs), undefined);
  assert.equal(sanitizeLiveClientContext({ isoTimestamp: '2020-01-01T00:00:00.000Z', timezone: 'Asia/Kolkata' }, fixedNowMs), undefined);

  const valid = sanitizeLiveClientContext({
    isoTimestamp: '2026-12-19T14:00:00.000Z',
    timezone: 'Asia/Kolkata',
    locale: 'en-IN',
    localDate: '19 December 2026',
    localTime: '07:30:00 pm',
    weekday: 'Saturday',
    online: true,
    batteryPercent: 84.4,
    batteryCharging: false,
    geo: { latitude: 28.61391, longitude: 77.20902, accuracyM: 25.3 },
    geoPermissionState: 'granted',
  }, fixedNowMs);
  assert.ok(valid);
  assert.equal(valid.batteryPercent, 84);
  assert.equal(valid.geo?.latitude, 28.6139);
  assert.equal(valid.geo?.accuracyM, 25);
});

test('formatLiveContextBlock renders verified device clock and server IST/UTC fallback accurately', () => {
  const fixedDate = new Date('2026-12-19T15:00:00.000Z');
  const ist = formatLiveClockForTimezone(fixedDate, 'Asia/Kolkata', 'en-IN');
  assert.equal(ist.weekday, 'Saturday');
  assert.ok(ist.localTime.includes('08:30'));

  const serverOnly = formatLiveContextBlock(undefined, fixedDate);
  assert.ok(serverOnly.includes('Asia/Kolkata'));
  assert.ok(serverOnly.includes('UTC'));
  assert.ok(serverOnly.includes('08:30'));

  const withDevice = formatLiveContextBlock(
    {
      isoTimestamp: fixedDate.toISOString(),
      timezone: 'America/Los_Angeles',
      locale: 'en-US',
      localDate: 'December 19, 2026',
      localTime: '07:00:00 AM',
      weekday: 'Saturday',
      online: true,
      batteryPercent: 72,
      batteryCharging: true,
      geoPermissionState: 'prompt',
    },
    fixedDate
  );
  assert.ok(withDevice.includes('America/Los_Angeles'));
  assert.ok(withDevice.includes('72% (charging)'));
  assert.ok(withDevice.includes('browser permission not yet granted'));
});
