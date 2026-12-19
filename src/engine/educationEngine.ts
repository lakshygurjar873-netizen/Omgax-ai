import { evaluateExactArithmetic, verifyExpressionTwoMethods } from './mathVerification';
import { QuizQuestion, TopicMastery } from './types';

export function gradeQuizSubmission(
  questions: QuizQuestion[],
  selectedAnswers: Record<string, number>
): {
  total: number;
  correct: number;
  scorePct: number;
  mistakes: Array<{ question: string; topic: string; explanation: string }>;
} {
  let correct = 0;
  const mistakes: Array<{ question: string; topic: string; explanation: string }> = [];

  for (const q of questions) {
    const picked = selectedAnswers[q.id];
    if (picked === q.correctIndex) {
      correct += 1;
    } else {
      mistakes.push({
        question: q.question,
        topic: q.topic,
        explanation: q.explanation,
      });
    }
  }

  const total = questions.length;
  const scorePct = total > 0 ? Math.round((correct / total) * 100) : 0;
  return { total, correct, scorePct, mistakes };
}

export function updateTopicMastery(
  existing: TopicMastery | undefined,
  params: {
    subject: string;
    topic: string;
    scorePct: number;
    mistakeNote?: string;
    nowIso?: string;
  }
): TopicMastery {
  const now = params.nowIso ? new Date(params.nowIso) : new Date();
  const prevScore = existing?.masteryScore ?? 0;
  const attempts = (existing?.attempts ?? 0) + 1;

  // Weighted mastery update grounded in real performance
  const blendedScore = existing
    ? Math.round(prevScore * 0.45 + params.scorePct * 0.55)
    : Math.round(params.scorePct);

  // Spaced repetition interval (SM-2 inspired)
  let intervalDays = 1;
  if (params.scorePct >= 85) {
    intervalDays = existing ? Math.min(30, Math.max(3, existing.intervalDays * 2)) : 3;
  } else if (params.scorePct >= 60) {
    intervalDays = existing ? Math.min(14, Math.max(2, existing.intervalDays + 1)) : 2;
  } else {
    intervalDays = 1;
  }

  const nextReview = new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000);

  return {
    id: existing?.id ?? `mastery-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    subject: params.subject.trim(),
    topic: params.topic.trim(),
    masteryScore: Math.max(0, Math.min(100, blendedScore)),
    attempts,
    intervalDays,
    nextReviewAt: nextReview.toISOString(),
    lastMistakeNote: params.mistakeNote || existing?.lastMistakeNote,
  };
}

export function getTopicsNeedingRevision(
  masteryList: TopicMastery[],
  nowIso?: string
): TopicMastery[] {
  const nowMs = (nowIso ? new Date(nowIso) : new Date()).getTime();
  return masteryList
    .filter((t) => t.masteryScore < 75 || new Date(t.nextReviewAt).getTime() <= nowMs)
    .sort((a, b) => a.masteryScore - b.masteryScore);
}

export function solveDeterministicMath(problem: string): {
  solved: boolean;
  verifiedNumericResult?: string;
  steps: string[];
  kind: 'arithmetic' | 'linear_equation' | 'quadratic_equation' | 'percentage' | 'none';
} {
  const trimmed = problem.trim();
  if (!trimmed) {
    return { solved: false, steps: [], kind: 'none' };
  }

  // 1. Percentage expression e.g. "15% of 2400"
  const pctMatch = /^\s*(?:what\s+is\s+|calculate\s+)?(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)\s*\??$/i.exec(trimmed);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2]);
    const val = (pct / 100) * base;
    const formatted = Number.isInteger(val) ? String(val) : Number(val.toFixed(6)).toString();
    return {
      solved: true,
      kind: 'percentage',
      verifiedNumericResult: formatted,
      steps: [
        `Convert ${pct}% to decimal/fraction: ${pct} / 100 = ${pct / 100}`,
        `Multiply by base value: (${pct / 100}) × ${base} = ${formatted}`,
      ],
    };
  }

  // 2. Quadratic equation: ax^2 + bx + c = 0 (compact or spaced)
  const quadNorm = trimmed
    .replace(/^(?:solve|find\s+roots?\s*(?:of)?)\s*/i, '')
    .replace(/\s+/g, '')
    .replace(/−/g, '-');
  const quadMatch = /^([+-]?\d*(?:\.\d+)?)x\^2([+-]\d*(?:\.\d+)?)x([+-]\d+(?:\.\d+)?)=0$/i.exec(quadNorm);
  if (quadMatch) {
    const parseCoeff = (s: string) => (s === '' || s === '+' ? 1 : s === '-' ? -1 : Number(s));
    const a = parseCoeff(quadMatch[1]);
    const b = parseCoeff(quadMatch[2]);
    const c = Number(quadMatch[3]);
    if (a !== 0 && Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c)) {
      const disc = b * b - 4 * a * c;
      const steps = [
        `Identify coefficients: a = ${a}, b = ${b}, c = ${c}`,
        `Compute discriminant Δ = b² - 4ac = (${b})² - 4(${a})(${c}) = ${disc}`,
      ];
      if (disc > 0) {
        const r1 = Number(((-b + Math.sqrt(disc)) / (2 * a)).toFixed(4));
        const r2 = Number(((-b - Math.sqrt(disc)) / (2 * a)).toFixed(4));
        steps.push(`Apply quadratic formula x = (-b ± √Δ) / (2a) -> x₁ = ${r1}, x₂ = ${r2}`);
        return {
          solved: true,
          kind: 'quadratic_equation',
          verifiedNumericResult: `x₁ = ${r1}, x₂ = ${r2}`,
          steps,
        };
      } else if (disc === 0) {
        const r = Number((-b / (2 * a)).toFixed(4));
        steps.push(`Since Δ = 0, single repeated real root x = -b / (2a) = ${r}`);
        return {
          solved: true,
          kind: 'quadratic_equation',
          verifiedNumericResult: `x = ${r}`,
          steps,
        };
      } else {
        const real = Number((-b / (2 * a)).toFixed(4));
        const imag = Number((Math.sqrt(-disc) / (2 * a)).toFixed(4));
        steps.push(`Since Δ < 0, complex conjugate roots: x = ${real} ± ${imag}i`);
        return {
          solved: true,
          kind: 'quadratic_equation',
          verifiedNumericResult: `x = ${real} ± ${imag}i`,
          steps,
        };
      }
    }
  }

  // 3. Linear equation: ax + b = c
  const linMatch = /^([+-]?\d*(?:\.\d+)?)x([+-]\d+(?:\.\d+)?)=([+-]?\d+(?:\.\d+)?)$/i.exec(quadNorm);
  if (linMatch) {
    const parseCoeff = (s: string) => (s === '' || s === '+' ? 1 : s === '-' ? -1 : Number(s));
    const a = parseCoeff(linMatch[1]);
    const b = Number(linMatch[2]);
    const c = Number(linMatch[3]);
    if (a !== 0 && Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c)) {
      const rhs = c - b;
      const x = Number((rhs / a).toFixed(6));
      return {
        solved: true,
        kind: 'linear_equation',
        verifiedNumericResult: `x = ${x}`,
        steps: [
          `Isolate variable term: ${a}x = ${c} - (${b}) = ${rhs}`,
          `Divide by coefficient ${a}: x = ${rhs} / ${a} = ${x}`,
        ],
      };
    }
  }

  // 4. Exact BigInt/scaled-decimal arithmetic evaluator + independent second check
  const arithExpr = trimmed
    .replace(/^(?:calculate|solve|compute|evaluate|find|verify|check|what\s+is)\s+/i, '')
    .replace(/\s+(?:with|and|using)\s+(?:an?\s+)?(?:independent|second|mod\s*9|modulo\s*-?\s*9|digit\s*-?\s*sum|double)?\s*(?:verification|check|cross-check|audit).*$/i, '')
    .replace(/[?=\s.]+$/g, '')
    .replace(/,/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/');

  const hasOperator = /[+\-*/^%]/.test(arithExpr);
  const exactRes = hasOperator ? evaluateExactArithmetic(arithExpr) : null;
  if (exactRes) {
    const twoMethod = verifyExpressionTwoMethods(arithExpr);
    if (twoMethod) {
      return {
        solved: true,
        kind: 'arithmetic',
        verifiedNumericResult: twoMethod.calculationResult,
        steps: [
          `Primary Exact Calculation: \`${twoMethod.expression}\` = **${twoMethod.calculationResult}**`,
          `Independent Verification (${twoMethod.independentMethodName}): **${twoMethod.independentResult}** (${twoMethod.methodsAgree ? 'Confirmed match' : 'Mismatch detected'})`,
          twoMethod.mod9Check.applicable
            ? `Modulo-9 Check: ${twoMethod.mod9Check.congruenceDetail} (${twoMethod.mod9Check.passed ? 'Valid' : 'Failed'})`
            : `Cross-Check Detail: ${twoMethod.mod9Check.congruenceDetail}`,
        ],
      };
    }
    return {
      solved: true,
      kind: 'arithmetic',
      verifiedNumericResult: exactRes.exactString,
      steps: [`Exact Calculation: ${arithExpr} = ${exactRes.exactString}`],
    };
  }

  return { solved: false, steps: [], kind: 'none' };
}

