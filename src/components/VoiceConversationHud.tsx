import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AttachmentInput,
  ChatSession,
  PermissionSettings,
  VoiceModId,
  VoicePreferences,
} from '../engine/types';
import {
  AdaptiveVadState,
  createAdaptiveVadState,
  stepAdaptiveVad,
} from '../engine/voiceEngine';
import {
  ClassifiedVoiceError,
  VoiceCaptureStrategy,
  VoiceHudLanguageMode,
  VoiceHudState,
  assembleSpeechRecognitionTranscript,
  classifyMicrophoneError,
  classifySpeechRecognitionError,
  computeWaveformBars,
  createAudioBlobUrlFromBase64,
  getAndroidVoiceBridge,
  getSpeechRecognitionLocale,
  getTtsSpeechLocale,
  getVoiceHudStateCopy,
  inspectBrowserVoiceDiversity,
  isAndroidOrMobileUserAgent,
  prepareNaturalSpeechChunks,
  resolveVoiceCaptureOutcome,
  selectBestSpeechSynthesisVoice,
  selectVoiceCaptureStrategy,
  stripMarkdownForSpeech,
} from '../engine/voiceHud';
import { detectVoiceExpressionProfile } from '../engine/voiceSpeechFormatter';
import {
  VOICE_MODS,
  VoiceModProfile,
  buildEmotionalSpeechStyle,
  detectVoiceModSwitchCommand,
  getVoiceModProfile,
  getVoiceModSampleText,
} from '../engine/voiceNlpEngine';
import { AiOrb } from './AiOrb';
import { GlassBackdrop } from './GlassBackdrop';

interface VoiceConversationHudProps {
  open: boolean;
  onClose: () => void;
  session: ChatSession;
  isLoading: boolean;
  error: string | null;
  permissions: PermissionSettings;
  voicePreferences?: VoicePreferences;
  onSendMessage: (params: {
    message: string;
    attachments: AttachmentInput[];
    isVoiceTurn?: boolean;
    voiceMod?: VoiceModId;
  }) => Promise<void>;
  onCancelGeneration: () => Promise<void> | void;
  onRefreshState?: () => Promise<void>;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

const LANGUAGE_MODES: Array<{ id: VoiceHudLanguageMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'english', label: 'English' },
  { id: 'hindi', label: 'हिंदी' },
  { id: 'hinglish', label: 'Hinglish' },
];

