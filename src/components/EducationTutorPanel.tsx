import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Atom,
  BookOpen,
  Calculator,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  GraduationCap,
  Mic,
  MicOff,
  NotebookPen,
  Paperclip,
  Pause,
  Play,
  Send,
  Sparkles,
  Square,
  Target,
  Volume2,
} from 'lucide-react';
import {
  DocumentRecord,
  MathSolveResult,
  QuizQuestion,
  SmartNoteRecord,
  StudyPlanItem,
  TopicMastery,
} from '../engine/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface EducationTutorPanelProps {
  topicMastery: TopicMastery[];
  studyPlan: StudyPlanItem[];
  onRefreshState: () => Promise<void>;
  documents?: DocumentRecord[];
}

type EducationTab = 'tutor' | 'pdf' | 'math' | 'visualizer' | 'notes' | 'exam';
type ScienceExperimentId = 'projectile' | 'ohms_law' | 'bohr_atom' | 'photosynthesis';

const SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Computer Science',
  'Biology',
  'Economics',
  'English & Hindi Grammar',
];

const LEVELS = [
  'Class 9–10 Foundation',
  'Class 11–12 / JEE / NEET',
  'Undergraduate Engineering',
  'Competitive & Interview Prep',
];

const BOHR_ELEMENTS: Array<{ z: number; symbol: string; name: string }> = [
  { z: 1, symbol: 'H', name: 'Hydrogen' },
  { z: 2, symbol: 'He', name: 'Helium' },
  { z: 3, symbol: 'Li', name: 'Lithium' },
  { z: 4, symbol: 'Be', name: 'Beryllium' },
  { z: 5, symbol: 'B', name: 'Boron' },
  { z: 6, symbol: 'C', name: 'Carbon' },
  { z: 7, symbol: 'N', name: 'Nitrogen' },
  { z: 8, symbol: 'O', name: 'Oxygen' },
  { z: 9, symbol: 'F', name: 'Fluorine' },
  { z: 10, symbol: 'Ne', name: 'Neon' },
  { z: 11, symbol: 'Na', name: 'Sodium' },
  { z: 12, symbol: 'Mg', name: 'Magnesium' },
  { z: 13, symbol: 'Al', name: 'Aluminium' },
  { z: 14, symbol: 'Si', name: 'Silicon' },
  { z: 15, symbol: 'P', name: 'Phosphorus' },
  { z: 16, symbol: 'S', name: 'Sulfur' },
  { z: 17, symbol: 'Cl', name: 'Chlorine' },
  { z: 18, symbol: 'Ar', name: 'Argon' },
];

