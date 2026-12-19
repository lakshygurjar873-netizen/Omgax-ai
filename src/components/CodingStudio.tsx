import React, { useEffect, useMemo, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Code2,
  Download,
  Eye,
  FileCode2,
  FlaskConical,
  GitBranch,
  GitCommit,
  GitCompare,
  Globe,
  Layers,
  Monitor,
  Palette,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import {
  CODING_WORKFLOW_STAGES,
  assembleCombinedPreviewHtml,
  computeCodeDiff,
} from '../engine/codingEngine';
import {
  AndroidAnalysisReport,
  ArchitectureSummary,
  AutomatedTestResult,
  BuilderKind,
  BuilderProjectBundle,
  CodeChangeRecord,
  CodeQualityFinding,
  CodingWorkflowStage,
  GitStatusReport,
  SecurityFinding,
  StackTraceAnalysis,
  SupportedCodeLanguage,
} from '../engine/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface CodingStudioProps {
  codeChanges: CodeChangeRecord[];
  onRefreshState: () => Promise<void>;
}

interface SymbolInfo {
  kind: string;
  name: string;
  line: number;
  language?: SupportedCodeLanguage;
}

type CodingAssistMode = 'generate' | 'debug' | 'review' | 'refactor' | 'security_fix' | 'app_builder';
type StudioTab = 'assist' | 'builder' | 'designer' | 'preview' | 'devops' | 'architecture' | 'debugger';
type PreviewViewport = 'desktop' | 'tablet' | 'mobile';

const BUILDER_PRESETS: Array<{ kind: BuilderKind; label: string; name: string; prompt: string }> = [
  {
    kind: 'website',
    label: 'SaaS Product Landing',
    name: 'PulseFlow SaaS',
    prompt:
      'Build a responsive SaaS workflow automation landing page with interactive pricing calculator, feature grid, and live status widget.',
  },
  {
    kind: 'website',
    label: 'Personal Portfolio',
    name: 'DevCraft Studio',
    prompt:
      'Build a clean developer portfolio website with project showcase filter buttons, skills breakdown, and interactive contact form validation.',
  },
  {
    kind: 'android',
    label: 'Android Expense Tracker',
    name: 'Khatabook Lite Compose',
    prompt:
      'Build a Jetpack Compose Material 3 Android app for tracking daily INR expenses with ViewModel + StateFlow and interactive add-entry cards.',
  },
  {
    kind: 'ui_ux',
    label: 'FinTech UI/UX System',
    name: 'RupeeLedger Design System',
    prompt:
      'Design a dark emerald fintech dashboard UI/UX token system with 5 accessible colors, typography scale, KPI grid, and interactive card states.',
  },
];

const ENGINE_TEST_SUITES = [
  'v16AdvancedAiAndResearch2.test.ts',
  'v15Universal.test.ts',
  'phaseModules.test.ts',
  'v6PlusModules.test.ts',
];

