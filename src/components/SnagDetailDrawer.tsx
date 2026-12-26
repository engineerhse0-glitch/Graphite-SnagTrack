import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  FileWarning,
  History,
  Lock,
  Maximize2,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  type SnagRecord,
  type SnagPhoto,
  type SnagEvent,
  type ExtensionRequest,
  type Organisation,
  type LocationNode,
  type TradeItem,
  formatDateGB,
  formatDateTimeGB,
  isSnagOverdue,
  getStatusLabel,
} from '../types.ts';
import { compressAndStampPhoto, getDeviceId } from '../lib/dexieDb.ts';

interface SnagDetailDrawerProps {
  snag: SnagRecord | null;
  onClose: () => void;
  photos: SnagPhoto[];
  events: SnagEvent[];
  extensionRequests: ExtensionRequest[];
  organisations: Organisation[];
  locations: LocationNode[];
  trades: TradeItem[];
  userRole: string;
  userOrganisationId: string | null;
  onTransitionStatus: (params: {
    snagId: string;
    toStatus: 'open' | 'rectified' | 'closed' | 'rejected';
    note?: string;
    actionTaken?: string;
    afterPhotos?: { storagePath: string; thumbPath: string; takenAt: string }[];
  }) => Promise<void>;
  onChangeTargetDate: (snagId: string, newDate: string, reason: string) => Promise<void>;
  onAddBeforePhotos: (
    snagId: string,
    photos: { storagePath: string; thumbPath: string; takenAt: string }[]
  ) => Promise<void>;
  onDeletePhoto?: (snagId: string, photoId: string) => Promise<void>;
  onRequestExtension: (snagId: string, newDate: string, reason: string) => Promise<void>;
  onDecideExtension: (
    extId: string,
    status: 'approved' | 'declined',
    decisionNote: string
  ) => Promise<void>;
  onVoidSnag: (snagId: string, reason: string) => Promise<void>;
}

