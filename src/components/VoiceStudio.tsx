import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  Globe,
  MapPin,
  Mic,
  MicOff,
  Pause,
  Play,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PermissionSettings,
  VoiceHistoryEntry,
  VoiceModId,
  VoicePreferences,
  VoicePreset,
} from '../engine/types';
import { DEFAULT_VOICE_PREFERENCES, estimateAudioActivityRms } from '../engine/voiceEngine';
import { collectLiveClientContext } from '../engine/liveContext';
import {
  classifyMicrophoneError,
  createAudioBlobUrlFromBase64,
  getAndroidVoiceBridge,
  getTtsSpeechLocale,
  inspectBrowserVoiceDiversity,
  prepareConciseSpeechText,
  selectBestSpeechSynthesisVoice,
} from '../engine/voiceHud';
import {
  VOICE_MODS,
  VoiceModProfile,
  buildEmotionalSpeechStyle,
  getVoiceModByVoicePreset,
  getVoiceModProfile,
  getVoiceModSampleText,
} from '../engine/voiceNlpEngine';
import { detectVoiceExpressionProfile } from '../engine/voiceSpeechFormatter';
import { MarkdownRenderer } from './MarkdownRenderer';

interface VoiceStudioProps {
  permissions: PermissionSettings;
  voiceHistory: VoiceHistoryEntry[];
  voicePreferences?: VoicePreferences;
  onNavigateTab: (tab: string) => void;
  onNewConversation: () => Promise<void>;
  onRefreshState: () => Promise<void>;
}

const VOICES: Array<{ id: VoicePreset; label: string }> = VOICE_MODS.map((mod) => ({
  id: mod.voice,
  label: `${mod.voice} · ${mod.name}`,
}));