export function EducationTutorPanel({
  topicMastery,
  studyPlan,
  onRefreshState,
  documents: propDocuments,
}: EducationTutorPanelProps) {
  const [activeTab, setActiveTab] = useState<EducationTab>('tutor');
  const [subject, setSubject] = useState('Mathematics');
  const [level, setLevel] = useState('Class 11–12 / JEE / NEET');
  const [question, setQuestion] = useState('');
  const [attachment, setAttachment] = useState<{ name: string; mimeType: string; base64Data: string } | null>(null);
  const [tutorAnswer, setTutorAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  // Voice Learning (Mic STT + Tutor TTS playback)
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsUrlRef = useRef<string | null>(null);

  // PDF Tutor state
  const [storedDocs, setStoredDocs] = useState<DocumentRecord[]>(propDocuments ?? []);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [pdfUpload, setPdfUpload] = useState<{ name: string; base64Data: string } | null>(null);
  const [pdfQuestion, setPdfQuestion] = useState('');
  const [pdfMode, setPdfMode] = useState<'teach' | 'summary' | 'quiz'>('teach');
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfResult, setPdfResult] = useState<{
    documentName: string;
    pageCount: number;
    explanation: string;
    matchedPages: number[];
  } | null>(null);

  // Math Solver state
  const [mathProblem, setMathProblem] = useState('x^2 - 5x + 6 = 0');
  const [solvingMath, setSolvingMath] = useState(false);
  const [mathResult, setMathResult] = useState<
    (MathSolveResult & { verifiedDeterministic: boolean; usedAi: boolean }) | null
  >(null);

  // Science Visualizer state
  const [experiment, setExperiment] = useState<ScienceExperimentId>('projectile');
  const [simRunning, setSimRunning] = useState(true);
  const [simTick, setSimTick] = useState(0);
  // Projectile params
  const [angleDeg, setAngleDeg] = useState(45);
  const [velocityMs, setVelocityMs] = useState(24);
  const [gravityMs2, setGravityMs2] = useState(9.8);
  // Ohm's law params
  const [voltageV, setVoltageV] = useState(12);
  const [resistanceOhm, setResistanceOhm] = useState(20);
  // Bohr atom params
  const [atomicZ, setAtomicZ] = useState(6);
  // Photosynthesis params
  const [lightPct, setLightPct] = useState(75);
  const [co2Ppm, setCo2Ppm] = useState(420);

  // Smart Notes state
  const [notesTopic, setNotesTopic] = useState('Newton Laws of Motion');
  const [saveNotesMemory, setSaveNotesMemory] = useState(false);
  const [generatingNotes, setGeneratingNotes] = useState(false);
  const [smartNote, setSmartNote] = useState<SmartNoteRecord | null>(null);
  const [flippedCards, setFlippedCards] = useState<Record<number, boolean>>({});

  // Quiz & Exam Prep state
  const [quizTopic, setQuizTopic] = useState('Quadratic Equations');
  const [quizDifficulty, setQuizDifficulty] = useState('Intermediate');
  const [quizCount] = useState(4);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [quizResult, setQuizResult] = useState<{
    grade: {
      total: number;
      correct: number;
      scorePct: number;
      mistakes: Array<{ questionId: string; question: string; explanation: string }>;
    };
    mastery: TopicMastery;
  } | null>(null);

  const [examName, setExamName] = useState('JEE / Board Exam');
  const [examDate, setExamDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [dailyMinutes, setDailyMinutes] = useState(90);
  const [examRoadmap, setExamRoadmap] = useState<{
    examName: string;
    daysRemaining: number;
    weakTopics: Array<{ subject: string; topic: string; masteryScore: number }>;
    schedule: Array<{ dayLabel: string; focus: string; task: string; minutes: number }>;
  } | null>(null);
  const [loadingExam, setLoadingExam] = useState(false);

  // Study planner form
  const [planTopic, setPlanTopic] = useState('');
  const [planDate, setPlanDate] = useState(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [planMinutes, setPlanMinutes] = useState(45);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (propDocuments && propDocuments.length > 0) {
      setStoredDocs(propDocuments);
      if (!selectedDocId) setSelectedDocId(propDocuments[0].id);
      return;
    }
    fetch('/api/state')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.documents)) {
          setStoredDocs(d.documents);
          if (d.documents.length > 0 && !selectedDocId) {
            setSelectedDocId(d.documents[0].id);
          }
        }
      })
      .catch(() => {});
  }, [propDocuments, selectedDocId]);

  useEffect(() => {
    if (activeTab !== 'visualizer' || !simRunning) return;
    const timer = window.setInterval(() => {
      setSimTick((t) => (t + 1) % 3600);
    }, 50);
    return () => window.clearInterval(timer);
  }, [activeTab, simRunning]);

  const stopVoicePlayback = () => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.src = '';
      ttsAudioRef.current = null;
    }
    if (ttsUrlRef.current) {
      URL.revokeObjectURL(ttsUrlRef.current);
      ttsUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    setIsSpeaking(false);
  };

  useEffect(() => {
    return () => {
      stopVoicePlayback();
    };
  }, []);

  const speakLessonText = async (rawText: string) => {
    if (!rawText.trim()) return;
    if (isSpeaking) {
      stopVoicePlayback();
      return;
    }
    setIsSpeaking(true);
    const spokenSample = rawText.replace(/[#*`>_]/g, ' ').slice(0, 750);
    try {
      const res = await fetch('/api/audio/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: spokenSample }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.audioBase64 && data.mimeType) {
          const byteStr = atob(data.audioBase64);
          const bytes = new Uint8Array(byteStr.length);
          for (let i = 0; i < byteStr.length; i += 1) bytes[i] = byteStr.charCodeAt(i);
          const blob = new Blob([bytes], { type: data.mimeType });
          const url = URL.createObjectURL(blob);
          ttsUrlRef.current = url;
          const audio = new Audio(url);
          ttsAudioRef.current = audio;
          audio.onended = () => stopVoicePlayback();
          audio.onerror = () => stopVoicePlayback();
          await audio.play();
          return;
        }
      }
    } catch {
      // Fallback to browser Web Speech API
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(spokenSample);
      utter.onend = () => setIsSpeaking(false);
      utter.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utter);
    } else {
      setIsSpeaking(false);
    }
  };

  const toggleVoiceQuestion = async () => {
    if (isRecordingVoice) {
      mediaRecorderRef.current?.stop();
      setIsRecordingVoice(false);
      return;
    }
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is unavailable in this browser context.');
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
        const reader = new FileReader();
        reader.onload = async () => {
          const raw = String(reader.result || '');
          const base64Data = raw.includes(',') ? raw.split(',')[1] : raw;
          try {
            const res = await fetch('/api/audio/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                audioBase64: base64Data,
                mimeType: blob.type || 'audio/webm',
              }),
            });
            const data = await res.json();
            if (res.ok && data.transcript) {
              setQuestion((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript));
            } else {
              setError(data.error || 'Voice transcription returned no text.');
            }
          } catch {
            setError('Failed to transcribe voice input.');
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
    } catch {
      setError('Microphone permission denied or unavailable.');
    }
  };

  const handleAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const base64Data = raw.includes(',') ? raw.split(',')[1] : raw;
      setAttachment({
        name: file.name,
        mimeType: file.type || 'image/png',
        base64Data,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handlePdfUploadSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const base64Data = raw.includes(',') ? raw.split(',')[1] : raw;
      setPdfUpload({ name: file.name, base64Data });
      setSelectedDocId('');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAskTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/education/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject,
          level,
          question: question.trim(),
          attachment: attachment
            ? { mimeType: attachment.mimeType, base64Data: attachment.base64Data }
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Tutor request failed.');
      setTutorAnswer(data.explanation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tutor request failed.');
    } finally {
      setAsking(false);
    }
  };

  const handleRunPdfTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadingPdf) return;
    if (!selectedDocId && !pdfUpload) {
      setError('Please select a stored PDF/document or upload a PDF file.');
      return;
    }
    setLoadingPdf(true);
    setError(null);
    try {
      const res = await fetch('/api/education/pdf-tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: selectedDocId || undefined,
          pdfBase64: pdfUpload?.base64Data,
          fileName: pdfUpload?.name,
          question: pdfQuestion.trim() || undefined,
          mode: pdfMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PDF Tutor failed.');
      setPdfResult(data);
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF Tutor failed.');
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleSolveMath = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mathProblem.trim() || solvingMath) return;
    setSolvingMath(true);
    setError(null);
    try {
      const res = await fetch('/api/education/math-solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ problem: mathProblem.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Math solver failed.');
      setMathResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Math solver failed.');
    } finally {
      setSolvingMath(false);
    }
  };

  const handleGenerateSmartNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notesTopic.trim() || generatingNotes) return;
    setGeneratingNotes(true);
    setError(null);
    setNotice(null);
    setFlippedCards({});
    try {
      const res = await fetch('/api/education/smart-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject,
          topic: notesTopic.trim(),
          documentId: selectedDocId || undefined,
          saveToMemory: saveNotesMemory,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Smart notes generation failed.');
      setSmartNote(data.note);
      if (data.savedMemoryId) {
        setNotice('Smart Notes saved to your Long-Term Knowledge Memory.');
        await onRefreshState();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Smart notes generation failed.');
    } finally {
      setGeneratingNotes(false);
    }
  };

  const handleDownloadNotesMd = () => {
    if (!smartNote) return;
    const blob = new Blob([smartNote.markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${smartNote.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-notes.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleBuildExamPrep = async (addToStudyPlan: boolean) => {
    if (loadingExam) return;
    setLoadingExam(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/education/exam-prep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examName,
          examDate,
          dailyMinutes,
          addToStudyPlan,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Exam prep builder failed.');
      setExamRoadmap(data.roadmap);
      if (data.syncedToStudyPlan) {
        setNotice('Added top priority exam sessions to your Study Planner.');
        await onRefreshState();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Exam prep builder failed.');
    } finally {
      setLoadingExam(false);
    }
  };

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quizTopic.trim() || generatingQuiz) return;
    setGeneratingQuiz(true);
    setError(null);
    setQuizResult(null);
    setAnswers({});
    try {
      const res = await fetch('/api/education/quiz/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject,
          topic: quizTopic.trim(),
          difficulty: quizDifficulty,
          count: quizCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Quiz generation failed.');
      setQuestions(Array.isArray(data.questions) ? data.questions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quiz generation failed.');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (questions.length === 0) return;
    const res = await fetch('/api/education/quiz/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject,
        topic: quizTopic.trim(),
        questions,
        answers,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setQuizResult(data);
      await onRefreshState();
    }
  };

  const handleAddStudyPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTopic.trim()) return;
    const res = await fetch('/api/education/study-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject,
        topic: planTopic.trim(),
        targetDate: planDate,
        durationMinutes: planMinutes,
      }),
    });
    if (res.ok) {
      setPlanTopic('');
      await onRefreshState();
    }
  };

  // Computed physics/chemistry values for Science Visualizer
  const projectileStats = useMemo(() => {
    const rad = (angleDeg * Math.PI) / 180;
    const vx = velocityMs * Math.cos(rad);
    const vy = velocityMs * Math.sin(rad);
    const tFlight = (2 * vy) / gravityMs2;
    const maxHeight = (vy * vy) / (2 * gravityMs2);
    const range = vx * tFlight;
    const progress = ((simTick % 80) / 80);
    const curT = progress * tFlight;
    const curX = vx * curT;
    const curY = Math.max(0, vy * curT - 0.5 * gravityMs2 * curT * curT);
    const scaleX = range > 0 ? 440 / Math.max(range, 20) : 1;
    const scaleY = maxHeight > 0 ? 150 / Math.max(maxHeight, 10) : 1;
    const pts: string[] = [];
    for (let i = 0; i <= 32; i += 1) {
      const t = (i / 32) * tFlight;
      const x = 35 + vx * t * scaleX;
      const y = 200 - Math.max(0, vy * t - 0.5 * gravityMs2 * t * t) * scaleY;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return {
      tFlight,
      maxHeight,
      range,
      points: pts.join(' '),
      ballX: 35 + curX * scaleX,
      ballY: 200 - curY * scaleY,
    };
  }, [angleDeg, velocityMs, gravityMs2, simTick]);

  const ohmsStats = useMemo(() => {
    const currentA = voltageV / Math.max(1, resistanceOhm);
    const powerW = voltageV * currentA;
    return { currentA, powerW };
  }, [voltageV, resistanceOhm]);

  const bohrStats = useMemo(() => {
    const el = BOHR_ELEMENTS.find((e) => e.z === atomicZ) ?? BOHR_ELEMENTS[5];
    const shell1 = Math.min(2, atomicZ);
    const shell2 = Math.min(8, Math.max(0, atomicZ - 2));
    const shell3 = Math.max(0, atomicZ - 10);
    const shells = [shell1, shell2, shell3].filter((c) => c > 0);
    return { ...el, shells, valence: shells[shells.length - 1] ?? 0 };
  }, [atomicZ]);

  const photoStats = useMemo(() => {
    const lightFactor = lightPct / 100;
    const co2Factor = Math.min(1, co2Ppm / 450);
    const ratePct = Math.round(Math.min(lightFactor, co2Factor) * 100);
    return { ratePct };
  }, [lightPct, co2Ppm]);

  return (
    <div className="h-full overflow-y-auto px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Education, Interactive Science Labs &amp; Personal Tutor
            </h2>
            <p className="mt-1 text-sm text-white/60">
              AI Personal Tutor, Voice Learning, PDF Tutor, Verified Math Solver, Science Visualizers, Smart Notes, Quiz Generator &amp; Exam Prep.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'tutor', label: 'AI & Voice Tutor', icon: GraduationCap },
                { id: 'pdf', label: 'PDF Tutor', icon: FileText },
                { id: 'math', label: 'Math Solver', icon: Calculator },
                { id: 'visualizer', label: 'Science Visualizer', icon: Atom },
                { id: 'notes', label: 'Smart Notes', icon: NotebookPen },
                { id: 'exam', label: 'Quiz & Exam Prep', icon: Target },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    activeTab === tab.id
                      ? 'border-emerald-500 bg-emerald-600 text-white'
                      : 'border-white/[0.12] bg-white/[0.05] text-white/75 hover:border-emerald-400/40 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-2xl border border-red-400/35 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Main Learning Workspace */}
          <div className="space-y-6 lg:col-span-8">
            {/* TAB 1: AI PERSONAL TUTOR + VOICE LEARNING */}
            {activeTab === 'tutor' && (
              <section className="glass-card space-y-4 rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="h-4 w-4 text-emerald-300" />
                    <h3 className="font-display text-sm font-semibold text-white">
                      AI Personal Tutor &amp; Voice Learning
                    </h3>
                  </div>
                  <span className="text-[11px] text-white/55">
                    Hindi · Hinglish · English Speech Input &amp; Listen
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="tutor-subject" className="block text-xs font-medium text-white/70">
                      Subject
                    </label>
                    <select
                      id="tutor-subject"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-sm text-white focus:border-emerald-400/60 focus:outline-none"
                    >
                      {SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tutor-level" className="block text-xs font-medium text-white/70">
                      Academic Level
                    </label>
                    <select
                      id="tutor-level"
                      value={level}
                      onChange={(e) => setLevel(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-sm text-white focus:border-emerald-400/60 focus:outline-none"
                    >
                      {LEVELS.map((lv) => (
                        <option key={lv} value={lv}>
                          {lv}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <form onSubmit={handleAskTutor} className="space-y-2.5">
                  <textarea
                    id="tutor-question"
                    rows={3}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder='Speak or type in English, Hindi, or Hinglish (e.g., "Newton ke second law ko everyday example se samjhao")...'
                    className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={handleAttach}
                      />
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white/80 hover:border-emerald-400/40 hover:text-white"
                      >
                        <Paperclip className="h-3.5 w-3.5 text-emerald-300" />
                        <span>{attachment ? attachment.name : 'Attach Photo / PDF'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={toggleVoiceQuestion}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                          isRecordingVoice
                            ? 'border-red-400/60 bg-red-600/30 text-red-200'
                            : 'border-white/[0.12] bg-white/[0.04] text-white/80 hover:border-emerald-400/40'
                        }`}
                      >
                        {isRecordingVoice ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5 text-emerald-300" />}
                        <span>{isRecordingVoice ? 'Stop Recording' : 'Voice Question'}</span>
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={!question.trim() || asking}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{asking ? 'Teaching...' : 'Explain Concept'}</span>
                    </button>
                  </div>
                </form>

                {tutorAnswer && (
                  <div className="space-y-3 border-t border-white/[0.08] pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-emerald-300">Tutor Lesson</span>
                      <button
                        type="button"
                        onClick={() => void speakLessonText(tutorAnswer)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-xs text-white/80 hover:border-emerald-400/40"
                      >
                        {isSpeaking ? <Square className="h-3 w-3 text-amber-300" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-300" />}
                        <span>{isSpeaking ? 'Stop Audio' : 'Listen to Lesson'}</span>
                      </button>
                    </div>
                    <MarkdownRenderer content={tutorAnswer} />
                  </div>
                )}
              </section>
            )}

            {/* TAB 2: PDF TUTOR */}
            {activeTab === 'pdf' && (
              <section className="glass-card space-y-4 rounded-2xl p-5">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    PDF &amp; Textbook Chapter Tutor
                  </h3>
                  <p className="mt-0.5 text-xs text-white/60">
                    Upload a PDF chapter or select from indexed documents to ask doubts, generate summaries, or test comprehension.
                  </p>
                </div>

                <form onSubmit={handleRunPdfTutor} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="pdf-stored" className="block text-xs font-medium text-white/70">
                        Indexed Library Documents ({storedDocs.length})
                      </label>
                      <select
                        id="pdf-stored"
                        value={selectedDocId}
                        onChange={(e) => {
                          setSelectedDocId(e.target.value);
                          if (e.target.value) setPdfUpload(null);
                        }}
                        className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-xs text-white"
                      >
                        <option value="">-- Select stored document --</option>
                        {storedDocs.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.pageCount}p)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="block text-xs font-medium text-white/70">Or Upload New PDF / Text</span>
                      <input
                        ref={pdfInputRef}
                        type="file"
                        accept=".pdf,.txt,.md"
                        className="hidden"
                        onChange={handlePdfUploadSelect}
                      />
                      <button
                        type="button"
                        onClick={() => pdfInputRef.current?.click()}
                        className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-white/[0.04] px-3 py-2 text-xs text-white/80 hover:border-emerald-400/50"
                      >
                        <FileText className="h-3.5 w-3.5 text-emerald-300" />
                        <span className="truncate">{pdfUpload ? pdfUpload.name : 'Choose PDF / Chapter File'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(['teach', 'summary', 'quiz'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPdfMode(m)}
                        className={`rounded-lg border px-3 py-1 text-xs capitalize ${
                          pdfMode === m
                            ? 'border-emerald-400 bg-emerald-600 text-white'
                            : 'border-white/[0.12] bg-white/[0.04] text-white/75'
                        }`}
                      >
                        {m === 'teach' ? 'Teach Concept' : m === 'summary' ? 'Chapter Summary' : 'Quick Check Quiz'}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={pdfQuestion}
                      onChange={(e) => setPdfQuestion(e.target.value)}
                      placeholder="Ask a question about this PDF (optional for Summary/Teach)..."
                      className="min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={loadingPdf}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{loadingPdf ? 'Reading PDF...' : 'Study PDF'}</span>
                    </button>
                  </div>
                </form>

                {pdfResult && (
                  <div className="space-y-2 border-t border-white/[0.08] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/60">
                      <span>
                        <strong className="text-white">{pdfResult.documentName}</strong> · {pdfResult.pageCount} page(s)
                        {pdfResult.matchedPages.length > 0 ? ` · Referenced pages: ${pdfResult.matchedPages.join(', ')}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => void speakLessonText(pdfResult.explanation)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-white/80"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
                        <span>{isSpeaking ? 'Stop Audio' : 'Listen'}</span>
                      </button>
                    </div>
                    <MarkdownRenderer content={pdfResult.explanation} />
                  </div>
                )}
              </section>
            )}

            {/* TAB 3: MATH SOLVER */}
            {activeTab === 'math' && (
              <section className="glass-card space-y-4 rounded-2xl p-5">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    Verified Math Solver (Arithmetic, Algebra &amp; Word Problems)
                  </h3>
                  <p className="mt-0.5 text-xs text-white/60">
                    Combines exact deterministic equation solving with step-by-step derivations and common-mistake checks.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    '2x + 6 = 14',
                    'x^2 - 5x + 6 = 0',
                    '15% of 240',
                    '(18 + 6) * 3 - 4',
                  ].map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => setMathProblem(ex)}
                      className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-white/80 hover:border-emerald-400/40"
                    >
                      {ex}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleSolveMath} className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={mathProblem}
                    onChange={(e) => setMathProblem(e.target.value)}
                    placeholder="Enter equation, expression, or math question..."
                    aria-label="Math problem"
                    className="min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 font-mono text-sm text-white focus:border-emerald-400/60 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!mathProblem.trim() || solvingMath}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Calculator className="h-3.5 w-3.5" />
                    <span>{solvingMath ? 'Solving...' : 'Solve Step-by-Step'}</span>
                  </button>
                </form>

                {mathResult && (
                  <div className="space-y-3 rounded-xl border border-white/[0.1] bg-[#040907]/85 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-300">
                        Final Answer: <span className="font-mono text-sm text-white">{mathResult.finalAnswer}</span>
                      </span>
                      <span className="font-mono text-[11px] text-white/60">
                        {mathResult.verifiedDeterministic ? 'Verified Deterministic Engine' : 'AI Reasoned'}
                      </span>
                    </div>
                    {mathResult.steps.length > 0 && (
                      <ol className="list-decimal space-y-1.5 pl-4 text-white/85">
                        {mathResult.steps.map((st, idx) => (
                          <li key={idx}>{st}</li>
                        ))}
                      </ol>
                    )}
                    <div className="rounded-lg border border-amber-400/25 bg-amber-950/25 p-2.5 text-amber-100">
                      <strong>Watch Out:</strong> {mathResult.commonMistakeWarning}
                    </div>
                    <div className="text-white/70">
                      <strong>Practice Next:</strong> {mathResult.practiceProblem}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* TAB 4: INTERACTIVE SCIENCE VISUALIZER */}
            {activeTab === 'visualizer' && (
              <section className="glass-card space-y-4 rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-white">
                      Interactive Science Simulation Lab
                    </h3>
                    <p className="text-xs text-white/55">
                      Manipulate parameters with real units and observe live Physics, Chemistry, and Biology behavior.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSimRunning((r) => !r)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:border-emerald-400/45"
                  >
                    {simRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{simRunning ? 'Pause' : 'Play'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'projectile', label: 'Projectile Motion' },
                      { id: 'ohms_law', label: "Ohm's Law Circuit" },
                      { id: 'bohr_atom', label: 'Atomic Bohr Model' },
                      { id: 'photosynthesis', label: 'Photosynthesis Rate' },
                    ] as const
                  ).map((exp) => (
                    <button
                      key={exp.id}
                      type="button"
                      onClick={() => setExperiment(exp.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                        experiment === exp.id
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-white/[0.12] bg-white/[0.04] text-white/75 hover:text-white'
                      }`}
                    >
                      {exp.label}
                    </button>
                  ))}
                </div>

                {/* Experiment 1: Projectile Motion */}
                {experiment === 'projectile' && (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-white/[0.08] bg-[#040907] p-3">
                      <svg viewBox="0 0 500 225" className="w-full h-56">
                        <line x1="25" y1="200" x2="480" y2="200" stroke="#334155" strokeWidth="1.5" />
                        <line x1="35" y1="20" x2="35" y2="205" stroke="#334155" strokeWidth="1.5" />
                        <polyline
                          fill="none"
                          stroke="#10b981"
                          strokeWidth="2.5"
                          strokeDasharray="4 3"
                          points={projectileStats.points}
                        />
                        <circle
                          cx={projectileStats.ballX}
                          cy={projectileStats.ballY}
                          r="7"
                          fill="#34d399"
                          stroke="#ecfdf5"
                          strokeWidth="1.5"
                        />
                        <text x="44" y="34" fill="#94a3b8" fontSize="11">
                          Range R = {projectileStats.range.toFixed(1)} m · Max Height H = {projectileStats.maxHeight.toFixed(1)} m · Time T = {projectileStats.tFlight.toFixed(2)} s
                        </text>
                      </svg>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-white/75">Angle (θ)</span>
                          <span className="font-mono tabular-nums text-emerald-300">{angleDeg}°</span>
                        </div>
                        <input type="range" min={10} max={80} value={angleDeg} onChange={(e) => setAngleDeg(Number(e.target.value))} className="w-full accent-emerald-500" />
                      </label>
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-white/75">Velocity (v₀)</span>
                          <span className="font-mono tabular-nums text-emerald-300">{velocityMs} m/s</span>
                        </div>
                        <input type="range" min={5} max={40} value={velocityMs} onChange={(e) => setVelocityMs(Number(e.target.value))} className="w-full accent-emerald-500" />
                      </label>
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-white/75">Gravity (g)</span>
                          <span className="font-mono tabular-nums text-emerald-300">{gravityMs2} m/s²</span>
                        </div>
                        <input type="range" min={1.6} max={20} step={0.2} value={gravityMs2} onChange={(e) => setGravityMs2(Number(e.target.value))} className="w-full accent-emerald-500" />
                      </label>
                    </div>
                  </div>
                )}

                {/* Experiment 2: Ohm's Law Circuit */}
                {experiment === 'ohms_law' && (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-white/[0.08] bg-[#040907] p-3">
                      <svg viewBox="0 0 500 200" className="w-full h-48">
                        <rect x="90" y="45" width="320" height="110" rx="14" fill="none" stroke="#334155" strokeWidth="3" />
                        <rect x="65" y="76" width="50" height="48" rx="6" fill="#0f172a" stroke="#10b981" strokeWidth="2" />
                        <text x="90" y="104" textAnchor="middle" fill="#34d399" fontSize="12" fontWeight="bold">
                          {voltageV}V
                        </text>
                        <rect x="210" y="31" width="80" height="28" rx="6" fill="#0f172a" stroke="#f59e0b" strokeWidth="2" />
                        <text x="250" y="49" textAnchor="middle" fill="#fcd34d" fontSize="11" fontWeight="bold">
                          R = {resistanceOhm} Ω
                        </text>
                        {[0, 1, 2, 3, 4, 5].map((i) => {
                          const phase = ((simTick * Math.max(0.4, ohmsStats.currentA * 2) + i * 140) % 860) / 860;
                          let cx = 90;
                          let cy = 45;
                          if (phase < 0.37) {
                            cx = 90 + (phase / 0.37) * 320;
                            cy = 45;
                          } else if (phase < 0.5) {
                            cx = 410;
                            cy = 45 + ((phase - 0.37) / 0.13) * 110;
                          } else if (phase < 0.87) {
                            cx = 410 - ((phase - 0.5) / 0.37) * 320;
                            cy = 155;
                          } else {
                            cx = 90;
                            cy = 155 - ((phase - 0.87) / 0.13) * 110;
                          }
                          return <circle key={i} cx={cx} cy={cy} r="4.5" fill="#34d399" />;
                        })}
                        <text x="250" y="106" textAnchor="middle" fill="#e2e8f0" fontSize="13">
                          Current I = V / R = {ohmsStats.currentA.toFixed(2)} A · Power P = {ohmsStats.powerW.toFixed(2)} W
                        </text>
                      </svg>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-white/75">Voltage (V)</span>
                          <span className="font-mono tabular-nums text-emerald-300">{voltageV} V</span>
                        </div>
                        <input type="range" min={1} max={24} value={voltageV} onChange={(e) => setVoltageV(Number(e.target.value))} className="w-full accent-emerald-500" />
                      </label>
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-white/75">Resistance (R)</span>
                          <span className="font-mono tabular-nums text-amber-300">{resistanceOhm} Ω</span>
                        </div>
                        <input type="range" min={5} max={100} value={resistanceOhm} onChange={(e) => setResistanceOhm(Number(e.target.value))} className="w-full accent-emerald-500" />
                      </label>
                    </div>
                  </div>
                )}

                {/* Experiment 3: Atomic Bohr Model */}
                {experiment === 'bohr_atom' && (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-white/[0.08] bg-[#040907] p-3">
                      <svg viewBox="0 0 500 220" className="w-full h-56">
                        <circle cx="190" cy="110" r="18" fill="#10b981" opacity="0.9" />
                        <text x="190" y="114" textAnchor="middle" fill="#04120d" fontSize="12" fontWeight="bold">
                          {bohrStats.symbol}
                        </text>
                        {bohrStats.shells.map((electronCount, shellIdx) => {
                          const radius = 38 + shellIdx * 28;
                          return (
                            <g key={shellIdx}>
                              <circle cx="190" cy="110" r={radius} fill="none" stroke="#334155" strokeWidth="1.5" />
                              {Array.from({ length: electronCount }).map((_, eIdx) => {
                                const theta =
                                  (eIdx / electronCount) * Math.PI * 2 +
                                  simTick * (0.04 / (shellIdx + 1));
                                const ex = 190 + radius * Math.cos(theta);
                                const ey = 110 + radius * Math.sin(theta);
                                return <circle key={eIdx} cx={ex} cy={ey} r="4" fill="#34d399" />;
                              })}
                            </g>
                          );
                        })}
                        <text x="315" y="75" fill="#f8fafc" fontSize="14" fontWeight="bold">
                          {bohrStats.name} (Z = {bohrStats.z})
                        </text>
                        <text x="315" y="102" fill="#94a3b8" fontSize="12">
                          Shells: {bohrStats.shells.join(' , ')}
                        </text>
                        <text x="315" y="126" fill="#34d399" fontSize="12">
                          Valence Electrons: {bohrStats.valence}
                        </text>
                      </svg>
                    </div>
                    <label className="block space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-white/75">Atomic Number (Z = 1 to 18)</span>
                        <span className="font-mono tabular-nums text-emerald-300">
                          Z = {bohrStats.z} ({bohrStats.name})
                        </span>
                      </div>
                      <input type="range" min={1} max={18} value={atomicZ} onChange={(e) => setAtomicZ(Number(e.target.value))} className="w-full accent-emerald-500" />
                    </label>
                  </div>
                )}

                {/* Experiment 4: Photosynthesis */}
                {experiment === 'photosynthesis' && (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-white/[0.08] bg-[#040907] p-3">
                      <svg viewBox="0 0 500 200" className="w-full h-48">
                        <ellipse cx="250" cy="105" rx="115" ry="52" fill="#064e3b" stroke="#10b981" strokeWidth="2.5" />
                        <text x="250" y="100" textAnchor="middle" fill="#ecfdf5" fontSize="13" fontWeight="bold">
                          Chloroplast Yield: {photoStats.ratePct}%
                        </text>
                        <text x="250" y="120" textAnchor="middle" fill="#a7f3d0" fontSize="11">
                          6 CO₂ + 6 H₂O + Light → C₆H₁₂O₆ + 6 O₂
                        </text>
                        <text x="40" y="55" fill="#fcd34d" fontSize="12">
                          Sunlight: {lightPct}%
                        </text>
                        <text x="40" y="155" fill="#93c5fd" fontSize="12">
                          CO₂ Intake: {co2Ppm} ppm
                        </text>
                        <text x="380" y="55" fill="#34d399" fontSize="12">
                          O₂ Output ↗
                        </text>
                        <text x="380" y="155" fill="#6ee7b7" fontSize="12">
                          Glucose Output ↘
                        </text>
                      </svg>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-white/75">Light Intensity</span>
                          <span className="font-mono tabular-nums text-amber-300">{lightPct}%</span>
                        </div>
                        <input type="range" min={0} max={100} value={lightPct} onChange={(e) => setLightPct(Number(e.target.value))} className="w-full accent-emerald-500" />
                      </label>
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-white/75">CO₂ Concentration</span>
                          <span className="font-mono tabular-nums text-emerald-300">{co2Ppm} ppm</span>
                        </div>
                        <input type="range" min={100} max={800} step={20} value={co2Ppm} onChange={(e) => setCo2Ppm(Number(e.target.value))} className="w-full accent-emerald-500" />
                      </label>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const summaryQ =
                      experiment === 'projectile'
                        ? `Explain why angle ${angleDeg}° and velocity ${velocityMs} m/s with gravity ${gravityMs2} m/s² gives range ${projectileStats.range.toFixed(1)} m.`
                        : experiment === 'ohms_law'
                          ? `Explain why ${voltageV}V across ${resistanceOhm}Ω yields ${ohmsStats.currentA.toFixed(2)}A and ${ohmsStats.powerW.toFixed(2)}W power.`
                          : experiment === 'bohr_atom'
                            ? `Explain the reactivity and valence shell properties of ${bohrStats.name} (Z=${bohrStats.z}, shells ${bohrStats.shells.join('-')}).`
                            : `Explain limiting factors in photosynthesis at ${lightPct}% light and ${co2Ppm} ppm CO2.`;
                    setQuestion(summaryQ);
                    setActiveTab('tutor');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  <span>Ask AI Tutor About Current Simulation</span>
                </button>
              </section>
            )}

            {/* TAB 5: SMART NOTES & FLASHCARDS */}
            {activeTab === 'notes' && (
              <section className="glass-card space-y-4 rounded-2xl p-5">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    Smart Notes &amp; Active Recall Flashcards
                  </h3>
                  <p className="mt-0.5 text-xs text-white/60">
                    Generates exam-ready bullet points, formulas, interactive flip flashcards, and downloadable Markdown study sheets.
                  </p>
                </div>

                <form onSubmit={handleGenerateSmartNotes} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      aria-label="Notes subject"
                      className="rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-xs text-white"
                    >
                      {SUBJECTS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={notesTopic}
                      onChange={(e) => setNotesTopic(e.target.value)}
                      placeholder="Topic (e.g., Thermodynamics, French Revolution, SQL Joins)..."
                      className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white sm:col-span-2"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-white/75">
                      <input
                        type="checkbox"
                        checked={saveNotesMemory}
                        onChange={(e) => setSaveNotesMemory(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>Save to Long-Term Knowledge Memory</span>
                    </label>
                    <button
                      type="submit"
                      disabled={generatingNotes || !notesTopic.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
                    >
                      <NotebookPen className="h-3.5 w-3.5" />
                      <span>{generatingNotes ? 'Generating Notes...' : 'Generate Smart Notes'}</span>
                    </button>
                  </div>
                </form>

                {smartNote && (
                  <div className="space-y-4 border-t border-white/[0.08] pt-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-semibold text-white">{smartNote.title}</h4>
                      <button
                        type="button"
                        onClick={handleDownloadNotesMd}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.05] px-3 py-1.5 text-xs text-white/85 hover:border-emerald-400/45"
                      >
                        <Download className="h-3.5 w-3.5 text-emerald-300" />
                        <span>Export .md</span>
                      </button>
                    </div>
                    <p className="text-white/80">{smartNote.summary}</p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                        <div className="mb-1.5 font-semibold text-emerald-300">Key Takeaways</div>
                        <ul className="list-disc space-y-1 pl-4 text-white/80">
                          {smartNote.keyPoints.map((kp, idx) => (
                            <li key={idx}>{kp}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                        <div className="mb-1.5 font-semibold text-amber-300">Formulas &amp; Rules</div>
                        <ul className="list-disc space-y-1 pl-4 font-mono text-[11px] text-white/80">
                          {smartNote.formulas.map((fm, idx) => (
                            <li key={idx}>{fm}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {smartNote.flashcards.length > 0 && (
                      <div className="space-y-2">
                        <div className="font-semibold text-white/80">
                          Active Recall Flashcards (Click card to reveal answer)
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {smartNote.flashcards.map((fc, idx) => {
                            const flipped = Boolean(flippedCards[idx]);
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() =>
                                  setFlippedCards((prev) => ({ ...prev, [idx]: !prev[idx] }))
                                }
                                className="rounded-xl border border-white/[0.1] bg-[#040907]/85 p-3.5 text-left transition-colors hover:border-emerald-400/45"
                              >
                                <div className="text-[10px] uppercase tracking-wider text-emerald-300">
                                  {flipped ? 'Answer' : `Card ${idx + 1} · Question`}
                                </div>
                                <div className="mt-1 font-medium text-white">
                                  {flipped ? fc.back : fc.front}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* TAB 6: QUIZ GENERATOR & EXAM PREPARATION */}
            {activeTab === 'exam' && (
              <div className="space-y-6">
                {/* Exam Prep Roadmap Builder */}
                <section className="glass-card space-y-4 rounded-2xl p-5">
                  <div className="flex items-center gap-2">
                    <Target className="h-4 w-4 text-emerald-300" />
                    <h3 className="font-display text-sm font-semibold text-white">
                      Exam Preparation Roadmap &amp; Mock Scheduler
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                    <input
                      type="text"
                      value={examName}
                      onChange={(e) => setExamName(e.target.value)}
                      placeholder="Target Exam (e.g., JEE / CBSE / UPSC)"
                      aria-label="Exam name"
                      className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-white"
                    />
                    <input
                      type="date"
                      value={examDate}
                      onChange={(e) => setExamDate(e.target.value)}
                      aria-label="Exam date"
                      className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-white"
                    />
                    <input
                      type="number"
                      min={20}
                      max={240}
                      value={dailyMinutes}
                      onChange={(e) => setDailyMinutes(Number(e.target.value))}
                      aria-label="Daily study minutes"
                      className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-white tabular-nums"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={loadingExam}
                      onClick={() => void handleBuildExamPrep(false)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Generate Exam Plan</span>
                    </button>
                    <button
                      type="button"
                      disabled={loadingExam}
                      onClick={() => void handleBuildExamPrep(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white hover:border-emerald-400/45"
                    >
                      <Calendar className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Generate &amp; Sync to Study Planner</span>
                    </button>
                  </div>

                  {examRoadmap && (
                    <div className="space-y-3 rounded-xl border border-white/[0.1] bg-[#040907]/85 p-4 text-xs">
                      <div className="font-semibold text-white">
                        {examRoadmap.examName} · <span className="tabular-nums text-emerald-300">{examRoadmap.daysRemaining} day(s) remaining</span>
                      </div>
                      <div className="space-y-1.5">
                        {examRoadmap.schedule.map((row) => (
                          <div
                            key={row.dayLabel}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2"
                          >
                            <div>
                              <span className="font-semibold text-emerald-300">{row.dayLabel}: </span>
                              <span className="font-medium text-white">{row.focus}</span>
                              <div className="text-white/60">{row.task}</div>
                            </div>
                            <span className="font-mono tabular-nums text-white/60">{row.minutes}m</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                {/* Practice Quiz Generator & Grader */}
                <section className="glass-card space-y-4 rounded-2xl p-5">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-amber-300" />
                    <h3 className="font-display text-sm font-semibold text-white">
                      Adaptive Practice Quiz &amp; Grader
                    </h3>
                  </div>

                  <form onSubmit={handleGenerateQuiz} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <input
                      type="text"
                      required
                      value={quizTopic}
                      onChange={(e) => setQuizTopic(e.target.value)}
                      placeholder="Topic (e.g., Derivatives)"
                      aria-label="Quiz topic"
                      className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none sm:col-span-2"
                    />
                    <select
                      value={quizDifficulty}
                      onChange={(e) => setQuizDifficulty(e.target.value)}
                      aria-label="Quiz difficulty"
                      className="rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                    >
                      <option value="Foundation">Foundation</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                    </select>
                    <button
                      type="submit"
                      disabled={generatingQuiz}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-colors"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{generatingQuiz ? 'Generating...' : 'Generate Quiz'}</span>
                    </button>
                  </form>

                  {questions.length > 0 && (
                    <div className="space-y-4 border-t border-white/[0.08] pt-4">
                      {questions.map((q, idx) => (
                        <div key={q.id} className="space-y-2 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-xs">
                          <div className="font-medium text-white">
                            {idx + 1}. {q.question}
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {q.options.map((opt, optIdx) => (
                              <label
                                key={optIdx}
                                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 transition-colors ${
                                  answers[q.id] === optIdx
                                    ? 'border-emerald-400/50 bg-emerald-500/15 text-white'
                                    : 'border-white/[0.08] bg-white/[0.02] text-white/75 hover:border-white/20'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`quiz-${q.id}`}
                                  checked={answers[q.id] === optIdx}
                                  onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                                  className="accent-emerald-500"
                                />
                                <span>{opt}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={handleSubmitQuiz}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Submit Answers &amp; Update Mastery</span>
                      </button>
                    </div>
                  )}

                  {quizResult && (
                    <div className="space-y-2 rounded-xl border border-emerald-400/30 bg-emerald-950/35 p-4 text-xs">
                      <div className="font-semibold text-emerald-200 tabular-nums">
                        Score: {quizResult.grade.correct}/{quizResult.grade.total} ({quizResult.grade.scorePct}%) · Next SM-2 Review in {quizResult.mastery.intervalDays} day(s)
                      </div>
                      {quizResult.grade.mistakes.map((m) => (
                        <div key={m.questionId} className="text-white/75">
                          <span className="font-medium text-white">Review:</span> {m.question} — {m.explanation}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>

          {/* Right Sidebar: Topic Mastery & Study Planner */}
          <div className="space-y-6 lg:col-span-4">
            <section className="glass-card space-y-3 rounded-2xl p-4">
              <h3 className="font-display text-sm font-semibold text-white">
                Spaced Repetition Mastery ({topicMastery.length})
              </h3>
              {topicMastery.length === 0 ? (
                <p className="text-xs text-white/55">
                  Complete a practice quiz to record SM-2 retention intervals and weak-area diagnostics.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.08]">
                  {topicMastery.map((tm) => (
                    <div key={tm.id} className="py-2.5 text-xs">
                      <div className="flex items-center justify-between font-medium text-white">
                        <span>{tm.topic}</span>
                        <span className="font-mono tabular-nums text-emerald-300">
                          {tm.masteryScore}%
                        </span>
                      </div>
                      <div className="mt-0.5 text-white/55 tabular-nums">
                        {tm.subject} · {tm.attempts} attempt(s) · Review in {tm.intervalDays}d
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="glass-card space-y-3 rounded-2xl p-4">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-amber-300" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Study Planner ({studyPlan.length})
                </h3>
              </div>

              <form onSubmit={handleAddStudyPlan} className="space-y-2">
                <input
                  type="text"
                  required
                  value={planTopic}
                  onChange={(e) => setPlanTopic(e.target.value)}
                  placeholder="Revision topic..."
                  className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={planDate}
                    onChange={(e) => setPlanDate(e.target.value)}
                    className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={15}
                    max={180}
                    value={planMinutes}
                    onChange={(e) => setPlanMinutes(Number(e.target.value))}
                    className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 text-xs text-white tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-emerald-600 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 transition-colors"
                >
                  Schedule Study Block
                </button>
              </form>

              <div className="divide-y divide-white/[0.08]">
                {studyPlan.map((sp) => (
                  <label key={sp.id} className="flex items-start gap-2.5 py-2 text-xs">
                    <input
                      type="checkbox"
                      checked={sp.completed}
                      onChange={async () => {
                        await fetch(`/api/education/study-plan/${sp.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ completed: !sp.completed }),
                        });
                        await onRefreshState();
                      }}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <div className={sp.completed ? 'line-through text-white/40' : 'text-white/80'}>
                      <div className="font-medium">{sp.topic} ({sp.subject})</div>
                      <div className="tabular-nums text-[11px] text-white/50">
                        {sp.targetDate} · {sp.durationMinutes} min
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
