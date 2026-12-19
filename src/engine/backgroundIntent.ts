import { BuilderKind, ChatMessage } from './types';

export type BackgroundCapabilityId =
  | 'memory_context'
  | 'education_tutor'
  | 'builder_studio'
  | 'agents_workflows'
  | 'platform_hub';

export type EducationSubmode =
  | 'math_solve'
  | 'quiz'
  | 'smart_notes'
  | 'exam_prep'
  | 'pdf_tutor'
  | 'concept_tutor';

export type AgentSubmode =
  | 'email_assistant'
  | 'file_organizer'
  | 'form_assistant'
  | 'multi_agent'
  | 'scheduled_task'
  | 'task_planner';

export interface BackgroundIntentPlan {
  activatedCapabilities: BackgroundCapabilityId[];
  memoryIntent: {
    active: boolean;
    action: 'save_memory' | 'save_reminder' | 'save_calendar' | 'recall' | 'none';
    extractedContent?: string;
    extractedTitle?: string;
  };
  educationIntent: {
    active: boolean;
    submode: EducationSubmode;
    subject: string;
    topic: string;
  };
  builderIntent: {
    active: boolean;
    mode: 'project_builder' | 'code_diagnostics' | 'none';
    builderKind: BuilderKind;
    projectName: string;
  };
  agentIntent: {
    active: boolean;
    submode: AgentSubmode;
    needsApprovalGate: boolean;
  };
  platformIntent: {
    active: boolean;
    multiCapability: boolean;
    requestedPersonaId?: string;
    wantsSync?: boolean;
  };
  rationale: string;
}

const CASUAL_OR_IDENTITY_RX =
  /^(?:hi+|hii+|hello+|hey+|namaste|namaskar|thanks|thank\s+you|ok|okay|bye|who\s+are\s+you|who\s+created\s+you|what\s+is\s+your\s+name|how\s+are\s+you|tum\s+kaun\s+ho|tumhe\s+kisne\s+banaya)[!.\s?]*$/iu;

const EXPLICIT_MEMORY_SAVE_RX =
  /^(?:please\s+)?(?:remember\s+(?:that\s+)?|save\s+(?:this\s+)?to\s+memory[:\s-]*|note\s+that\s+|keep\s+in\s+mind\s+(?:that\s+)?|yaad\s+rakh(?:na|o)\s+(?:ki\s+)?|मेरी\s+बात\s+याद\s+रख(?:ना|ो)\s*)([\s\S]+)$/iu;

const EXPLICIT_REMINDER_SAVE_RX =
  /^(?:please\s+)?(?:remind\s+me\s+(?:to\s+)?|set\s+(?:a\s+)?reminder\s+(?:to|for)\s+|mujhe\s+yaad\s+dilana\s+(?:ki\s+)?|reminder\s+set\s+karo\s*)([\s\S]+)$/iu;

const EXPLICIT_CALENDAR_SAVE_RX =
  /^(?:please\s+)?(?:add\s+(?:to\s+)?(?:my\s+)?calendar|schedule\s+(?:a\s+)?(?:meeting|event|call))\b[:\s-]*(.+)$/iu;

const PERSONAL_RECALL_RX =
  /\b(who\s+am\s+i|what\s+is\s+my\s+name|mera\s+naam|what\s+do\s+you\s+(?:know|remember)\s+about\s+me|what\s+did\s+i\s+tell\s+you|my\s+reminders?|my\s+calendar|my\s+schedule|my\s+events?|do\s+i\s+have\s+(?:any\s+)?(?:reminders?|events?|meetings?)|mere\s+(?:baare|bare)\s+mein|meri\s+preferences?|my\s+preferences?)\b|मैं\s*कौन\s*हूँ|मेरा\s*नाम|मेरे\s*बारे\s*में|मेरा\s*रिमाइंडर/iu;