export function CodingStudio({ codeChanges, onRefreshState }: CodingStudioProps) {
  const [files, setFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [fileLanguage, setFileLanguage] = useState<SupportedCodeLanguage>('typescript');
  const [fileContent, setFileContent] = useState<string>('');
  const [symbols, setSymbols] = useState<SymbolInfo[]>([]);
  const [findings, setFindings] = useState<SecurityFinding[]>([]);
  const [qualityFindings, setQualityFindings] = useState<CodeQualityFinding[]>([]);
  const [androidReport, setAndroidReport] = useState<AndroidAnalysisReport | null>(null);

  const [studioTab, setStudioTab] = useState<StudioTab>('builder');
  const [workflowStage, setWorkflowStage] = useState<CodingWorkflowStage>('inspect');
  const [mode, setMode] = useState<CodingAssistMode>('review');
  const [includeRelatedContext, setIncludeRelatedContext] = useState<boolean>(true);
  const [prompt, setPrompt] = useState('');
  const [loadingAssist, setLoadingAssist] = useState(false);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [planSteps, setPlanSteps] = useState<string[]>([]);
  const [securityNotes, setSecurityNotes] = useState<string[]>([]);
  const [relatedFilesUsed, setRelatedFilesUsed] = useState<string[]>([]);
  const [proposedCode, setProposedCode] = useState<string>('');
  const [showDiffPreview, setShowDiffPreview] = useState<boolean>(false);
  const [sandboxName, setSandboxName] = useState<string>('snippet.ts');

  // Software Builder & UI/UX Designer state
  const [builderKind, setBuilderKind] = useState<BuilderKind>('website');
  const [builderName, setBuilderName] = useState('PulseFlow SaaS');
  const [builderPrompt, setBuilderPrompt] = useState(
    'Build a responsive SaaS analytics website with interactive metric cards, pricing toggle, and clean modern layout.'
  );
  const [buildingProject, setBuildingProject] = useState(false);
  const [activeBundle, setActiveBundle] = useState<BuilderProjectBundle | null>(null);
  const [activeBundleFilePath, setActiveBundleFilePath] = useState<string>('');
  const [previewViewport, setPreviewViewport] = useState<PreviewViewport>('desktop');
  const [previewKey, setPreviewKey] = useState(0);

  // Automated Testing, Export & Git state
  const [runningTests, setRunningTests] = useState(false);
  const [selectedTestSuite, setSelectedTestSuite] = useState(ENGINE_TEST_SUITES[0]);
  const [testResult, setTestResult] = useState<AutomatedTestResult | null>(null);
  const [exportingZip, setExportingZip] = useState(false);
  const [gitStatus, setGitStatus] = useState<GitStatusReport | null>(null);
  const [loadingGit, setLoadingGit] = useState(false);
  const [commitDraft, setCommitDraft] = useState('');
  const [commitPlanOut, setCommitPlanOut] = useState<{
    commitMessage: string;
    commands: string[];
  } | null>(null);

  const [archSummary, setArchSummary] = useState<ArchitectureSummary | null>(null);
  const [loadingArch, setLoadingArch] = useState(false);
  const [stackTraceInput, setStackTraceInput] = useState('');
  const [stackTraceResult, setStackTraceResult] = useState<StackTraceAnalysis | null>(null);

  const [verifyResult, setVerifyResult] = useState<{
    filePath: string;
    language: string;
    syntaxPassed: boolean;
    syntaxErrors: string[];
    securityCount: number;
    qualityCount: number;
  } | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const codeDiff = useMemo(() => {
    if (!proposedCode) return null;
    return computeCodeDiff(fileContent, proposedCode);
  }, [fileContent, proposedCode]);

  const activeBundleFile = useMemo(() => {
    if (!activeBundle || activeBundle.files.length === 0) return null;
    return (
      activeBundle.files.find((f) => f.path === activeBundleFilePath) ?? activeBundle.files[0]
    );
  }, [activeBundle, activeBundleFilePath]);

  const computedPreviewHtml = useMemo(() => {
    if (!activeBundle) return '';
    if (activeBundle.kind === 'android') return '';
    if (activeBundle.files.some((f) => f.path.toLowerCase().endsWith('.html'))) {
      return assembleCombinedPreviewHtml(activeBundle.files);
    }
    return activeBundle.previewHtml || '';
  }, [activeBundle]);

  const refreshFileList = () => {
    fetch('/api/coding/files')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.files)) {
          setFiles(d.files);
          if (d.files.length > 0 && !selectedFile) {
            setSelectedFile(d.files[0]);
          }
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshFileList();
  }, []);

  useEffect(() => {
    if (!selectedFile) return;
    setWorkflowStage('inspect');
    setVerifyResult(null);
    fetch(`/api/coding/file?path=${encodeURIComponent(selectedFile)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.content !== undefined) {
          setFileLanguage(d.language || 'other');
          setFileContent(d.content);
          setSymbols(Array.isArray(d.symbols) ? d.symbols : []);
          setFindings(Array.isArray(d.findings) ? d.findings : []);
          setQualityFindings(Array.isArray(d.qualityFindings) ? d.qualityFindings : []);
          setAndroidReport(d.androidReport ?? null);
          setSandboxName(selectedFile.split('/').pop() || 'snippet.ts');
        }
      })
      .catch(() => {});
  }, [selectedFile]);

  const loadGitStatus = async () => {
    setLoadingGit(true);
    try {
      const res = await fetch('/api/coding/git/status');
      const data = await res.json();
      if (res.ok) {
        setGitStatus(data);
        setCommitDraft(data.suggestedCommitMessage || '');
      }
    } catch {
      // Ignore transient failure
    } finally {
      setLoadingGit(false);
    }
  };

  useEffect(() => {
    if (studioTab === 'devops' && !gitStatus) {
      void loadGitStatus();
    }
  }, [studioTab, gitStatus]);

  const handleGenerateProject = async (e: React.FormEvent, overrideKind?: BuilderKind) => {
    e.preventDefault();
    const targetKind = overrideKind ?? builderKind;
    if (!builderPrompt.trim() || buildingProject) return;
    setBuildingProject(true);
    setWorkflowStage('generate');
    setError(null);
    setNotice(null);

    try {
      const res = await fetch('/api/coding/builder/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: targetKind,
          projectName: builderName.trim() || 'OMEGAX Project',
          prompt: builderPrompt.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Builder generation failed.');
      setActiveBundle(data);
      if (Array.isArray(data.files) && data.files.length > 0) {
        setActiveBundleFilePath(data.files[0].path);
      }
      setWorkflowStage('verify');
      setNotice(
        `Generated ${targetKind.toUpperCase()} bundle "${data.projectName}" (${data.files.length} files) saved to ${data.workspaceDir}.`
      );
      setPreviewKey((k) => k + 1);
      refreshFileList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Builder generation failed.');
    } finally {
      setBuildingProject(false);
    }
  };

  const handleUpdateBundleFile = (newContent: string) => {
    if (!activeBundle || !activeBundleFile) return;
    setActiveBundle({
      ...activeBundle,
      files: activeBundle.files.map((f) =>
        f.path === activeBundleFile.path ? { ...f, content: newContent } : f
      ),
    });
  };

  const handleRunAutomatedTests = async (target: 'project' | 'engine') => {
    if (runningTests) return;
    setRunningTests(true);
    setWorkflowStage('test');
    setError(null);
    try {
      const body =
        target === 'project' && activeBundle
          ? {
              target: 'project',
              projectSlug: activeBundle.slug,
              files: activeBundle.files.map((f) => ({ path: f.path, content: f.content })),
            }
          : { target: 'engine', testFile: selectedTestSuite };
      const res = await fetch('/api/coding/run-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Test execution failed.');
      setTestResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Automated test runner failed.');
    } finally {
      setRunningTests(false);
    }
  };

  const handleExportProjectZip = async () => {
    if (!activeBundle || exportingZip) return;
    setExportingZip(true);
    setError(null);
    try {
      const res = await fetch('/api/coding/export-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectSlug: activeBundle.slug,
          projectName: activeBundle.projectName,
          files: activeBundle.files.map((f) => ({ path: f.path, content: f.content })),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'ZIP export failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeBundle.slug || 'omegax-project'}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${activeBundle.slug}.zip (${activeBundle.files.length} files).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Project ZIP export failed.');
    } finally {
      setExportingZip(false);
    }
  };

  const handlePrepareGitCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch('/api/coding/git/prepare-commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitDraft.trim(),
          projectSlug: activeBundle?.slug,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Commit snapshot preparation failed.');
      setCommitPlanOut(data);
      setNotice('Git commit snapshot plan recorded in audit log.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Git commit plan failed.');
    }
  };

  const handleRunAssist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loadingAssist) return;
    setLoadingAssist(true);
    setWorkflowStage('plan');
    setError(null);
    setNotice(null);

    try {
      const res = await fetch('/api/coding/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          prompt: prompt.trim(),
          filePath: selectedFile || undefined,
          includeRelatedContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Coding assistant request failed.');
      setWorkflowStage('generate');
      setExplanation(data.explanation || '');
      setPlanSteps(Array.isArray(data.planSteps) ? data.planSteps : []);
      setSecurityNotes(Array.isArray(data.securityNotes) ? data.securityNotes : []);
      setRelatedFilesUsed(Array.isArray(data.relatedFilesUsed) ? data.relatedFilesUsed : []);
      setProposedCode(data.proposedCode || '');
      setShowDiffPreview(Boolean(data.proposedCode && fileContent));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Coding assistant failed.');
    } finally {
      setLoadingAssist(false);
    }
  };

  const handleLoadArchitecture = async () => {
    setStudioTab('architecture');
    setLoadingArch(true);
    setError(null);
    try {
      const res = await fetch('/api/coding/architecture');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Architecture analysis failed.');
      setArchSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Architecture analysis failed.');
    } finally {
      setLoadingArch(false);
    }
  };

  const handleDebugTrace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stackTraceInput.trim()) return;
    setError(null);
    try {
      const res = await fetch('/api/coding/debug-trace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trace: stackTraceInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Stack trace parsing failed.');
      setStackTraceResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stack trace parsing failed.');
    }
  };

  const handleGenerateTests = async () => {
    if (!selectedFile) return;
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/coding/generate-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: selectedFile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Test scaffold generation failed.');
      setStudioTab('assist');
      setWorkflowStage('test');
      setSandboxName(data.testFileName);
      setProposedCode(data.testCode);
      setExplanation(
        `Generated unit test scaffold **${data.testFileName}** (${data.language}) targeting detected symbols in \`${selectedFile}\`.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test generation failed.');
    }
  };

  const handleVerifySyntax = async () => {
    if (!selectedFile) return;
    setError(null);
    try {
      const res = await fetch('/api/coding/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: selectedFile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Syntax verification failed.');
      setWorkflowStage('verify');
      setVerifyResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Syntax verification failed.');
    }
  };

  const handleApplySandbox = async () => {
    if (!proposedCode.trim()) return;
    setError(null);
    const res = await fetch('/api/coding/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filePath: sandboxName || 'generated.ts',
        updatedContent: proposedCode,
        summary: `${mode} update for ${sandboxName}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to save to sandbox.');
      return;
    }
    setWorkflowStage('report');
    setNotice(`Saved to ${data.filePath} with rollback checkpoint.`);
    await onRefreshState();
  };

  const handleRollback = async (id: string) => {
    const res = await fetch(`/api/coding/rollback/${id}`, { method: 'POST' });
    if (res.ok) {
      setNotice('Rolled back sandboxed file to previous content.');
      await onRefreshState();
    }
  };

  const viewportWidthClass =
    previewViewport === 'mobile'
      ? 'max-w-[375px]'
      : previewViewport === 'tablet'
        ? 'max-w-[768px]'
        : 'w-full';

  return (
    <div className="h-full overflow-y-auto px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Software Development, App Builder &amp; Code Studio
            </h2>
            <p className="mt-1 text-sm text-white/60">
              Full Website Builder, Android Compose Builder, UI/UX Designer, Sandboxed Live Preview, Automated Testing, ZIP Export &amp; Git Integration.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'builder', label: 'Website & Android Builder', icon: Globe },
                { id: 'designer', label: 'UI/UX Designer', icon: Palette },
                { id: 'preview', label: 'Live Preview', icon: Eye },
                { id: 'devops', label: 'Tests · Export · Git', icon: GitBranch },
                { id: 'assist', label: 'Code Assist', icon: Code2 },
                { id: 'debugger', label: 'Debugger', icon: Bug },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStudioTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    studioTab === tab.id
                      ? 'border-emerald-500 bg-emerald-600 text-white'
                      : 'border-white/[0.12] bg-white/[0.05] text-white/75 hover:border-emerald-400/40 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleLoadArchitecture}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                studioTab === 'architecture'
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : 'border-white/[0.12] bg-white/[0.05] text-white/75 hover:border-emerald-400/40 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Architecture</span>
            </button>
          </div>
        </div>

        {/* 9-Stage Coding Workflow Pipeline */}
        <div className="glass-card overflow-x-auto rounded-2xl px-4 py-2.5">
          <div className="flex items-center gap-2 text-[11px]">
            {CODING_WORKFLOW_STAGES.map((st) => {
              const active = st.id === workflowStage;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setWorkflowStage(st.id)}
                  className={`rounded-lg px-2 py-1 font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'text-white/55 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200 backdrop-blur-md">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-500/35 bg-red-950/40 px-4 py-3 text-sm text-red-200 backdrop-blur-md">
            {error}
          </div>
        )}

        {/* TAB 1: FULL WEBSITE & ANDROID APP BUILDER */}
        {studioTab === 'builder' && (
          <div className="space-y-6">
            <section className="glass-card space-y-4 rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    Full Website &amp; Android App Builder
                  </h3>
                  <p className="mt-0.5 text-xs text-white/60">
                    Generates multi-file web apps (HTML/CSS/JS) or Kotlin Jetpack Compose MVVM Android projects inside `.omegax-workspace/projects/`.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] p-1">
                  <button
                    type="button"
                    onClick={() => setBuilderKind('website')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      builderKind === 'website'
                        ? 'bg-emerald-600 text-white'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>Full Website</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuilderKind('android')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      builderKind === 'android'
                        ? 'bg-emerald-600 text-white'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>Android App (Kotlin)</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {BUILDER_PRESETS.filter((p) => p.kind !== 'ui_ux').map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setBuilderKind(p.kind);
                      setBuilderName(p.name);
                      setBuilderPrompt(p.prompt);
                    }}
                    className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/75 hover:border-emerald-400/40 hover:text-white transition-colors"
                  >
                    Preset: {p.label}
                  </button>
                ))}
              </div>

              <form onSubmit={(e) => void handleGenerateProject(e)} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="builder-project-name" className="block text-xs font-medium text-white/70">
                      Project Name
                    </label>
                    <input
                      id="builder-project-name"
                      type="text"
                      value={builderName}
                      onChange={(e) => setBuilderName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="builder-spec" className="block text-xs font-medium text-white/70">
                      Feature &amp; Architecture Specification
                    </label>
                    <input
                      id="builder-spec"
                      type="text"
                      value={builderPrompt}
                      onChange={(e) => setBuilderPrompt(e.target.value)}
                      placeholder="Describe pages, screens, data flow, and interactions..."
                      className="mt-1 w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={buildingProject || !builderPrompt.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {buildingProject
                        ? 'Building Project...'
                        : builderKind === 'android'
                          ? 'Generate Android Compose Project'
                          : 'Generate Full Website'}
                    </span>
                  </button>
                  {activeBundle && (
                    <>
                      {activeBundle.kind !== 'android' && (
                        <button
                          type="button"
                          onClick={() => setStudioTab('preview')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.05] px-3 py-2 text-xs font-medium text-white/85 hover:border-emerald-400/45 whitespace-nowrap shrink-0"
                        >
                          <Eye className="h-3.5 w-3.5 text-emerald-300" />
                          <span>Open Live Preview</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setStudioTab('devops');
                          void handleRunAutomatedTests('project');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.05] px-3 py-2 text-xs font-medium text-white/85 hover:border-emerald-400/45 whitespace-nowrap shrink-0"
                      >
                        <FlaskConical className="h-3.5 w-3.5 text-emerald-300" />
                        <span>Run Project Tests</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportProjectZip}
                        disabled={exportingZip}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{exportingZip ? 'Zipping...' : 'Export ZIP'}</span>
                      </button>
                    </>
                  )}
                </div>
              </form>
            </section>

            {activeBundle && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <aside className="glass-card space-y-3 rounded-2xl p-4 lg:col-span-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-white/55">
                    Generated Files ({activeBundle.files.length})
                  </div>
                  <div className="space-y-1">
                    {activeBundle.files.map((f) => (
                      <button
                        key={f.path}
                        type="button"
                        onClick={() => setActiveBundleFilePath(f.path)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                          activeBundleFile?.path === f.path
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'text-white/75 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span className="truncate">{f.path}</span>
                        <span className="text-[10px] uppercase text-white/45">{f.language}</span>
                      </button>
                    ))}
                  </div>
                  <div className="border-t border-white/[0.08] pt-3 text-xs text-white/70">
                    <div className="font-semibold text-white">Build &amp; Run Guide</div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-white/65">
                      {activeBundle.buildInstructions.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  </div>
                </aside>

                <section className="glass-card space-y-3 rounded-2xl p-4 lg:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono text-xs font-semibold text-white">
                      {activeBundleFile?.path}
                    </div>
                    <div className="text-[11px] text-white/55">
                      {activeBundle.summary}
                    </div>
                  </div>
                  {activeBundleFile && (
                    <textarea
                      rows={16}
                      value={activeBundleFile.content}
                      onChange={(e) => handleUpdateBundleFile(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.1] bg-[#040907]/90 p-3 font-mono text-xs leading-relaxed text-white/90 focus:border-emerald-400/60 focus:outline-none"
                    />
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: UI/UX DESIGNER */}
        {studioTab === 'designer' && (
          <div className="space-y-6">
            <section className="glass-card space-y-4 rounded-2xl p-5">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  UI/UX Design Token &amp; Interactive Wireframe Designer
                </h3>
                <p className="mt-0.5 text-xs text-white/60">
                  Creates WCAG-contrast color palettes, typography hierarchy (`Plus Jakarta Sans` / `DM Sans` / `JetBrains Mono`), screen inventories, and an interactive HTML prototype.
                </p>
              </div>
              <form onSubmit={(e) => void handleGenerateProject(e, 'ui_ux')} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    value={builderName}
                    onChange={(e) => setBuilderName(e.target.value)}
                    placeholder="Design System Name"
                    aria-label="Design system name"
                    className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={builderPrompt}
                    onChange={(e) => setBuilderPrompt(e.target.value)}
                    placeholder="Describe target users, visual tone, screens, and interaction style..."
                    aria-label="UI/UX design brief"
                    className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none sm:col-span-2"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={buildingProject || !builderPrompt.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Palette className="h-3.5 w-3.5" />
                    <span>{buildingProject ? 'Designing...' : 'Generate UI/UX System & Wireframe'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const preset = BUILDER_PRESETS.find((p) => p.kind === 'ui_ux');
                      if (preset) {
                        setBuilderName(preset.name);
                        setBuilderPrompt(preset.prompt);
                      }
                    }}
                    className="rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs text-white/75 hover:text-white"
                  >
                    Load FinTech Preset
                  </button>
                  {activeBundle?.kind === 'ui_ux' && (
                    <button
                      type="button"
                      onClick={() => setStudioTab('preview')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Inspect Interactive Prototype</span>
                    </button>
                  )}
                </div>
              </form>
            </section>

            {activeBundle?.designTokens && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <section className="glass-card space-y-3 rounded-2xl p-5 lg:col-span-7">
                  <h4 className="font-display text-sm font-semibold text-white">
                    Color Palette &amp; Contrast Roles — {activeBundle.designTokens.themeName}
                  </h4>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {activeBundle.designTokens.palette.map((sw) => (
                      <div
                        key={sw.name}
                        className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"
                      >
                        <div
                          className="h-10 w-10 shrink-0 rounded-lg border border-white/15"
                          style={{ backgroundColor: sw.hex }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white">{sw.name}</div>
                          <div className="font-mono text-[11px] text-emerald-300">{sw.hex}</div>
                          <div className="truncate text-[11px] text-white/55">{sw.role}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="glass-card space-y-3 rounded-2xl p-5 lg:col-span-5">
                  <h4 className="font-display text-sm font-semibold text-white">
                    Typography &amp; Screen Blueprints
                  </h4>
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-xs text-white/80 space-y-1">
                    <div>Display: <span className="font-semibold text-white">{activeBundle.designTokens.typography.displayFont}</span></div>
                    <div>Body: <span className="font-semibold text-white">{activeBundle.designTokens.typography.bodyFont}</span></div>
                    <div>Mono: <span className="font-mono text-emerald-300">{activeBundle.designTokens.typography.monoFont}</span></div>
                  </div>
                  <div className="space-y-2">
                    {activeBundle.designTokens.screens.map((scr) => (
                      <div key={scr.name} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-xs">
                        <div className="font-semibold text-white">{scr.name}</div>
                        <div className="text-white/60">{scr.purpose}</div>
                        <div className="mt-1 font-mono text-[11px] text-emerald-300/90">
                          {scr.keyComponents.join(' · ')}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SANDBOXED LIVE CODE PREVIEW */}
        {studioTab === 'preview' && (
          <section className="glass-card space-y-4 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  Sandboxed Live Code Preview
                </h3>
                <p className="text-xs text-white/55">
                  Isolated HTML/CSS/JS execution inside `sandbox="allow-scripts"` iframe with responsive viewport controls.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.04] p-1">
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('desktop')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs ${
                      previewViewport === 'desktop' ? 'bg-emerald-600 text-white' : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    <span>Desktop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('tablet')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs ${
                      previewViewport === 'tablet' ? 'bg-emerald-600 text-white' : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Tablet className="h-3.5 w-3.5" />
                    <span>768px</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('mobile')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs ${
                      previewViewport === 'mobile' ? 'bg-emerald-600 text-white' : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>375px</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewKey((k) => k + 1)}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs text-white/80 hover:border-emerald-400/40"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reload</span>
                </button>
                {activeBundle && (
                  <button
                    type="button"
                    onClick={handleExportProjectZip}
                    disabled={exportingZip}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export ZIP</span>
                  </button>
                )}
              </div>
            </div>

            {!activeBundle ? (
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-8 text-center text-xs text-white/60">
                Generate a Website or UI/UX Prototype in the Builder tab first to launch Live Preview.
              </div>
            ) : activeBundle.kind === 'android' ? (
              <div className="rounded-xl border border-amber-400/30 bg-amber-950/25 p-5 text-xs text-amber-100 space-y-2">
                <div className="font-semibold text-amber-200">
                  Android Kotlin Compose Project Loaded ({activeBundle.projectName})
                </div>
                <p>
                  Jetpack Compose source files (`MainActivity.kt`, `HomeScreen.kt`, `AppViewModel.kt`, `build.gradle.kts`) compile natively in Android Studio rather than a browser DOM. Use <strong>Export ZIP</strong> to download the ready-to-sync Gradle project, or run <strong>Tests · Export · Git</strong> to verify syntax and brace balance.
                </p>
              </div>
            ) : (
              <div className="flex justify-center rounded-2xl border border-white/[0.08] bg-[#040907] p-4">
                <iframe
                  key={`${activeBundle.id}-${previewKey}`}
                  title="Live Code Preview"
                  sandbox="allow-scripts"
                  srcDoc={computedPreviewHtml}
                  className={`h-[520px] ${viewportWidthClass} rounded-xl border border-white/[0.12] bg-white transition-all`}
                />
              </div>
            )}
          </section>
        )}

        {/* TAB 4: AUTOMATED TESTING, PROJECT EXPORT & GIT INTEGRATION */}
        {studioTab === 'devops' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Automated Testing */}
            <section className="glass-card space-y-4 rounded-2xl p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    Real Automated Testing &amp; Syntax Runner
                  </h3>
                  <p className="text-xs text-white/55">
                    Executes real `esbuild` AST checks + security scans on generated projects, or runs real `node --test` suites on workspace modules.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!activeBundle || runningTests}
                  onClick={() => void handleRunAutomatedTests('project')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{runningTests ? 'Running...' : 'Test Generated Project'}</span>
                </button>

                <select
                  value={selectedTestSuite}
                  onChange={(e) => setSelectedTestSuite(e.target.value)}
                  aria-label="Engine test suite"
                  className="rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 font-mono text-xs text-white"
                >
                  {ENGINE_TEST_SUITES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={runningTests}
                  onClick={() => void handleRunAutomatedTests('engine')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white hover:border-emerald-400/45 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-emerald-300" />
                  <span>Run Node Test Suite</span>
                </button>
              </div>

              {testResult && (
                <div className="space-y-3 rounded-xl border border-white/[0.1] bg-[#040907]/85 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        testResult.passed ? 'text-emerald-300' : 'text-red-300'
                      }`}
                    >
                      {testResult.passed ? 'ALL CHECKS PASSED' : 'ISSUES DETECTED'} ·{' '}
                      <span className="tabular-nums">
                        {testResult.passedCount}/{testResult.totalTests}
                      </span>{' '}
                      passed in <span className="tabular-nums">{testResult.durationMs}ms</span>
                    </span>
                    <span className="font-mono text-[11px] text-white/50">{testResult.runner}</span>
                  </div>

                  {testResult.cases.length > 0 && (
                    <div className="max-h-48 space-y-1 overflow-y-auto">
                      {testResult.cases.map((c, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5"
                        >
                          <span className="truncate text-white/85">{c.name}</span>
                          <span
                            className={`font-mono text-[11px] uppercase shrink-0 ${
                              c.status === 'pass' ? 'text-emerald-300' : 'text-red-300'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <pre className="max-h-40 overflow-auto rounded-lg border border-white/[0.06] bg-black/50 p-2.5 font-mono text-[11px] text-white/70">
                    {testResult.rawOutput}
                  </pre>
                </div>
              )}
            </section>

            {/* Export & Git Integration */}
            <section className="glass-card space-y-4 rounded-2xl p-5 lg:col-span-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-emerald-300" />
                  <h3 className="font-display text-sm font-semibold text-white">
                    Git Integration &amp; ZIP Export
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => void loadGitStatus()}
                  disabled={loadingGit}
                  className="rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/75 hover:text-white"
                >
                  {loadingGit ? 'Refreshing...' : 'Refresh Git'}
                </button>
              </div>

              {activeBundle ? (
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/25 p-3.5 text-xs space-y-2">
                  <div className="font-semibold text-emerald-200">
                    Active Project: {activeBundle.projectName} ({activeBundle.files.length} files)
                  </div>
                  <button
                    type="button"
                    onClick={handleExportProjectZip}
                    disabled={exportingZip}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{exportingZip ? 'Packaging ZIP...' : `Download ${activeBundle.slug}.zip`}</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-xs text-white/55">
                  Generate a Website, Android, or UI/UX bundle to enable full `.zip` archive export.
                </div>
              )}

              {gitStatus && (
                <div className="space-y-3 border-t border-white/[0.08] pt-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                      <div className="text-[11px] text-white/50">Repository Mode</div>
                      <div className="font-mono font-semibold text-white">
                        {gitStatus.isGitRepo ? `Git (${gitStatus.branch})` : 'Sandbox Workspace'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                      <div className="text-[11px] text-white/50">Tracked Artifacts</div>
                      <div className="font-mono font-semibold tabular-nums text-emerald-300">
                        {gitStatus.sandboxFilesCount} sandbox · {gitStatus.modifiedFiles.length + gitStatus.untrackedFiles.length} git
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handlePrepareGitCommit} className="space-y-2">
                    <label htmlFor="git-commit-msg" className="block text-[11px] font-medium text-white/65">
                      Conventional Commit Message / Snapshot Plan
                    </label>
                    <input
                      id="git-commit-msg"
                      type="text"
                      value={commitDraft}
                      onChange={(e) => setCommitDraft(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 font-mono text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:border-emerald-400/45"
                    >
                      <GitCommit className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Prepare Commit Snapshot</span>
                    </button>
                  </form>

                  {commitPlanOut && (
                    <pre className="rounded-xl border border-white/[0.08] bg-[#040907]/90 p-2.5 font-mono text-[11px] text-emerald-200 overflow-x-auto">
                      {commitPlanOut.commands.join('\n')}
                    </pre>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* EXISTING WORKSPACE INSPECTOR + ASSIST + ARCHITECTURE + DEBUGGER */}
        {(studioTab === 'assist' || studioTab === 'architecture' || studioTab === 'debugger') && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* File Explorer, Symbols, Quality & Android Checks */}
            <aside className="space-y-4 lg:col-span-4">
              <section className="glass-card rounded-2xl p-4">
                <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-white/55">
                  Workspace Files ({files.length})
                </h3>
                <div className="mt-2 max-h-60 space-y-1 overflow-y-auto">
                  {files.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setSelectedFile(f)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                        selectedFile === f
                          ? 'bg-emerald-500/20 font-medium text-emerald-200'
                          : 'text-white/75 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{f}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="glass-card rounded-2xl p-4">
                <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-white/55">
                  Detected Symbols ({symbols.length})
                </h3>
                {symbols.length === 0 ? (
                  <p className="mt-2 text-xs text-white/50">No top-level symbols detected.</p>
                ) : (
                  <div className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
                    {symbols.map((sym, idx) => (
                      <div key={idx} className="flex items-center justify-between font-mono">
                        <span className="truncate text-white/85">
                          <span className="text-emerald-300/80">{sym.kind}</span> {sym.name}
                        </span>
                        <span className="tabular-nums text-white/45">L{sym.line}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {qualityFindings.length > 0 && (
                <section className="rounded-2xl border border-emerald-400/30 bg-emerald-950/30 p-4 text-xs text-emerald-100 backdrop-blur-md">
                  <div className="font-semibold text-emerald-300">Code Quality &amp; Performance ({qualityFindings.length})</div>
                  <ul className="mt-1.5 space-y-1.5 text-white/80">
                    {qualityFindings.map((qf) => (
                      <li key={qf.id}>
                        <span className="font-mono text-[11px] text-emerald-200">{qf.location}</span>: {qf.title} — {qf.suggestion}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {findings.length > 0 && (
                <section className="rounded-2xl border border-amber-500/35 bg-amber-950/35 p-4 text-xs text-amber-200 backdrop-blur-md">
                  <div className="font-semibold">Security Checks ({findings.length})</div>
                  <ul className="mt-1.5 space-y-1">
                    {findings.map((fd) => (
                      <li key={fd.id}>
                        {fd.location}: {fd.title}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {androidReport?.isAndroidFile && (
                <section className="rounded-2xl border border-emerald-400/30 bg-emerald-950/30 p-4 text-xs text-emerald-100 backdrop-blur-md">
                  <div className="font-semibold text-emerald-300">Android Static Analyzer ({androidReport.artifactType})</div>
                  {androidReport.detectedFeatures.length > 0 && (
                    <div className="mt-1">Features: {androidReport.detectedFeatures.join(', ')}</div>
                  )}
                  {androidReport.permissionsFound.length > 0 && (
                    <div className="mt-1 font-mono text-[11px] text-emerald-200">
                      Permissions: {androidReport.permissionsFound.join(', ')}
                    </div>
                  )}
                  {androidReport.recommendations.length > 0 && (
                    <ul className="mt-1 list-disc pl-4 text-white/80">
                      {androidReport.recommendations.map((rec, i) => (
                        <li key={i}>{rec}</li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-1.5 text-[11px] text-white/60">{androidReport.apkGenerationNote}</p>
                </section>
              )}
            </aside>

            {/* Main Workspace Area */}
            <div className="space-y-6 lg:col-span-8">
              {studioTab === 'architecture' && (
                <section className="glass-card rounded-2xl p-5">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Repository Architecture &amp; Dependency Map
                  </h3>
                  {loadingArch ? (
                    <p className="mt-3 text-xs text-white/55">Scanning project files and import graph...</p>
                  ) : archSummary ? (
                    <div className="mt-4 space-y-4 text-xs">
                      <div className="flex flex-wrap gap-4 text-white/75">
                        <span>
                          <strong className="text-white">{archSummary.totalFiles}</strong> source files
                        </span>
                        <span>
                          <strong className="text-white">{archSummary.edgeCount}</strong> import edges
                        </span>
                        <span>
                          Languages:{' '}
                          {Object.entries(archSummary.languages)
                            .map(([k, v]) => `${k} (${v})`)
                            .join(' · ')}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {archSummary.modules.map((m) => (
                          <div
                            key={m.area}
                            className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"
                          >
                            <div className="flex items-center justify-between font-mono font-semibold text-white">
                              <span>{m.area}</span>
                              <span className="tabular-nums text-emerald-300">{m.fileCount} files</span>
                            </div>
                            <div className="mt-1 text-[11px] text-white/55">
                              {m.sampleFiles.join(', ')}
                            </div>
                          </div>
                        ))}
                      </div>
                      {archSummary.topDependencies.length > 0 && (
                        <div>
                          <span className="font-semibold text-white">Key Packages: </span>
                          <span className="font-mono text-white/65">
                            {archSummary.topDependencies.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-white/55">Click Architecture above to inspect modules.</p>
                  )}
                </section>
              )}

              {studioTab === 'debugger' && (
                <section className="glass-card rounded-2xl p-5">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Multi-Runtime Stack Trace &amp; Root-Cause Analyzer
                  </h3>
                  <p className="mt-1 text-xs text-white/60">
                    Paste Node/TypeScript, JVM/Kotlin, or Python tracebacks to extract frames and actionable remediation steps.
                  </p>
                  <form onSubmit={handleDebugTrace} className="mt-3 space-y-3">
                    <textarea
                      rows={5}
                      value={stackTraceInput}
                      onChange={(e) => setStackTraceInput(e.target.value)}
                      placeholder="Paste TypeError, NullPointerException, or Python Traceback..."
                      className="w-full rounded-xl border border-white/[0.1] bg-[#040907]/85 p-3 font-mono text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!stackTraceInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-colors"
                    >
                      <Bug className="h-3.5 w-3.5" />
                      <span>Analyze Stack Trace</span>
                    </button>
                  </form>

                  {stackTraceResult && (
                    <div className="mt-4 space-y-2 rounded-xl border border-white/[0.09] bg-[#040907]/85 p-4 text-xs">
                      <div className="font-semibold text-white">
                        [{stackTraceResult.runtime}] {stackTraceResult.errorType}: {stackTraceResult.message}
                      </div>
                      <div className="text-white/80">
                        <span className="font-semibold text-emerald-300">Root-Cause Hint:</span> {stackTraceResult.rootCauseHint}
                      </div>
                      {stackTraceResult.suggestedFixSteps.length > 0 && (
                        <ul className="list-disc space-y-1 pl-4 text-white/65">
                          {stackTraceResult.suggestedFixSteps.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      )}
                      {stackTraceResult.frames.length > 0 && (
                        <div className="mt-2 space-y-1 font-mono text-[11px] text-white/55">
                          {stackTraceResult.frames.map((fr, idx) => (
                            <div key={idx}>{fr.raw}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {studioTab === 'assist' && (
                <section className="glass-card rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono text-xs font-semibold text-white">
                      <Code2 className="h-4 w-4 text-emerald-400" />
                      <span>{selectedFile || 'Select a file'}</span>
                      <span className="rounded-md border border-emerald-400/25 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] uppercase text-emerald-200">
                        {fileLanguage}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!selectedFile}
                        onClick={handleGenerateTests}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-white/85 hover:border-emerald-400/40 hover:text-white disabled:opacity-40 transition-colors"
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        <span>Generate Tests</span>
                      </button>
                      <button
                        type="button"
                        disabled={!selectedFile}
                        onClick={handleVerifySyntax}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-white/85 hover:border-emerald-400/40 hover:text-white disabled:opacity-40 transition-colors"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Verify Syntax</span>
                      </button>
                      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1">
                        {(
                          ['review', 'debug', 'refactor', 'security_fix', 'generate', 'app_builder'] as const
                        ).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setMode(m)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                              mode === m
                                ? 'bg-emerald-600 text-white'
                                : 'text-white/60 hover:text-white'
                            }`}
                          >
                            {m.replace('_', ' ')}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {verifyResult && (
                    <div
                      className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                        verifyResult.syntaxPassed
                          ? 'border-emerald-400/35 bg-emerald-950/35 text-emerald-200'
                          : 'border-red-500/35 bg-red-950/40 text-red-200'
                      }`}
                    >
                      <span className="font-semibold">
                        Verification ({verifyResult.language}):{' '}
                        {verifyResult.syntaxPassed ? 'Syntax Clean' : 'Syntax Diagnostics Found'}
                      </span>{' '}
                      · {verifyResult.securityCount} security, {verifyResult.qualityCount} quality finding(s).
                      {verifyResult.syntaxErrors.length > 0 && (
                        <div className="mt-1 font-mono text-[11px]">
                          {verifyResult.syntaxErrors.join(' | ')}
                        </div>
                      )}
                    </div>
                  )}

                  <pre className="mt-3 max-h-56 overflow-auto rounded-xl border border-white/[0.09] bg-[#040907]/85 p-3 font-mono text-xs text-white/85">
                    {fileContent.slice(0, 8000)}
                  </pre>

                  <form onSubmit={handleRunAssist} className="mt-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="coding-prompt" className="block text-xs font-medium text-white/75">
                        Coding Instruction ({mode.replace('_', ' ')})
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-white/70 hover:text-white">
                        <input
                          type="checkbox"
                          checked={includeRelatedContext}
                          onChange={(e) => setIncludeRelatedContext(e.target.checked)}
                          className="accent-emerald-500"
                        />
                        <span>Include imported dependencies</span>
                      </label>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="coding-prompt"
                        type="text"
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder="e.g., Refactor error handling, fix security risks, or build a Kotlin Compose screen..."
                        className="min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-sm text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!prompt.trim() || loadingAssist}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{loadingAssist ? 'Analyzing...' : 'Run Assistant'}</span>
                      </button>
                    </div>
                  </form>

                  {explanation && (
                    <div className="mt-4 space-y-3 border-t border-white/[0.08] pt-4">
                      {relatedFilesUsed.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-white/65">
                          <span>Multi-file context:</span>
                          {relatedFilesUsed.map((rf) => (
                            <span
                              key={rf}
                              className="rounded-md border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-mono text-emerald-200/85"
                            >
                              {rf}
                            </span>
                          ))}
                        </div>
                      )}

                      <MarkdownRenderer content={explanation} />

                      {planSteps.length > 0 && (
                        <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-3 text-xs">
                          <div className="mb-1.5 font-semibold text-emerald-300">Execution Plan</div>
                          <ol className="list-decimal space-y-1 pl-4 text-white/85">
                            {planSteps.map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {securityNotes.length > 0 && (
                        <div className="rounded-xl border border-amber-400/35 bg-amber-950/30 p-3 text-xs text-amber-100">
                          <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-300">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            <span>Security &amp; Safety Notes</span>
                          </div>
                          <ul className="list-disc space-y-1 pl-4 text-amber-100/85">
                            {securityNotes.map((note, i) => (
                              <li key={i}>{note}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {proposedCode && (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-white/80">
                                Proposed Code (Editable before Sandbox Save)
                              </span>
                              {codeDiff && (
                                <button
                                  type="button"
                                  onClick={() => setShowDiffPreview((prev) => !prev)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                                    showDiffPreview
                                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                                      : 'border-white/[0.12] bg-white/[0.05] text-white/75 hover:text-white'
                                  }`}
                                >
                                  <GitCompare className="h-3 w-3" />
                                  <span>
                                    {showDiffPreview
                                      ? `Edit Code (+${codeDiff.added} / -${codeDiff.removed})`
                                      : `Line Diff (+${codeDiff.added} / -${codeDiff.removed})`}
                                  </span>
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={sandboxName}
                                onChange={(e) => setSandboxName(e.target.value)}
                                aria-label="Sandbox filename"
                                className="w-40 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 font-mono text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={handleApplySandbox}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 transition-colors"
                              >
                                <Save className="h-3.5 w-3.5" />
                                <span>Save to Sandbox</span>
                              </button>
                            </div>
                          </div>
                          {showDiffPreview && codeDiff ? (
                            <div className="max-h-72 overflow-auto rounded-xl border border-white/[0.1] bg-[#040907]/90 font-mono text-[11px] leading-relaxed">
                              {codeDiff.lines.slice(0, 350).map((line, idx) => (
                                <div
                                  key={idx}
                                  className={`flex gap-2 px-3 py-0.5 whitespace-pre ${
                                    line.kind === 'added'
                                      ? 'bg-emerald-500/15 text-emerald-200'
                                      : line.kind === 'removed'
                                        ? 'bg-red-500/15 text-red-300'
                                        : 'text-white/60'
                                  }`}
                                >
                                  <span className="w-4 shrink-0 select-none opacity-75">
                                    {line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' '}
                                  </span>
                                  <span className="min-w-0 flex-1 overflow-x-auto">{line.text}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <textarea
                              rows={8}
                              value={proposedCode}
                              onChange={(e) => setProposedCode(e.target.value)}
                              className="w-full rounded-xl border border-white/[0.1] bg-[#040907]/85 p-3 font-mono text-xs text-white/90 focus:border-emerald-400/60 focus:outline-none"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        )}

        {/* Sandbox Change History & Rollback */}
        <section className="glass-card rounded-2xl p-5">
          <h3 className="font-display text-sm font-semibold text-white">
            Sandboxed File Changes &amp; Rollback ({codeChanges.length})
          </h3>
          {codeChanges.length === 0 ? (
            <p className="mt-2 text-xs text-white/55">
              No sandbox writes applied yet. Saved outputs stay safely inside `.omegax-workspace/`.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-white/[0.08]">
              {codeChanges.map((chg) => (
                <div key={chg.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <div className="font-mono font-medium text-white">{chg.filePath}</div>
                    <div className="text-white/55">
                      {chg.summary} · {new Date(chg.appliedAt).toLocaleTimeString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRollback(chg.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 font-medium text-white/85 hover:border-emerald-400/40 hover:text-white transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Rollback</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
