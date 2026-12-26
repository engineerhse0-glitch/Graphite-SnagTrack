import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CalendarClock,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Mail,
  PenTool,
  Printer,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  type Project,
  type SnagRecord,
  type SnagPhoto,
  type Organisation,
  type LocationNode,
  type SignoffRecord,
  formatDateGB,
  isSnagOverdue,
  getStatusLabel,
  getFormStatusCode,
} from '../types.ts';
import {
  generateGraphitePdfReport,
  generateAreaHandoverCertificatePdf,
  exportSnagRegisterToExcel,
} from '../lib/reportExports.ts';

interface ReportsAndSignoffProps {
  project: Project;
  snags: SnagRecord[];
  photos: SnagPhoto[];
  organisations: Organisation[];
  locations: LocationNode[];
  signoffs: SignoffRecord[];
  currentUserFullName: string;
  onSaveSignoff: (payload: {
    projectId: string;
    areaName: string;
    stage: 'joint_snagging' | 'de_snagging';
    role: 'contractor_rep' | 'consultant_insp' | 'resident_engineer' | 'client_rep';
    signerName: string;
    signatureImagePath: string;
    notes: string;
  }) => Promise<void>;
  onTriggerDigest: (mode: 'daily_digest' | 'weekly_report') => Promise<void>;
}