const PERSONAL_CONTEXT_KEYWORDS_RX =
  /\b(my\s+project|my\s+stack|our\s+architecture|my\s+budget|my\s+goal|based\s+on\s+what\s+you\s+know|according\s+to\s+my\s+notes|previously\s+saved)\b/iu;

const MATH_SOLVE_RX =
  /(?:\b(?:solve|calculate|compute|evaluate|find\s+roots?|quadratic|linear\s+equation|simplify|integrate|differentiate|derivative)\b|^\s*(?:what\s+is\s+)?\d+(?:\.\d+)?\s*%\s*of\s*\d+|^\s*\d+(?:\.\d+)?\s*[+\-*/^×÷]\s*\d+(?:\.\d+)?)/iu;

const QUIZ_RX =
  /\b(quiz|mcq|multiple\s+choice|practice\s+questions?|test\s+me|test\s+my\s+knowledge|flashcards?)\b/iu;

const SMART_NOTES_RX =
  /\b(smart\s+notes|study\s+notes|revision\s+notes|summary\s+notes|cheat\s+sheet|make\s+notes\s+on|notes\s+banao)\b/iu;

const EXAM_PREP_RX =
  /\b(exam\s+prep|exam\s+preparation|study\s+plan|revision\s+plan|syllabus\s+roadmap|prepare\s+for\s+(?:my\s+)?exam|exam\s+timetable)\b/iu;

const CONCEPT_TUTOR_RX =
  /\b(teach\s+me|tutor\s+me|explain\s+(?:like|to\s+me|simply|step\s+by\s+step|in\s+simple|how\s+)|how\s+(?:does|do)\s+.{2,50}\s+(?:work|learn)|learn\s+about|in\s+simple\s+steps|samjhao|padhao|sikhao|aasan\s+bhasha\s+mein)\b|समझाओ|पढ़ाओ|सिखाओ/iu;

const BUILDER_PROJECT_RX =
  /\b(build\s+(?:me\s+)?(?:a|an)|create\s+(?:me\s+)?(?:a|an)|generate\s+(?:a|an)|make\s+(?:me\s+)?(?:a|an))\s+(?:[\w-]+\s+){0,4}(website|web\s*app|landing\s+page|portfolio|dashboard|android\s+app|mobile\s+app|kotlin\s+app|compose\s+app|ui\s*(?:\/|\s+)?ux|prototype|calculator\s+app|todo\s+app|chat\s+app|html\s+page|react\s+app)\b|\b(ek\s+(?:website|app|landing\s+page)\s+banao|website\s+banao|android\s+app\s+banao)\b/iu;

const CODE_DIAGNOSTICS_RX =
  /```[\s\S]*```|\b(stack\s+trace|typeerror|referenceerror|syntaxerror|nullpointerexception|debug\s+this|fix\s+this\s+code|refactor\s+this|unit\s+test|write\s+tests\s+for|code\s+review)\b/iu;

const EMAIL_ASSISTANT_RX =
  /\b(draft\s+(?:an?\s+)?email|write\s+(?:an?\s+)?email|compose\s+(?:an?\s+)?email|reply\s+email|email\s+likh(?:o|na)|email\s+assistant)\b/iu;

const FILE_ORGANIZER_RX =
  /\b(organize\s+(?:my\s+)?files|file\s+organizer|sort\s+(?:my\s+)?files|clean\s+up\s+files|files\s+ko\s+organize)\b/iu;

const FORM_ASSISTANT_RX =
  /\b(fill\s+(?:this|the|my)?\s*form|form\s+assistant|form\s+fields?|form\s+bharne|extract\s+form\s+fields)\b/iu;

const MULTI_AGENT_RX =
  /\b(multi[-\s]?agent|collaborat(?:e|ion)\s+agents?|agent\s+squad|multiple\s+ai\s+agents?|alag[-\s]?alag\s+(?:ai\s+)?agents?)\b/iu;

