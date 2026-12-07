import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Eye,
  Play,
  Upload,
  Wrench,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  analyzeRoadSurfacePixels,
  extractVisualFeatures,
  type CVTrainResult,
  type VisionAnalysisResult,
} from '../lib/vision';
import type {
  CVDetectionBox,
  CVJob,
  CVModelConfig,
  CVModelRecord,
  CVTrainingSample,
  InfraAsset,
} from '../types/infra';

interface ComputerVisionModuleProps {
  jobs: CVJob[];
  assets: InfraAsset[];
  cvModels: CVModelRecord[];
  seededSamples: CVTrainingSample[];
  canTrainCV: boolean;
  onRefresh: () => Promise<void>;
}

/**
 * Draws a synthetic asphalt road scene with realistic aggregate grain, dark potholes,
 * and jagged linear cracks onto the canvas so users can run the local Sobel+Contour
 * pixel detector immediately without external sample files or API keys.
 */
function renderSyntheticRoadSample(canvas: HTMLCanvasElement, variant: 'pothole' | 'crack'): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#6c727a';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 3200; i++) {
    const rx = (i * 73) % w;
    const ry = (i * 137) % h;
    const shade = 92 + ((i * 29) % 45);
    ctx.fillStyle = `rgb(${shade},${shade},${shade + 3})`;
    ctx.fillRect(rx, ry, 2, 2);
  }

  ctx.fillStyle = '#d1d5db';
  ctx.fillRect(w * 0.08, 0, 8, h);

  if (variant === 'pothole') {
    ctx.fillStyle = '#1f242b';
    ctx.beginPath();
    ctx.ellipse(w * 0.42, h * 0.46, w * 0.12, h * 0.13, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#292e36';
    ctx.beginPath();
    ctx.ellipse(w * 0.72, h * 0.65, w * 0.08, h * 0.09, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#181c22';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.2, h * 0.12);
    ctx.lineTo(w * 0.28, h * 0.35);
    ctx.lineTo(w * 0.36, h * 0.54);
    ctx.lineTo(w * 0.45, h * 0.85);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(w * 0.32, h * 0.44);
    ctx.lineTo(w * 0.56, h * 0.48);
    ctx.lineTo(w * 0.74, h * 0.62);
    ctx.stroke();
  }
}

export const ComputerVisionModule: React.FC<ComputerVisionModuleProps> = ({
  jobs,
  assets,
  cvModels,
  seededSamples,
  canTrainCV,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'inspect' | 'train'>('inspect');

  // Inspect & Detect state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string>(assets[5]?.id ?? assets[0]?.id ?? '');
  const [taskType, setTaskType] = useState<CVJob['task_type']>('Pothole Detection');
  const [mediaName, setMediaName] = useState<string>('DEMO_SYNTHETIC_ROAD_SAMPLE_A.png');
  const [isDemoSample, setIsDemoSample] = useState<boolean>(true);
  const [analysis, setAnalysis] = useState<VisionAnalysisResult | null>(null);
  const [reviewerNotes, setReviewerNotes] = useState('');

  // Train CV Model state
  const [cvModelName, setCvModelName] = useState('InfraCV Optimized Surface Detector');
  const [focusTask, setFocusTask] = useState<
    'All Surface Distress' | 'Pothole Detection' | 'Visible Crack Identification'
  >('All Surface Distress');
  const [sampleLabelClass, setSampleLabelClass] = useState<'pothole' | 'crack' | 'clean'>('pothole');
  const [customSamples, setCustomSamples] = useState<CVTrainingSample[]>([]);
  const [trainResult, setTrainResult] = useState<CVTrainResult | null>(null);
  const [trainingBusy, setTrainingBusy] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const activeModel = useMemo(() => cvModels.find((m) => m.is_active === 1) ?? null, [cvModels]);
  const activeTrainedConfig = useMemo(() => {
    if (!activeModel) return null;
    try {
      return {
        name: activeModel.name,
        version: activeModel.version,
        config: JSON.parse(activeModel.config_json) as CVModelConfig,
      };
    } catch {
      return null;
    }
  }, [activeModel]);

  useEffect(() => {
    if (activeTab === 'inspect') {
      const canvas = canvasRef.current;
      if (canvas) {
        renderSyntheticRoadSample(canvas, taskType === 'Visible Crack Identification' ? 'crack' : 'pothole');
      }
    }
  }, [activeTab]);

  const drawDetectionsOverlay = (detections: CVDetectionBox[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    for (const det of detections) {
      const bx = det.x * canvas.width;
      const by = det.y * canvas.height;
      const bw = det.w * canvas.width;
      const bh = det.h * canvas.height;
      ctx.strokeStyle = det.severity === 'Severe' ? '#dc2626' : '#f59e0b';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = det.severity === 'Severe' ? '#dc2626' : '#d97706';
      const labelText = `${det.label} (${Math.round(det.confidence * 100)}%)`;
      ctx.font = '11px monospace';
      const boxW = Math.min(canvas.width - 8, labelText.length * 6.6 + 10);
      const labelX = Math.max(4, Math.min(bx, canvas.width - boxW - 4));
      const labelY = Math.max(0, by - 18);
      ctx.fillRect(labelX, labelY, boxW, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(labelText, labelX + 5, labelY + 13);
    }
  };

  const handleLoadSample = (variant: 'pothole' | 'crack') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderSyntheticRoadSample(canvas, variant);
    setTaskType(variant === 'crack' ? 'Visible Crack Identification' : 'Pothole Detection');
    setMediaName(variant === 'crack' ? 'DEMO_SYNTHETIC_CRACK_SAMPLE.png' : 'DEMO_SYNTHETIC_POTHOLE_SAMPLE.png');
    setIsDemoSample(true);
    setAnalysis(null);
    setMsg(`Loaded synthetic ${variant} pavement sample.`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErr('Only PNG, JPEG, or WebP images are supported.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErr('Image exceeds 10MB limit.');
      return;
    }
    setErr(null);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
      }
      URL.revokeObjectURL(url);
      setMediaName(file.name);
      setIsDemoSample(false);
      setAnalysis(null);
      setMsg(`Loaded "${file.name}".`);
    };
    img.src = url;
  };

  const handleRunAnalysis = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    setErr(null);
    setMsg(null);

    if (isDemoSample) {
      renderSyntheticRoadSample(canvas, taskType === 'Visible Crack Identification' ? 'crack' : 'pothole');
    }

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const result = analyzeRoadSurfacePixels(
      imgData.data,
      canvas.width,
      canvas.height,
      taskType,
      activeTrainedConfig
    );
    drawDetectionsOverlay(result.detections);
    setAnalysis(result);

    try {
      await apiFetch('/api/cv/jobs', {
        method: 'POST',
        body: JSON.stringify({
          assetId: selectedAssetId,
          mediaName,
          mediaType: 'image',
          taskType,
          modelName: result.modelName,
          modelVersion: result.modelVersion,
          isDemoSample,
          detections: result.detections,
          summaryNote: result.summaryNote,
          limitations: result.disclaimer,
        }),
      });
      setMsg('Local CV analysis logged for review.');
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to save CV job.');
    }
  };

  const handleReview = async (jobId: string, status: CVJob['reviewer_status']) => {
    setErr(null);
    try {
      await apiFetch(`/api/cv/jobs/${jobId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          reviewerStatus: status,
          reviewerNotes: reviewerNotes || `Marked ${status} by reviewer.`,
        }),
      });
      setReviewerNotes('');
      setMsg(`CV Job updated to "${status}".`);
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Review action failed.');
    }
  };

  const handleEscalate = async (jobId: string, targetType: 'work_order' | 'inspection') => {
    setErr(null);
    try {
      const res = await apiFetch<{ woCode?: string; inspectionId?: string }>(`/api/cv/jobs/${jobId}/escalate`, {
        method: 'POST',
        body: JSON.stringify({ targetType }),
      });
      setMsg(
        targetType === 'work_order'
          ? `Created Work Order ${res.woCode}.`
          : `Created Inspection ${res.inspectionId}.`
      );
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Escalation failed.');
    }
  };

  const handleUploadTrainingSample = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setErr(null);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const offscreen = document.createElement('canvas');
      offscreen.width = 160;
      offscreen.height = 100;
      const ctx = offscreen.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, offscreen.width, offscreen.height);
        const data = ctx.getImageData(0, 0, offscreen.width, offscreen.height).data;
        const feats = extractVisualFeatures(data, offscreen.width, offscreen.height);
        const newSample: CVTrainingSample = {
          id: `cv-up-${Date.now()}`,
          labelName: file.name,
          surfaceClass: sampleLabelClass,
          hasDistress: sampleLabelClass === 'clean' ? 0 : 1,
          edgeDensityPct: feats.edgeDensityPct,
          darkPatchRatioPct: feats.darkPatchRatioPct,
          localContrast: feats.localContrast,
          textureRoughness: feats.textureRoughness,
          source: 'Uploaded Image',
        };
        setCustomSamples((prev) => [...prev, newSample]);
        setMsg(`Added training image "${file.name}" (${sampleLabelClass}).`);
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleTrainCVModel = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    setTrainingBusy(true);
    try {
      const res = await apiFetch<{ id: string; version: string; result: CVTrainResult }>('/api/cv/train', {
        method: 'POST',
        body: JSON.stringify({
          name: cvModelName,
          focusTask,
          customSamples,
          activate: true,
        }),
      });
      setTrainResult(res.result);
      setMsg(`Trained & activated ${cvModelName} v${res.version} (F1: ${res.result.metrics.f1}).`);
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'CV training failed.');
    } finally {
      setTrainingBusy(false);
    }
  };

  const handleActivateModel = async (modelId: string) => {
    setErr(null);
    try {
      await apiFetch(`/api/cv/models/${modelId}/activate`, { method: 'PATCH' });
      setMsg('Active CV detection model updated.');
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Activation failed.');
    }
  };

  const allSamples = [...seededSamples, ...customSamples];
  const filteredSamples =
    focusTask === 'Pothole Detection'
      ? allSamples.filter((s) => s.surfaceClass === 'pothole' || s.surfaceClass === 'clean')
      : focusTask === 'Visible Crack Identification'
        ? allSamples.filter((s) => s.surfaceClass === 'crack' || s.surfaceClass === 'clean')
        : allSamples;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Eye className="w-6 h-6 text-blue-800" />
          <span>Computer Vision</span>
        </h1>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('inspect')}
            className={`px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'inspect' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Inspect &amp; Detect</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('train')}
            className={`px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'train' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Train CV Model</span>
          </button>
        </div>
      </div>

      <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
          <span>Preliminary visual observations only — human engineering review required before action.</span>
        </div>
        <span className="font-mono text-[11px] text-amber-900">
          Active Model:{' '}
          {activeTrainedConfig
            ? `${activeTrainedConfig.name} v${activeTrainedConfig.version}`
            : 'Baseline Sobel-Contour v1.2.0-local'}
        </span>
      </div>

      {msg && <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">{msg}</div>}
      {err && <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{err}</div>}

      {activeTab === 'inspect' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left: Input, Canvas & Local Inference Runner */}
          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="cv-asset" className="block font-medium text-slate-700 mb-1">
                  Associated Asset
                </label>
                <select
                  id="cv-asset"
                  value={selectedAssetId}
                  onChange={(e) => setSelectedAssetId(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                >
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.asset_code} · {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cv-task" className="block font-medium text-slate-700 mb-1">
                  Inspection Task
                </label>
                <select
                  id="cv-task"
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as CVJob['task_type'])}
                  className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                >
                  <option value="Pothole Detection">Pothole Detection</option>
                  <option value="Road Surface Distress">Road Surface Distress</option>
                  <option value="Visible Crack Identification">Visible Crack Identification</option>
                  <option value="Temporal Visual Comparison">Temporal Visual Comparison</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Photo</span>
                <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => handleLoadSample('pothole')}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50"
              >
                Load Demo Pothole Sample
              </button>
              <button
                type="button"
                onClick={() => handleLoadSample('crack')}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50"
              >
                Load Demo Crack Sample
              </button>
            </div>

            <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-900">
              <canvas
                ref={canvasRef}
                width={480}
                height={300}
                className="w-full h-auto block"
                data-testid="cv-analysis-canvas"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-mono truncate pr-2">
                Media: {mediaName} {isDemoSample ? '(DEMO/SYNTHETIC SAMPLE)' : '(Uploaded Evidence)'}
              </span>
              <button
                type="button"
                onClick={handleRunAnalysis}
                className="px-4 py-2 text-xs font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run Local CV Pipeline</span>
              </button>
            </div>

            {analysis && (
              <div className="p-3 rounded bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="font-semibold text-slate-900">
                  {analysis.modelName} ({analysis.modelVersion})
                </div>
                <div className="font-mono text-slate-700">
                  Edge: {analysis.edgeDensityPct}% · Dark: {analysis.darkPatchRatioPct}% · Contrast:{' '}
                  {analysis.localContrast} · Roughness: {analysis.textureRoughness}
                </div>
                <p className="text-slate-700">{analysis.summaryNote}</p>
              </div>
            )}
          </div>

          {/* Right: Processing Queue, Human Review & Escalation */}
          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">CV Processing Queue ({jobs.length})</h2>
              <span className="text-xs text-slate-500">Human review required</span>
            </div>

            <div>
              <label htmlFor="cv-rev-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Reviewer Disposition Notes
              </label>
              <input
                id="cv-rev-notes"
                value={reviewerNotes}
                onChange={(e) => setReviewerNotes(e.target.value)}
                placeholder="e.g., Confirmed deep spalling; escalate to repair squad"
                className="w-full text-xs border border-slate-300 rounded px-3 py-1.5"
              />
            </div>

            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              {jobs.map((job) => {
                const dets = JSON.parse(job.detections_json || '[]') as CVDetectionBox[];
                return (
                  <div key={job.id} className="p-3.5 rounded-md border border-slate-200 bg-slate-50 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono font-semibold text-slate-900">
                          {job.asset_code} · {job.task_type}
                        </div>
                        <div className="text-slate-600">
                          {job.media_name} {job.is_demo_sample === 1 ? '· DEMO/SYNTHETIC' : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {job.model_name} v{job.model_version} · {job.processed_at.slice(0, 16).replace('T', ' ')}
                        </div>
                      </div>
                      <span
                        className={`font-semibold whitespace-nowrap ${
                          job.reviewer_status === 'Confirmed'
                            ? 'text-emerald-700'
                            : job.reviewer_status === 'Rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {job.reviewer_status}
                      </span>
                    </div>

                    <p className="text-slate-700">{job.summary_note}</p>

                    {dets.length > 0 && (
                      <ul className="space-y-1 font-mono text-[11px] text-slate-700 border-t border-slate-200 pt-1.5">
                        {dets.map((d, idx) => (
                          <li key={idx} className="flex justify-between gap-2">
                            <span>{d.label}</span>
                            <span className="tabular-nums text-slate-600">
                              {Math.round(d.confidence * 100)}% · {d.severity}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {job.reviewer_notes && (
                      <div className="text-slate-600 italic">Note: {job.reviewer_notes}</div>
                    )}

                    <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-2">
                      {job.reviewer_status === 'Pending Review' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleReview(job.id, 'Confirmed')}
                            className="px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800 inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Confirm Finding</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReview(job.id, 'Rejected')}
                            className="px-2.5 py-1 border border-slate-300 text-slate-700 rounded hover:bg-white inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Reject False Positive</span>
                          </button>
                        </>
                      )}
                      {job.reviewer_status === 'Confirmed' && (
                        <>
                          {!job.linked_inspection_id ? (
                            <button
                              type="button"
                              onClick={() => handleEscalate(job.id, 'inspection')}
                              className="px-2.5 py-1 border border-slate-300 bg-white text-slate-800 rounded hover:bg-slate-100 inline-flex items-center gap-1"
                            >
                              <ClipboardCheck className="w-3 h-3" />
                              <span>Create Follow-up Inspection</span>
                            </button>
                          ) : (
                            <span className="text-emerald-700 font-medium">Inspection linked</span>
                          )}
                          {!job.linked_work_order_id ? (
                            <button
                              type="button"
                              onClick={() => handleEscalate(job.id, 'work_order')}
                              className="px-2.5 py-1 bg-slate-900 text-white rounded hover:bg-slate-800 inline-flex items-center gap-1"
                            >
                              <Wrench className="w-3 h-3" />
                              <span>Create Work Order</span>
                            </button>
                          ) : (
                            <span className="text-blue-800 font-medium">Work order linked</span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'train' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Real CV Visual Feature Training */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Train CV Surface Model</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Trains directly on extracted visual pixel features (Edge Density, Dark Ratio, Contrast, Roughness). Entity columns excluded.
              </p>
            </div>

            {!canTrainCV ? (
              <div className="p-3 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Switch to Trainer Mode or Admin to train Computer Vision models.
              </div>
            ) : (
              <form onSubmit={handleTrainCVModel} className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="cv-model-name" className="block font-medium text-slate-700 mb-1">
                      Model Name
                    </label>
                    <input
                      id="cv-model-name"
                      required
                      value={cvModelName}
                      onChange={(e) => setCvModelName(e.target.value)}
                      className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label htmlFor="cv-focus-task" className="block font-medium text-slate-700 mb-1">
                      Target Detection Focus
                    </label>
                    <select
                      id="cv-focus-task"
                      value={focusTask}
                      onChange={(e) =>
                        setFocusTask(
                          e.target.value as
                            | 'All Surface Distress'
                            | 'Pothole Detection'
                            | 'Visible Crack Identification'
                        )
                      }
                      className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
                    >
                      <option value="All Surface Distress">All Surface Distress</option>
                      <option value="Pothole Detection">Pothole Detection</option>
                      <option value="Visible Crack Identification">Visible Crack Identification</option>
                    </select>
                  </div>
                </div>

                {/* Add labeled road image to training set */}
                <div className="p-3 rounded border border-slate-200 bg-slate-50 space-y-2">
                  <div className="font-medium text-slate-800">Add Labeled Road Image Sample (Optional)</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Training image class label"
                      value={sampleLabelClass}
                      onChange={(e) => setSampleLabelClass(e.target.value as 'pothole' | 'crack' | 'clean')}
                      className="text-xs border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                    >
                      <option value="pothole">Label: Pothole</option>
                      <option value="crack">Label: Crack</option>
                      <option value="clean">Label: Clean Pavement</option>
                    </select>
                    <label className="px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white rounded hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Labeled Image</span>
                      <input type="file" accept="image/*" onChange={handleUploadTrainingSample} className="hidden" />
                    </label>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {filteredSamples.length} visual samples ({filteredSamples.filter((s) => s.hasDistress === 1).length} distress /{' '}
                      {filteredSamples.filter((s) => s.hasDistress === 0).length} clean)
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={trainingBusy}
                  className="w-full px-4 py-2 text-sm font-medium bg-blue-800 text-white rounded hover:bg-blue-900 disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  <span>{trainingBusy ? 'Training CV Model...' : 'Train & Activate CV Model'}</span>
                </button>
              </form>
            )}

            {trainResult && (
              <div className="p-3 rounded bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{trainResult.algorithm}</span>
                </div>
                <div className="font-mono text-slate-700 tabular-nums">
                  Train: {trainResult.trainSize} · Val: {trainResult.valSize} · F1: {trainResult.metrics.f1} · Acc:{' '}
                  {(trainResult.metrics.accuracy * 100).toFixed(1)}% · Prec:{' '}
                  {(trainResult.metrics.precision * 100).toFixed(1)}% · Rec:{' '}
                  {(trainResult.metrics.recall * 100).toFixed(1)}%
                </div>
                <pre className="text-[11px] bg-slate-900 text-slate-100 p-2.5 rounded whitespace-pre-wrap break-words">
                  {trainResult.trainingLogs.join('\n')}
                </pre>
              </div>
            )}
          </div>

          {/* Right: Trained CV Model Registry */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Trained CV Models ({cvModels.length})</h2>
            {cvModels.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-slate-300 rounded text-xs text-slate-500">
                No custom CV model trained yet. Using Baseline Sobel-Contour v1.2.0-local.
              </div>
            ) : (
              <div className="space-y-3">
                {cvModels.map((m) => {
                  const metrics = JSON.parse(m.metrics_json || '{}') as Record<string, number>;
                  const cfg = JSON.parse(m.config_json || '{}') as Partial<CVModelConfig>;
                  return (
                    <div key={m.id} className="p-3 rounded border border-slate-200 bg-slate-50 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {m.name} <span className="font-mono text-slate-500">v{m.version}</span>
                        </span>
                        <span className={`font-semibold ${m.is_active === 1 ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {m.is_active === 1 ? 'Active' : 'Standby'}
                        </span>
                      </div>
                      <div className="text-slate-600">
                        Focus: {m.focus_task} · Samples: <span className="font-mono">{m.sample_count}</span> ({m.train_size}/
                        {m.val_size})
                      </div>
                      <div className="font-mono text-slate-800 tabular-nums">
                        F1={metrics.f1} · Acc={(Number(metrics.accuracy || 0) * 100).toFixed(1)}% · Prec=
                        {(Number(metrics.precision || 0) * 100).toFixed(1)}% · Rec=
                        {(Number(metrics.recall || 0) * 100).toFixed(1)}%
                      </div>
                      {cfg.edgeThreshold && (
                        <div className="font-mono text-[11px] text-slate-600">
                          Calibrated Sobel={cfg.edgeThreshold} · DarkFactor={cfg.darkFactor} · Weights=({cfg.edgeWeight}/
                          {cfg.darkWeight})
                        </div>
                      )}
                      {canTrainCV && m.is_active !== 1 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => handleActivateModel(m.id)}
                            className="px-2.5 py-1 bg-slate-900 text-white rounded hover:bg-slate-800"
                          >
                            Set Active for Detection
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
