import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Library,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  SendHorizontal,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  X,
} from 'lucide-react';
import { shouldShowChatWelcome } from '../engine/backgroundIntent';
import {
  AttachmentInput,
  ChatMessage,
  ChatSession,
  GroundingSource,
  LibraryItem,
  MemoryCategory,
  PermissionSettings,
  VoicePreferences,
} from '../engine/types';
import {
  classifyMicrophoneError,
  createAudioBlobUrlFromBase64,
  getAndroidVoiceBridge,
  getTtsSpeechLocale,
  inspectBrowserVoiceDiversity,
  prepareNaturalSpeechChunks,
  selectBestSpeechSynthesisVoice,
} from '../engine/voiceHud';
import { buildEmotionalSpeechStyle } from '../engine/voiceNlpEngine';
import { detectVoiceExpressionProfile } from '../engine/voiceSpeechFormatter';
import { AgentExecutionWidget } from './AgentExecutionWidget';
import { AiOrb } from './AiOrb';
import { MarkdownRenderer } from './MarkdownRenderer';
import { SourcesDrawerModal } from './SourcesDrawerModal';
import { VisualChartCard } from './VisualChartCard';

interface ChatWorkspaceProps {
  session: ChatSession;
  emptyChatKey?: number;
  activeProjectName?: string;
  isLoading: boolean;
  streamingText?: string;
  streamingPhase?: string;
  pendingUserMessage?: string | null;
  pendingLibraryItems?: LibraryItem[];
  error: string | null;
  permissions: PermissionSettings;
  voicePreferences?: VoicePreferences;
  searchFirst: boolean;
  onToggleSearchFirst: () => void;
  onOpenVoiceHud?: () => void;
  onOpenLiveVision?: () => void;
  onRemovePendingLibraryItem?: (id: string) => void;
  onSendMessage: (params: {
    message: string;
    attachments: AttachmentInput[];
    libraryItemIds?: string[];
  }) => Promise<void>;
  onEditMessage?: (messageId: string, newContent: string) => Promise<void>;
  onSaveToLibrary?: (msg: ChatMessage) => Promise<void>;
  onCancelGeneration: () => Promise<void> | void;
  onSaveToMemory: (payload: {
    category: MemoryCategory;
    title: string;
    content: string;
  }) => Promise<void>;
  onSubmitFeedback: (payload: {
    message: ChatMessage;
    rating: 'helpful' | 'incorrect' | 'needs_depth';
    correctionNote?: string;
  }) => Promise<void>;
  onApproveAgentTask?: (taskId: string) => Promise<void>;
  onCancelAgentTask?: (taskId: string) => Promise<void>;
}

export const STARTER_PROMPTS = [
  {
    label: 'Strategy & Math',
    prompt:
      'Bhai mujhe ek SaaS startup ke liye 6-month roadmap banana hai. Agar monthly budget ₹45,000 hai aur 15% buffer rakhein, toh total 6 months ka kitna kharch hoga?',
  },
  {
    label: 'हिंदी स्पष्टीकरण',
    prompt:
      'क्वांटम कंप्यूटिंग और क्लासिकल कंप्यूटिंग के बीच का मुख्य अंतर सरल हिंदी में एक तुलनात्मक टेबल के साथ समझाइए।',
  },
  {
    label: 'Code & Architecture',
    prompt:
      'Design an offline-first sync protocol between an Android local database and a server API with conflict resolution.',
  },
  {
    label: 'Live Web Research',
    prompt:
      'Research the latest 2026 edge AI inference benchmarks for mobile devices and summarize the key trade-offs.',
  },
];

