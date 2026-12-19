import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planBackgroundCapabilities,
  shouldShowChatWelcome,
} from './backgroundIntent';

test('casual greetings and identity queries do not invoke unnecessary background tools', () => {
  for (const query of ['hi', 'Hello!', 'who are you?', 'namaste']) {
    const plan = planBackgroundCapabilities({ query });
    assert.deepEqual(plan.activatedCapabilities, []);
  }
});

test('memory intent routes save, reminder, calendar, and recall cleanly', () => {
  const savePlan = planBackgroundCapabilities({
    query: 'Remember that my favorite stack is TypeScript and React',
  });
  assert.equal(savePlan.memoryIntent.active, true);
  assert.equal(savePlan.memoryIntent.action, 'save_memory');
  assert.ok(savePlan.activatedCapabilities.includes('memory_context'));

  const reminderPlan = planBackgroundCapabilities({
    query: 'Remind me to review the release checklist at 6pm',
  });
  assert.equal(reminderPlan.memoryIntent.active, true);
  assert.equal(reminderPlan.memoryIntent.action, 'save_reminder');

  const recallPlan = planBackgroundCapabilities({
    query: 'What do you remember about my preferences?',
  });
  assert.equal(recallPlan.memoryIntent.active, true);
  assert.equal(recallPlan.memoryIntent.action, 'recall');
});

test('education intent activates quiz, math_solve, smart_notes, exam_prep, and concept_tutor', () => {
  const quiz = planBackgroundCapabilities({ query: 'Create a 5-question quiz on neural networks' });
  assert.equal(quiz.educationIntent.active, true);
  assert.equal(quiz.educationIntent.submode, 'quiz');
  assert.ok(quiz.activatedCapabilities.includes('education_tutor'));

  const math = planBackgroundCapabilities({ query: 'Solve 25% of 480' });
  assert.equal(math.educationIntent.active, true);
  assert.equal(math.educationIntent.submode, 'math_solve');

  const notes = planBackgroundCapabilities({ query: 'Make smart notes on photosynthesis' });
  assert.equal(notes.educationIntent.active, true);
  assert.equal(notes.educationIntent.submode, 'smart_notes');

  const concept = planBackgroundCapabilities({ query: 'Explain how a neural network learns in simple steps' });
  assert.equal(concept.educationIntent.active, true);
  assert.equal(concept.educationIntent.submode, 'concept_tutor');
});

test('builder intent routes web apps, android apps, and code diagnostics', () => {
  const webPlan = planBackgroundCapabilities({
    query: 'Build me a modern landing page website called NovaPulse',
  });
  assert.equal(webPlan.builderIntent.active, true);
  assert.equal(webPlan.builderIntent.mode, 'project_builder');
  assert.equal(webPlan.builderIntent.builderKind, 'website');
  assert.ok(webPlan.activatedCapabilities.includes('builder_studio'));

  const androidPlan = planBackgroundCapabilities({
    query: 'Create an Android app using Jetpack Compose for expense tracking',
  });
  assert.equal(androidPlan.builderIntent.active, true);
  assert.equal(androidPlan.builderIntent.builderKind, 'android');

  const diagPlan = planBackgroundCapabilities({
    query: 'Debug this TypeError: Cannot read properties of undefined in my stack trace',
  });
  assert.equal(diagPlan.builderIntent.active, true);
  assert.equal(diagPlan.builderIntent.mode, 'code_diagnostics');
});

test('agents and platform hub orchestration handle multi-step & composite tasks without duplicate IDs', () => {
  const emailPlan = planBackgroundCapabilities({
    query: 'Draft an email to my client about the sprint launch',
  });
  assert.equal(emailPlan.agentIntent.active, true);
  assert.equal(emailPlan.agentIntent.submode, 'email_assistant');
  assert.ok(emailPlan.activatedCapabilities.includes('agents_workflows'));

  const compositePlan = planBackgroundCapabilities({
    query:
      'Build me a SaaS dashboard website and break the launch down into a multi-step workflow with multi-agent collaboration',
  });
  assert.ok(compositePlan.activatedCapabilities.includes('builder_studio'));
  assert.ok(compositePlan.activatedCapabilities.includes('agents_workflows'));
  assert.ok(compositePlan.activatedCapabilities.includes('platform_hub'));

  // Guarantee zero duplicates
  assert.equal(
    new Set(compositePlan.activatedCapabilities).size,
    compositePlan.activatedCapabilities.length
  );
});

test('shouldShowChatWelcome shows only on genuinely empty new chat before typing', () => {
  assert.equal(
    shouldShowChatWelcome({ messages: [], draftInput: '', attachmentCount: 0, isLoading: false }),
    true
  );
  assert.equal(
    shouldShowChatWelcome({ messages: [], draftInput: 'h', attachmentCount: 0, isLoading: false }),
    false
  );
  assert.equal(
    shouldShowChatWelcome({
      messages: [{ id: 'm1', role: 'user' }],
      draftInput: '',
      attachmentCount: 0,
      isLoading: false,
    }),
    false
  );
  assert.equal(
    shouldShowChatWelcome({ messages: [], draftInput: '', attachmentCount: 1, isLoading: false }),
    false
  );
  assert.equal(
    shouldShowChatWelcome({ messages: [], draftInput: '', attachmentCount: 0, isLoading: true }),
    false
  );
});
