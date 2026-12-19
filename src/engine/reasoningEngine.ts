import {
  KnowledgeDomain,
  ModelId,
  ReasoningFramework,
  RoutingDecision,
  SelfCheckReport,
  TaskCategory,
} from './types';
import { runSelfCheck } from './selfCheck';
import { routeTask } from './taskRouter';

export interface MultiPerspectiveAnalysis {
  perspectives: Array<{
    name: string;
    focus: string;
    argument: string;
    evidenceOrAssumption: 'evidence' | 'assumption' | 'inference';
  }>;
  synthesis: string;
  distinguishedFacts: string[];
  distinguishedAssumptions: string[];
}

export interface AdvancedReasoningPlan {
  subproblems: Array<{
    id: string;
    stepNumber: number;
    title: string;
    objective: string;
    verificationCriteria: string;
  }>;
  multiPerspective: MultiPerspectiveAnalysis;
  reasoningStrategy: 'decomposition' | 'multi_perspective_comparison' | 'mathematical_proof_check' | 'causal_diagnostic';
  inferredSubtext: string;
  adversarialCheck: string;
  deepThinkingPass?: DeepThinkingPass;
}

export interface DeepThinkingPass {
  hypotheses: Array<{
    label: string;
    stance: 'primary' | 'counter_hypothesis' | 'edge_case_falsification';
    statement: string;
    confidence: number;
  }>;
  causalChain: string[];
  epistemicCalibration: {
    overallCertainty: number;
    establishedInvariants: string[];
    knownUnknowns: string[];
  };
}

export function runDeepThinkingPass(params: {
  query: string;
  category: TaskCategory;
  domain: KnowledgeDomain;
}): DeepThinkingPass {
  const q = params.query.trim();
  const lower = q.toLowerCase();
  const isMathOrSci = params.category === 'mathematics' || params.category === 'science';
  const isCode = params.category === 'coding';
  const isResearch = params.category === 'deep_research' || params.domain === 'current_affairs';
  const isDecision = params.category === 'planning_decision';

  const numbers = q.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const hasComparison = /\b(vs|versus|compare|better|should i|trade-?off|difference|tulna|antar|फर्क|तुलना)\b/iu.test(q);
  const hasCausal = /\b(why|cause|root cause|diagnose|debug|error|fail|crash|bug|kyon|kaise hua|क्यों)\b/iu.test(q);
  const hasRecency = /\b(today|latest|current|live|2025|2026|now|abhi|taaza|aaj|वर्तमान|ताजा)\b/iu.test(q);
  const isBilingual = /[\u0900-\u097f]/.test(q) || /\b(kya|kaise|kyon|mera|aap|tum|batao|samjhao|chahiye|hai|hoon)\b/i.test(lower);

  const detectedInvariants: string[] = [];
  if (numbers.length > 0) {
    detectedInvariants.push(`Preserve exact numeric values/units stated in prompt: ${numbers.slice(0, 5).join(', ')}.`);
  }
  if (/\b(offline|local only|no cloud|without internet)\b/i.test(lower)) {
    detectedInvariants.push('Honor strict offline/local-only constraint — do not assume external network calls.');
  }
  if (isCode) {
    detectedInvariants.push('Preserve type safety, explicit error paths, input validation, and existing API compatibility.');
  }
  if (isMathOrSci) {
    detectedInvariants.push('Maintain dimensional consistency, sign conventions, and independent numeric recalculation.');
  }
  detectedInvariants.push(`Domain scope anchored to ${params.domain.replace(/_/g, ' ')}.`);

  const knownUnknowns: string[] = [];
  if (hasRecency || isResearch) {
    knownUnknowns.push('Time-sensitive figures or rankings may change after latest retrieved source timestamp.');
  }
  if (hasCausal && !/error:|stack|trace|line \d+/i.test(q)) {
    knownUnknowns.push('Root cause depends on exact runtime logs, environment versions, or reproduction steps not fully included.');
  }
  if (isDecision && numbers.length === 0) {
    knownUnknowns.push('No explicit budget, latency, or team-size bounds stated; recommendation notes key conditional trade-offs.');
  }
  if (knownUnknowns.length === 0) {
    knownUnknowns.push('Unstated environmental constraints default to safe, widely verified assumptions.');
  }

  const hypotheses: DeepThinkingPass['hypotheses'] = [
    {
      label: 'Primary Hypothesis',
      stance: 'primary',
      statement: isMathOrSci
        ? `Solve "${q.slice(0, 75)}" via formal invariant equations, explicit intermediate steps, and sanity-checked units.`
        : isCode
          ? `Resolve "${q.slice(0, 75)}" with minimal, modular, testable changes preserving existing contracts and handling failure paths.`
          : hasComparison
            ? `Evaluate options in "${q.slice(0, 75)}" against concrete decision criteria (accuracy, cost, complexity, risk) instead of picking arbitrarily.`
            : hasCausal
              ? `Isolate the most direct verified mechanism behind "${q.slice(0, 75)}" before proposing remedies.`
              : `Address "${q.slice(0, 75)}" directly using verified facts, structured reasoning, and clear actionable guidance.`,
      confidence: isMathOrSci ? 90 : isCode ? 87 : isResearch ? 78 : 84,
    },
    {
      label: 'Counter-Hypothesis / Adversarial Stress',
      stance: 'counter_hypothesis',
      statement: hasComparison
        ? 'Check whether the apparent winner breaks down under scale, budget, offline, or maintainability constraints.'
        : hasCausal
          ? 'Rule out secondary causes: stale state, config mismatch, race conditions, permission errors, or silent fallbacks.'
          : isResearch
            ? 'Check for stale publication dates, single-source bias, or conflicting numbers across independent websites.'
            : 'Challenge hidden assumptions: verify whether missing context or alternative interpretations would invert the conclusion.',
      confidence: hasRecency ? 70 : 76,
    },
    {
      label: 'Edge-Case Falsification',
      stance: 'edge_case_falsification',
      statement: isBilingual
        ? 'Verify Hindi/Hinglish/English intent precision (avoiding false literal translations) alongside null/empty and boundary cases.'
        : 'Test boundary conditions (zero, empty, null, invalid input, timeout/quota failure, and extreme scale) before concluding.',
      confidence: 82,
    },
  ];

  const causalChain = [
    '1. Parse explicit request, implicit constraints, emotional/conversational context, and missing parameters.',
    '2. Lock domain invariants (exact math, API contracts, primary sources, or user-approved memory decisions).',
    hasComparison
      ? '3. Score competing alternatives side-by-side against explicit trade-off axes and stress-test assumptions.'
      : hasCausal
        ? '3. Trace causal chain from symptom to root mechanism and distinguish correlation from verified cause.'
        : '3. Cross-check claims against counter-hypotheses, live web verification, and contradiction checks.',
    '4. Calibrate final confidence honestly — state verified facts separately from inferences and unknowns.',
  ];

  const baseCertainty = isMathOrSci ? 92 : isCode ? 88 : hasRecency ? 74 : isDecision ? 80 : 85;
  const uncertaintyPenalty = knownUnknowns.length >= 2 ? 8 : 0;

  return {
    hypotheses,
    causalChain,
    epistemicCalibration: {
      overallCertainty: Math.max(55, baseCertainty - uncertaintyPenalty),
      establishedInvariants: detectedInvariants,
      knownUnknowns,
    },
  };
}

