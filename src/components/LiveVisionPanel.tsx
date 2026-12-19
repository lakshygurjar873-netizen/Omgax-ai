import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Eye,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RefreshCw,
  Save,
  ScanSearch,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import {
  LIVE_VISION_INPUT_SAMPLE_RATE,
  LIVE_VISION_MIN_FRAME_INTERVAL_MS,
  LIVE_VISION_OUTPUT_SAMPLE_RATE,
  LiveVisionFocus,
  LiveVisionLanguage,
  LiveVisionThinkingDepth,
  base64PcmToFloat32,
  buildLiveVisionQuickPrompts,
  buildLiveVisionWebSocketUrl,
  float32ToInt16PcmBase64,
  shouldSendVideoFrame,
  stripImageDataUrlPrefix,
} from '../engine/liveVisionEngine';
import { VOICE_MODS } from '../engine/voiceNlpEngine';
import { PermissionSettings, VisionRecord } from '../engine/types';

interface LiveVisionPanelProps {
  permissions: PermissionSettings;
  activeVoiceName?: string;
  onRefreshState: () => Promise<void>;
  onCaptureFrameToStatic?: (frameDataUrl: string, suggestedTitle?: string) => void;
}

interface LiveTranscriptItem {
  id: string;
  toolCallId?: string;
  speaker: 'you' | 'omegax' | 'system' | 'tool';
  text: string;
  timestamp: string;
  saved?: boolean;
  toolStatus?: 'running' | 'done';
}

type ConnectionStatus = 'idle' | 'connecting' | 'live' | 'error';

const MAX_STREAM_FRAME_WIDTH = 768;

