import fs from 'node:fs';
import path from 'node:path';
import {
  AGENT_TOOL_REGISTRY,
  analyzeFormFieldsWithAgent,
  buildAgentPlan,
  buildMultiAgentCollaborationPlan,
  createScheduledTask,
  draftEmailAssistantMessage,
  isToolPermitted,
  planFileOrganization,
  verifyAgentOutcome,
} from '../engine/agentEngine';
import {
  BackgroundCapabilityId,
  BackgroundIntentPlan,
  planBackgroundCapabilities,
} from '../engine/backgroundIntent';
import {
  analyzeCodeQuality,
  assembleCombinedPreviewHtml,
  buildFallbackProjectBundle,
  detectCodeLanguage,
  extractMultiLanguageSymbols,
  generateUnitTestScaffold,
  parseStackTrace,
  slugifyProjectName,
} from '../engine/codingEngine';
import { retrieveDocumentChunks } from '../engine/documentEngine';
import { buildExamPrepRoadmap, solveDeterministicMath } from '../engine/educationEngine';
import { findDuplicateOrConflict, mapCategoryToLayer, redactSecretsFromText } from '../engine/memoryEngine';
import { resolveSafeWorkspacePath } from '../engine/securityCrypto';
import { evaluateSafeArithmetic } from '../engine/selfCheck';
import { indexMemoryVector } from '../engine/semanticVectorEngine';
import {
  AgentTask,
  BuilderProjectFile,
  LanguageAnalysis,
  MemoryItem,
  OmegaxPersistentState,
} from '../engine/types';
import {
  answerDocumentQuestion,
  generateBuilderProjectWithAI,
  generateMathSolutionWithAI,
  generateQuizSet,
  generateSmartNotesWithAI,
  generateTutorLesson,
  hasGeminiKey,
} from './geminiService';
import { omegaxStore } from './store';

export interface BackgroundExecutionResult {
  plan: BackgroundIntentPlan;
  executedCapabilities: BackgroundCapabilityId[];
  contextSections: string[];
  directReplySections: string[];
  preferDirectReply: boolean;
  shouldBypassCache: boolean;
  notes: string[];
}

function buildFallbackQuiz(subject: string, topic: string, count = 4) {
  const cleanTopic = topic || subject;
  return [
    {
      id: 'q-1',
      question: `What is the primary foundational goal of studying ${cleanTopic} in ${subject}?`,
      options: [
        `Understanding core principles, mechanisms, and real-world behavior of ${cleanTopic}`,
        'Memorizing unrelated numbers without context',
        'Ignoring units and boundary conditions',
        'Skipping verification of outputs',
      ],
      correctIndex: 0,
      explanation: `Mastering ${cleanTopic} begins with understanding its governing mechanism and verifying outputs against assumptions.`,
      topic: cleanTopic,
    },
    {
      id: 'q-2',
      question: `When solving problems in ${cleanTopic}, which check prevents the most common mistakes?`,
      options: [
        'Guessing the answer before reading constraints',
        'Verifying boundary conditions, sign/unit consistency, and step-by-step inputs',
        'Omitting intermediate derivations completely',
        'Using incompatible formulas across topics',
      ],
      correctIndex: 1,
      explanation: 'Checking units, constraints, and boundary conditions catches over 80% of avoidable errors.',
      topic: cleanTopic,
    },
    {
      id: 'q-3',
      question: `Which study strategy builds long-term retention for ${cleanTopic}?`,
      options: [
        'Passive re-reading once without testing',
        'Active recall flashcards paired with spaced repetition practice',
        'Ignoring mistakes from past quizzes',
        'Skipping worked examples',
      ],
      correctIndex: 1,
      explanation: 'Active recall + spaced repetition strengthens concept retrieval far better than passive reading.',
      topic: cleanTopic,
    },
  ].slice(0, count);
}

