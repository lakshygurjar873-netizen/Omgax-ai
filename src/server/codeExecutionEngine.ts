import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { CodeExecutionRequest, CodeExecutionResult } from '../engine/types';

const execFileAsync = promisify(execFile);

const FORBIDDEN_COMMAND_PATTERNS = [
  /\brm\s+-[rf]{1,3}\s+[\/\\]/i,
  /\b(mkfs|dd\s+if=|fdisk|parted)\b/i,
  /:[(][{]\s*:[|]:&?\s*[}];\s*:/, // Fork bomb
  /\bshutdown\b|\breboot\b|\binit\s+0\b/i,
  /\bchmod\s+-[rR]\s+777\s+[\/\\]/i,
];

export function detectCodeExecutionIntent(query: string): {
  isExecutionRequest: boolean;
  language?: 'python' | 'javascript' | 'typescript' | 'bash';
  extractedCode?: string;
} {
  const clean = query.trim();
  const lower = clean.toLowerCase();

  const hasRunVerb =
    /\b(run|execute|evaluate|chalao|execute karo|run karo|run it|test it|execute it|run and show output)\b/i.test(
      lower
    );

  // Extract explicit markdown code blocks if provided
  const codeBlockMatch = /```([a-zA-Z0-9_-]+)?\s*([\s\S]*?)```/.exec(clean);
  let extractedCode: string | undefined;
  let codeLang: 'python' | 'javascript' | 'typescript' | 'bash' | undefined;

  if (codeBlockMatch) {
    const rawLang = (codeBlockMatch[1] || '').toLowerCase();
    extractedCode = codeBlockMatch[2].trim();
    if (rawLang === 'py' || rawLang === 'python') codeLang = 'python';
    else if (rawLang === 'js' || rawLang === 'javascript') codeLang = 'javascript';
    else if (rawLang === 'ts' || rawLang === 'typescript') codeLang = 'typescript';
    else if (rawLang === 'sh' || rawLang === 'bash' || rawLang === 'shell') codeLang = 'bash';
  }

  if (!codeLang) {
    if (/\b(python|py|python3)\b/i.test(lower)) codeLang = 'python';
    else if (/\b(typescript|ts|tsx)\b/i.test(lower)) codeLang = 'typescript';
    else if (/\b(javascript|node|nodejs|js)\b/i.test(lower)) codeLang = 'javascript';
    else if (/\b(bash|shell|terminal|sh)\b/i.test(lower)) codeLang = 'bash';
  }

  const isExecutionRequest =
    hasRunVerb ||
    /\b(run a calculator|build and run|execute code|code runner|run this script)\b/i.test(lower);

  return {
    isExecutionRequest,
    language: codeLang,
    extractedCode,
  };
}

export function analyzeExecutionError(
  language: string,
  stderr: string,
  stdout: string
): { errorType: string; debuggingAdvice: string; suggestedFix?: string } {
  const combined = `${stderr}\n${stdout}`;

  if (language === 'python') {
    if (/ZeroDivisionError/i.test(combined)) {
      return {
        errorType: 'ZeroDivisionError',
        debuggingAdvice: 'A division or modulo by zero occurred in your Python code.',
        suggestedFix: 'Guard against zero denominators: if denominator != 0: result = num / denominator else: handle_zero()',
      };
    }
    if (/IndentationError/i.test(combined)) {
      return {
        errorType: 'IndentationError',
        debuggingAdvice: 'Inconsistent indentation or mixed tabs/spaces detected in your Python script.',
        suggestedFix: 'Use 4 uniform spaces for all indented blocks and avoid mixing tabs with spaces.',
      };
    }
    if (/SyntaxError/i.test(combined)) {
      const match = /line\s+(\d+)/i.exec(combined);
      const lineStr = match ? ` around line ${match[1]}` : '';
      return {
        errorType: 'SyntaxError',
        debuggingAdvice: `Python detected invalid syntax${lineStr}. Check for missing colons (:), unclosed parentheses, or quotes.`,
        suggestedFix: 'Ensure all control statements (if, for, while, def) end with a colon (:), and all brackets are closed.',
      };
    }
    if (/NameError/i.test(combined)) {
      const match = /name\s+'([^']+)'\s+is\s+not\s+defined/i.exec(combined);
      const varName = match ? match[1] : 'variable';
      return {
        errorType: 'NameError',
        debuggingAdvice: `The identifier '${varName}' was referenced before being defined or imported.`,
        suggestedFix: `Define or import '${varName}' before using it in the script.`,
      };
    }
    if (/TypeError/i.test(combined)) {
      return {
        errorType: 'TypeError',
        debuggingAdvice: 'An operation was performed on incompatible data types (e.g. adding string and integer).',
        suggestedFix: 'Explicitly cast types (e.g., str(val) or int(val)) before operating on them.',
      };
    }
    if (/IndexError/i.test(combined)) {
      return {
        errorType: 'IndexError',
        debuggingAdvice: 'A list index is out of bounds.',
        suggestedFix: 'Verify list length with len(arr) before indexing, or use safe slicing.',
      };
    }
  }

  if (language === 'javascript' || language === 'typescript') {
    if (/ReferenceError/i.test(combined)) {
      const match = /([A-Za-z0-9_$]+)\s+is\s+not\s+defined/i.exec(combined);
      const varName = match ? match[1] : 'variable';
      return {
        errorType: 'ReferenceError',
        debuggingAdvice: `Identifier '${varName}' is not defined in current scope.`,
        suggestedFix: `Declare '${varName}' with const or let, or import it before calling.`,
      };
    }
    if (/TypeError/i.test(combined)) {
      return {
        errorType: 'TypeError',
        debuggingAdvice: 'A function call on a non-function or property access on null/undefined occurred.',
        suggestedFix: 'Use optional chaining (?.) and verify variable initialization before accessing properties.',
      };
    }
    if (/SyntaxError/i.test(combined)) {
      return {
        errorType: 'SyntaxError',
        debuggingAdvice: 'JavaScript/TypeScript parser encountered a syntax error.',
        suggestedFix: 'Check for missing closing braces, commas, or mismatched quotes.',
      };
    }
  }

  return {
    errorType: 'RuntimeError',
    debuggingAdvice: 'The process exited with a non-zero code. Inspect the stderr trace above for root cause.',
  };
}