export function ChatWorkspace({
  session,
  emptyChatKey = 0,
  activeProjectName,
  isLoading,
  streamingText = '',
  streamingPhase = '',
  pendingUserMessage = null,
  pendingLibraryItems = [],
  error,
  permissions,
  voicePreferences,
  searchFirst: _searchFirst,
  onToggleSearchFirst: _onToggleSearchFirst,
  onOpenVoiceHud: _onOpenVoiceHud,
  onOpenLiveVision: _onOpenLiveVision,
  onRemovePendingLibraryItem,
  onSendMessage,
  onEditMessage,
  onSaveToLibrary,
  onCancelGeneration,
  onSaveToMemory,
  onSubmitFeedback,
  onApproveAgentTask,
  onCancelAgentTask,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [hasTypedInSession, setHasTypedInSession] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentInput[]>([]);
  const [feedbackSent, setFeedbackSent] = useState<Record<string, string>>({});
  const [correctionTarget, setCorrectionTarget] = useState<ChatMessage | null>(null);
  const [correctionNote, setCorrectionNote] = useState('');
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const [savedLibraryId, setSavedLibraryId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [suggestionState, setSuggestionState] = useState<Record<string, 'saved' | 'dismissed'>>({});

  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [sourcesModalSources, setSourcesModalSources] = useState<GroundingSource[] | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [failedThumbUrls, setFailedThumbUrls] = useState<Record<string, boolean>>({});
  const userScrolledUpRef = useRef<boolean>(false);

  const isSafeHttp = (url?: string) => Boolean(url && /^https?:\/\//i.test(url.trim()));
  const isSafeGeneratedMediaUrl = (url?: string) =>
    Boolean(
      url &&
        /^(?:https?:\/\/[^/]+)?\/api\/media\/(?:generated\/gen-(?:img|vid)-\d+-[a-z0-9]+\.(?:png|jpg|jpeg|webp|mp4)|create\?prompt=.+)$/i.test(
          url.trim()
        )
    );
  const [copiedMediaId, setCopiedMediaId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsObjectUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsClipCacheRef = useRef<Map<string, Blob>>(new Map());
  const playbackTokenRef = useRef<number>(0);

  const stopTtsPlayback = () => {
    playbackTokenRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    setIsPaused(false);
    if (ttsAudioRef.current) {
      ttsAudioRef.current.onended = null;
      ttsAudioRef.current.onerror = null;
      ttsAudioRef.current.pause();
      ttsAudioRef.current.currentTime = 0;
      ttsAudioRef.current.src = '';
      ttsAudioRef.current = null;
    }
    if (ttsObjectUrlRef.current) {
      URL.revokeObjectURL(ttsObjectUrlRef.current);
      ttsObjectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  };

  useEffect(() => {
    return () => {
      stopTtsPlayback();
    };
  }, []);

  useEffect(() => {
    setHasTypedInSession(false);
    setInput('');
    setEditingMsgId(null);
    setEditingDraft('');
    userScrolledUpRef.current = false;
  }, [session.id, emptyChatKey]);

  const handleThreadScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    userScrolledUpRef.current = distanceFromBottom > 120;
  };

  useEffect(() => {
    if (session.messages.length === 0 && !isLoading && !pendingUserMessage) {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      return;
    }
    if (!userScrolledUpRef.current) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [session.messages.length, isLoading, pendingUserMessage, streamingText, session.id]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const loaded: AttachmentInput[] = [];
    for (const file of Array.from(files).slice(0, 3)) {
      if (file.size > 10 * 1024 * 1024) {
        setVoiceError(`File "${file.name}" exceeds the 10 MB limit.`);
        continue;
      }
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result ?? '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      loaded.push({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
        sizeBytes: file.size,
      });
    }
    setAttachments((prev) => [...prev, ...loaded].slice(0, 3));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const toggleVoiceRecording = async () => {
    setVoiceError(null);
    if (!permissions.voiceTranscription) {
      setVoiceError('Voice input is disabled in Settings.');
      return;
    }

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const classified = classifyMicrophoneError(
        new Error('MediaDevices unavailable'),
        typeof window !== 'undefined' ? window.isSecureContext : true
      );
      setVoiceError(classified.message);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setVoiceError('Recording was too short. Hold/speak a bit longer and try again.');
          return;
        }
        const base64Data = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            const str = String(reader.result ?? '');
            resolve(str.includes(',') ? str.split(',')[1] : str);
          };
          reader.readAsDataURL(blob);
        });

        try {
          const cleanMimeType = (blob.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
          const res = await fetch('/api/audio/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ base64Data, mimeType: cleanMimeType, languageHint: 'auto' }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Transcription failed');
          if (data.transcript && data.transcript.trim()) {
            setInput((prev) => (prev ? `${prev} ${data.transcript.trim()}` : data.transcript.trim()));
          } else {
            setVoiceError('No clear speech was detected in that clip. Try speaking closer to the mic.');
          }
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Voice transcription failed');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
    } catch (err) {
      const classified = classifyMicrophoneError(
        err,
        typeof window !== 'undefined' ? window.isSecureContext : true
      );
      setVoiceError(classified.message);
    }
  };

  const handleTogglePauseTts = () => {
    const audio = ttsAudioRef.current;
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

  const handlePlayTts = async (msg: ChatMessage) => {
    const androidBridge = getAndroidVoiceBridge();
    if (speakingId === msg.id) {
      androidBridge?.stopSpeaking?.();
      stopTtsPlayback();
      setSpeakingId(null);
      return;
    }
    if (!permissions.textToSpeech) {
      setVoiceError('Voice playback is disabled in Settings.');
      return;
    }
    const msgLang = msg.language?.language ?? 'english';
    const speechChunks = prepareNaturalSpeechChunks(msg.content, msgLang, 850, 4);
    if (speechChunks.length === 0) return;

    stopTtsPlayback();
    const myToken = ++playbackTokenRef.current;
    setSpeakingId(msg.id);
    setIsPaused(false);
    setVoiceError(null);

    const activeVoiceMod = voicePreferences?.voiceMod ?? 'natural_assistant';
    const exprProfile = detectVoiceExpressionProfile({
      responseText: msg.content,
      voiceModId: activeVoiceMod,
      language: msgLang,
    });
    const ttsLocale = getTtsSpeechLocale('auto', msg.language?.language, activeVoiceMod);
    const baseSpeed = voicePreferences?.speed ?? 1.0;
    const ttsSpeed = Math.max(0.85, Math.min(1.25, baseSpeed * exprProfile.rateMultiplier));
    const ttsPitch = Math.max(0.8, Math.min(1.2, (voicePreferences?.pitch ?? 1.0) + exprProfile.pitchOffset));
    const resolvedStyle = buildEmotionalSpeechStyle(activeVoiceMod, exprProfile.geminiStyle);

    if (androidBridge?.speak) {
      const joined = speechChunks.join(' ').slice(0, 2400);
      androidBridge.speak(joined, ttsLocale, ttsSpeed, ttsPitch, activeVoiceMod);
      window.setTimeout(() => {
        if (playbackTokenRef.current === myToken) {
          setSpeakingId((cur) => (cur === msg.id ? null : cur));
        }
      }, Math.max(4000, Math.min(30000, Math.round((joined.length / 13) * 1000 / Math.max(0.75, ttsSpeed)))));
      return;
    }

    const fetchChunkBlob = async (chunkText: string, chunkIdx: number, signal: AbortSignal): Promise<Blob> => {
      const cacheKey = `${msg.id}|${chunkIdx}|${activeVoiceMod}|${ttsLocale}|${chunkText.length}`;
      const cached = ttsClipCacheRef.current.get(cacheKey);
      if (cached) return cached;

      const res = await fetch('/api/audio/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          text: chunkText,
          voiceMod: activeVoiceMod,
          voice: voicePreferences?.voice,
          style: resolvedStyle,
          language: ttsLocale,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.base64Audio) {
        throw new Error(data.error || 'Speech synthesis failed');
      }
      const blobAsset = createAudioBlobUrlFromBase64(data.base64Audio, data.mimeType || 'audio/wav');
      if (!blobAsset) {
        throw new Error('Invalid audio payload received from server');
      }
      URL.revokeObjectURL(blobAsset.objectUrl);
      if (ttsClipCacheRef.current.size >= 24) {
        const oldestKey = ttsClipCacheRef.current.keys().next().value;
        if (oldestKey) ttsClipCacheRef.current.delete(oldestKey);
      }
      ttsClipCacheRef.current.set(cacheKey, blobAsset.blob);
      return blobAsset.blob;
    };

    const controller = new AbortController();
    ttsAbortRef.current = controller;
    let cloudFailureReason = 'Speech synthesis failed';

    try {
      let nextChunkPromise: Promise<Blob> | null = fetchChunkBlob(speechChunks[0], 0, controller.signal);

      for (let idx = 0; idx < speechChunks.length; idx += 1) {
        if (playbackTokenRef.current !== myToken) return;
        const blob = await nextChunkPromise!;
        if (playbackTokenRef.current !== myToken) return;

        // Lookahead prefetch next chunk while current chunk plays
        nextChunkPromise =
          idx + 1 < speechChunks.length
            ? fetchChunkBlob(speechChunks[idx + 1], idx + 1, controller.signal).catch((err) => {
                throw err;
              })
            : null;

        await new Promise<void>((resolve, reject) => {
          const objectUrl = URL.createObjectURL(blob);
          ttsObjectUrlRef.current = objectUrl;
          const audio = new Audio(objectUrl);
          audio.playbackRate = ttsSpeed;
          ttsAudioRef.current = audio;
          audio.onended = () => {
            if (ttsObjectUrlRef.current === objectUrl) {
              URL.revokeObjectURL(objectUrl);
              ttsObjectUrlRef.current = null;
            }
            ttsAudioRef.current = null;
            resolve();
          };
          audio.onerror = () => {
            if (ttsObjectUrlRef.current === objectUrl) {
              URL.revokeObjectURL(objectUrl);
              ttsObjectUrlRef.current = null;
            }
            ttsAudioRef.current = null;
            reject(new Error('Audio playback failed'));
          };
          void audio.play().catch(reject);
        });
      }

      if (playbackTokenRef.current === myToken) {
        stopTtsPlayback();
        setSpeakingId(null);
      }
      return;
    } catch (err) {
      if (controller.signal.aborted || playbackTokenRef.current !== myToken) {
        return;
      }
      cloudFailureReason = err instanceof Error ? err.message : cloudFailureReason;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const osVoices = window.speechSynthesis.getVoices();
          const diversity = inspectBrowserVoiceDiversity(osVoices, ttsLocale);
          const chosen = selectBestSpeechSynthesisVoice(osVoices, ttsLocale, activeVoiceMod);
          setVoiceError(
            `Cloud Neural TTS unavailable (${cloudFailureReason}). Using OS Browser Voice Fallback "${chosen?.name || 'default'}". ${diversity.limitedOsVoices ? diversity.summary : ''}`
          );
          for (const chunkText of speechChunks) {
            if (playbackTokenRef.current !== myToken) return;
            await new Promise<void>((resolve) => {
              const utter = new SpeechSynthesisUtterance(chunkText);
              utter.lang = ttsLocale;
              utter.rate = ttsSpeed;
              utter.pitch = ttsPitch;
              if (chosen) utter.voice = chosen;
              utter.onend = () => resolve();
              utter.onerror = () => resolve();
              window.speechSynthesis.speak(utter);
            });
          }
          if (playbackTokenRef.current === myToken) setSpeakingId(null);
          return;
        } catch {
          // Ignore browser speech fallback error
        }
      }
      setSpeakingId(null);
      setVoiceError(cloudFailureReason);
    }
  };

  const submitForm = async (overrideText?: string) => {
    const textToSend = (overrideText ?? input).trim();
    if ((!textToSend && attachments.length === 0) || isLoading) return;
    stopTtsPlayback();
    setSpeakingId(null);
    userScrolledUpRef.current = false;
    setHasTypedInSession(true);
    if (!overrideText) setInput('');
    const filesToSend = attachments;
    const libraryIdsToSend = pendingLibraryItems.map((i) => i.id);
    setAttachments([]);
    setVoiceError(null);
    await onSendMessage({
      message: textToSend || 'Analyze the attached context.',
      attachments: filesToSend,
      libraryItemIds: libraryIdsToSend.length > 0 ? libraryIdsToSend : undefined,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitForm();
    }
  };

  const handleSaveInsight = async (msg: ChatMessage) => {
    await onSaveToMemory({
      category: msg.routing?.category === 'planning_decision' ? 'decision' : 'knowledge',
      title: session.title && session.title !== 'New Intelligence Session' ? session.title.slice(0, 60) : 'Saved Conversation Note',
      content: msg.content.slice(0, 500),
    });
    setSavedNoticeId(msg.id);
    setTimeout(() => setSavedNoticeId(null), 2000);
  };

  const handleSubmitCorrection = async () => {
    if (!correctionTarget) return;
    await onSubmitFeedback({
      message: correctionTarget,
      rating: 'incorrect',
      correctionNote,
    });
    setFeedbackSent((prev) => ({ ...prev, [correctionTarget.id]: 'incorrect' }));
    setCorrectionTarget(null);
    setCorrectionNote('');
  };

  const showWelcomeSection =
    !hasTypedInSession &&
    shouldShowChatWelcome({
      messages: session.messages,
      draftInput: input,
      attachmentCount: attachments.length,
      isLoading: isLoading || Boolean(pendingUserMessage),
    });

  return (
    <div className="flex h-full flex-col bg-transparent text-[#F4F7F5]">
      {activeProjectName && (
        <div className="flex shrink-0 items-center justify-center border-b border-white/[0.06] bg-black/35 px-4 py-1.5 text-[11px] text-emerald-300/90 backdrop-blur-sm">
          <FolderOpen className="mr-1.5 h-3.5 w-3.5 text-teal-300" />
          <span>Isolated Project Context: {activeProjectName}</span>
        </div>
      )}

      {/* Conversation Thread */}
      <div
        ref={scrollContainerRef}
        onScroll={handleThreadScroll}
        className="flex-1 overflow-y-auto px-4 py-4 sm:px-8 sm:py-6"
      >
        <div
          className={`mx-auto max-w-3xl ${
            session.messages.length === 0 && !pendingUserMessage
              ? 'flex min-h-full flex-col justify-center'
              : 'space-y-6'
          }`}
        >
          {session.messages.length === 0 && !pendingUserMessage && (
            <div
              data-testid="omegax-welcome-section"
              data-visible={showWelcomeSection ? 'true' : 'false'}
              className={`flex flex-col items-center justify-center text-center transition-all duration-200 ease-out ${
                showWelcomeSection
                  ? 'visible opacity-100 scale-100 py-4 sm:py-8'
                  : 'pointer-events-none invisible h-0 max-h-0 overflow-hidden opacity-0 scale-95 py-0'
              }`}
              aria-hidden={!showWelcomeSection}
            >
              <div className="mb-8 flex items-center justify-center sm:mb-10">
                <AiOrb
                  state={isRecording ? 'listening' : isLoading ? 'thinking' : 'welcome'}
                  size="lg"
                />
              </div>

              <div className="glass-welcome-card relative w-full max-w-[540px] rounded-[24px] px-5 py-5 sm:px-8 sm:py-6">
                <div className="flex items-center justify-center gap-2.5 sm:gap-3">
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-teal-300 sm:h-6 sm:w-6"
                  >
                    <path
                      d="M12 2 L14.2 9.8 L22 12 L14.2 14.2 L12 22 L9.8 14.2 L2 12 L9.8 9.8 Z"
                      fill="currentColor"
                    />
                  </svg>
                  <h2 className="font-display text-lg font-medium tracking-tight text-white sm:text-[22px]">
                    <span>Hey there, </span>
                    <span className="bg-gradient-to-r from-teal-300 via-emerald-300 to-green-400 bg-clip-text font-semibold text-transparent">
                      I can help you today.
                    </span>
                  </h2>
                </div>

                <div className="mt-2.5 flex items-center justify-center gap-2.5">
                  <p className="text-[14px] text-white/80 sm:text-[15px]">
                    Ask anything... I&apos;m here to help you.
                  </p>
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-teal-300"
                  >
                    <path
                      d="M12 2 L14.2 9.8 L22 12 L14.2 14.2 L12 22 L9.8 14.2 L2 12 L9.8 9.8 Z"
                      fill="currentColor"
                    />
                  </svg>
                </div>
              </div>
            </div>
          )}

          {session.messages.length > 0 &&
            session.messages.map((msg, msgIndex) => {
              const isUser = msg.role === 'user';
              const isLatestAssistant =
                !isUser && msgIndex === session.messages.length - 1;
              const prevUserPrompt = isLatestAssistant
                ? [...session.messages.slice(0, msgIndex)]
                    .reverse()
                    .find((m) => m.role === 'user')?.content
                : undefined;

              if (isUser) {
                const isEditingThis = editingMsgId === msg.id;
                return (
                  <div key={msg.id} className="group flex flex-col items-end">
                    <div className="w-full max-w-[85%] rounded-2xl border border-emerald-400/25 bg-emerald-950/40 px-4 py-3 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-md">
                      {isEditingThis ? (
                        <div className="space-y-2.5">
                          <label htmlFor={`edit-msg-${msg.id}`} className="sr-only">
                            Edit message
                          </label>
                          <textarea
                            id={`edit-msg-${msg.id}`}
                            rows={3}
                            value={editingDraft}
                            onChange={(e) => setEditingDraft(e.target.value)}
                            className="w-full resize-y rounded-xl border border-teal-400/35 bg-black/50 px-3 py-2 text-sm text-white focus:border-teal-300 focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsgId(null);
                                setEditingDraft('');
                              }}
                              className="rounded-lg border border-white/[0.14] px-3 py-1 text-xs text-white/80 hover:bg-white/[0.08]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={!editingDraft.trim() || isLoading}
                              onClick={async () => {
                                const trimmed = editingDraft.trim();
                                if (!trimmed || !onEditMessage) return;
                                setEditingMsgId(null);
                                setEditingDraft('');
                                userScrolledUpRef.current = false;
                                await onEditMessage(msg.id, trimmed);
                              }}
                              className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
                            >
                              Save &amp; Regenerate
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
                            {msg.content}
                          </p>
                          {msg.editedAt && (
                            <div className="mt-1 text-[10px] text-white/45">Edited</div>
                          )}
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-emerald-100/80">
                              {msg.attachments.map((a, idx) => (
                                <span
                                  key={`${a.name}-${idx}`}
                                  className="rounded-lg border border-white/[0.12] bg-black/35 px-2 py-0.5 font-mono text-[11px] text-white/85"
                                >
                                  {a.name}
                                </span>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    {!isEditingThis && onEditMessage && !isLoading && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsgId(msg.id);
                          setEditingDraft(msg.content);
                        }}
                        aria-label="Edit message"
                        className="mt-1 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-white/45 opacity-80 transition-opacity hover:bg-white/[0.06] hover:text-white sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                );
              }

              return (
                <article
                  key={msg.id}
                  className="border-b border-white/[0.08] pb-6 last:border-b-0"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2 text-xs text-white/60">
                    <span className="font-display font-semibold tracking-tight text-emerald-200">
                      OMEGAX
                    </span>
                  </div>

                  {/* Clean Conversational Response */}
                  <div className="text-white/90">
                    <MarkdownRenderer content={msg.content} />
                  </div>

                  {/* Autonomous Agent 2.0 Live Workspace Card (only when autonomous workflow ran) */}
                  {msg.agentExecution && (
                    <AgentExecutionWidget
                      task={msg.agentExecution}
                      onApproveTask={onApproveAgentTask}
                      onCancelTask={onCancelAgentTask}
                    />
                  )}

                  {/* Action Confirmation Note for Device Requests (no internal architecture jargon) */}
                  {msg.androidActionPlan?.detected && (
                    <div className="glass-card mt-4 rounded-2xl p-3.5 text-xs text-white/85">
                      <div className="font-semibold text-white">
                        Confirmation Required Before Device Action
                      </div>
                      <p className="mt-1 text-white/65">{msg.androidActionPlan.summary}</p>
                    </div>
                  )}

                  {/* Consented Memory Suggestion */}
                  {msg.memorySuggestion && !suggestionState[msg.id] && (
                    <div className="glass-card mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-white">
                          Remember this preference or detail?
                        </div>
                        <p className="mt-0.5 truncate text-white/65">
                          {msg.memorySuggestion.content}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!msg.memorySuggestion) return;
                            await onSaveToMemory({
                              category: msg.memorySuggestion.category,
                              title: msg.memorySuggestion.title,
                              content: msg.memorySuggestion.content,
                            });
                            setSuggestionState((prev) => ({ ...prev, [msg.id]: 'saved' }));
                          }}
                          className="rounded-xl bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSuggestionState((prev) => ({ ...prev, [msg.id]: 'dismissed' }))
                          }
                          className="rounded-xl border border-white/[0.12] px-3 py-1.5 font-medium text-white/75 hover:bg-white/[0.08] hover:text-white transition-colors whitespace-nowrap shrink-0"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}

                  {msg.memorySuggestion && suggestionState[msg.id] === 'saved' && (
                    <div className="mt-3 text-xs font-medium text-emerald-300">
                      Saved to your personal memory.
                    </div>
                  )}

                  {/* Locally Generated Images & Videos (Zero External API Required) */}
                  {msg.generatedMedia && msg.generatedMedia.length > 0 && (
                    <div className="mt-4 border-t border-white/[0.08] pt-3">
                      <div className="mb-2 text-xs font-medium text-white/60">Generated Media</div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {msg.generatedMedia
                          .filter((m) => isSafeGeneratedMediaUrl(m.url))
                          .map((m) => (
                            <div
                              key={m.id}
                              className="glass-card overflow-hidden rounded-2xl"
                            >
                              {m.kind === 'image' ? (
                                <a
                                  href={m.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block bg-black/40"
                                >
                                  <img
                                    src={m.url}
                                    alt={m.title}
                                    className="max-h-[340px] w-full object-contain"
                                  />
                                </a>
                              ) : (
                                <video
                                  controls
                                  playsInline
                                  preload="metadata"
                                  src={m.url}
                                  className="max-h-[340px] w-full bg-black"
                                />
                              )}
                              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] px-3 py-2 text-xs">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 font-medium text-white">
                                    {m.kind === 'video' ? (
                                      <Film className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                                    ) : (
                                      <ImageIcon className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                                    )}
                                    <span className="truncate">{m.title}</span>
                                  </div>
                                  <div className="mt-0.5 font-mono text-[11px] text-white/50 tabular-nums">
                                    {m.width}×{m.height}
                                    {m.durationSec ? ` · ${m.durationSec}s` : ''} ·{' '}
                                    {m.kind === 'video' ? 'MP4' : 'PNG'} ·{' '}
                                    {Math.max(1, Math.round(m.sizeBytes / 1024))} KB
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const shareUrl =
                                        m.absoluteUrl ||
                                        (typeof window !== 'undefined'
                                          ? `${window.location.origin}${m.url}`
                                          : m.url);
                                      void navigator.clipboard?.writeText(shareUrl);
                                      setCopiedMediaId(m.id);
                                      setTimeout(() => setCopiedMediaId(null), 2000);
                                    }}
                                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/[0.12] bg-white/[0.06] px-2.5 py-1.5 font-medium text-white/85 hover:border-emerald-400/40 hover:text-white transition-colors whitespace-nowrap"
                                  >
                                    {copiedMediaId === m.id ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                    <span>{copiedMediaId === m.id ? 'Copied URL' : 'Copy URL'}</span>
                                  </button>
                                  {m.createUrl && isSafeGeneratedMediaUrl(m.createUrl) && (
                                    <a
                                      href={m.createUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1.5 font-medium text-emerald-200 hover:border-emerald-400/50 hover:text-white transition-colors whitespace-nowrap"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                      <span>Create URL</span>
                                    </a>
                                  )}
                                  <a
                                    href={m.url}
                                    download={`${m.id}.${m.kind === 'video' ? 'mp4' : 'png'}`}
                                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.06] px-2.5 py-1.5 font-medium text-white/85 hover:border-emerald-400/40 hover:text-white transition-colors whitespace-nowrap"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                    <span>{m.kind === 'video' ? 'Download MP4' : 'Download PNG'}</span>
                                  </a>
                                </div>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Automatic Data Analysis Charts */}
                  {msg.charts && msg.charts.length > 0 && (
                    <div className="mt-4 space-y-3 border-t border-white/[0.08] pt-3">
                      {msg.charts.map((chart) => (
                        <VisualChartCard key={chart.id} chart={chart} />
                      ))}
                    </div>
                  )}

                  {/* Honest Visual Notice (e.g. Paid Tier Disclosure for AI Image Gen) */}
                  {msg.visualNotice && (!msg.images || msg.images.length === 0) && (
                    <div className="mt-3 rounded-xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-100/90">
                      {msg.visualNotice}
                    </div>
                  )}

                  {/* Verified Visual References */}
                  {msg.images && msg.images.length > 0 && (
                    <div className="mt-4 border-t border-white/[0.08] pt-3" data-testid="message-visual-grid">
                      <div className="mb-2 flex items-center justify-between text-xs font-medium text-white/60">
                        <span>Visual References</span>
                        <span className="font-mono text-[10px] text-emerald-300/80">
                          {msg.images.length} selected
                        </span>
                      </div>
                      <div
                        className={`grid gap-2.5 ${
                          msg.images.length === 1
                            ? 'max-w-md grid-cols-1'
                            : msg.images.length === 2
                              ? 'grid-cols-1 sm:grid-cols-2'
                              : 'grid-cols-2 sm:grid-cols-3'
                        }`}
                      >
                        {msg.images
                          .filter(
                            (img) =>
                              (isSafeHttp(img.imageUrl) || isSafeGeneratedMediaUrl(img.imageUrl)) &&
                              (isSafeHttp(img.pageUrl) || isSafeGeneratedMediaUrl(img.pageUrl))
                          )
                          .slice(0, 4)
                          .map((img, idx) => {
                            const primarySrc = isSafeHttp(img.thumbnailUrl) || isSafeGeneratedMediaUrl(img.thumbnailUrl)
                              ? img.thumbnailUrl
                              : img.imageUrl;
                            const fallbackSrc =
                              img.imageUrl && img.imageUrl !== primarySrc ? img.imageUrl : undefined;
                            const primaryFailed = Boolean(failedThumbUrls[primarySrc]);
                            const activeSrc =
                              primaryFailed && fallbackSrc && !failedThumbUrls[fallbackSrc]
                                ? fallbackSrc
                                : primarySrc;
                            const fullyFailed = Boolean(failedThumbUrls[activeSrc]);
                            return (
                              <div
                                key={`${img.imageUrl}-${idx}`}
                                className="glass-card group overflow-hidden rounded-2xl transition-colors hover:border-emerald-400/35"
                              >
                                <a
                                  href={img.pageUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block aspect-[16/10] w-full overflow-hidden bg-[#09090B]"
                                >
                                  {!fullyFailed ? (
                                    <img
                                      src={activeSrc}
                                      alt={img.title}
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      onError={() =>
                                        setFailedThumbUrls((prev) => ({ ...prev, [activeSrc]: true }))
                                      }
                                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center text-[#71717A]">
                                      <ImageIcon className="h-5 w-5" />
                                    </div>
                                  )}
                                </a>
                                <div className="px-2.5 py-2">
                                  <a
                                    href={img.pageUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block truncate text-xs font-medium text-[#E4E4E7] hover:text-white"
                                    title={img.title}
                                  >
                                    {img.title}
                                  </a>
                                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#71717A]">
                                    <span className="truncate">
                                      {img.originType === 'ai_generated' ? 'AI Generated' : img.source}
                                    </span>
                                    <a
                                      href={img.imageUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex shrink-0 items-center gap-0.5 text-[#60A5FA] hover:text-[#93C5FD] hover:underline"
                                    >
                                      <span>Source</span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </a>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Verified Video Results */}
                  {msg.videos && msg.videos.length > 0 && (
                    <div className="mt-4 border-t border-white/[0.08] pt-3">
                      <div className="mb-2 text-xs font-medium text-white/60">Videos</div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {msg.videos
                          .filter((vid) => isSafeHttp(vid.videoUrl))
                          .slice(0, 4)
                          .map((vid, idx) => {
                            const hasThumb = isSafeHttp(vid.thumbnailUrl) && !failedThumbUrls[vid.thumbnailUrl!];
                            return (
                              <a
                                key={`${vid.videoUrl}-${idx}`}
                                href={vid.videoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="glass-card group flex items-stretch gap-3 overflow-hidden rounded-xl p-2 transition-colors hover:border-emerald-400/40"
                              >
                                <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-black/60 sm:w-32">
                                  {hasThumb ? (
                                    <img
                                      src={vid.thumbnailUrl}
                                      alt={vid.title}
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      onError={() =>
                                        setFailedThumbUrls((prev) => ({
                                          ...prev,
                                          [vid.thumbnailUrl!]: true,
                                        }))
                                      }
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center text-white/45">
                                      <Play className="h-5 w-5" />
                                    </div>
                                  )}
                                  <span
                                    aria-hidden="true"
                                    className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/40"
                                  >
                                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white">
                                      <Play className="h-3.5 w-3.5 fill-current" />
                                    </span>
                                  </span>
                                </div>
                                <div className="min-w-0 flex-1 py-0.5">
                                  <div className="line-clamp-2 text-xs font-medium text-white/90 group-hover:text-white">
                                    {vid.title}
                                  </div>
                                  <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-white/55">
                                    <span>{vid.channel || vid.source}</span>
                                    {vid.duration && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono tabular-nums">{vid.duration}</span>
                                      </>
                                    )}
                                    <span aria-hidden="true">·</span>
                                    <span className="text-emerald-300">{vid.source}</span>
                                  </div>
                                </div>
                              </a>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Explicitly Requested Navigation / Location Links Only */}
                  {msg.externalLinks && msg.externalLinks.length > 0 && (
                    <div className="mt-4 border-t border-white/[0.08] pt-3">
                      <div className="mb-2 text-xs font-medium text-white/60">
                        {msg.externalLinks.some((l) => l.service === 'google_maps')
                          ? 'Location & Navigation'
                          : 'Requested External Links'}
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {msg.externalLinks
                          .filter((link) => isSafeHttp(link.url))
                          .map((link, idx) => {
                            const serviceLabel =
                              link.service === 'google_maps'
                                ? 'Google Maps'
                                : link.service === 'brave_search'
                                  ? 'Brave Search'
                                  : link.service === 'perplexity_search'
                                    ? 'Perplexity'
                                    : 'Web Search';
                            return (
                              <a
                                key={`${link.service}-${link.url}-${idx}`}
                                href={link.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="glass-card group flex items-start justify-between gap-2.5 rounded-xl px-3 py-2.5 text-xs transition-colors hover:border-emerald-400/40"
                              >
                                <div className="flex min-w-0 items-start gap-2.5">
                                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300 group-hover:text-emerald-200">
                                    {link.service === 'google_maps' ? (
                                      <MapPin className="h-3.5 w-3.5" />
                                    ) : (
                                      <Search className="h-3.5 w-3.5" />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="truncate font-medium text-white/95 group-hover:text-white">
                                      {link.label}
                                    </div>
                                    <div className="mt-0.5 truncate text-[11px] text-white/50">
                                      {serviceLabel}
                                    </div>
                                  </div>
                                </div>
                                <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-white/45 group-hover:text-emerald-300" />
                              </a>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Context-Aware In-App Sources Inspector Trigger */}
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-4 border-t border-white/[0.08] pt-3">
                      <button
                        type="button"
                        onClick={() => setSourcesModalSources(msg.sources ?? null)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white/75 transition-colors hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-white"
                      >
                        <Globe className="h-3.5 w-3.5 text-emerald-300" />
                        <span>Sources ({msg.sources.length})</span>
                      </button>
                    </div>
                  )}

                  {/* Minimal Conversational Action Bar */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handlePlayTts(msg)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-white/60 hover:bg-white/[0.07] hover:text-white transition-colors whitespace-nowrap shrink-0"
                      aria-label={speakingId === msg.id ? 'Stop listening' : 'Listen to response'}
                    >
                      {speakingId === msg.id ? (
                        <Square className="h-3 w-3 fill-current text-amber-300" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                      <span>{speakingId === msg.id ? 'Stop' : 'Listen'}</span>
                    </button>

                    {speakingId === msg.id && (
                      <button
                        type="button"
                        onClick={handleTogglePauseTts}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-emerald-200 hover:bg-white/[0.1] hover:text-white transition-colors whitespace-nowrap shrink-0"
                        aria-label={isPaused ? 'Resume playback' : 'Pause playback'}
                      >
                        {isPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                        <span>{isPaused ? 'Resume' : 'Pause'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(msg.content);
                          setCopiedMsgId(msg.id);
                          setTimeout(() => setCopiedMsgId((cur) => (cur === msg.id ? null : cur)), 1800);
                        } catch {
                          setVoiceError('Clipboard permission blocked in this browser.');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-white/60 hover:bg-white/[0.07] hover:text-white transition-colors whitespace-nowrap shrink-0"
                      aria-label="Copy response"
                    >
                      {copiedMsgId === msg.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedMsgId === msg.id ? 'Copied' : 'Copy'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSaveInsight(msg)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-white/60 hover:bg-white/[0.07] hover:text-white transition-colors whitespace-nowrap shrink-0"
                      aria-label="Save note to memory"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>{savedNoticeId === msg.id ? 'Saved' : 'Save'}</span>
                    </button>

                    {onSaveToLibrary && (
                      <button
                        type="button"
                        onClick={async () => {
                          await onSaveToLibrary(msg);
                          setSavedLibraryId(msg.id);
                          setTimeout(() => setSavedLibraryId((cur) => (cur === msg.id ? null : cur)), 2000);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-white/60 hover:bg-white/[0.07] hover:text-white transition-colors whitespace-nowrap shrink-0"
                        aria-label="Save to library"
                      >
                        <Library className="h-3.5 w-3.5" />
                        <span>{savedLibraryId === msg.id ? 'In Library' : 'Library'}</span>
                      </button>
                    )}

                    {isLatestAssistant && prevUserPrompt && (
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => void submitForm(prevUserPrompt)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-white/60 hover:bg-white/[0.07] hover:text-white disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                        aria-label="Regenerate response"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Regenerate</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        await onSubmitFeedback({ message: msg, rating: 'helpful' });
                        setFeedbackSent((prev) => ({ ...prev, [msg.id]: 'helpful' }));
                      }}
                      className={`rounded-lg p-1.5 transition-colors ${
                        feedbackSent[msg.id] === 'helpful'
                          ? 'text-emerald-300'
                          : 'text-white/60 hover:bg-white/[0.07] hover:text-white'
                      }`}
                      aria-label="Helpful response"
                    >
                      <ThumbsUp className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCorrectionTarget(msg);
                        setCorrectionNote('');
                      }}
                      className={`rounded-lg p-1.5 transition-colors ${
                        feedbackSent[msg.id] === 'incorrect'
                          ? 'text-red-400'
                          : 'text-white/60 hover:bg-white/[0.07] hover:text-white'
                      }`}
                      aria-label="Suggest improvement"
                    >
                      <ThumbsDown className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Smart Next-Question Follow-Ups */}
                  {isLatestAssistant &&
                    !isLoading &&
                    msg.suggestedFollowUps &&
                    msg.suggestedFollowUps.length > 0 && (
                      <div className="mt-4 border-t border-white/[0.07] pt-3">
                        <div className="mb-2 text-[11px] font-medium text-white/50">
                          Continue exploring
                        </div>
                        <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap">
                          {msg.suggestedFollowUps.map((followUp) => (
                            <button
                              key={followUp}
                              type="button"
                              onClick={() => void submitForm(followUp)}
                              className="glass-card inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-left text-xs text-white/85 hover:border-emerald-400/35 hover:text-white transition-all"
                            >
                              <ArrowRight className="h-3 w-3 shrink-0 text-emerald-300" />
                              <span>{followUp}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                </article>
              );
            })}

          {pendingUserMessage && (
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl border border-teal-400/25 bg-emerald-950/45 px-4 py-3 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-md">
                <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{pendingUserMessage}</p>
              </div>
            </div>
          )}

          {isLoading && (
            <article className="pb-4">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs text-white/65">
                <span className="font-display font-semibold tracking-tight text-teal-300">
                  OMEGAX
                </span>
                <button
                  type="button"
                  onClick={() => void onCancelGeneration()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/[0.12] transition-colors whitespace-nowrap shrink-0"
                >
                  <Square className="h-2.5 w-2.5 fill-current" />
                  <span>Stop</span>
                </button>
              </div>
              {streamingText ? (
                <div className="text-white/90">
                  <MarkdownRenderer content={streamingText} />
                </div>
              ) : (
                <div
                  data-testid="omegax-activity-indicator"
                  className="glass-card inline-flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs text-white/85"
                >
                  <Loader2 className="h-4 w-4 animate-spin text-teal-300" />
                  <span>{streamingPhase || 'Understanding your question...'}</span>
                </div>
              )}
            </article>
          )}

          {(error || voiceError) && (
            <div className="flex items-start justify-between gap-3 rounded-2xl border border-red-400/30 bg-red-950/40 px-4 py-3 text-sm text-red-100 backdrop-blur-md">
              <span>{error || voiceError}</span>
              {voiceError && !error && (
                <button
                  type="button"
                  onClick={() => setVoiceError(null)}
                  aria-label="Dismiss voice notice"
                  className="shrink-0 rounded p-0.5 text-red-200 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
          <div ref={threadEndRef} />
        </div>
      </div>

      {/* Feedback Modal */}
      {correctionTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Suggest improvement"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="glass-panel w-full max-w-md rounded-2xl p-5">
            <h3 className="font-display text-base font-semibold text-white">
              Suggest Improvement
            </h3>
            <p className="mt-1 text-xs text-white/65">
              Share what could be clearer or more accurate so future replies adapt smoothly.
            </p>
            <label htmlFor="correction-note" className="mt-3 block text-xs font-medium text-white/80">
              Details
            </label>
            <textarea
              id="correction-note"
              rows={3}
              value={correctionNote}
              onChange={(e) => setCorrectionNote(e.target.value)}
              placeholder="What should be improved?"
              className="mt-1.5 w-full rounded-xl border border-white/[0.12] bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="rounded-xl border border-white/[0.12] px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/[0.08]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmitCorrection}
                className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Minimal Frosted Glass Message Input Capsule */}
      <div className="px-3 pb-3 pt-1 sm:px-6 sm:pb-4">
        <div className="mx-auto max-w-3xl">
          {(attachments.length > 0 || pendingLibraryItems.length > 0) && (
            <div className="mb-2 flex flex-wrap gap-2">
              {pendingLibraryItems.map((libItem) => (
                <div
                  key={libItem.id}
                  className="glass-card inline-flex items-center gap-2 rounded-xl border border-teal-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-100"
                >
                  <Library className="h-3 w-3 text-teal-300" />
                  <span className="max-w-[200px] truncate">{libItem.title}</span>
                  {onRemovePendingLibraryItem && (
                    <button
                      type="button"
                      onClick={() => onRemovePendingLibraryItem(libItem.id)}
                      aria-label={`Remove ${libItem.title}`}
                      className="text-white/60 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {attachments.map((att, idx) => (
                <div
                  key={`${att.name}-${idx}`}
                  className="glass-card inline-flex items-center gap-2 rounded-xl px-2.5 py-1 text-xs text-white/85"
                >
                  <span className="max-w-[200px] truncate">{att.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${att.name}`}
                    className="text-white/50 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="glass-dock flex items-center gap-2 rounded-full px-2.5 py-1.5 transition-all focus-within:border-teal-400/55 focus-within:shadow-[0_14px_38px_-14px_rgba(20,184,166,0.5)]">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.md,.json,image/*"
              multiple
              className="hidden"
              onChange={handleFilePick}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-teal-400/30 bg-white/[0.06] text-white/85 transition-colors hover:border-teal-300/60 hover:bg-teal-500/15 hover:text-white"
              aria-label="Attach file or image"
            >
              <Plus className="h-4 w-4" />
            </button>

            <label htmlFor="omegax-chat-input" className="sr-only">
              Type a message
            </label>
            <textarea
              id="omegax-chat-input"
              rows={1}
              value={input}
              onChange={(e) => {
                const val = e.target.value;
                setInput(val);
                if (val.length > 0 && !hasTypedInSession) {
                  setHasTypedInSession(true);
                }
              }}
              onKeyDown={handleKeyDown}
              placeholder="Type a message..."
              className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent px-1.5 py-1.5 text-[15px] leading-snug text-white placeholder:text-white/45 focus:outline-none"
            />

            <button
              type="button"
              onClick={toggleVoiceRecording}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
                isRecording
                  ? 'border-red-400/60 bg-red-600 text-white'
                  : 'border-white/[0.14] bg-white/[0.05] text-white/80 hover:border-teal-400/45 hover:bg-white/[0.1] hover:text-white'
              }`}
              aria-label={isRecording ? 'Stop microphone' : 'Microphone input'}
            >
              {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            {isLoading ? (
              <button
                type="button"
                onClick={() => void onCancelGeneration()}
                aria-label="Stop response"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/12 text-white transition-all hover:bg-white/20"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => submitForm()}
                disabled={!input.trim() && attachments.length === 0 && pendingLibraryItems.length === 0}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 via-emerald-400 to-green-500 text-white shadow-[0_0_18px_rgba(45,212,191,0.65)] transition-all hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:shadow-none"
              >
                <SendHorizontal className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <SourcesDrawerModal
        open={Boolean(sourcesModalSources)}
        sources={sourcesModalSources ?? []}
        onClose={() => setSourcesModalSources(null)}
      />
    </div>
  );
}
