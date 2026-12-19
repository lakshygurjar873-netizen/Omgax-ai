import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADVANCED_FEATURES_MENU,
  VISIBLE_SECONDARY_FEATURES_MENU,
  getScreenHeaderTitle,
  shouldShowWelcomeScreen,
} from './uiNavigation';

test('VISIBLE_SECONDARY_FEATURES_MENU exposes only the 5 allowed tools and hides the 5 background capabilities', () => {
  assert.deepEqual(
    VISIBLE_SECONDARY_FEATURES_MENU.map((item) => item.id),
    ['research', 'vision', 'computer', 'market', 'settings']
  );

  assert.deepEqual(
    ADVANCED_FEATURES_MENU.map((item) => item.label),
    [
      'Deep Web Research',
      'Vision Studio',
      'Computer User',
      'Market & Trading',
      'Settings',
    ]
  );

  const hiddenIds = new Set([
    'personal_dashboard',
    'platform_hub',
    'agents',
    'education',
    'coding',
  ]);
  for (const item of VISIBLE_SECONDARY_FEATURES_MENU) {
    assert.equal(hiddenIds.has(item.id), false, `Hidden item ${item.id} leaked into visible menu`);
  }
});

test('shouldShowWelcomeScreen opens directly into new chat unless ?welcome=1 is passed', () => {
  assert.equal(shouldShowWelcomeScreen('', null), false);
  assert.equal(shouldShowWelcomeScreen('', 'true'), false);
  assert.equal(shouldShowWelcomeScreen('?autostart=1', null), false);
  assert.equal(shouldShowWelcomeScreen('?welcome=1', 'true'), true);
});

test('getScreenHeaderTitle maps Explore, Chat default, and every studio view cleanly', () => {
  assert.equal(getScreenHeaderTitle('chat'), 'OMEGAX AI');
  assert.equal(getScreenHeaderTitle('chat', 'New Intelligence Session'), 'OMEGAX AI');
  assert.equal(getScreenHeaderTitle('chat', 'Quantum Computing Notes'), 'Quantum Computing Notes');
  assert.equal(getScreenHeaderTitle('explore'), 'Explore');
  assert.equal(getScreenHeaderTitle('vision'), 'Vision Studio');
  assert.equal(getScreenHeaderTitle('live_vision'), 'Live Vision');
  assert.equal(getScreenHeaderTitle('computer'), 'Computer User');
  assert.equal(getScreenHeaderTitle('market'), 'Market & Trading');
  assert.equal(getScreenHeaderTitle('education'), 'Education Tutor');
  assert.equal(getScreenHeaderTitle('research'), 'Deep Web Research');
  assert.equal(getScreenHeaderTitle('coding'), 'AI Coding Assistant');
  assert.equal(getScreenHeaderTitle('personal_dashboard'), 'Personal Dashboard & Memory Hub');
  assert.equal(getScreenHeaderTitle('platform_hub'), 'Advanced Platform Features Hub');
  assert.equal(getScreenHeaderTitle('settings'), 'Settings');
});