export function buildExamPrepRoadmap(params: {
  examName: string;
  examDate: string;
  dailyMinutes: number;
  topicMastery: TopicMastery[];
  studyPlan: Array<{ subject: string; topic: string; completed: boolean }>;
}): {
  examName: string;
  daysRemaining: number;
  weakTopics: Array<{ subject: string; topic: string; masteryScore: number }>;
  schedule: Array<{ dayLabel: string; focus: string; task: string; minutes: number }>;
} {
  const targetMs = Date.parse(params.examDate) || Date.now() + 14 * 86400000;
  const daysRemaining = Math.max(1, Math.ceil((targetMs - Date.now()) / 86400000));
  const weakTopics = getTopicsNeedingRevision(params.topicMastery).map((t) => ({
    subject: t.subject,
    topic: t.topic,
    masteryScore: t.masteryScore,
  }));

  const schedule: Array<{ dayLabel: string; focus: string; task: string; minutes: number }> = [];
  const weakPool =
    weakTopics.length > 0
      ? weakTopics
      : [
          { subject: 'Core Syllabus', topic: 'High-Weightage Fundamentals', masteryScore: 50 },
          { subject: 'Practice', topic: 'Timed Mock & Error Log', masteryScore: 60 },
        ];

  const blocks = Math.min(7, daysRemaining);
  for (let i = 0; i < blocks; i += 1) {
    const item = weakPool[i % weakPool.length];
    const isMockDay = (i + 1) % 3 === 0 || i === blocks - 1;
    schedule.push({
      dayLabel: `Day ${i + 1}`,
      focus: `${item.subject} — ${item.topic}`,
      task: isMockDay
        ? `Timed practice quiz + mistake review (${params.examName})`
        : `Concept revision, formula sheet & 10 active recall problems`,
      minutes: Math.max(20, Math.min(240, params.dailyMinutes)),
    });
  }

  return {
    examName: params.examName.trim() || 'Target Exam',
    daysRemaining,
    weakTopics,
    schedule,
  };
}
