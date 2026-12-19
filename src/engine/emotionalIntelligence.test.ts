import test from 'node:test';
import assert from 'node:assert';
import { analyzeEmotionalContext } from './emotionalIntelligence';

test('Scenario 1: Aaj mera dil bahut dukha.', () => {
  const analysis = analyzeEmotionalContext('Aaj mera dil bahut dukha.');
  assert.strictEqual(analysis.primaryEmotion, 'sadness');
  assert.strictEqual(analysis.conversationMode, 'venting');
  assert.strictEqual(analysis.recommendedTone, 'gentle');
});

test('Scenario 2: Mujhe aaj bahut khushi ho rahi hai.', () => {
  const analysis = analyzeEmotionalContext('Mujhe aaj bahut khushi ho rahi hai.');
  assert.strictEqual(analysis.primaryEmotion, 'happiness');
  assert.strictEqual(analysis.recommendedTone, 'enthusiastic');
});

test('Scenario 3: Yaar, main ek problem mein phas gaya hoon.', () => {
  const analysis = analyzeEmotionalContext('Yaar, main ek problem mein phas gaya hoon.');
  assert.strictEqual(analysis.primaryEmotion, 'stress');
  assert.strictEqual(analysis.recommendedTone, 'manageable');
});

test('Scenario 4: Mujhe kisi se baat karni hai.', () => {
  const analysis = analyzeEmotionalContext('Mujhe kisi se baat karni hai.');
  assert.strictEqual(analysis.conversationMode, 'venting');
  assert.strictEqual(analysis.recommendedTone, 'gentle');
});

test('Scenario 5: Mujhe samajh nahi aa raha ki kya karun.', () => {
  const analysis = analyzeEmotionalContext('Mujhe samajh nahi aa raha ki kya karun.');
  assert.strictEqual(analysis.primaryEmotion, 'confusion');
  assert.strictEqual(analysis.recommendedTone, 'step_by_step');
});

test('Scenario 6: Why do people feel emotional pain?', () => {
  const analysis = analyzeEmotionalContext('Why do people feel emotional pain?');
  assert.strictEqual(analysis.primaryEmotion, 'curiosity');
  assert.strictEqual(analysis.conversationMode, 'learning');
});

test('Scenario 7: Explain the science of sadness with research.', () => {
  const analysis = analyzeEmotionalContext('Explain the science of sadness with research.');
  assert.strictEqual(analysis.conversationMode, 'learning');
});

test('Scenario 8: Bas normal baat karo, advice mat dena.', () => {
  const analysis = analyzeEmotionalContext('Bas normal baat karo, advice mat dena.');
  assert.strictEqual(analysis.conversationMode, 'venting');
  assert.strictEqual(analysis.recommendedTone, 'natural');
});

test('Scenario 9: Meri baat pehle poori suno.', () => {
  const analysis = analyzeEmotionalContext('Meri baat pehle poori suno.');
  assert.strictEqual(analysis.conversationMode, 'venting');
});

test('Scenario 10: Ab mujhe iska practical solution batao.', () => {
  const analysis = analyzeEmotionalContext('Ab mujhe iska practical solution batao.');
  assert.strictEqual(analysis.conversationMode, 'advice');
});
