import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Layers,
  Lock,
  RefreshCw,
  Shield,
  Sliders,
  Square,
  Unlock,
  Volume2,
  AlertTriangle,
  XCircle,
  Heart,
} from 'lucide-react';
import {
  MemoryCategory,
  MemoryLayer,
  OmegaxPersistentState,
  PermissionSettings,
  RouterConfig,
  VoiceModId,
} from '../engine/types';
import {
  createAudioBlobUrlFromBase64,
  inspectBrowserVoiceDiversity,
  selectBestSpeechSynthesisVoice,
} from '../engine/voiceHud';
import { VOICE_MODS, VoiceModProfile } from '../engine/voiceNlpEngine';
import { AgentStudio } from './AgentStudio';
import { ArchitecturePanel } from './ArchitecturePanel';
import { CodingStudio } from './CodingStudio';
import { ComputerUseStudio } from './ComputerUseStudio';
import { CreativeStudio } from './CreativeStudio';
import { DecisionStudio } from './DecisionStudio';
import { DocumentHub } from './DocumentHub';
import { EducationTutorPanel } from './EducationTutorPanel';
import { MarketIntelligencePanel } from './MarketIntelligencePanel';
import { MemoryVault } from './MemoryVault';
import { ModelRouterPanel } from './ModelRouterPanel';
import { ResearchPanel } from './ResearchPanel';
import { SecurityAuditPanel } from './SecurityAuditPanel';
import { VisionStudio } from './VisionStudio';
import { VoiceStudio } from './VoiceStudio';
import { EmotionalContextPanel } from './EmotionalContextPanel';

interface AuditModuleResult {
  id: string;
  name: string;
  status: 'healthy' | 'degraded' | 'unavailable';
  detail: string;
}

interface DiagnosticsAuditResponse {
  checkedAt: string;
  hasGeminiKey: boolean;
  summary: {
    total: number;
    healthy: number;
    degraded: number;
    unavailable: number;
    activeTasks: number;
  };
  modules: AuditModuleResult[];
}

interface DiagnosticsModelsResponse {
  checkedAt: string;
  hasGeminiKey: boolean;
  v1Count: number;
  v1betaCount: number;
  transcriptionCandidates: Array<{ model: string; apiVersion: 'v1' | 'v1beta'; reason: string }>;
}

