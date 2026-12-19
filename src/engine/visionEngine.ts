import {
  VisionAnalysisMode,
  VisionBoundingBox,
  VisionComparisonDiff,
  VisionKeyValueField,
  VisionRecord,
  VisionSpecializedDomain,
} from './types';

export const SPECIALIZED_VISION_DISCLAIMERS: Record<VisionSpecializedDomain, string> = {
  none: '',
  plant:
    'Visual observation only — not certified botanical or agricultural pathology advice. Verify plant species/treatment locally.',
  component:
    'Visual hardware observation only — verify exact part numbers, pinouts, and voltage ratings against official datasheets before powering hardware.',
  product:
    'Visual inspection only — packaging, serial authenticity, and specifications should be cross-checked against manufacturer documentation.',
  vehicle:
    'Visual vehicle inspection only — never substitute visual AI remarks for certified mechanical diagnostics or safety inspections.',
  educational:
    'Study and diagram interpretation aid — double-check critical steps, units, and measurements.',
};

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

export function normalizeImageMimeType(mimeType: string): string {
  const clean = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (clean === 'image/jpg') return 'image/jpeg';
  return clean;
}

export function validateVisionUpload(params: {
  mimeType: string;
  base64Data: string;
  maxBytes?: number;
}): { valid: boolean; detectedMime?: string; sizeBytes: number; error?: string } {
  const maxBytes = params.maxBytes ?? 10 * 1024 * 1024;
  const normalizedMime = normalizeImageMimeType(params.mimeType);
  if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    return {
      valid: false,
      sizeBytes: 0,
      error: `Unsupported image MIME type "${params.mimeType}". Allowed: PNG, JPEG, WEBP.`,
    };
  }
  const cleanB64 = (
    params.base64Data.includes(',') ? params.base64Data.split(',')[1] : params.base64Data
  ).replace(/\s+/g, '');

  if (!cleanB64 || cleanB64.length < 16) {
    return { valid: false, sizeBytes: 0, error: 'Image payload is empty or malformed.' };
  }

  const approxSize = Math.floor((cleanB64.length * 3) / 4);
  if (approxSize > maxBytes) {
    return {
      valid: false,
      sizeBytes: approxSize,
      error: `Image exceeds ${(maxBytes / (1024 * 1024)).toFixed(0)} MB limit.`,
    };
  }

  // Decode first 16 bytes cleanly across browser and Node
  let headBytes: Uint8Array;
  try {
    const sample = cleanB64.slice(0, 24);
    const bin =
      typeof atob === 'function'
        ? atob(sample)
        : Buffer.from(sample, 'base64').toString('binary');
    headBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) headBytes[i] = bin.charCodeAt(i);
  } catch {
    return { valid: false, sizeBytes: approxSize, error: 'Invalid base64 image data.' };
  }

  const isPng =
    headBytes.length >= 4 &&
    headBytes[0] === 0x89 &&
    headBytes[1] === 0x50 &&
    headBytes[2] === 0x4e &&
    headBytes[3] === 0x47;
  const isJpg =
    headBytes.length >= 3 &&
    headBytes[0] === 0xff &&
    headBytes[1] === 0xd8 &&
    headBytes[2] === 0xff;
  const isWebp =
    headBytes.length >= 12 &&
    headBytes[0] === 0x52 &&
    headBytes[1] === 0x49 &&
    headBytes[2] === 0x46 &&
    headBytes[3] === 0x46 &&
    headBytes[8] === 0x57 &&
    headBytes[9] === 0x45 &&
    headBytes[10] === 0x42 &&
    headBytes[11] === 0x50;

  if (!isPng && !isJpg && !isWebp) {
    return {
      valid: false,
      sizeBytes: approxSize,
      error:
        'Uploaded image failed magic-byte signature verification (expected PNG, JPEG, or WEBP).',
    };
  }

  return {
    valid: true,
    detectedMime: isPng ? 'image/png' : isJpg ? 'image/jpeg' : 'image/webp',
    sizeBytes: approxSize,
  };
}

export function normalizeBoundingBoxes(rawBoxes: VisionBoundingBox[]): {
  boxes: VisionBoundingBox[];
  counts: Record<string, number>;
} {
  const boxes: VisionBoundingBox[] = [];
  const counts: Record<string, number> = {};

  for (const item of rawBoxes) {
    if (!item || !Array.isArray(item.box2d) || item.box2d.length !== 4 || !item.label?.trim()) {
      continue;
    }
    const clamp = (n: number) => Math.max(0, Math.min(1000, Math.round(Number(n) || 0)));
    const y1 = clamp(item.box2d[0]);
    const x1 = clamp(item.box2d[1]);
    const y2 = clamp(item.box2d[2]);
    const x2 = clamp(item.box2d[3]);
    const ymin = Math.min(y1, y2);
    const ymax = Math.max(y1, y2);
    const xmin = Math.min(x1, x2);
    const xmax = Math.max(x1, x2);

    if (ymax - ymin < 2 || xmax - xmin < 2) continue;
    const label = item.label.trim().slice(0, 48);
    counts[label] = (counts[label] ?? 0) + 1;
    boxes.push({
      label,
      confidence:
        typeof item.confidence === 'number' && Number.isFinite(item.confidence)
          ? Number(Math.max(0, Math.min(1, item.confidence)).toFixed(2))
          : undefined,
      uncertain: Boolean(
        item.uncertain || (typeof item.confidence === 'number' && item.confidence < 0.65)
      ),
      box2d: [ymin, xmin, ymax, xmax],
      note: item.note?.trim() || undefined,
    });
  }

  return { boxes, counts };
}