export const SnagDetailDrawer: React.FC<SnagDetailDrawerProps> = ({
  snag,
  onClose,
  photos,
  events,
  extensionRequests,
  organisations,
  locations,
  trades,
  userRole,
  userOrganisationId,
  onTransitionStatus,
  onChangeTargetDate,
  onAddBeforePhotos,
  onDeletePhoto,
  onRequestExtension,
  onDecideExtension,
  onVoidSnag,
}) => {
  const [actionTakenInput, setActionTakenInput] = useState('');
  const [newAfterPhotos, setNewAfterPhotos] = useState<
    { storagePath: string; thumbPath: string; takenAt: string }[]
  >([]);
  const [consultantRemark, setConsultantRemark] = useState('');
  const [reopenReason, setReopenReason] = useState('');
  const [voidReasonInput, setVoidReasonInput] = useState('');

  const [extDateInput, setExtDateInput] = useState('');
  const [extReasonInput, setExtReasonInput] = useState('');

  const [targetDateEdit, setTargetDateEdit] = useState('');
  const [targetDateReason, setTargetDateReason] = useState('');

  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  if (!snag) return null;

  const snagPhotosList = photos.filter((p) => p.snagId === snag.id);
  const beforePhotos = snagPhotosList.filter((p) => p.stage === 'before');
  const existingAfterPhotos = snagPhotosList.filter((p) => p.stage === 'after');
  const snagEventsList = events
    .filter((e) => e.snagId === snag.id)
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  const snagExtensions = extensionRequests.filter((r) => r.snagId === snag.id);

  const locMap = new Map(locations.map((l) => [l.id, l.name]));
  const orgMap = new Map(organisations.map((o) => [o.id, o.name]));
  const tradeObj = trades.find((t) => t.code === snag.tradeCode);

  const buildingName = snag.buildingId ? locMap.get(snag.buildingId) || '—' : '—';
  const levelName = snag.levelId ? locMap.get(snag.levelId) || '—' : '—';
  const assignedOrgName = snag.actionByOrgId
    ? orgMap.get(snag.actionByOrgId) || 'Unassigned'
    : 'Unassigned';

  const overdue = isSnagOverdue(snag);
  const isConsultant = ['pd', 're', 'insp'].includes(userRole);
  const isContractorAssigned = userRole === 'con';
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const handleUploadAfterPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setIsBusy(true);
    try {
      const remaining = 6 - (existingAfterPhotos.length + newAfterPhotos.length);
      const locLabel = `${buildingName.split('(')[0].trim()} / ${snag.area}`;
      const processed: { storagePath: string; thumbPath: string; takenAt: string }[] = [];
      for (const file of files.slice(0, remaining)) {
        const stamped = await compressAndStampPhoto(file, {
          snagNo: snag.no,
          locationLabel: locLabel,
          stage: 'AFTER',
        });
        processed.push({
          storagePath: stamped,
          thumbPath: stamped,
          takenAt: new Date().toISOString(),
        });
      }
      setNewAfterPhotos((prev) => [...prev, ...processed]);
    } finally {
      setIsBusy(false);
      e.target.value = '';
    }
  };

  const captureSampleAfterPhoto = async () => {
    setIsBusy(true);
    try {
      const sampleUrl =
        snag.discipline === 'civil'
          ? '/src/assets/images/snag_concrete_honeycomb_after_1794308092382.jpg'
          : '/src/assets/images/snag_mep_duct_insulation_after_1794308095132.jpg';
      const locLabel = `${buildingName.split('(')[0].trim()} / ${snag.area}`;
      const stamped = await compressAndStampPhoto(sampleUrl, {
        snagNo: snag.no,
        locationLabel: locLabel,
        stage: 'AFTER',
      });
      setNewAfterPhotos((prev) => [
        ...prev,
        { storagePath: stamped, thumbPath: stamped, takenAt: new Date().toISOString() },
      ]);
    } finally {
      setIsBusy(false);
    }
  };

  const handleUploadExtraBeforePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setIsBusy(true);
    try {
      const remaining = 6 - beforePhotos.length;
      const locLabel = `${buildingName.split('(')[0].trim()} / ${snag.area}`;
      const processed: { storagePath: string; thumbPath: string; takenAt: string }[] = [];
      for (const file of files.slice(0, remaining)) {
        const stamped = await compressAndStampPhoto(file, {
          snagNo: snag.no,
          locationLabel: locLabel,
          stage: 'BEFORE',
        });
        processed.push({
          storagePath: stamped,
          thumbPath: stamped,
          takenAt: new Date().toISOString(),
        });
      }
      await onAddBeforePhotos(snag.id, processed);
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setIsBusy(false);
      e.target.value = '';
    }
  };

  const handleDeleteSavedPhoto = async (photoId: string) => {
    if (!onDeletePhoto || snag.voided) return;
    setErrorBanner(null);
    setIsBusy(true);
    try {
      await onDeletePhoto(snag.id, photoId);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not delete photo.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleContractorSubmitRectification = async () => {
    setErrorBanner(null);
    const finalActionText = (actionTakenInput || snag.actionTaken).trim();
    if (!finalActionText) {
      setErrorBanner('Action Taken description is mandatory before submitting rectification.');
      return;
    }
    if (existingAfterPhotos.length + newAfterPhotos.length < 1) {
      setErrorBanner('At least one AFTER photo is mandatory to submit rectification.');
      return;
    }

    setIsBusy(true);
    try {
      await onTransitionStatus({
        snagId: snag.id,
        toStatus: 'rectified',
        actionTaken: finalActionText,
        note: finalActionText,
        afterPhotos: newAfterPhotos,
      });
      setNewAfterPhotos([]);
      setActionTakenInput('');
      setSuccessBanner(
        'Rectification & Close-Out Picture submitted! Snag is now Awaiting Consultant Inspector Verification.'
      );
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleConsultantDecision = async (toStatus: 'closed' | 'rejected') => {
    setErrorBanner(null);
    if (toStatus === 'rejected' && !consultantRemark.trim()) {
      setErrorBanner('Mandatory rejection remark is required when rejecting a rectification.');
      return;
    }
    setIsBusy(true);
    try {
      await onTransitionStatus({
        snagId: snag.id,
        toStatus,
        note:
          consultantRemark.trim() ||
          (toStatus === 'closed' ? 'Verified on site and closed.' : ''),
      });
      setConsultantRemark('');
      setSuccessBanner(
        toStatus === 'closed'
          ? 'Snag Verified & Accepted — De-Snagging Complete (Status: Closed Code C)!'
          : 'Rectification Rejected & Reopened (Code R) with remark sent to Contractor.'
      );
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
      <div className="w-full max-w-3xl bg-white dark:bg-[#23262B] h-full flex flex-col shadow-2xl border-l border-neutral-200 dark:border-neutral-800 overflow-hidden">
        {/* Drawer Header */}
        <div className="bg-[#2B2E33] px-5 py-4 flex items-center justify-between border-b border-neutral-700 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-300">
              <span className="font-mono text-base font-bold text-white">{snag.no}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  snag.category === 'A'
                    ? 'text-[#ff7b72] font-bold'
                    : snag.category === 'B'
                    ? 'text-[#ffa657] font-bold'
                    : 'text-neutral-300 font-semibold'
                }
              >
                Category {snag.category}
              </span>
              <span aria-hidden="true">·</span>
              <span>{getStatusLabel(snag.status)}</span>
              {overdue && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#ff7b72] font-bold">OVERDUE</span>
                </>
              )}
              {snag.voided && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-400 font-bold">VOIDED</span>
                </>
              )}
            </div>
            <p className="text-xs text-neutral-400 mt-0.5 truncate">
              {buildingName} &gt; {levelName} &gt; {snag.area}{' '}
              {snag.grid ? `(Grid ${snag.grid})` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md text-neutral-300 hover:text-white hover:bg-neutral-700 cursor-pointer"
            aria-label="Close detail drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorBanner && (
          <div className="bg-[#B3261E] text-white px-5 py-3 text-xs font-semibold flex items-center justify-between">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="underline ml-3 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {successBanner && (
          <div className="bg-[#2E7D32] text-white px-5 py-3 text-xs font-bold flex items-center justify-between">
            <span>{successBanner}</span>
            <button
              type="button"
              onClick={() => setSuccessBanner(null)}
              className="underline ml-3 cursor-pointer"
            >
              OK
            </button>
          </div>
        )}

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Rejection Warning Callout if status === 'rejected' */}
          {snag.status === 'rejected' && snag.rejectionRemark && (
            <div className="p-4 rounded-lg border border-[#B3261E]/40 bg-[#B3261E]/10 text-[#B3261E] dark:text-[#ff7b72]">
              <div className="text-xs font-bold uppercase tracking-wider">
                Rectification Rejected — Reopened (Code R)
              </div>
              <p className="text-sm font-medium mt-1">{snag.rejectionRemark}</p>
            </div>
          )}

          {/* Primary Defect Description & Metadata Grid */}
          <div className="bg-[#F4F3F1] dark:bg-[#181A1D] rounded-lg p-4 border border-neutral-200 dark:border-neutral-800 space-y-3">
            <div>
              <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Defect Description ({snag.tradeCode} — {tradeObj?.name || snag.discipline.toUpperCase()})
              </div>
              <p className="text-sm font-medium text-[#2B2E33] dark:text-white mt-1 leading-relaxed">
                {snag.description}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 text-xs">
              <div className="min-w-0">
                <span className="text-neutral-500 block">Action By</span>
                <span className="font-semibold text-[#2B2E33] dark:text-white break-words leading-snug block mt-0.5">
                  {assignedOrgName}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-neutral-500 block">Target Date</span>
                <span
                  className={`font-semibold tabular-nums block mt-0.5 ${
                    overdue ? 'text-[#B3261E] font-bold' : 'text-[#2B2E33] dark:text-white'
                  }`}
                >
                  {formatDateGB(snag.targetDate)} {overdue ? '(OVERDUE)' : ''}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-neutral-500 block">Raised By</span>
                <span className="font-semibold text-[#2B2E33] dark:text-white break-words leading-snug block mt-0.5">
                  {snag.createdByName || 'Inspector'} ({snag.source})
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-neutral-500 block">Verified / Closed</span>
                <span className="font-semibold text-[#2B2E33] dark:text-white break-words leading-snug block mt-0.5">
                  {snag.closedAt
                    ? `${formatDateGB(snag.closedAt)} by ${snag.verifiedByName}`
                    : 'Pending'}
                </span>
              </div>
            </div>

            {snag.actionTaken && (
              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 text-xs">
                <span className="text-neutral-500 font-semibold block">
                  Contractor Action Taken ({formatDateGB(snag.rectifiedAt)}):
                </span>
                <p className="text-neutral-800 dark:text-neutral-200 mt-0.5 font-medium">
                  {snag.actionTaken}
                </p>
              </div>
            )}
          </div>

          {/* Side-by-Side BEFORE and AFTER Photo Evidence with Lightbox */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* BEFORE PHOTOS */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
              <div className="bg-[#B3261E] text-white px-3.5 py-2 flex items-center justify-between text-xs font-bold">
                <span>BEFORE PHOTOS ({beforePhotos.length}/6)</span>
                {isConsultant && beforePhotos.length < 6 && !snag.voided && (
                  <label className="underline cursor-pointer font-semibold">
                    + Add Photo
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleUploadExtraBeforePhoto}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
              <div className="p-3 bg-white dark:bg-[#23262B]">
                {beforePhotos.length === 0 ? (
                  <div className="h-40 flex items-center justify-center text-xs text-neutral-400">
                    No before photos recorded
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5">
                    {beforePhotos.map((p) => (
                      <div
                        key={p.id}
                        onClick={() =>
                          setLightboxImage({
                            url: p.storagePath,
                            caption: `BEFORE · ${snag.no} · Taken ${formatDateTimeGB(p.takenAt)}`,
                          })
                        }
                        className="relative group aspect-4/3 rounded overflow-hidden border border-neutral-200 dark:border-neutral-700 cursor-pointer bg-neutral-900"
                      >
                        <img
                          src={p.storagePath}
                          alt={`Before ${snag.no}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {onDeletePhoto && isConsultant && !snag.voided && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteSavedPhoto(p.id);
                            }}
                            aria-label="Delete before photo"
                            title="Delete photo"
                            className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-black/70 hover:bg-[#B3261E] text-white flex items-center justify-center shadow-md border border-white/25 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 flex items-center justify-between text-[11px] text-white">
                          <span>BEFORE · {formatDateGB(p.takenAt)}</span>
                          <Maximize2 className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* AFTER PHOTOS */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
              <div className="bg-[#2E7D32] text-white px-3.5 py-2 flex items-center justify-between text-xs font-bold">
                <span>
                  AFTER PHOTOS ({existingAfterPhotos.length + newAfterPhotos.length}/6)
                </span>
                <span>Rectification Evidence</span>
              </div>
              <div className="p-3 bg-white dark:bg-[#23262B]">
                {existingAfterPhotos.length === 0 && newAfterPhotos.length === 0 ? (
                  <div className="h-40 flex items-center justify-center text-xs text-neutral-400">
                    Awaiting contractor after photo
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5">
                    {existingAfterPhotos.map((p) => (
                      <div
                        key={p.id}
                        onClick={() =>
                          setLightboxImage({
                            url: p.storagePath,
                            caption: `AFTER · ${snag.no} · Taken ${formatDateTimeGB(p.takenAt)}`,
                          })
                        }
                        className="relative group aspect-4/3 rounded overflow-hidden border border-neutral-200 dark:border-neutral-700 cursor-pointer bg-neutral-900"
                      >
                        <img
                          src={p.storagePath}
                          alt={`After ${snag.no}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {onDeletePhoto && (isConsultant || isContractorAssigned) && !snag.voided && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteSavedPhoto(p.id);
                            }}
                            aria-label="Delete after photo"
                            title="Delete photo"
                            className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-black/70 hover:bg-[#B3261E] text-white flex items-center justify-center shadow-md border border-white/25 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 flex items-center justify-between text-[11px] text-white">
                          <span>AFTER · {formatDateGB(p.takenAt)}</span>
                          <Maximize2 className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    ))}
                    {newAfterPhotos.map((p, idx) => (
                      <div
                        key={`new-after-${idx}`}
                        onClick={() =>
                          setLightboxImage({
                            url: p.storagePath,
                            caption: `AFTER (Unsaved) · ${snag.no} · Taken ${formatDateTimeGB(p.takenAt)}`,
                          })
                        }
                        className="relative group aspect-4/3 rounded overflow-hidden border border-neutral-200 dark:border-neutral-700 cursor-pointer bg-neutral-900"
                      >
                        <img
                          src={p.storagePath}
                          alt={`New after ${snag.no}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setNewAfterPhotos((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          aria-label="Remove staged after photo"
                          title="Delete photo"
                          className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-black/70 hover:bg-[#B3261E] text-white flex items-center justify-center shadow-md border border-white/25 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 flex items-center justify-between text-[11px] text-white">
                          <span>AFTER · {formatDateGB(p.takenAt)}</span>
                          <Maximize2 className="w-3.5 h-3.5" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ROLE-BASED ACTION PANELS */}
          {!snag.voided && (
            <div className="space-y-4">
              {/* A. Contractor Rectification Panel (Contractor role only, status open or rejected) */}
              {isContractorAssigned &&
                (snag.status === 'open' || snag.status === 'rejected') && (
                  <div className="border border-[#CF641F]/40 bg-[#FBEFE6]/40 dark:bg-[#CF641F]/10 rounded-lg p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#2B2E33] dark:text-white">
                        Submit Contractor Rectification (Transitions to Awaiting Verification)
                      </h3>
                      <span className="text-[11px] text-neutral-500">
                        Action Taken + After Photo Required
                      </span>
                    </div>

                    <textarea
                      rows={2}
                      value={actionTakenInput}
                      onChange={(e) => setActionTakenInput(e.target.value)}
                      placeholder="Describe remedial works completed, materials used, and test verification..."
                      className="w-full p-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="min-h-[42px] px-3.5 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:border-[#2E7D32]">
                          <Camera className="w-4 h-4 text-[#2E7D32]" />
                          <span>Attach After Photo (Camera/File)</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            multiple
                            onChange={handleUploadAfterPhoto}
                            className="hidden"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={captureSampleAfterPhoto}
                          disabled={isBusy}
                          className="min-h-[42px] px-3 py-2 rounded-md border border-[#2E7D32]/40 text-[#2E7D32] text-xs font-semibold hover:bg-[#2E7D32] hover:text-white transition-colors cursor-pointer"
                        >
                          + Capture Verified Site Sample Photo
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleContractorSubmitRectification}
                        className="min-h-[44px] px-5 py-2 rounded-md bg-[#CF641F] text-white text-xs font-bold hover:bg-[#b55518] transition-colors cursor-pointer"
                      >
                        Submit Rectification
                      </button>
                    </div>
                  </div>
                )}

              {/* B. Consultant Verification Panel (status === 'rectified') */}
              {isConsultant && snag.status === 'rectified' && (
                <div className="border border-[#2F5E9E]/50 bg-[#2F5E9E]/10 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#2B2E33] dark:text-white">
                      Consultant De-Snagging Verification (PD / RE / INSP)
                    </h3>
                    <span className="text-xs font-semibold text-[#2F5E9E]">
                      Awaiting Site Verification
                    </span>
                  </div>

                  <textarea
                    rows={2}
                    value={consultantRemark}
                    onChange={(e) => setConsultantRemark(e.target.value)}
                    placeholder="Inspection remark (optional for Verify & Close, MANDATORY for Reject & Reopen)..."
                    className="w-full p-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  />

                  <div className="flex flex-wrap items-center justify-end gap-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConsultantDecision('rejected')}
                      className="min-h-[44px] px-4 py-2 rounded-md bg-[#B3261E] text-white text-xs font-bold hover:bg-red-800 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject &amp; Reopen (Code R)</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConsultantDecision('closed')}
                      className="min-h-[44px] px-5 py-2 rounded-md bg-[#2E7D32] text-white text-xs font-bold hover:bg-green-800 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Verify &amp; Close (Code C · Lock Record)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* C. Closed Record Lock Notice + PD/RE Reopen with Mandatory Reason */}
              {snag.status === 'closed' && (
                <div className="border border-[#2E7D32]/40 bg-[#2E7D32]/10 rounded-lg p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#2E7D32]">
                    <Lock className="w-4 h-4" />
                    <span>
                      Record Locked (Closed Code C on {formatDateGB(snag.closedAt)} by{' '}
                      {snag.verifiedByName || 'Consultant'})
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600 dark:text-neutral-300">
                    Closed snags are protected from late contractor offline syncs. Only a Project Director (PD) or Resident Engineer (RE) may reopen with a mandatory logged reason.
                  </p>

                  {(userRole === 'pd' || userRole === 're') && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
                      <input
                        type="text"
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        placeholder="Mandatory reason to reopen closed snag..."
                        className="flex-1 min-h-[40px] px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                      />
                      <button
                        type="button"
                        disabled={!reopenReason.trim() || isBusy}
                        onClick={async () => {
                          setIsBusy(true);
                          try {
                            await onTransitionStatus({
                              snagId: snag.id,
                              toStatus: 'rejected',
                              note: reopenReason.trim(),
                            });
                            setReopenReason('');
                          } catch (err: any) {
                            setErrorBanner(err.message);
                          } finally {
                            setIsBusy(false);
                          }
                        }}
                        className="min-h-[40px] px-3.5 py-1.5 rounded bg-[#B3261E] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                      >
                        Reopen Closed Snag
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* D. Target Date Extensions (Contractor) & Target Date Override (Consultant) */}
              {snag.status !== 'closed' && (isContractorAssigned || isConsultant) && (
                <div className="grid grid-cols-1 gap-4">
                  {/* Contractor Extension Request */}
                  {isContractorAssigned && (
                    <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-3.5 space-y-2.5">
                      <h4 className="text-xs font-bold text-[#2B2E33] dark:text-white flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#CF641F]" />
                        <span>Request Target Date Extension</span>
                      </h4>
                      <input
                        type="date"
                        value={extDateInput}
                        onChange={(e) => setExtDateInput(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={extReasonInput}
                        onChange={(e) => setExtReasonInput(e.target.value)}
                        placeholder="Reason (e.g. material lead time / specialist test)"
                        className="w-full min-h-[38px] px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                      />
                      <button
                        type="button"
                        disabled={!extDateInput || !extReasonInput.trim() || isBusy}
                        onClick={async () => {
                          setIsBusy(true);
                          try {
                            await onRequestExtension(snag.id, extDateInput, extReasonInput);
                            setExtDateInput('');
                            setExtReasonInput('');
                          } finally {
                            setIsBusy(false);
                          }
                        }}
                        className="w-full min-h-[38px] rounded bg-[#2B2E33] text-white text-xs font-semibold hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
                      >
                        Submit Extension Request
                      </button>
                    </div>
                  )}

                  {/* Consultant Target Date Change & PD Void */}
                  {isConsultant && (
                    <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-3.5 space-y-2.5">
                      <h4 className="text-xs font-bold text-[#2B2E33] dark:text-white">
                        Consultant Target Date Change (Logged)
                      </h4>
                      <input
                        type="date"
                        value={targetDateEdit}
                        onChange={(e) => setTargetDateEdit(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={targetDateReason}
                        onChange={(e) => setTargetDateReason(e.target.value)}
                        placeholder="Audit log note..."
                        className="w-full min-h-[38px] px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                      />
                      <button
                        type="button"
                        disabled={!targetDateEdit || isBusy}
                        onClick={async () => {
                          setIsBusy(true);
                          try {
                            await onChangeTargetDate(
                              snag.id,
                              targetDateEdit,
                              targetDateReason
                            );
                            setTargetDateEdit('');
                            setTargetDateReason('');
                          } finally {
                            setIsBusy(false);
                          }
                        }}
                        className="w-full min-h-[38px] rounded bg-[#CF641F] text-white text-xs font-semibold hover:bg-[#b55518] disabled:opacity-50 cursor-pointer"
                      >
                        Update Target Date
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Pending / Historical Extension Requests List */}
              {snagExtensions.length > 0 && (
                <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-3.5 space-y-2">
                  <h4 className="text-xs font-bold text-[#2B2E33] dark:text-white">
                    Target Date Extension Requests ({snagExtensions.length})
                  </h4>
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
                    {snagExtensions.map((ext) => (
                      <div key={ext.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold">
                            Proposed Date: <span className="tabular-nums">{formatDateGB(ext.newDate)}</span> ·{' '}
                            <span className="uppercase">{ext.status}</span>
                          </div>
                          <div className="text-neutral-500">
                            Requested by {ext.requestedByName}: {ext.reason}
                          </div>
                        </div>
                        {isConsultant && ext.status === 'pending' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onDecideExtension(ext.id, 'approved', 'Approved by Consultant')
                              }
                              className="px-2.5 py-1 rounded bg-[#2E7D32] text-white font-semibold cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onDecideExtension(ext.id, 'declined', 'Declined — maintain SLA')
                              }
                              className="px-2.5 py-1 rounded bg-[#B3261E] text-white font-semibold cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* PD Only: Void Snag with Reason */}
              {userRole === 'pd' && (
                <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={voidReasonInput}
                    onChange={(e) => setVoidReasonInput(e.target.value)}
                    placeholder="PD only: Enter reason to void duplicate/invalid snag..."
                    className="flex-1 min-h-[38px] px-3 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                  />
                  <button
                    type="button"
                    disabled={!voidReasonInput.trim() || isBusy}
                    onClick={async () => {
                      setIsBusy(true);
                      try {
                        await onVoidSnag(snag.id, voidReasonInput.trim());
                        setVoidReasonInput('');
                      } finally {
                        setIsBusy(false);
                      }
                    }}
                    className="min-h-[38px] px-3.5 py-1 rounded border border-[#B3261E] text-[#B3261E] text-xs font-bold hover:bg-[#B3261E] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    Void Snag (PD)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Full Append-Only Audit History Timeline */}
          <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-4">
            <h3 className="text-sm font-bold text-[#2B2E33] dark:text-white flex items-center gap-2 mb-3">
              <History className="w-4 h-4 text-[#CF641F]" />
              <span>Append-Only Audit Trail ({snagEventsList.length} events)</span>
            </h3>

            <div className="space-y-3">
              {snagEventsList.map((ev) => (
                <div
                  key={ev.id}
                  className="pl-3 border-l border-neutral-300 dark:border-neutral-700 text-xs space-y-0.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#2B2E33] dark:text-white">
                    <span>{ev.action.replace(/_/g, ' ').toUpperCase()}</span>
                    {ev.toStatus && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#CF641F]">
                          {ev.fromStatus ? `${ev.fromStatus} → ${ev.toStatus}` : ev.toStatus}
                        </span>
                      </>
                    )}
                  </div>
                  {ev.note && (
                    <p className="text-neutral-700 dark:text-neutral-300">{ev.note}</p>
                  )}
                  <div className="text-[11px] text-neutral-500 tabular-nums">
                    {ev.userName || 'User'} ({ev.role.toUpperCase()}) · {formatDateTimeGB(ev.at)} ·
                    Device: <span className="font-mono">{ev.deviceId}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Photo Lightbox */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
        >
          <div className="max-w-4xl w-full space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white text-sm font-semibold">
              <span>{lightboxImage.caption}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="px-3 py-1.5 rounded bg-white/15 hover:bg-white/25 text-xs cursor-pointer"
              >
                Close Lightbox
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.caption}
              referrerPolicy="no-referrer"
              className="w-full max-h-[80vh] object-contain rounded border border-neutral-700 bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
