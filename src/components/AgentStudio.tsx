import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  FileCheck,
  FileText,
  FolderOpen,
  Mail,
  Play,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Users,
  Workflow,
} from 'lucide-react';
import { AGENT_MODES, AGENT_TOOL_REGISTRY, isToolPermitted } from '../engine/agentEngine';
import {
  AgentTask,
  EmailAssistantDraft,
  FileOrganizerPlan,
  FormAssistantAnalysis,
  MultiAgentCollaborationPlan,
  PermissionSettings,
  ScheduledAgentTask,
  WorkflowTemplate,
} from '../engine/types';

interface AgentStudioProps {
  permissions: PermissionSettings;
  agentTasks: AgentTask[];
  workflows: WorkflowTemplate[];
  onRefreshState: () => Promise<void>;
}

type AgentTab =
  | 'planner'
  | 'form_assistant'
  | 'email_assistant'
  | 'file_organizer'
  | 'scheduled'
  | 'workflows'
  | 'approvals';

export function AgentStudio({
  permissions,
  agentTasks,
  workflows,
  onRefreshState,
}: AgentStudioProps) {
  const [activeTab, setActiveTab] = useState<AgentTab>('planner');
  const [goal, setGoal] = useState('');
  const [saveResultToMemory, setSaveResultToMemory] = useState(true);
  const [planning, setPlanning] = useState(false);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [multiAgentPlan, setMultiAgentPlan] = useState<MultiAgentCollaborationPlan | null>(null);

  // Form Assistant State
  const [formName, setFormName] = useState('Vendor Registration & Project Intake');
  const [formText, setFormText] = useState(
    'Please provide Full Name, Work Email, Contact Phone, Organization, Purpose of Project, and Consent.'
  );
  const [formAnalysis, setFormAnalysis] = useState<FormAssistantAnalysis | null>(null);
  const [analyzingForm, setAnalyzingForm] = useState(false);

  // Email Assistant State
  const [emailTopic, setEmailTopic] = useState('Deployment Milestone & Security Review');
  const [emailRecipient, setEmailRecipient] = useState('tech-lead@company.com');
  const [emailTone, setEmailTone] = useState<
    'professional' | 'concise' | 'persuasive' | 'friendly' | 'hindi_english_formal'
  >('professional');
  const [emailDraft, setEmailDraft] = useState<EmailAssistantDraft | null>(null);
  const [draftingEmail, setDraftingEmail] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  // File Organizer State
  const [organizerPlan, setOrganizerPlan] = useState<FileOrganizerPlan | null>(null);
  const [organizingFiles, setOrganizingFiles] = useState(false);

  // Scheduled Tasks State
  const [scheduledTasks, setScheduledTasks] = useState<ScheduledAgentTask[]>([]);
  const [schedTitle, setSchedTitle] = useState('');
  const [schedGoal, setSchedGoal] = useState('');
  const [schedInterval, setSchedInterval] = useState('daily');
  const [schedApproval, setSchedApproval] = useState(true);
  const [runningSchedId, setRunningSchedId] = useState<string | null>(null);

  // Workflow Builder State
  const [wfName, setWfName] = useState('');
  const [wfDesc, setWfDesc] = useState('');
  const [wfTemplate, setWfTemplate] = useState('');

  // Fetch Scheduled Tasks
  useEffect(() => {
    fetchScheduledTasks();
  }, []);

  const fetchScheduledTasks = async () => {
    try {
      const res = await fetch('/api/agents/scheduled');
      if (res.ok) {
        const data = await res.json();
        setScheduledTasks(Array.isArray(data) ? data : []);
      }
    } catch {
      // ignore
    }
  };

  const handlePlan = async (goalText: string, multiAgent = true) => {
    if (!goalText.trim() || planning) return;
    setPlanning(true);
    setError(null);
    try {
      const endpoint = multiAgent ? '/api/agents/multi-agent-plan' : '/api/agents/plan';
      const body = multiAgent
        ? { goal: goalText.trim() }
        : { goal: goalText.trim(), saveResultToMemory };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to plan agent task.');

      if (multiAgent && data.plan) {
        setMultiAgentPlan(data.plan);
      }
      setGoal('');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to plan agent task.');
    } finally {
      setPlanning(false);
    }
  };

  const handleExecute = async (taskId: string, approveSensitive: boolean) => {
    setRunningTaskId(taskId);
    setError(null);
    try {
      const res = await fetch(`/api/agents/${taskId}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approveSensitive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Execution failed.');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleCancel = async (taskId: string) => {
    await fetch(`/api/agents/${taskId}/cancel`, { method: 'POST' });
    await onRefreshState();
  };

  const handleAnalyzeForm = async () => {
    if (!formText.trim() || analyzingForm) return;
    setAnalyzingForm(true);
    setError(null);
    try {
      const res = await fetch('/api/agents/form-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formName, formTextOrHtml: formText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Form analysis failed');
      setFormAnalysis(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Form analysis failed');
    } finally {
      setAnalyzingForm(false);
    }
  };

  const handleDraftEmail = async () => {
    if (!emailTopic.trim() || draftingEmail) return;
    setDraftingEmail(true);
    setError(null);
    try {
      const res = await fetch('/api/agents/email-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: emailTopic,
          recipient: emailRecipient,
          tone: emailTone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Email drafting failed');
      setEmailDraft(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email drafting failed');
    } finally {
      setDraftingEmail(false);
    }
  };

  const handlePlanFileOrganization = async () => {
    setOrganizingFiles(true);
    setError(null);
    try {
      let realFiles: Array<{ name: string; size: number; ext: string }> = [];
      try {
        const wsRes = await fetch('/api/workspace/files');
        if (wsRes.ok) {
          const wsData = (await wsRes.json()) as { files?: Array<{ name?: string; path?: string; size?: number; isDirectory?: boolean }> };
          const entries = wsData.files ?? [];
          realFiles = entries
            .filter((f) => !f.isDirectory && (f.name || f.path))
            .slice(0, 30)
            .map((f) => {
              const fname = String(f.name || f.path || '').split('/').pop() || 'file';
              const parts = fname.split('.');
              const ext = parts.length > 1 ? parts.pop() || 'txt' : 'txt';
              return { name: fname, size: Number(f.size || 0), ext };
            });
        }
      } catch {
        realFiles = [];
      }
      if (realFiles.length === 0) {
        setError('No files found in your workspace yet. Add files to the workspace before generating an organization plan.');
        return;
      }
      const res = await fetch('/api/agents/file-organizer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: realFiles, targetDir: '/workspace' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'File organizer failed');
      setOrganizerPlan(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File organizer failed');
    } finally {
      setOrganizingFiles(false);
    }
  };

  const handleCreateScheduledTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim() || !schedGoal.trim()) return;
    try {
      const res = await fetch('/api/agents/scheduled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: schedTitle.trim(),
          goal: schedGoal.trim(),
          cronOrInterval: schedInterval,
          approvalRequired: schedApproval,
        }),
      });
      if (res.ok) {
        setSchedTitle('');
        setSchedGoal('');
        await fetchScheduledTasks();
      }
    } catch {
      // ignore
    }
  };

  const handleDeleteScheduledTask = async (id: string) => {
    await fetch(`/api/agents/scheduled/${id}`, { method: 'DELETE' });
    await fetchScheduledTasks();
  };

  const handleRunScheduledTask = async (id: string) => {
    setRunningSchedId(id);
    try {
      await fetch(`/api/agents/scheduled/${id}/run`, { method: 'POST' });
      await fetchScheduledTasks();
    } finally {
      setRunningSchedId(null);
    }
  };

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfName.trim() || !wfTemplate.trim()) return;
    const res = await fetch('/api/workflows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: wfName.trim(),
        description: wfDesc.trim(),
        goalTemplate: wfTemplate.trim(),
      }),
    });
    if (res.ok) {
      setWfName('');
      setWfDesc('');
      setWfTemplate('');
      await onRefreshState();
    }
  };

  // Find tasks awaiting approval
  const pendingApprovalTasks = agentTasks.filter(
    (t) =>
      t.status === 'awaiting_approval' ||
      t.steps.some((s) => s.status === 'awaiting_approval' || (s.requiresApproval && s.status === 'pending'))
  );

  return (
    <div className="h-full overflow-y-auto px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A2E26] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Workflow className="h-6 w-6 text-[#10B981]" />
              <h1 className="text-xl font-bold tracking-tight text-[#F4F7F5]">
                Autonomous Agents &amp; Workflow Automation
              </h1>
            </div>
            <p className="mt-1 text-xs text-[#8FA39A]">
              Task planner, multi-agent collaboration squad, form assistant, email assistant, file organizer, scheduled tasks, and approval gates.
            </p>
          </div>

          {/* Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#1A2E26] bg-[#0A1612] p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('planner')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'planner'
                  ? 'bg-[#10B981] text-[#04120C]'
                  : 'text-[#8FA39A] hover:text-[#F4F7F5]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Multi-Agent Planner
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('form_assistant')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'form_assistant'
                  ? 'bg-[#10B981] text-[#04120C]'
                  : 'text-[#8FA39A] hover:text-[#F4F7F5]'
              }`}
            >
              <FileCheck className="h-3.5 w-3.5" />
              Form Assistant
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('email_assistant')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'email_assistant'
                  ? 'bg-[#10B981] text-[#04120C]'
                  : 'text-[#8FA39A] hover:text-[#F4F7F5]'
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              Email Assistant
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('file_organizer')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'file_organizer'
                  ? 'bg-[#10B981] text-[#04120C]'
                  : 'text-[#8FA39A] hover:text-[#F4F7F5]'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              File Organizer
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('scheduled')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'scheduled'
                  ? 'bg-[#10B981] text-[#04120C]'
                  : 'text-[#8FA39A] hover:text-[#F4F7F5]'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Scheduled Tasks
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('workflows')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'workflows'
                  ? 'bg-[#10B981] text-[#04120C]'
                  : 'text-[#8FA39A] hover:text-[#F4F7F5]'
              }`}
            >
              <Workflow className="h-3.5 w-3.5" />
              Workflow Builder
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('approvals')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'approvals'
                  ? 'bg-[#10B981] text-[#04120C]'
                  : 'text-[#8FA39A] hover:text-[#F4F7F5]'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Approvals ({pendingApprovalTasks.length})
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/25 px-4 py-3 text-xs text-red-300">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {/* TAB 1: MULTI-AGENT PLANNER & COLLABORATION */}
        {activeTab === 'planner' && (
          <div className="space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handlePlan(goal, true);
              }}
              className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-5 space-y-3"
            >
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Describe a goal: e.g. Research quantum cryptography, draft secure Rust scaffold, and verify error boundaries..."
                  className="flex-1 rounded-xl border border-[#1A2E26] bg-[#0A1612] px-4 py-3 text-sm text-[#F4F7F5] placeholder-[#4E6359] outline-none transition focus:border-[#10B981]"
                />
                <button
                  type="submit"
                  disabled={!goal.trim() || planning || !permissions.agentExecution}
                  className="flex items-center justify-center gap-2 rounded-xl bg-[#10B981] px-5 py-3 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271] disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Users className="h-4 w-4" />
                  <span>{planning ? 'Coordinating Squad...' : 'Launch Multi-Agent Squad'}</span>
                </button>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#8FA39A]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                <span>
                  Squad collaborates automatically: Planner → Researcher → Executor → Quality Verifier with human approval gates.
                </span>
              </div>
            </form>

            {/* Multi-Agent Squad Overview & Transcript */}
            {multiAgentPlan && (
              <div className="space-y-4 rounded-xl border border-[#1A2E26] bg-[#08120E] p-5">
                <div className="border-b border-[#1A2E26] pb-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#10B981]">
                    Active Multi-Agent Collaboration
                  </span>
                  <h3 className="text-base font-bold text-[#F4F7F5]">{multiAgentPlan.goal}</h3>
                </div>

                {/* Squad Members */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {multiAgentPlan.squad.map((member, i) => (
                    <div key={i} className="rounded-lg border border-[#1A2E26] bg-[#0A1612] p-3 text-xs">
                      <div className="flex items-center gap-1.5 font-bold capitalize text-[#10B981]">
                        <Bot className="h-3.5 w-3.5" />
                        {member.role} Agent
                      </div>
                      <p className="mt-1 text-[11px] text-[#8FA39A]">{member.responsibility}</p>
                    </div>
                  ))}
                </div>

                {/* Collaboration Transcript */}
                <div className="space-y-2 pt-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8FA39A]">
                    Inter-Agent Communication &amp; Verification Log
                  </h4>
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {multiAgentPlan.exchanges.map((ex, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-[#1A2E26]/60 bg-[#0B1713] p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-emerald-400 capitalize">
                            {ex.fromAgent} → {ex.toAgent}
                          </span>
                          <span className="text-[#8FA39A]">{new Date(ex.timestamp).toLocaleTimeString()}</span>
                        </div>
                        <p className="text-[#D1DCD6]">{ex.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Task List */}
            <div className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8FA39A]">
                Recent Agent Tasks ({agentTasks.length})
              </h3>
              {agentTasks.map((task) => (
                <div key={task.id} className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A2E26] pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#F4F7F5]">{task.goal}</span>
                        {task.mode && (
                          <span className="rounded bg-emerald-500/10 border border-emerald-400/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            {AGENT_MODES[task.mode]?.label ?? task.mode}
                          </span>
                        )}
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                            task.verificationReport?.completionStatus === 'COMPLETED' || task.status === 'completed'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : task.status === 'running'
                                ? 'bg-cyan-500/15 text-cyan-400'
                                : task.verificationReport?.completionStatus === 'WAITING FOR USER APPROVAL' ||
                                    task.status === 'awaiting_approval'
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : task.verificationReport?.completionStatus === 'PARTIALLY COMPLETED'
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-red-500/15 text-red-300'
                          }`}
                        >
                          {task.verificationReport?.completionStatus ?? task.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8FA39A] mt-0.5">
                        {task.steps.length} Steps · ID: {task.id} · {new Date(task.createdAt).toLocaleTimeString()}
                        {task.intentType ? ` · Intent: ${task.intentType}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {task.status !== 'completed' && task.status !== 'cancelled' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleExecute(task.id, true)}
                            disabled={runningTaskId === task.id}
                            className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271] disabled:opacity-40"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            {runningTaskId === task.id ? 'Running...' : 'Execute All Steps'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancel(task.id)}
                            className="flex items-center gap-1 rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3 py-1.5 text-xs font-medium text-[#8FA39A] hover:text-red-400"
                          >
                            <Square className="h-3 w-3" />
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Steps Progress */}
                  <div className="space-y-2">
                    {task.steps.map((st) => (
                      <div
                        key={st.id}
                        className="rounded-lg border border-[#1A2E26]/50 bg-[#0A1612] p-2.5 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-[#8FA39A]">#{st.order}</span>
                            <span className="font-medium text-[#F4F7F5]">{st.title}</span>
                            <span className="rounded bg-[#1A2E26] px-1.5 py-0.5 text-[10px] font-mono text-[#10B981]">
                              {st.tool}
                            </span>
                            {st.recoveredFromError && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                                Recovered
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {st.requiresApproval && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                                Approval Gated
                              </span>
                            )}
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                st.status === 'completed'
                                  ? 'text-emerald-400'
                                  : st.status === 'running'
                                    ? 'text-cyan-400'
                                    : st.status === 'failed'
                                      ? 'text-red-400'
                                      : 'text-[#8FA39A]'
                              }`}
                            >
                              {st.status}
                            </span>
                          </div>
                        </div>
                        {st.output && <p className="text-[11px] text-[#B8CBC2]">{st.output}</p>}
                        {st.error && <p className="text-[11px] text-red-300">{st.error}</p>}
                      </div>
                    ))}
                  </div>

                  {task.replanNotes && task.replanNotes.length > 0 && (
                    <div className="rounded-lg border border-amber-500/25 bg-amber-950/20 p-3 text-xs text-amber-200">
                      <span className="font-semibold">Dynamic Re-Plans: </span>
                      {task.replanNotes.join(' · ')}
                    </div>
                  )}

                  {task.finalSummary && (
                    <div className="rounded-lg bg-[#0B1713] p-3 text-xs text-[#D1DCD6] border border-[#1A2E26]">
                      <span className="font-semibold text-[#10B981]">Outcome: </span>
                      {task.finalSummary}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Central Tool Registry Matrix */}
            <div className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-[#F4F7F5]">
                  Central Tool Registry ({Object.keys(AGENT_TOOL_REGISTRY).length} Tools)
                </h3>
                <p className="mt-0.5 text-xs text-[#8FA39A]">
                  Verified tool metadata, input/output schemas, timeouts, permission status, and verification methods.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {Object.values(AGENT_TOOL_REGISTRY).map((toolDef) => {
                  const perm = isToolPermitted(toolDef.name, permissions);
                  return (
                    <div
                      key={toolDef.name}
                      className="rounded-lg border border-[#1A2E26] bg-[#0A1612] p-3 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-semibold text-[#F4F7F5]">{toolDef.label}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            !toolDef.availableInWebRuntime
                              ? 'bg-amber-500/15 text-amber-300'
                              : perm.allowed
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-red-500/15 text-red-300'
                          }`}
                        >
                          {!toolDef.availableInWebRuntime
                            ? 'External / Native Connector'
                            : perm.allowed
                              ? 'Available'
                              : 'Blocked by Policy'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8FA39A]">{toolDef.description}</p>
                      <div className="font-mono text-[10px] text-emerald-300/80">
                        In: {toolDef.inputSchema} · Timeout: {toolDef.timeoutMs}ms
                      </div>
                      <div className="text-[10px] text-[#8FA39A]">
                        Verify: {toolDef.verificationMethod}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: FORM ASSISTANT */}
        {activeTab === 'form_assistant' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-5 space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#F4F7F5]">AI Form Assistant</h3>
                <p className="mt-1 text-xs text-[#8FA39A]">
                  Extracts required inputs, synthesizes contextual values from authorized memory, and prepares clean autofill payloads with confidence scores.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Form Title / Name</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3.5 py-2 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Quick Presets</label>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFormName('Software Developer Application');
                        setFormText('Full Name, Work Email, Mobile Phone, Job Title, GitHub URL, Experience Notes.');
                      }}
                      className="rounded border border-[#1A2E26] bg-[#0A1612] px-2.5 py-1 text-[11px] text-[#8FA39A] hover:text-[#F4F7F5]"
                    >
                      Job Application
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormName('Vendor Supply Intake');
                        setFormText('Full Name, Company Name, Work Email, Address Location, Inquiry Description, Terms Consent.');
                      }}
                      className="rounded border border-[#1A2E26] bg-[#0A1612] px-2.5 py-1 text-[11px] text-[#8FA39A] hover:text-[#F4F7F5]"
                    >
                      Vendor Intake
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#8FA39A]">Form Input Definitions / Text Excerpt</label>
                <textarea
                  rows={3}
                  value={formText}
                  onChange={(e) => setFormText(e.target.value)}
                  placeholder="Paste form HTML or text description of fields..."
                  className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] p-3 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                />
              </div>

              <button
                type="button"
                onClick={handleAnalyzeForm}
                disabled={analyzingForm}
                className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2.5 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271] disabled:opacity-40"
              >
                <FileCheck className="h-3.5 w-3.5" />
                {analyzingForm ? 'Analyzing Fields...' : 'Analyze & Autofill Form'}
              </button>
            </div>

            {/* Form Fields Analysis Card */}
            {formAnalysis && (
              <div className="space-y-4 rounded-xl border border-[#1A2E26] bg-[#08120E] p-5">
                <div className="flex items-center justify-between border-b border-[#1A2E26] pb-3">
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-[#10B981]">
                      Detected Form Schema
                    </span>
                    <h4 className="text-base font-bold text-[#F4F7F5]">{formAnalysis.formName}</h4>
                  </div>
                  <span className="rounded bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-400">
                    {formAnalysis.detectedFields.length} Fields Verified
                  </span>
                </div>

                <div className="space-y-2.5">
                  {formAnalysis.detectedFields.map((f) => (
                    <div
                      key={f.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1A2E26] bg-[#0B1713] p-3 text-xs"
                    >
                      <div className="flex-1 min-w-[200px]">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#F4F7F5]">{f.label}</span>
                          <span className="font-mono text-[10px] text-[#8FA39A]">({f.fieldType})</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#8FA39A]">{f.rationale}</p>
                      </div>

                      <div className="flex items-center gap-3">
                        <input
                          type="text"
                          defaultValue={f.suggestedValue}
                          className="rounded border border-[#1A2E26] bg-[#08120E] px-3 py-1 text-xs text-[#10B981] font-mono outline-none focus:border-[#10B981] min-w-[180px]"
                        />
                        <span className="font-mono text-[11px] text-emerald-400">{f.confidence}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: EMAIL ASSISTANT */}
        {activeTab === 'email_assistant' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-5 space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#F4F7F5]">AI Email Assistant</h3>
                <p className="mt-1 text-xs text-[#8FA39A]">
                  Drafts context-aware, structured emails across professional, concise, persuasive, friendly, or Hindi/English formal tones.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Email Topic / Subject</label>
                  <input
                    type="text"
                    value={emailTopic}
                    onChange={(e) => setEmailTopic(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3.5 py-2 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Recipient</label>
                  <input
                    type="text"
                    value={emailRecipient}
                    onChange={(e) => setEmailRecipient(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3.5 py-2 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Tone Style</label>
                  <select
                    value={emailTone}
                    onChange={(e) => setEmailTone(e.target.value as any)}
                    className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3 py-2 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                  >
                    <option value="professional">Professional</option>
                    <option value="concise">Concise &amp; Direct</option>
                    <option value="persuasive">Persuasive / Proposal</option>
                    <option value="friendly">Friendly &amp; Warm</option>
                    <option value="hindi_english_formal">Hindi / Hinglish Formal</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDraftEmail}
                disabled={draftingEmail}
                className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2.5 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                {draftingEmail ? 'Drafting Message...' : 'Compose Email Draft'}
              </button>
            </div>

            {/* Email Draft Preview */}
            {emailDraft && (
              <div className="space-y-4 rounded-xl border border-[#1A2E26] bg-[#08120E] p-5">
                <div className="flex items-center justify-between border-b border-[#1A2E26] pb-3">
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-[#10B981]">
                      Subject: {emailDraft.subject}
                    </span>
                    <p className="text-xs text-[#8FA39A]">To: {emailDraft.recipients.join(', ')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`${emailDraft.subject}\n\n${emailDraft.body}`);
                      setCopiedEmail(true);
                      setTimeout(() => setCopiedEmail(false), 2000);
                    }}
                    className="flex items-center gap-1.5 rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3 py-1.5 text-xs font-medium text-[#F4F7F5] hover:border-[#10B981]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedEmail ? 'Copied!' : 'Copy to Clipboard'}
                  </button>
                </div>

                <div className="rounded-lg bg-[#0B1713] p-4 font-sans text-xs text-[#D1DCD6] whitespace-pre-line border border-[#1A2E26]">
                  {emailDraft.body}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-[#1A2E26] bg-[#0A1612] p-3">
                    <span className="font-semibold text-[#8FA39A] text-[10px] uppercase">Key Points Covered:</span>
                    <ul className="mt-1 list-disc list-inside text-[#D1DCD6] space-y-0.5">
                      {emailDraft.keyPointsCovered.map((kp, i) => (
                        <li key={i}>{kp}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-[#1A2E26] bg-[#0A1612] p-3">
                    <span className="font-semibold text-[#8FA39A] text-[10px] uppercase">Suggested Follow-ups:</span>
                    <ul className="mt-1 list-disc list-inside text-[#D1DCD6] space-y-0.5">
                      {emailDraft.suggestedFollowUps.map((sf, i) => (
                        <li key={i}>{sf}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: FILE ORGANIZER */}
        {activeTab === 'file_organizer' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1A2E26] bg-[#08120E] p-5">
              <div>
                <h3 className="text-base font-bold text-[#F4F7F5]">Automated File Organizer</h3>
                <p className="mt-1 text-xs text-[#8FA39A]">
                  Categorizes chaotic workspace assets into structured directories (/documents, /media, /code) and purges ephemeral cache files with safety ratings.
                </p>
              </div>
              <button
                type="button"
                onClick={handlePlanFileOrganization}
                disabled={organizingFiles}
                className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2.5 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271]"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                {organizingFiles ? 'Scanning Files...' : 'Scan & Plan Organization'}
              </button>
            </div>

            {/* Organizer Proposed Actions */}
            {organizerPlan && (
              <div className="space-y-4 rounded-xl border border-[#1A2E26] bg-[#08120E] p-5">
                <div className="flex items-center justify-between border-b border-[#1A2E26] pb-3">
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-[#10B981]">Organization Plan</span>
                    <h4 className="text-sm font-bold text-[#F4F7F5]">
                      Target Root: {organizerPlan.targetDirectory}
                    </h4>
                  </div>
                  <span className="text-xs text-[#8FA39A]">
                    {organizerPlan.proposedActions.length} File Operations Planned
                  </span>
                </div>

                <div className="space-y-2">
                  {organizerPlan.proposedActions.map((act) => (
                    <div
                      key={act.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1A2E26] bg-[#0B1713] p-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#F4F7F5]">{act.sourcePath}</span>
                          <span className="text-[#8FA39A]">→</span>
                          <span className="font-mono text-[#10B981]">{act.targetPath}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#8FA39A]">{act.rationale}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            act.risk === 'high'
                              ? 'bg-red-500/15 text-red-400'
                              : act.risk === 'medium'
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-emerald-500/15 text-emerald-400'
                          }`}
                        >
                          {act.risk} Risk
                        </span>
                        <span className="rounded bg-[#1A2E26] px-2 py-0.5 font-bold uppercase text-[#D1DCD6]">
                          {act.action}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: SCHEDULED TASKS */}
        {activeTab === 'scheduled' && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateScheduledTask}
              className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-5 space-y-4"
            >
              <div>
                <h3 className="text-base font-bold text-[#F4F7F5]">Schedule Autonomous Task</h3>
                <p className="mt-1 text-xs text-[#8FA39A]">
                  Configure repetitive cron jobs, automated monitoring cycles, or scheduled sync operations.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Task Title</label>
                  <input
                    type="text"
                    value={schedTitle}
                    onChange={(e) => setSchedTitle(e.target.value)}
                    placeholder="e.g. Daily Security Audit"
                    className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3.5 py-2 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Goal Description</label>
                  <input
                    type="text"
                    value={schedGoal}
                    onChange={(e) => setSchedGoal(e.target.value)}
                    placeholder="e.g. Scan project dependencies and export health report"
                    className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3.5 py-2 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Interval</label>
                  <select
                    value={schedInterval}
                    onChange={(e) => setSchedInterval(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3 py-2 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                  >
                    <option value="hourly">Hourly</option>
                    <option value="daily">Daily (Every 24h)</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-2 text-xs text-[#8FA39A]">
                  <input
                    type="checkbox"
                    checked={schedApproval}
                    onChange={(e) => setSchedApproval(e.target.checked)}
                    className="accent-[#10B981]"
                  />
                  Require explicit user approval before execution
                </label>

                <button
                  type="submit"
                  disabled={!schedTitle.trim() || !schedGoal.trim()}
                  className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271] disabled:opacity-40"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Save Schedule
                </button>
              </div>
            </form>

            {/* Scheduled List */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8FA39A]">
                Configured Schedules ({scheduledTasks.length})
              </h4>
              {scheduledTasks.map((st) => (
                <div
                  key={st.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1A2E26] bg-[#08120E] p-4 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#F4F7F5]">{st.title}</span>
                      <span className="rounded bg-[#10B981]/15 px-2 py-0.5 text-[10px] font-semibold text-[#10B981]">
                        {st.cronOrInterval}
                      </span>
                    </div>
                    <p className="mt-1 text-[#D1DCD6]">{st.goal}</p>
                    <div className="mt-1 flex items-center gap-3 text-[10px] text-[#8FA39A]">
                      <span>Next Run: {new Date(st.nextRunAt).toLocaleString()}</span>
                      {st.lastRunAt && <span>Last Run: {new Date(st.lastRunAt).toLocaleTimeString()}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRunScheduledTask(st.id)}
                      disabled={runningSchedId === st.id}
                      className="flex items-center gap-1 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271]"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      {runningSchedId === st.id ? 'Running...' : 'Run Now'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteScheduledTask(st.id)}
                      className="rounded-lg border border-[#1A2E26] p-1.5 text-[#8FA39A] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 6: WORKFLOW BUILDER */}
        {activeTab === 'workflows' && (
          <div className="space-y-6">
            <form onSubmit={handleCreateWorkflow} className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-5 space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#F4F7F5]">Workflow Builder</h3>
                <p className="mt-1 text-xs text-[#8FA39A]">
                  Create reusable autonomous automation templates with custom parameterized triggers.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Workflow Name</label>
                  <input
                    type="text"
                    value={wfName}
                    onChange={(e) => setWfName(e.target.value)}
                    placeholder="e.g. Full Release Verification Pipeline"
                    className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3.5 py-2 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#8FA39A]">Description</label>
                  <input
                    type="text"
                    value={wfDesc}
                    onChange={(e) => setWfDesc(e.target.value)}
                    placeholder="Brief description of workflow trigger"
                    className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3.5 py-2 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#8FA39A]">Goal Template String</label>
                <textarea
                  rows={2}
                  value={wfTemplate}
                  onChange={(e) => setWfTemplate(e.target.value)}
                  placeholder="e.g. Inspect workspace code, run AST unit test scaffold, verify dependency CVEs, and generate release notes."
                  className="mt-1 w-full rounded-lg border border-[#1A2E26] bg-[#0A1612] p-3 text-xs text-[#F4F7F5] outline-none focus:border-[#10B981]"
                />
              </div>

              <button
                type="submit"
                disabled={!wfName.trim() || !wfTemplate.trim()}
                className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Register Workflow Template
              </button>
            </form>

            {/* Existing Workflows */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {workflows.map((wf) => (
                <div key={wf.id} className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#F4F7F5]">{wf.name}</span>
                    <span className="rounded bg-[#10B981]/15 px-2 py-0.5 text-[10px] font-semibold text-[#10B981]">
                      Template
                    </span>
                  </div>
                  <p className="text-[#8FA39A]">{wf.description}</p>
                  <div className="rounded bg-[#0A1612] p-2 font-mono text-[11px] text-[#D1DCD6] border border-[#1A2E26]">
                    {wf.goalTemplate}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setGoal(wf.goalTemplate);
                      setActiveTab('planner');
                    }}
                    className="flex items-center gap-1.5 text-xs font-semibold text-[#10B981] hover:underline pt-1"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Load Into Planner
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 7: APPROVAL SYSTEM */}
        {activeTab === 'approvals' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-[#1A2E26] bg-[#08120E] p-5">
              <h3 className="text-base font-bold text-[#F4F7F5]">Sensitive Actions Approval Gate</h3>
              <p className="mt-1 text-xs text-[#8FA39A]">
                Human-in-the-loop safety protocol. High-risk operations (file deletions, message transmissions, financial actions, and external mutations) pause here until you explicitly consent.
              </p>
            </div>

            {pendingApprovalTasks.length > 0 ? (
              <div className="space-y-4">
                {pendingApprovalTasks.map((task) => (
                  <div key={task.id} className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-5 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-300">Goal: {task.goal}</span>
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-400 uppercase">
                        Requires Approval
                      </span>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      {task.steps
                        .filter((s) => s.requiresApproval)
                        .map((st) => (
                          <div
                            key={st.id}
                            className="flex items-center justify-between rounded bg-[#08120E] p-2.5 border border-[#1A2E26]"
                          >
                            <span className="text-[#F4F7F5]">{st.title}</span>
                            <span className="font-mono text-amber-400">{st.approvalCategory || 'sensitive_operation'}</span>
                          </div>
                        ))}
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => handleExecute(task.id, true)}
                        className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120C] hover:bg-[#0EA271]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Grant Permission &amp; Execute
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancel(task.id)}
                        className="rounded-lg border border-[#1A2E26] bg-[#0A1612] px-3.5 py-2 text-xs font-medium text-[#8FA39A] hover:text-red-400"
                      >
                        Reject Action
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-[#1A2E26] bg-[#08120E] py-12 text-center text-xs text-[#8FA39A]">
                <ShieldCheck className="mx-auto mb-2 h-8 w-8 text-[#10B981]" />
                All pending actions verified. Zero unapproved sensitive operations in queue.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
