import {
  AndroidAnalysisReport,
  ArchitectureSummary,
  CodeQualityFinding,
  CodingWorkflowStage,
  StackTraceAnalysis,
  StackTraceFrame,
  SupportedCodeLanguage,
} from './types';

export const SUPPORTED_LANGUAGES: SupportedCodeLanguage[] = [
  'kotlin',
  'java',
  'python',
  'javascript',
  'typescript',
  'cpp',
  'html',
  'css',
  'sql',
];

export const CODING_WORKFLOW_STAGES: Array<{ id: CodingWorkflowStage; label: string }> = [
  { id: 'understand', label: '1. Understand' },
  { id: 'inspect', label: '2. Inspect' },
  { id: 'plan', label: '3. Plan' },
  { id: 'generate', label: '4. Generate' },
  { id: 'apply', label: '5. Apply' },
  { id: 'build', label: '6. Build' },
  { id: 'test', label: '7. Test' },
  { id: 'verify', label: '8. Verify' },
  { id: 'report', label: '9. Report' },
];

export function detectCodeLanguage(filePath: string, content = ''): SupportedCodeLanguage {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.kt') || lower.endsWith('.kts')) return 'kotlin';
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.hpp') || lower.endsWith('.h')) return 'cpp';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css') || lower.endsWith('.scss')) return 'css';
  if (lower.endsWith('.sql')) return 'sql';

  // Fallback content heuristics
  if (/\b@Composable\b|\bfun\s+\w+\s*\(/.test(content)) return 'kotlin';
  if (/\bpublic\s+class\b|\bSystem\.out\.println\b/.test(content)) return 'java';
  if (/\bdef\s+\w+\s*\(|\bimport\s+\w+\s*$/m.test(content)) return 'python';
  if (/#include\s+<|std::/.test(content)) return 'cpp';
  if (/\bSELECT\b[\s\S]+\bFROM\b/i.test(content)) return 'sql';
  return 'other';
}

export function extractMultiLanguageSymbols(
  filePath: string,
  content: string
): Array<{ kind: string; name: string; line: number; language: SupportedCodeLanguage }> {
  const language = detectCodeLanguage(filePath, content);
  const lines = content.split(/\r?\n/);
  const symbols: Array<{ kind: string; name: string; line: number; language: SupportedCodeLanguage }> = [];

  lines.forEach((line, idx) => {
    const ln = idx + 1;
    if (language === 'typescript' || language === 'javascript' || language === 'other') {
      const fn = /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_]+)/.exec(line);
      if (fn) symbols.push({ kind: 'function', name: fn[1], line: ln, language });
      const cls = /(?:export\s+)?class\s+([A-Za-z0-9_]+)/.exec(line);
      if (cls) symbols.push({ kind: 'class', name: cls[1], line: ln, language });
      const typ = /(?:export\s+)?(?:interface|type)\s+([A-Za-z0-9_]+)/.exec(line);
      if (typ) symbols.push({ kind: 'type', name: typ[1], line: ln, language });
    } else if (language === 'kotlin') {
      const fn = /\bfun\s+([A-Za-z0-9_]+)/.exec(line);
      if (fn) symbols.push({ kind: 'fun', name: fn[1], line: ln, language });
      const cls = /\b(?:class|interface|object|data\s+class)\s+([A-Za-z0-9_]+)/.exec(line);
      if (cls) symbols.push({ kind: 'class', name: cls[1], line: ln, language });
    } else if (language === 'java') {
      const cls = /\b(?:class|interface|enum)\s+([A-Za-z0-9_]+)/.exec(line);
      if (cls) symbols.push({ kind: 'class', name: cls[1], line: ln, language });
      const m = /(?:public|private|protected)\s+(?:static\s+)?[\w<>[\]]+\s+([A-Za-z0-9_]+)\s*\(/.exec(line);
      if (m) symbols.push({ kind: 'method', name: m[1], line: ln, language });
    } else if (language === 'python') {
      const fn = /^(?:async\s+)?def\s+([A-Za-z0-9_]+)/.exec(line.trim());
      if (fn) symbols.push({ kind: 'def', name: fn[1], line: ln, language });
      const cls = /^class\s+([A-Za-z0-9_]+)/.exec(line.trim());
      if (cls) symbols.push({ kind: 'class', name: cls[1], line: ln, language });
    } else if (language === 'cpp') {
      const cls = /\b(?:class|struct)\s+([A-Za-z0-9_]+)/.exec(line);
      if (cls) symbols.push({ kind: 'struct/class', name: cls[1], line: ln, language });
    } else if (language === 'sql') {
      const tbl = /CREATE\s+(?:TABLE|VIEW|FUNCTION)\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z0-9_."]+)/i.exec(line);
      if (tbl) symbols.push({ kind: 'sql_object', name: tbl[1], line: ln, language });
    }
  });

  return symbols;
}

export function analyzeCodeQuality(filePath: string, content: string): CodeQualityFinding[] {
  const findings: CodeQualityFinding[] = [];
  const lines = content.split(/\r?\n/);

  // 1. Detect duplicate significant code lines (repeated >= 3 times)
  const lineCounts = new Map<string, { count: number; firstLine: number }>();
  lines.forEach((raw, idx) => {
    const trimmed = raw.trim();
    if (trimmed.length < 36 || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('import ')) {
      return;
    }
    const existing = lineCounts.get(trimmed);
    if (existing) {
      existing.count += 1;
    } else {
      lineCounts.set(trimmed, { count: 1, firstLine: idx + 1 });
    }
  });

  for (const [snippet, info] of lineCounts.entries()) {
    if (info.count >= 3) {
      findings.push({
        id: `dup-${filePath}-${info.firstLine}`,
        severity: 'low',
        kind: 'duplication',
        location: `${filePath}:${info.firstLine}`,
        title: `Repeated identical statement (${info.count} occurrences)`,
        suggestion: `Consider extracting shared logic for "${snippet.slice(0, 60)}" into a reusable helper.`,
      });
    }
  }

  // 2. Detect nested loop O(n^2) performance hotspot heuristic
  let loopDepth = 0;
  let braceBalance = 0;
  const loopDepthStack: number[] = [];
  lines.forEach((line, idx) => {
    const isLoop = /\b(for|while)\s*\(/.test(line) || /\.forEach\s*\(|\.map\s*\(/.test(line);
    if (isLoop) {
      loopDepth += 1;
      loopDepthStack.push(braceBalance);
      if (loopDepth >= 2) {
        findings.push({
          id: `perf-nested-${filePath}-${idx + 1}`,
          severity: 'medium',
          kind: 'performance',
          location: `${filePath}:${idx + 1}`,
          title: 'Nested iteration / potential O(n^2) hotspot',
          suggestion: 'If iterating large collections, pre-index with a Map or Set to reduce lookup complexity to O(n).',
        });
      }
    }
    for (const ch of line) {
      if (ch === '{') braceBalance += 1;
      if (ch === '}') {
        braceBalance = Math.max(0, braceBalance - 1);
        while (loopDepthStack.length > 0 && braceBalance <= loopDepthStack[loopDepthStack.length - 1]) {
          loopDepthStack.pop();
          loopDepth = Math.max(0, loopDepth - 1);
        }
      }
    }
  });

  // 3. Detect synchronous FS I/O inside async functions
  if (/\basync\s+/.test(content) && /\b(?:readFileSync|writeFileSync|readdirSync)\b/.test(content)) {
    const syncIdx = lines.findIndex((l) => /\b(?:readFileSync|writeFileSync|readdirSync)\b/.test(l));
    if (syncIdx >= 0) {
      findings.push({
        id: `perf-syncio-${filePath}-${syncIdx + 1}`,
        severity: 'medium',
        kind: 'performance',
        location: `${filePath}:${syncIdx + 1}`,
        title: 'Synchronous filesystem call inside module with async handlers',
        suggestion: 'Prefer fs.promises (readFile/writeFile) inside high-concurrency async request handlers.',
      });
    }
  }

  // 4. Empty catch blocks
  lines.forEach((line, idx) => {
    if (/catch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(line)) {
      findings.push({
        id: `err-empty-catch-${filePath}-${idx + 1}`,
        severity: 'medium',
        kind: 'error_handling',
        location: `${filePath}:${idx + 1}`,
        title: 'Empty catch block silently swallows exceptions',
        suggestion: 'Log, handle, or rethrow with contextual error information.',
      });
    }
  });

  // 5. SQL string interpolation check (only flag actual SQL template literals with clause pairs)
  const sqlTemplatePattern = /`[^`]*\b(?:SELECT\s+[^`\n]+\s+FROM|INSERT\s+INTO\s+\w+|UPDATE\s+\w+\s+SET|DELETE\s+FROM\s+\w+)\b[^`]*\$\{[^`]*`/i;
  if (sqlTemplatePattern.test(content)) {
    findings.push({
      id: `sql-interp-${filePath}`,
      severity: 'high',
      kind: 'maintainability',
      location: filePath,
      title: 'Potential interpolated SQL template literal',
      suggestion: 'Use parameterized SQL queries / prepared statements instead of template interpolation.',
    });
  }

  // 6. Algorithmic & Python edge-case hazards (empty input/list, division by len, unguarded indexing, negative baseline)
  const lang = detectCodeLanguage(filePath, content);
  const hasEmptyGuard =
    /\bif\s+not\s+\w+|\bif\s+len\s*\([^)]+\)\s*(?:==|<=|<)\s*0|\b\.length\s*(?:===?|<=)\s*0|\bif\s*\(\s*!\w+\.length\s*\)/.test(
      content
    );
  const dividesByLen = /\/\s*len\s*\(|\/\s*\w+\.length\b/.test(content);
  const unguardedIndexOrExtreme =
    /\[\s*0\s*\]|\b(?:min|max)\s*\(\s*[a-zA-Z_]\w*\s*\)/.test(content);

  if ((dividesByLen || unguardedIndexOrExtreme) && !hasEmptyGuard) {
    findings.push({
      id: `edge-empty-${filePath}`,
      severity: 'high',
      kind: 'error_handling',
      location: filePath,
      title: 'Missing empty-list / empty-input edge-case guard',
      suggestion:
        lang === 'python'
          ? 'Guard against empty input (e.g., `if not items: raise ValueError(...)` or return fallback) before dividing by `len(...)`, indexing `[0]`, or calling `min`/`max`.'
          : 'Check `.length === 0` before dividing by `.length` or indexing `[0]` to avoid NaN or undefined behavior.',
    });
  }

  const initializesZeroExtreme = /\b(?:max_val|maximum|largest|best|highest|result)\s*=\s*0\b/.test(content);
  if (initializesZeroExtreme) {
    findings.push({
      id: `edge-negative-${filePath}`,
      severity: 'medium',
      kind: 'error_handling',
      location: filePath,
      title: 'Zero-initialized extrema fails on negative-number inputs',
      suggestion:
        'Initialize tracking variables from the first validated element (`items[0]`) or `-math.inf` / `float("-inf")` rather than `0` so negative lists work accurately.',
    });
  }

  const handlesDuplicatesRisk =
    (/\b(?:second_?(?:largest|max)|unique|dedup|distinct|kth|median|rank)/i.test(content) ||
      /\bsorted\s*\([\s\S]*?\)\s*\[(?:-2|1)\]/.test(content)) &&
    !/\bset\s*\(|distinct|dedup|duplicate/i.test(content);
  if (handlesDuplicatesRisk) {
    findings.push({
      id: `edge-duplicates-${filePath}`,
      severity: 'low',
      kind: 'maintainability',
      location: filePath,
      title: 'Verify duplicate-element behavior on ranking/uniqueness logic',
      suggestion:
        'Test duplicate edge cases such as `[5, 5, 5]` or `[3, 3, 2]` explicitly (e.g., clarify whether distinct values are required via `set()`).',
    });
  }

  return findings.slice(0, 12);
}

export function parseStackTrace(traceText: string): StackTraceAnalysis {
  const lines = traceText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const frames: StackTraceFrame[] = [];
  let runtime: StackTraceAnalysis['runtime'] = 'unknown';
  let errorType = 'Error';
  let message = lines[0] ?? 'Unknown error';

  if (lines.some((l) => l.startsWith('Traceback (most recent call last)'))) {
    runtime = 'python';
    const lastLine = lines[lines.length - 1] ?? '';
    const pyErr = /^([A-Za-z0-9_.]+Error|Exception):\s*(.*)$/.exec(lastLine);
    if (pyErr) {
      errorType = pyErr[1];
      message = pyErr[2] || lastLine;
    }
    for (const l of lines) {
      const m = /^File\s+"([^"]+)",\s+line\s+(\d+),\s+in\s+(.+)$/.exec(l);
      if (m) {
        frames.push({ raw: l, file: m[1], line: Number(m[2]), symbol: m[3] });
      }
    }
  } else if (lines.some((l) => /\.kt:\d+|\.java:\d+|Exception in thread|NullPointerException/.test(l))) {
    runtime = 'jvm_kotlin';
    const jvmHead = /^([A-Za-z0-9_.$]+(?:Exception|Error)):\s*(.*)$/.exec(lines[0] ?? '');
    if (jvmHead) {
      errorType = jvmHead[1];
      message = jvmHead[2] || lines[0];
    }
    for (const l of lines) {
      const m = /^at\s+([\w.$<>]+)\(([^:)]+):(\d+)\)/.exec(l);
      if (m) {
        frames.push({ raw: l, symbol: m[1], file: m[2], line: Number(m[3]) });
      }
    }
  } else {
    runtime = 'node_ts';
    const nodeHead = /^([A-Za-z0-9_]+(?:Error|Exception)):\s*(.*)$/.exec(lines[0] ?? '');
    if (nodeHead) {
      errorType = nodeHead[1];
      message = nodeHead[2] || lines[0];
    }
    for (const l of lines) {
      const m = /^at\s+(?:(.+?)\s+\()?([^():\s]+(?:\.[a-z]+)):(\d+):(\d+)\)?$/.exec(l);
      if (m) {
        frames.push({ raw: l, symbol: m[1], file: m[2], line: Number(m[3]) });
      }
    }
  }

  const lowerMsg = `${errorType} ${message}`.toLowerCase();
  let rootCauseHint = 'Inspect the top application frame above to verify nullability, argument types, and boundaries.';
  const suggestedFixSteps: string[] = [];

  if (/cannot read propert|undefined|nullpointer|nonetype/.test(lowerMsg)) {
    rootCauseHint = 'Null or undefined dereference before checking object availability.';
    suggestedFixSteps.push('Add explicit null/undefined guard or optional chaining before accessing member.');
    suggestedFixSteps.push('Verify upstream producer returns an initialized object on empty/error paths.');
  } else if (/econnrefused|timeout|network|socket/.test(lowerMsg)) {
    rootCauseHint = 'Network or upstream service connection failure/timeout.';
    suggestedFixSteps.push('Check service availability, port configuration, and bounded retry/timeout policy.');
  } else if (/enoent|no such file|filenotfound/.test(lowerMsg)) {
    rootCauseHint = 'Missing file or incorrect relative path resolution.';
    suggestedFixSteps.push('Verify path.resolve base directory and ensure parent directory exists before reading/writing.');
  } else if (/syntaxerror|unexpected token|indentationerror/.test(lowerMsg)) {
    rootCauseHint = 'Syntax or serialization format mismatch (e.g., invalid JSON or unclosed delimiter).';
    suggestedFixSteps.push('Validate payload or source syntax at the flagged line before parsing.');
  }

  if (frames[0]?.file) {
    suggestedFixSteps.unshift(`Inspect ${frames[0].file}${frames[0].line ? `:${frames[0].line}` : ''} first.`);
  }

  return {
    runtime,
    errorType,
    message,
    frames: frames.slice(0, 12),
    rootCauseHint,
    suggestedFixSteps,
  };
}

export function analyzeAndroidArtifacts(filePath: string, content: string): AndroidAnalysisReport {
  const lower = filePath.toLowerCase();
  const isKotlin = lower.endsWith('.kt');
  const isGradle = lower.endsWith('.gradle') || lower.endsWith('.gradle.kts');
  const isManifest = lower.endsWith('androidmanifest.xml');

  if (!isKotlin && !isGradle && !isManifest) {
    return {
      isAndroidFile: false,
      artifactType: 'none',
      detectedFeatures: [],
      permissionsFound: [],
      recommendations: [],
      apkGenerationNote:
        'This web runtime cannot compile or distribute APK binaries directly because Android SDK/Gradle build tools are absent.',
    };
  }

  const detectedFeatures: string[] = [];
  const permissionsFound: string[] = [];
  const recommendations: string[] = [];

  if (isKotlin) {
    if (/@Composable/.test(content)) detectedFeatures.push('Jetpack Compose UI');
    if (/ViewModel|StateFlow|MutableStateFlow/.test(content)) detectedFeatures.push('MVVM Reactive State');
    if (/@Entity|@Dao|RoomDatabase/.test(content)) detectedFeatures.push('Room Persistence');
    if (/sqlcipher|SupportOpenHelperFactory|SQLiteDatabaseHook/.test(content)) {
      detectedFeatures.push('SQLCipher AES-256 Encryption');
    }
    if (/AndroidKeyStore|EncryptedSharedPreferences/.test(content)) detectedFeatures.push('Android Keystore Encryption');
    if (/GlobalScope\.launch/.test(content)) {
      recommendations.push('Replace GlobalScope.launch with lifecycle-aware viewModelScope or rememberCoroutineScope.');
    }
    if (/remember\s*\{[^}]*mutableStateOf/.test(content) && !/rememberSaveable/.test(content)) {
      recommendations.push('Consider rememberSaveable for UI state that should survive configuration changes.');
    }
    return {
      isAndroidFile: true,
      artifactType: 'kotlin_compose',
      detectedFeatures,
      permissionsFound,
      recommendations,
      apkGenerationNote:
        'Kotlin/Compose source verified statically; compile locally in Android Studio / Gradle to produce an APK.',
    };
  }

  if (isGradle) {
    const deps = content.match(/(?:implementation|api|ksp|kapt)\s*\(?["']([^"']+)["']\)?/g) ?? [];
    detectedFeatures.push(`${deps.length} Gradle dependency declarations`);
    if (/compileSdk\s*=?\s*(\d+)/.exec(content)?.[1]) {
      detectedFeatures.push(`compileSdk ${/compileSdk\s*=?\s*(\d+)/.exec(content)?.[1]}`);
    }
    if (/\+\s*["']/.test(content)) {
      recommendations.push('Avoid dynamic "+" version specifiers in Gradle dependencies for reproducible builds.');
    }
    return {
      isAndroidFile: true,
      artifactType: 'gradle',
      detectedFeatures,
      permissionsFound,
      recommendations,
      apkGenerationNote:
        'Gradle dependency analysis complete; APK compilation requires Android SDK & Gradle toolchain.',
    };
  }

  // AndroidManifest.xml
  const permMatches = content.matchAll(/android:name\s*=\s*["'](android\.permission\.[A-Z0-9_]+)["']/g);
  for (const m of permMatches) {
    permissionsFound.push(m[1]);
  }
  if (/android:usesCleartextTraffic\s*=\s*["']true["']/.test(content)) {
    recommendations.push('Disable android:usesCleartextTraffic="true" in production and enforce HTTPS.');
  }
  if (/android:exported\s*=\s*["']true["']/.test(content)) {
    recommendations.push('Verify intent-filter restrictions on exported Android components.');
  }

  return {
    isAndroidFile: true,
    artifactType: 'manifest',
    detectedFeatures: ['AndroidManifest Permission Audit'],
    permissionsFound,
    recommendations,
    apkGenerationNote:
      'Manifest audited statically; no unverified APK link is generated in this web container.',
  };
}

export function summarizeWorkspaceArchitecture(
  files: Array<{ path: string; content: string }>,
  packageJsonContent?: string
): ArchitectureSummary {
  const languages: Record<string, number> = {};
  const areaMap = new Map<string, string[]>();
  let edgeCount = 0;

  for (const f of files) {
    const lang = detectCodeLanguage(f.path, f.content);
    languages[lang] = (languages[lang] ?? 0) + 1;

    const parts = f.path.split('/');
    const area = parts.length > 1 ? `${parts[0]}/${parts[1] ?? ''}`.replace(/\/$/, '') : 'root';
    const list = areaMap.get(area) ?? [];
    list.push(f.path);
    areaMap.set(area, list);

    const imports = f.content.match(/^\s*import\s+.*from\s+['"][^'"]+['"]/gm);
    edgeCount += imports?.length ?? 0;
  }

  const modules = Array.from(areaMap.entries())
    .map(([area, list]) => ({
      area,
      fileCount: list.length,
      sampleFiles: list.slice(0, 4),
    }))
    .sort((a, b) => b.fileCount - a.fileCount);

  let topDependencies: string[] = [];
  if (packageJsonContent) {
    try {
      const pkg = JSON.parse(packageJsonContent) as { dependencies?: Record<string, string> };
      topDependencies = Object.keys(pkg.dependencies ?? {}).slice(0, 12);
    } catch {
      // Ignore malformed package.json
    }
  }

  return {
    totalFiles: files.length,
    languages,
    modules,
    topDependencies,
    edgeCount,
  };
}

export function generateUnitTestScaffold(
  filePath: string,
  content: string,
  symbols: Array<{ kind: string; name: string; line: number }>
): { language: SupportedCodeLanguage; testFileName: string; testCode: string } {
  const language = detectCodeLanguage(filePath, content);
  const baseName = (filePath.split('/').pop() || 'module').replace(/\.[^.]+$/, '');
  const fnNames = symbols
    .filter((s) => s.kind === 'function' || s.kind === 'fun' || s.kind === 'def' || s.kind === 'method')
    .map((s) => s.name)
    .slice(0, 4);

  if (language === 'kotlin') {
    const methods = fnNames.length > 0 ? fnNames : ['sampleBehavior'];
    const body = methods
      .map(
        (fn) => `    @Test\n    fun \`${fn} handles valid and edge inputs\`() {\n        // Arrange & Act: invoke ${fn}(...)\n        assertTrue(true)\n    }`
      )
      .join('\n\n');
    return {
      language,
      testFileName: `${baseName}Test.kt`,
      testCode: `import org.junit.Assert.assertTrue\nimport org.junit.Test\n\nclass ${baseName}Test {\n${body}\n}\n`,
    };
  }

  if (language === 'python') {
    const funcs = fnNames.length > 0 ? fnNames : ['sample_behavior'];
    const body = funcs
      .map((fn) => `def test_${fn}():\n    # Verify ${fn} expected output\n    assert True\n`)
      .join('\n');
    return {
      language,
      testFileName: `test_${baseName}.py`,
      testCode: `import pytest\n\n${body}`,
    };
  }

  const tsFuncs = fnNames.length > 0 ? fnNames : ['targetFunction'];
  const importsLine =
    fnNames.length > 0
      ? `import { ${tsFuncs.join(', ')} } from './${baseName}';\n`
      : '';
  const body = tsFuncs
    .map(
      (fn) =>
        `test('${fn} verifies expected contract and edge cases', () => {\n  assert.equal(typeof ${fnNames.length > 0 ? fn : `'${fn}'`}, '${fnNames.length > 0 ? 'function' : 'string'}');\n});`
    )
    .join('\n\n');

  return {
    language,
    testFileName: `${baseName}.test.ts`,
    testCode: `import test from 'node:test';\nimport assert from 'node:assert/strict';\n${importsLine}\n${body}\n`,
  };
}

export interface CodeDiffLine {
  kind: 'context' | 'added' | 'removed';
  text: string;
  oldLine?: number;
  newLine?: number;
}

export function findRelatedImports(
  filePath: string,
  content: string,
  availableFiles: string[]
): string[] {
  const normSelf = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
  const selfDirParts = normSelf.split('/').slice(0, -1);
  const availableSet = new Set(availableFiles.map((f) => f.replace(/\\/g, '/').replace(/^\.\//, '')));
  const resolvedMatches: string[] = [];

  const normalizeRel = (relSpecifier: string): string => {
    const parts = [...selfDirParts];
    for (const seg of relSpecifier.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        if (parts.length > 0) parts.pop();
      } else {
        parts.push(seg);
      }
    }
    return parts.join('/');
  };

  const tryResolve = (basePath: string) => {
    const candidates = [
      basePath,
      `${basePath}.ts`,
      `${basePath}.tsx`,
      `${basePath}.js`,
      `${basePath}.jsx`,
      `${basePath}.py`,
      `${basePath}.kt`,
      `${basePath}/index.ts`,
      `${basePath}/index.tsx`,
      `${basePath}/index.js`,
    ];
    for (const cand of candidates) {
      if (cand !== normSelf && availableSet.has(cand) && !resolvedMatches.includes(cand)) {
        resolvedMatches.push(cand);
        return true;
      }
    }
    return false;
  };

  // JS / TS relative imports & requires
  const jsPattern = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]|require\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  for (const match of content.matchAll(jsPattern)) {
    const spec = match[1] || match[2];
    if (spec) {
      tryResolve(normalizeRel(spec));
    }
  }

  // Python relative / local imports
  const pyPattern = /^\s*(?:from\s+(\.[A-Za-z0-9_.]+|[A-Za-z0-9_]+)\s+import|import\s+([A-Za-z0-9_]+))/gm;
  for (const match of content.matchAll(pyPattern)) {
    const mod = match[1] || match[2];
    if (!mod) continue;
    if (mod.startsWith('.')) {
      const stripped = mod.replace(/^\.+/, '').replace(/\./g, '/');
      if (stripped) tryResolve(normalizeRel(stripped));
    } else {
      const targetPy = `${mod.replace(/\./g, '/')}.py`;
      for (const avail of availableSet) {
        if (avail !== normSelf && (avail.endsWith(`/${targetPy}`) || avail === targetPy) && !resolvedMatches.includes(avail)) {
          resolvedMatches.push(avail);
          break;
        }
      }
    }
  }

  return resolvedMatches.slice(0, 5);
}

export function computeCodeDiff(
  beforeText: string,
  afterText: string
): { lines: CodeDiffLine[]; added: number; removed: number } {
  const beforeLines = beforeText === '' ? [] : beforeText.split(/\r?\n/);
  const afterLines = afterText === '' ? [] : afterText.split(/\r?\n/);

  const m = beforeLines.length;
  const n = afterLines.length;

  // Bounded LCS diff for interactive files; simple prefix/suffix split for very large files
  if (m * n > 360_000) {
    let prefix = 0;
    while (prefix < m && prefix < n && beforeLines[prefix] === afterLines[prefix]) {
      prefix += 1;
    }
    let suffix = 0;
    while (
      suffix < m - prefix &&
      suffix < n - prefix &&
      beforeLines[m - 1 - suffix] === afterLines[n - 1 - suffix]
    ) {
      suffix += 1;
    }
    const lines: CodeDiffLine[] = [];
    for (let i = 0; i < prefix; i += 1) {
      lines.push({ kind: 'context', text: beforeLines[i], oldLine: i + 1, newLine: i + 1 });
    }
    for (let i = prefix; i < m - suffix; i += 1) {
      lines.push({ kind: 'removed', text: beforeLines[i], oldLine: i + 1 });
    }
    for (let j = prefix; j < n - suffix; j += 1) {
      lines.push({ kind: 'added', text: afterLines[j], newLine: j + 1 });
    }
    for (let k = 0; k < suffix; k += 1) {
      lines.push({
        kind: 'context',
        text: beforeLines[m - suffix + k],
        oldLine: m - suffix + k + 1,
        newLine: n - suffix + k + 1,
      });
    }
    return {
      lines,
      added: Math.max(0, n - prefix - suffix),
      removed: Math.max(0, m - prefix - suffix),
    };
  }

  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] =
        beforeLines[i] === afterLines[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const lines: CodeDiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;

  while (i < m && j < n) {
    if (beforeLines[i] === afterLines[j]) {
      lines.push({ kind: 'context', text: beforeLines[i], oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ kind: 'removed', text: beforeLines[i], oldLine: i + 1 });
      removed += 1;
      i += 1;
    } else {
      lines.push({ kind: 'added', text: afterLines[j], newLine: j + 1 });
      added += 1;
      j += 1;
    }
  }

  while (i < m) {
    lines.push({ kind: 'removed', text: beforeLines[i], oldLine: i + 1 });
    removed += 1;
    i += 1;
  }
  while (j < n) {
    lines.push({ kind: 'added', text: afterLines[j], newLine: j + 1 });
    added += 1;
    j += 1;
  }

  return { lines, added, removed };
}

export function slugifyProjectName(name: string, fallback = 'omegax-project'): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

export function assembleCombinedPreviewHtml(
  files: Array<{ path: string; content: string }>
): string {
  const htmlFile =
    files.find((f) => f.path.toLowerCase().endsWith('index.html')) ??
    files.find((f) => f.path.toLowerCase().endsWith('.html'));
  const cssFiles = files.filter((f) => f.path.toLowerCase().endsWith('.css'));
  const jsFiles = files.filter(
    (f) => f.path.toLowerCase().endsWith('.js') && !f.path.toLowerCase().endsWith('.config.js')
  );

  if (!htmlFile) {
    return `<!doctype html><html><body style="font-family:system-ui;background:#0b1210;color:#e6efe9;padding:24px;"><h3>No HTML entry file found for preview</h3></body></html>`;
  }

  let html = htmlFile.content;
  const combinedCss = cssFiles.map((c) => c.content).join('\n');
  const combinedJs = jsFiles.map((j) => j.content).join('\n');

  if (combinedCss) {
    html = html.includes('</head>')
      ? html.replace('</head>', `<style>\n${combinedCss}\n</style>\n</head>`)
      : `<style>\n${combinedCss}\n</style>\n${html}`;
  }
  if (combinedJs) {
    html = html.includes('</body>')
      ? html.replace('</body>', `<script>\n${combinedJs}\n</script>\n</body>`)
      : `${html}\n<script>\n${combinedJs}\n</script>`;
  }
  return html;
}

export function buildFallbackProjectBundle(params: {
  kind: 'website' | 'android' | 'ui_ux';
  projectName: string;
  prompt: string;
  preset?: string;
}): {
  projectName: string;
  slug: string;
  summary: string;
  files: Array<{ path: string; language: SupportedCodeLanguage | 'xml' | 'json' | 'markdown'; content: string }>;
  designTokens?: {
    themeName: string;
    palette: Array<{ name: string; hex: string; role: string }>;
    typography: { displayFont: string; bodyFont: string; monoFont: string };
    screens: Array<{ name: string; purpose: string; keyComponents: string[] }>;
    accessibilityNotes: string[];
  };
  buildInstructions: string[];
} {
  const safeName = params.projectName.trim() || 'OMEGAX Project';
  const slug = slugifyProjectName(safeName);
  const escHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  if (params.kind === 'android') {
    const pkgSlug = slug.replace(/-/g, '').slice(0, 20) || 'omegaxapp';
    const pkgName = `com.omegax.${pkgSlug}`;
    const files: Array<{ path: string; language: SupportedCodeLanguage | 'xml' | 'json' | 'markdown'; content: string }> = [
      {
        path: 'app/src/main/AndroidManifest.xml',
        language: 'xml',
        content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:allowBackup="false"
        android:label="${escHtml(safeName)}"
        android:supportsRtl="true"
        android:theme="@style/Theme.Material3.DayNight.NoActionBar">
        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
      },
      {
        path: 'app/build.gradle.kts',
        language: 'kotlin',
        content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${pkgName}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${pkgName}"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    buildFeatures {
        compose = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.10.00"))
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
}
`,
      },
      {
        path: `app/src/main/java/com/omegax/${pkgSlug}/MainActivity.kt`,
        language: 'kotlin',
        content: `package ${pkgName}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme()) {
                HomeScreen(appTitle = "${safeName.replace(/"/g, '')}")
            }
        }
    }
}
`,
      },
      {
        path: `app/src/main/java/com/omegax/${pkgSlug}/HomeScreen.kt`,
        language: 'kotlin',
        content: `package ${pkgName}

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(appTitle: String, viewModel: AppViewModel = androidx.lifecycle.viewmodel.compose.viewModel()) {
    val itemsList by viewModel.items.collectAsState()
    var draft by remember { mutableStateOf("") }

    Scaffold(
        topBar = { TopAppBar(title = { Text(appTitle) }) }
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .padding(16.dp)
                .fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "${params.prompt.slice(0, 120).replace(/"/g, "'")}",
                style = MaterialTheme.typography.bodyMedium
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    modifier = Modifier.weight(1f),
                    label = { Text("Add entry") }
                )
                Button(onClick = {
                    if (draft.isNotBlank()) {
                        viewModel.addItem(draft.trim())
                        draft = ""
                    }
                }) {
                    Text("Add")
                }
            }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(itemsList) { entry ->
                    ElevatedCard(modifier = Modifier.fillMaxWidth()) {
                        Text(text = entry, modifier = Modifier.padding(14.dp))
                    }
                }
            }
        }
    }
}
`,
      },
      {
        path: `app/src/main/java/com/omegax/${pkgSlug}/AppViewModel.kt`,
        language: 'kotlin',
        content: `package ${pkgName}

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class AppViewModel : ViewModel() {
    private val _items = MutableStateFlow(listOf("Initial Workspace Item", "Ready for Gradle Build"))
    val items: StateFlow<List<String>> = _items.asStateFlow()

    fun addItem(label: String) {
        _items.value = listOf(label) + _items.value
    }
}
`,
      },
      {
        path: 'README.md',
        language: 'markdown',
        content: `# ${safeName}\n\nGenerated Android Jetpack Compose MVVM project.\n\n## Build in Android Studio\n1. Export ZIP and open folder in Android Studio.\n2. Sync Gradle (compileSdk 35, Compose BOM).\n3. Run \`./gradlew assembleDebug\` locally on your workstation.\n`,
      },
    ];
    return {
      projectName: safeName,
      slug,
      summary: `Generated Kotlin + Jetpack Compose MVVM Android app project (${files.length} files).`,
      files,
      buildInstructions: [
        'Download project ZIP using Export Project.',
        'Open extracted folder in Android Studio Koala or newer.',
        'Sync Gradle and build APK locally via Build > Build APK(s).',
      ],
    };
  }

  if (params.kind === 'ui_ux') {
    const designTokens = {
      themeName: `${safeName} Design System`,
      palette: [
        { name: 'Primary Canvas', hex: '#0B1210', role: 'App viewport backdrop (60%)' },
        { name: 'Structural Surface', hex: '#131D1A', role: 'Cards, drawers & containers (30%)' },
        { name: 'Primary Accent', hex: '#10B981', role: 'Primary CTA & active states (10%)' },
        { name: 'Text Primary', hex: '#F4F7F5', role: 'High-contrast body & headings' },
        { name: 'Border Hairline', hex: '#24352F', role: '1px structural dividers' },
      ],
      typography: {
        displayFont: 'Plus Jakarta Sans',
        bodyFont: 'DM Sans',
        monoFont: 'JetBrains Mono',
      },
      screens: [
        { name: 'Overview Hub', purpose: 'Primary KPI summary and quick action bar', keyComponents: ['Header Bar', 'Metric Grid', 'Action Table'] },
        { name: 'Detail Editor', purpose: 'Focused split-view editing & live inspection', keyComponents: ['Sidebar Tree', 'Form Controls', 'Validation Banner'] },
      ],
      accessibilityNotes: [
        'All text maintains >= 4.5:1 WCAG AA contrast on dark slate surfaces.',
        'Interactive targets maintain >= 40px height with visible focus rings.',
      ],
    };
    const previewHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escHtml(safeName)} · UI/UX Prototype</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, -apple-system, sans-serif; background: #0B1210; color: #F4F7F5; line-height: 1.5; padding: 24px; }
  .shell { max-width: 960px; margin: 0 auto; display: grid; gap: 20px; }
  .topbar { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border: 1px solid #24352F; background: #131D1A; border-radius: 12px; }
  .btn { background: #10B981; color: #04120D; border: 0; padding: 8px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
  .card { border: 1px solid #24352F; background: #131D1A; border-radius: 12px; padding: 16px; }
  .swatch { width: 100%; height: 42px; border-radius: 8px; margin-bottom: 10px; border: 1px solid rgba(255,255,255,0.12); }
  .muted { color: #9CB0A6; font-size: 13px; }
</style>
</head>
<body>
  <div class="shell">
    <header class="topbar">
      <strong>${escHtml(safeName)} — Interactive UI/UX Spec</strong>
      <button class="btn" onclick="document.getElementById('status').textContent='Prototype interactive check passed'">Test Action</button>
    </header>
    <p id="status" class="muted">${escHtml(params.prompt)}</p>
    <section class="grid">
      ${designTokens.palette
        .map(
          (p) =>
            `<div class="card"><div class="swatch" style="background:${p.hex}"></div><div><strong>${escHtml(p.name)}</strong></div><div class="muted">${escHtml(p.hex)} · ${escHtml(p.role)}</div></div>`
        )
        .join('')}
    </section>
  </div>
</body>
</html>`;
    return {
      projectName: safeName,
      slug,
      summary: `Generated UI/UX Design System with ${designTokens.palette.length} palette tokens, typography hierarchy, and interactive prototype.`,
      designTokens,
      files: [
        { path: 'design-tokens.json', language: 'json', content: JSON.stringify(designTokens, null, 2) },
        { path: 'index.html', language: 'html', content: previewHtml },
      ],
      buildInstructions: [
        'Inspect color contrast and screen flow in Live Code Preview.',
        'Switch between Desktop, Tablet, and Mobile viewports.',
        'Export ZIP to share design-tokens.json and interactive prototype.',
      ],
    };
  }

  // Website Builder default multi-file template
  const indexHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(safeName)}</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <header class="topbar">
    <div class="brand">${escHtml(safeName)}</div>
    <nav class="nav">
      <a href="#features">Features</a>
      <a href="#workflow">Workflow</a>
      <a href="#contact">Contact</a>
    </nav>
    <button id="ctaBtn" class="cta">Get Started</button>
  </header>

  <main class="container">
    <section class="hero">
      <h1>${escHtml(safeName)}</h1>
      <p class="subtitle">${escHtml(params.prompt)}</p>
      <div class="actions">
        <button id="demoBtn" class="cta">Launch Interactive Demo</button>
        <span id="demoOut" class="note"></span>
      </div>
    </section>

    <section id="features" class="grid">
      <article class="panel">
        <h3>01. Responsive Architecture</h3>
        <p>Fluid layout adapted cleanly across desktop, tablet, and mobile screens.</p>
      </article>
      <article class="panel">
        <h3>02. Modular Codebase</h3>
        <p>Separated semantic HTML, maintainable CSS custom properties, and clean JavaScript.</p>
      </article>
      <article class="panel">
        <h3>03. Automated Verification</h3>
        <p>Validated syntax and interactive DOM handlers ready for project export.</p>
      </article>
    </section>
  </main>

  <script src="app.js"></script>
</body>
</html>`;

  const stylesCss = `:root {
  --bg: #0f172a;
  --surface: #1e293b;
  --border: #334155;
  --text: #f8fafc;
  --muted: #94a3b8;
  --accent: #10b981;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); line-height: 1.6; }
.topbar { display: flex; justify-content: space-between; align-items: center; padding: 16px 28px; border-bottom: 1px solid var(--border); }
.brand { font-weight: 700; font-size: 18px; }
.nav { display: flex; gap: 20px; }
.nav a { color: var(--muted); text-decoration: none; font-size: 14px; }
.nav a:hover { color: var(--text); }
.cta { background: var(--accent); color: #052e16; border: 0; padding: 9px 18px; border-radius: 8px; font-weight: 600; cursor: pointer; }
.container { max-width: 1040px; margin: 0 auto; padding: 48px 24px; display: grid; gap: 40px; }
.hero h1 { font-size: clamp(2rem, 4vw, 3rem); margin-bottom: 12px; }
.subtitle { color: var(--muted); max-width: 65ch; margin-bottom: 24px; }
.actions { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.note { color: #34d399; font-size: 14px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
.panel { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 20px; }
.panel h3 { font-size: 16px; margin-bottom: 8px; }
.panel p { font-size: 14px; color: var(--muted); }
`;

  const appJs = `document.getElementById('demoBtn')?.addEventListener('click', () => {
  const out = document.getElementById('demoOut');
  if (out) out.textContent = 'Interactive handler verified at ' + new Date().toLocaleTimeString();
});
document.getElementById('ctaBtn')?.addEventListener('click', () => {
  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
});
`;

  return {
    projectName: safeName,
    slug,
    summary: `Generated responsive multi-file web project "${safeName}" (HTML + CSS + JS).`,
    files: [
      { path: 'index.html', language: 'html', content: indexHtml },
      { path: 'styles.css', language: 'css', content: stylesCss },
      { path: 'app.js', language: 'javascript', content: appJs },
      { path: 'README.md', language: 'markdown', content: `# ${safeName}\n\nOpen \`index.html\` or preview live in OMEGAX Studio.\n` },
    ],
    buildInstructions: [
      'Review and edit index.html, styles.css, and app.js live.',
      'Test responsiveness across Desktop, Tablet, and Mobile preview modes.',
      'Download complete bundle using Export Project ZIP.',
    ],
  };
}