export function VoiceConversationHud({
  open,
  onClose,
  session,
  isLoading,
  error,
  permissions,
  voicePreferences,
  onSendMessage,
  onCancelGeneration,
  onRefreshState,
}: VoiceConversationHudProps) {
  const [languageMode, setLanguageMode] = useState<VoiceHudLanguageMode>('auto');
  const [selectedModId, setSelectedModId] = useState<VoiceModId>(
    voicePreferences?.voiceMod ?? 'natural_assistant'
  );
  const [modPanelOpen, setModPanelOpen] = useState<boolean>(false);
  const [modNotice, setModNotice] = useState<string | null>(null);
  const [handsFree, setHandsFree] = useState<boolean>(
    voicePreferences?.continuousMode ?? true
  );
  const [muted, setMuted] = useState<boolean>(false);
  const [hudState, setHudState] = useState<VoiceHudState>('idle');
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [previewingModId, setPreviewingModId] = useState<VoiceModId | null>(null);
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [quickTextInput, setQuickTextInput] = useState<string>('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [silenceNotice, setSilenceNotice] = useState<string | null>(null);
  const [micPermissionDenied, setMicPermissionDenied] = useState<boolean>(false);
  const [activeEngineLabel, setActiveEngineLabel] = useState<string>('Gemini Neural TTS (Ready)');
  const [networkOffline, setNetworkOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const selectedModProfile = useMemo(() => getVoiceModProfile(selectedModId), [selectedModId]);
  const androidVoiceAvailable = useMemo(() => Boolean(getAndroidVoiceBridge()), []);

  useEffect(() => {
    if (voicePreferences?.voiceMod) {
      setSelectedModId(voicePreferences.voiceMod);
    }
  }, [voicePreferences?.voiceMod]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const recognitionTranscriptRef = useRef<string>('');
  const recognitionErrorRef = useRef<ClassifiedVoiceError | null>(null);
  const recognitionEndedRef = useRef<boolean>(false);
  const recognitionEndWaiterRef = useRef<(() => void) | null>(null);
  const recognitionIdleTimerRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const playbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const playbackObjectUrlRef = useRef<string | null>(null);
  const playbackMediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const lastTtsClipRef = useRef<{ key: string; blob: Blob } | null>(null);
  const previewClipCacheRef = useRef<Map<string, Blob>>(new Map());
  const chunkClipCacheRef = useRef<Map<string, { blob: Blob; engineLabel: string }>>(new Map());
  const ttsAbortRef = useRef<AbortController | null>(null);
  const speechSessionIdRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const phaseRef = useRef<number>(0);
  const vadStateRef = useRef<AdaptiveVadState>(createAdaptiveVadState());
  const lastSpokenMessageIdRef = useRef<string | null>(null);
  const awaitingTurnReplyRef = useRef<boolean>(false);
  const handsFreeTimerRef = useRef<number | null>(null);
  const captureSessionIdRef = useRef<number>(0);
  const isStartingRef = useRef<boolean>(false);
  const manualStopRef = useRef<boolean>(false);
  const activeStrategyRef = useRef<VoiceCaptureStrategy>('text_only');
  const emptySilenceLoopsRef = useRef<number>(0);
  const lastSubmittedRef = useRef<{ text: string; atMs: number }>({ text: '', atMs: 0 });
  const startListeningRef = useRef<(forceFallbackStrategy?: VoiceCaptureStrategy) => Promise<void>>(
    async () => {}
  );

  const hudStateRef = useRef<VoiceHudState>(hudState);
  hudStateRef.current = hudState;

  const openRef = useRef<boolean>(open);
  openRef.current = open;

  const handsFreeRef = useRef<boolean>(handsFree);
  handsFreeRef.current = handsFree;

  const mutedRef = useRef<boolean>(muted);
  mutedRef.current = muted;

  const latestUserMessage = useMemo(() => {
    for (let i = session.messages.length - 1; i >= 0; i -= 1) {
      if (session.messages[i].role === 'user') return session.messages[i];
    }
    return undefined;
  }, [session.messages]);

  const latestAssistantMessage = useMemo(() => {
    for (let i = session.messages.length - 1; i >= 0; i -= 1) {
      if (session.messages[i].role === 'assistant') return session.messages[i];
    }
    return undefined;
  }, [session.messages]);

  const clearRecognitionIdleTimer = useCallback(() => {
    if (recognitionIdleTimerRef.current !== null) {
      window.clearTimeout(recognitionIdleTimerRef.current);
      recognitionIdleTimerRef.current = null;
    }
  }, []);

  const stopSpeechPlayback = useCallback(() => {
    speechSessionIdRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    setIsPaused(false);
    setPreviewingModId(null);
    getAndroidVoiceBridge()?.stopSpeaking?.();
    if (playbackMediaSourceRef.current) {
      try {
        playbackMediaSourceRef.current.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      playbackMediaSourceRef.current = null;
    }
    if (playbackAudioRef.current) {
      const audio = playbackAudioRef.current;
      playbackAudioRef.current = null;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
    }
    if (playbackObjectUrlRef.current) {
      URL.revokeObjectURL(playbackObjectUrlRef.current);
      playbackObjectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
    analyserRef.current = null;
  }, []);

  const stopMicCaptureOnly = useCallback(
    (abortRecognition = true) => {
      clearRecognitionIdleTimer();
      getAndroidVoiceBridge()?.stopListening?.();
      if (recognitionRef.current) {
        const rec = recognitionRef.current;
        recognitionRef.current = null;
        try {
          rec.onresult = null;
          rec.onerror = null;
          rec.onend = null;
          if (abortRecognition && rec.abort) rec.abort();
          else rec.stop();
        } catch {
          // Ignore stop/abort errors
        }
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        const rec = recorderRef.current;
        recorderRef.current = null;
        try {
          rec.onstop = null;
          rec.ondataavailable = null;
          rec.stop();
        } catch {
          // Ignore stop errors
        }
      } else {
        recorderRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      analyserRef.current = null;
    },
    [clearRecognitionIdleTimer]
  );

  const cleanupAllAudio = useCallback(() => {
    captureSessionIdRef.current += 1;
    isStartingRef.current = false;
    if (handsFreeTimerRef.current !== null) {
      window.clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    stopMicCaptureOnly(true);
    stopSpeechPlayback();
    lastTtsClipRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, [stopMicCaptureOnly, stopSpeechPlayback]);

  // Seed lastSpokenMessageId on open so historical replies aren't auto-spoken
  useEffect(() => {
    if (!open) return;
    lastSpokenMessageIdRef.current = latestAssistantMessage?.id ?? null;
    awaitingTurnReplyRef.current = false;
    emptySilenceLoopsRef.current = 0;
    setLocalError(null);
    setSilenceNotice(null);
    setHudState('idle');
    return () => {
      cleanupAllAudio();
    };
  }, [open, cleanupAllAudio]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle Esc key & Desktop Spacebar push-to-talk / barge-in shortcut
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cleanupAllAudio();
        onClose();
        return;
      }
      if (e.code === 'Space') {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase() ?? '';
        const isInteractiveControl =
          tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' || (e.target as HTMLElement | null)?.isContentEditable;
        if (isInteractiveControl) return;
        e.preventDefault();
        if (hudStateRef.current === 'speaking') {
          stopSpeechPlayback();
          void startListeningRef.current();
        } else if (hudStateRef.current === 'listening') {
          manualStopRef.current = true;
          stopMicCaptureOnly(false);
        } else if (hudStateRef.current === 'idle' && !isLoading) {
          void startListeningRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, cleanupAllAudio, stopSpeechPlayback, stopMicCaptureOnly, isLoading]);

  // Background lifecycle & network disconnect/recovery safety
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        captureSessionIdRef.current += 1;
        stopMicCaptureOnly(true);
        stopSpeechPlayback();
        if (hudStateRef.current === 'listening' || hudStateRef.current === 'speaking') {
          setHudState('idle');
        }
      }
    };
    const handleOffline = () => {
      setNetworkOffline(true);
      setModNotice('Network disconnected — offline browser voice fallback active until connection returns.');
    };
    const handleOnline = () => {
      setNetworkOffline(false);
      setLocalError(null);
      setModNotice('Connection restored — neural voice engine ready.');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [open, stopMicCaptureOnly, stopSpeechPlayback]);

  // Real-time canvas waveform loop + adaptive VAD
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(320, Math.floor(rect.width * dpr));
      const targetH = Math.max(120, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };
    resizeCanvas();

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeCanvas) : null;
    observer?.observe(canvas);

    let timeDomainBuf: Uint8Array<ArrayBuffer> | null = null;
    let floatBuf: Float32Array<ArrayBuffer> | null = null;

    const drawFrame = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const state = hudStateRef.current;
      const analyser = analyserRef.current;
      if (analyser) {
        if (!timeDomainBuf || timeDomainBuf.length !== analyser.frequencyBinCount) {
          timeDomainBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
          floatBuf = new Float32Array(new ArrayBuffer(analyser.frequencyBinCount * 4));
        }
        analyser.getByteTimeDomainData(timeDomainBuf);

        if (state === 'listening' && floatBuf) {
          analyser.getFloatTimeDomainData(floatBuf);
          const vadStep = stepAdaptiveVad(
            vadStateRef.current,
            floatBuf,
            Date.now(),
            voicePreferences?.silenceTimeoutMs ?? 1500
          );
          vadStateRef.current = vadStep.nextState;

          if (
            (voicePreferences?.vadAutoStop ?? true) &&
            vadStep.shouldAutoStop &&
            recorderRef.current &&
            recorderRef.current.state === 'recording'
          ) {
            recorderRef.current.stop();
          }
        }
      }

      phaseRef.current += state === 'speaking' ? 0.14 : state === 'thinking' ? 0.09 : 0.05;
      const barCount = Math.max(24, Math.min(56, Math.floor(canvas.clientWidth / 14)));
      const bars = computeWaveformBars({
        samples: timeDomainBuf,
        barCount,
        state,
        phaseRad: phaseRef.current,
        reducedMotion: prefersReducedMotion,
      });

      // Drive central AI Orb energy from real audio waveform bars (no 60Hz React re-renders)
      if (orbRef.current) {
        const avgEnergy =
          bars.length > 0 ? bars.reduce((acc, v) => acc + v, 0) / bars.length : 0;
        const scaledEnergy =
          state === 'listening' || state === 'speaking'
            ? Math.min(1, Math.max(0.08, avgEnergy * 1.35))
            : state === 'thinking' || state === 'transcribing'
              ? 0.25
              : 0;
        orbRef.current.style.setProperty('--orb-energy', scaledEnergy.toFixed(3));
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const gap = w / (bars.length + 1);
      const barWidth = Math.max(3, Math.min(8, gap * 0.56));
      const radius = barWidth / 2;
      const activeFill =
        state === 'listening'
          ? '#10B981'
          : state === 'speaking'
            ? '#FBBF24'
            : state === 'thinking' || state === 'transcribing'
              ? '#6EE7B7'
              : state === 'error'
                ? '#EF4444'
                : 'rgba(255, 255, 255, 0.24)';

      ctx.fillStyle = activeFill;
      for (let i = 0; i < bars.length; i += 1) {
        const level = bars[i];
        const barH = Math.max(4, level * (h * 0.78));
        const x = gap * (i + 1) - barWidth / 2;
        const y = (h - barH) / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, radius);
        ctx.fill();
      }

      animFrameRef.current = requestAnimationFrame(drawFrame);
    };

    animFrameRef.current = requestAnimationFrame(drawFrame);
    return () => {
      observer?.disconnect();
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [open, voicePreferences?.vadAutoStop, voicePreferences?.silenceTimeoutMs]);

  const handleSelectVoiceMod = useCallback(
    async (mod: VoiceModProfile, keepDrawerOpen = false) => {
      setSelectedModId(mod.id);
      if (!keepDrawerOpen) {
        setModPanelOpen(false);
      }
      setModNotice(`Voice Personality: ${mod.name} (${mod.hindiName}) · ${mod.voice}`);
      getAndroidVoiceBridge()?.setVoiceMod?.(mod.id);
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
        await onRefreshState?.();
      } catch {
        // Local mod selection stays active even on offline toggle
      }
    },
    [onRefreshState]
  );

  const handleTogglePausePlayback = useCallback(() => {
    const audio = playbackAudioRef.current;
    if (audio) {
      if (audio.paused) {
        void audio.play().catch(() => {});
        setIsPaused(false);
      } else {
        audio.pause();
        setIsPaused(true);
      }
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
          setIsPaused(false);
        } else if (window.speechSynthesis.speaking) {
          window.speechSynthesis.pause();
          setIsPaused(true);
        }
      } catch {
        // Ignore speechSynthesis pause errors
      }
    }
  }, []);

  const handlePreviewVoiceMod = useCallback(
    async (mod: VoiceModProfile) => {
      if (previewingModId === mod.id) {
        stopSpeechPlayback();
        setHudState('idle');
        return;
      }

      stopSpeechPlayback();
      const speechToken = ++speechSessionIdRef.current;
      setPreviewingModId(mod.id);
      setIsPaused(false);
      setHudState('speaking');
      setLocalError(null);

      const previewLang: 'english' | 'hindi' | 'hinglish' =
        languageMode === 'hindi'
          ? 'hindi'
          : languageMode === 'english'
            ? 'english'
            : languageMode === 'hinglish'
              ? 'hinglish'
              : mod.preferredLocale === 'hi-IN'
                ? 'hinglish'
                : 'english';
      const sampleText = getVoiceModSampleText(mod.id, previewLang);
      const previewLocale: 'hi-IN' | 'en-IN' | 'en-US' =
        previewLang === 'hindi' || previewLang === 'hinglish'
          ? 'hi-IN'
          : mod.preferredLocale === 'en-US'
            ? 'en-US'
            : 'en-IN';
      const cacheKey = `${mod.id}:${previewLang}`;

      setModNotice(`Previewing ${mod.name} (${mod.voice} · ${mod.voiceGender}) in ${previewLang}...`);

      const playBlob = async (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        playbackObjectUrlRef.current = url;
        const audio = new Audio(url);
        audio.playbackRate = mod.speed;
        playbackAudioRef.current = audio;
        audio.onended = () => {
          if (speechToken !== speechSessionIdRef.current) return;
          stopSpeechPlayback();
          setHudState('idle');
        };
        audio.onerror = () => {
          if (speechToken !== speechSessionIdRef.current) return;
          stopSpeechPlayback();
          setHudState('idle');
        };
        await audio.play();
      };

      const cachedBlob = previewClipCacheRef.current.get(cacheKey);
      if (cachedBlob) {
        try {
          await playBlob(cachedBlob);
          return;
        } catch {
          previewClipCacheRef.current.delete(cacheKey);
        }
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      let cloudFailureReason = 'Cloud TTS unavailable.';
      try {
        const res = await fetch('/api/audio/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: sampleText,
            voiceMod: mod.id,
            voice: mod.voice,
            style: buildEmotionalSpeechStyle(
              mod.id,
              detectVoiceExpressionProfile({
                responseText: sampleText,
                voiceModId: mod.id,
                language: previewLocale === 'hi-IN' ? 'hindi' : previewLocale === 'en-IN' ? 'hinglish' : 'english',
              }).geminiStyle
            ),
            language: previewLocale,
          }),
        });
        const data = (await res.json()) as {
          base64Audio?: string;
          mimeType?: string;
          modelUsed?: string;
          error?: string;
        };
        if (speechToken !== speechSessionIdRef.current || !openRef.current) return;
        if (res.ok && data.base64Audio) {
          const blobAsset = createAudioBlobUrlFromBase64(data.base64Audio, data.mimeType || 'audio/wav');
          if (blobAsset) {
            previewClipCacheRef.current.set(cacheKey, blobAsset.blob);
            URL.revokeObjectURL(blobAsset.objectUrl);
            setModNotice(
              `Playing ${mod.name} (${mod.voice} · ${mod.voiceGender}) via Cloud TTS [${previewLocale}]`
            );
            await playBlob(blobAsset.blob);
            return;
          }
        }
        cloudFailureReason = data.error || cloudFailureReason;
      } catch (err) {
        if (controller.signal.aborted) return;
        cloudFailureReason = err instanceof Error ? err.message : cloudFailureReason;
      }

      if (speechToken !== speechSessionIdRef.current || !openRef.current) return;

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          const osVoices = window.speechSynthesis.getVoices();
          const diversity = inspectBrowserVoiceDiversity(osVoices, previewLocale);
          const utter = new SpeechSynthesisUtterance(sampleText);
          utter.lang = previewLocale;
          utter.rate = mod.speed;
          utter.pitch = mod.pitch;
          const chosen = selectBestSpeechSynthesisVoice(osVoices, previewLocale, mod.id);
          if (chosen) utter.voice = chosen;
          setModNotice(
            `Cloud TTS fallback (${cloudFailureReason}). Browser voice: "${chosen?.name || 'default'}". ${diversity.limitedOsVoices ? diversity.summary : ''}`
          );
          utter.onend = () => {
            if (speechToken !== speechSessionIdRef.current) return;
            setPreviewingModId(null);
            setHudState('idle');
          };
          utter.onerror = () => {
            if (speechToken !== speechSessionIdRef.current) return;
            setPreviewingModId(null);
            setHudState('idle');
          };
          window.speechSynthesis.speak(utter);
          window.setTimeout(() => {
            if (
              speechToken === speechSessionIdRef.current &&
              !window.speechSynthesis.speaking &&
              !window.speechSynthesis.pending
            ) {
              setPreviewingModId(null);
              setHudState('idle');
            }
          }, 900);
          return;
        } catch {
          // Ignore Web Speech errors
        }
      }

      setLocalError(cloudFailureReason);
      if (speechToken === speechSessionIdRef.current) {
        setPreviewingModId(null);
        setHudState('idle');
      }
    },
    [languageMode, previewingModId, stopSpeechPlayback]
  );

  const scheduleHandsFreeResume = useCallback(
    (delayMs = 360) => {
      if (
        !openRef.current ||
        !handsFreeRef.current ||
        mutedRef.current ||
        micPermissionDenied ||
        !permissions.voiceTranscription
      ) {
        setHudState('idle');
        return;
      }
      if (handsFreeTimerRef.current !== null) {
        window.clearTimeout(handsFreeTimerRef.current);
      }
      handsFreeTimerRef.current = window.setTimeout(() => {
        handsFreeTimerRef.current = null;
        if (
          openRef.current &&
          hudStateRef.current !== 'listening' &&
          hudStateRef.current !== 'thinking' &&
          hudStateRef.current !== 'transcribing'
        ) {
          void startListeningRef.current();
        }
      }, delayMs);
    },
    [micPermissionDenied, permissions.voiceTranscription]
  );

  const speakReplyText = useCallback(
    async (text: string, detectedLang?: 'english' | 'hindi' | 'hinglish', modOverride?: VoiceModId) => {
      const effectiveLang =
        detectedLang ?? (languageMode === 'auto' ? 'english' : languageMode);
      const speechChunks = prepareNaturalSpeechChunks(text, effectiveLang, 850, 4);
      if (speechChunks.length === 0 || mutedRef.current || !permissions.textToSpeech) {
        setHudState('idle');
        return;
      }

      const activeMod = getVoiceModProfile(modOverride ?? selectedModId);
      const isSyncedWithServerMod = voicePreferences?.voiceMod === activeMod.id;
      const exprProfile = detectVoiceExpressionProfile({
        userQuery: latestUserMessage?.content,
        responseText: text,
        voiceModId: activeMod.id,
        language: effectiveLang,
      });
      const voicePreset = isSyncedWithServerMod ? (voicePreferences?.voice ?? activeMod.voice) : activeMod.voice;
      const voiceStyle = buildEmotionalSpeechStyle(activeMod.id, exprProfile.geminiStyle);
      const baseSpeed = isSyncedWithServerMod ? (voicePreferences?.speed ?? activeMod.speed) : activeMod.speed;
      const speechSpeed = Math.max(0.85, Math.min(1.25, baseSpeed * exprProfile.rateMultiplier));
      const basePitch = isSyncedWithServerMod ? (voicePreferences?.pitch ?? activeMod.pitch) : activeMod.pitch;
      const speechPitch = Math.max(0.8, Math.min(1.2, basePitch + exprProfile.pitchOffset));
      const speechLocale = getTtsSpeechLocale(languageMode, detectedLang, activeMod.id);

      stopSpeechPlayback();
      const speechToken = ++speechSessionIdRef.current;
      setHudState('speaking');

      const androidBridge = getAndroidVoiceBridge();
      if (androidBridge?.speak) {
        setActiveEngineLabel('Android Native Bridge');
        const joined = speechChunks.join(' ').slice(0, 2400);
        androidBridge.speak(joined, speechLocale, speechSpeed, speechPitch, activeMod.id);
        window.setTimeout(() => {
          if (speechToken === speechSessionIdRef.current && hudStateRef.current === 'speaking') {
            scheduleHandsFreeResume();
          }
        }, Math.max(3000, Math.min(30000, Math.round((joined.length / 13) * 1000 / Math.max(0.75, speechSpeed)))));
        return;
      }

      const playAudioBlobChunk = (blob: Blob) =>
        new Promise<void>((resolve, reject) => {
          const objectUrl = URL.createObjectURL(blob);
          const audio = new Audio(objectUrl);
          playbackObjectUrlRef.current = objectUrl;
          audio.playbackRate = speechSpeed;
          playbackAudioRef.current = audio;

          try {
            const Ctx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (Ctx) {
              const audioCtx =
                audioCtxRef.current && audioCtxRef.current.state !== 'closed'
                  ? audioCtxRef.current
                  : new Ctx();
              audioCtxRef.current = audioCtx;
              if (audioCtx.state === 'suspended') void audioCtx.resume();
              const src = audioCtx.createMediaElementSource(audio);
              const analyser = audioCtx.createAnalyser();
              analyser.fftSize = 256;
              src.connect(analyser);
              analyser.connect(audioCtx.destination);
              playbackMediaSourceRef.current = src;
              analyserRef.current = analyser;
            }
          } catch {
            // Audio playback still works cleanly with synthetic envelope bars
          }

          audio.onended = () => {
            if (playbackMediaSourceRef.current) {
              try {
                playbackMediaSourceRef.current.disconnect();
              } catch {
                // Ignore
              }
              playbackMediaSourceRef.current = null;
            }
            analyserRef.current = null;
            playbackAudioRef.current = null;
            if (playbackObjectUrlRef.current === objectUrl) {
              URL.revokeObjectURL(objectUrl);
              playbackObjectUrlRef.current = null;
            }
            resolve();
          };
          audio.onerror = () => {
            if (playbackObjectUrlRef.current === objectUrl) {
              URL.revokeObjectURL(objectUrl);
              playbackObjectUrlRef.current = null;
            }
            playbackAudioRef.current = null;
            reject(new Error('Audio chunk playback error'));
          };
          void audio.play().catch(reject);
        });

      const fetchChunkAudio = async (
        chunkText: string,
        signal: AbortSignal
      ): Promise<{ blob: Blob; engineLabel: string }> => {
        const clipKey = `${activeMod.id}|${voicePreset}|${speechLocale}|${chunkText}`;
        const cachedEntry = chunkClipCacheRef.current.get(clipKey);
        if (cachedEntry) {
          return cachedEntry;
        }
        const res = await fetch('/api/audio/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            text: chunkText,
            voiceMod: activeMod.id,
            voice: voicePreset,
            style: voiceStyle,
            language: speechLocale,
          }),
        });
        const data = (await res.json()) as {
          base64Audio?: string;
          mimeType?: string;
          modelUsed?: string;
          engineType?: 'gemini_neural_tts' | 'gemini_live_audio';
          error?: string;
        };
        if (!res.ok || !data.base64Audio) {
          throw new Error(data.error || 'Cloud TTS unavailable.');
        }
        const blobAsset = createAudioBlobUrlFromBase64(
          data.base64Audio,
          data.mimeType || 'audio/wav'
        );
        if (!blobAsset) {
          throw new Error('Invalid audio payload.');
        }
        URL.revokeObjectURL(blobAsset.objectUrl);
        const engineLabel =
          data.engineType === 'gemini_live_audio'
            ? `Gemini Live Audio (${data.modelUsed || 'native-audio'})`
            : `Gemini Neural TTS (${data.modelUsed || 'neural-tts'})`;
        if (chunkClipCacheRef.current.size >= 36) {
          const oldest = chunkClipCacheRef.current.keys().next().value;
          if (oldest) chunkClipCacheRef.current.delete(oldest);
        }
        const entry = { blob: blobAsset.blob, engineLabel };
        chunkClipCacheRef.current.set(clipKey, entry);
        return entry;
      };

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      let cloudFailureReason = 'Cloud TTS unavailable.';

      try {
        let nextPromise: Promise<{ blob: Blob; engineLabel: string }> | null =
          fetchChunkAudio(speechChunks[0], controller.signal);

        for (let idx = 0; idx < speechChunks.length; idx += 1) {
          if (!openRef.current || mutedRef.current || speechToken !== speechSessionIdRef.current) {
            return;
          }
          const resolved = await nextPromise!;
          if (!openRef.current || mutedRef.current || speechToken !== speechSessionIdRef.current) {
            return;
          }

          setActiveEngineLabel(resolved.engineLabel);

          // Lookahead prefetch chunk N+1 while chunk N plays
          nextPromise =
            idx + 1 < speechChunks.length
              ? fetchChunkAudio(speechChunks[idx + 1], controller.signal)
              : null;

          await playAudioBlobChunk(resolved.blob);
        }

        if (speechToken === speechSessionIdRef.current) {
          scheduleHandsFreeResume();
        }
        return;
      } catch (err) {
        if (controller.signal.aborted || speechToken !== speechSessionIdRef.current) {
          return;
        }
        cloudFailureReason = err instanceof Error ? err.message : cloudFailureReason;
      }

      if (!openRef.current || mutedRef.current || speechToken !== speechSessionIdRef.current) {
        return;
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const osVoices = window.speechSynthesis.getVoices();
          const diversity = inspectBrowserVoiceDiversity(osVoices, speechLocale);
          const chosenVoice = selectBestSpeechSynthesisVoice(osVoices, speechLocale, activeMod.id);
          setActiveEngineLabel(`OS Browser Fallback (${chosenVoice?.name || 'default'})`);
          setModNotice(
            `Cloud Neural TTS unavailable (${cloudFailureReason}). Using OS Browser Fallback "${chosenVoice?.name || 'default'}". ${diversity.limitedOsVoices ? diversity.summary : ''}`
          );

          for (const chunkText of speechChunks) {
            if (!openRef.current || mutedRef.current || speechToken !== speechSessionIdRef.current) {
              return;
            }
            await new Promise<void>((resolve) => {
              const utter = new SpeechSynthesisUtterance(chunkText);
              utter.lang = speechLocale;
              utter.rate = speechSpeed;
              utter.pitch = speechPitch;
              if (chosenVoice) utter.voice = chosenVoice;
              utter.onend = () => resolve();
              utter.onerror = () => resolve();
              window.speechSynthesis.speak(utter);
              window.setTimeout(() => {
                if (
                  speechToken === speechSessionIdRef.current &&
                  !window.speechSynthesis.speaking &&
                  !window.speechSynthesis.pending
                ) {
                  resolve();
                }
              }, Math.max(2500, Math.min(18000, chunkText.length * 95)));
            });
          }

          if (speechToken === speechSessionIdRef.current) {
            scheduleHandsFreeResume();
          }
          return;
        } catch {
          // Speech synthesis unavailable in headless sandbox
        }
      }

      if (speechToken === speechSessionIdRef.current) {
        setHudState('idle');
      }
    },
    [
      permissions.textToSpeech,
      selectedModId,
      voicePreferences?.voiceMod,
      voicePreferences?.voice,
      voicePreferences?.style,
      voicePreferences?.speed,
      voicePreferences?.pitch,
      languageMode,
      latestUserMessage?.content,
      stopSpeechPlayback,
      scheduleHandsFreeResume,
    ]
  );

  const submitVoiceTurn = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) {
        setHudState('idle');
        return;
      }
      // Immediate barge-in: stop active speech before submitting a new voice/text turn
      stopSpeechPlayback();
      const now = Date.now();
      if (
        lastSubmittedRef.current.text.toLowerCase() === cleaned.toLowerCase() &&
        now - lastSubmittedRef.current.atMs < 2500
      ) {
        return;
      }
      lastSubmittedRef.current = { text: cleaned, atMs: now };
      emptySilenceLoopsRef.current = 0;

      const modSwitch = detectVoiceModSwitchCommand(cleaned);
      if (modSwitch.matched && modSwitch.voiceMod) {
        setLiveTranscript(cleaned);
        setLocalError(null);
        setSilenceNotice(null);
        await handleSelectVoiceMod(modSwitch.voiceMod);
        await speakReplyText(
          `Voice Mode switched to ${modSwitch.voiceMod.name}.`,
          languageMode === 'auto' ? undefined : languageMode,
          modSwitch.voiceMod.id
        );
        return;
      }

      setLiveTranscript(cleaned);
      setLocalError(null);
      setSilenceNotice(null);
      awaitingTurnReplyRef.current = true;
      setHudState('thinking');
      try {
        await onSendMessage({
          message: cleaned,
          attachments: [],
          isVoiceTurn: true,
          voiceMod: selectedModId,
        });
      } catch (err) {
        awaitingTurnReplyRef.current = false;
        setLocalError(err instanceof Error ? err.message : 'Unable to send message');
        setHudState('error');
      }
    },
    [onSendMessage, selectedModId, handleSelectVoiceMod, speakReplyText, languageMode]
  );

  useEffect(() => {
    if (!open) return;
    const onNativeResult = (ev: Event) => {
      const detail = (ev as CustomEvent<{ transcript?: string }>).detail;
      if (detail?.transcript?.trim()) {
        void submitVoiceTurn(detail.transcript);
      }
    };
    window.addEventListener('omegax-android-voice-result', onNativeResult);
    return () => window.removeEventListener('omegax-android-voice-result', onNativeResult);
  }, [open, submitVoiceTurn]);

  // When a new assistant reply arrives for an active voice turn, speak it automatically
  useEffect(() => {
    if (!open || isLoading) return;
    if (!latestAssistantMessage || latestAssistantMessage.id === lastSpokenMessageIdRef.current) {
      if (hudStateRef.current === 'thinking') {
        setHudState('idle');
      }
      return;
    }

    lastSpokenMessageIdRef.current = latestAssistantMessage.id;
    if (awaitingTurnReplyRef.current) {
      awaitingTurnReplyRef.current = false;
      void speakReplyText(
        latestAssistantMessage.content,
        latestAssistantMessage.language?.language
      );
    }
  }, [open, isLoading, latestAssistantMessage, speakReplyText]);

  const handleCaptureOutcome = useCallback(
    async (params: {
      speechRecognitionText: string;
      serverTranscript: string;
      serverError?: string | null;
      speechRecognitionError?: ClassifiedVoiceError | null;
      hasHeardSpeech: boolean;
      allowRetryResume: boolean;
    }) => {
      const outcome = resolveVoiceCaptureOutcome({
        speechRecognitionText: params.speechRecognitionText,
        serverTranscript: params.serverTranscript,
        serverError: params.serverError,
        speechRecognitionError: params.speechRecognitionError,
        hasHeardSpeech: params.hasHeardSpeech,
        isHandsFree: handsFreeRef.current && params.allowRetryResume,
      });

      if (outcome.action === 'submit') {
        await submitVoiceTurn(outcome.transcript);
        return;
      }

      if (outcome.action === 'silence') {
        setLocalError(null);
        setSilenceNotice(outcome.message);
        setHudState('idle');
        if (outcome.autoResume && emptySilenceLoopsRef.current < 2) {
          emptySilenceLoopsRef.current += 1;
          scheduleHandsFreeResume(520);
        }
        return;
      }

      if (outcome.permissionDenied) {
        setMicPermissionDenied(true);
      }
      setSilenceNotice(null);
      setLocalError(outcome.message);
      setHudState('error');
    },
    [scheduleHandsFreeResume, submitVoiceTurn]
  );

  const startListening = useCallback(
    async (forceFallbackStrategy?: VoiceCaptureStrategy) => {
      if (!permissions.voiceTranscription) {
        setLocalError('Voice transcription is disabled in Settings.');
        setHudState('error');
        return;
      }
      if (isLoading || isStartingRef.current) return;

      isStartingRef.current = true;
      const sessionToken = ++captureSessionIdRef.current;

      try {
        if (handsFreeTimerRef.current !== null) {
          window.clearTimeout(handsFreeTimerRef.current);
          handsFreeTimerRef.current = null;
        }
        stopSpeechPlayback();
        stopMicCaptureOnly(true);
        setLocalError(null);
        setSilenceNotice(null);
        setLiveTranscript('');
        recognitionTranscriptRef.current = '';
        recognitionErrorRef.current = null;
        recognitionEndedRef.current = false;
        recognitionEndWaiterRef.current = null;
        manualStopRef.current = false;
        vadStateRef.current = createAdaptiveVadState();

        const win = window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
          webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
        };
        const RecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
        const { isAndroid, isMobile } = isAndroidOrMobileUserAgent(
          typeof navigator !== 'undefined' ? navigator.userAgent : ''
        );

        const strategy =
          forceFallbackStrategy ??
          selectVoiceCaptureStrategy({
            hasMediaDevices: Boolean(navigator.mediaDevices),
            hasMediaRecorder: typeof MediaRecorder !== 'undefined',
            hasSpeechRecognition: Boolean(RecognitionCtor),
            isAndroid,
            isMobile,
          });
        activeStrategyRef.current = strategy;

        if (strategy === 'text_only') {
          setLocalError(
            'Voice capture is unavailable in this browser. Type your message below to continue.'
          );
          setHudState('error');
          return;
        }

        const locale = getSpeechRecognitionLocale(
          languageMode,
          latestUserMessage?.language?.language,
          selectedModId
        );

        const androidBridge = getAndroidVoiceBridge();
        if (androidBridge?.startListening) {
          androidBridge.startListening(locale);
          setMicPermissionDenied(false);
          setHudState('listening');
          return;
        }

        // Mobile / Android Chrome path: single SpeechRecognition owner avoids OS mic contention
        if (strategy === 'speech_recognition_primary' && RecognitionCtor) {
          try {
            const rec = new RecognitionCtor();
            rec.lang = locale;
            rec.continuous = !isAndroid;
            rec.interimResults = true;
            rec.maxAlternatives = 1;

            let heardSpeechInRec = false;

            rec.onresult = (ev) => {
              if (sessionToken !== captureSessionIdRef.current) return;
              const assembled = assembleSpeechRecognitionTranscript(ev.results, isAndroid);
              if (assembled.combined) {
                heardSpeechInRec = true;
                vadStateRef.current.hasHeardSpeech = true;
                vadStateRef.current.lastSpeechAtMs = Date.now();
                recognitionTranscriptRef.current = assembled.combined;
                setLiveTranscript(assembled.combined);
                setSilenceNotice(null);

                clearRecognitionIdleTimer();
                if (!isAndroid && (voicePreferences?.vadAutoStop ?? true)) {
                  const timeoutMs = voicePreferences?.silenceTimeoutMs ?? 1500;
                  recognitionIdleTimerRef.current = window.setTimeout(() => {
                    if (
                      sessionToken === captureSessionIdRef.current &&
                      recognitionRef.current === rec
                    ) {
                      try {
                        rec.stop();
                      } catch {
                        // Ignore
                      }
                    }
                  }, timeoutMs);
                }
              }
            };

            rec.onerror = (ev) => {
              if (sessionToken !== captureSessionIdRef.current) return;
              const classified = classifySpeechRecognitionError(ev.error);
              recognitionErrorRef.current = classified;
              if (classified.permissionDenied) {
                setMicPermissionDenied(true);
              }
              // Auto-fallback to MediaRecorder if SpeechRecognition network/language error happens before speech
              if (
                (ev.error === 'network' || ev.error === 'language-not-supported') &&
                !recognitionTranscriptRef.current.trim() &&
                Boolean(navigator.mediaDevices) &&
                typeof MediaRecorder !== 'undefined'
              ) {
                stopMicCaptureOnly(true);
                void startListeningRef.current('media_recorder_only');
              }
            };

            rec.onend = () => {
              if (sessionToken !== captureSessionIdRef.current) return;
              clearRecognitionIdleTimer();
              recognitionRef.current = null;
              recognitionEndedRef.current = true;

              const capturedText = recognitionTranscriptRef.current.trim();
              const recErr = recognitionErrorRef.current;
              const wasManualCancel = manualStopRef.current && !capturedText;

              if (wasManualCancel) {
                setHudState('idle');
                return;
              }

              void handleCaptureOutcome({
                speechRecognitionText: capturedText,
                serverTranscript: '',
                speechRecognitionError: recErr,
                hasHeardSpeech: heardSpeechInRec || vadStateRef.current.hasHeardSpeech,
                allowRetryResume: !manualStopRef.current,
              });
            };

            recognitionRef.current = rec;
            rec.start();
            setMicPermissionDenied(false);
            setHudState('listening');
            return;
          } catch (recStartErr) {
            if (Boolean(navigator.mediaDevices) && typeof MediaRecorder !== 'undefined') {
              activeStrategyRef.current = 'media_recorder_only';
            } else {
              const classified = classifyMicrophoneError(
                recStartErr,
                typeof window !== 'undefined' ? window.isSecureContext : true
              );
              setLocalError(classified.message);
              if (classified.permissionDenied) setMicPermissionDenied(true);
              setHudState('error');
              return;
            }
          }
        }

        // Desktop Hybrid / MediaRecorder path
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (sessionToken !== captureSessionIdRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setMicPermissionDenied(false);

        try {
          const Ctx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (Ctx) {
            const audioCtx =
              audioCtxRef.current && audioCtxRef.current.state !== 'closed'
                ? audioCtxRef.current
                : new Ctx();
            audioCtxRef.current = audioCtx;
            if (audioCtx.state === 'suspended') await audioCtx.resume();
            const source = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            analyserRef.current = analyser;
          }
        } catch {
          // Canvas falls back to reactive animated waves cleanly
        }

        if (activeStrategyRef.current === 'hybrid' && RecognitionCtor) {
          try {
            const rec = new RecognitionCtor();
            rec.lang = locale;
            rec.continuous = true;
            rec.interimResults = true;
            rec.maxAlternatives = 1;

            rec.onresult = (ev) => {
              if (sessionToken !== captureSessionIdRef.current) return;
              const assembled = assembleSpeechRecognitionTranscript(ev.results, isAndroid);
              if (assembled.combined) {
                vadStateRef.current.hasHeardSpeech = true;
                vadStateRef.current.lastSpeechAtMs = Date.now();
                recognitionTranscriptRef.current = assembled.combined;
                setLiveTranscript(assembled.combined);
                setSilenceNotice(null);
              }
            };
            rec.onerror = (ev) => {
              if (sessionToken !== captureSessionIdRef.current) return;
              recognitionErrorRef.current = classifySpeechRecognitionError(ev.error);
            };
            rec.onend = () => {
              recognitionEndedRef.current = true;
              recognitionEndWaiterRef.current?.();
              recognitionEndWaiterRef.current = null;
            };
            rec.start();
            recognitionRef.current = rec;
          } catch {
            // Audio upload transcription remains available
          }
        }

        const recorder = new MediaRecorder(stream);
        recorderRef.current = recorder;
        audioChunksRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };

        recorder.onstop = async () => {
          if (sessionToken !== captureSessionIdRef.current) return;

          // Flush SpeechRecognition gracefully BEFORE abandoning it so last phrase isn't dropped
          const activeRec = recognitionRef.current;
          if (activeRec) {
            recognitionRef.current = null;
            if (!recognitionEndedRef.current) {
              await new Promise<void>((resolve) => {
                const timer = window.setTimeout(() => {
                  recognitionEndWaiterRef.current = null;
                  resolve();
                }, 420);
                recognitionEndWaiterRef.current = () => {
                  window.clearTimeout(timer);
                  resolve();
                };
                try {
                  activeRec.stop();
                } catch {
                  window.clearTimeout(timer);
                  resolve();
                }
              });
            }
          }

          if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
          }
          analyserRef.current = null;
          recorderRef.current = null;

          if (sessionToken !== captureSessionIdRef.current) return;

          const blob = new Blob(audioChunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          const liveRecText = recognitionTranscriptRef.current.trim();
          const heardSpeech = vadStateRef.current.hasHeardSpeech || Boolean(liveRecText);

          // If empty tap/cancel with no audio and no speech, handle smoothly without scaring the user
          if (blob.size < 350 && !liveRecText) {
            await handleCaptureOutcome({
              speechRecognitionText: '',
              serverTranscript: '',
              speechRecognitionError: recognitionErrorRef.current,
              hasHeardSpeech: heardSpeech,
              allowRetryResume: !manualStopRef.current,
            });
            return;
          }

          setHudState('transcribing');

          let serverTranscript = '';
          let serverError: string | null = null;
          const shouldCallServerTranscribe = !liveRecText && blob.size >= 400;

          if (shouldCallServerTranscribe) {
            try {
              const base64Data = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onload = () => {
                  const str = String(reader.result ?? '');
                  resolve(str.includes(',') ? str.split(',')[1] : str);
                };
                reader.readAsDataURL(blob);
              });
              const cleanMimeType =
                (blob.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
              const res = await fetch('/api/audio/transcribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  base64Data,
                  mimeType: cleanMimeType,
                  languageHint: languageMode,
                }),
              });
              const data = (await res.json()) as { transcript?: string; error?: string };
              if (!res.ok) {
                serverError = data.error || `Server transcription error (${res.status}).`;
              } else if (data.transcript?.trim()) {
                serverTranscript = data.transcript.trim();
              }
            } catch (err) {
              serverError =
                err instanceof Error
                  ? `Network error during transcription: ${err.message}`
                  : 'Network error during transcription.';
            }
          }

          if (sessionToken !== captureSessionIdRef.current) return;

          await handleCaptureOutcome({
            speechRecognitionText: liveRecText,
            serverTranscript,
            serverError,
            speechRecognitionError: recognitionErrorRef.current,
            hasHeardSpeech: heardSpeech,
            allowRetryResume: !manualStopRef.current,
          });
        };

        recorder.start(250);
        setHudState('listening');
      } catch (err) {
        if (sessionToken !== captureSessionIdRef.current) return;
        const classified = classifyMicrophoneError(
          err,
          typeof window !== 'undefined' ? window.isSecureContext : true
        );
        if (classified.permissionDenied) {
          setMicPermissionDenied(true);
        }
        setLocalError(classified.message);
        setHudState('error');
      } finally {
        isStartingRef.current = false;
      }
    },
    [
      permissions.voiceTranscription,
      isLoading,
      languageMode,
      selectedModId,
      latestUserMessage?.language?.language,
      voicePreferences?.vadAutoStop,
      voicePreferences?.silenceTimeoutMs,
      stopSpeechPlayback,
      stopMicCaptureOnly,
      clearRecognitionIdleTimer,
      handleCaptureOutcome,
    ]
  );

  startListeningRef.current = startListening;

  const handleLanguageChange = (nextMode: VoiceHudLanguageMode) => {
    setLanguageMode(nextMode);
    if (hudStateRef.current === 'listening') {
      captureSessionIdRef.current += 1;
      stopMicCaptureOnly(true);
      setHudState('idle');
      window.setTimeout(() => {
        if (openRef.current) {
          void startListeningRef.current();
        }
      }, 120);
    }
  };

  const handleStopListeningAndSend = () => {
    manualStopRef.current = true;
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
      return;
    }
    if (recognitionRef.current) {
      const captured = recognitionTranscriptRef.current.trim();
      try {
        recognitionRef.current.stop();
      } catch {
        // If browser SpeechRecognition already ended or fails stop(), resolve manually
        stopMicCaptureOnly(true);
        if (captured) {
          void submitVoiceTurn(captured);
        } else {
          setHudState('idle');
        }
      }
      return;
    }
    stopMicCaptureOnly(true);
    setHudState('idle');
  };

  const handleQuickTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTextInput.trim() || isLoading) return;
    const msg = quickTextInput.trim();
    setQuickTextInput('');
    await submitVoiceTurn(msg);
  };

  if (!open) return null;

  const stateCopy = getVoiceHudStateCopy(hudState, languageMode);
  const effectiveError = error || localError;
  const activeMapsLinks = (latestAssistantMessage?.externalLinks ?? []).filter((l) =>
    /^https?:\/\//i.test(l.url)
  );
  const activeWebSources = (latestAssistantMessage?.sources ?? []).filter((s) =>
    /^https?:\/\//i.test(s.url)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="OMEGAX Voice Intelligence Mode"
      data-testid="voice-conversation-hud"
      data-hud-state={hudState}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#040706] text-[#F4F7F5]"
    >
      <GlassBackdrop variant="voice" />

      {/* Clean Frosted Glass Top Bar */}
      <header className="pt-safe relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] bg-[#060C0A]/65 px-3.5 py-3 backdrop-blur-xl sm:gap-3 sm:px-6">
        <div className="min-w-0">
          <div className="font-display text-sm font-semibold text-white whitespace-nowrap">
            Voice Intelligence
          </div>
          <div className="max-w-[180px] truncate text-xs text-emerald-100/60 sm:max-w-[300px]">
            {session.title}
          </div>
        </div>

        {/* Multilingual Selector */}
        <div
          role="group"
          aria-label="Voice recognition language"
          className="flex max-w-full items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.04] p-1 backdrop-blur-md"
        >
          {LANGUAGE_MODES.map((item) => {
            const active = languageMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleLanguageChange(item.id)}
                className={`min-h-[34px] rounded-lg px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-2.5 ${
                  active
                    ? 'bg-emerald-500/85 text-white shadow-sm'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Voice Mod Toggle, Hands-Free & Close Controls */}
        <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            data-testid="voice-mod-toggle-btn"
            aria-expanded={modPanelOpen}
            onClick={() => setModPanelOpen((prev) => !prev)}
            className={`inline-flex min-h-[38px] max-w-[165px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors sm:min-h-[40px] sm:max-w-none sm:px-3 ${
              modPanelOpen
                ? 'border-amber-400/45 bg-amber-500/20 text-amber-100'
                : 'border-white/[0.12] bg-white/[0.06] text-white/85 hover:border-emerald-400/35 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
            <span className="truncate">{selectedModProfile.name}</span>
          </button>

          <button
            type="button"
            aria-pressed={handsFree}
            onClick={() => setHandsFree((prev) => !prev)}
            className={`min-h-[38px] rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:min-h-[40px] sm:px-3 ${
              handsFree
                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                : 'border-white/[0.1] bg-white/[0.05] text-white/65 hover:text-white'
            }`}
          >
            {handsFree ? 'Hands-Free On' : 'Hands-Free Off'}
          </button>

          <button
            type="button"
            onClick={() => {
              cleanupAllAudio();
              onClose();
            }}
            aria-label="Close voice conversation"
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-white/85 hover:border-emerald-400/35 hover:bg-white/[0.12] hover:text-white transition-colors whitespace-nowrap shrink-0 sm:min-h-[40px] sm:min-w-[40px] sm:px-3"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </header>

      {/* Center Stage: Large Animated AI Orb + Live Waveform + Captions */}
      <main className="relative z-10 flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
        <div className="my-auto flex w-full max-w-3xl flex-col items-center gap-5">
          {/* Expandable 10 Distinct Voice Modes Drawer */}
          {modPanelOpen && (
            <section
              aria-label="10 Voice Modes"
              data-testid="voice-mod-grid"
              className="glass-panel animate-screen-enter w-full rounded-3xl p-4 sm:p-5"
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-sm font-semibold text-white">
                    10 Voice Personalities (अलग-अलग 10 वॉइस मोड)
                  </h3>
                  <p className="mt-0.5 text-xs text-white/60">
                    Each profile uses its own distinct voice character. Click Preview to audition or click any card to activate.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModPanelOpen(false)}
                  aria-label="Close voice modes panel"
                  className="shrink-0 rounded-lg p-1.5 text-white/60 hover:bg-white/[0.08] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid max-h-[46vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {VOICE_MODS.map((mod) => {
                  const active = selectedModId === mod.id;
                  const isPreviewing = previewingModId === mod.id;
                  return (
                    <div
                      key={mod.id}
                      data-testid={`voice-mod-card-${mod.id}`}
                      className={`flex items-start justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition-all ${
                        active
                          ? 'border-emerald-400/55 bg-emerald-500/20 text-white shadow-[0_8px_22px_-10px_rgba(16,185,129,0.7)]'
                          : 'border-white/[0.09] bg-white/[0.04] text-white/80 hover:border-emerald-400/35 hover:bg-white/[0.08]'
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => void handleSelectVoiceMod(mod)}
                        className="flex min-w-0 flex-1 flex-col text-left focus-visible:outline-none"
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-xs font-semibold text-white">{mod.name}</span>
                          <span className="font-mono text-[10px] text-emerald-300">
                            {mod.voice} · {mod.voiceGender} · {mod.speed}x
                          </span>
                        </div>
                        <span className="text-[11px] text-amber-200/90">{mod.hindiName}</span>
                        <span className="mt-1 line-clamp-1 text-[11px] text-white/60">{mod.tagline}</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`voice-preview-btn-${mod.id}`}
                        onClick={() => void handlePreviewVoiceMod(mod)}
                        aria-label={`${isPreviewing ? 'Stop preview' : 'Preview'} ${mod.name}`}
                        className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          isPreviewing
                            ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                            : 'border-white/[0.12] bg-white/[0.06] text-white/85 hover:border-emerald-400/45 hover:text-white'
                        }`}
                      >
                        {isPreviewing ? (
                          <>
                            <Square className="h-3 w-3 fill-current text-amber-300" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3 w-3 text-emerald-300" />
                            <span>Preview</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Central Glowing AI Orb & Real Voice State */}
          <div className="glass-panel animate-screen-enter flex w-full flex-col items-center rounded-[2rem] px-5 py-7 sm:px-8 sm:py-9">
            <div className="mb-4 flex w-full flex-wrap items-center justify-between gap-2 text-xs text-white/55">
              <span>
                {androidVoiceAvailable ? 'Android Speech + TTS Bridge' : activeEngineLabel} ·{' '}
                <span className="text-amber-200/90">
                  {selectedModProfile.name} ({selectedModProfile.hindiName})
                </span>
              </span>
              <span className="font-mono tabular-nums text-emerald-200">
                {networkOffline
                  ? 'Offline Fallback'
                  : hudState === 'listening'
                    ? 'Listening'
                    : hudState === 'speaking'
                      ? 'Speaking'
                      : hudState === 'thinking'
                        ? 'Processing'
                        : hudState === 'transcribing'
                          ? 'Transcribing'
                          : hudState === 'error'
                            ? 'Attention Needed'
                            : 'Standby'}
              </span>
            </div>

            {modNotice && (
              <div
                role="status"
                className="mb-2 w-full rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-center text-xs text-emerald-100"
              >
                {modNotice}
              </div>
            )}

            <div className="my-4 sm:my-6">
              <AiOrb state={hudState} size="lg" orbRef={orbRef} />
            </div>

            <div className="mt-3 text-center">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-white [text-wrap:balance] sm:text-3xl">
                {stateCopy.headline}
              </h2>
              <p className="mt-1.5 text-sm text-white/65">{stateCopy.subline}</p>
            </div>

            {/* Compact Real-Time Audio Waveform Strip */}
            <canvas
              ref={canvasRef}
              data-testid="voice-hud-waveform"
              aria-label="Real-time voice audio waveform"
              className="mt-5 h-16 w-full rounded-2xl border border-white/[0.08] bg-black/35 sm:h-20"
            />
          </div>

          {/* Live Conversation Transcription */}
          <div className="w-full space-y-3">
            {(liveTranscript || latestUserMessage) && (
              <div className="glass-card rounded-2xl px-4 py-3">
                <div className="text-xs font-medium text-emerald-200/80">You</div>
                <p className="mt-1 text-sm leading-relaxed text-white">
                  {liveTranscript || latestUserMessage?.content}
                </p>
              </div>
            )}

            {latestAssistantMessage && (
              <div className="glass-card rounded-2xl px-4 py-3.5">
                <div className="flex items-center justify-between text-xs text-white/60">
                  <span className="font-semibold text-amber-300">OMEGAX</span>
                  <button
                    type="button"
                    onClick={() =>
                      void speakReplyText(
                        latestAssistantMessage.content,
                        latestAssistantMessage.language?.language
                      )
                    }
                    aria-label="Replay last reply"
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-white/70 hover:bg-white/[0.08] hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Replay</span>
                  </button>
                </div>
                <p className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-white/90">
                  {stripMarkdownForSpeech(latestAssistantMessage.content)}
                </p>

                {(activeMapsLinks.length > 0 || activeWebSources.length > 0) && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-white/[0.08] pt-2.5">
                    {activeMapsLinks.slice(0, 3).map((link, idx) => (
                      <a
                        key={`${link.url}-${idx}`}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-xs text-emerald-300 hover:border-emerald-400/40 hover:text-emerald-200"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span className="max-w-[200px] truncate">{link.label}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                    {activeWebSources.slice(0, 3).map((src, idx) => (
                      <a
                        key={`${src.url}-src-${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-xs text-white/75 hover:border-emerald-400/40 hover:text-white"
                      >
                        <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                        <span className="max-w-[200px] truncate">{src.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {silenceNotice && !effectiveError && (
              <div
                role="status"
                className="glass-card flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs text-white/75"
              >
                <span>{silenceNotice}</span>
                <button
                  type="button"
                  onClick={() => setSilenceNotice(null)}
                  aria-label="Dismiss notice"
                  className="shrink-0 rounded p-0.5 text-white/50 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {effectiveError && (
              <div
                role="alert"
                className="flex items-start justify-between gap-3 rounded-2xl border border-red-400/30 bg-red-950/40 px-4 py-3 text-sm text-red-100 backdrop-blur-md"
              >
                <span>{effectiveError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalError(null);
                    setHudState('idle');
                  }}
                  aria-label="Dismiss voice notice"
                  className="shrink-0 rounded p-0.5 text-red-200 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Bottom Interactive Glass Dock */}
      <footer className="pb-safe relative z-10 shrink-0 border-t border-white/[0.08] bg-[#060C0A]/70 px-4 py-4 backdrop-blur-xl sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
          {/* Primary Voice & Mute Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setMuted((prev) => {
                  const next = !prev;
                  if (next) {
                    stopSpeechPlayback();
                    if (hudStateRef.current === 'speaking') setHudState('idle');
                  }
                  return next;
                });
              }}
              aria-pressed={muted}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-white/[0.12] bg-white/[0.06] px-4 py-2 text-xs font-medium text-white/85 hover:border-emerald-400/35 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-emerald-300" />
              )}
              <span>{muted ? 'Unmute Audio' : 'Audio On'}</span>
            </button>

            {hudState === 'listening' ? (
              <button
                type="button"
                onClick={handleStopListeningAndSend}
                className="inline-flex min-h-[48px] items-center gap-2.5 rounded-2xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-red-500 transition-all active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                <MicOff className="h-4 w-4" />
                <span>Stop &amp; Send</span>
              </button>
            ) : hudState === 'thinking' || isLoading ? (
              <button
                type="button"
                onClick={() => {
                  awaitingTurnReplyRef.current = false;
                  setHudState('idle');
                  void onCancelGeneration();
                }}
                className="inline-flex min-h-[48px] items-center gap-2.5 rounded-2xl border border-white/[0.14] bg-white/[0.08] px-6 py-2.5 text-sm font-semibold text-white hover:bg-white/[0.14] transition-all whitespace-nowrap shrink-0"
              >
                <Loader2 className="h-4 w-4 animate-spin text-emerald-300" />
                <span>Cancel Turn</span>
              </button>
            ) : hudState === 'speaking' ? (
              <>
                <button
                  type="button"
                  onClick={handleTogglePausePlayback}
                  data-testid="voice-hud-pause-btn"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border border-white/[0.14] bg-white/[0.08] px-5 py-2.5 text-sm font-semibold text-white hover:border-emerald-400/40 hover:bg-white/[0.14] transition-all whitespace-nowrap shrink-0"
                >
                  {isPaused ? (
                    <>
                      <Play className="h-4 w-4 text-emerald-300" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-4 w-4 text-amber-300" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopSpeechPlayback();
                    setHudState('idle');
                  }}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-5 py-2.5 text-sm font-semibold text-amber-100 hover:bg-amber-500/25 transition-all whitespace-nowrap shrink-0"
                >
                  <Square className="h-3.5 w-3.5 fill-current text-amber-300" />
                  <span>Stop</span>
                </button>
                <button
                  type="button"
                  onClick={() => void startListening()}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(16,185,129,0.65)] hover:from-emerald-400 hover:to-emerald-500 transition-all whitespace-nowrap shrink-0"
                >
                  <Mic className="h-4 w-4" />
                  <span>Interrupt &amp; Speak</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void startListening()}
                className="inline-flex min-h-[48px] items-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 via-emerald-600 to-amber-500/85 px-6 py-2.5 text-sm font-semibold text-white shadow-[0_10px_28px_-8px_rgba(16,185,129,0.65)] hover:brightness-110 transition-all active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                <Mic className="h-4 w-4" />
                <span>Start Listening</span>
              </button>
            )}
          </div>

          {/* Text Turn Fallback for Mic-Free or Noisy Environments */}
          <form onSubmit={handleQuickTextSubmit} className="flex items-center gap-2">
            <label htmlFor="voice-hud-fallback-input" className="sr-only">
              Type a voice turn
            </label>
            <input
              id="voice-hud-fallback-input"
              type="text"
              value={quickTextInput}
              onChange={(e) => setQuickTextInput(e.target.value)}
              placeholder="Or type a quick turn in English, हिंदी, or Hinglish..."
              className="min-h-[44px] min-w-0 flex-1 rounded-2xl border border-white/[0.12] bg-white/[0.05] px-3.5 py-2 text-sm text-white placeholder:text-white/40 focus:border-emerald-400/50 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!quickTextInput.trim() || isLoading}
              aria-label="Send voice turn"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-white/[0.12] bg-white/[0.08] px-4 py-2 text-xs font-medium text-white hover:border-emerald-400/40 hover:bg-white/[0.14] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send Turn</span>
            </button>
          </form>
        </div>
      </footer>
    </div>
  );
}