export function buildAdvancedReasoningPlan(params: {
  query: string;
  category: TaskCategory;
  domain: KnowledgeDomain;
  routing?: RoutingDecision;
}): AdvancedReasoningPlan {
  const query = params.query.trim();
  const lower = query.toLowerCase();

  const isComparison = /\b(compare|versus|vs|trade-?off|pros and cons|difference|tulna|antar)\b/i.test(lower);
  const isDiagnostic = /\b(why|cause|diagnose|debug|error|failure|kyon|kaise)\b/iu.test(lower);
  const isMathOrSci = params.category === 'mathematics' || params.category === 'science';
  const isBuildOrDesign = /\b(build|create|design|architect|app|website|ui|ux|system|plan)\b/i.test(lower);

  const strategy = isComparison
    ? 'multi_perspective_comparison'
    : isDiagnostic
      ? 'causal_diagnostic'
      : isMathOrSci
        ? 'mathematical_proof_check'
        : 'decomposition';

  const inferredSubtext = isComparison
    ? 'User needs a clear decision criterion under practical constraints, not just a list of pros and cons.'
    : isDiagnostic
      ? 'User needs the root mechanism plus an actionable step to isolate and fix the failure reliably.'
      : isBuildOrDesign
        ? 'User wants an immediately usable, well-structured implementation with security, responsiveness, and edge cases handled.'
        : isMathOrSci
          ? 'User wants intuitive conceptual clarity backed by exact step-by-step verification without hand-waving.'
          : 'User wants a direct, high-signal, well-reasoned answer addressing the core intent without filler or unrequested noise.';

  const adversarialCheck =
    'Before finalizing, challenge any unstated assumption, test extreme/edge cases (zero/null/max scale/failure states), verify math or code syntax consistency, and remove unsubstantiated claims.';

  const stepsSource = params.routing?.decomposedSteps?.length ? params.routing.decomposedSteps : [
    'Define core terms, constraints, and operational scope',
    'Evaluate primary mechanisms, equations, or evidence sources',
    'Test edge cases, contradictions, and alternative hypotheses',
    'Synthesize structured conclusion with uncertainty bounds',
  ];

  const subproblems = stepsSource.map((title, idx) => ({
    id: `step-${idx + 1}`,
    stepNumber: idx + 1,
    title,
    objective: `Analyze and resolve: ${title}`,
    verificationCriteria: 'Verify factual consistency and check against potential contradictions',
  }));

  const perspectives = isComparison
    ? [
        {
          name: 'Performance & Scalability Perspective',
          focus: 'Throughput, latency, and throughput scaling under load',
          argument: 'Evaluates throughput limits and hardware/compute resource efficiency.',
          evidenceOrAssumption: 'evidence' as const,
        },
        {
          name: 'Operational Complexity & Cost Perspective',
          focus: 'Maintenance overhead, setup friction, and total cost of ownership',
          argument: 'Weighs operational overhead against long-term maintainability.',
          evidenceOrAssumption: 'inference' as const,
        },
        {
          name: 'Safety & Edge-Case Resilience Perspective',
          focus: 'Failure modes, data integrity, and recovery guarantees',
          argument: 'Assesses vulnerability to unexpected inputs or operational disruptions.',
          evidenceOrAssumption: 'assumption' as const,
        },
      ]
    : [
        {
          name: 'First-Principles Core Mechanism',
          focus: 'Fundamental physical, logical, or architectural laws',
          argument: 'Establishes baseline deterministic rules and invariants.',
          evidenceOrAssumption: 'evidence' as const,
        },
        {
          name: 'Practical Application & Constraints',
          focus: 'Real-world deployment limits, time, and resource bounds',
          argument: 'Examines practical constraints that modify idealized theory.',
          evidenceOrAssumption: 'inference' as const,
        },
      ];

  const synthesis = `Synthesizing ${perspectives.length} perspectives across ${subproblems.length} logical stages to deliver a balanced, evidence-backed conclusion.`;
  const distinguishedFacts = [
    'Directly stated parameters, constants, and verifiable definitions from prompt/memory.',
    'Deterministic arithmetic relations and reproducible invariants.',
  ];
  const distinguishedAssumptions = [
    'Operational environment remains stable within standard runtime bounds.',
    'Unstated user preferences default to safe, standard production best practices.',
  ];

  const deepThinkingPass = runDeepThinkingPass({
    query,
    category: params.category,
    domain: params.domain,
  });

  return {
    subproblems,
    multiPerspective: {
      perspectives,
      synthesis,
      distinguishedFacts,
      distinguishedAssumptions,
    },
    reasoningStrategy: strategy,
    inferredSubtext,
    adversarialCheck,
    deepThinkingPass,
  };
}