const SCHEDULED_TASK_RX =
  /\b(schedule\s+(?:a\s+)?(?:recurring|daily|hourly|weekly)\s+task|scheduled\s+task|recurring\s+automation|har\s+roz\s+automate)\b/iu;

const TASK_PLANNER_RX =
  /\b(workflow|automate\s+this|automation\s+pipeline|break\s+(?:this|it|the\s+task)\s+down\s+into\s+steps|multi[-\s]?step\s+(?:task|workflow|execution)|task\s+planner|plan\s+and\s+execute|step[-\s]?by[-\s]?step\s+execution)\b/iu;

const PERSONA_SWITCH_RX =
  /\b(?:switch|change|set|use)\s+(?:persona|mode|role)\s+(?:to\s+)?(coding|engineer|developer|research|researcher|writer|creative|universal)\b/iu;

const PLATFORM_HUB_RX =
  /\b(platform\s+hub|enabled\s+plugins|active\s+persona|sync\s+workspace|workspace\s+status)\b/iu;

function inferSubjectAndTopic(query: string): { subject: string; topic: string } {
  const lower = query.toLowerCase();
  let subject = 'General Science & Technology';
  if (/\b(math|algebra|calculus|geometry|equation|quadratic|trigonometry|percentage|arithmetic|ganit)\b/.test(lower)) {
    subject = 'Mathematics';
  } else if (/\b(physics|quantum|newton|thermodynamics|optics|relativity|gravity|force|energy)\b/.test(lower)) {
    subject = 'Physics';
  } else if (/\b(chem|atom|molecule|reaction|acid|base|bond|covalent|ionic|periodic|osmosis)\b/.test(lower)) {
    subject = 'Chemistry & Biology';
  } else if (/\b(biology|cell|photosynthesis|dna|genetics|brain|neuron|plant)\b/.test(lower)) {
    subject = 'Biology';
  } else if (/\b(neural\s+network|machine\s+learning|algorithm|python|typescript|coding|database|computer)\b/.test(lower)) {
    subject = 'Computer Science';
  } else if (/\b(history|economics|geography|civics|polity|constitution)\b/.test(lower)) {
    subject = 'Humanities & Social Science';
  }

  const cleanedTopic = query
    .replace(
      /\b(teach me|tutor me|explain|create a|generate a|make|quiz on|quiz about|smart notes on|study notes for|exam prep for|study plan for|solve|step by step|in simple words|samjhao|padhao|please)\b/gi,
      ' '
    )
    .replace(/[?!.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    subject,
    topic: (cleanedTopic || query).slice(0, 80),
  };
}

function inferProjectName(query: string, builderKind: BuilderKind): string {
  const namedMatch =
    /(?:called|named|titled)\s+["']?([A-Za-z0-9][A-Za-z0-9\s_-]{1,36})["']?/i.exec(query) ||
    /(?:build|create|make|design)\s+(?:me\s+)?(?:a|an)\s+([A-Za-z0-9][A-Za-z0-9\s_-]{2,40}?)(?:\s+(?:with|using|that|for|in)\b|$)/i.exec(
      query
    );
  const raw = namedMatch?.[1]?.trim();
  if (raw && raw.length >= 3) {
    return raw.replace(/\s+/g, ' ').slice(0, 42);
  }
  if (builderKind === 'android') return 'OMEGAX Android App';
  if (builderKind === 'ui_ux') return 'OMEGAX UI Prototype';
  return 'OMEGAX Web App';
}

export function planBackgroundCapabilities(params: {
  query: string;
  hasAttachments?: boolean;
  hasStoredDocuments?: boolean;
  hasMatchedMemories?: boolean;
}): BackgroundIntentPlan {
  const query = params.query.trim();
  const activated = new Set<BackgroundCapabilityId>();

  if (!query || CASUAL_OR_IDENTITY_RX.test(query)) {
    return {
      activatedCapabilities: [],
      memoryIntent: { active: false, action: 'none' },
      educationIntent: {
        active: false,
        submode: 'concept_tutor',
        subject: 'General',
        topic: query,
      },
      builderIntent: {
        active: false,
        mode: 'none',
        builderKind: 'website',
        projectName: 'OMEGAX Web App',
      },
      agentIntent: {
        active: false,
        submode: 'task_planner',
        needsApprovalGate: false,
      },
      platformIntent: { active: false, multiCapability: false },
      rationale: 'Casual conversation or direct identity prompt does not require background studio tools.',
    };
  }

  // 1. Memory & Personal Context Intent
  let memoryIntent: BackgroundIntentPlan['memoryIntent'] = { active: false, action: 'none' };
  const reminderMatch = EXPLICIT_REMINDER_SAVE_RX.exec(query);
  const memorySaveMatch = EXPLICIT_MEMORY_SAVE_RX.exec(query);
  const calendarMatch = EXPLICIT_CALENDAR_SAVE_RX.exec(query);

  if (reminderMatch?.[1]?.trim()) {
    activated.add('memory_context');
    memoryIntent = {
      active: true,
      action: 'save_reminder',
      extractedTitle: reminderMatch[1].trim().slice(0, 90),
      extractedContent: reminderMatch[1].trim(),
    };
  } else if (calendarMatch?.[1]?.trim()) {
    activated.add('memory_context');
    memoryIntent = {
      active: true,
      action: 'save_calendar',
      extractedTitle: calendarMatch[1].trim().slice(0, 90),
      extractedContent: calendarMatch[1].trim(),
    };
  } else if (memorySaveMatch?.[1]?.trim()) {
    activated.add('memory_context');
    memoryIntent = {
      active: true,
      action: 'save_memory',
      extractedTitle: `Remembered: ${memorySaveMatch[1].trim().slice(0, 48)}`,
      extractedContent: memorySaveMatch[1].trim().slice(0, 320),
    };
  } else if (
    PERSONAL_RECALL_RX.test(query) ||
    PERSONAL_CONTEXT_KEYWORDS_RX.test(query) ||
    params.hasMatchedMemories
  ) {
    activated.add('memory_context');
    memoryIntent = { active: true, action: 'recall' };
  }

  // 2. Education Tutor Intent
  let educationSubmode: EducationSubmode = 'concept_tutor';
  let educationActive = false;
  if (QUIZ_RX.test(query)) {
    educationActive = true;
    educationSubmode = 'quiz';
  } else if (SMART_NOTES_RX.test(query)) {
    educationActive = true;
    educationSubmode = 'smart_notes';
  } else if (EXAM_PREP_RX.test(query)) {
    educationActive = true;
    educationSubmode = 'exam_prep';
  } else if (
    MATH_SOLVE_RX.test(query) &&
    !/\b(website|app|api|component|server|build)\b/i.test(query)
  ) {
    educationActive = true;
    educationSubmode = 'math_solve';
  } else if (
    (params.hasAttachments || params.hasStoredDocuments) &&
    /\b(teach|study|quiz|summarize chapter|pdf|notes|explain this document)\b/i.test(query)
  ) {
    educationActive = true;
    educationSubmode = 'pdf_tutor';
  } else if (CONCEPT_TUTOR_RX.test(query)) {
    educationActive = true;
    educationSubmode = 'concept_tutor';
  }

  if (educationActive) {
    activated.add('education_tutor');
  }
  const { subject, topic } = inferSubjectAndTopic(query);

  // 3. Builder & Code Studio Intent
  let builderIntent: BackgroundIntentPlan['builderIntent'] = {
    active: false,
    mode: 'none',
    builderKind: 'website',
    projectName: 'OMEGAX Web App',
  };

  if (BUILDER_PROJECT_RX.test(query)) {
    const builderKind: BuilderKind = /\b(android|kotlin|jetpack\s+compose|mobile\s+app)\b/i.test(query)
      ? 'android'
      : /\b(ui\s*(?:\/|\s+)?ux|design\s+system|wireframe|prototype)\b/i.test(query)
        ? 'ui_ux'
        : 'website';
    activated.add('builder_studio');
    builderIntent = {
      active: true,
      mode: 'project_builder',
      builderKind,
      projectName: inferProjectName(query, builderKind),
    };
  } else if (CODE_DIAGNOSTICS_RX.test(query)) {
    activated.add('builder_studio');
    builderIntent = {
      active: true,
      mode: 'code_diagnostics',
      builderKind: 'website',
      projectName: 'Code Diagnostics',
    };
  }

  // 4. Agents & Workflows Intent
  let agentActive = false;
  let agentSubmode: AgentSubmode = 'task_planner';
  if (EMAIL_ASSISTANT_RX.test(query)) {
    agentActive = true;
    agentSubmode = 'email_assistant';
  } else if (FILE_ORGANIZER_RX.test(query)) {
    agentActive = true;
    agentSubmode = 'file_organizer';
  } else if (FORM_ASSISTANT_RX.test(query)) {
    agentActive = true;
    agentSubmode = 'form_assistant';
  } else if (MULTI_AGENT_RX.test(query)) {
    agentActive = true;
    agentSubmode = 'multi_agent';
  } else if (SCHEDULED_TASK_RX.test(query)) {
    agentActive = true;
    agentSubmode = 'scheduled_task';
  } else if (TASK_PLANNER_RX.test(query)) {
    agentActive = true;
    agentSubmode = 'task_planner';
  }

  const needsApprovalGate =
    /\b(send\s+(?:an?\s+)?(?:email|message|sms|whatsapp)|delete\s+file|overwrite\s+file|publish|deploy\s+publicly|buy|sell|pay|transfer\s+money)\b/i.test(
      query
    );

  if (agentActive) {
    activated.add('agents_workflows');
  }

  // 5. Platform Hub Orchestration Intent
  const personaMatch = PERSONA_SWITCH_RX.exec(query);
  let requestedPersonaId: string | undefined;
  if (personaMatch?.[1]) {
    const p = personaMatch[1].toLowerCase();
    requestedPersonaId =
      p === 'coding' || p === 'engineer' || p === 'developer'
        ? 'p-coding'
        : p === 'research' || p === 'researcher'
          ? 'p-research'
          : p === 'writer' || p === 'creative'
            ? 'p-writer'
            : 'p-universal';
  }
  const wantsSync = /\b(sync\s+workspace|trigger\s+sync|sync\s+platform)\b/i.test(query);
  const explicitPlatformQuery = PLATFORM_HUB_RX.test(query) || Boolean(requestedPersonaId) || wantsSync;
  const nonPlatformCount = activated.size;
  const multiCapability = nonPlatformCount >= 2;

  if (explicitPlatformQuery || multiCapability) {
    activated.add('platform_hub');
  }

  const activatedCapabilities = Array.from(activated);

  return {
    activatedCapabilities,
    memoryIntent,
    educationIntent: {
      active: educationActive,
      submode: educationSubmode,
      subject,
      topic,
    },
    builderIntent,
    agentIntent: {
      active: agentActive,
      submode: agentSubmode,
      needsApprovalGate,
    },
    platformIntent: {
      active: explicitPlatformQuery || multiCapability,
      multiCapability,
      requestedPersonaId,
      wantsSync,
    },
    rationale:
      activatedCapabilities.length === 0
        ? 'Handled directly via standard chat reasoning without activating specialized background studios.'
        : `Background Intelligence automatically routed to: ${activatedCapabilities.join(', ')}.`,
  };
}

export function shouldShowChatWelcome(params: {
  messages: Array<Pick<ChatMessage, 'id' | 'role'>>;
  draftInput: string;
  attachmentCount: number;
  isLoading: boolean;
}): boolean {
  if (params.messages.length > 0) return false;
  if (params.draftInput.length > 0) return false;
  if (params.attachmentCount > 0) return false;
  if (params.isLoading) return false;
  return true;
}