interface ProtectedSettingsViewProps {
  state: OmegaxPersistentState & {
    hasApiKey: boolean;
    externalProviders?: {
      openaiCompatible?: { configured: boolean; modelName?: string; host?: string; reason?: string };
      ollamaLocal?: { configured: boolean; modelName?: string; host?: string; reason?: string };
    };
  };
  onBackToChat: () => void;
  onCreateSession: () => Promise<void>;
  onCreateMemory: (payload: {
    category: MemoryCategory;
    layer?: MemoryLayer;
    projectId?: string;
    title: string;
    content: string;
    tags?: string[];
    importance?: 1 | 2 | 3 | 4 | 5;
  }) => Promise<void>;
  onUpdateMemory: (
    id: string,
    patch: { title?: string; content?: string; reason?: string; approved?: boolean }
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onUpdateRouterConfig: (patch: Partial<RouterConfig>) => Promise<void>;
  onResetHealth: () => Promise<void>;
  onUpdatePermissions: (patch: Partial<PermissionSettings>) => Promise<void>;
  onRefreshState: () => Promise<void>;
}

type ProtectedTab = 'audit' | 'router' | 'security' | 'architecture' | 'vaults' | 'emotions';
type InternalVaultId =
  | 'memory'
  | 'documents'
  | 'research'
  | 'voice'
  | 'vision'
  | 'decision'
  | 'creative'
  | 'computer'
  | 'agents'
  | 'coding'
  | 'education'
  | 'market';

const PASSCODE_STORAGE_KEY = 'omegax_protected_settings_hash';

async function hashPasscode(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(`omegax-v14::${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function ProtectedSettingsView({
  state,
  onBackToChat,
  onCreateSession,
  onCreateMemory,
  onUpdateMemory,
  onDeleteMemory,
  onUpdateRouterConfig,
  onResetHealth,
  onUpdatePermissions,
  onRefreshState,
}: ProtectedSettingsViewProps) {
  const [hasStoredPin, setHasStoredPin] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.localStorage.getItem(PASSCODE_STORAGE_KEY));
  });
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [protectedTab, setProtectedTab] = useState<ProtectedTab>('audit');
  const [internalVault, setInternalVault] = useState<InternalVaultId>('memory');
  const [auditReport, setAuditReport] = useState<DiagnosticsAuditResponse | null>(null);
  const [modelCatalog, setModelCatalog] = useState<DiagnosticsModelsResponse | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [voiceSaving, setVoiceSaving] = useState(false);
  const [previewModId, setPreviewModId] = useState<VoiceModId | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const previewAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = React.useRef<string | null>(null);
  const previewTokenRef = React.useRef(0);

  const runReliabilityAudit = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const [auditRes, modelsRes] = await Promise.all([
        fetch('/api/diagnostics/audit'),
        fetch('/api/diagnostics/models'),
      ]);
      const auditData = await auditRes.json();
      if (!auditRes.ok) throw new Error(auditData.error || 'Diagnostics audit failed.');
      setAuditReport(auditData as DiagnosticsAuditResponse);
      if (modelsRes.ok) {
        const modelsData = await modelsRes.json();
        setModelCatalog(modelsData as DiagnosticsModelsResponse);
      }
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unable to run audit.');
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    if (unlocked && protectedTab === 'audit' && !auditReport && !auditLoading) {
      void runReliabilityAudit();
    }
  }, [unlocked, protectedTab, auditReport, auditLoading, runReliabilityAudit]);

  const handleSetOrVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    const trimmed = pinInput.trim();
    if (trimmed.length < 4) {
      setPinError('Passcode must be at least 4 characters.');
      return;
    }

    if (!hasStoredPin) {
      if (trimmed !== confirmPinInput.trim()) {
        setPinError('Passcodes do not match.');
        return;
      }
      const hashed = await hashPasscode(trimmed);
      window.localStorage.setItem(PASSCODE_STORAGE_KEY, hashed);
      setHasStoredPin(true);
      setUnlocked(true);
      setPinInput('');
      setConfirmPinInput('');
      return;
    }

    const expected = window.localStorage.getItem(PASSCODE_STORAGE_KEY);
    const actual = await hashPasscode(trimmed);
    if (actual !== expected) {
      setPinError('Incorrect passcode.');
      return;
    }
    setUnlocked(true);
    setPinInput('');
  };

  const handleResetPasscode = () => {
    window.localStorage.removeItem(PASSCODE_STORAGE_KEY);
    setHasStoredPin(false);
    setUnlocked(false);
    setPinInput('');
    setConfirmPinInput('');
    setPinError(null);
  };

  const stopPreviewAudio = useCallback(() => {
    previewTokenRef.current += 1;
    setPreviewModId(null);
    if (previewAudioRef.current) {
      previewAudioRef.current.onended = null;
      previewAudioRef.current.onerror = null;
      previewAudioRef.current.pause();
      previewAudioRef.current.src = '';
      previewAudioRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }, []);

  useEffect(() => () => stopPreviewAudio(), [stopPreviewAudio]);

  const handleVoiceModSelect = async (mod: VoiceModProfile) => {
    setVoiceSaving(true);
    try {
      await fetch('/api/voice/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceMod: mod.id,
          voice: mod.voice,
          speed: mod.speed,
          pitch: mod.pitch,
          style: mod.geminiStyle,
        }),
      });
      await onRefreshState();
    } finally {
      setVoiceSaving(false);
    }
  };

  const handleVoiceModPreview = async (mod: VoiceModProfile) => {
    if (previewModId === mod.id) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    const myToken = ++previewTokenRef.current;
    setPreviewModId(mod.id);
    setVoiceNotice(`Previewing ${mod.name} (${mod.voice} · ${mod.voiceGender})...`);
    let cloudFailureReason = 'Cloud TTS unavailable.';
    try {
      const res = await fetch('/api/audio/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: mod.samplePreviewText,
          voiceMod: mod.id,
          voice: mod.voice,
          style: mod.geminiStyle,
          language: mod.preferredLocale,
        }),
      });
      const data = (await res.json()) as {
        base64Audio?: string;
        mimeType?: string;
        modelUsed?: string;
        error?: string;
      };
      if (previewTokenRef.current !== myToken) return;
      if (res.ok && data.base64Audio) {
        const blobAsset = createAudioBlobUrlFromBase64(data.base64Audio, data.mimeType || 'audio/wav');
        if (blobAsset) {
          previewUrlRef.current = blobAsset.objectUrl;
          const audio = new Audio(blobAsset.objectUrl);
          audio.playbackRate = mod.speed;
          previewAudioRef.current = audio;
          setVoiceNotice(
            `Cloud TTS active (${data.modelUsed || 'gemini-tts'}): ${mod.name} (${mod.voice} · ${mod.voiceGender})`
          );
          audio.onended = () => stopPreviewAudio();
          audio.onerror = () => stopPreviewAudio();
          await audio.play();
          return;
        }
      }
      cloudFailureReason = data.error || cloudFailureReason;
    } catch (err) {
      cloudFailureReason = err instanceof Error ? err.message : cloudFailureReason;
    }
    if (previewTokenRef.current !== myToken) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const osVoices = window.speechSynthesis.getVoices();
        const diversity = inspectBrowserVoiceDiversity(osVoices, mod.preferredLocale);
        const utter = new SpeechSynthesisUtterance(mod.samplePreviewText);
        utter.lang = mod.preferredLocale;
        utter.rate = mod.speed;
        utter.pitch = mod.pitch;
        const chosen = selectBestSpeechSynthesisVoice(osVoices, mod.preferredLocale, mod.id);
        if (chosen) utter.voice = chosen;
        setVoiceNotice(
          `Cloud TTS fallback (${cloudFailureReason}). Browser voice: "${chosen?.name || 'default'}". ${diversity.limitedOsVoices ? diversity.summary : ''}`
        );
        utter.onend = () => stopPreviewAudio();
        utter.onerror = () => stopPreviewAudio();
        window.speechSynthesis.speak(utter);
        return;
      } catch {
        // Ignore
      }
    }
    setVoiceNotice(cloudFailureReason);
    stopPreviewAudio();
  };

  return (
    <div className="h-full overflow-y-auto bg-transparent px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Settings Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.09] pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
              Settings &amp; Protected Governance
            </h1>
            <p className="mt-1 text-sm text-white/60">
              Manage conversation preferences, privacy permissions, and protected system diagnostics.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToChat}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white/85 hover:border-emerald-400/40 hover:bg-white/[0.1] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-emerald-300" />
            <span>Back to Chat</span>
          </button>
        </div>

        {/* General Preferences (Always Accessible) */}
        <section className="glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-emerald-300" />
            <h2 className="font-display text-base font-semibold text-white">
              General Preferences
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-200/65">
                Privacy &amp; Intelligence Controls
              </div>
              {[
                { key: 'memoryEnabled' as const, label: 'Personal Memory Recall' },
                { key: 'memoryAutoSuggest' as const, label: 'Suggest Saving Key Facts' },
                { key: 'webSearchGrounding' as const, label: 'Automatic Web Verification' },
                { key: 'documentAnalysis' as const, label: 'Document Understanding' },
                { key: 'visionAnalysis' as const, label: 'Computer Vision & OCR' },
                { key: 'voiceTranscription' as const, label: 'Voice Microphone Input' },
                { key: 'textToSpeech' as const, label: 'Spoken Audio Playback' },
              ].map((item) => {
                const enabled = Boolean(state.permissions[item.key]);
                return (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center justify-between gap-3 py-1 text-sm text-white/85"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => void onUpdatePermissions({ [item.key]: e.target.checked })}
                      className="h-4 w-4 rounded border-white/25 bg-white/[0.06] accent-emerald-500"
                    />
                  </label>
                );
              })}
            </div>

            <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-200/65">
                10 Distinct AI Voice Personalities
              </div>
              <p className="text-xs text-white/60">
                Select and preview any of OMEGAX&apos;s 10 unique voice characters used for Chat Listen &amp; Voice Intelligence.
              </p>
              {voiceNotice && (
                <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-100">
                  {voiceNotice}
                </div>
              )}
              <div className="grid max-h-[300px] grid-cols-1 gap-2 overflow-y-auto pr-1">
                {VOICE_MODS.map((mod) => {
                  const active = (state.voicePreferences?.voiceMod ?? 'natural_assistant') === mod.id;
                  const isPreviewing = previewModId === mod.id;
                  return (
                    <div
                      key={mod.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                        active
                          ? 'border-emerald-400/50 bg-emerald-500/20 text-white'
                          : 'border-white/[0.09] bg-white/[0.04] text-white/80 hover:border-emerald-400/35'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={voiceSaving}
                        onClick={() => void handleVoiceModSelect(mod)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-white">{mod.name}</span>
                          <span className="font-mono text-[10px] text-emerald-300">
                            {mod.voice} · {mod.voiceGender}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-white/55">{mod.hindiName}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVoiceModPreview(mod)}
                        aria-label={`${isPreviewing ? 'Stop preview' : 'Preview'} ${mod.name}`}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                          isPreviewing
                            ? 'border-amber-400/45 bg-amber-500/20 text-amber-100'
                            : 'border-white/[0.12] bg-white/[0.06] text-white/80 hover:border-emerald-400/40 hover:text-white'
                        }`}
                      >
                        {isPreviewing ? (
                          <Square className="h-3 w-3 fill-current text-amber-300" />
                        ) : (
                          <Volume2 className="h-3 w-3 text-emerald-300" />
                        )}
                        <span>{isPreviewing ? 'Stop' : 'Preview'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Protected Advanced Governance & Diagnostics Gate */}
        <section className="glass-card rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {unlocked ? (
                <Unlock className="h-4 w-4 text-emerald-300" />
              ) : (
                <Lock className="h-4 w-4 text-amber-300/80" />
              )}
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Protected Advanced Console
                </h2>
                <p className="text-xs text-white/60">
                  Live module reliability audit, multi-model routing, security logs, and internal studio vaults.
                </p>
              </div>
            </div>

            {unlocked && (
              <button
                type="button"
                onClick={() => setUnlocked(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/80 hover:border-emerald-400/35 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Lock Console</span>
              </button>
            )}
          </div>

          {!unlocked ? (
            <form onSubmit={handleSetOrVerifyPin} className="mt-5 max-w-md space-y-3 rounded-xl border border-white/[0.09] bg-white/[0.03] p-4">
              <div className="text-sm font-medium text-white">
                {hasStoredPin ? 'Enter your Settings Passcode to unlock' : 'Create a Passcode to protect Advanced Diagnostics'}
              </div>
              <div>
                <label htmlFor="settings-pin" className="block text-xs text-white/60">
                  Passcode
                </label>
                <input
                  id="settings-pin"
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter at least 4 characters..."
                  className="mt-1 w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                />
              </div>

              {!hasStoredPin && (
                <div>
                  <label htmlFor="settings-pin-confirm" className="block text-xs text-white/60">
                    Confirm Passcode
                  </label>
                  <input
                    id="settings-pin-confirm"
                    type="password"
                    value={confirmPinInput}
                    onChange={(e) => setConfirmPinInput(e.target.value)}
                    placeholder="Re-enter passcode..."
                    className="mt-1 w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                  />
                </div>
              )}

              {pinError && <p className="text-xs text-red-400">{pinError}</p>}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  <span>{hasStoredPin ? 'Unlock Console' : 'Set Passcode & Unlock'}</span>
                </button>
                {hasStoredPin && (
                  <button
                    type="button"
                    onClick={handleResetPasscode}
                    className="text-xs text-white/50 hover:text-white/85 underline"
                  >
                    Reset Passcode
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div className="mt-5 space-y-5">
              {/* Protected Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
                {[
                  { id: 'audit' as const, label: 'Reliability Audit', icon: Activity },
                  { id: 'router' as const, label: 'Model Router', icon: Cpu },
                  { id: 'security' as const, label: 'Security & Audit', icon: Shield },
                  { id: 'architecture' as const, label: 'Architecture & Tests', icon: Layers },
                  { id: 'vaults' as const, label: 'Internal Modules', icon: Sliders },
                  { id: 'emotions' as const, label: 'Emotional Context', icon: Heart },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = protectedTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setProtectedTab(t.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'border border-white/[0.1] bg-white/[0.04] text-white/65 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Tab 1: Live Reliability Audit */}
              {protectedTab === 'audit' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-white/60">
                      {auditReport
                        ? `Last audited: ${new Date(auditReport.checkedAt).toLocaleTimeString()} · Healthy ${auditReport.summary.healthy}/${auditReport.summary.total} · Degraded ${auditReport.summary.degraded} · Unavailable ${auditReport.summary.unavailable}`
                        : 'Inspecting all internal intelligence modules and external runtime dependencies...'}
                    </div>
                    <button
                      type="button"
                      onClick={() => void runReliabilityAudit()}
                      disabled={auditLoading}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/85 hover:border-emerald-400/35 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 text-emerald-300 ${auditLoading ? 'animate-spin' : ''}`} />
                      <span>Run Live Audit</span>
                    </button>
                  </div>

                  {auditError && (
                    <div className="rounded-xl border border-red-400/35 bg-red-950/35 p-3 text-xs text-red-200">
                      {auditError}
                    </div>
                  )}

                  {auditReport && (
                    <div className="divide-y divide-white/[0.08] overflow-hidden rounded-xl border border-white/[0.09] bg-white/[0.03]">
                      {auditReport.modules.map((mod) => (
                        <div key={mod.id} className="flex items-start justify-between gap-4 px-4 py-3 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-white">{mod.name}</div>
                            <div className="mt-0.5 text-white/60">{mod.detail}</div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5 font-mono uppercase text-[11px]">
                            {mod.status === 'healthy' ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                                <span className="text-emerald-400">Healthy</span>
                              </>
                            ) : mod.status === 'degraded' ? (
                              <>
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                                <span className="text-amber-400">Degraded</span>
                              </>
                            ) : (
                              <>
                                <XCircle className="h-3.5 w-3.5 text-red-400" />
                                <span className="text-red-400">Unavailable</span>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {modelCatalog && (
                    <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          Live Gemini Model Discovery (`ListModels`)
                        </span>
                        <span className="font-mono text-[11px] text-white/60 tabular-nums">
                          v1: {modelCatalog.v1Count} · v1beta: {modelCatalog.v1betaCount}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 text-white/65">
                        {modelCatalog.transcriptionCandidates.map((cand) => (
                          <div key={`${cand.apiVersion}-${cand.model}`} className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                            <span className="text-emerald-300">{cand.apiVersion}</span>
                            <span className="text-white">{cand.model}</span>
                            <span className="font-sans text-white/45">— {cand.reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: Model Router */}
              {protectedTab === 'router' && (
                <div className="rounded-xl border border-white/[0.09] bg-white/[0.03]">
                  <ModelRouterPanel
                    routerConfig={state.routerConfig}
                    providerHealth={state.providerHealth}
                    feedback={state.feedback}
                    hasApiKey={state.hasApiKey}
                    externalProviders={state.externalProviders}
                    onUpdateConfig={onUpdateRouterConfig}
                    onResetHealth={onResetHealth}
                  />
                </div>
              )}

              {/* Tab 3: Security & Audit */}
              {protectedTab === 'security' && (
                <div className="rounded-xl border border-white/[0.09] bg-white/[0.03]">
                  <SecurityAuditPanel
                    permissions={state.permissions}
                    auditLogs={state.auditLogs}
                    securityScans={state.securityScans ?? []}
                    securityThreats={state.securityThreats ?? []}
                    securityBackups={state.securityBackups ?? []}
                    onUpdatePermissions={onUpdatePermissions}
                    onRefreshState={onRefreshState}
                  />
                </div>
              )}

              {/* Tab 4: Architecture & Engine Diagnostics */}
              {protectedTab === 'architecture' && (
                <div className="rounded-xl border border-white/[0.09] bg-white/[0.03]">
                  <ArchitecturePanel
                    memories={state.memories}
                    routerConfig={state.routerConfig}
                    permissions={state.permissions}
                  />
                </div>
              )}

              {/* Tab: Emotional Context */}
              {protectedTab === 'emotions' && (
                <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-5">
                  <EmotionalContextPanel state={state} onRefreshState={onRefreshState} />
                </div>
              )}

              {/* Tab 5: Internal Module Inspector (preserved & accessible strictly inside Protected Settings) */}
              {protectedTab === 'vaults' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['memory', 'Memory Vault'],
                        ['documents', 'Document Hub'],
                        ['research', 'Web Research'],
                        ['voice', 'Voice Studio'],
                        ['vision', 'Vision Studio'],
                        ['decision', 'Decision Lab'],
                        ['creative', 'Creative Studio'],
                        ['computer', 'Computer Use'],
                        ['market', 'Market Simulator'],
                      ] as Array<[InternalVaultId, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setInternalVault(id)}
                        className={`rounded-xl px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          internalVault === id
                            ? 'bg-emerald-600 text-white'
                            : 'border border-white/[0.1] bg-white/[0.04] text-white/65 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="min-h-[540px] max-h-[75vh] overflow-y-auto rounded-2xl border border-white/[0.09] bg-[#060C0A]/75">
                    {internalVault === 'memory' && (
                      <MemoryVault
                        memories={state.memories}
                        projects={state.memoryProjects ?? []}
                        permissions={state.permissions}
                        onCreateMemory={onCreateMemory}
                        onUpdateMemory={onUpdateMemory}
                        onDeleteMemory={onDeleteMemory}
                        onUpdatePermissions={onUpdatePermissions}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'documents' && (
                      <DocumentHub
                        permissions={state.permissions}
                        documents={state.documents ?? []}
                        generatedDocuments={state.generatedDocuments ?? []}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'research' && (
                      <ResearchPanel
                        permissions={state.permissions}
                        researchHistory={state.researchHistory ?? []}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'voice' && (
                      <VoiceStudio
                        permissions={state.permissions}
                        voiceHistory={state.voiceHistory ?? []}
                        voicePreferences={state.voicePreferences}
                        onNavigateTab={() => undefined}
                        onNewConversation={onCreateSession}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'vision' && (
                      <VisionStudio
                        permissions={state.permissions}
                        visionHistory={state.visionHistory ?? []}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'decision' && (
                      <DecisionStudio
                        decisions={state.decisions ?? []}
                        onRefreshState={onRefreshState}
                        onOpenAgentsTab={() => setInternalVault('agents')}
                      />
                    )}
                    {internalVault === 'creative' && (
                      <CreativeStudio
                        permissions={state.permissions}
                        creativeProjects={state.creativeProjects ?? []}
                        hasApiKey={state.hasApiKey}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'computer' && (
                      <ComputerUseStudio
                        permissions={state.permissions}
                        computerUseTasks={state.computerUseTasks ?? []}
                        emergencyStopped={Boolean(state.computerEmergencyStopped)}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'agents' && (
                      <AgentStudio
                        permissions={state.permissions}
                        agentTasks={state.agentTasks ?? []}
                        workflows={state.workflows ?? []}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'coding' && (
                      <CodingStudio
                        codeChanges={state.codeChanges ?? []}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'education' && (
                      <EducationTutorPanel
                        topicMastery={state.topicMastery ?? []}
                        studyPlan={state.studyPlan ?? []}
                        onRefreshState={onRefreshState}
                      />
                    )}
                    {internalVault === 'market' && (
                      <MarketIntelligencePanel
                        permissions={state.permissions}
                        paperPortfolio={state.paperPortfolio}
                        onRefreshState={onRefreshState}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
