import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Copy,
  Crosshair,
  Download,
  Eye,
  FlipHorizontal,
  Radio,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { LiveVisionPanel } from './LiveVisionPanel';
import {
  PermissionSettings,
  VisionAnalysisMode,
  VisionBoundingBox,
  VisionRecord,
  VisionSpecializedDomain,
} from '../engine/types';
import {
  buildVisionMarkdownReport,
  computeCropPixels,
  normalizeImageMimeType,
} from '../engine/visionEngine';

interface VisionStudioProps {
  permissions: PermissionSettings;
  visionHistory: VisionRecord[];
  activeVoiceName?: string;
  onRefreshState: () => Promise<void>;
  initialTab?: 'live' | 'static';
}

const ALLOWED_FILE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_PROCESSED_EDGE_PX = 2048;
const THUMBNAIL_MAX_EDGE_PX = 360;

export function VisionStudio({
  permissions,
  visionHistory,
  activeVoiceName,
  onRefreshState,
  initialTab = 'static',
}: VisionStudioProps) {
  const [activeTab, setActiveTab] = useState<'live' | 'static'>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [mode, setMode] = useState<VisionAnalysisMode>('general');
  const [domain, setDomain] = useState<VisionSpecializedDomain>('none');
  const [title, setTitle] = useState('Image Inspection');
  const [question, setQuestion] = useState('');

  // Original untouched image + current working preview
  const [originalDataUrl, setOriginalDataUrl] = useState<string>('');
  const [originalMime, setOriginalMime] = useState<string>('image/png');
  const [originalDimensions, setOriginalDimensions] = useState<{ w: number; h: number } | null>(null);

  const [primaryDataUrl, setPrimaryDataUrl] = useState<string>('');
  const [primaryMime, setPrimaryMime] = useState<string>('image/png');
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);

  const [compareDataUrl, setCompareDataUrl] = useState<string>('');
  const [compareMime, setCompareMime] = useState<string>('image/png');
  const [compareDimensions, setCompareDimensions] = useState<{ w: number; h: number } | null>(null);

  // Non-destructive Canvas Pre-processing state
  const [rotationDeg, setRotationDeg] = useState<0 | 90 | 180 | 270>(0);
  const [flipHorizontal, setFlipHorizontal] = useState(false);
  const [ocrBoost, setOcrBoost] = useState(false);
  const [brightnessPct, setBrightnessPct] = useState(100);
  const [contrastPct, setContrastPct] = useState(100);
  const [cropPreset, setCropPreset] = useState<'full' | 'center' | 'top' | 'bottom'>('full');
  const [roiCrop, setRoiCrop] = useState<{ box: VisionBoundingBox; label: string } | null>(null);

  // Overlay & interactive inspection state
  const [selectedRecordId, setSelectedRecordId] = useState<string>(visionHistory[0]?.id ?? '');
  const [overlayRecordId, setOverlayRecordId] = useState<string>('');
  const [activeBoxIdx, setActiveBoxIdx] = useState<number | null>(null);
  const [copiedOcr, setCopiedOcr] = useState(false);

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const primaryInputRef = useRef<HTMLInputElement | null>(null);
  const compareInputRef = useRef<HTMLInputElement | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedRecord = useMemo(
    () => visionHistory.find((v) => v.id === selectedRecordId) ?? visionHistory[0] ?? null,
    [visionHistory, selectedRecordId]
  );

  const hasPendingTransforms =
    rotationDeg !== 0 ||
    flipHorizontal ||
    ocrBoost ||
    brightnessPct !== 100 ||
    contrastPct !== 100 ||
    cropPreset !== 'full' ||
    roiCrop !== null;

  const showOverlayBoxes =
    Boolean(primaryDataUrl) &&
    Boolean(selectedRecord) &&
    selectedRecord?.id === overlayRecordId &&
    !hasPendingTransforms &&
    (selectedRecord?.objects.length ?? 0) > 0;

  useEffect(() => {
    return () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!cameraActive || !cameraStreamRef.current || !videoRef.current) return;
    const videoEl = videoRef.current;
    videoEl.srcObject = cameraStreamRef.current;
    const handleMeta = () => {
      if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        setCameraReady(true);
      }
    };
    videoEl.addEventListener('loadedmetadata', handleMeta);
    void videoEl.play().catch(() => {
      setError('Unable to start live camera playback in this browser context.');
    });
    if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      setCameraReady(true);
    }
    return () => {
      videoEl.removeEventListener('loadedmetadata', handleMeta);
    };
  }, [cameraActive]);

  const resetTransforms = () => {
    setRotationDeg(0);
    setFlipHorizontal(false);
    setOcrBoost(false);
    setBrightnessPct(100);
    setContrastPct(100);
    setCropPreset('full');
    setRoiCrop(null);
    setActiveBoxIdx(null);
    if (originalDataUrl) {
      setPrimaryDataUrl(originalDataUrl);
      setPrimaryMime(originalMime);
      if (originalDimensions) setDimensions(originalDimensions);
    }
  };

  const readFileAsImage = (
    file: File,
    onLoaded: (dataUrl: string, mime: string, w: number, h: number) => void
  ) => {
    const normalized = normalizeImageMimeType(file.type || '');
    if (!ALLOWED_FILE_MIMES.has(normalized)) {
      setError(`Unsupported image format "${file.type || file.name}". Upload PNG, JPEG, or WEBP.`);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(`Image "${file.name}" exceeds the 15 MB client upload limit.`);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setError(`Failed to read file "${file.name}" from disk.`);
    };
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => {
        setError(`"${file.name}" could not be decoded as a valid image.`);
      };
      img.onload = () => {
        onLoaded(dataUrl, normalized, img.naturalWidth, img.naturalHeight);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handlePrimaryUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    readFileAsImage(file, (url, mime, w, h) => {
      setOriginalDataUrl(url);
      setOriginalMime(mime);
      setOriginalDimensions({ w, h });
      setPrimaryDataUrl(url);
      setPrimaryMime(mime);
      setDimensions({ w, h });
      setTitle(file.name.replace(/\.[^.]+$/, '') || 'Image Inspection');
      setRotationDeg(0);
      setFlipHorizontal(false);
      setOcrBoost(false);
      setBrightnessPct(100);
      setContrastPct(100);
      setCropPreset('full');
      setRoiCrop(null);
      setOverlayRecordId('');
      setActiveBoxIdx(null);
    });
    e.target.value = '';
  };

  const handleCompareUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    readFileAsImage(file, (url, mime, w, h) => {
      setCompareDataUrl(url);
      setCompareMime(mime);
      setCompareDimensions({ w, h });
      setMode('compare');
    });
    e.target.value = '';
  };

  const startCamera = async () => {
    setError(null);
    setCameraReady(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera capture is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      cameraStreamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      setError(err instanceof Error ? `Camera unavailable: ${err.message}` : 'Camera access failed.');
    }
  };

  const stopCamera = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    setCameraReady(false);
    setCameraActive(false);
  };

  const captureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || !cameraReady || video.videoWidth === 0 || video.videoHeight === 0) {
      setError('Camera stream is still initializing. Wait a moment before capturing.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    setOriginalDataUrl(dataUrl);
    setOriginalMime('image/jpeg');
    setOriginalDimensions({ w: canvas.width, h: canvas.height });
    setPrimaryDataUrl(dataUrl);
    setPrimaryMime('image/jpeg');
    setDimensions({ w: canvas.width, h: canvas.height });
    setTitle('Camera Snapshot');
    setRotationDeg(0);
    setFlipHorizontal(false);
    setOcrBoost(false);
    setBrightnessPct(100);
    setContrastPct(100);
    setCropPreset('full');
    setRoiCrop(null);
    setOverlayRecordId('');
    setActiveBoxIdx(null);
    stopCamera();
  };

  const loadImageElement = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image on canvas.'));
      el.src = src;
    });

  const generateThumbnailDataUrl = async (sourceDataUrl: string): Promise<string | undefined> => {
    try {
      const img = await loadImageElement(sourceDataUrl);
      const scale = Math.min(1, THUMBNAIL_MAX_EDGE_PX / Math.max(img.width, img.height, 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', 0.78);
    } catch {
      return undefined;
    }
  };

  const buildPreparedImage = async (overrideRoi?: {
    box: VisionBoundingBox;
    label: string;
  }): Promise<{ dataUrl: string; mime: string; w: number; h: number }> => {
    const baseSource = originalDataUrl || primaryDataUrl;
    if (!baseSource) throw new Error('Select an image first.');
    const img = await loadImageElement(baseSource);

    const activeRoi = overrideRoi ?? roiCrop;
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;

    if (activeRoi) {
      const crop = computeCropPixels(img.width, img.height, activeRoi.box.box2d);
      sx = crop.x;
      sy = crop.y;
      sw = crop.width;
      sh = crop.height;
    } else if (cropPreset === 'center') {
      sx = Math.round(img.width * 0.125);
      sy = Math.round(img.height * 0.125);
      sw = Math.round(img.width * 0.75);
      sh = Math.round(img.height * 0.75);
    } else if (cropPreset === 'top') {
      sh = Math.round(img.height * 0.5);
    } else if (cropPreset === 'bottom') {
      sy = Math.round(img.height * 0.5);
      sh = Math.round(img.height * 0.5);
    }

    const swap = rotationDeg === 90 || rotationDeg === 270;
    const rawOutW = swap ? sh : sw;
    const rawOutH = swap ? sw : sh;
    const scale = Math.min(1, MAX_PROCESSED_EDGE_PX / Math.max(rawOutW, rawOutH, 1));
    const outW = Math.max(1, Math.round(rawOutW * scale));
    const outH = Math.max(1, Math.round(rawOutH * scale));
    const drawW = Math.max(1, Math.round(sw * scale));
    const drawH = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable.');

    const effectiveBrightness = ocrBoost ? Math.max(brightnessPct, 105) : brightnessPct;
    const effectiveContrast = ocrBoost ? Math.max(contrastPct, 135) : contrastPct;
    ctx.filter = `${ocrBoost ? 'grayscale(100%) ' : ''}brightness(${effectiveBrightness}%) contrast(${effectiveContrast}%)`;
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((rotationDeg * Math.PI) / 180);
    if (flipHorizontal) ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);

    let outMime = primaryMime === 'image/png' && !ocrBoost ? 'image/png' : 'image/jpeg';
    let outUrl = outMime === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92);
    if (outUrl.length > 6_000_000) {
      outMime = 'image/jpeg';
      outUrl = canvas.toDataURL('image/jpeg', 0.88);
    }

    return { dataUrl: outUrl, mime: outMime, w: outW, h: outH };
  };

  const runAnalysis = async (options?: {
    questionOverride?: string;
    roiOverride?: { box: VisionBoundingBox; label: string };
  }) => {
    if (!primaryDataUrl || analyzing) return;
    if (mode === 'compare' && !compareDataUrl) {
      setError('Compare mode requires a second comparison image. Select a second image first.');
      return;
    }

    setAnalyzing(true);
    setError(null);
    try {
      const effectiveRoi = options?.roiOverride ?? roiCrop ?? undefined;
      const needsCanvasBuild =
        hasPendingTransforms || Boolean(options?.roiOverride) || (dimensions?.w ?? 0) > MAX_PROCESSED_EDGE_PX || (dimensions?.h ?? 0) > MAX_PROCESSED_EDGE_PX;

      const prepared = needsCanvasBuild
        ? await buildPreparedImage(effectiveRoi)
        : {
            dataUrl: primaryDataUrl,
            mime: normalizeImageMimeType(primaryMime) || 'image/png',
            w: dimensions?.w ?? 0,
            h: dimensions?.h ?? 0,
          };

      const thumbnailDataUrl = await generateThumbnailDataUrl(prepared.dataUrl);
      const effectiveQuestion = options?.questionOverride ?? question;

      const res = await fetch('/api/vision/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: effectiveRoi ? `${title} (${effectiveRoi.label})` : title,
          mode,
          domain,
          question: effectiveQuestion,
          roiLabel: effectiveRoi?.label,
          imageBase64: prepared.dataUrl,
          imageMimeType: prepared.mime,
          compareImageBase64: mode === 'compare' && compareDataUrl ? compareDataUrl : undefined,
          compareImageMimeType: mode === 'compare' && compareDataUrl ? normalizeImageMimeType(compareMime) : undefined,
          imageWidth: prepared.w || undefined,
          imageHeight: prepared.h || undefined,
          thumbnailDataUrl,
        }),
      });
      const data = (await res.json()) as VisionRecord & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Vision analysis failed.');

      // Sync preview to the exact processed image analyzed so overlay coordinates align 1:1
      if (needsCanvasBuild) {
        setPrimaryDataUrl(prepared.dataUrl);
        setPrimaryMime(prepared.mime);
        if (prepared.w && prepared.h) setDimensions({ w: prepared.w, h: prepared.h });
        setRotationDeg(0);
        setFlipHorizontal(false);
        setOcrBoost(false);
        setBrightnessPct(100);
        setContrastPct(100);
        setCropPreset('full');
        setRoiCrop(null);
      }

      setSelectedRecordId(data.id);
      setOverlayRecordId(data.id);
      setActiveBoxIdx(null);
      await onRefreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCropAndInspectRoi = async (box: VisionBoundingBox) => {
    const roi = { box, label: box.label };
    setRoiCrop(roi);
    await runAnalysis({
      roiOverride: roi,
      questionOverride: question.trim() || `Inspect the cropped "${box.label}" region in high detail and read any visible labels or markings.`,
    });
  };

  const handleSelectHistoryRecord = (record: VisionRecord) => {
    setSelectedRecordId(record.id);
    setActiveBoxIdx(null);
    if (record.thumbnailDataUrl) {
      setOriginalDataUrl(record.thumbnailDataUrl);
      setOriginalMime('image/jpeg');
      setPrimaryDataUrl(record.thumbnailDataUrl);
      setPrimaryMime('image/jpeg');
      setDimensions(
        record.imageWidth && record.imageHeight
          ? { w: record.imageWidth, h: record.imageHeight }
          : null
      );
      setOriginalDimensions(
        record.imageWidth && record.imageHeight
          ? { w: record.imageWidth, h: record.imageHeight }
          : null
      );
      setRotationDeg(0);
      setFlipHorizontal(false);
      setOcrBoost(false);
      setBrightnessPct(100);
      setContrastPct(100);
      setCropPreset('full');
      setRoiCrop(null);
      setOverlayRecordId(record.id);
    } else {
      setOverlayRecordId('');
    }
  };

  const handleSaveToMemory = async (id: string) => {
    const res = await fetch(`/api/vision/${id}/save-memory`, { method: 'POST' });
    if (res.ok) await onRefreshState();
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/vision/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (selectedRecordId === id) setSelectedRecordId('');
      if (overlayRecordId === id) setOverlayRecordId('');
      await onRefreshState();
    }
  };

  const handleCopyOcr = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedOcr(true);
      setTimeout(() => setCopiedOcr(false), 1800);
    } catch {
      setError('Clipboard write blocked by browser permissions.');
    }
  };

  const handleExportMarkdown = (record: VisionRecord) => {
    const md = buildVisionMarkdownReport(record);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${record.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'vision-report'}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const previewFilterCss = `${ocrBoost ? 'grayscale(100%) ' : ''}brightness(${ocrBoost ? Math.max(brightnessPct, 105) : brightnessPct}%) contrast(${ocrBoost ? Math.max(contrastPct, 135) : contrastPct}%)`;
  const previewTransformCss = `rotate(${rotationDeg}deg) scaleX(${flipHorizontal ? -1 : 1})`;

  return (
    <div className="h-full overflow-y-auto bg-transparent px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Computer Vision Intelligence Studio
            </h2>
            <p className="mt-1 text-sm text-white/60">
              Scene inspection, interactive ROI bounding boxes, Hindi/Hinglish/English OCR, key-value extraction, math/diagram breakdown, and image diffing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Vision workspace mode"
              className="inline-flex rounded-xl border border-white/[0.1] bg-white/[0.04] p-1 backdrop-blur-md"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'live'}
                onClick={() => {
                  stopCamera();
                  setActiveTab('live');
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === 'live'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                <span>Live Camera &amp; Talk</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'static'}
                onClick={() => setActiveTab('static')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === 'static'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Image &amp; OCR</span>
              </button>
            </div>

            {activeTab === 'static' && (
              <>
                <input
                  ref={primaryInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handlePrimaryUpload}
                />
                <input
                  ref={compareInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleCompareUpload}
                />
                <button
                  type="button"
                  onClick={() => primaryInputRef.current?.click()}
                  disabled={permissions.visionAnalysis === false}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Image</span>
                </button>
                <button
                  type="button"
                  onClick={() => (cameraActive ? stopCamera() : void startCamera())}
                  disabled={permissions.visionAnalysis === false}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
                    cameraActive
                      ? 'border-red-500/40 bg-red-950/40 text-red-300 hover:bg-red-950/60'
                      : 'border-white/[0.12] bg-white/[0.05] text-white/85 hover:border-emerald-400/40 hover:text-white'
                  }`}
                >
                  {cameraActive ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
                  <span>{cameraActive ? 'Stop Camera' : 'Camera Snapshot'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {permissions.visionAnalysis === false && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/35 p-4 text-sm text-amber-200 backdrop-blur-md">
            Computer Vision &amp; OCR is disabled in Settings. Enable &ldquo;Computer Vision &amp; OCR&rdquo; under General Preferences to run visual analysis.
          </div>
        )}

        {activeTab === 'live' ? (
          <LiveVisionPanel
            permissions={permissions}
            activeVoiceName={activeVoiceName}
            onRefreshState={onRefreshState}
            onCaptureFrameToStatic={(frameDataUrl, suggestedTitle) => {
              const img = new Image();
              img.onload = () => {
                setOriginalDataUrl(frameDataUrl);
                setOriginalMime('image/jpeg');
                setOriginalDimensions({ w: img.naturalWidth, h: img.naturalHeight });
                setPrimaryDataUrl(frameDataUrl);
                setPrimaryMime('image/jpeg');
                setDimensions({ w: img.naturalWidth, h: img.naturalHeight });
                setTitle(suggestedTitle || 'Live Camera Capture');
                setRotationDeg(0);
                setFlipHorizontal(false);
                setOcrBoost(false);
                setBrightnessPct(100);
                setContrastPct(100);
                setCropPreset('full');
                setRoiCrop(null);
                setOverlayRecordId('');
                setActiveBoxIdx(null);
                setError(null);
                setActiveTab('static');
              };
              img.src = frameDataUrl;
            }}
          />
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/35 bg-red-950/40 px-4 py-3 text-sm text-red-200 backdrop-blur-md"
              >
                {error}
              </div>
            )}

        {cameraActive && (
          <section className="space-y-3 rounded-2xl border border-emerald-400/30 bg-emerald-950/25 p-4 backdrop-blur-md">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
              <span>
                {cameraReady
                  ? 'CAMERA ACTIVE — Live Capture Preview'
                  : 'Initializing camera stream...'}
              </span>
              <button
                type="button"
                disabled={!cameraReady}
                onClick={captureCameraFrame}
                className="rounded-xl bg-emerald-600 px-3 py-1.5 text-white hover:bg-emerald-500 disabled:opacity-40 transition-colors"
              >
                Capture Snapshot
              </button>
            </div>
            <video
              ref={videoRef}
              className="max-h-64 rounded-xl border border-white/[0.12] bg-black"
              muted
              playsInline
            />
          </section>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Controls & Canvas Preview */}
          <section className="glass-card space-y-4 rounded-2xl p-5 lg:col-span-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="vision-mode" className="block text-xs font-medium text-white/65">
                  Vision Mode
                </label>
                <select
                  id="vision-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as VisionAnalysisMode)}
                  className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                >
                  <option value="general">General Scene Understanding</option>
                  <option value="objects">Object Detection + Bounding Boxes</option>
                  <option value="ocr">Multilingual OCR (Hindi / English)</option>
                  <option value="diagram_math">Diagram, Chart &amp; Math Explainer</option>
                  <option value="compare">Compare Two Images</option>
                  <option value="specialized">Specialized Domain Inspection</option>
                </select>
              </div>

              <div>
                <label htmlFor="vision-domain" className="block text-xs font-medium text-white/65">
                  Specialized Domain
                </label>
                <select
                  id="vision-domain"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value as VisionSpecializedDomain)}
                  className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-3 py-2 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                >
                  <option value="none">Standard</option>
                  <option value="component">Electronics / Hardware</option>
                  <option value="plant">Plant / Botanical</option>
                  <option value="product">Product / Label</option>
                  <option value="vehicle">Vehicle Part</option>
                  <option value="educational">Educational Diagram</option>
                </select>
              </div>

              <div>
                <label htmlFor="vision-title" className="block text-xs font-medium text-white/65">
                  Analysis Label
                </label>
                <input
                  id="vision-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                />
              </div>
            </div>

            {mode === 'compare' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-xs">
                <div className="flex items-center gap-3">
                  {compareDataUrl && (
                    <img
                      src={compareDataUrl}
                      alt="Comparison preview"
                      className="h-10 w-10 rounded-lg border border-white/[0.12] object-cover"
                    />
                  )}
                  <span className={compareDataUrl ? 'text-emerald-300' : 'text-amber-300'}>
                    {compareDataUrl
                      ? `Second image ready${compareDimensions ? ` (${compareDimensions.w}×${compareDimensions.h}px)` : ''}`
                      : 'Upload a second image to compare differences'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => compareInputRef.current?.click()}
                  className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 font-medium text-white/90 hover:border-emerald-400/40 hover:text-white transition-colors"
                >
                  {compareDataUrl ? 'Replace Second Image' : 'Select Second Image'}
                </button>
              </div>
            )}

            {/* Primary Image Preview + Crisp Percentage HTML Bounding Boxes */}
            <div className="relative overflow-hidden rounded-xl border border-white/[0.1] bg-[#040907]/85 p-3">
              {!primaryDataUrl ? (
                <div className="flex h-60 flex-col items-center justify-center gap-2 text-center text-xs text-white/55">
                  <Upload className="h-5 w-5 text-emerald-400/60" />
                  <p>
                    Upload a PNG, JPEG, or WEBP image (or capture a camera snapshot) to inspect, crop, boost OCR, and analyze.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center">
                  <div className="relative inline-block max-h-80 overflow-hidden rounded-lg">
                    <img
                      src={primaryDataUrl}
                      alt={title}
                      style={{
                        transform: previewTransformCss,
                        filter: previewFilterCss,
                      }}
                      className="block max-h-72 w-auto select-none rounded transition-transform"
                    />
                    {showOverlayBoxes && selectedRecord && (
                      <div className="pointer-events-none absolute inset-0">
                        {selectedRecord.objects.map((box, idx) => {
                          const [ymin, xmin, ymax, xmax] = box.box2d;
                          const topPct = ymin / 10;
                          const leftPct = xmin / 10;
                          const heightPct = (ymax - ymin) / 10;
                          const widthPct = (xmax - xmin) / 10;
                          const isSelected = activeBoxIdx === idx;
                          const borderClass = isSelected
                            ? 'border-emerald-400 bg-emerald-400/15'
                            : box.uncertain
                              ? 'border-amber-400 bg-amber-400/10'
                              : 'border-teal-400 bg-teal-400/10';
                          const pillClass = isSelected
                            ? 'bg-emerald-500 text-zinc-950'
                            : box.uncertain
                              ? 'bg-amber-500 text-zinc-950'
                              : 'bg-emerald-600 text-white';

                          return (
                            <button
                              key={`${box.label}-${idx}`}
                              type="button"
                              onClick={() => setActiveBoxIdx(isSelected ? null : idx)}
                              style={{
                                top: `${topPct}%`,
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                height: `${heightPct}%`,
                              }}
                              title={`${box.label}${typeof box.confidence === 'number' ? ` (${Math.round(box.confidence * 100)}%)` : ''}`}
                              className={`pointer-events-auto absolute border-2 transition-colors ${borderClass}`}
                            >
                              <span
                                className={`absolute left-0 top-0 px-1.5 py-0.5 text-[10px] font-semibold leading-none whitespace-nowrap ${
                                  topPct < 8 ? 'rounded-br' : '-translate-y-full rounded-t'
                                } ${pillClass}`}
                              >
                                {box.label}
                                {typeof box.confidence === 'number'
                                  ? ` ${Math.round(box.confidence * 100)}%`
                                  : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {hasPendingTransforms && selectedRecord?.id === overlayRecordId && (selectedRecord?.objects.length ?? 0) > 0 && (
                    <div className="mt-2 text-[11px] text-amber-300">
                      Preview transforms active — bounding boxes hidden until re-analyzed or reset.
                    </div>
                  )}

                  {showOverlayBoxes && activeBoxIdx !== null && selectedRecord?.objects[activeBoxIdx] && (
                    <div className="mt-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-emerald-950/30 px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-emerald-300">
                          Selected ROI: {selectedRecord.objects[activeBoxIdx].label}
                        </span>
                        {selectedRecord.objects[activeBoxIdx].note && (
                          <span className="ml-2 text-white/60">
                            — {selectedRecord.objects[activeBoxIdx].note}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={analyzing}
                        onClick={() =>
                          void handleCropAndInspectRoi(selectedRecord.objects[activeBoxIdx])
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-colors"
                      >
                        <Crosshair className="h-3 w-3" />
                        <span>Crop &amp; Inspect ROI</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Non-Destructive Canvas Pre-processing Toolbar */}
            {primaryDataUrl && (
              <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-xs text-white/85">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRotationDeg((r) => ((r + 90) % 360) as 0 | 90 | 180 | 270)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 hover:border-emerald-400/40 hover:text-white transition-colors"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>Rotate ({rotationDeg}°)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipHorizontal((f) => !f)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 transition-colors ${
                      flipHorizontal
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-white/[0.12] bg-white/[0.05] hover:border-emerald-400/40'
                    }`}
                  >
                    <FlipHorizontal className="h-3 w-3" />
                    <span>Flip H</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOcrBoost((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 transition-colors ${
                      ocrBoost
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-white/[0.12] bg-white/[0.05] hover:border-emerald-400/40'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>OCR Boost</span>
                  </button>
                  <label className="flex items-center gap-1.5">
                    <span className="text-white/60">Crop:</span>
                    <select
                      aria-label="Crop preset"
                      value={cropPreset}
                      onChange={(e) => {
                        setRoiCrop(null);
                        setCropPreset(e.target.value as 'full' | 'center' | 'top' | 'bottom');
                      }}
                      className="rounded-lg border border-white/[0.12] bg-[#07110E] px-2 py-1 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                    >
                      <option value="full">Full Frame</option>
                      <option value="center">Center 75%</option>
                      <option value="top">Top Half</option>
                      <option value="bottom">Bottom Half</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={resetTransforms}
                    disabled={!hasPendingTransforms && primaryDataUrl === originalDataUrl}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-white/65 hover:text-white disabled:opacity-40 transition-colors"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Edits</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-white/65">
                    <span>Brightness {brightnessPct}%</span>
                    <input
                      type="range"
                      min={60}
                      max={150}
                      value={brightnessPct}
                      onChange={(e) => setBrightnessPct(Number(e.target.value))}
                      className="accent-emerald-500"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-white/65">
                    <span>Contrast {contrastPct}%</span>
                    <input
                      type="range"
                      min={60}
                      max={160}
                      value={contrastPct}
                      onChange={(e) => setContrastPct(Number(e.target.value))}
                      className="accent-emerald-500"
                    />
                  </label>
                  {dimensions && (
                    <span className="ml-auto font-mono text-[11px] text-white/55 tabular-nums">
                      {dimensions.w}×{dimensions.h}px (EXIF stripped)
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && primaryDataUrl && !analyzing) {
                    void runAnalysis();
                  }
                }}
                placeholder="Ask a specific question about this image (optional)..."
                className="flex-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-sm text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void runAnalysis()}
                disabled={!primaryDataUrl || analyzing || permissions.visionAnalysis === false}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>{analyzing ? 'Inspecting Image...' : 'Analyze Image'}</span>
              </button>
            </div>
          </section>

          {/* Vision Analysis Output & History */}
          <aside className="space-y-4 lg:col-span-5">
            {selectedRecord ? (
              <div className="glass-card space-y-4 rounded-2xl p-5">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.08] pb-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-display text-sm font-semibold text-white">
                      {selectedRecord.title}
                    </h3>
                    <div className="mt-0.5 text-[11px] text-white/55 tabular-nums">
                      {selectedRecord.mode} · {selectedRecord.latencyMs}ms · {selectedRecord.objects.length} boxes
                      {selectedRecord.modelUsed ? ` · ${selectedRecord.modelUsed}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExportMarkdown(selectedRecord)}
                      title="Export Markdown report"
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2 py-1 text-xs font-medium text-white/85 hover:border-emerald-400/40 hover:text-white transition-colors"
                    >
                      <Download className="h-3 w-3" />
                      <span>Export</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedRecord.savedToMemory}
                      onClick={() => void handleSaveToMemory(selectedRecord.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-white/85 hover:border-emerald-400/40 hover:text-white disabled:opacity-50 transition-colors"
                    >
                      {selectedRecord.savedToMemory ? <Check className="h-3 w-3 text-emerald-400" /> : <Save className="h-3 w-3" />}
                      <span>{selectedRecord.savedToMemory ? 'Saved' : 'Save Memory'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(selectedRecord.id)}
                      aria-label="Delete vision record"
                      className="rounded-lg p-1 text-white/55 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {selectedRecord.disclaimer && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-950/35 p-3 text-xs text-amber-200">
                    {selectedRecord.disclaimer}
                  </div>
                )}

                <p className="text-sm leading-relaxed text-white/85">{selectedRecord.summary}</p>

                {selectedRecord.objects.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                      Detected Objects ({selectedRecord.objects.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {selectedRecord.objects.map((box, idx) => {
                        const isSelected = activeBoxIdx === idx && showOverlayBoxes;
                        return (
                          <button
                            key={`${box.label}-${idx}`}
                            type="button"
                            onClick={() => {
                              if (selectedRecord.id !== overlayRecordId && selectedRecord.thumbnailDataUrl) {
                                handleSelectHistoryRecord(selectedRecord);
                              }
                              setActiveBoxIdx(idx);
                            }}
                            className={`rounded-lg border px-2 py-0.5 text-left text-xs transition-colors ${
                              isSelected
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                : 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400/60'
                            }`}
                          >
                            {box.label}
                            {typeof box.confidence === 'number'
                              ? ` · ${Math.round(box.confidence * 100)}%`
                              : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedRecord.structuredData && selectedRecord.structuredData.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                      Extracted Key-Value Fields
                    </div>
                    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.03]">
                      <table className="w-full text-left text-xs">
                        <tbody className="divide-y divide-white/[0.08]">
                          {selectedRecord.structuredData.map((row, idx) => (
                            <tr key={`${row.key}-${idx}`}>
                              <th className="w-2/5 px-3 py-1.5 font-medium text-white/60">
                                {row.key}
                              </th>
                              <td className="px-3 py-1.5 text-white">{row.value}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {selectedRecord.stepByStepBreakdown && selectedRecord.stepByStepBreakdown.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                      Step-by-Step Breakdown
                    </div>
                    <ol className="list-decimal space-y-1 pl-4 text-white/85">
                      {selectedRecord.stepByStepBreakdown.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {selectedRecord.comparisonDiffs && (
                  <div className="space-y-2 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-xs">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                      Visual Comparison Diff
                    </div>
                    {selectedRecord.comparisonDiffs.added.length > 0 && (
                      <div>
                        <div className="font-semibold text-emerald-400">Added</div>
                        <ul className="list-disc pl-4 text-white/80">
                          {selectedRecord.comparisonDiffs.added.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {selectedRecord.comparisonDiffs.removed.length > 0 && (
                      <div>
                        <div className="font-semibold text-red-400">Removed</div>
                        <ul className="list-disc pl-4 text-white/80">
                          {selectedRecord.comparisonDiffs.removed.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {selectedRecord.comparisonDiffs.changed.length > 0 && (
                      <div>
                        <div className="font-semibold text-amber-400">Changed</div>
                        <ul className="list-disc pl-4 text-white/80">
                          {selectedRecord.comparisonDiffs.changed.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {selectedRecord.comparisonDiffs.unchanged.length > 0 && (
                      <div>
                        <div className="font-semibold text-white/60">Unchanged</div>
                        <ul className="list-disc pl-4 text-white/55">
                          {selectedRecord.comparisonDiffs.unchanged.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {selectedRecord.visibleFacts.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    <div className="font-semibold text-emerald-400">Directly Visible Facts</div>
                    <ul className="list-disc space-y-1 pl-4 text-white/80">
                      {selectedRecord.visibleFacts.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {selectedRecord.uncertainObservations.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    <div className="font-semibold text-amber-400">
                      Uncertain / Low-Confidence Observations
                    </div>
                    <ul className="list-disc space-y-1 pl-4 text-white/60">
                      {selectedRecord.uncertainObservations.map((u, i) => (
                        <li key={i}>{u}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {selectedRecord.ocrText && (
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold text-white/85">
                        Extracted OCR Text ({selectedRecord.ocrLanguage || 'detected'})
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyOcr(selectedRecord.ocrText || '')}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2 py-0.5 text-[11px] text-white/70 hover:text-white transition-colors"
                      >
                        {copiedOcr ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedOcr ? 'Copied' : 'Copy OCR'}</span>
                      </button>
                    </div>
                    <pre className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/[0.1] bg-[#040907]/85 p-3 font-mono text-xs text-white/85">
                      {selectedRecord.ocrText}
                    </pre>
                  </div>
                )}

                {selectedRecord.suggestedFollowUps && selectedRecord.suggestedFollowUps.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                      Suggested Follow-Up Questions
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedRecord.suggestedFollowUps.map((chip, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={!primaryDataUrl || analyzing}
                          onClick={() => {
                            setQuestion(chip);
                            void runAnalysis({ questionOverride: chip });
                          }}
                          className="rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-left text-[11px] text-white/80 hover:border-emerald-400/50 hover:text-white disabled:opacity-40 transition-colors"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="glass-card rounded-2xl p-6 text-center text-xs text-white/60">
                Run an image analysis to view interactive bounding boxes, structured OCR extraction, math/diagram steps, and visible-fact verification here.
              </div>
            )}

            {visionHistory.length > 0 && (
              <div className="glass-card rounded-2xl p-4">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/55">
                  Recent Vision History ({visionHistory.length})
                </div>
                <div className="divide-y divide-white/[0.08]">
                  {visionHistory.slice(0, 8).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectHistoryRecord(item)}
                      className={`flex w-full items-center justify-between gap-2 py-2 text-left text-xs transition-colors ${
                        selectedRecord?.id === item.id
                          ? 'font-semibold text-emerald-300'
                          : 'text-white/80 hover:text-white'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {item.thumbnailDataUrl && (
                          <img
                            src={item.thumbnailDataUrl}
                            alt=""
                            className="h-7 w-7 shrink-0 rounded-md border border-white/[0.12] object-cover"
                          />
                        )}
                        <span className="truncate">{item.title}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-white/50">
                        {item.mode}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
