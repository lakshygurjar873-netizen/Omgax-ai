import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Music,
  Plus,
  Presentation,
  Trash2,
  Volume2,
} from 'lucide-react';
import { estimateCreativeGenerationCost } from '../engine/creativeEngine';
import {
  CreativeProject,
  CreativeProviderId,
  PermissionSettings,
  VoicePreset,
} from '../engine/types';
import { VOICE_MODS } from '../engine/voiceNlpEngine';

interface CreativeStudioProps {
  permissions: PermissionSettings;
  creativeProjects: CreativeProject[];
  hasApiKey: boolean;
  onRefreshState: () => Promise<void>;
}

export function CreativeStudio({
  permissions,
  creativeProjects,
  hasApiKey,
  onRefreshState,
}: CreativeStudioProps) {
  const [selectedId, setSelectedId] = useState<string>(creativeProjects[0]?.id ?? '');
  const [newTitle, setNewTitle] = useState('');
  const [newConcept, setNewConcept] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1' | '4:3' | '3:4'>('16:9');
  const [stylePreset, setStylePreset] = useState('Clean Documentary Cinema');

  const [provider, setProvider] = useState<CreativeProviderId>('local-image-synth');
  const [mediaPrompt, setMediaPrompt] = useState('');
  const [videoDuration, setVideoDuration] = useState('5s');
  const [videoResolution, setVideoResolution] = useState<'360p' | '720p' | '1080p'>('720p');
  const [voice, setVoice] = useState<VoicePreset>('Zephyr');
  const [costApproved, setCostApproved] = useState(false);

  const [refImageUrl, setRefImageUrl] = useState<string>('');
  const [refMime, setRefMime] = useState<string>('image/png');
  const [canvasExportUrl, setCanvasExportUrl] = useState<string>('');
  const refInputRef = useRef<HTMLInputElement | null>(null);

  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallbackProvider, setFallbackProvider] = useState<CreativeProviderId | null>(null);
  const [copiedAssetId, setCopiedAssetId] = useState<string | null>(null);

  const activeProject = creativeProjects.find((p) => p.id === selectedId) ?? creativeProjects[0] ?? null;
  const costEstimate = useMemo(() => estimateCreativeGenerationCost(provider), [provider]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newConcept.trim() || working) return;
    setWorking(true);
    setError(null);
    try {
      const res = await fetch('/api/creative/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          concept: newConcept.trim(),
          aspectRatio,
          stylePreset,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create project.');
      setSelectedId(data.id);
      setNewTitle('');
      setNewConcept('');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Project creation failed.');
    } finally {
      setWorking(false);
    }
  };

  const handleGenerateStoryboard = async () => {
    if (!activeProject || working) return;
    setWorking(true);
    setError(null);
    try {
      const res = await fetch('/api/creative/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProject.id,
          concept: activeProject.concept,
          sceneCount: 4,
          stylePreset: activeProject.stylePreset,
          aspectRatio: activeProject.aspectRatio,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Storyboard generation failed.');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Storyboard failed.');
    } finally {
      setWorking(false);
    }
  };

  const handleGenerateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !mediaPrompt.trim() || working) return;
    setWorking(true);
    setError(null);
    setFallbackProvider(null);
    try {
      const res = await fetch('/api/creative/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProject.id,
          provider,
          prompt: mediaPrompt.trim(),
          aspectRatio: activeProject.aspectRatio,
          duration: videoDuration,
          resolution: videoResolution,
          voice,
          referenceImage: refImageUrl ? { base64Data: refImageUrl, mimeType: refMime } : undefined,
          costApproved,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.fallbackProvider) {
          setFallbackProvider(data.fallbackProvider as CreativeProviderId);
        }
        throw new Error(data.error || 'Media generation failed.');
      }
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media generation failed.');
    } finally {
      setWorking(false);
    }
  };

  const handleExportPptx = async () => {
    if (!activeProject || working) return;
    setWorking(true);
    setError(null);
    try {
      const res = await fetch('/api/creative/export-pptx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: activeProject.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PPTX export failed.');
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PPTX export failed.');
    } finally {
      setWorking(false);
    }
  };

  const handleRefUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRefImageUrl(String(reader.result || ''));
      setRefMime(file.type || 'image/png');
      setCanvasExportUrl('');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const runLocalCanvasResize = async (targetW: number, targetH: number) => {
    if (!refImageUrl) return;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = refImageUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, targetW, targetH);
    setCanvasExportUrl(canvas.toDataURL('image/png'));
  };

  const handleDeleteProject = async (id: string) => {
    const res = await fetch(`/api/creative/projects/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (selectedId === id) setSelectedId('');
      await onRefreshState();
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              AI Creative Studio V12
            </h2>
            <p className="mt-1 text-sm text-white/60">
              Project-scoped script &amp; storyboard generation, pre-call cost approval, AI image/video/music/TTS generation, browser canvas resizing, .srt captions, and .pptx storyboard decks.
            </p>
          </div>
          {!hasApiKey && (
            <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-200">
              No API key required — Local Image, Video (MP4), Canvas &amp; PPTX generation active
            </div>
          )}
        </div>

        {permissions.creativeGeneration === false && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 p-4 text-sm text-amber-100">
            Creative Studio generation is disabled in Security &amp; Audit.
          </div>
        )}

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-400/35 bg-red-950/45 px-4 py-3 text-sm text-red-100">
            <span className="flex-1">{error}</span>
            {fallbackProvider && (
              <button
                type="button"
                onClick={() => {
                  setProvider(fallbackProvider);
                  setCostApproved(false);
                  setFallbackProvider(null);
                  setError(null);
                }}
                className="shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 transition-colors"
              >
                Switch to Free {fallbackProvider === 'local-video-synth' ? 'Local Video Studio' : 'Local Image Studio'}
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <aside className="space-y-4 lg:col-span-4">
            <form onSubmit={handleCreateProject} className="glass-card space-y-2.5 rounded-2xl p-4">
              <div className="text-xs font-semibold text-emerald-200/85">
                New Creative Project
              </div>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Project Title"
                className="glass-input w-full rounded-lg px-3 py-1.5 text-xs"
              />
              <textarea
                rows={3}
                value={newConcept}
                onChange={(e) => setNewConcept(e.target.value)}
                placeholder="Creative concept or brief (Hindi, Hinglish, or English)..."
                className="glass-input w-full rounded-lg p-2.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Aspect Ratio"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16' | '1:1' | '4:3' | '3:4')}
                  className="glass-input rounded-lg px-2 py-1.5 text-xs"
                >
                  <option value="16:9">16:9 Widescreen</option>
                  <option value="9:16">9:16 Vertical Reel</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="4:3">4:3 Classic</option>
                </select>
                <input
                  type="text"
                  value={stylePreset}
                  onChange={(e) => setStylePreset(e.target.value)}
                  placeholder="Visual Style"
                  className="glass-input rounded-lg px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={!newTitle.trim() || !newConcept.trim() || working}
                className="glass-btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Creative Workspace</span>
              </button>
            </form>

            <div className="glass-card rounded-2xl">
              <div className="border-b border-white/[0.08] px-4 py-2.5 text-xs font-semibold text-white/65">
                Creative Workspaces ({creativeProjects.length})
              </div>
              {creativeProjects.length === 0 ? (
                <div className="p-4 text-xs text-white/55">Create a project above to organize scenes and media assets.</div>
              ) : (
                <div className="divide-y divide-white/[0.07]">
                  {creativeProjects.map((p) => (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 p-3 transition-colors ${
                        activeProject?.id === p.id ? 'bg-emerald-500/15' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <button type="button" onClick={() => setSelectedId(p.id)} className="min-w-0 flex-1 text-left">
                        <div className="truncate text-xs font-semibold text-white">{p.title}</div>
                        <div className="text-[11px] text-white/55 tabular-nums">
                          {p.aspectRatio} · {p.scenes.length} scenes · {p.assets.length} assets
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProject(p.id)}
                        aria-label="Delete project"
                        className="text-white/45 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>

          <div className="space-y-5 lg:col-span-8">
            {activeProject ? (
              <>
                <section className="glass-card space-y-3 rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-white">
                        {activeProject.title}
                      </h3>
                      <p className="text-xs text-white/60">{activeProject.concept}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateStoryboard}
                        disabled={working || permissions.creativeGeneration === false}
                        className="glass-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                      >
                        <Clapperboard className="h-3.5 w-3.5" />
                        <span>{working ? 'Working...' : 'Generate Script & Storyboard'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportPptx}
                        disabled={working}
                        className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                      >
                        <Presentation className="h-3.5 w-3.5 text-amber-300" />
                        <span>Export Storyboard .PPTX</span>
                      </button>
                    </div>
                  </div>

                  {activeProject.characterGuide && (
                    <div className="glass-subcard rounded-lg p-3 text-xs text-white/80">
                      <strong className="text-emerald-300">Continuity Guide:</strong> {activeProject.characterGuide}
                    </div>
                  )}

                  {activeProject.scenes.length > 0 && (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {activeProject.scenes.map((sc) => (
                        <div key={sc.sceneNumber} className="glass-subcard rounded-xl p-3 text-xs">
                          <div className="flex justify-between font-semibold text-white">
                            <span>
                              Scene {sc.sceneNumber}: {sc.title}
                            </span>
                            <span className="font-mono text-white/55 tabular-nums">
                              {sc.startSec}s–{sc.endSec}s
                            </span>
                          </div>
                          <p className="mt-1 text-white/65">{sc.visualPrompt}</p>
                          <div className="mt-1 text-[11px] text-emerald-300">
                            Voiceover: &quot;{sc.narrationText}&quot;
                          </div>
                          <button
                            type="button"
                            onClick={() => setMediaPrompt(sc.visualPrompt)}
                            className="glass-btn-secondary mt-2 rounded px-2 py-0.5 text-[11px]"
                          >
                            Use Scene Prompt Below
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="glass-card space-y-4 rounded-2xl p-5">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Generate Multimodal Creative Assets
                  </h3>

                  <form onSubmit={handleGenerateAsset} className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <select
                        aria-label="Creative AI Model"
                        value={provider}
                        onChange={(e) => {
                          setProvider(e.target.value as CreativeProviderId);
                          setCostApproved(false);
                        }}
                        className="glass-input rounded-lg px-3 py-2 text-xs"
                      >
                        <option value="local-image-synth">Local Image Studio (No API Key · PNG)</option>
                        <option value="local-video-synth">Local Video Studio (No API Key · H.264 MP4)</option>
                        <option value="gemini-image">Image Gen/Edit (Gemini 3.1 Flash Image)</option>
                        <option value="gemini-image-hd">HD Studio Image (Nano Banana 2.1)</option>
                        <option value="gemini-video-omni">AI Video Clip (Gemini Omni Flash)</option>
                        <option value="lyria-music">Background Music (Lyria 3 Clip)</option>
                        <option value="gemini-tts">Voiceover Audio (Gemini 3.8 Flash TTS)</option>
                      </select>

                      {(provider === 'local-video-synth' || provider === 'gemini-video-omni') && (
                        <>
                          <select
                            aria-label="Video Duration"
                            value={videoDuration}
                            onChange={(e) => setVideoDuration(e.target.value)}
                            className="glass-input rounded-lg px-3 py-2 text-xs"
                          >
                            <option value="4s">4 seconds</option>
                            <option value="5s">5 seconds</option>
                            <option value="8s">8 seconds</option>
                          </select>
                          {provider === 'gemini-video-omni' && (
                            <select
                              aria-label="Video Resolution"
                              value={videoResolution}
                              onChange={(e) => setVideoResolution(e.target.value as '360p' | '720p' | '1080p')}
                              className="glass-input rounded-lg px-3 py-2 text-xs"
                            >
                              <option value="720p">720p HD</option>
                              <option value="360p">360p Preview</option>
                              <option value="1080p">1080p Full HD</option>
                            </select>
                          )}
                        </>
                      )}

                      {provider === 'gemini-tts' && (
                        <select
                          aria-label="Narrator Voice"
                          value={voice}
                          onChange={(e) => setVoice(e.target.value as VoicePreset)}
                          className="glass-input rounded-lg px-3 py-2 text-xs"
                        >
                          {VOICE_MODS.map((m) => (
                            <option key={m.id} value={m.voice}>
                              {m.voice} — {m.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <textarea
                      rows={3}
                      value={mediaPrompt}
                      onChange={(e) => setMediaPrompt(e.target.value)}
                      placeholder="Describe scene lighting, composition, soundtrack mood, or Hindi/Hinglish/English voiceover script..."
                      className="glass-input w-full rounded-lg p-3 text-xs"
                    />

                    <div className="glass-subcard flex flex-wrap items-center justify-between gap-2 rounded-lg p-2.5 text-xs text-white/75">
                      <input ref={refInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleRefUpload} />
                      <span>{refImageUrl ? 'Reference image attached (ready for edit / resize).' : 'Optional reference image for image-to-image / image-to-video / canvas resize:'}</span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => refInputRef.current?.click()}
                          className="glass-btn-secondary rounded px-2.5 py-1 font-medium"
                        >
                          Attach Reference
                        </button>
                        {refImageUrl && (
                          <>
                            <button
                              type="button"
                              onClick={() => void runLocalCanvasResize(1280, 720)}
                              className="glass-btn-secondary rounded px-2.5 py-1 font-medium"
                            >
                              Resize 1280×720
                            </button>
                            <button
                              type="button"
                              onClick={() => setRefImageUrl('')}
                              className="text-red-300 hover:text-red-200"
                            >
                              Clear
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {canvasExportUrl && (
                      <div className="glass-subcard flex items-center justify-between rounded-lg p-2.5 text-xs">
                        <span>Local HTML5 Canvas 1280×720 export ready (zero API cost).</span>
                        <a href={canvasExportUrl} download="omegax-resized-1280x720.png" className="font-medium text-emerald-300 underline">
                          Download Resized PNG
                        </a>
                      </div>
                    )}

                    <div className="glass-subcard rounded-lg p-3 text-xs">
                      <div className="font-semibold text-white">
                        Pre-Call Cost Estimate: {costEstimate.estimatedUsdRange}
                      </div>
                      <div className="mt-0.5 text-white/60">{costEstimate.summary}</div>
                      {costEstimate.requiresPaidKeyConfirmation && (
                        <label className="mt-2 flex items-center gap-2 font-medium text-amber-300">
                          <input
                            type="checkbox"
                            checked={costApproved}
                            onChange={(e) => setCostApproved(e.target.checked)}
                            className="accent-amber-400"
                          />
                          <span>Confirm paid API billing usage before calling {costEstimate.modelId}</span>
                        </label>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={working || !mediaPrompt.trim() || (costEstimate.requiresPaidKeyConfirmation && !costApproved)}
                      className="glass-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-40"
                    >
                      {provider.includes('video') ? (
                        <Film className="h-3.5 w-3.5" />
                      ) : provider.includes('music') ? (
                        <Music className="h-3.5 w-3.5" />
                      ) : provider === 'gemini-tts' ? (
                        <Volume2 className="h-3.5 w-3.5" />
                      ) : (
                        <ImageIcon className="h-3.5 w-3.5" />
                      )}
                      <span>{working ? 'Generating & Verifying...' : 'Generate Verified Asset'}</span>
                    </button>
                  </form>
                </section>

                <section className="glass-card space-y-3 rounded-2xl p-5">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Verified Studio Assets ({activeProject.assets.length})
                  </h3>
                  {activeProject.assets.length === 0 ? (
                    <p className="text-xs text-white/55">Generated storyboards, subtitles, images, videos, music, and audio will appear here after signature verification.</p>
                  ) : (
                    <div className="space-y-3">
                      {activeProject.assets.map((asset) => (
                        <div key={asset.id} className="glass-subcard space-y-2 rounded-xl p-3.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-semibold text-white">{asset.title}</span>{' '}
                              <span className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-emerald-200">
                                {asset.aiGenerated ? `AI-Generated · ${asset.modelId}` : asset.modelId}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {asset.createUrl && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard?.writeText(asset.createUrl || '');
                                      setCopiedAssetId(asset.id);
                                      setTimeout(() => setCopiedAssetId(null), 2000);
                                    }}
                                    className="glass-btn-secondary inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium"
                                  >
                                    {copiedAssetId === asset.id ? (
                                      <Check className="h-3 w-3 text-emerald-300" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                    <span>{copiedAssetId === asset.id ? 'Copied URL' : 'Copy Image URL'}</span>
                                  </button>
                                  <a
                                    href={asset.createUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-200 hover:bg-emerald-500/25"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    <span>Create URL</span>
                                  </a>
                                </>
                              )}
                              {asset.downloadUrl && (
                                <a
                                  href={asset.downloadUrl}
                                  download={asset.fileName}
                                  className="glass-btn-secondary inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium"
                                >
                                  <Download className="h-3 w-3" />
                                  <span>Download ({Math.max(1, Math.round(asset.sizeBytes / 1024))} KB)</span>
                                </a>
                              )}
                            </div>
                          </div>
                          {asset.dataUrlPreview && (
                            <img src={asset.dataUrlPreview} alt={asset.title} className="max-h-48 rounded border border-white/[0.1]" />
                          )}
                          {asset.type === 'video' && asset.downloadUrl && (
                            <video controls playsInline preload="metadata" src={asset.downloadUrl} className="max-h-56 w-full rounded bg-black" />
                          )}
                          {(asset.type === 'audio' || asset.type === 'music') && asset.downloadUrl && (
                            <audio controls src={asset.downloadUrl} className="w-full" />
                          )}
                          {asset.textContent && (
                            <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded bg-black/45 p-2 font-mono text-[11px] text-white/80">
                              {asset.textContent}
                            </pre>
                          )}
                          <div className="font-mono text-[10px] text-white/50">
                            Status: {asset.status} · Validated: {asset.validated ? 'Yes' : 'No'} · SHA256: {asset.sha256.slice(0, 14)}…
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            ) : (
              <div className="glass-card rounded-2xl p-8 text-center text-xs text-white/55">
                Create or select a creative workspace on the left to begin storyboarding and media generation.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
