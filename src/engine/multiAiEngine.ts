import { runSelfCheck } from './selfCheck';
import {
  GroundingSource,
  MemoryItem,
  MultiAiConsensusResult,
  MultiAiModelResponse,
} from './types';

function extractKeySentences(text: string): string[] {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.replace(/^[-*#\d.)\s]+/, '').trim())
    .filter((s) => s.length >= 22);
}

function tokenizeNormalized(sentence: string): Set<string> {
  return new Set(
    sentence
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 4)
  );
}

export function buildMultiAiConsensus(params: {
  query: string;
  modelOutputs: MultiAiModelResponse[];
  memories: MemoryItem[];
  sources?: GroundingSource[];
}): MultiAiConsensusResult {
  const start = Date.now();
  const completed = params.modelOutputs.filter((m) => m.status === 'completed' && m.text.trim().length > 0);

  if (completed.length === 0) {
    const fallbackText =
      'All candidate AI models were unavailable or timed out during Multi-AI consensus check.';
    const selfCheck = runSelfCheck({
      query: params.query,
      responseText: fallbackText,
      memories: params.memories,
      sources: params.sources,
      isOfflineFallback: true,
    });
    return {
      query: params.query,
      synthesis: fallbackText,
      consensusScore: 0,
      agreements: [],
      disagreements: ['All external/cloud AI models returned transient errors or timeouts.'],
      modelOutputs: params.modelOutputs,
      selfCheck,
      latencyMs: Date.now() - start,
      createdAt: new Date().toISOString(),
    };
  }

  // Score completed models by confidence & low hallucination risk
  const ranked = [...completed].sort((a, b) => {
    const riskPenaltyA = a.hallucinationRisk === 'high' ? 0.35 : a.hallucinationRisk === 'medium' ? 0.15 : 0;
    const riskPenaltyB = b.hallucinationRisk === 'high' ? 0.35 : b.hallucinationRisk === 'medium' ? 0.15 : 0;
    return b.confidenceScore - riskPenaltyB - (a.confidenceScore - riskPenaltyA);
  });

  const primary = ranked[0];
  const agreements: string[] = [];
  const disagreements: string[] = [];
  let overlapRatioSum = 0;
  let comparisonPairs = 0;

  if (ranked.length >= 2) {
    const baseSentences = extractKeySentences(primary.text);
    const secondaryModels = ranked.slice(1);

    for (const sec of secondaryModels) {
      const secTokens = tokenizeNormalized(sec.text);
      const baseTokens = tokenizeNormalized(primary.text);
      let sharedCount = 0;
      for (const tok of baseTokens) {
        if (secTokens.has(tok)) sharedCount += 1;
      }
      const unionSize = Math.max(1, baseTokens.size + secTokens.size - sharedCount);
      const jaccard = sharedCount / unionSize;
      overlapRatioSum += Math.min(1, jaccard * 2.6);
      comparisonPairs += 1;

      for (const sent of baseSentences) {
        const sTokens = tokenizeNormalized(sent);
        if (sTokens.size === 0) continue;
        let hit = 0;
        for (const t of sTokens) {
          if (secTokens.has(t)) hit += 1;
        }
        if ((hit >= 3 || hit / sTokens.size >= 0.3) && agreements.length < 4) {
          agreements.push(sent.slice(0, 180));
        }
      }

      if (jaccard < 0.14) {
        disagreements.push(
          `${sec.model} (${sec.role}) diverged substantially in framing or conclusions compared to ${primary.model}.`
        );
      }
    }
  } else {
    agreements.push(`Single model verified response delivered by ${primary.model} (${primary.role}).`);
  }

  const avgOverlap = comparisonPairs > 0 ? overlapRatioSum / comparisonPairs : 0.78;
  const riskPenalty = primary.hallucinationRisk === 'high' ? 30 : primary.hallucinationRisk === 'medium' ? 12 : 0;
  const consensusScore = Math.round(
    Math.max(25, Math.min(98, avgOverlap * 100 * 0.55 + primary.confidenceScore * 45 - riskPenalty))
  );

  const uniqueAgreements = Array.from(new Set(agreements));
  const consensusFooter =
    ranked.length > 1
      ? [
          '',
          '---',
          `### Multi-AI Cross-Verification Consensus (${consensusScore}% Agreement across ${ranked.length} models)`,
          `- **Primary Synthesis:** ${primary.model} (${primary.role})`,
          `- **Cross-Checking Models:** ${ranked.slice(1).map((m) => `${m.model} (${m.role})`).join(', ')}`,
          ...(uniqueAgreements.length > 0
            ? [`- **Corroborated Points:** ${uniqueAgreements.slice(0, 2).join(' | ')}`]
            : []),
          ...(disagreements.length > 0 ? [`- **Divergence Notes:** ${disagreements.join(' ')}`] : []),
        ].join('\n')
      : '';

  const synthesis = `${primary.text.trim()}${consensusFooter}`;
  const selfCheck = runSelfCheck({
    query: params.query,
    responseText: synthesis,
    memories: params.memories,
    sources: params.sources,
    isOfflineFallback: primary.model === 'local-deterministic',
  });

  return {
    query: params.query,
    synthesis,
    consensusScore,
    agreements: uniqueAgreements,
    disagreements,
    modelOutputs: params.modelOutputs,
    selfCheck,
    latencyMs: Math.max(1, Date.now() - start),
    createdAt: new Date().toISOString(),
  };
}