export function computeCropPixels(
  imageWidth: number,
  imageHeight: number,
  box2d: [number, number, number, number]
): { x: number; y: number; width: number; height: number } {
  const safeW = Math.max(1, Math.round(imageWidth));
  const safeH = Math.max(1, Math.round(imageHeight));
  const [ymin, xmin, ymax, xmax] = box2d;
  const x = Math.max(0, Math.min(safeW - 1, Math.round((xmin / 1000) * safeW)));
  const y = Math.max(0, Math.min(safeH - 1, Math.round((ymin / 1000) * safeH)));
  const width = Math.max(1, Math.min(safeW - x, Math.round(((xmax - xmin) / 1000) * safeW)));
  const height = Math.max(1, Math.min(safeH - y, Math.round(((ymax - ymin) / 1000) * safeH)));
  return { x, y, width, height };
}

export function buildVisionPrompt(params: {
  mode: VisionAnalysisMode;
  domain: VisionSpecializedDomain;
  userQuestion?: string;
  roiLabel?: string;
}): string {
  const modeGuidance: Record<VisionAnalysisMode, string> = {
    general:
      'Describe scene composition, primary subjects, spatial relationships, visible facts, and list any uncertain/occluded details separately. Also detect key visible objects with normalized [ymin, xmin, ymax, xmax] boxes and suggest 2-3 helpful follow-up questions.',
    objects:
      'Detect distinct visible objects with normalized [ymin, xmin, ymax, xmax] bounding boxes (0-1000 scale), confidence scores (0-1), and concise notes. Do not guess hidden objects.',
    ocr:
      'Perform high-accuracy OCR preserving Hindi (Devanagari), Hinglish, and English text, line layout, and tables. Mark blurry/unreadable characters explicitly as [unreadable]. Also extract clean key-value pairs (e.g., dates, totals, labels, IDs, headings) into structuredData.',
    diagram_math:
      'Explain the diagram, flowchart, chart/graph, or handwritten math equations step-by-step in stepByStepBreakdown. Extract visible equations/labels in ocrText and report unreadable labels honestly without guessing values.',
    compare:
      'Compare both images side-by-side detailing visual differences inside comparisonDiffs (added, removed, changed, unchanged) as well as visibleFacts and summary.',
    ui_screenshot:
      'Analyze UI screen/screenshot layout, navigation elements, buttons, interactive states, accessibility contrast, and typography hierarchy. Extract any visible text into ocrText and interactive controls into structuredData.',
    chart_graph:
      'Analyze chart, graph, table, or financial data visualization. Extract series data points, axes labels, trends, growth/decline rates, and numerical anomalies into structuredData and visibleFacts.',
    specialized:
      `Analyze the subject under specialized domain "${params.domain}" with cautious visual observations only; extract visible label/spec fields into structuredData when visible, and clearly note what cannot be verified from a single photo alone.`,
  };

  return [
    modeGuidance[params.mode],
    params.roiLabel?.trim()
      ? `Focused Region of Interest: The supplied image is a zoomed crop of "${params.roiLabel.trim()}". Inspect fine details closely.`
      : '',
    params.userQuestion?.trim() ? `User Question: ${params.userQuestion.trim()}` : '',
    'Truthfulness Rule: Strictly separate directly visible facts from uncertain interpretations. Never fabricate unreadable text, counts, or measurements.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export interface ParsedVisionAiPayload {
  summary: string;
  visibleFacts: string[];
  uncertainObservations: string[];
  ocrText?: string;
  structuredData?: VisionKeyValueField[];
  stepByStepBreakdown?: string[];
  comparisonDiffs?: VisionComparisonDiff;
  suggestedFollowUps?: string[];
  objects: VisionBoundingBox[];
}

export function parseVisionJsonResponse(rawText: string): ParsedVisionAiPayload {
  let cleaned = (rawText || '').trim();

  // Strip markdown ```json ... ``` code fences if model included them
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
  if (fenced?.[1]) {
    cleaned = fenced[1].trim();
  } else {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    throw new Error('Vision model returned malformed structured JSON. Please retry.');
  }

  const toStringList = (val: unknown): string[] =>
    Array.isArray(val)
      ? val.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];

  const structuredData = Array.isArray(parsed.structuredData)
    ? parsed.structuredData
        .map((row) => {
          if (!row || typeof row !== 'object') return null;
          const obj = row as { key?: unknown; value?: unknown };
          const key = String(obj.key ?? '').trim();
          const value = String(obj.value ?? '').trim();
          return key && value ? { key, value } : null;
        })
        .filter((x): x is VisionKeyValueField => Boolean(x))
    : undefined;

  let comparisonDiffs: VisionComparisonDiff | undefined;
  if (parsed.comparisonDiffs && typeof parsed.comparisonDiffs === 'object') {
    const diff = parsed.comparisonDiffs as Record<string, unknown>;
    const added = toStringList(diff.added);
    const removed = toStringList(diff.removed);
    const changed = toStringList(diff.changed);
    const unchanged = toStringList(diff.unchanged);
    if (added.length || removed.length || changed.length || unchanged.length) {
      comparisonDiffs = { added, removed, changed, unchanged };
    }
  }

  const rawObjects = Array.isArray(parsed.objects) ? (parsed.objects as VisionBoundingBox[]) : [];
  const stepByStepBreakdown = toStringList(parsed.stepByStepBreakdown);
  const suggestedFollowUps = toStringList(parsed.suggestedFollowUps).slice(0, 4);
  const ocrText = typeof parsed.ocrText === 'string' && parsed.ocrText.trim() ? parsed.ocrText.trim() : undefined;

  return {
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : 'Visual inspection complete.',
    visibleFacts: toStringList(parsed.visibleFacts),
    uncertainObservations: toStringList(parsed.uncertainObservations),
    ocrText,
    structuredData: structuredData && structuredData.length > 0 ? structuredData : undefined,
    stepByStepBreakdown: stepByStepBreakdown.length > 0 ? stepByStepBreakdown : undefined,
    comparisonDiffs,
    suggestedFollowUps: suggestedFollowUps.length > 0 ? suggestedFollowUps : undefined,
    objects: rawObjects,
  };
}