export async function executeCodeSandbox(
  params: CodeExecutionRequest & { workspaceRoot: string }
): Promise<CodeExecutionResult> {
  const { language, code, timeoutMs = 12000, args = [], workspaceRoot, stdin } = params;
  const startMs = Date.now();
  const id = `exec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const sandboxDir = path.join(workspaceRoot, '.omegax-workspace', 'sandbox', id);
  fs.mkdirSync(sandboxDir, { recursive: true });

  const effectiveTimeout = Math.min(30000, Math.max(1000, timeoutMs));

  let executable = '';
  let cmdArgs: string[] = [];
  let scriptFileName = '';

  switch (language) {
    case 'python': {
      scriptFileName = 'script.py';
      executable = 'python3';
      cmdArgs = [path.join(sandboxDir, scriptFileName), ...args];
      break;
    }
    case 'typescript': {
      scriptFileName = 'script.ts';
      const tsxBin = path.join(workspaceRoot, 'node_modules', '.bin', 'tsx');
      executable = fs.existsSync(tsxBin) ? tsxBin : process.execPath;
      cmdArgs = fs.existsSync(tsxBin)
        ? [path.join(sandboxDir, scriptFileName), ...args]
        : ['--loader', 'tsx', path.join(sandboxDir, scriptFileName), ...args];
      break;
    }
    case 'javascript': {
      scriptFileName = 'script.mjs';
      executable = process.execPath; // node
      cmdArgs = [path.join(sandboxDir, scriptFileName), ...args];
      break;
    }
    case 'bash':
    case 'shell': {
      scriptFileName = 'script.sh';
      executable = '/usr/bin/bash';
      cmdArgs = [path.join(sandboxDir, scriptFileName), ...args];
      break;
    }
    case 'json': {
      try {
        const parsed = JSON.parse(code);
        const formatted = JSON.stringify(parsed, null, 2);
        return {
          id,
          language: 'json',
          code,
          exitCode: 0,
          stdout: formatted,
          stderr: '',
          durationMs: Date.now() - startMs,
          success: true,
          timestamp: new Date().toISOString(),
        };
      } catch (err) {
        return {
          id,
          language: 'json',
          code,
          exitCode: 1,
          stdout: '',
          stderr: err instanceof Error ? err.message : 'Invalid JSON',
          durationMs: Date.now() - startMs,
          success: false,
          error: 'JSON Syntax Error',
          debuggingAdvice: 'Verify matching braces, double-quoted keys, and no trailing commas.',
          timestamp: new Date().toISOString(),
        };
      }
    }
    default: {
      return {
        id,
        language,
        code,
        exitCode: 1,
        stdout: '',
        stderr: `Unsupported execution language: "${language}". Supported: python, javascript, typescript, bash.`,
        durationMs: Date.now() - startMs,
        success: false,
        error: 'Unsupported language',
        timestamp: new Date().toISOString(),
      };
    }
  }

  const scriptFilePath = path.join(sandboxDir, scriptFileName);
  fs.writeFileSync(scriptFilePath, code, 'utf8');
  if (language === 'bash' || language === 'shell') {
    try {
      fs.chmodSync(scriptFilePath, 0o755);
    } catch {
      // Ignore chmod errors
    }
  }

  let stdout = '';
  let stderr = '';
  let exitCode = 0;
  let success = true;
  let timedOut = false;

  try {
    const child = spawn(executable, cmdArgs, {
      cwd: sandboxDir,
      env: {
        ...process.env,
        PYTHONUNBUFFERED: '1',
        NODE_ENV: 'test',
        HOME: sandboxDir,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    if (stdin && child.stdin) {
      child.stdin.write(stdin);
      child.stdin.end();
    } else if (child.stdin) {
      child.stdin.end();
    }

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, effectiveTimeout);

    await new Promise<void>((resolve) => {
      child.stdout.on('data', (d) => {
        if (stdout.length < 512 * 1024) stdout += d.toString();
      });
      child.stderr.on('data', (d) => {
        if (stderr.length < 512 * 1024) stderr += d.toString();
      });
      child.on('close', (codeNum) => {
        clearTimeout(timer);
        exitCode = codeNum ?? (timedOut ? 124 : 0);
        resolve();
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        stderr += `\nFailed to start child process: ${err.message}`;
        exitCode = 1;
        resolve();
      });
    });
  } catch (err) {
    exitCode = 1;
    stderr += err instanceof Error ? err.message : String(err);
  } finally {
    // Retain output file inside sandbox for inspection, or clean up if needed
  }

  if (timedOut) {
    stderr += `\n[TIMEOUT] Execution exceeded the ${effectiveTimeout / 1000}s limit and was terminated.`;
    exitCode = 124;
  }

  success = exitCode === 0;
  const durationMs = Date.now() - startMs;

  let advice: { errorType: string; debuggingAdvice: string; suggestedFix?: string } | undefined;
  if (!success) {
    advice = analyzeExecutionError(language, stderr, stdout);
  }

  return {
    id,
    language,
    code,
    exitCode,
    stdout: stdout.trim(),
    stderr: stderr.trim(),
    durationMs,
    success,
    error: !success ? advice?.errorType || (timedOut ? 'Execution Timeout' : 'Runtime Error') : undefined,
    debuggingAdvice: advice?.debuggingAdvice,
    suggestedFix: advice?.suggestedFix,
    timestamp: new Date().toISOString(),
    executedFile: `.omegax-workspace/sandbox/${id}/${scriptFileName}`,
  };
}

export async function executeTerminalCommand(params: {
  command: string;
  cwd?: string;
  timeoutMs?: number;
  workspaceRoot: string;
}): Promise<{
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  blocked?: boolean;
  reason?: string;
}> {
  const { command, cwd, timeoutMs = 15000, workspaceRoot } = params;
  const startMs = Date.now();

  const trimmed = command.trim();
  for (const pattern of FORBIDDEN_COMMAND_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        command: trimmed,
        stdout: '',
        stderr: 'Command blocked by OMEGAX Security Firewall for safety.',
        exitCode: 126,
        durationMs: 1,
        blocked: true,
        reason: 'Forbidden command pattern detected',
      };
    }
  }

  const resolvedCwd = cwd && fs.existsSync(cwd) ? cwd : workspaceRoot;

  try {
    const { stdout, stderr } = await execFileAsync('/usr/bin/bash', ['-c', trimmed], {
      cwd: resolvedCwd,
      timeout: Math.min(30000, timeoutMs),
      maxBuffer: 1024 * 1024,
      env: {
        ...process.env,
        PATH: process.env.PATH,
      },
    });

    return {
      command: trimmed,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      exitCode: 0,
      durationMs: Date.now() - startMs,
    };
  } catch (err) {
    const errObj = err as { stdout?: string; stderr?: string; code?: number; message?: string };
    return {
      command: trimmed,
      stdout: (errObj.stdout || '').trim(),
      stderr: (errObj.stderr || errObj.message || 'Command failed').trim(),
      exitCode: errObj.code ?? 1,
      durationMs: Date.now() - startMs,
    };
  }
}