export function LiveVisionPanel({
  permissions,
  activeVoiceName,
  onRefreshState,
  onCaptureFrameToStatic,
}: LiveVisionPanelProps) {
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [language, setLanguage] = useState<LiveVisionLanguage>('auto');
  const [focus, setFocus] = useState<LiveVisionFocus>('general');
  const [thinkingDepth, setThinkingDepth] = useState<LiveVisionThinkingDepth>('balanced');
  const [voiceName, setVoiceName] = useState<string>(activeVoiceName || 'Zephyr');
  const [proactive, setProactive] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const [micActive, setMicActive] = useState<boolean>(true);
  const [cameraActive, setCameraActive] = useState<boolean>(true);
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [hasHardwareCamera, setHasHardwareCamera] = useState<boolean>(true);
  const [fallbackImageUrl, setFallbackImageUrl] = useState<string>('');
  const [framesSentCount, setFramesSentCount] = useState<number>(0);
  const [micLevelPct, setMicLevelPct] = useState<number>(0);
  const [isModelSpeaking, setIsModelSpeaking] = useState<boolean>(false);
  const [isModelThinking, setIsModelThinking] = useState<boolean>(false);

  const [typedPrompt, setTypedPrompt] = useState<string>('');
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [hdInspectMode, setHdInspectMode] = useState<'general' | 'ocr' | 'diagram_math'>('general');
  const [hdInspecting, setHdInspecting] = useState<boolean>(false);
  const [hdResult, setHdResult] = useState<VisionRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackImgRef = useRef<HTMLImageElement | null>(null);
  const fallbackFileInputRef = useRef<HTMLInputElement | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const frameTimerRef = useRef<number | null>(null);
  const lastFrameSentAtRef = useRef<number>(0);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const statusRef = useRef<ConnectionStatus>(status);
  statusRef.current = status;
  const micActiveRef = useRef<boolean>(micActive);
  micActiveRef.current = micActive;
  const cameraActiveRef = useRef<boolean>(cameraActive);
  cameraActiveRef.current = cameraActive;
  const fallbackImageUrlRef = useRef<string>(fallbackImageUrl);
  fallbackImageUrlRef.current = fallbackImageUrl;
  const isModelThinkingRef = useRef<boolean>(isModelThinking);
  isModelThinkingRef.current = isModelThinking;
  const startNewOmegaxBubbleRef = useRef<boolean>(true);

  useEffect(() => {
    if (activeVoiceName && status === 'idle') {
      setVoiceName(activeVoiceName);
    }
  }, [activeVoiceName, status]);

  const appendTranscript = useCallback(
    (speaker: 'you' | 'omegax' | 'system' | 'tool', chunkText: string, appendToSameTurn = false) => {
      if (!chunkText) return;
      setTranscripts((prev) => {
        if (appendToSameTurn && prev.length > 0 && prev[prev.length - 1].speaker === speaker) {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          updated[updated.length - 1] = {
            ...last,
            text: `${last.text}${chunkText}`.replace(/^\s+/, ''),
          };
          return updated;
        }
        const trimmed = chunkText.trim();
        if (!trimmed) return prev;
        return [
          ...prev.slice(-39),
          {
            id: `lv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            speaker,
            text: trimmed,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ];
      });
    },
    []
  );

  const stopScheduledPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped audio nodes
      }
    }
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
    setIsModelSpeaking(false);
  }, []);

  const stopLiveSession = useCallback(() => {
    if (frameTimerRef.current !== null) {
      window.clearInterval(frameTimerRef.current);
      frameTimerRef.current = null;
    }

    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    stopScheduledPlayback();

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, 'Ended by user');
        }
      } catch {
        // Ignore
      }
    }

    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== 'closed') {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    if (outputAudioCtxRef.current && outputAudioCtxRef.current.state !== 'closed') {
      void outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    setCameraReady(false);
    setMicLevelPct(0);
    setIsModelThinking(false);
    setStatus('idle');
  }, [stopScheduledPlayback]);

  useEffect(() => {
    return () => {
      stopLiveSession();
    };
  }, [stopLiveSession]);

  const schedulePcmAudioChunk = useCallback((base64Pcm: string) => {
    const ctx = outputAudioCtxRef.current;
    if (!ctx || ctx.state === 'closed') return;

    const floatSamples = base64PcmToFloat32(base64Pcm);
    if (floatSamples.length === 0) return;

    const buffer = ctx.createBuffer(1, floatSamples.length, LIVE_VISION_OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(new Float32Array(floatSamples), 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.01, nextPlayTimeRef.current);
    nextPlayTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setIsModelSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsModelSpeaking(false);
      }
    };

    source.start(startAt);
  }, []);

  const captureCurrentFrameDataUrl = useCallback(
    (maxEdge = MAX_STREAM_FRAME_WIDTH, quality = 0.72): string | null => {
      const canvas = frameCanvasRef.current || document.createElement('canvas');
      frameCanvasRef.current = canvas;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      let srcWidth = 0;
      let srcHeight = 0;
      let sourceEl: HTMLVideoElement | HTMLImageElement | null = null;

      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        srcWidth = video.videoWidth;
        srcHeight = video.videoHeight;
        sourceEl = video;
      } else if (
        fallbackImageUrlRef.current &&
        fallbackImgRef.current?.complete &&
        fallbackImgRef.current.naturalWidth > 0
      ) {
        srcWidth = fallbackImgRef.current.naturalWidth;
        srcHeight = fallbackImgRef.current.naturalHeight;
        sourceEl = fallbackImgRef.current;
      }

      if (!sourceEl || srcWidth === 0 || srcHeight === 0) return null;

      const scale = Math.min(1, maxEdge / Math.max(srcWidth, srcHeight));
      const targetW = Math.max(1, Math.round(srcWidth * scale));
      const targetH = Math.max(1, Math.round(srcHeight * scale));
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.drawImage(sourceEl, 0, 0, targetW, targetH);

      return canvas.toDataURL('image/jpeg', quality);
    },
    []
  );

  const captureAndSendVideoFrame = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !cameraActiveRef.current) return;
    const now = Date.now();
    if (!shouldSendVideoFrame(lastFrameSentAtRef.current, now, LIVE_VISION_MIN_FRAME_INTERVAL_MS)) {
      return;
    }

    const dataUrl = captureCurrentFrameDataUrl(MAX_STREAM_FRAME_WIDTH, 0.72);
    if (!dataUrl) return;
    const cleanB64 = stripImageDataUrlPrefix(dataUrl);
    if (!cleanB64) return;

    lastFrameSentAtRef.current = now;
    try {
      ws.send(JSON.stringify({ type: 'video', data: cleanB64, mimeType: 'image/jpeg' }));
      setFramesSentCount((c) => c + 1);
    } catch {
      // Socket closed while sending video frame
    }
  }, [captureCurrentFrameDataUrl]);

  const startLiveSession = async (overrideFacingMode?: 'environment' | 'user') => {
    if (permissions.visionAnalysis === false) {
      setError('Computer Vision & OCR is disabled in Settings. Enable it before starting Live Vision.');
      return;
    }

    stopLiveSession();
    setError(null);
    setNotice(null);
    setFramesSentCount(0);
    setStatus('connecting');

    const desiredFacing = overrideFacingMode ?? facingMode;

    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      if (AudioCtxCtor) {
        inputAudioCtxRef.current = new AudioCtxCtor({
          sampleRate: LIVE_VISION_INPUT_SAMPLE_RATE,
        });
        outputAudioCtxRef.current = new AudioCtxCtor({
          sampleRate: LIVE_VISION_OUTPUT_SAMPLE_RATE,
        });
        if (inputAudioCtxRef.current.state === 'suspended') {
          await inputAudioCtxRef.current.resume();
        }
        if (outputAudioCtxRef.current.state === 'suspended') {
          await outputAudioCtxRef.current.resume();
        }
      }

      // Acquire camera + microphone cleanly with sensible graceful fallbacks
      let stream: MediaStream | null = null;
      const wantMic = permissions.voiceTranscription !== false;
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: desiredFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: wantMic
              ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
              : false,
          });
          setHasHardwareCamera(true);
        } catch {
          try {
            // Try video-only if mic denied/missing
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: desiredFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
              audio: false,
            });
            setHasHardwareCamera(true);
            setMicActive(false);
            setNotice('Microphone unavailable — camera live stream active. Type questions below.');
          } catch {
            // Try audio-only + fallback still camera frame if webcam missing
            try {
              if (wantMic) {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
              }
              setHasHardwareCamera(false);
              setNotice('Hardware camera unavailable — upload a scene frame below to stream live with voice or text.');
            } catch {
              setHasHardwareCamera(false);
              setMicActive(false);
              setNotice('Camera and microphone devices unavailable — you can still upload a scene frame and chat live below.');
            }
          }
        }
      } else {
        setHasHardwareCamera(false);
        setMicActive(false);
        setNotice('Media devices unavailable in this browser context.');
      }

      mediaStreamRef.current = stream;

      if (stream && videoRef.current && stream.getVideoTracks().length > 0) {
        const videoEl = videoRef.current;
        videoEl.srcObject = stream;
        videoEl.onloadedmetadata = () => {
          if (videoEl.videoWidth > 0) setCameraReady(true);
        };
        await videoEl.play().catch(() => {});
        if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) setCameraReady(true);
      }

      const wsUrl = buildLiveVisionWebSocketUrl(window.location, {
        language,
        focus,
        proactive,
        voiceName,
        thinkingDepth,
      });
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        // Attach 16kHz PCM mic capture once socket opens
        if (stream && stream.getAudioTracks().length > 0 && inputAudioCtxRef.current) {
          const ctx = inputAudioCtxRef.current;
          const source = ctx.createMediaStreamSource(stream);
          const processor = ctx.createScriptProcessor(4096, 1, 1);
          const silentGain = ctx.createGain();
          silentGain.gain.value = 0;

          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(ctx.destination);
          processorRef.current = processor;

          processor.onaudioprocess = (ev) => {
            const activeWs = wsRef.current;
            if (!activeWs || activeWs.readyState !== WebSocket.OPEN || !micActiveRef.current) {
              setMicLevelPct(0);
              return;
            }
            const channel = ev.inputBuffer.getChannelData(0);
            let sumSq = 0;
            for (let i = 0; i < channel.length; i += 4) {
              sumSq += channel[i] * channel[i];
            }
            const rms = Math.sqrt(sumSq / Math.max(1, channel.length / 4));
            setMicLevelPct(Math.min(100, Math.round(rms * 360)));

            const pcmB64 = float32ToInt16PcmBase64(channel);
            try {
              activeWs.send(JSON.stringify({ type: 'audio', data: pcmB64 }));
            } catch {
              // Socket closed while sending audio chunk
            }
          };
        }

        // Start 1 FPS camera frame streamer
        frameTimerRef.current = window.setInterval(() => {
          captureAndSendVideoFrame();
        }, LIVE_VISION_MIN_FRAME_INTERVAL_MS);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            id?: string;
            name?: string;
            detail?: string;
            status?: string;
            title?: string;
            data?: string;
            text?: string;
            message?: string;
            voice?: string;
            thinkingDepth?: LiveVisionThinkingDepth;
          };
          if (msg.type === 'ready') {
            setStatus('live');
            const activeVoice = msg.voice || voiceName;
            const activeDepth = msg.thinkingDepth || thinkingDepth;
            appendTranscript(
              'system',
              `Live Computer Vision connected (${activeDepth} reasoning · voice: ${activeVoice}). Show any object and speak in Hindi, Hinglish, or English.`
            );
            captureAndSendVideoFrame();
          } else if (msg.type === 'audio' && msg.data) {
            schedulePcmAudioChunk(msg.data);
          } else if (msg.type === 'input_transcript' && msg.text) {
            startNewOmegaxBubbleRef.current = true;
            appendTranscript('you', msg.text, true);
          } else if (msg.type === 'output_transcript' && msg.text) {
            const shouldAppend = !startNewOmegaxBubbleRef.current;
            startNewOmegaxBubbleRef.current = false;
            appendTranscript('omegax', msg.text, shouldAppend);
          } else if (msg.type === 'interaction_status') {
            const active = msg.status === 'in_progress';
            setIsModelThinking(active);
            if (!active) {
              startNewOmegaxBubbleRef.current = true;
            }
          } else if (msg.type === 'turn_complete') {
            if (!isModelThinkingRef.current) {
              startNewOmegaxBubbleRef.current = true;
            }
            setIsModelThinking(false);
          } else if (msg.type === 'tool_call' && msg.detail) {
            const callId = msg.id || `${msg.name || 'tool'}-${msg.detail}`;
            const toolStatus = msg.status === 'done' ? 'done' : 'running';
            setTranscripts((prev) => {
              const idx = prev.findIndex((t) => t.speaker === 'tool' && t.toolCallId === callId);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = { ...copy[idx], text: msg.detail!, toolStatus };
                return copy;
              }
              return [
                ...prev.slice(-39),
                {
                  id: `lv-tool-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  toolCallId: callId,
                  speaker: 'tool',
                  text: msg.detail!,
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  toolStatus,
                },
              ];
            });
          } else if (msg.type === 'memory_saved') {
            void onRefreshState();
          } else if (msg.type === 'interrupted') {
            stopScheduledPlayback();
            setIsModelThinking(false);
          } else if (msg.type === 'error' && msg.message) {
            setError(msg.message);
            setIsModelThinking(false);
            setStatus('error');
          }
        } catch {
          // Ignore malformed server event
        }
      };

      ws.onerror = () => {
        setError('WebSocket connection to OMEGAX Live Vision failed.');
        setStatus('error');
      };

      ws.onclose = (ev) => {
        if (wsRef.current === ws) {
          if (ev.code !== 1000 && statusRef.current === 'connecting') {
            setError(ev.reason || 'Live Vision session closed unexpectedly.');
            setStatus('error');
          } else if (statusRef.current !== 'error') {
            stopLiveSession();
          }
        }
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Live Computer Vision.');
      setStatus('error');
    }
  };

  const sendMidSessionConfigUpdate = (patch: {
    language?: LiveVisionLanguage;
    focus?: LiveVisionFocus;
    proactive?: boolean;
    thinkingDepth?: LiveVisionThinkingDepth;
  }) => {
    const nextLang = patch.language ?? language;
    const nextFocus = patch.focus ?? focus;
    const nextProactive = patch.proactive ?? proactive;
    const nextDepth = patch.thinkingDepth ?? thinkingDepth;
    if (patch.language !== undefined) setLanguage(patch.language);
    if (patch.focus !== undefined) setFocus(patch.focus);
    if (patch.proactive !== undefined) setProactive(patch.proactive);
    if (patch.thinkingDepth !== undefined) setThinkingDepth(patch.thinkingDepth);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'config',
          language: nextLang,
          focus: nextFocus,
          proactive: nextProactive,
          thinkingDepth: nextDepth,
        })
      );
    }
  };

  const sendLiveTextPrompt = (rawText: string) => {
    const cleaned = rawText.trim();
    if (!cleaned) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setTypedPrompt(cleaned);
      setError('Start Live Camera & Talk first before sending live questions.');
      return;
    }
    setError(null);
    captureAndSendVideoFrame();
    wsRef.current.send(JSON.stringify({ type: 'text', text: cleaned }));
    appendTranscript('you', cleaned);
    setTypedPrompt('');
  };

  const handleSendTypedQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    sendLiveTextPrompt(typedPrompt);
  };

  const handleCaptureToStaticStudio = () => {
    if (!onCaptureFrameToStatic) return;
    const frameUrl = captureCurrentFrameDataUrl(1600, 0.92);
    if (!frameUrl) {
      setError('No active camera frame or uploaded scene photo is ready to capture yet.');
      return;
    }
    stopLiveSession();
    onCaptureFrameToStatic(frameUrl, 'Live Camera Capture');
  };

  const handleHdFrameInspect = async () => {
    if (hdInspecting) return;
    if (permissions.visionAnalysis === false) {
      setError('Computer Vision & OCR is disabled in Settings.');
      return;
    }
    const frameUrl = captureCurrentFrameDataUrl(1600, 0.92);
    if (!frameUrl) {
      setError('Start the camera or upload a scene photo first before running HD Frame Inspect.');
      return;
    }
    setError(null);
    setHdInspecting(true);
    try {
      const res = await fetch('/api/vision/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Live HD Inspect (${hdInspectMode})`,
          mode: hdInspectMode,
          domain: focus === 'study_helper' ? 'educational' : 'none',
          question:
            typedPrompt.trim() ||
            (hdInspectMode === 'ocr'
              ? 'Read all visible text and labels accurately in Hindi, Hinglish, and English.'
              : hdInspectMode === 'diagram_math'
                ? 'Inspect the diagram, schematic, or math problem step-by-step.'
                : 'Inspect all visible objects, markings, and safety/practical details in high precision.'),
          imageBase64: frameUrl,
          imageMimeType: 'image/jpeg',
        }),
      });
      const data = (await res.json()) as VisionRecord & { error?: string };
      if (!res.ok) throw new Error(data.error || 'HD frame inspection failed.');
      setHdResult(data);
      appendTranscript('omegax', `[HD ${hdInspectMode.toUpperCase()} Inspect] ${data.summary}`);
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'HD frame inspection failed.');
    } finally {
      setHdInspecting(false);
    }
  };

  const handleSaveHdInspectMemory = async () => {
    if (!hdResult || hdResult.savedToMemory) return;
    const res = await fetch(`/api/vision/${hdResult.id}/save-memory`, { method: 'POST' });
    if (res.ok) {
      setHdResult((prev) => (prev ? { ...prev, savedToMemory: true } : prev));
      await onRefreshState();
    }
  };

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (status === 'live' || status === 'connecting') {
      void startLiveSession(nextFacing);
    }
  };

  const handleFallbackSceneUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      setFallbackImageUrl(url);
      window.setTimeout(() => captureAndSendVideoFrame(), 120);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveMemoryTurn = async (item: LiveTranscriptItem) => {
    const res = await fetch('/api/vision/live/save-memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `Live Vision (${focus})`,
        transcript: item.text,
      }),
    });
    if (res.ok) {
      setTranscripts((prev) =>
        prev.map((t) => (t.id === item.id ? { ...t, saved: true } : t))
      );
      await onRefreshState();
    }
  };

  const isLive = status === 'live';
  const isConnecting = status === 'connecting';

  return (
    <div className="space-y-5">
      {/* Config & Live Controls Bar */}
      <div className="glass-card grid grid-cols-1 gap-3 rounded-2xl p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div>
          <label htmlFor="live-vision-lang" className="block text-xs font-medium text-white/60">
            Spoken Language
          </label>
          <select
            id="live-vision-lang"
            value={language}
            onChange={(e) =>
              sendMidSessionConfigUpdate({ language: e.target.value as LiveVisionLanguage })
            }
            className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
          >
            <option value="auto">Auto (Hindi / Hinglish / English)</option>
            <option value="hindi">हिंदी (Hindi)</option>
            <option value="hinglish">Hinglish (Natural Mix)</option>
            <option value="english">English</option>
          </select>
        </div>

        <div>
          <label htmlFor="live-vision-focus" className="block text-xs font-medium text-white/60">
            Inspection Focus
          </label>
          <select
            id="live-vision-focus"
            value={focus}
            onChange={(e) =>
              sendMidSessionConfigUpdate({ focus: e.target.value as LiveVisionFocus })
            }
            className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
          >
            <option value="general">General Assistant (Anything)</option>
            <option value="objects_info">Identify Object &amp; Details</option>
            <option value="reading_ocr">Live Reader (Labels / Hindi / English)</option>
            <option value="study_helper">Study, Math &amp; Circuit Helper</option>
          </select>
        </div>

        <div>
          <label htmlFor="live-vision-depth" className="block text-xs font-medium text-white/60">
            Reasoning Depth
          </label>
          <select
            id="live-vision-depth"
            value={thinkingDepth}
            onChange={(e) =>
              sendMidSessionConfigUpdate({
                thinkingDepth: e.target.value as LiveVisionThinkingDepth,
              })
            }
            className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
          >
            <option value="fast">Fast Scan (Low Latency)</option>
            <option value="balanced">Balanced Reasoning</option>
            <option value="deep">Deep Vision Audit</option>
          </select>
        </div>

        <div>
          <label htmlFor="live-vision-voice" className="block text-xs font-medium text-white/60">
            Live Voice
          </label>
          <select
            id="live-vision-voice"
            value={voiceName}
            disabled={isLive || isConnecting}
            onChange={(e) => setVoiceName(e.target.value)}
            title={isLive ? 'End session to switch Live Voice' : 'Select Live Vision spoken voice'}
            className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none disabled:opacity-55"
          >
            {VOICE_MODS.map((mod) => (
              <option key={mod.id} value={mod.voice}>
                {mod.voice} · {mod.name.replace(' Voice', '')}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col justify-end">
          <button
            type="button"
            aria-pressed={proactive}
            onClick={() => sendMidSessionConfigUpdate({ proactive: !proactive })}
            className={`inline-flex h-[34px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              proactive
                ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
                : 'border-white/[0.12] bg-white/[0.04] text-white/70 hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Proactive: {proactive ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <div className="flex flex-col justify-end">
          {isLive || isConnecting ? (
            <button
              type="button"
              onClick={stopLiveSession}
              className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3.5 text-xs font-medium text-white hover:bg-red-500 transition-colors"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              <span>End Live Vision</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startLiveSession()}
              disabled={permissions.visionAnalysis === false}
              className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-colors"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>Start Live Talk</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-400/35 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          <span>{error}</span>
          <div className="flex items-center gap-2">
            {status === 'error' && permissions.visionAnalysis !== false && (
              <button
                type="button"
                onClick={() => void startLiveSession()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300/40 bg-red-500/20 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500/35 transition-colors"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="rounded p-1 text-red-200/75 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {notice && !error && (
        <div className="rounded-2xl border border-amber-400/35 bg-amber-950/25 px-4 py-2.5 text-xs text-amber-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Live Camera Feed & Controls */}
        <section className="glass-card space-y-4 rounded-2xl p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`inline-block h-2.5 w-2.5 rounded-full ${
                  isLive
                    ? 'bg-emerald-400'
                    : isConnecting
                      ? 'bg-amber-400'
                      : 'bg-white/30'
                }`}
              />
              <span className="font-medium text-white/90">
                {isLive
                  ? 'LIVE AUDIO + VIDEO (1 FPS)'
                  : isConnecting
                    ? 'Connecting Gemini Live Vision...'
                    : 'Camera Standby'}
              </span>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px] text-white/60 tabular-nums">
              {isModelThinking && <span className="text-amber-300">Inspecting / Tools...</span>}
              {isModelSpeaking && <span className="text-emerald-300">OMEGAX Speaking</span>}
              <span>Frames: {framesSentCount}</span>
            </div>
          </div>

          {/* Live Video Stage */}
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.1] bg-[#040907]/85">
            <video
              ref={videoRef}
              muted
              playsInline
              className={`h-full w-full object-cover ${
                cameraActive && hasHardwareCamera && (cameraReady || isLive || isConnecting)
                  ? 'block'
                  : 'hidden'
              }`}
            />

            {fallbackImageUrl && (!hasHardwareCamera || !cameraReady) && (
              <img
                ref={fallbackImgRef}
                src={fallbackImageUrl}
                alt="Live camera fallback scene"
                className="h-full w-full object-contain"
              />
            )}

            {!(cameraActive && hasHardwareCamera && (cameraReady || isLive || isConnecting)) &&
              !fallbackImageUrl && (
                <div className="flex flex-col items-center justify-center gap-2 px-6 text-center text-xs text-white/60">
                  <Video className="h-7 w-7 text-emerald-300/60" />
                  <p>
                    Click <strong className="text-white">Start Live Camera &amp; Talk</strong> to turn on live video + mic, show any object to the camera, and ask OMEGAX about it in Hindi, Hinglish, or English.
                  </p>
                </div>
              )}

            {/* Mic Level Indicator Overlay */}
            {isLive && (
              <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#060D0B]/85 px-2.5 py-1.5 text-[11px] backdrop-blur-md">
                {micActive ? (
                  <Mic className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <MicOff className="h-3.5 w-3.5 text-red-400" />
                )}
                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-75"
                    style={{ width: `${micActive ? Math.max(8, micLevelPct) : 0}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Hardware Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMicActive((m) => !m)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                micActive
                  ? 'border-white/[0.12] bg-white/[0.04] text-white/85 hover:border-emerald-400/35'
                  : 'border-red-400/40 bg-red-950/35 text-red-200'
              }`}
            >
              {micActive ? <Mic className="h-3.5 w-3.5 text-emerald-300" /> : <MicOff className="h-3.5 w-3.5" />}
              <span>{micActive ? 'Mic On' : 'Mic Muted'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCameraActive((c) => !c)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                cameraActive
                  ? 'border-white/[0.12] bg-white/[0.04] text-white/85 hover:border-emerald-400/35'
                  : 'border-amber-400/40 bg-amber-950/35 text-amber-200'
              }`}
            >
              {cameraActive ? <Camera className="h-3.5 w-3.5 text-emerald-300" /> : <CameraOff className="h-3.5 w-3.5" />}
              <span>{cameraActive ? 'Camera On' : 'Camera Paused'}</span>
            </button>

            <button
              type="button"
              onClick={handleFlipCamera}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-white/85 hover:border-emerald-400/35 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{facingMode === 'environment' ? 'Rear Cam' : 'Front Cam'}</span>
            </button>

            <input
              ref={fallbackFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handleFallbackSceneUpload}
            />
            {onCaptureFrameToStatic && (cameraReady || Boolean(fallbackImageUrl)) && (
              <button
                type="button"
                onClick={handleCaptureToStaticStudio}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:border-emerald-400 hover:text-white transition-colors whitespace-nowrap"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Capture to Studio</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fallbackFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-white/75 hover:border-emerald-400/35 hover:text-white whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Photo</span>
            </button>
          </div>

          {/* Dedicated Still-Frame HD Inspect Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2">
            <span className="text-[11px] font-medium text-white/65">
              High-Resolution Frame Inspect (while live session stays active)
            </span>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="HD inspect mode"
                value={hdInspectMode}
                onChange={(e) =>
                  setHdInspectMode(e.target.value as 'general' | 'ocr' | 'diagram_math')
                }
                className="rounded-xl border border-white/[0.12] bg-[#07110E] px-2.5 py-1.5 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
              >
                <option value="general">HD Scene</option>
                <option value="ocr">HD OCR</option>
                <option value="diagram_math">HD Diagram/Math</option>
              </select>
              <button
                type="button"
                onClick={() => void handleHdFrameInspect()}
                disabled={hdInspecting || !(cameraReady || Boolean(fallbackImageUrl))}
                data-testid="live-hd-inspect-btn"
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:border-amber-300 hover:text-white disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                <ScanSearch className="h-3.5 w-3.5" />
                <span>{hdInspecting ? 'Inspecting HD...' : 'HD Frame Inspect'}</span>
              </button>
            </div>
          </div>

          {hdResult && (
            <div
              data-testid="live-hd-inspect-result"
              className="space-y-2 rounded-xl border border-emerald-400/35 bg-emerald-950/25 p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-emerald-300">
                  HD Frame Inspect · {hdResult.mode.toUpperCase()} ({hdResult.latencyMs}ms)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={hdResult.savedToMemory}
                    onClick={() => void handleSaveHdInspectMemory()}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2 py-0.5 text-[11px] text-white/85 hover:border-emerald-400/45 disabled:opacity-50"
                  >
                    {hdResult.savedToMemory ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Save className="h-3 w-3" />
                    )}
                    <span>{hdResult.savedToMemory ? 'Saved' : 'Save Memory'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHdResult(null)}
                    aria-label="Dismiss HD frame inspection"
                    className="rounded p-1 text-white/55 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="leading-relaxed text-white/90">{hdResult.summary}</p>
              {hdResult.visibleFacts.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-white/75">
                  {hdResult.visibleFacts.slice(0, 4).map((fact, idx) => (
                    <li key={idx}>{fact}</li>
                  ))}
                </ul>
              )}
              {hdResult.ocrText && (
                <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap rounded-lg border border-white/[0.1] bg-[#040907]/85 p-2 font-mono text-[11px] text-emerald-100">
                  {hdResult.ocrText}
                </pre>
              )}
            </div>
          )}

          {/* Bilingual Quick-Ask Prompt Strip */}
          <div className="flex flex-wrap gap-1.5">
            {buildLiveVisionQuickPrompts(focus).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => sendLiveTextPrompt(chip.prompt)}
                className="rounded-xl border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:border-emerald-400/45 hover:text-white transition-colors"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Typed Live Question Input */}
          <form onSubmit={handleSendTypedQuestion} className="flex gap-2">
            <input
              type="text"
              value={typedPrompt}
              onChange={(e) => setTypedPrompt(e.target.value)}
              placeholder="Ask while watching live (e.g., Yeh kya hai? / Explain this object)..."
              className="min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3.5 py-2 text-sm text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!typedPrompt.trim() || !isLive}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Ask</span>
            </button>
          </form>
        </section>

        {/* Live Transcript Feed */}
        <aside className="glass-card flex flex-col rounded-2xl p-4 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Live Visual Conversation
              </h3>
              <p className="text-[11px] text-white/55">
                Real-time Hindi / Hinglish / English speech + visual observations
              </p>
            </div>
            {transcripts.length > 0 && (
              <button
                type="button"
                onClick={() => setTranscripts([])}
                aria-label="Clear live transcript"
                className="rounded p-1.5 text-white/55 hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="mt-3 max-h-[380px] flex-1 space-y-2.5 overflow-y-auto pr-1">
            {transcripts.length === 0 ? (
              <div className="flex h-56 flex-col items-center justify-center text-center text-xs text-white/55">
                <p>No live turns yet.</p>
                <p className="mt-1 max-w-xs text-[11px] text-white/45">
                  Example: Hold an electronic part, medicine strip, book, or plant in front of your camera and ask &ldquo;ओमेगा, मेरे हाथ में क्या है और इसका इस्तेमाल क्या है?&rdquo;
                </p>
              </div>
            ) : (
              transcripts.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 text-xs ${
                    item.speaker === 'you'
                      ? 'border-emerald-400/30 bg-emerald-500/12 text-white'
                      : item.speaker === 'omegax'
                        ? 'border-white/[0.09] bg-white/[0.04] text-white/95'
                        : item.speaker === 'tool'
                          ? 'border-amber-400/30 bg-amber-500/10 text-amber-100'
                          : 'border-white/[0.07] bg-white/[0.02] text-white/60'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-white/55">
                    <span
                      className={`inline-flex items-center gap-1 ${
                        item.speaker === 'omegax'
                          ? 'font-semibold text-emerald-300'
                          : item.speaker === 'you'
                            ? 'font-semibold text-amber-200'
                            : item.speaker === 'tool'
                              ? 'font-semibold text-amber-300'
                              : 'text-white/55'
                      }`}
                    >
                      {item.speaker === 'tool' && <Wrench className="h-2.5 w-2.5" />}
                      {item.speaker === 'you'
                        ? 'You'
                        : item.speaker === 'omegax'
                          ? 'OMEGAX Live'
                          : item.speaker === 'tool'
                            ? item.toolStatus === 'done'
                              ? 'Tool Done'
                              : 'Live Tool'
                            : 'System'}
                    </span>
                    <div className="flex items-center gap-2">
                      <span>{item.timestamp}</span>
                      {item.speaker === 'omegax' && (
                        <button
                          type="button"
                          disabled={item.saved}
                          onClick={() => void handleSaveMemoryTurn(item)}
                          className="inline-flex items-center gap-1 rounded border border-white/[0.12] px-1.5 py-0.5 text-[10px] text-white/80 hover:border-emerald-400/40 disabled:opacity-50"
                        >
                          {item.saved ? (
                            <Check className="h-2.5 w-2.5 text-emerald-400" />
                          ) : (
                            <Save className="h-2.5 w-2.5" />
                          )}
                          <span>{item.saved ? 'Saved' : 'Save'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{item.text}</p>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