export function buildVisionMarkdownReport(record: VisionRecord): string {
  const lines: string[] = [
    `# ${record.title}`,
    `- Mode: ${record.mode}${record.domain !== 'none' ? ` (${record.domain})` : ''}`,
    `- Dimensions: ${record.imageWidth && record.imageHeight ? `${record.imageWidth}×${record.imageHeight}px` : 'Unknown'}`,
    `- Latency: ${record.latencyMs}ms${record.modelUsed ? ` · Model: ${record.modelUsed}` : ''}`,
    '',
    '## Summary',
    record.summary,
  ];

  if (record.disclaimer) {
    lines.push('', `> **Notice:** ${record.disclaimer}`);
  }

  if (record.visibleFacts.length > 0) {
    lines.push('', '## Directly Visible Facts', ...record.visibleFacts.map((f) => `- ${f}`));
  }

  if (record.uncertainObservations.length > 0) {
    lines.push(
      '',
      '## Uncertain / Low-Confidence Observations',
      ...record.uncertainObservations.map((u) => `- ${u}`)
    );
  }

  if (record.structuredData && record.structuredData.length > 0) {
    lines.push(
      '',
      '## Extracted Key-Value Fields',
      ...record.structuredData.map((kv) => `- **${kv.key}:** ${kv.value}`)
    );
  }

  if (record.stepByStepBreakdown && record.stepByStepBreakdown.length > 0) {
    lines.push(
      '',
      '## Step-by-Step Breakdown',
      ...record.stepByStepBreakdown.map((step, i) => `${i + 1}. ${step}`)
    );
  }

  if (record.comparisonDiffs) {
    lines.push('', '## Visual Comparison Diff');
    if (record.comparisonDiffs.added.length) {
      lines.push('### Added', ...record.comparisonDiffs.added.map((x) => `- ${x}`));
    }
    if (record.comparisonDiffs.removed.length) {
      lines.push('### Removed', ...record.comparisonDiffs.removed.map((x) => `- ${x}`));
    }
    if (record.comparisonDiffs.changed.length) {
      lines.push('### Changed', ...record.comparisonDiffs.changed.map((x) => `- ${x}`));
    }
    if (record.comparisonDiffs.unchanged.length) {
      lines.push('### Unchanged', ...record.comparisonDiffs.unchanged.map((x) => `- ${x}`));
    }
  }

  if (record.ocrText) {
    lines.push('', `## Extracted OCR Text (${record.ocrLanguage || 'detected'})`, '```', record.ocrText, '```');
  }

  if (record.objects.length > 0) {
    lines.push(
      '',
      `## Detected Objects (${record.objects.length})`,
      ...record.objects.map(
        (b) =>
          `- **${b.label}**${typeof b.confidence === 'number' ? ` (${Math.round(b.confidence * 100)}%)` : ''}: [${b.box2d.join(', ')}]${b.note ? ` — ${b.note}` : ''}`
      )
    );
  }

  return lines.join('\n');
}