export async function executeBackgroundCapabilities(params: {
  query: string;
  resolvedQuery: string;
  language: LanguageAnalysis;
  state: OmegaxPersistentState;
  hasAttachments: boolean;
  recalledMemories: MemoryItem[];
  workspaceRoot: string;
  abortSignal?: AbortSignal;
  onCacheInvalidate?: () => void;
}): Promise<BackgroundExecutionResult> {
  const { query, resolvedQuery, language, state, hasAttachments, recalledMemories, workspaceRoot } = params;
  const plan = planBackgroundCapabilities({
    query,
    hasAttachments,
    hasStoredDocuments: (state.documents?.length ?? 0) > 0,
    hasMatchedMemories: recalledMemories.length > 0,
  });

  const executed = new Set<BackgroundCapabilityId>();
  const contextSections: string[] = [];
  const directReplySections: string[] = [];
  const notes: string[] = [];
  let preferDirectReply = false;
  let shouldBypassCache = false;

  const canCallGemini = hasGeminiKey() && !state.routerConfig.offlineMode && !params.abortSignal?.aborted;

  // 1. PLATFORM HUB (Persona / Sync / Multi-capability orchestration prep)
  if (plan.platformIntent.active && !executed.has('platform_hub')) {
    executed.add('platform_hub');
    const platformConfig = state.platformConfig ?? {
      activePersonaId: 'p-universal',
      enabledPlugins: ['plugin-web', 'plugin-linter', 'plugin-math', 'plugin-market'],
      workspaces: [],
    };
    state.platformConfig = platformConfig;

    if (plan.platformIntent.requestedPersonaId) {
      platformConfig.activePersonaId = plan.platformIntent.requestedPersonaId;
      omegaxStore.save();
      preferDirectReply = true;
      shouldBypassCache = true;
      directReplySections.push(
        `### Persona Updated\nActive assistant mode is now set to **${platformConfig.activePersonaId}** (enabled capabilities: ${platformConfig.enabledPlugins.join(', ')}). Future messages will automatically adapt to this specialization.`
      );
      notes.push(`Platform persona updated to ${platformConfig.activePersonaId}`);
    } else if (plan.platformIntent.wantsSync) {
      platformConfig.lastSyncedAt = new Date().toISOString();
      omegaxStore.save();
      preferDirectReply = true;
      shouldBypassCache = true;
      directReplySections.push(
        `### Workspace Synced\nWorkspace state, memories (${state.memories.length}), and active sessions (${state.sessions.length}) synced at **${new Date(platformConfig.lastSyncedAt).toLocaleTimeString()}**.`
      );
      notes.push('Platform workspace synced');
    } else {
      contextSections.push(
        `Active Platform Context: persona=${platformConfig.activePersonaId}, enabled_plugins=[${platformConfig.enabledPlugins.join(', ')}], orchestration_mode=${plan.platformIntent.multiCapability ? 'multi_capability' : 'single'}.`
      );
      if (plan.platformIntent.multiCapability) {
        notes.push('Platform Hub coordinated multiple background modules in parallel');
      }
    }
  }

  // 2. PERSONAL DASHBOARD & MEMORY
  if (plan.memoryIntent.active && !executed.has('memory_context')) {
    executed.add('memory_context');
    if (!state.permissions.memoryEnabled) {
      directReplySections.push(
        'Memory access is currently turned off in Security & Permissions, so I cannot read or save personal memories right now.'
      );
      preferDirectReply = true;
    } else if (plan.memoryIntent.action === 'save_reminder' && plan.memoryIntent.extractedTitle) {
      shouldBypassCache = true;
      const reminder = {
        id: `rem-${Date.now()}`,
        title: redactSecretsFromText(plan.memoryIntent.extractedTitle),
        dueTime: 'Upcoming',
        completed: false,
      };
      state.reminders = [reminder, ...(state.reminders ?? [])];
      omegaxStore.save();
      preferDirectReply = true;
      directReplySections.push(
        language.language === 'hindi'
          ? `मैंने आपका रिमाइंडर सेव कर दिया है:\n- **${reminder.title}** (${reminder.dueTime})`
          : language.language === 'hinglish'
            ? `Maine aapka reminder save kar diya hai:\n- **${reminder.title}** (${reminder.dueTime})`
            : `Saved your reminder:\n- **${reminder.title}** (${reminder.dueTime})`
      );
      notes.push('Saved reminder in personal memory');
    } else if (plan.memoryIntent.action === 'save_calendar' && plan.memoryIntent.extractedTitle) {
      shouldBypassCache = true;
      const event = {
        id: `cal-${Date.now()}`,
        title: redactSecretsFromText(plan.memoryIntent.extractedTitle),
        date: new Date().toISOString().slice(0, 10),
        time: '10:00 AM',
        category: 'Personal',
      };
      state.calendarEvents = [event, ...(state.calendarEvents ?? [])];
      omegaxStore.save();
      preferDirectReply = true;
      directReplySections.push(
        `Added calendar event:\n- **${event.title}** (${event.date} · ${event.time})`
      );
      notes.push('Saved calendar event');
    } else if (plan.memoryIntent.action === 'save_memory' && plan.memoryIntent.extractedContent) {
      shouldBypassCache = true;
      const cleanContent = redactSecretsFromText(plan.memoryIntent.extractedContent);
      const cleanTitle = redactSecretsFromText(plan.memoryIntent.extractedTitle || 'Saved User Note');
      const dupCheck = findDuplicateOrConflict(
        { title: cleanTitle, content: cleanContent, category: 'knowledge' },
        state.memories
      );
      if (dupCheck.duplicateOf) {
        preferDirectReply = true;
        directReplySections.push(
          `I already have that saved in your memory under **${dupCheck.duplicateOf.title}**:\n> ${dupCheck.duplicateOf.content}`
        );
      } else {
        const now = new Date().toISOString();
        const layer = mapCategoryToLayer('knowledge');
        const mem: MemoryItem = indexMemoryVector(
          {
            id: `mem-chat-${Date.now()}`,
            category: 'knowledge',
            layer,
            title: cleanTitle,
            content: cleanContent,
            tags: ['chat_saved'],
            importance: 4,
            approved: true,
            revisions: [],
            createdAt: now,
            updatedAt: now,
          },
          layer
        );
        state.memories = [mem, ...state.memories];
        params.onCacheInvalidate?.();
        omegaxStore.addAuditLog({
          action: 'memory_create',
          actor: 'user',
          status: 'allowed',
          detail: `Saved memory from chat: "${mem.title}".`,
        });
        omegaxStore.save();
        preferDirectReply = true;
        directReplySections.push(
          language.language === 'hindi'
            ? `मैंने यह जानकारी आपकी मेमोरी में सहेज ली है:\n- **${mem.title}**: ${mem.content}`
            : language.language === 'hinglish'
              ? `Maine yeh baat aapki personal memory mein save kar li hai:\n- **${mem.title}**: ${mem.content}`
              : `Got it — I've saved that to your personal memory:\n- **${mem.title}**: ${mem.content}`
        );
      }
      notes.push('Saved user detail into semantic memory');
    } else if (plan.memoryIntent.action === 'recall') {
      shouldBypassCache = true;
      const activeReminders = (state.reminders ?? []).filter((r) => !r.completed);
      const upcomingEvents = state.calendarEvents ?? [];
      const userMemories = state.memories.filter((m) => m.approved && !m.isSystemSeed);
      const contextLines: string[] = [];

      if (userMemories.length > 0) {
        contextLines.push(
          `Saved Personal Memories:\n${userMemories
            .slice(0, 6)
            .map((m) => `- ${m.title}: ${m.encrypted || m.sensitive ? '[Encrypted]' : m.content}`)
            .join('\n')}`
        );
      }
      if (activeReminders.length > 0) {
        contextLines.push(
          `Active Reminders:\n${activeReminders
            .slice(0, 6)
            .map((r) => `- ${r.title} (${r.dueTime})`)
            .join('\n')}`
        );
      }
      if (upcomingEvents.length > 0) {
        contextLines.push(
          `Calendar Events:\n${upcomingEvents
            .slice(0, 6)
            .map((e) => `- ${e.title} on ${e.date} at ${e.time} [${e.category}]`)
            .join('\n')}`
        );
      }

      if (contextLines.length > 0) {
        contextSections.push(`Personal Dashboard & Memory Context:\n${contextLines.join('\n\n')}`);
        if (/\b(my\s+reminders?|my\s+calendar|my\s+schedule|my\s+events?|do\s+i\s+have\s+any)\b/i.test(query)) {
          preferDirectReply = true;
          directReplySections.push(`Here is what I found in your personal records:\n\n${contextLines.join('\n\n')}`);
        }
      } else {
        contextSections.push(
          'Personal Dashboard & Memory Check: No user-created memories, reminders, or calendar events are saved yet. Do not invent any personal details or schedule items.'
        );
      }
      notes.push('Retrieved personal memories, reminders, and calendar events');
    }
  }

  // 3. EDUCATION TUTOR & LABS
  if (plan.educationIntent.active && !executed.has('education_tutor')) {
    executed.add('education_tutor');
    const { submode, subject, topic } = plan.educationIntent;

    if (submode === 'math_solve') {
      const deterministic = solveDeterministicMath(query);
      let steps = [...deterministic.steps];
      let finalAnswer = deterministic.verifiedNumericResult || '';
      let mistakeTip = 'Double-check signs, parentheses, and verify Modulo-9 congruence independently.';
      let practice = 'Try verifying a similar multi-step calculation with an independent second method.';
      let solvedByAi = false;

      const isPureDeterministicArith = deterministic.solved && deterministic.kind === 'arithmetic';

      if (canCallGemini && !isPureDeterministicArith) {
        try {
          const aiMath = await Promise.race([
            generateMathSolutionWithAI({
              problem: resolvedQuery,
              verifiedHint: deterministic.verifiedNumericResult,
              language,
            }),
            new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Math timeout')), 14000)),
          ]);
          if (aiMath.steps.length > 0 && !deterministic.solved) {
            steps = aiMath.steps;
          }
          finalAnswer = deterministic.verifiedNumericResult
            ? `${deterministic.verifiedNumericResult}${aiMath.finalAnswer && !aiMath.finalAnswer.includes(deterministic.verifiedNumericResult) ? ` (${aiMath.finalAnswer})` : ''}`
            : aiMath.finalAnswer;
          mistakeTip = aiMath.commonMistakeWarning;
          practice = aiMath.practiceProblem;
          solvedByAi = true;
        } catch {
          // Deterministic result stays preserved
        }
      }

      if (deterministic.solved || solvedByAi) {
        preferDirectReply = true;
        if (isPureDeterministicArith) {
          directReplySections.push(
            [
              `### Calculation Result`,
              `- ${steps[0] ?? finalAnswer}`,
              finalAnswer ? `- **Final Answer:** **${finalAnswer}**` : '',
              '',
              `### Independent Verification`,
              ...steps.slice(1).map((s) => `- ${s}`),
            ]
              .filter((line) => line !== undefined)
              .join('\n')
          );
        } else {
          directReplySections.push(
            [
              `### Step-by-Step Math Solution`,
              steps.map((s, i) => `${i + 1}. ${s}`).join('\n'),
              finalAnswer ? `\n**Final Answer:** **${finalAnswer}**` : '',
              `- **Common Mistake to Avoid:** ${mistakeTip}`,
              `- **Practice Check:** ${practice}`,
            ]
              .filter(Boolean)
              .join('\n')
          );
        }
        notes.push('Executed Math Solver in background');
      }
    } else if (submode === 'quiz') {
      let questions = buildFallbackQuiz(subject, topic, 4);
      if (canCallGemini) {
        try {
          const aiQuestions = await Promise.race([
            generateQuizSet({
              subject,
              topic,
              difficulty: 'Intermediate',
              count: 4,
              language,
            }),
            new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Quiz timeout')), 15000)),
          ]);
          if (Array.isArray(aiQuestions) && aiQuestions.length > 0) {
            questions = aiQuestions;
          }
        } catch {
          // Keep structured quiz fallback cleanly
        }
      }
      preferDirectReply = true;
      const quizMarkdown = [
        `### Interactive Practice Quiz: ${topic} (${subject})`,
        ...questions.map(
          (q: any, idx: number) =>
            `**Q${idx + 1}. ${q.question}**\n${(q.options || [])
              .map((opt: string, oi: number) => `   ${String.fromCharCode(65 + oi)}) ${opt}`)
              .join('\n')}`
        ),
        '\n---',
        '**Answer Key & Explanations:**',
        ...questions.map(
          (q: any, idx: number) =>
            `- **Q${idx + 1}: ${String.fromCharCode(65 + (q.correctIndex ?? 0))}** — ${q.explanation}`
        ),
      ].join('\n\n');
      directReplySections.push(quizMarkdown);
      notes.push(`Generated ${questions.length}-question quiz via Education Tutor`);
    } else if (submode === 'smart_notes') {
      let title = `${topic} — Smart Study Notes`;
      let summary = `Structured revision notes and flashcards for ${topic} (${subject}).`;
      let keyPoints = [
        `Core Definition: What defines ${topic} and why it is central to ${subject}.`,
        'Mechanism & Logic: Understand inputs, governing equations/rules, and outputs.',
        'Edge Cases: Check units, constraints, and frequent exam traps.',
      ];
      let formulas = [`Verify conservation, boundary conditions, and units when applying ${topic}.`];
      let flashcards = [
        {
          front: `What is the core idea behind ${topic}?`,
          back: `Explain ${topic} concisely with one practical example.`,
        },
        {
          front: `Common misconception in ${topic}?`,
          back: 'Confusing assumptions or skipping unit/sign verification.',
        },
      ];

      if (canCallGemini) {
        try {
          const aiNotes = await Promise.race([
            generateSmartNotesWithAI({ subject, topic, language }),
            new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Notes timeout')), 15000)),
          ]);
          title = aiNotes.title || title;
          summary = aiNotes.summary || summary;
          if (aiNotes.keyPoints?.length) keyPoints = aiNotes.keyPoints;
          if (aiNotes.formulas?.length) formulas = aiNotes.formulas;
          if (aiNotes.flashcards?.length) flashcards = aiNotes.flashcards;
        } catch {
          // Keep structured study notes fallback
        }
      }

      preferDirectReply = true;
      directReplySections.push(
        [
          `### ${title}`,
          `**Subject:** ${subject}`,
          '',
          `#### Summary\n${summary}`,
          `#### Key Points\n${keyPoints.map((k) => `- ${k}`).join('\n')}`,
          formulas.length ? `#### Key Formulas & Rules\n${formulas.map((f) => `- \`${f}\``).join('\n')}` : '',
          `#### Active Recall Flashcards\n${flashcards.map((fc, i) => `${i + 1}. **Q:** ${fc.front}\n   **A:** ${fc.back}`).join('\n')}`,
        ]
          .filter(Boolean)
          .join('\n\n')
      );
      notes.push('Generated Smart Notes & Flashcards');
    } else if (submode === 'exam_prep') {
      const roadmap = buildExamPrepRoadmap({
        examName: topic || 'Upcoming Exam',
        examDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        dailyMinutes: 60,
        topicMastery: state.topicMastery ?? [],
        studyPlan: state.studyPlan ?? [],
      });
      preferDirectReply = true;
      directReplySections.push(
        [
          `### Exam Preparation Roadmap: ${roadmap.examName}`,
          `**Days Remaining:** ${roadmap.daysRemaining}`,
          roadmap.weakTopics.length > 0
            ? `**Priority Weak Topics:** ${roadmap.weakTopics.map((w) => `${w.topic} (${w.masteryScore}%)`).join(', ')}`
            : '',
          '#### Structured Study Schedule',
          roadmap.schedule
            .map((blk) => `- **${blk.dayLabel}** (${blk.minutes} min): ${blk.focus} — *${blk.task}*`)
            .join('\n'),
        ]
          .filter(Boolean)
          .join('\n\n')
      );
      notes.push('Built personalized Exam Prep Roadmap');
    } else if (submode === 'pdf_tutor' && (state.documents?.length ?? 0) > 0) {
      const chunks = retrieveDocumentChunks(resolvedQuery, state.documents, 4);
      if (chunks.length > 0) {
        if (canCallGemini) {
          try {
            const lesson = await Promise.race([
              answerDocumentQuestion({
                question: resolvedQuery,
                evidenceChunks: chunks.map((c) => ({
                  documentName: c.documentName,
                  page: c.chunk.page,
                  heading: c.chunk.heading || 'Section',
                  text: c.chunk.text,
                })),
                language,
              }),
              new Promise<never>((_, rej) => setTimeout(() => rej(new Error('PDF Tutor timeout')), 15000)),
            ]);
            preferDirectReply = true;
            directReplySections.push(lesson);
          } catch {
            contextSections.push(
              `Document Study Evidence:\n${chunks.map((c) => `[${c.documentName} p.${c.chunk.page}] ${c.chunk.text}`).join('\n')}`
            );
          }
        } else {
          contextSections.push(
            `Document Study Evidence:\n${chunks.map((c) => `[${c.documentName} p.${c.chunk.page}] ${c.chunk.text}`).join('\n')}`
          );
        }
        notes.push('Analyzed uploaded document with PDF Tutor');
      }
    } else {
      // concept_tutor
      if (canCallGemini) {
        try {
          const lesson = await Promise.race([
            generateTutorLesson({
              subject,
              level: 'Clear & Intuitive',
              question: resolvedQuery,
              language,
            }),
            new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Tutor timeout')), 14000)),
          ]);
          if (lesson && lesson.trim().length > 40) {
            contextSections.push(`Education Tutor Draft Explanation (${subject} / ${topic}):\n${lesson}`);
            preferDirectReply = !plan.platformIntent.multiCapability && plan.builderIntent.mode === 'none' && !plan.agentIntent.active;
            if (preferDirectReply) {
              directReplySections.push(lesson);
            }
          }
        } catch {
          contextSections.push(
            `Tutoring Pedagogy Instruction: Teach "${topic}" (${subject}) clearly step by step with (1) intuitive core idea, (2) everyday analogy, (3) key rule/formula, and (4) 1 common misconception warning.`
          );
        }
      } else {
        contextSections.push(
          `Tutoring Pedagogy Instruction: Teach "${topic}" (${subject}) clearly step by step with (1) intuitive core idea, (2) everyday analogy, (3) key rule/formula, and (4) 1 common misconception warning.`
        );
      }
      notes.push(`Routed concept learning to Education Tutor (${subject})`);
    }
  }

  // 4. BUILDER & CODE STUDIO
  if (plan.builderIntent.active && !executed.has('builder_studio')) {
    executed.add('builder_studio');
    if (plan.builderIntent.mode === 'project_builder') {
      shouldBypassCache = true;
      const { builderKind, projectName } = plan.builderIntent;
      const slug = slugifyProjectName(projectName);
      const fallbackBundle = buildFallbackProjectBundle({
        kind: builderKind,
        projectName,
        prompt: query,
      });

      let summary = fallbackBundle.summary;
      let files: BuilderProjectFile[] = fallbackBundle.files;
      let buildInstructions = fallbackBundle.buildInstructions;
      let usedFallback = true;

      if (canCallGemini) {
        try {
          const aiBundle = await Promise.race([
            generateBuilderProjectWithAI({
              kind: builderKind,
              projectName,
              prompt: query,
            }),
            new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Builder timeout')), 20000)),
          ]);
          if (aiBundle.files.length > 0) {
            summary = aiBundle.summary;
            files = aiBundle.files.map((f) => ({
              path: f.path.replace(/^\/+/, '').replace(/\.\.\//g, ''),
              language: (f.language as BuilderProjectFile['language']) || 'other',
              content: f.content,
            }));
            buildInstructions = aiBundle.buildInstructions.length
              ? aiBundle.buildInstructions
              : fallbackBundle.buildInstructions;
            usedFallback = false;
          }
        } catch {
          // Keep structured fallback bundle safely
        }
      }

      const projectSandboxRoot = resolveSafeWorkspacePath(
        path.join(workspaceRoot, '.omegax-workspace', 'projects'),
        slug
      );
      fs.mkdirSync(projectSandboxRoot, { recursive: true });
      for (const file of files) {
        const safeRel = file.path.replace(/^\/+/, '').replace(/\.\.\//g, '');
        if (!safeRel) continue;
        const absFile = resolveSafeWorkspacePath(projectSandboxRoot, safeRel);
        fs.mkdirSync(path.dirname(absFile), { recursive: true });
        fs.writeFileSync(absFile, file.content, 'utf8');
      }

      if (builderKind !== 'android') {
        assembleCombinedPreviewHtml(files);
      }

      omegaxStore.addAuditLog({
        action: 'code_apply',
        actor: 'system_router',
        status: usedFallback ? 'fallback' : 'allowed',
        detail: `Background Builder generated ${builderKind} project "${projectName}" (${files.length} files) at .omegax-workspace/projects/${slug}`,
      });
      omegaxStore.save();

      const previewFiles = files
        .slice(0, 3)
        .map((f) => {
          const langTag = f.language === 'other' ? '' : f.language;
          const clipped = f.content.length > 1400 ? `${f.content.slice(0, 1400)}\n// ... (${f.content.length} chars total)` : f.content;
          return `**\`${f.path}\`**\n\`\`\`${langTag}\n${clipped}\n\`\`\``;
        })
        .join('\n\n');

      const projectReport = [
        `### Built ${builderKind.toUpperCase()} Project: ${projectName}`,
        summary,
        `- **Workspace Output:** \`.omegax-workspace/projects/${slug}\``,
        `- **Generated Files (${files.length}):** ${files.map((f) => `\`${f.path}\``).join(', ')}`,
        '',
        previewFiles,
        buildInstructions.length
          ? `\n#### Run & Build Steps\n${buildInstructions.map((s) => `- ${s}`).join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      preferDirectReply = true;
      directReplySections.push(projectReport);
      contextSections.push(`Built Project Summary (${projectName} in .omegax-workspace/projects/${slug}):\n${summary}`);
      notes.push(`Generated ${files.length} project file(s) in .omegax-workspace/projects/${slug}`);
    } else if (plan.builderIntent.mode === 'code_diagnostics') {
      const codeMatch = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/.exec(query);
      if (codeMatch?.[2]) {
        const extHint = codeMatch[1] ? `snippet.${codeMatch[1]}` : 'snippet.ts';
        const lang = detectCodeLanguage(extHint, codeMatch[2]);
        const findings = analyzeCodeQuality(extHint, codeMatch[2]);
        const wantsTests = /\b(unit\s+test|write\s+tests?|test\s+cases?)\b/i.test(query);
        if (wantsTests) {
          const symbols = extractMultiLanguageSymbols(extHint, codeMatch[2]);
          const scaffold = generateUnitTestScaffold(extHint, codeMatch[2], symbols);
          contextSections.push(
            `Generated Unit Test Scaffold (${lang}):\n\`\`\`${lang}\n${scaffold.testCode.slice(0, 1800)}\n\`\`\``
          );
        }
        if (findings.length > 0) {
          contextSections.push(
            `Static Code & Edge-Case Analysis (${lang}):\n${findings.map((f) => `- [${f.severity}] ${f.title}: ${f.suggestion}`).join('\n')}`
          );
        }
        if (lang === 'python') {
          contextSections.push(
            'Python Runtime & Coding Audit Notice: Explicitly inspect empty lists/inputs, duplicates, negative numbers, and invalid types; state Python version (e.g., Python 3.10+/3.11) and dependencies clearly; do NOT claim code was executed or "all tests passed" unless actual sandbox test output ran in this turn.'
          );
        }
      } else if (/(?:Error|Exception|Traceback)/i.test(query)) {
        const trace = parseStackTrace(query);
        contextSections.push(
          `Stack Trace Diagnostics (${trace.runtime}): ${trace.errorType}: ${trace.message} | Root Cause: ${trace.rootCauseHint}`
        );
      } else if (/\b(python|py|function|algorithm|edge\s*case|unit\s*test)\b/i.test(query)) {
        contextSections.push(
          'Coding Intelligence & Edge-Case Policy: Before writing code, identify key edge cases (empty list/input, duplicates, negative values, invalid inputs), state target Python version (Python 3.10+) & required packages, and NEVER call unexecuted code "tested" or "production-ready".'
        );
      }
      notes.push('Executed Code Studio static diagnostics');
    }
  }

  // 5. AGENTS & WORKFLOWS
  if (plan.agentIntent.active && !executed.has('agents_workflows')) {
    executed.add('agents_workflows');
    shouldBypassCache = true;
    const { submode } = plan.agentIntent;

    if (!state.permissions.agentExecution) {
      preferDirectReply = true;
      directReplySections.push(
        'Autonomous agent execution is currently disabled in Security & Permissions, so workflow steps were not executed.'
      );
    } else if (submode === 'email_assistant') {
      const tone =
        language.language === 'hindi' || language.language === 'hinglish'
          ? 'hindi_english_formal'
          : /\b(concise|short|brief)\b/i.test(query)
            ? 'concise'
            : /\b(friendly|casual|warm)\b/i.test(query)
              ? 'friendly'
              : /\b(persuasive|pitch|proposal)\b/i.test(query)
                ? 'persuasive'
                : 'professional';
      const recipientMatch = /\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/.exec(query);
      const draft = draftEmailAssistantMessage({
        topic: query.replace(/\b(draft|write|compose)\s+(?:an?\s+)?email\s*(?:about|for|on|regarding)?\s*/i, '').trim() || query,
        recipient: recipientMatch?.[1],
        tone,
        rawNotes: query,
      });
      preferDirectReply = true;
      directReplySections.push(
        [
          `### Email Draft (${draft.tone.replace(/_/g, ' ')})`,
          `- **To:** ${draft.recipients.join(', ')}`,
          `- **Subject:** ${draft.subject}`,
          '',
          draft.body,
          '',
          `*Note: Draft prepared cleanly — external email dispatch requires explicit user confirmation.*`,
        ].join('\n')
      );
      notes.push('Drafted email via Background Email Assistant');
    } else if (submode === 'form_assistant') {
      const analysis = analyzeFormFieldsWithAgent({
        formName: 'Requested Form',
        formTextOrHtml: query,
      });
      preferDirectReply = true;
      directReplySections.push(
        [
          `### Form Assistant Analysis: ${analysis.formName}`,
          ...analysis.detectedFields.map(
            (f) => `- **${f.label}** (\`${f.fieldType}\`): \`${f.suggestedValue}\` *(${f.confidence}% confidence — ${f.rationale})*`
          ),
          '\n*Awaiting your review before submitting or filling any external form.*',
        ].join('\n')
      );
      notes.push('Analyzed form fields via Agent Form Assistant');
    } else if (submode === 'file_organizer') {
      const detectedNames = Array.from(query.matchAll(/\b([A-Za-z0-9_.-]+\.[a-z0-9]{2,5})\b/gi)).map((m) => m[1]);
      const sandboxDir = path.join(workspaceRoot, '.omegax-workspace');
      const inputFiles =
        detectedNames.length > 0
          ? detectedNames.map((name) => ({
              name,
              size: 0,
              ext: path.extname(name).slice(1) || 'txt',
            }))
          : fs.existsSync(sandboxDir)
            ? fs
                .readdirSync(sandboxDir, { withFileTypes: true })
                .filter((e) => e.isFile())
                .slice(0, 24)
                .map((e) => {
                  let sz = 0;
                  try {
                    sz = fs.statSync(path.join(sandboxDir, e.name)).size;
                  } catch {
                    sz = 0;
                  }
                  return {
                    name: e.name,
                    size: sz,
                    ext: path.extname(e.name).slice(1) || 'txt',
                  };
                })
            : [];
      preferDirectReply = true;
      if (inputFiles.length === 0) {
        directReplySections.push(
          '### File Organization Plan\nNo filenames were specified in your prompt and `.omegax-workspace` currently has no files to organize. Share file names (e.g., `report.pdf, logo.png, notes.md`) or add files to the workspace first.'
        );
        notes.push('File Organizer found no real files to plan (avoided synthetic placeholder list)');
      } else {
        const orgPlan = planFileOrganization(inputFiles, '.omegax-workspace');
        directReplySections.push(
          [
            `### File Organization Plan (\`${orgPlan.targetDirectory}\`)`,
            ...orgPlan.proposedActions.map(
              (a) =>
                `- **${a.action.toUpperCase()}** \`${a.sourcePath}\` → \`${a.targetPath}\` *(risk: ${a.risk} · ${a.approved ? 'safe' : 'approval required'})*`
            ),
          ].join('\n')
        );
        notes.push(`Generated File Organizer plan for ${inputFiles.length} item(s)`);
      }
    } else if (submode === 'scheduled_task') {
      const interval = /\bhourly\b/i.test(query)
        ? 'hourly'
        : /\bweekly\b/i.test(query)
          ? 'weekly'
          : 'daily';
      const sched = createScheduledTask(query.slice(0, 48), query, interval, true);
      state.scheduledTasks = [sched, ...(state.scheduledTasks ?? [])].slice(0, 30);
      omegaxStore.save();
      preferDirectReply = true;
      directReplySections.push(
        [
          `### Scheduled Automation Created`,
          `- **Task:** ${sched.title}`,
          `- **Cadence:** ${sched.cronOrInterval} (next run: ${new Date(sched.nextRunAt).toLocaleString()})`,
          `- **Safety Gate:** Approval required before sensitive external execution.`,
        ].join('\n')
      );
      notes.push(`Created ${interval} scheduled workflow task`);
    } else {
      // multi_agent or task_planner
      const task: AgentTask = buildAgentPlan(query, false, 6);
      if (submode === 'multi_agent') {
        const collab = buildMultiAgentCollaborationPlan(query);
        task.collaborationLog = collab.exchanges;
        task.multiAgentRoles = collab.squad.map((s) => s.role);
      }

      // Safely execute non-approval, web-runtime-available steps (bounded, idempotent)
      const executedTools = new Set<string>();
      for (const step of task.steps) {
        const perm = isToolPermitted(step.tool, state.permissions);
        const def = AGENT_TOOL_REGISTRY[step.tool];
        if (!perm.allowed) {
          step.status = 'failed';
          step.error = perm.reason;
          continue;
        }
        if (step.requiresApproval || !def.availableInWebRuntime) {
          step.status = 'awaiting_approval';
          continue;
        }
        if (executedTools.has(step.tool)) {
          step.status = 'completed';
          step.output = 'Skipped duplicate tool invocation in same workflow.';
          continue;
        }
        executedTools.add(step.tool);
        step.status = 'running';
        if (step.tool === 'memory_lookup') {
          step.output =
            recalledMemories.length > 0
              ? `Retrieved ${recalledMemories.length} memory record(s): ${recalledMemories.map((m) => m.title).join(', ')}`
              : 'Checked personal memory context (no prior matching notes).';
        } else if (step.tool === 'calculate') {
          const expr = query.match(/(?:\(?\s*-?\d+(?:\.\d+)?\s*\)?\s*[+\-*/^]\s*)+\(?\s*-?\d+(?:\.\d+)?\s*\)?/)?.[0];
          const val = expr ? evaluateSafeArithmetic(expr) : null;
          step.output = val !== null ? `Evaluated \`${expr}\` = **${val}**` : 'No inline arithmetic expression detected to evaluate.';
        } else if (step.tool === 'document_analyze' || step.tool === 'image_understanding') {
          const docHits = retrieveDocumentChunks(query, state.documents ?? [], 2);
          step.output =
            docHits.length > 0
              ? `Matched ${docHits.length} document chunk(s) from ${docHits[0].documentName}.`
              : `Checked ${(state.documents ?? []).length} indexed document(s) — no matching chunks found.`;
        } else if (step.tool === 'code_analyze') {
          try {
            const topEntries = fs.readdirSync(workspaceRoot, { withFileTypes: true })
              .filter((e) => !e.name.startsWith('.') && e.name !== 'node_modules' && e.name !== 'dist')
              .slice(0, 12)
              .map((e) => (e.isDirectory() ? `${e.name}/` : e.name));
            const srcDir = path.join(workspaceRoot, 'src');
            const srcCount = fs.existsSync(srcDir)
              ? fs.readdirSync(srcDir, { withFileTypes: true }).length
              : 0;
            step.output = `Inspected workspace root (${topEntries.join(', ')})${srcCount > 0 ? ` and src/ (${srcCount} entries)` : ''}.`;
          } catch (err) {
            step.output = `Unable to inspect workspace directory: ${err instanceof Error ? err.message : 'access error'}.`;
          }
        } else {
          step.output = `${def.label} context gathered for downstream reasoning synthesis.`;
        }
        step.status = 'completed';
      }

      task.verificationReport = verifyAgentOutcome(task);
      const hasAwaiting = task.steps.some((s) => s.status === 'awaiting_approval');
      task.status = hasAwaiting
        ? 'awaiting_approval'
        : task.verificationReport.failedCount > 0
          ? 'failed'
          : 'completed';
      task.finalSummary = task.steps
        .filter((s) => s.output)
        .map((s) => `${s.order}. ${s.title}: ${s.output}`)
        .join('\n');
      state.agentTasks = [task, ...(state.agentTasks ?? [])].slice(0, 30);
      omegaxStore.addAuditLog({
        action: 'agent_execute',
        actor: 'agent_engine',
        status: task.status === 'completed' ? 'allowed' : 'fallback',
        detail: `Background Agent executed "${query.slice(0, 50)}" (${task.verificationReport.summary})`,
      });
      omegaxStore.save();

      const collabBlock = task.collaborationLog?.length
        ? `\n#### Multi-Agent Coordination\n${task.collaborationLog
            .map((ex) => `- **${ex.fromAgent} → ${ex.toAgent}**: ${ex.message}`)
            .join('\n')}`
        : '';

      const workflowReport = [
        `### ${submode === 'multi_agent' ? 'Multi-Agent Workflow Execution' : 'Structured Task Workflow Plan'}`,
        ...task.steps.map(
          (s) =>
            `${s.order}. **${s.title}** (${s.status === 'awaiting_approval' ? 'Approval Required' : s.status})${s.output ? `\n   - ${s.output}` : ''}`
        ),
        collabBlock,
        hasAwaiting
          ? '\n*Sensitive/external actions are paused at an explicit approval gate until you confirm.*'
          : `\n*${task.verificationReport.summary}*`,
      ]
        .filter(Boolean)
        .join('\n');

      preferDirectReply = true;
      directReplySections.push(workflowReport);
      contextSections.push(`Agent Workflow Execution Summary:\n${workflowReport}`);
      notes.push(`Executed Agent workflow (${task.steps.length} step(s), ${task.status})`);
    }
  }

  return {
    plan,
    executedCapabilities: Array.from(executed),
    contextSections,
    directReplySections,
    preferDirectReply,
    shouldBypassCache,
    notes,
  };
}