export function enhanceResponseWithAdvancedReasoning(params: {
  query: string;
  responseText: string;
  routing: RoutingDecision;
  selfCheck: SelfCheckReport;
  memories: any[];
}): { enhancedText: string; updatedSelfCheck: SelfCheckReport; advancedPlan: AdvancedReasoningPlan } {
  const plan = buildAdvancedReasoningPlan({
    query: params.query,
    category: params.routing.category,
    domain: params.routing.knowledgeDomain ?? 'general_knowledge',
    routing: params.routing,
  });

  const needsReasoningAppendix =
    params.routing.complexity === 'high' ||
    params.routing.category === 'planning_decision' ||
    params.routing.category === 'deep_research' ||
    params.routing.category === 'mathematics' ||
    params.routing.category === 'coding' ||
    params.routing.category === 'science';

  if (!needsReasoningAppendix || params.responseText.includes('Advanced Reasoning Breakdown')) {
    return {
      enhancedText: params.responseText,
      updatedSelfCheck: params.selfCheck,
      advancedPlan: plan,
    };
  }

  const stepsList = plan.subproblems
    .map((s) => `1. **Stage ${s.stepNumber} — ${s.title}:** ${s.objective}`)
    .join('\n');

  const perspectiveList = plan.multiPerspective.perspectives
    .map((p) => `- **${p.name} (${p.evidenceOrAssumption}):** ${p.argument}`)
    .join('\n');

  const hypothesisList = plan.deepThinkingPass
    ? plan.deepThinkingPass.hypotheses
        .map((h) => `- **${h.label} (${h.confidence}% confidence):** ${h.statement}`)
        .join('\n')
    : '';

  const appendix = [
    `### Advanced Reasoning Breakdown (${plan.reasoningStrategy.replace(/_/g, ' ')})`,
    `**Logical Stages:**\n${stepsList}`,
    `**Multi-Perspective Analysis:**\n${perspectiveList}`,
    ...(hypothesisList ? [`**Critical Thinking & Hypothesis Audit:**\n${hypothesisList}`] : []),
  ].join('\n\n');

  const enhancedText = `${params.responseText}\n\n---\n\n${appendix}`;

  const updatedSelfCheck = runSelfCheck({
    query: params.query,
    responseText: enhancedText,
    memories: params.memories,
    sources: [],
    usedSearchGrounding: params.routing.useSearchGrounding,
  });

  return {
    enhancedText,
    updatedSelfCheck,
    advancedPlan: plan,
  };
}