export const ReportsAndSignoffModule: React.FC<ReportsAndSignoffProps> = ({
  project,
  snags,
  photos,
  organisations,
  locations,
  signoffs,
  currentUserFullName,
  onSaveSignoff,
  onTriggerDigest,
}) => {
  // Report Filters
  const [disciplineFilter, setDisciplineFilter] = useState<'all' | 'civil' | 'mep'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [buildingFilter, setBuildingFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [includePhotos, setIncludePhotos] = useState<boolean>(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [dispatchMessage, setDispatchMessage] = useState<string | null>(null);

  const projectLocations = useMemo(
    () => locations.filter((l) => l.projectId === project.id),
    [locations, project.id]
  );
  const projectAreas = useMemo(
    () => projectLocations.filter((l) => l.type === 'area'),
    [projectLocations]
  );

  // Digital Sign-Off Pad state
  const [signoffStage, setSignoffStage] = useState<'joint_snagging' | 'de_snagging'>('joint_snagging');
  const [signoffRole, setSignoffRole] = useState<
    'contractor_rep' | 'consultant_insp' | 'resident_engineer' | 'client_rep'
  >('consultant_insp');
  const [signoffArea, setSignoffArea] = useState<string>(
    projectAreas[0]?.name || 'Science Laboratory G-04'
  );
  const [signerName, setSignerName] = useState<string>(currentUserFullName);
  const [signoffNotes, setSignoffNotes] = useState<string>(
    'Inspected on site in accordance with approved ITP and project specifications.'
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawnSignature, setHasDrawnSignature] = useState(false);
  const [signatureMode, setSignatureMode] = useState<'draw' | 'upload'>('upload');
  const [savedSignatureUrl, setSavedSignatureUrl] = useState<string | null>(null);
  const [signatureFeedback, setSignatureFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const signatureStorageKey = useMemo(() => {
    const keyBase = (currentUserFullName || signerName || 'inspector')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    return `snagtrack_saved_signature_${keyBase}`;
  }, [currentUserFullName, signerName]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(signatureStorageKey);
      if (stored && stored.startsWith('data:image/')) {
        setSavedSignatureUrl(stored);
      } else {
        setSavedSignatureUrl(null);
      }
    } catch {
      setSavedSignatureUrl(null);
    }
  }, [signatureStorageKey]);

  const latestConsultantSignoff = useMemo(
    () =>
      [...signoffs]
        .reverse()
        .find((sg) => sg.role === 'consultant_insp' && sg.signatureImagePath),
    [signoffs]
  );

  const effectiveInspectorSignature =
    savedSignatureUrl || latestConsultantSignoff?.signatureImagePath || null;

  const effectiveInspectorName = savedSignatureUrl
    ? signerName.trim() || currentUserFullName || 'Consultant Inspector'
    : latestConsultantSignoff?.signerName || signerName.trim() || currentUserFullName || 'Consultant Inspector';

  const ensureInspectorSignoffRecorded = async () => {
    if (!effectiveInspectorSignature) return false;
    const alreadyRecorded = signoffs.some(
      (sg) =>
        sg.role === 'consultant_insp' &&
        sg.signatureImagePath === effectiveInspectorSignature
    );
    if (!alreadyRecorded) {
      await onSaveSignoff({
        projectId: project.id,
        areaName: signoffArea || projectAreas[0]?.name || 'All Project Areas',
        stage: signoffStage,
        role: 'consultant_insp',
        signerName: effectiveInspectorName,
        signatureImagePath: effectiveInspectorSignature,
        notes: 'Auto-attached from saved inspector signature on report dispatch.',
      });
    }
    return true;
  };

  const buildings = useMemo(
    () => projectLocations.filter((l) => l.type === 'building'),
    [projectLocations]
  );
  const locMap = useMemo(
    () => new Map(projectLocations.map((l) => [l.id, l.name])),
    [projectLocations]
  );
  const orgMap = useMemo(() => new Map(organisations.map((o) => [o.id, o.name])), [organisations]);

  const filteredSnags = useMemo(() => {
    return snags.filter((s) => {
      if (s.voided) return false;
      if (disciplineFilter !== 'all' && s.discipline !== disciplineFilter) return false;
      if (buildingFilter !== 'all' && s.buildingId !== buildingFilter) return false;
      if (statusFilter === 'open_incl_reopened') {
        if (s.status !== 'open' && s.status !== 'rejected') return false;
      } else if (statusFilter === 'overdue') {
        if (!isSnagOverdue(s)) return false;
      } else if (statusFilter !== 'all' && s.status !== statusFilter) {
        return false;
      }
      if (dateFrom && s.createdAt.split('T')[0] < dateFrom) return false;
      if (dateTo && s.createdAt.split('T')[0] > dateTo) return false;
      return true;
    });
  }, [snags, disciplineFilter, statusFilter, buildingFilter, dateFrom, dateTo]);

  // Compute Area Handover Readiness (All Cat A and Cat B snags in that area are closed)
  const areaHandoverMatrix = useMemo(() => {
    const map = new Map<string, SnagRecord[]>();
    for (const s of snags) {
      if (s.voided) continue;
      const areaKey = s.area || 'General Area';
      if (!map.has(areaKey)) map.set(areaKey, []);
      map.get(areaKey)!.push(s);
    }

    return Array.from(map.entries()).map(([areaName, list]) => {
      const catAB = list.filter((s) => s.category === 'A' || s.category === 'B');
      const openCatAB = catAB.filter((s) => s.status !== 'closed');
      const eligibleForHandover = openCatAB.length === 0 && list.length > 0;
      return {
        areaName,
        total: list.length,
        catABTotal: catAB.length,
        catABClosed: catAB.length - openCatAB.length,
        openCatABCount: openCatAB.length,
        eligibleForHandover,
        snags: list,
      };
    });
  }, [snags]);

  // Canvas signature drawing handlers
  const startDraw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    ctx.strokeStyle = '#2B2E33';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
    setIsDrawing(true);
    setHasDrawnSignature(true);
  };

  const moveDraw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
  };

  const endDraw = () => {
    setIsDrawing(false);
  };

  const clearSignatureCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnSignature(false);
  };

  const handleUploadSignatureFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSignatureFeedback({
        type: 'error',
        text: 'Please upload a PNG, JPG, or WEBP signature image.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setSignatureFeedback({
        type: 'error',
        text: 'Could not read the signature image. Please try another file.',
      });
    };
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        setSignatureFeedback({
          type: 'error',
          text: 'Unsupported or corrupted image file.',
        });
      };
      img.onload = () => {
        const MAX_W = 560;
        const MAX_H = 180;
        const scale = Math.min(1, MAX_W / img.width, MAX_H / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        // Clean near-white paper backgrounds so scanned/photo signatures look crisp on PDFs
        try {
          const imgData = ctx.getImageData(0, 0, w, h);
          const data = imgData.data;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            if (r > 235 && g > 235 && b > 235) {
              data[i + 3] = 0;
            }
          }
          ctx.putImageData(imgData, 0, 0);
        } catch {
          // Keep original pixels if canvas pixel access is unavailable
        }
        const cleanedDataUrl = off.toDataURL('image/png');
        try {
          localStorage.setItem(signatureStorageKey, cleanedDataUrl);
        } catch {
          // Storage full; keep in session state
        }
        setSavedSignatureUrl(cleanedDataUrl);
        setHasDrawnSignature(false);
        setSignatureMode('upload');
        setSignatureFeedback({
          type: 'success',
          text: 'Signature saved! You can reuse it anytime without uploading again.',
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveDrawnSignatureForReuse = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawnSignature) return;
    const dataUrl = canvas.toDataURL('image/png');
    try {
      localStorage.setItem(signatureStorageKey, dataUrl);
    } catch {
      // Storage full; keep in session state
    }
    setSavedSignatureUrl(dataUrl);
    setSignatureFeedback({
      type: 'success',
      text: 'Drawn signature saved for reuse across future sign-offs.',
    });
  };

  const handleDeleteSavedSignature = () => {
    try {
      localStorage.removeItem(signatureStorageKey);
    } catch {
      // Ignore storage error
    }
    setSavedSignatureUrl(null);
    setSignatureFeedback({
      type: 'success',
      text: 'Saved signature removed.',
    });
  };

  const handleSaveDigitalSignoff = async () => {
    if (!signerName.trim()) return;
    let dataUrl: string | null = null;

    if (signatureMode === 'upload' && savedSignatureUrl) {
      dataUrl = savedSignatureUrl;
    } else if (hasDrawnSignature && canvasRef.current) {
      dataUrl = canvasRef.current.toDataURL('image/png');
    } else if (savedSignatureUrl) {
      dataUrl = savedSignatureUrl;
    } else if (canvasRef.current) {
      // Fallback: auto-render stylized signature on canvas
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.font = 'italic 600 22px Georgia, serif';
        ctx.fillStyle = '#2B2E33';
        ctx.fillText(signerName.trim(), 24, 55);
      }
      dataUrl = canvas.toDataURL('image/png');
    }

    if (!dataUrl) return;
    await onSaveSignoff({
      projectId: project.id,
      areaName: signoffArea,
      stage: signoffStage,
      role: signoffRole,
      signerName: signerName.trim(),
      signatureImagePath: dataUrl,
      notes: signoffNotes.trim(),
    });
    clearSignatureCanvas();
    setSignatureFeedback({
      type: 'success',
      text:
        savedSignatureUrl && signatureMode === 'upload'
          ? 'Sign-off recorded using your saved signature (kept ready for reuse).'
          : 'Digital sign-off recorded and added to reports.',
    });
  };

  // Summary by category helper for A4 Landscape Preview
  const summaryStats = useMemo(() => {
    const calc = (cat?: 'A' | 'B' | 'C') => {
      const list = cat ? filteredSnags.filter((s) => s.category === cat) : filteredSnags;
      const raised = list.length;
      const closed = list.filter((s) => s.status === 'closed').length;
      const awaiting = list.filter((s) => s.status === 'rectified').length;
      const open = list.filter((s) => s.status === 'open' || s.status === 'rejected').length;
      const overdue = list.filter((s) => isSnagOverdue(s)).length;
      const rate = raised > 0 ? Math.round((closed / raised) * 100) : 0;
      return { raised, closed, awaiting, open, overdue, rate };
    };
    return {
      A: calc('A'),
      B: calc('B'),
      C: calc('C'),
      Total: calc(),
    };
  }, [filteredSnags]);

  return (
    <div className="space-y-6">
      {/* 1. Report Generator Filter Bar & Export Controls */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#2B2E33] dark:text-white">
              Reports
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isGeneratingPdf}
              onClick={async () => {
                setIsGeneratingPdf(true);
                try {
                  await generateGraphitePdfReport({
                    project,
                    snags: filteredSnags,
                    photos,
                    organisations,
                    locations,
                    signoffs,
                    includePhotos,
                    disciplineFilter,
                    inspectorName: effectiveInspectorName,
                    inspectorSignatureUrl: effectiveInspectorSignature,
                  });
                } finally {
                  setIsGeneratingPdf(false);
                }
              }}
              className="min-h-[44px] px-4 py-2 rounded-md bg-[#CF641F] text-white text-xs font-bold hover:bg-[#b55518] transition-colors flex items-center gap-2 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>
                {isGeneratingPdf
                  ? 'Rendering A4 Landscape PDF…'
                  : 'Download Graphite PDF Report (A4 Landscape)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportSnagRegisterToExcel({
                  project,
                  snags: filteredSnags,
                  photos,
                  organisations,
                  locations,
                })
              }
              className="min-h-[44px] px-4 py-2 rounded-md bg-[#2E7D32] text-white text-xs font-bold hover:bg-green-800 transition-colors flex items-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel Register (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Report Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-neutral-200 dark:border-neutral-800">
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
              Discipline
            </label>
            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value as any)}
              className="w-full min-h-[40px] px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
            >
              <option value="all">All disciplines</option>
              <option value="civil">Civil</option>
              <option value="mep">MEP</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
              Status Filter
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full min-h-[40px] px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="open_incl_reopened">Open (incl. Reopened)</option>
              <option value="rectified">Awaiting Verification</option>
              <option value="closed">Closed (Code C)</option>
              <option value="overdue">Overdue Only</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
              Building
            </label>
            <select
              value={buildingFilter}
              onChange={(e) => setBuildingFilter(e.target.value)}
              className="w-full min-h-[40px] px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
            >
              <option value="all">All Buildings</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
              Date Range (From / To)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="min-h-[40px] px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="min-h-[40px] px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
              />
            </div>
          </div>

          <div className="flex items-end">
            <label className="w-full min-h-[40px] px-3 py-2 rounded border border-neutral-300 dark:border-neutral-700 bg-[#F4F3F1] dark:bg-[#181A1D] flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={includePhotos}
                onChange={(e) => setIncludePhotos(e.target.checked)}
                className="rounded accent-[#CF641F]"
              />
              <span>Include Before/After Photo Pages</span>
            </label>
          </div>
        </div>
      </div>

      {/* 2. Scheduled Weekly Report (Monday 08:00 Asia/Dubai) & Daily 48h Digest */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#2B2E33] dark:text-white flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#CF641F]" />
              <span>Automated Scheduled Reports &amp; Daily Digest</span>
            </h2>
            <span className="text-xs font-mono text-[#2E7D32] font-semibold">
              Asia/Dubai (GST · UTC+4)
            </span>
          </div>

          <p className="text-xs text-neutral-600 dark:text-neutral-300">
            Weekly PDF &amp; Excel register reports are automatically dispatched every{' '}
            <strong>Monday at 08:00 Asia/Dubai</strong> to the Project Director (PD), Resident Engineer (RE), and Contractor Project Managers. Daily digests notify teams of items due within 48 hours and overdue.
          </p>

          {dispatchMessage && (
            <div className="p-2.5 rounded bg-[#2E7D32]/15 text-[#2E7D32] text-xs font-semibold">
              {dispatchMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={async () => {
                const sigAttached = await ensureInspectorSignoffRecorded();
                await onTriggerDigest('weekly_report');
                setDispatchMessage(
                  sigAttached
                    ? `Dispatched Weekly Snagging Report (Monday 08:00 GST format) to PD, RE, and Contractor PMs with ${effectiveInspectorName}'s signature attached.`
                    : 'Dispatched Weekly Snagging Report (Monday 08:00 GST format) to PD, RE, and Contractor PMs.'
                );
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#2B2E33] text-white text-xs font-semibold hover:bg-neutral-800 flex items-center gap-1.5 cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-[#CF641F]" />
              <span>Dispatch Weekly Report Now</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const sigAttached = await ensureInspectorSignoffRecorded();
                await onTriggerDigest('daily_digest');
                setDispatchMessage(
                  sigAttached
                    ? `Dispatched 48-Hour Due & Overdue Daily Digest via Email & Web Push with ${effectiveInspectorName}'s signature attached.`
                    : 'Dispatched 48-Hour Due & Overdue Daily Digest via Email & Web Push.'
                );
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              Send Daily 48h &amp; Overdue Digest
            </button>
          </div>
        </div>

        {/* 3. Area De-Snagging Handover Certificates */}
        <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#2B2E33] dark:text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-[#CF641F]" />
              <span>Handover Certificates per Area</span>
            </h2>
            <span className="text-xs text-neutral-500">
              Unlocks when all Cat. A &amp; B snags are Closed
            </span>
          </div>

          <div className="divide-y divide-neutral-200 dark:divide-neutral-800 max-h-48 overflow-y-auto text-xs">
            {areaHandoverMatrix.map((item) => (
              <div
                key={item.areaName}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-[#2B2E33] dark:text-white">
                    {item.areaName}
                  </div>
                  <div className="text-neutral-500 tabular-nums">
                    Cat. A &amp; B Closed: {item.catABClosed}/{item.catABTotal} · Total Snags:{' '}
                    {item.total}
                  </div>
                </div>

                {item.eligibleForHandover ? (
                  <button
                    type="button"
                    onClick={() =>
                      generateAreaHandoverCertificatePdf({
                        project,
                        areaName: item.areaName,
                        areaSnags: item.snags,
                        signoffs,
                        inspectorName: effectiveInspectorName,
                        inspectorSignatureUrl: effectiveInspectorSignature,
                      })
                    }
                    className="px-3 py-1.5 rounded bg-[#2E7D32] text-white font-bold hover:bg-green-800 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Download Certificate PDF
                  </button>
                ) : (
                  <span className="text-[#B3261E] font-semibold whitespace-nowrap">
                    {item.openCatABCount} Cat. A/B Open
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 4. Digital Sign-Off per Inspection Round (4 Roles) */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#2B2E33] dark:text-white flex items-center gap-2">
              <PenTool className="w-4 h-4 text-[#CF641F]" />
              <span>Digital Sign-Off per Inspection Round (Included in PDF)</span>
            </h2>
            <p className="text-xs text-neutral-500">
              Capture on-screen signatures for Contractor Representative, Consultant Inspector, Resident Engineer, and Client Representative.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Signature Capture Form */}
          <div className="lg:col-span-6 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Inspection Round</label>
                <select
                  value={signoffStage}
                  onChange={(e) => setSignoffStage(e.target.value as any)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                >
                  <option value="joint_snagging">Joint Snagging Inspection</option>
                  <option value="de_snagging">De-Snagging Final Verification</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Signatory Role (4 Roles)</label>
                <select
                  value={signoffRole}
                  onChange={(e) => setSignoffRole(e.target.value as any)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                >
                  <option value="contractor_rep">1. Contractor Representative</option>
                  <option value="consultant_insp">2. Consultant Inspector</option>
                  <option value="resident_engineer">3. Resident Engineer</option>
                  <option value="client_rep">4. Client Representative</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Area / Location</label>
                <input
                  type="text"
                  value={signoffArea}
                  onChange={(e) => setSignoffArea(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Signatory Full Name</label>
                <input
                  type="text"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="inline-flex rounded-md bg-neutral-100 dark:bg-[#181A1D] p-0.5 border border-neutral-200 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => setSignatureMode('upload')}
                    className={`px-3 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                      signatureMode === 'upload'
                        ? 'bg-[#2B2E33] text-white'
                        : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload / Saved</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignatureMode('draw')}
                    className={`px-3 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                      signatureMode === 'draw'
                        ? 'bg-[#2B2E33] text-white'
                        : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    <PenTool className="w-3 h-3" />
                    <span>Draw Signature</span>
                  </button>
                </div>

                {signatureMode === 'draw' ? (
                  <div className="flex items-center gap-3">
                    {hasDrawnSignature && (
                      <button
                        type="button"
                        onClick={handleSaveDrawnSignatureForReuse}
                        className="text-[#CF641F] font-semibold hover:underline cursor-pointer"
                      >
                        Save for Reuse
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearSignatureCanvas}
                      className="text-neutral-500 hover:text-[#B3261E] cursor-pointer"
                    >
                      Clear Pad
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => sigFileInputRef.current?.click()}
                    className="text-[#CF641F] font-semibold hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{savedSignatureUrl ? 'Replace Image' : 'Choose Image'}</span>
                  </button>
                )}
              </div>

              <input
                ref={sigFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/*"
                onChange={handleUploadSignatureFile}
                className="hidden"
              />

              {signatureMode === 'upload' ? (
                savedSignatureUrl ? (
                  <div className="relative w-full h-24 rounded border border-[#CF641F]/60 bg-white flex items-center justify-center p-2">
                    <img
                      src={savedSignatureUrl}
                      alt={`${signerName || 'Inspector'} saved signature`}
                      className="max-h-full max-w-full object-contain"
                    />
                    <span className="absolute left-2 bottom-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#2E7D32]">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Saved for reuse</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleDeleteSavedSignature}
                      title="Delete saved signature"
                      aria-label="Delete saved signature"
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/65 hover:bg-[#B3261E] text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => sigFileInputRef.current?.click()}
                    className="w-full h-24 rounded border-2 border-dashed border-neutral-300 dark:border-neutral-700 hover:border-[#CF641F] bg-[#F4F3F1] dark:bg-[#181A1D] hover:bg-[#FBEFE6]/60 dark:hover:bg-[#CF641F]/10 flex flex-col items-center justify-center gap-1.5 text-neutral-600 dark:text-neutral-300 cursor-pointer transition-colors"
                  >
                    <Upload className="w-5 h-5 text-[#CF641F]" />
                    <span className="text-xs font-bold text-[#2B2E33] dark:text-white">
                      Upload Signature Image (PNG / JPG)
                    </span>
                    <span className="text-[11px] text-neutral-500">
                      Upload once — automatically saved &amp; reused on future inspections
                    </span>
                  </button>
                )
              ) : (
                <canvas
                  ref={canvasRef}
                  width={440}
                  height={100}
                  onMouseDown={startDraw}
                  onMouseMove={moveDraw}
                  onMouseUp={endDraw}
                  onMouseLeave={endDraw}
                  onTouchStart={startDraw}
                  onTouchMove={moveDraw}
                  onTouchEnd={endDraw}
                  className="w-full h-24 rounded border border-neutral-300 bg-[#F4F3F1] cursor-crosshair touch-none"
                />
              )}

              {signatureFeedback && (
                <div
                  className={`text-[11px] font-semibold px-2.5 py-1.5 rounded ${
                    signatureFeedback.type === 'error'
                      ? 'bg-[#B3261E]/10 text-[#B3261E]'
                      : 'bg-[#2E7D32]/10 text-[#2E7D32]'
                  }`}
                >
                  {signatureFeedback.text}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleSaveDigitalSignoff}
                className="min-h-[42px] px-4 py-2 rounded-md bg-[#CF641F] text-white text-xs font-bold hover:bg-[#b55518] cursor-pointer"
              >
                {signatureMode === 'upload' && savedSignatureUrl
                  ? 'Record Sign-Off with Saved Signature'
                  : 'Record Digital Signature'}
              </button>
            </div>
          </div>

          {/* Right: Recorded Sign-Offs */}
          <div className="lg:col-span-6 border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-2.5 max-h-72 overflow-y-auto">
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
              Recorded Inspection Signatures ({signoffs.length})
            </h3>
            {signoffs.length === 0 ? (
              <div className="text-xs text-neutral-400 py-8 text-center">
                No digital sign-offs recorded yet. Sign on the left pad to append to PDF reports.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {signoffs.map((sg) => (
                  <div
                    key={sg.id}
                    className="p-2.5 rounded border border-neutral-200 dark:border-neutral-700 bg-[#F4F3F1]/50 dark:bg-[#181A1D] text-xs space-y-1"
                  >
                    <div className="font-bold text-[#2B2E33] dark:text-white">
                      {sg.role.replace(/_/g, ' ').toUpperCase()}
                    </div>
                    <div className="text-neutral-600 dark:text-neutral-300">
                      {sg.signerName} · {sg.areaName}
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      {sg.stage === 'joint_snagging' ? 'Joint Snagging' : 'De-Snagging'} ·{' '}
                      {formatDateGB(sg.signedAt)}
                    </div>
                    {sg.signatureImagePath && (
                      <img
                        src={sg.signatureImagePath}
                        alt={sg.signerName}
                        className="h-10 bg-white rounded border border-neutral-200 px-2 object-contain"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 5. Live On-Screen A4 Landscape Graphite Report Preview */}
      <div className="bg-white text-[#2B2E33] border border-neutral-300 rounded-lg shadow-md p-6 space-y-5 overflow-x-auto">
        {/* Top Orange Accent Bar */}
        <div className="h-2 w-full bg-[#CF641F] rounded-xs" />

        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 pb-4">
          <div>
            <h2 className="text-xl font-bold tracking-wide text-[#2B2E33]">
              Snagging report
            </h2>
          </div>
          <div className="px-4 py-2 rounded bg-[#CF641F] text-white font-heading font-bold tracking-[0.25em] text-sm">
            GRAPHITE
          </div>
        </div>

        {/* Project Details Table */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs border border-neutral-300 rounded p-3 bg-[#FBEFE6]/40">
          <div>
            <span className="font-bold">Project:</span> {project.name}
          </div>
          <div>
            <span className="font-bold">Client:</span> {project.client}
          </div>
          <div>
            <span className="font-bold">Contract No:</span> {project.contractNo}
          </div>
          <div>
            <span className="font-bold">Consultant:</span> {project.consultant}
          </div>
          <div>
            <span className="font-bold">Handover Date:</span> {formatDateGB(project.handoverDate)}
          </div>
          <div>
            <span className="font-bold">Closure Rate:</span> {summaryStats.Total.rate}%
          </div>
        </div>

        {/* Summary by Category Table */}
        <table className="w-full text-xs border-collapse border border-neutral-300 tabular-nums">
          <thead>
            <tr className="bg-[#2B2E33] text-white">
              <th className="p-2 text-left">Category</th>
              <th className="p-2 text-center">Raised</th>
              <th className="p-2 text-center">Closed</th>
              <th className="p-2 text-center">Awaiting Verification</th>
              <th className="p-2 text-center">Open (incl. Reopened)</th>
              <th className="p-2 text-center">Overdue</th>
              <th className="p-2 text-center">Closure Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-300">
            {(['A', 'B', 'C'] as const).map((cat) => (
              <tr key={cat}>
                <td className="p-2 font-bold">
                  Category {cat} ({project.catDays[cat]} days target)
                </td>
                <td className="p-2 text-center">{summaryStats[cat].raised}</td>
                <td className="p-2 text-center text-[#2E7D32] font-semibold">
                  {summaryStats[cat].closed}
                </td>
                <td className="p-2 text-center text-[#2F5E9E] font-semibold">
                  {summaryStats[cat].awaiting}
                </td>
                <td className="p-2 text-center text-[#B86A00] font-semibold">
                  {summaryStats[cat].open}
                </td>
                <td className="p-2 text-center text-[#B3261E] font-bold">
                  {summaryStats[cat].overdue}
                </td>
                <td className="p-2 text-center font-bold">{summaryStats[cat].rate}%</td>
              </tr>
            ))}
            <tr className="bg-[#F4F3F1] font-bold">
              <td className="p-2">TOTAL</td>
              <td className="p-2 text-center">{summaryStats.Total.raised}</td>
              <td className="p-2 text-center text-[#2E7D32]">{summaryStats.Total.closed}</td>
              <td className="p-2 text-center text-[#2F5E9E]">{summaryStats.Total.awaiting}</td>
              <td className="p-2 text-center text-[#B86A00]">{summaryStats.Total.open}</td>
              <td className="p-2 text-center text-[#B3261E]">{summaryStats.Total.overdue}</td>
              <td className="p-2 text-center">{summaryStats.Total.rate}%</td>
            </tr>
          </tbody>
        </table>

        {/* Photo Pages Preview (2 snags per page, BEFORE red label and AFTER green label side by side) */}
        {includePhotos && filteredSnags.length > 0 && (
          <div className="space-y-4 pt-2">
            <h3 className="text-sm font-bold text-[#2B2E33]">
              Photographic Appendix Preview (2 Snags Per Page · Side-by-Side Before &amp; After)
            </h3>
            <div className="grid grid-cols-1 gap-4">
              {filteredSnags.slice(0, 4).map((s) => {
                const bPhoto = photos.find((p) => p.snagId === s.id && p.stage === 'before');
                const aPhoto = photos.find((p) => p.snagId === s.id && p.stage === 'after');
                return (
                  <div key={s.id} className="border border-neutral-300 rounded overflow-hidden">
                    <div className="bg-[#2B2E33] text-white px-3 py-1.5 text-xs font-bold flex flex-wrap items-center justify-between">
                      <span>
                        {s.no} · Cat. {s.category} · {s.tradeCode} · {s.area}
                      </span>
                      <span>Status: {getStatusLabel(s.status)}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#F4F3F1]/40">
                      <div>
                        <div className="bg-[#B3261E] text-white px-2.5 py-1 text-[11px] font-bold">
                          BEFORE (DEFECT RECORDED)
                        </div>
                        {bPhoto ? (
                          <img
                            src={bPhoto.storagePath}
                            alt="Before"
                            referrerPolicy="no-referrer"
                            className="w-full h-44 object-cover border border-neutral-300"
                          />
                        ) : (
                          <div className="h-44 flex items-center justify-center bg-neutral-100 text-xs text-neutral-400">
                            No Before Photo
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="bg-[#2E7D32] text-white px-2.5 py-1 text-[11px] font-bold">
                          AFTER (RECTIFICATION EVIDENCE)
                        </div>
                        {aPhoto ? (
                          <img
                            src={aPhoto.storagePath}
                            alt="After"
                            referrerPolicy="no-referrer"
                            className="w-full h-44 object-cover border border-neutral-300"
                          />
                        ) : (
                          <div className="h-44 flex items-center justify-center bg-neutral-100 text-xs text-neutral-400">
                            Awaiting Contractor After Photo
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Signatures Preview (automatically attaches saved Consultant Inspector signature) */}
        <div className="pt-2 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#2B2E33]">
            Sign-Off &amp; Verification
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
            {(
              [
                { key: 'contractor_rep', title: 'Contractor Representative' },
                { key: 'consultant_insp', title: 'Consultant Inspector' },
                { key: 'resident_engineer', title: 'Resident Engineer' },
                { key: 'client_rep', title: 'Client Representative' },
              ] as const
            ).map((roleItem) => {
              const matched = [...signoffs].reverse().find((s) => s.role === roleItem.key);
              const sigUrl =
                matched?.signatureImagePath ||
                (roleItem.key === 'consultant_insp' ? effectiveInspectorSignature : null);
              const name =
                matched?.signerName ||
                (roleItem.key === 'consultant_insp' && effectiveInspectorSignature
                  ? effectiveInspectorName
                  : '');
              const signedDate = matched
                ? formatDateGB(matched.signedAt)
                : formatDateGB(new Date());
              return (
                <div
                  key={roleItem.key}
                  className="border border-neutral-300 rounded overflow-hidden bg-white"
                >
                  <div className="bg-[#2B2E33] text-white text-[10px] font-bold px-2 py-1 text-center">
                    {roleItem.title}
                  </div>
                  <div className="p-2 flex flex-col justify-between min-h-[78px]">
                    {sigUrl ? (
                      <>
                        <div className="h-11 flex items-center justify-center">
                          <img
                            src={sigUrl}
                            alt={name}
                            className="max-h-10 max-w-full object-contain"
                          />
                        </div>
                        <div className="border-t border-neutral-200 pt-1 text-center">
                          <div className="font-bold text-[#2B2E33] truncate">{name}</div>
                          <div className="text-[10px] text-neutral-500">{signedDate}</div>
                        </div>
                      </>
                    ) : (
                      <div className="flex-1 flex items-center justify-center text-[10px] text-neutral-400">
                        Awaiting signature
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer matching specification */}
        <div className="pt-3 border-t border-[#CF641F] flex items-center justify-between text-[11px] text-neutral-500">
          <span>
            GRAPHITE INTERNATIONAL LLC | {project.name} | {formatDateGB(new Date())}
          </span>
          <span>Page 1 of {Math.max(1, 1 + Math.ceil(filteredSnags.length / 2))}</span>
        </div>
      </div>
    </div>
  );
};