export function VoiceStudio({
  permissions,
  voiceHistory,
  voicePreferences,
  onNavigateTab,
  onNewConversation,
  onRefreshState,
}: VoiceStudioProps) {
  const initialPrefs = voicePreferences ?? DEFAULT_VOICE_PREFERENCES;
  const [voiceMod, setVoiceMod] = useState<VoiceModId>(initialPrefs.voiceMod ?? 'natural_assistant');
  const [voice, setVoice] = useState<VoicePreset>(initialPrefs.voice);
  const [style, setStyle] = useState(initialPrefs.style);
  const [speed, setSpeed] = useState(initialPrefs.speed);
  const [pitch, setPitch] = useState(initialPrefs.pitch ?? 1.0);
  const [speakReply, setSpeakReply] = useState(true);
  const [continuousMode, setContinuousMode] = useState(initialPrefs.continuousMode);
  const [vadAutoStop, setVadAutoStop] = useState(initialPrefs.vadAutoStop);
  const [saveTranscriptHistory, setSaveTranscriptHistory] = useState(initialPrefs.saveTranscriptHistory);
  const [retentionDays, setRetentionDays] = useState(initialPrefs.retentionDays);

  const androidBridgeAvailable = Boolean(getAndroidVoiceBridge());

  const [recording, setRecording] = useState(false);
  const [liveRmsDb, setLiveRmsDb] = useState<number | null>(null);
  const [speechDetected, setSpeechDetected] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [previewingModId, setPreviewingModId] = useState<VoiceModId | null>(null);
  const [previewLang, setPreviewLang] = useState<'hinglish' | 'hindi' | 'english'>('hinglish');
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [manualTranscript, setManualTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingReminder, setPendingReminder] = useState<{
    originalText: string;
    reminderDetail: string;
  } | null>(null);
  const [reminderSavedNotice, setReminderSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!voicePreferences) return;
    setVoiceMod(voicePreferences.voiceMod ?? 'natural_assistant');
    setVoice(voicePreferences.voice);
    setStyle(voicePreferences.style);
    setSpeed(voicePreferences.speed);
    setPitch(voicePreferences.pitch ?? 1.0);
    setContinuousMode(voicePreferences.continuousMode);
    setVadAutoStop(voicePreferences.vadAutoStop);
    setSaveTranscriptHistory(voicePreferences.saveTranscriptHistory);
    setRetentionDays(voicePreferences.retentionDays);
  }, [
    voicePreferences?.voiceMod,
    voicePreferences?.voice,
    voicePreferences?.style,
    voicePreferences?.speed,
    voicePreferences?.pitch,
    voicePreferences?.continuousMode,
    voicePreferences?.vadAutoStop,
    voicePreferences?.saveTranscriptHistory,
    voicePreferences?.retentionDays,
  ]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastSpeechAtRef = useRef<number>(Date.now());
  const hasHeardSpeechRef = useRef<boolean>(false);
  const playbackSessionRef = useRef<number>(0);
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewCacheRef = useRef<Map<string, Blob>>(new Map());

  const persistPrefs = async (patch: Partial<VoicePreferences>) => {
    try {
      await fetch('/api/voice/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    } catch {
      // Best-effort sync
    }
  };

  const stopWaveform = () => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    setLiveRmsDb(null);
    setSpeechDetected(false);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.stroke();
      }
    }
  };

  const stopSpeaking = () => {
    playbackSessionRef.current += 1;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    setPreviewingModId(null);
    setIsPaused(false);
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    setSpeaking(false);
    stopWaveform();
  };

  useEffect(() => {
    stopWaveform();
    return () => {
      if (animFrameRef.current !== null) cancelAnimationFrame(animFrameRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      stopSpeaking();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const drawAnalyserWaveform = (
    analyser: AnalyserNode,
    activeColor: string,
    enableVadMonitoring: boolean
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    const floatSamples = new Float32Array(bufferLength);

    const renderFrame = () => {
      analyser.getByteTimeDomainData(dataArray);
      if (enableVadMonitoring) {
        analyser.getFloatTimeDomainData(floatSamples);
        const activity = estimateAudioActivityRms(floatSamples);
        setLiveRmsDb(activity.db);
        setSpeechDetected(activity.isSpeechLikely);
        if (activity.isSpeechLikely) {
          hasHeardSpeechRef.current = true;
          lastSpeechAtRef.current = Date.now();
        } else if (
          vadAutoStop &&
          hasHeardSpeechRef.current &&
          Date.now() - lastSpeechAtRef.current > (initialPrefs.silenceTimeoutMs || 1400)
        ) {
          stopRecording();
          return;
        }
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.lineWidth = 2;
      ctx.strokeStyle = activeColor;
      ctx.beginPath();

      const sliceWidth = canvas.width / bufferLength;
      let x = 0;
      for (let i = 0; i < bufferLength; i += 1) {
        const v = dataArray[i] / 128.0;
        const y = (v * canvas.height) / 2;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
      }
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();

      animFrameRef.current = requestAnimationFrame(renderFrame);
    };
    renderFrame();
  };

  const togglePausePlayback = () => {
    const audio = audioRef.current;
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
        // Ignore
      }
    }
  };

  const playBlobOrUrl = async (
    audioSrc: string,
    rate: number,
    token: number,
    autoResumeMic = true
  ) => {
    const audio = new Audio(audioSrc);
    audio.playbackRate = rate;
    audioRef.current = audio;
    setSpeaking(true);
    setIsPaused(false);

    try {
      const AudioContextCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        const ctx =
          audioCtxRef.current && audioCtxRef.current.state !== 'closed'
            ? audioCtxRef.current
            : new AudioContextCtor();
        audioCtxRef.current = ctx;
        if (ctx.state === 'suspended') await ctx.resume();
        const source = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        drawAnalyserWaveform(analyser, '#fbbf24', false);
      }
    } catch {
      // Standard HTMLAudio fallback
    }

    audio.onended = () => {
      if (playbackSessionRef.current !== token) return;
      stopSpeaking();
      if (autoResumeMic && continuousMode) {
        void startRecording();
      }
    };
    audio.onerror = () => {
      if (playbackSessionRef.current !== token) return;
      stopSpeaking();
    };
    await audio.play();
  };

  const playBase64Wav = async (
    base64Audio: string,
    mimeType = 'audio/wav',
    rate = speed,
    autoResumeMic = true
  ) => {
    stopSpeaking();
    const myToken = ++playbackSessionRef.current;
    const blobAsset = createAudioBlobUrlFromBase64(base64Audio, mimeType);
    if (blobAsset) {
      audioObjectUrlRef.current = blobAsset.objectUrl;
    }
    await playBlobOrUrl(
      blobAsset ? blobAsset.objectUrl : `data:${mimeType};base64,${base64Audio}`,
      rate,
      myToken,
      autoResumeMic
    );
  };

  const handlePreviewMod = async (mod: VoiceModProfile) => {
    if (previewingModId === mod.id) {
      stopSpeaking();
      return;
    }
    stopSpeaking();
    const myToken = ++playbackSessionRef.current;
    setPreviewingModId(mod.id);
    setSpeaking(true);
    setIsPaused(false);
    setError(null);
    setTtsNotice(null);

    const sampleText = getVoiceModSampleText(mod.id, previewLang);
    const previewLocale: 'hi-IN' | 'en-IN' | 'en-US' =
      previewLang === 'english'
        ? mod.preferredLocale === 'en-US'
          ? 'en-US'
          : 'en-IN'
        : 'hi-IN';
    const previewCacheKey = `${mod.id}:${previewLang}`;

    const cached = previewCacheRef.current.get(previewCacheKey);
    if (cached) {
      try {
        const url = URL.createObjectURL(cached);
        audioObjectUrlRef.current = url;
        setTtsNotice(`Cloud TTS active: ${mod.name} (${mod.voice} · ${mod.voiceGender}) in ${previewLang}.`);
        await playBlobOrUrl(url, mod.speed, myToken, false);
        return;
      } catch {
        previewCacheRef.current.delete(previewCacheKey);
      }
    }

    const controller = new AbortController();
    previewAbortRef.current = controller;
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
              language: previewLang,
            }).geminiStyle
          ),
          language: previewLocale,
        }),
      });
      const data = (await res.json()) as {
        base64Audio?: string;
        mimeType?: string;
        modelUsed?: string;
        voice?: string;
        error?: string;
      };
      if (playbackSessionRef.current !== myToken) return;
      if (res.ok && data.base64Audio) {
        const blobAsset = createAudioBlobUrlFromBase64(data.base64Audio, data.mimeType || 'audio/wav');
        if (blobAsset) {
          previewCacheRef.current.set(previewCacheKey, blobAsset.blob);
          audioObjectUrlRef.current = blobAsset.objectUrl;
          setTtsNotice(
            `Cloud TTS (${data.modelUsed || 'gemini-tts'}): ${mod.name} · ${data.voice || mod.voice} (${mod.voiceGender}) [${previewLocale}]`
          );
          await playBlobOrUrl(blobAsset.objectUrl, mod.speed, myToken, false);
          return;
        }
      }
      cloudFailureReason = data.error || cloudFailureReason;
    } catch (err) {
      if (controller.signal.aborted || playbackSessionRef.current !== myToken) return;
      cloudFailureReason = err instanceof Error ? err.message : cloudFailureReason;
    }

    if (playbackSessionRef.current !== myToken) return;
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
        setTtsNotice(
          `Cloud TTS fallback (${cloudFailureReason}). Using browser OS voice "${chosen?.name || 'default'}". ${diversity.limitedOsVoices ? diversity.summary : ''}`
        );
        utter.onend = () => {
          if (playbackSessionRef.current === myToken) stopSpeaking();
        };
        utter.onerror = () => {
          if (playbackSessionRef.current === myToken) stopSpeaking();
        };
        window.speechSynthesis.speak(utter);
        return;
      } catch {
        // Ignore
      }
    }
    setError(cloudFailureReason);
    stopSpeaking();
  };

  const executeVoiceTurn = async (transcriptText: string) => {
    if (!transcriptText.trim()) return;
    setProcessing(true);
    setError(null);
    setPendingReminder(null);

    try {
      const liveContext = await collectLiveClientContext().catch(() => undefined);
      const res = await fetch('/api/voice/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: transcriptText.trim(),
          voiceMod,
          voice,
          style,
          speed,
          pitch,
          speakReply: speakReply && permissions.textToSpeech,
          ...(liveContext ? { liveContext } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Voice processing failed.');

      if (data.voicePreferences?.speed) {
        setSpeed(data.voicePreferences.speed);
      }
      if (data.voicePreferences?.pitch) {
        setPitch(data.voicePreferences.pitch);
      }
      if (data.voicePreferences?.voiceMod) {
        setVoiceMod(data.voicePreferences.voiceMod);
        setVoice(data.voicePreferences.voice ?? voice);
        setStyle(data.voicePreferences.style ?? style);
      }

      if (data.command?.command === 'stop_speaking') {
        stopSpeaking();
      } else if (data.command?.command === 'open_screen' && (data.command.targetScreen || data.command.target)) {
        onNavigateTab(data.command.targetScreen || data.command.target);
      } else if (data.command?.command === 'new_conversation') {
        await onNewConversation();
      } else if (data.command?.command === 'set_reminder' && data.command.requiresConfirmation) {
        setPendingReminder({
          originalText: transcriptText.trim(),
          reminderDetail: data.command.argument || transcriptText.trim(),
        });
      }

      if (data.base64Audio && speakReply && permissions.textToSpeech) {
        await playBase64Wav(data.base64Audio, data.mimeType || 'audio/wav');
      }

      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice turn failed.');
    } finally {
      setProcessing(false);
    }
  };

  const startRecording = async () => {
    if (!permissions.voiceTranscription) {
      setError('Microphone voice transcription is disabled in Security & Audit.');
      return;
    }
    stopSpeaking();
    setError(null);
    hasHeardSpeechRef.current = false;
    lastSpeechAtRef.current = Date.now();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const AudioContextCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        const ctx =
          audioCtxRef.current && audioCtxRef.current.state !== 'closed'
            ? audioCtxRef.current
            : new AudioContextCtor();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        drawAnalyserWaveform(analyser, '#10b981', true);
      }

      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        stopWaveform();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = async () => {
          const result = String(reader.result || '');
          const base64Data = result.includes(',') ? result.split(',')[1] : result;
          setProcessing(true);
          try {
            const cleanMimeType = (blob.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
            const trRes = await fetch('/api/audio/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ base64Data, mimeType: cleanMimeType, languageHint: 'auto' }),
            });
            const trData = await trRes.json();
            if (!trRes.ok) throw new Error(trData.error || 'Transcription failed.');
            if (trData.transcript && trData.transcript.trim()) {
              await executeVoiceTurn(trData.transcript);
            } else {
              setError('No clear speech was detected in that clip. Try speaking closer or type below.');
              setProcessing(false);
            }
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Transcription error.');
            setProcessing(false);
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (err) {
      const classified = classifyMicrophoneError(
        err,
        typeof window !== 'undefined' ? window.isSecureContext : true
      );
      setError(classified.message);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleConfirmReminder = async () => {
    if (!pendingReminder) return;
    const res = await fetch('/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'summary',
        layer: 'long_term',
        title: `Reminder: ${pendingReminder.reminderDetail.slice(0, 48)}`,
        content: pendingReminder.originalText,
        tags: ['voice-reminder'],
        importance: 4,
      }),
    });
    if (res.ok) {
      setReminderSavedNotice(`Saved reminder "${pendingReminder.reminderDetail}" to Long-Term Memory.`);
      setPendingReminder(null);
      await onRefreshState();
    }
  };

  const handleClearHistory = async () => {
    await fetch('/api/voice/history', { method: 'DELETE' });
    await onRefreshState();
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Voice Intelligence Studio · 10 Personalities
            </h2>
            <p className="mt-1 text-sm text-white/60">
              Bilingual Hindi, Hinglish, and English pipeline with 10 distinct voices, live preview playback, VAD silence auto-stop, and translation intelligence.
            </p>
            <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-200">
              <span>
                {androidBridgeAvailable
                  ? 'Android Native SpeechRecognizer & TextToSpeech Bridge Active'
                  : 'Web Speech + Gemini Audio Engine Ready (Android Bridge included in /src/android)'}
              </span>
            </div>
          </div>
          {voiceHistory.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5 text-red-300" />
              <span>Clear Voice History</span>
            </button>
          )}
        </div>

        {/* 10 Distinct Voice Personalities Selector */}
        <section className="glass-card space-y-3 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                10 Distinct Voice Personalities (अलग-अलग 10 वॉइस मोड)
              </h3>
              <p className="text-xs text-white/60">
                Active (Locked): {getVoiceModProfile(voiceMod).name} ({getVoiceModProfile(voiceMod).hindiName}) · {getVoiceModProfile(voiceMod).voice} · {getVoiceModProfile(voiceMod).voiceGender}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-white/55">Preview Lang:</span>
              {(['hinglish', 'hindi', 'english'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setPreviewLang(lang)}
                  className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium capitalize transition-colors ${
                    previewLang === lang
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                      : 'border-white/[0.1] bg-white/[0.04] text-white/65 hover:text-white'
                  }`}
                >
                  {lang === 'hindi' ? 'हिंदी' : lang}
                </button>
              ))}
            </div>
          </div>

          {ttsNotice && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
              {ttsNotice}
            </div>
          )}

          <div
            data-testid="voice-studio-mods-grid"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5"
          >
            {VOICE_MODS.map((mod: VoiceModProfile) => {
              const active = voiceMod === mod.id;
              const isPreviewing = previewingModId === mod.id;
              return (
                <div
                  key={mod.id}
                  className={`flex flex-col justify-between gap-2 rounded-xl border p-3 transition-all ${
                    active
                      ? 'border-emerald-400/55 bg-emerald-500/20 text-white shadow-[0_8px_22px_-12px_rgba(16,185,129,0.7)]'
                      : 'border-white/[0.09] bg-white/[0.04] text-white/80 hover:border-emerald-400/35'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setVoiceMod(mod.id);
                      setVoice(mod.voice);
                      setSpeed(mod.speed);
                      setPitch(mod.pitch);
                      setStyle(mod.geminiStyle);
                      getAndroidVoiceBridge()?.setVoiceMod?.(mod.id);
                      void persistPrefs({
                        voiceMod: mod.id,
                        voice: mod.voice,
                        speed: mod.speed,
                        pitch: mod.pitch,
                        style: mod.geminiStyle,
                      }).then(() => onRefreshState());
                    }}
                    className="flex flex-col text-left"
                  >
                    <div className="text-xs font-semibold text-white">{mod.name}</div>
                    <div className="text-[11px] text-amber-200/90">{mod.hindiName}</div>
                    <div className="mt-1 line-clamp-2 text-[11px] text-white/60">{mod.tagline}</div>
                    <div className="mt-2 font-mono text-[10px] text-emerald-300">
                      {mod.voice} · {mod.speed}x · {mod.pitch}p
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePreviewMod(mod)}
                    aria-label={`${isPreviewing ? 'Stop preview' : 'Preview'} ${mod.name}`}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                      isPreviewing
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                        : 'border-white/[0.12] bg-white/[0.06] text-white/80 hover:border-emerald-400/40 hover:text-white'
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

        {/* Voice Controls & Live Waveform */}
        <section className="glass-card space-y-4 rounded-2xl p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <div>
              <label htmlFor="voice-preset" className="block text-xs font-medium text-white/75">
                Voice Persona
              </label>
              <select
                id="voice-preset"
                value={voice}
                onChange={(e) => {
                  const val = e.target.value as VoicePreset;
                  const matchedMod = getVoiceModByVoicePreset(val);
                  setVoice(val);
                  setVoiceMod(matchedMod.id);
                  setSpeed(matchedMod.speed);
                  setPitch(matchedMod.pitch);
                  setStyle(matchedMod.geminiStyle);
                  void persistPrefs({
                    voiceMod: matchedMod.id,
                    voice: val,
                    speed: matchedMod.speed,
                    pitch: matchedMod.pitch,
                    style: matchedMod.geminiStyle,
                  }).then(() => onRefreshState());
                }}
                className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-sm"
              >
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="voice-speed" className="block text-xs font-medium text-white/75">
                Playback Speed
              </label>
              <select
                id="voice-speed"
                value={speed}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSpeed(val);
                  void persistPrefs({ speed: val });
                }}
                className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-sm tabular-nums"
              >
                <option value={0.85}>0.85x (Slower)</option>
                <option value={0.9}>0.90x (Tutor)</option>
                <option value={1.0}>1.0x (Natural)</option>
                <option value={1.06}>1.06x (Buddy)</option>
                <option value={1.15}>1.15x (Brisk)</option>
                <option value={1.3}>1.3x (Fast)</option>
              </select>
            </div>

            <div>
              <label htmlFor="voice-pitch" className="block text-xs font-medium text-white/75">
                Voice Pitch
              </label>
              <select
                id="voice-pitch"
                value={pitch}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setPitch(val);
                  void persistPrefs({ pitch: val });
                }}
                className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-sm tabular-nums"
              >
                <option value={0.9}>0.90 (Deep)</option>
                <option value={0.95}>0.95 (Anchor)</option>
                <option value={1.0}>1.00 (Natural)</option>
                <option value={1.06}>1.06 (Energetic)</option>
                <option value={1.1}>1.10 (Bright)</option>
              </select>
            </div>

            <div>
              <label htmlFor="voice-style" className="block text-xs font-medium text-white/75">
                Vocal Delivery Style
              </label>
              <input
                id="voice-style"
                type="text"
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                onBlur={() => void persistPrefs({ style })}
                className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="voice-retention" className="block text-xs font-medium text-white/75">
                Retention Policy
              </label>
              <select
                id="voice-retention"
                value={retentionDays}
                onChange={(e) => {
                  const days = Number(e.target.value);
                  setRetentionDays(days);
                  void persistPrefs({ retentionDays: days }).then(() => onRefreshState());
                }}
                className="glass-input mt-1 w-full rounded-lg px-3 py-2 text-sm"
              >
                <option value={7}>Keep 7 days</option>
                <option value={30}>Keep 30 days</option>
                <option value={90}>Keep 90 days</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-white/75">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={speakReply}
                onChange={(e) => setSpeakReply(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Speak Responses Automatically</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={vadAutoStop}
                onChange={(e) => {
                  setVadAutoStop(e.target.checked);
                  void persistPrefs({ vadAutoStop: e.target.checked });
                }}
                className="accent-emerald-500"
              />
              <span>VAD Silence Auto-Stop</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={continuousMode}
                onChange={(e) => {
                  setContinuousMode(e.target.checked);
                  void persistPrefs({ continuousMode: e.target.checked });
                }}
                className="accent-emerald-500"
              />
              <span>Continuous Hands-Free Loop</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={saveTranscriptHistory}
                onChange={(e) => {
                  setSaveTranscriptHistory(e.target.checked);
                  void persistPrefs({ saveTranscriptHistory: e.target.checked });
                }}
                className="accent-emerald-500"
              />
              <span>Save Voice History</span>
            </label>
          </div>

          <div className="glass-subcard rounded-xl p-3">
            <canvas
              ref={canvasRef}
              width={800}
              height={72}
              className="h-16 w-full"
              aria-label="Live audio waveform visualizer"
            />
            {recording && (
              <div className="mt-1.5 flex items-center justify-between text-xs font-mono text-emerald-300">
                <span>MIC ACTIVE · Recording Audio</span>
                <span>
                  {speechDetected ? 'Speech Active' : 'Silence'} {liveRmsDb !== null ? `(${liveRmsDb} dBFS)` : ''}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {recording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-500"
              >
                <MicOff className="h-4 w-4" />
                <span>Stop Recording</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={processing || !permissions.voiceTranscription}
                className="glass-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-40"
              >
                <Mic className="h-4 w-4" />
                <span>{processing ? 'Processing Audio...' : 'Push to Speak'}</span>
              </button>
            )}

            {speaking && (
              <>
                <button
                  type="button"
                  onClick={togglePausePlayback}
                  className="glass-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium"
                >
                  {isPaused ? (
                    <>
                      <Play className="h-4 w-4 text-emerald-300" />
                      <span>Resume Audio</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-4 w-4 text-amber-300" />
                      <span>Pause Audio</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-sm font-medium text-amber-100 hover:bg-amber-500/25"
                >
                  <Square className="h-4 w-4 fill-current text-amber-300" />
                  <span>Stop Speaking</span>
                </button>
              </>
            )}
          </div>

          {/* Direct Voice Command / Transcript Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualTranscript.trim() || processing) return;
              const txt = manualTranscript;
              setManualTranscript('');
              void executeVoiceTurn(txt);
            }}
            className="flex flex-col gap-2 border-t border-white/[0.08] pt-4 sm:flex-row"
          >
            <label htmlFor="voice-text-turn" className="sr-only">
              Voice transcript or command input
            </label>
            <input
              id="voice-text-turn"
              type="text"
              value={manualTranscript}
              onChange={(e) => setManualTranscript(e.target.value)}
              placeholder='Speak or type command (e.g., "Deep voice lagao", "Open vision", or Hinglish)...'
              className="glass-input flex-1 rounded-xl px-4 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={!manualTranscript.trim() || processing}
              className="glass-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send Voice Turn</span>
            </button>
          </form>
        </section>

        {pendingReminder && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-amber-500/15 p-4 text-xs text-amber-100">
            <div>
              <div className="font-semibold">Confirmation Required: Save Voice Reminder</div>
              <div className="mt-0.5 text-amber-200/80">{pendingReminder.reminderDetail}</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmReminder}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-500"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Confirm Reminder</span>
              </button>
              <button
                type="button"
                onClick={() => setPendingReminder(null)}
                className="glass-btn-secondary rounded-lg px-3 py-1.5 font-medium"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {reminderSavedNotice && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-3 text-xs text-emerald-100">
            {reminderSavedNotice}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-400/35 bg-red-950/45 px-4 py-3 text-sm text-red-100">
            {error}
          </div>
        )}

        {/* Voice Conversation Transcript History */}
        <section className="space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">
            Voice Conversation History ({voiceHistory.length})
          </h3>
          {voiceHistory.length === 0 ? (
            <div className="glass-card rounded-2xl p-6 text-center text-sm text-white/60">
              No voice turns recorded yet. Use Push to Speak or send a voice command above.
            </div>
          ) : (
            <div className="glass-card divide-y divide-white/[0.08] rounded-2xl">
              {voiceHistory.map((v) => (
                <div key={v.id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/55">
                    <span className="capitalize">
                      {v.detectedLanguage}
                      {v.commandTriggered ? ` · Command: ${v.commandTriggered}` : ''}
                      {v.providerUsed ? ` · ${v.providerUsed}` : ''}
                      {v.latencyMs ? ` · ${v.latencyMs}ms` : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums">{new Date(v.createdAt).toLocaleTimeString()}</span>
                      {permissions.textToSpeech && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (speaking) {
                              stopSpeaking();
                              return;
                            }
                            setError(null);
                            setTtsNotice(null);
                            const speechLocale = getTtsSpeechLocale('auto', v.detectedLanguage, voiceMod);
                            try {
                              const res = await fetch('/api/audio/tts', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  text: prepareConciseSpeechText(v.assistantText, 480),
                                  voiceMod,
                                  voice,
                                  style,
                                  language: speechLocale,
                                }),
                              });
                              const data = await res.json();
                              if (res.ok && data.base64Audio) {
                                await playBase64Wav(data.base64Audio, data.mimeType || 'audio/wav', speed, false);
                                return;
                              }
                              setTtsNotice(data.error || 'Cloud TTS unavailable for replay.');
                            } catch (err) {
                              setTtsNotice(err instanceof Error ? err.message : 'Cloud TTS unavailable for replay.');
                            }
                          }}
                          className="glass-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px]"
                        >
                          {speaking ? <VolumeX className="h-3 w-3 text-amber-300" /> : <Volume2 className="h-3 w-3 text-emerald-300" />}
                          <span>{speaking ? 'Stop' : 'Replay'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-sm font-medium text-white">You: {v.userText}</div>
                  {v.segments && v.segments.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {v.segments.map((seg, i) => (
                        <span
                          key={i}
                          className="glass-subcard rounded px-2 py-0.5 text-[11px] text-white/65"
                        >
                          [{seg.language}] {seg.text}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="text-sm text-white/85">
                    <MarkdownRenderer content={v.assistantText} />
                  </div>
                  {((v.sources && v.sources.length > 0) || (v.externalLinks && v.externalLinks.length > 0)) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {(v.externalLinks ?? []).slice(0, 3).map((link, idx) => (
                        <a
                          key={`${link.url}-${idx}`}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="glass-subcard inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-emerald-300 hover:text-emerald-200"
                        >
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>{link.label}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ))}
                      {(v.sources ?? []).slice(0, 3).map((src, idx) => (
                        <a
                          key={`${src.url}-vs-${idx}`}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="glass-subcard inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-white/75 hover:text-white"
                        >
                          <Globe className="h-3 w-3 shrink-0 text-emerald-300" />
                          <span>{src.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
