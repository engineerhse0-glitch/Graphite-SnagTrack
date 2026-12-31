import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Camera,
  CheckCircle2,
  XCircle,
  Plus,
  Upload,
  Trash2,
  Send,
  MessageSquare,
  MapPin,
  Compass,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
} from 'lucide-react';
import type {
  Project,
  LocationNode,
  TradeItem,
  Organisation,
  SnagRecord,
  SnagPhoto,
  DisciplineType,
  SnagCategory,
  RoleType,
} from '../types.ts';
import { compressAndStampPhoto, consumeOfflineSnagNumber, getDeviceId } from '../lib/dexieDb.ts';
import { GENERATED_IMAGES } from '../db/seedData.ts';
import {
  computeGridRefFromPin,
  DEFAULT_FLOOR_PLAN_ZONES,
  inferZoneMetaFromAreaName,
  parseFloorPlanZone,
  resolveContractorForDiscipline,
  type PresetFloorPlanZone,
} from '../lib/floorPlanUtils.ts';

export interface MultiSnagDraftRow {
  id: string;
  discipline: DisciplineType;
  area: string;
  grid: string;
  tradeCode: string;
  category: SnagCategory;
  comments: string;
  photos: { storagePath: string; thumbPath: string; takenAt: string }[];
  pinX?: number | null;
  pinY?: number | null;
  savedSnagNo?: string;
}

interface InspectionChecklistModuleProps {
  project: Project;
  locations: LocationNode[];
  trades: TradeItem[];
  organisations: Organisation[];
  snags: SnagRecord[];
  photos: SnagPhoto[];
  userRole: RoleType;
  userOrganisationId: string | null;
  onCreateSnag: (payload: any) => Promise<void>;
  onTransitionStatus: (params: {
    snagId: string;
    toStatus: 'open' | 'rectified' | 'closed' | 'rejected';
    note?: string;
    actionTaken?: string;
    afterPhotos?: { storagePath: string; thumbPath: string; takenAt: string }[];
  }) => Promise<void>;
  onSelectSnag: (snagId: string) => void;
}

export const InspectionChecklistModule: React.FC<InspectionChecklistModuleProps> = ({
  project,
  locations,
  trades,
  organisations,
  snags,
  photos,
  userRole,
  userOrganisationId,
  onCreateSnag,
  onTransitionStatus,
  onSelectSnag,
}) => {
  const [discipline, setDiscipline] = useState<DisciplineType>('civil');
  const [viewMode, setViewMode] = useState<'multi_entry' | 'live_snags'>(
    userRole === 'con' ? 'live_snags' : 'multi_entry'
  );

  const buildings = useMemo(
    () => locations.filter((l) => l.projectId === project.id && l.type === 'building'),
    [locations, project.id]
  );
  const [buildingId, setBuildingId] = useState<string>(buildings[0]?.id || '');

  const levels = useMemo(
    () =>
      locations.filter(
        (l) =>
          l.projectId === project.id &&
          l.type === 'level' &&
          (!buildingId || l.parentId === buildingId)
      ),
    [locations, project.id, buildingId]
  );
  const projectAreas = useMemo(
    () => locations.filter((l) => l.projectId === project.id && l.type === 'area'),
    [locations, project.id]
  );

  const [levelId, setLevelId] = useState<string>(levels[0]?.id || '');
  const [defaultArea, setDefaultArea] = useState<string>(
    projectAreas[0]?.name || 'Science Laboratory G-04'
  );
  const [showFloorPlan, setShowFloorPlan] = useState<boolean>(true);
  const [selectedPin, setSelectedPin] = useState<{
    x: number;
    y: number;
    grid: string;
    area: string;
    discipline?: DisciplineType;
    tradeCode?: string;
    contractorName?: string;
  } | null>(null);
  const [activeDraftRowId, setActiveDraftRowId] = useState<string | null>(null);

  useEffect(() => {
    if (buildings.length > 0 && !buildings.some((b) => b.id === buildingId)) {
      setBuildingId(buildings[0].id);
    } else if (buildings.length === 0 && buildingId) {
      setBuildingId('');
    }
  }, [buildings, buildingId]);

  useEffect(() => {
    if (levels.length > 0 && !levels.some((l) => l.id === levelId)) {
      setLevelId(levels[0].id);
    } else if (levels.length === 0 && levelId) {
      setLevelId('');
    }
  }, [levels, levelId]);

  const activeBuilding = buildings.find((b) => b.id === buildingId) || buildings[0] || null;
  const activeLevel = levels.find((l) => l.id === levelId) || levels[0] || null;

  const levelRooms = useMemo(
    () =>
      activeLevel
        ? locations.filter(
            (l) =>
              l.projectId === project.id &&
              l.type === 'area' &&
              l.parentId === activeLevel.id
          )
        : projectAreas,
    [locations, project.id, activeLevel, projectAreas]
  );

  const levelSnags = useMemo(
    () =>
      snags.filter(
        (s) =>
          !s.voided &&
          (activeLevel ? s.levelId === activeLevel.id : true) &&
          s.pinX !== null &&
          s.pinY !== null
      ),
    [snags, activeLevel]
  );

  const isUsingDefaultPlan =
    !activeLevel?.floorPlanUrl || activeLevel.floorPlanUrl === GENERATED_IMAGES.floorPlan;

  const hasCustomZones = useMemo(
    () => levelRooms.some((room) => !!parseFloorPlanZone(room)),
    [levelRooms]
  );

  const visiblePresetZones: PresetFloorPlanZone[] = useMemo(
    () => (isUsingDefaultPlan && !hasCustomZones ? DEFAULT_FLOOR_PLAN_ZONES : []),
    [isUsingDefaultPlan, hasCustomZones]
  );

  const openSnagCountByRoom = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of snags) {
      if (s.voided || s.status === 'closed') continue;
      if (activeLevel && s.levelId !== activeLevel.id) continue;
      const key = (s.area || '').trim().toLowerCase();
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [snags, activeLevel]);

  const contractorOrgs = useMemo(
    () => organisations.filter((o) => o.type === 'Contractor' || o.type === 'Subcontractor'),
    [organisations]
  );
  const [actionByOrgId, setActionByOrgId] = useState<string>(
    project.mainContractorOrgId || contractorOrgs[0]?.id || ''
  );

  // Initial Multi-Item Snag Draft Rows reading locations strictly from the active project's own scope
  const [draftRows, setDraftRows] = useState<MultiSnagDraftRow[]>(() => [
    {
      id: 'row-1',
      discipline: 'civil',
      area: projectAreas[0]?.name || 'Science Laboratory G-04',
      grid: 'C-04',
      tradeCode: 'CON',
      category: 'A',
      comments: '',
      photos: [],
    },
    {
      id: 'row-2',
      discipline: 'civil',
      area: projectAreas[1]?.name || projectAreas[0]?.name || 'Main Reception & Administration',
      grid: 'D-05',
      tradeCode: 'FLR',
      category: 'B',
      comments: '',
      photos: [],
    },
    {
      id: 'row-3',
      discipline: 'civil',
      area: projectAreas[2]?.name || projectAreas[0]?.name || 'Classroom Wing 1A',
      grid: 'B-02',
      tradeCode: 'WPF',
      category: 'C',
      comments: '',
      photos: [],
    },
  ]);

  const [submittingBatch, setSubmittingBatch] = useState<boolean>(false);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Per-snag inline contractor rectification & inspector comment state for live snags
  const [rectifyNotes, setRectifyNotes] = useState<Record<string, string>>({});
  const [rectifyPhotos, setRectifyPhotos] = useState<
    Record<string, { storagePath: string; thumbPath: string; takenAt: string }[]>
  >({});
  const [inspectorComments, setInspectorComments] = useState<Record<string, string>>({});
  const [busySnagId, setBusySnagId] = useState<string | null>(null);
  const [listeningTarget, setListeningTarget] = useState<{
    kind: 'draft' | 'live';
    id: string;
  } | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const toggleVoiceDictation = (kind: 'draft' | 'live', id: string) => {
    if (listeningTarget?.kind === kind && listeningTarget?.id === id) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setListeningTarget(null);
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setBannerMsg(
        'Voice-to-text is not supported in this browser. Please use Chrome, Edge, or Safari.'
      );
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-GB';
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setListeningTarget({ kind, id });
        setBannerMsg('Listening... speak your snag observation clearly. Tap Stop when finished.');
      };
      recognition.onend = () => {
        setListeningTarget((prev) =>
          prev?.kind === kind && prev?.id === id ? null : prev
        );
      };
      recognition.onerror = () => {
        setListeningTarget((prev) =>
          prev?.kind === kind && prev?.id === id ? null : prev
        );
      };
      recognition.onresult = (event: any) => {
        let spoken = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i]?.isFinal) {
            spoken += `${event.results[i][0]?.transcript || ''} `;
          }
        }
        const clean = spoken.trim();
        if (!clean) return;
        if (kind === 'draft') {
          setDraftRows((prev) =>
            prev.map((row) =>
              row.id === id
                ? { ...row, comments: row.comments ? `${row.comments.trim()} ${clean}` : clean }
                : row
            )
          );
        } else {
          setInspectorComments((prev) => ({
            ...prev,
            [id]: prev[id] ? `${prev[id].trim()} ${clean}` : clean,
          }));
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setListeningTarget(null);
      setBannerMsg('Could not start microphone. Please allow microphone access and try again.');
    }
  };

  const disciplineTrades = useMemo(
    () => trades.filter((t) => t.discipline === discipline),
    [trades, discipline]
  );

  const activeLiveSnags = useMemo(
    () =>
      snags.filter(
        (s) =>
          !s.voided &&
          s.discipline === discipline &&
          (userRole !== 'con' || !userOrganisationId || s.actionByOrgId === userOrganisationId)
      ),
    [snags, discipline, userRole, userOrganisationId]
  );

  const photosBySnagId = useMemo(() => {
    const map = new Map<string, { before: SnagPhoto[]; after: SnagPhoto[] }>();
    for (const p of photos) {
      if (!map.has(p.snagId)) {
        map.set(p.snagId, { before: [], after: [] });
      }
      const group = map.get(p.snagId)!;
      if (p.stage === 'before') group.before.push(p);
      else group.after.push(p);
    }
    return map;
  }, [photos]);

  const computeTargetDate = (cat: SnagCategory) => {
    const days = project.catDays?.[cat] || (cat === 'A' ? 3 : cat === 'B' ? 7 : 14);
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().split('T')[0];
  };

  const handleUpdateRow = (
    id: string,
    field: keyof MultiSnagDraftRow,
    value: any
  ) => {
    setDraftRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const handleAddEmptyRow = () => {
    const defaultTrade = disciplineTrades[0]?.code || (discipline === 'civil' ? 'CON' : 'HVC');
    const newId = `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setDraftRows((prev) => [
      ...prev,
      {
        id: newId,
        discipline,
        area: defaultArea || 'Inspection Area',
        grid: '',
        tradeCode: defaultTrade,
        category: 'B',
        comments: '',
        photos: [],
        pinX: null,
        pinY: null,
      },
    ]);
    setActiveDraftRowId(newId);
  };

  const applyFloorPlanSelection = (selection: {
    area: string;
    grid: string;
    pinX: number;
    pinY: number;
    discipline?: DisciplineType;
    tradeCode?: string;
    actionByOrgId?: string | null;
  }) => {
    const inferred = selection.area ? inferZoneMetaFromAreaName(selection.area) : null;
    const nextDiscipline: DisciplineType =
      selection.discipline || inferred?.discipline || discipline;
    if (nextDiscipline !== discipline) {
      setDiscipline(nextDiscipline);
    }
    if (selection.area) {
      setDefaultArea(selection.area);
    }

    const matchedContractorId =
      selection.actionByOrgId &&
      contractorOrgs.some((o) => o.id === selection.actionByOrgId)
        ? selection.actionByOrgId
        : resolveContractorForDiscipline(
            organisations,
            nextDiscipline,
            project.mainContractorOrgId
          );
    if (matchedContractorId) {
      setActionByOrgId(matchedContractorId);
    }
    const contractorName = contractorOrgs.find((o) => o.id === matchedContractorId)?.name;

    const desiredTrade = selection.tradeCode || inferred?.tradeCode;
    const validTrade =
      desiredTrade &&
      trades.some((t) => t.code === desiredTrade && t.discipline === nextDiscipline)
        ? desiredTrade
        : trades.find((t) => t.discipline === nextDiscipline)?.code ||
          (nextDiscipline === 'civil' ? 'CON' : 'HVC');

    setSelectedPin({
      x: selection.pinX,
      y: selection.pinY,
      grid: selection.grid,
      area: selection.area,
      discipline: nextDiscipline,
      tradeCode: validTrade,
      contractorName,
    });

    const explicitTarget = activeDraftRowId
      ? draftRows.find((r) => r.id === activeDraftRowId && !r.savedSnagNo)
      : undefined;
    const firstEmptyUnsaved = draftRows.find((r) => !r.savedSnagNo && !r.comments.trim());
    const targetRow = explicitTarget || firstEmptyUnsaved;

    const summaryParts = [
      selection.area ? `"${selection.area}"` : `Pin (${selection.pinX}%, ${selection.pinY}%)`,
      `Grid ${selection.grid}`,
      nextDiscipline.toUpperCase(),
      `Trade ${validTrade}`,
      ...(contractorName ? [contractorName] : []),
    ].join(' · ');

    if (targetRow) {
      const targetIdx = draftRows.findIndex((r) => r.id === targetRow.id);
      setDraftRows((prev) =>
        prev.map((row) =>
          row.id === targetRow.id
            ? {
                ...row,
                discipline: nextDiscipline,
                area: selection.area,
                grid: selection.grid,
                pinX: selection.pinX,
                pinY: selection.pinY,
                tradeCode: validTrade,
              }
            : row
        )
      );
      setActiveDraftRowId(targetRow.id);
      setBannerMsg(
        `Row #${targetIdx + 1} updated — ${summaryParts}. Enter defect comment & photo below.`
      );
    } else {
      const newId = `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const nextIdx = draftRows.length + 1;
      setDraftRows((prev) => [
        ...prev,
        {
          id: newId,
          discipline: nextDiscipline,
          area: selection.area,
          grid: selection.grid,
          tradeCode: validTrade,
          category: 'B',
          comments: '',
          photos: [],
          pinX: selection.pinX,
          pinY: selection.pinY,
        },
      ]);
      setActiveDraftRowId(newId);
      setBannerMsg(
        `Row #${nextIdx} added — ${summaryParts}. Enter defect comment & photo below.`
      );
    }
  };

  const triggerRoomSelect = (room: LocationNode, customPinX?: number, customPinY?: number) => {
    const zone = parseFloorPlanZone(room);
    const inferred = inferZoneMetaFromAreaName(room.name);
    const pinX =
      customPinX !== undefined
        ? customPinX
        : zone
        ? Math.round(zone.x + zone.w / 2)
        : 50;
    const pinY =
      customPinY !== undefined
        ? customPinY
        : zone
        ? Math.round(zone.y + zone.h / 2)
        : 50;
    applyFloorPlanSelection({
      area: room.name,
      grid: zone?.grid || inferred.grid || computeGridRefFromPin(pinX, pinY),
      pinX,
      pinY,
      discipline: zone?.discipline || inferred.discipline,
      tradeCode: zone?.tradeCode || inferred.tradeCode,
      actionByOrgId: zone?.actionByOrgId,
    });
  };

  const handleRemoveRow = (id: string) => {
    if (draftRows.length <= 1) return;
    setDraftRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleAttachDraftPhoto = async (
    rowId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const row = draftRows.find((r) => r.id === rowId);
    if (!row) return;

    const newPhotos: { storagePath: string; thumbPath: string; takenAt: string }[] = [];
    for (const file of files) {
      const stamped = await compressAndStampPhoto(file, {
        snagNo: `${discipline === 'civil' ? 'C' : 'M'}-NEW`,
        locationLabel: row.area || defaultArea || 'Site Walk',
        stage: 'BEFORE',
      });
      newPhotos.push({
        storagePath: stamped,
        thumbPath: stamped,
        takenAt: new Date().toISOString(),
      });
    }

    setDraftRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? { ...r, photos: [...r.photos, ...newPhotos].slice(0, 6) }
          : r
      )
    );
    e.target.value = '';
  };

  const handleRemoveDraftPhoto = (rowId: string, photoIdx: number) => {
    setDraftRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? { ...r, photos: r.photos.filter((_, idx) => idx !== photoIdx) }
          : r
      )
    );
  };

  // Save a single Snag row
  const handleSaveSingleRow = async (row: MultiSnagDraftRow) => {
    if (!row.comments.trim()) {
      setBannerMsg('Please enter Snag Comments / Defect Description before saving.');
      return;
    }
    setSavingRowId(row.id);
    setBannerMsg(null);
    try {
      const { snagNo } = await consumeOfflineSnagNumber(project.id, row.discipline, snags);
      await onCreateSnag({
        projectId: project.id,
        no: snagNo,
        discipline: row.discipline,
        buildingId: buildingId || null,
        levelId: levelId || null,
        area: row.area.trim() || defaultArea.trim() || 'General Area',
        grid: row.grid.trim() || '',
        tradeCode: row.tradeCode,
        description: row.comments.trim(),
        category: row.category,
        targetDate: computeTargetDate(row.category),
        actionByOrgId: actionByOrgId || project.mainContractorOrgId,
        beforePhotos: row.photos,
        pinX: row.pinX ?? null,
        pinY: row.pinY ?? null,
        clientUuid: `multi-${row.id}-${Date.now()}`,
        deviceId: getDeviceId(),
      });

      setDraftRows((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, savedSnagNo: snagNo } : r))
      );
      setBannerMsg(
        `Snag ${snagNo} (Cat ${row.category}) saved with ${row.photos.length} picture(s) and sent to Contractor Portal.`
      );
    } finally {
      setSavingRowId(null);
    }
  };

  // Save all filled rows in one click
  const handleSaveAllRows = async () => {
    const filledRows = draftRows.filter((r) => r.comments.trim() && !r.savedSnagNo);
    if (filledRows.length === 0) {
      setBannerMsg('Please write Snag Comments / Description in at least one row to save.');
      return;
    }

    setSubmittingBatch(true);
    setBannerMsg(null);
    try {
      let savedCount = 0;
      const tempSnags = [...snags];
      for (const row of filledRows) {
        const { snagNo } = await consumeOfflineSnagNumber(project.id, row.discipline, tempSnags);
        await onCreateSnag({
          projectId: project.id,
          no: snagNo,
          discipline: row.discipline,
          buildingId: buildingId || null,
          levelId: levelId || null,
          area: row.area.trim() || defaultArea.trim() || 'General Area',
          grid: row.grid.trim() || '',
          tradeCode: row.tradeCode,
          description: row.comments.trim(),
          category: row.category,
          targetDate: computeTargetDate(row.category),
          actionByOrgId: actionByOrgId || project.mainContractorOrgId,
          beforePhotos: row.photos,
          pinX: row.pinX ?? null,
          pinY: row.pinY ?? null,
          clientUuid: `multi-batch-${row.id}-${Date.now()}`,
          deviceId: getDeviceId(),
        });

        tempSnags.push({
          ...snags[0],
          id: `temp-${savedCount}`,
          projectId: project.id,
          discipline,
          no: snagNo,
        } as SnagRecord);

        setDraftRows((prev) =>
          prev.map((r) => (r.id === row.id ? { ...r, savedSnagNo: snagNo } : r))
        );
        savedCount++;
      }
      setBannerMsg(
        `Successfully saved ${savedCount} Snag Item(s) with pictures and sent to Contractor Portal.`
      );
      setViewMode('live_snags');
    } finally {
      setSubmittingBatch(false);
    }
  };

  // Contractor attaches Close-Out After Photo inline on a Live Snag row
  const handleAttachLiveAfterPhoto = async (
    snag: SnagRecord,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const uploaded: { storagePath: string; thumbPath: string; takenAt: string }[] = [];
    for (const file of files) {
      const stamped = await compressAndStampPhoto(file, {
        snagNo: snag.no,
        locationLabel: snag.area,
        stage: 'AFTER',
      });
      uploaded.push({
        storagePath: stamped,
        thumbPath: stamped,
        takenAt: new Date().toISOString(),
      });
    }

    setRectifyPhotos((prev) => ({
      ...prev,
      [snag.id]: [...(prev[snag.id] || []), ...uploaded].slice(0, 6),
    }));
    e.target.value = '';
  };

  const handleContractorSubmitInline = async (snag: SnagRecord) => {
    const note = (rectifyNotes[snag.id] ?? snag.actionTaken ?? '').trim();
    const pendingAfter = rectifyPhotos[snag.id] || [];
    const existingAfter = photosBySnagId.get(snag.id)?.after || [];

    if (!note) {
      setBannerMsg(`Please enter Contractor Rectification Comments for ${snag.no}.`);
      return;
    }
    if (pendingAfter.length === 0 && existingAfter.length === 0) {
      setBannerMsg(`Please upload or take a Close-Out (After) Picture for ${snag.no}.`);
      return;
    }

    setBusySnagId(snag.id);
    setBannerMsg(null);
    try {
      await onTransitionStatus({
        snagId: snag.id,
        toStatus: 'rectified',
        actionTaken: note,
        afterPhotos: pendingAfter,
      });
      setBannerMsg(
        `Rectification & Close-Out Picture submitted for ${snag.no}. Sent to Consultant Inspector for acceptance.`
      );
    } finally {
      setBusySnagId(null);
    }
  };

  const handleInspectorDecisionInline = async (
    snag: SnagRecord,
    decision: 'closed' | 'rejected'
  ) => {
    const comment = (inspectorComments[snag.id] || '').trim();
    if (decision === 'rejected' && !comment) {
      setBannerMsg(`Please enter an Inspector Comment explaining why ${snag.no} is rejected.`);
      return;
    }
    setBusySnagId(snag.id);
    setBannerMsg(null);
    try {
      await onTransitionStatus({
        snagId: snag.id,
        toStatus: decision,
        note:
          comment ||
          (decision === 'closed'
            ? 'Verified & Accepted by Consultant Inspector'
            : 'Rectification rejected on site'),
      });
      setBannerMsg(
        decision === 'closed'
          ? `Snag ${snag.no} Accepted & Closed (De-Snagging Complete).`
          : `Snag ${snag.no} Rejected & Returned to Contractor.`
      );
    } finally {
      setBusySnagId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Header & Controls Card (Graphite Brand Colors: #2B2E33 & #CF641F) */}
      <div className="bg-white dark:bg-[#23262B] rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#2B2E33] dark:text-white">
              Snag form
            </h1>
          </div>

          {/* Mode & Discipline Switchers */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md bg-neutral-100 dark:bg-[#181A1D] p-1 border border-neutral-200 dark:border-neutral-800">
              {userRole !== 'con' && (
                <button
                  type="button"
                  onClick={() => setViewMode('multi_entry')}
                  className={`px-3.5 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'multi_entry'
                      ? 'bg-[#CF641F] text-white'
                      : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  Add snags ({draftRows.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewMode('live_snags')}
                className={`px-3.5 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'live_snags'
                    ? 'bg-[#CF641F] text-white'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                Saved snags ({activeLiveSnags.length})
              </button>
            </div>

            <div className="inline-flex rounded-md bg-neutral-100 dark:bg-[#181A1D] p-1 border border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setDiscipline('civil')}
                className={`px-3 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  discipline === 'civil'
                    ? 'bg-[#2B2E33] dark:bg-white text-white dark:text-[#2B2E33]'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Civil
              </button>
              <button
                type="button"
                onClick={() => setDiscipline('mep')}
                className={`px-3 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  discipline === 'mep'
                    ? 'bg-[#2B2E33] dark:bg-white text-white dark:text-[#2B2E33]'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                MEP
              </button>
            </div>
          </div>
        </div>

        {/* Project Location & Contractor Header Bar */}
        {viewMode === 'multi_entry' && userRole !== 'con' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <div>
              <label className="block text-[11px] font-bold text-neutral-500 uppercase mb-1">
                Building / Tower
              </label>
              <select
                value={buildingId}
                onChange={(e) => {
                  const newB = e.target.value;
                  setBuildingId(newB);
                  setSelectedPin(null);
                  const firstLvl = locations.find(
                    (l) => l.projectId === project.id && l.type === 'level' && l.parentId === newB
                  );
                  setLevelId(firstLvl?.id || '');
                }}
                className="w-full px-3 py-2 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-neutral-900 dark:text-neutral-100"
              >
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-neutral-500 uppercase mb-1">
                Level / Floor
              </label>
              <select
                value={activeLevel?.id || ''}
                onChange={(e) => {
                  setLevelId(e.target.value);
                  setSelectedPin(null);
                }}
                className="w-full px-3 py-2 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-neutral-900 dark:text-neutral-100"
              >
                {levels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-neutral-500 uppercase mb-1">
                Default Area / Room
              </label>
              <input
                type="text"
                list="snag-form-level-rooms"
                value={defaultArea}
                onChange={(e) => setDefaultArea(e.target.value)}
                placeholder="e.g. Lift Lobby / Apt 104"
                className="w-full px-3 py-2 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-neutral-900 dark:text-neutral-100"
              />
              <datalist id="snag-form-level-rooms">
                {levelRooms.map((room) => (
                  <option key={room.id} value={room.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-neutral-500 uppercase mb-1">
                Action By Contractor
              </label>
              <select
                value={actionByOrgId}
                onChange={(e) => setActionByOrgId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-neutral-900 dark:text-neutral-100"
              >
                {contractorOrgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={handleAddEmptyRow}
                className="flex-1 py-2 px-3 rounded bg-[#2B2E33] hover:bg-neutral-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 text-[#CF641F]" />
                <span>Add Row</span>
              </button>
              <button
                type="button"
                disabled={submittingBatch}
                onClick={handleSaveAllRows}
                className="flex-1 py-2 px-3 rounded bg-[#CF641F] hover:bg-[#b55518] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingBatch ? 'Saving...' : 'Save All Snags'}</span>
              </button>
            </div>
          </div>
        )}

        {bannerMsg && (
          <div className="p-3 rounded bg-[#FBEFE6] dark:bg-[#CF641F]/20 border border-[#CF641F] text-xs font-semibold text-[#2B2E33] dark:text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#CF641F] shrink-0" />
              <span>{bannerMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="text-[11px] underline ml-4 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* MODE 1: MULTI-ITEM SNAG ENTRY LIST (Floor Plan Picker + Category + Inspector Comments + Upload/Take Picture) */}
      {viewMode === 'multi_entry' && userRole !== 'con' && (
        <div className="space-y-4">
          {/* Interactive Floor Plan Area Selector */}
          <div className="rounded-lg bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 shadow-xs overflow-hidden">
            <div className="px-4 sm:px-5 py-3 bg-[#F4F3F1] dark:bg-[#181A1D] border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded bg-[#CF641F]/15 text-[#CF641F] flex items-center justify-center shrink-0">
                  <Compass className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#2B2E33] dark:text-white leading-snug">
                    Floor plan — select area to start snagging
                  </h2>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {activeBuilding?.name || 'Project Building'} · {activeLevel?.name || 'Level'}
                    {' · '}Tap a room chip, mapped box, or any spot on the drawing
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedPin && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FBEFE6] dark:bg-[#CF641F]/20 border border-[#CF641F]/50 text-[11px] font-semibold text-[#2B2E33] dark:text-white flex-wrap">
                    <MapPin className="w-3.5 h-3.5 text-[#CF641F] shrink-0" />
                    <span className="truncate max-w-[180px]">
                      {selectedPin.area || 'Custom pin'}
                    </span>
                    <span className="font-mono text-[#CF641F]">
                      {selectedPin.grid}
                    </span>
                    {selectedPin.discipline && (
                      <span
                        className={`px-1.5 py-px rounded text-[10px] font-bold uppercase ${
                          selectedPin.discipline === 'mep'
                            ? 'bg-[#2F5E9E] text-white'
                            : 'bg-[#2B2E33] text-white'
                        }`}
                      >
                        {selectedPin.discipline}
                      </span>
                    )}
                    {selectedPin.tradeCode && (
                      <span className="font-mono text-[10px] text-neutral-600 dark:text-neutral-200">
                        {selectedPin.tradeCode}
                      </span>
                    )}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowFloorPlan((prev) => !prev)}
                  className="px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] hover:border-[#CF641F] text-xs font-semibold text-[#2B2E33] dark:text-neutral-100 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  {showFloorPlan ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Hide plan</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Show plan</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {showFloorPlan && (
              <div className="p-4 space-y-3">
                {/* Quick-tap Room Chips */}
                {levelRooms.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-neutral-500 mr-0.5 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#CF641F]" />
                      <span>Rooms on this floor:</span>
                    </span>
                    {levelRooms.map((room) => {
                      const z = parseFloorPlanZone(room);
                      const openCount = openSnagCountByRoom.get(room.name.trim().toLowerCase()) || 0;
                      const isSelected =
                        selectedPin?.area.trim().toLowerCase() === room.name.trim().toLowerCase();
                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => triggerRoomSelect(room)}
                          className={`px-2.5 py-1 rounded border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                            isSelected
                              ? 'border-[#CF641F] bg-[#CF641F] text-white'
                              : 'border-neutral-300 dark:border-neutral-700 bg-[#F4F3F1] dark:bg-[#181A1D] hover:border-[#CF641F] hover:bg-[#CF641F]/10 text-[#2B2E33] dark:text-neutral-100'
                          }`}
                        >
                          <span>{room.name}</span>
                          {z?.grid && (
                            <span
                              className={`text-[10px] font-mono ${
                                isSelected ? 'text-white/85' : 'text-neutral-500'
                              }`}
                            >
                              ({z.grid})
                            </span>
                          )}
                          {openCount > 0 && (
                            <span
                              className={`px-1.5 py-px rounded text-[10px] font-mono font-bold ${
                                isSelected
                                  ? 'bg-white text-[#CF641F]'
                                  : 'bg-[#B86A00] text-white'
                              }`}
                            >
                              {openCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Interactive Floor Plan Canvas (image-hugging wrapper keeps overlays strictly inside drawing) */}
                <div className="w-full flex justify-center items-center rounded-lg overflow-hidden border border-neutral-300 dark:border-neutral-700 bg-white">
                  <div
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pinX = Math.max(
                        0,
                        Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100))
                      );
                      const pinY = Math.max(
                        0,
                        Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100))
                      );
                      const matchedRoom = levelRooms.find((room) => {
                        const z = parseFloorPlanZone(room);
                        if (!z) return false;
                        return pinX >= z.x && pinX <= z.x + z.w && pinY >= z.y && pinY <= z.y + z.h;
                      });
                      if (matchedRoom) {
                        triggerRoomSelect(matchedRoom, pinX, pinY);
                        return;
                      }
                      const matchedPreset = visiblePresetZones.find(
                        (z) => pinX >= z.x && pinX <= z.x + z.w && pinY >= z.y && pinY <= z.y + z.h
                      );
                      if (matchedPreset) {
                        applyFloorPlanSelection({
                          area: matchedPreset.name,
                          grid: matchedPreset.grid || computeGridRefFromPin(pinX, pinY),
                          pinX,
                          pinY,
                          discipline: matchedPreset.discipline,
                          tradeCode: matchedPreset.tradeCode,
                        });
                        return;
                      }
                      applyFloorPlanSelection({
                        area: '',
                        grid: computeGridRefFromPin(pinX, pinY),
                        pinX,
                        pinY,
                      });
                    }}
                    className="relative inline-block max-w-full overflow-hidden cursor-crosshair select-none"
                  >
                    <img
                      src={activeLevel?.floorPlanUrl || GENERATED_IMAGES.floorPlan}
                      alt={activeLevel ? `${activeLevel.name} Floor Plan` : 'Level Floor Plan'}
                      referrerPolicy="no-referrer"
                      className="block max-h-[480px] w-auto max-w-full h-auto bg-white"
                    />

                  {/* Clickable Custom Mapped Room Zones */}
                  {levelRooms.map((room) => {
                    const zone = parseFloorPlanZone(room);
                    if (!zone) return null;
                    const openCount = openSnagCountByRoom.get(room.name.trim().toLowerCase()) || 0;
                    const isSelected =
                      selectedPin?.area.trim().toLowerCase() === room.name.trim().toLowerCase();
                    const isMep = zone.discipline === 'mep';
                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.parentElement!.getBoundingClientRect();
                          const pinX = Math.max(
                            0,
                            Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100))
                          );
                          const pinY = Math.max(
                            0,
                            Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100))
                          );
                          triggerRoomSelect(room, pinX, pinY);
                        }}
                        style={{
                          left: `${zone.x}%`,
                          top: `${zone.y}%`,
                          width: `${zone.w}%`,
                          height: `${zone.h}%`,
                        }}
                        className={`absolute rounded border-2 flex flex-col items-center justify-center p-1 text-center transition-colors cursor-pointer group ${
                          isSelected
                            ? isMep
                              ? 'border-[#2F5E9E] bg-[#2F5E9E]/30'
                              : 'border-[#CF641F] bg-[#CF641F]/30'
                            : isMep
                            ? 'border-[#2F5E9E]/75 bg-[#2F5E9E]/12 hover:bg-[#2F5E9E]/25 hover:border-[#2F5E9E]'
                            : 'border-[#CF641F]/75 bg-[#CF641F]/12 hover:bg-[#CF641F]/26 hover:border-[#CF641F]'
                        }`}
                        title={`Select ${room.name}${zone.grid ? ` (Grid ${zone.grid})` : ''}${zone.tradeCode ? ` · ${zone.tradeCode}` : ''}`}
                      >
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shadow-sm max-w-full truncate transition-colors ${
                            isSelected
                              ? isMep
                                ? 'bg-[#2F5E9E] text-white'
                                : 'bg-[#CF641F] text-white'
                              : 'bg-white/95 text-[#2B2E33] group-hover:bg-[#2B2E33] group-hover:text-white'
                          }`}
                        >
                          {room.name}
                        </span>
                        {openCount > 0 && (
                          <span className="mt-0.5 px-1.5 py-px rounded bg-[#B86A00] text-white text-[9px] font-mono font-bold shadow-sm">
                            {openCount} open
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {/* Default Built-In CAD Room Zones (when no custom zones mapped yet) */}
                  {visiblePresetZones.map((zone) => {
                    const isSelected =
                      selectedPin?.area.trim().toLowerCase() === zone.name.trim().toLowerCase();
                    const isMep = zone.discipline === 'mep';
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.parentElement!.getBoundingClientRect();
                          const pinX = Math.max(
                            0,
                            Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100))
                          );
                          const pinY = Math.max(
                            0,
                            Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100))
                          );
                          applyFloorPlanSelection({
                            area: zone.name,
                            grid: zone.grid,
                            pinX,
                            pinY,
                            discipline: zone.discipline,
                            tradeCode: zone.tradeCode,
                          });
                        }}
                        style={{
                          left: `${zone.x}%`,
                          top: `${zone.y}%`,
                          width: `${zone.w}%`,
                          height: `${zone.h}%`,
                        }}
                        className={`absolute rounded border transition-colors cursor-pointer group ${
                          isSelected
                            ? isMep
                              ? 'border-2 border-[#2F5E9E] bg-[#2F5E9E]/28'
                              : 'border-2 border-[#CF641F] bg-[#CF641F]/28'
                            : isMep
                            ? 'border-[#2F5E9E]/45 bg-[#2F5E9E]/8 hover:bg-[#2F5E9E]/22 hover:border-[#2F5E9E]'
                            : 'border-[#CF641F]/40 bg-[#CF641F]/6 hover:bg-[#CF641F]/20 hover:border-[#CF641F]'
                        }`}
                        title={`${zone.name} · Grid ${zone.grid} · ${zone.discipline.toUpperCase()} (${zone.tradeCode})`}
                      >
                        <span
                          className={`sr-only`}
                        >
                          {zone.name}
                        </span>
                      </button>
                    );
                  })}

                  {/* Existing Snag Pins */}
                  {levelSnags.map((s) => {
                    const bgColor =
                      s.status === 'closed'
                        ? 'bg-[#2E7D32]'
                        : s.status === 'rectified'
                        ? 'bg-[#2F5E9E]'
                        : s.status === 'rejected'
                        ? 'bg-[#B3261E]'
                        : 'bg-[#B86A00]';
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectSnag(s.id);
                        }}
                        style={{ left: `${s.pinX}%`, top: `${s.pinY}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded shadow-md border-2 border-white ${bgColor} text-white text-[10px] font-mono font-bold hover:scale-110 transition-transform cursor-pointer z-10`}
                        title={`${s.no} · Cat. ${s.category} · ${s.description}`}
                      >
                        {s.no}
                      </button>
                    );
                  })}

                  {/* Active Selected Pin Marker */}
                  {selectedPin && (
                    <div
                      style={{ left: `${selectedPin.x}%`, top: `${selectedPin.y}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none z-20 flex flex-col items-center"
                    >
                      <span className="w-7 h-7 rounded-full bg-[#CF641F] border-2 border-white shadow-lg flex items-center justify-center animate-pulse">
                        <MapPin className="w-4 h-4 text-white" />
                      </span>
                      <span className="mt-0.5 px-1.5 py-px rounded bg-[#2B2E33] text-white text-[9px] font-mono font-bold shadow whitespace-nowrap">
                        {selectedPin.grid}
                      </span>
                    </div>
                  )}
                  </div>
                </div>

                {/* Legend & Helper Text */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>Zones:</span>
                    <span className="text-[#CF641F] font-semibold">Civil</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#2F5E9E] font-semibold">MEP</span>
                    <span aria-hidden="true">|</span>
                    <span>Pins:</span>
                    <span className="text-[#B86A00] font-semibold">Open</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#2F5E9E] font-semibold">Awaiting verify</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#B3261E] font-semibold">Rejected</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#2E7D32] font-semibold">Closed</span>
                  </div>
                  <span>Click any room to auto-fill area, grid, discipline, trade &amp; contractor</span>
                </div>
              </div>
            )}
          </div>

          {draftRows.map((row, idx) => {
            const isActiveTarget = activeDraftRowId === row.id && !row.savedSnagNo;
            const rowTrades = trades.filter((t) => t.discipline === row.discipline);
            return (
            <div
              key={row.id}
              onClick={() => {
                if (!row.savedSnagNo) setActiveDraftRowId(row.id);
              }}
              className={`rounded-lg bg-white dark:bg-[#23262B] border p-4 sm:p-5 shadow-xs space-y-4 transition-colors ${
                isActiveTarget
                  ? 'border-[#CF641F] ring-1 ring-[#CF641F]/30'
                  : 'border-neutral-200 dark:border-neutral-800'
              }`}
            >
              {/* Top Row: Item Number + Area/Location + Trade + Category Selector (Cat A / B / C) */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
                <div className="flex flex-wrap items-center gap-3 flex-1">
                  <div
                    className={`w-8 h-8 rounded text-white flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                      isActiveTarget ? 'bg-[#CF641F]' : 'bg-[#2B2E33]'
                    }`}
                    title={isActiveTarget ? 'Active row linked to floor plan clicks' : undefined}
                  >
                    {idx + 1}
                  </div>

                  {/* Location / Area Input */}
                  <div className="flex-1 min-w-[180px]">
                    <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-0.5">
                      <span>Location / Room / Area</span>
                      {typeof row.pinX === 'number' && typeof row.pinY === 'number' && (
                        <span className="inline-flex items-center gap-0.5 text-[#CF641F] font-mono normal-case">
                          <MapPin className="w-2.5 h-2.5" />
                          <span>
                            {row.pinX}%,{row.pinY}%
                          </span>
                        </span>
                      )}
                    </label>
                    <input
                      type="text"
                      list="snag-form-level-rooms"
                      value={row.area}
                      onChange={(e) => handleUpdateRow(row.id, 'area', e.target.value)}
                      placeholder="e.g. Lift Lobby / Column C4 / Apt 104"
                      className="w-full px-3 py-1.5 text-xs font-semibold rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#181A1D] text-neutral-900 dark:text-white"
                    />
                  </div>

                  {/* Grid Ref */}
                  <div className="w-24">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-0.5">
                      Grid
                    </label>
                    <input
                      type="text"
                      value={row.grid}
                      onChange={(e) => handleUpdateRow(row.id, 'grid', e.target.value)}
                      placeholder="C-04"
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#181A1D] text-neutral-900 dark:text-white"
                    />
                  </div>

                  {/* Discipline Toggle (Civil / MEP) */}
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-0.5">
                      Discipline
                    </label>
                    <div className="inline-flex rounded border border-neutral-300 dark:border-neutral-700 overflow-hidden">
                      {(['civil', 'mep'] as DisciplineType[]).map((disc) => {
                        const active = row.discipline === disc;
                        return (
                          <button
                            key={disc}
                            type="button"
                            onClick={() => {
                              const nextTrades = trades.filter((t) => t.discipline === disc);
                              const nextTradeCode =
                                nextTrades[0]?.code || (disc === 'civil' ? 'CON' : 'HVC');
                              setDraftRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, discipline: disc, tradeCode: nextTradeCode }
                                    : r
                                )
                              );
                            }}
                            className={`px-2.5 py-1.5 text-[11px] font-bold uppercase transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? disc === 'mep'
                                  ? 'bg-[#2F5E9E] text-white'
                                  : 'bg-[#2B2E33] text-white'
                                : 'bg-neutral-50 dark:bg-[#181A1D] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100'
                            }`}
                          >
                            {disc}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Trade Selector */}
                  <div className="min-w-[170px]">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-0.5">
                      Trade Code
                    </label>
                    <select
                      value={row.tradeCode}
                      onChange={(e) => handleUpdateRow(row.id, 'tradeCode', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-semibold rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#181A1D] text-neutral-900 dark:text-white"
                    >
                      {rowTrades.map((t) => (
                        <option key={t.code} value={t.code}>
                          {t.code} — {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Category Selector (Cat A / Cat B / Cat C) + Delete Row */}
                <div className="flex items-center gap-2 shrink-0">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-0.5">
                      Snag Category
                    </label>
                    <div className="inline-flex rounded border border-neutral-300 dark:border-neutral-700 overflow-hidden">
                      {(['A', 'B', 'C'] as SnagCategory[]).map((cat) => {
                        const active = row.category === cat;
                        const activeBg =
                          cat === 'A'
                            ? 'bg-[#B3261E] text-white'
                            : cat === 'B'
                            ? 'bg-[#B86A00] text-white'
                            : 'bg-[#2F5E9E] text-white';
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => handleUpdateRow(row.id, 'category', cat)}
                            className={`px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? activeBg
                                : 'bg-neutral-50 dark:bg-[#181A1D] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100'
                            }`}
                          >
                            Cat {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {draftRows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.id)}
                      className="mt-4 p-2 rounded border border-neutral-200 dark:border-neutral-700 text-neutral-400 hover:text-[#B3261E] hover:border-[#B3261E] cursor-pointer"
                      title="Remove Row"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Bottom Row: Inspector Comments / Defect Details + Upload or Take Picture */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Inspector Comments & Defect Description */}
                <div className="lg:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                      <MessageSquare className="w-3.5 h-3.5 text-[#CF641F]" />
                      <span>Snag Description &amp; Inspector Comments</span>
                    </label>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleVoiceDictation('draft', row.id);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        listeningTarget?.kind === 'draft' && listeningTarget?.id === row.id
                          ? 'bg-[#B3261E] text-white animate-pulse'
                          : 'bg-[#FBEFE6] dark:bg-[#CF641F]/15 text-[#CF641F] border border-[#CF641F]/40 hover:bg-[#CF641F] hover:text-white'
                      }`}
                      title="Dictate snag comment using voice-to-text"
                    >
                      {listeningTarget?.kind === 'draft' && listeningTarget?.id === row.id ? (
                        <>
                          <MicOff className="w-3.5 h-3.5" />
                          <span>Stop Listening</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5" />
                          <span>Voice to Text</span>
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={row.comments}
                    onChange={(e) => handleUpdateRow(row.id, 'comments', e.target.value)}
                    placeholder="Write or dictate snag defect details, exact observation, and required rectification..."
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#181A1D] text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#CF641F]"
                  />
                </div>

                {/* Upload or Take Picture */}
                <div className="lg:col-span-4">
                  <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300 mb-1.5">
                    <Camera className="w-3.5 h-3.5 text-[#CF641F]" />
                    <span>Upload or Take Picture ({row.photos.length}/6)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {/* Take Photo (Camera) */}
                    <label className="h-12 rounded border border-dashed border-[#CF641F] bg-[#FBEFE6]/60 dark:bg-[#CF641F]/10 hover:bg-[#FBEFE6] dark:hover:bg-[#CF641F]/20 flex items-center justify-center gap-1.5 px-2 text-center cursor-pointer transition-colors">
                      <Camera className="w-4 h-4 text-[#CF641F] shrink-0" />
                      <span className="text-xs font-bold text-[#CF641F] whitespace-nowrap">
                        Take Photo
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => handleAttachDraftPhoto(row.id, e)}
                        className="hidden"
                      />
                    </label>

                    {/* Upload Picture (Gallery / File) */}
                    <label className="h-12 rounded border border-dashed border-neutral-400 dark:border-neutral-600 bg-neutral-50 dark:bg-[#181A1D] hover:border-[#CF641F] flex items-center justify-center gap-1.5 px-2 text-center cursor-pointer transition-colors">
                      <Upload className="w-4 h-4 text-neutral-600 dark:text-neutral-300 shrink-0" />
                      <span className="text-xs font-bold text-neutral-700 dark:text-neutral-200 whitespace-nowrap">
                        Upload Picture
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={(e) => handleAttachDraftPhoto(row.id, e)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {/* Attached Photo Thumbnails */}
                  {row.photos.length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto pt-2">
                      {row.photos.map((p, pIdx) => (
                        <div
                          key={pIdx}
                          className="relative w-14 h-12 rounded overflow-hidden border border-neutral-300 dark:border-neutral-700 shrink-0 group"
                        >
                          <img
                            src={p.thumbPath}
                            alt="Snag"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftPhoto(row.id, pIdx)}
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 text-white text-[10px] flex items-center justify-center cursor-pointer"
                            title="Remove photo"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Per-Row Footer Action */}
              <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Target Rectification Date:{' '}
                  <strong className="font-mono text-neutral-800 dark:text-neutral-200">
                    {computeTargetDate(row.category)}
                  </strong>{' '}
                  (Cat {row.category})
                </span>
                <button
                  type="button"
                  disabled={savingRowId === row.id || !!row.savedSnagNo}
                  onClick={() => handleSaveSingleRow(row)}
                  className={`px-4 py-1.5 rounded text-xs font-bold text-white transition-colors cursor-pointer whitespace-nowrap ${
                    row.savedSnagNo
                      ? 'bg-[#2E7D32]'
                      : 'bg-[#CF641F] hover:bg-[#b55518]'
                  }`}
                >
                  {row.savedSnagNo
                    ? `✓ Saved as ${row.savedSnagNo}`
                    : savingRowId === row.id
                    ? 'Saving...'
                    : 'Save This Snag Item →'}
                </button>
              </div>
            </div>
            );
          })}

          {/* Bottom Bar to Add More Rows or Save All */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleAddEmptyRow}
              className="w-full sm:w-auto px-5 py-2.5 rounded bg-[#2B2E33] hover:bg-neutral-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#CF641F]" />
              <span>+ Add Another Snag Row</span>
            </button>

            <button
              type="button"
              disabled={submittingBatch}
              onClick={handleSaveAllRows}
              className="w-full sm:w-auto px-6 py-2.5 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <Send className="w-4 h-4" />
              <span>
                {submittingBatch
                  ? 'Saving All Snag Items...'
                  : 'Save & Send All Snag Items to Contractor Portal'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: SAVED SNAGS & DE-SNAGGING LIST (Shared Between Inspector & Contractor) */}
      {viewMode === 'live_snags' && (
        <div className="space-y-4">
          {activeLiveSnags.length === 0 ? (
            <div className="bg-white dark:bg-[#23262B] rounded-lg border border-neutral-200 dark:border-neutral-800 p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">
                No active {discipline.toUpperCase()} snags in this project yet.
              </p>
              {userRole !== 'con' && (
                <button
                  type="button"
                  onClick={() => setViewMode('multi_entry')}
                  className="px-4 py-2 rounded bg-[#CF641F] text-white text-xs font-bold cursor-pointer"
                >
                  Add Snag Items
                </button>
              )}
            </div>
          ) : (
            activeLiveSnags.map((snag) => {
              const snagPhotosGroup = photosBySnagId.get(snag.id) || { before: [], after: [] };
              const pendingAfter = rectifyPhotos[snag.id] || [];
              const isClosed = snag.status === 'closed';
              const isRectified = snag.status === 'rectified';
              const isRejected = snag.status === 'rejected';

              const catBadgeColor =
                snag.category === 'A'
                  ? 'bg-[#B3261E] text-white'
                  : snag.category === 'B'
                  ? 'bg-[#B86A00] text-white'
                  : 'bg-[#2F5E9E] text-white';

              return (
                <div
                  key={snag.id}
                  className="rounded-lg bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5 shadow-xs space-y-4"
                >
                  {/* Top Row: Snag No + Category + Description + Inspector Accept/Reject Controls */}
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="flex items-start gap-3 flex-1">
                      <div className="px-2.5 py-1 rounded bg-[#2B2E33] text-white text-xs font-mono font-bold shrink-0 mt-0.5">
                        {snag.no}
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded text-xs font-bold shrink-0 mt-0.5 ${catBadgeColor}`}
                      >
                        Cat {snag.category}
                      </span>
                      <div className="space-y-1 flex-1">
                        <div className="text-sm sm:text-base font-bold text-[#2B2E33] dark:text-white">
                          {snag.description}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                            Area: {snag.area} {snag.grid ? `(${snag.grid})` : ''}
                          </span>
                          <span>·</span>
                          <span>Trade: {snag.tradeCode}</span>
                          <span>·</span>
                          <span>Target Date: {snag.targetDate}</span>
                          <span>·</span>
                          <span>Inspector: {snag.createdByName}</span>
                        </div>
                      </div>
                    </div>

                    {/* Right Controls: Inspector Accept & Close / Reject */}
                    <div className="flex items-center gap-2 shrink-0">
                      {userRole !== 'con' && !isClosed && (
                        <>
                          <button
                            type="button"
                            disabled={busySnagId === snag.id}
                            onClick={() => handleInspectorDecisionInline(snag, 'closed')}
                            className="px-3.5 py-2 rounded bg-[#2E7D32] hover:bg-green-800 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Accept &amp; Close</span>
                          </button>
                          <button
                            type="button"
                            disabled={busySnagId === snag.id}
                            onClick={() => handleInspectorDecisionInline(snag, 'rejected')}
                            className="px-3.5 py-2 rounded bg-[#B3261E] hover:bg-red-800 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>Reject</span>
                          </button>
                        </>
                      )}
                      {isClosed && (
                        <span className="px-3.5 py-2 rounded bg-[#2E7D32]/15 text-[#2E7D32] font-bold text-xs flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Closed (De-Snagged)</span>
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectSnag(snag.id)}
                        className="px-3 py-2 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
                      >
                        Full Details
                      </button>
                    </div>
                  </div>

                  {/* 3-Column Workflow Row: 1. Inspector Snag Picture | 2. Contractor Close-Out Picture & Comment | 3. Inspector Comment */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-neutral-100 dark:border-neutral-800">
                    {/* 1. Inspector Before Picture */}
                    <div className="lg:col-span-3 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#B3261E]">
                        1. Inspector Snag Picture ({snagPhotosGroup.before.length})
                      </div>
                      {snagPhotosGroup.before.length > 0 ? (
                        <div className="flex items-center gap-2 overflow-x-auto">
                          {snagPhotosGroup.before.map((bp) => (
                            <img
                              key={bp.id}
                              src={bp.storagePath}
                              alt={snag.no}
                              referrerPolicy="no-referrer"
                              onClick={() => onSelectSnag(snag.id)}
                              className="w-24 h-20 rounded object-cover border border-neutral-300 dark:border-neutral-700 cursor-pointer hover:opacity-90"
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="h-20 rounded border border-dashed border-neutral-300 dark:border-neutral-700 flex items-center justify-center text-xs text-neutral-400">
                          No Snag Picture
                        </div>
                      )}
                    </div>

                    {/* 2. Contractor Rectification Comment & Close-Out Picture */}
                    <div className="lg:col-span-6 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#CF641F]">
                          2. Contractor Rectification &amp; Close-Out Picture
                        </span>
                        {isRectified && (
                          <span className="text-[11px] font-bold text-[#B86A00]">
                            Awaiting Inspector Acceptance
                          </span>
                        )}
                      </div>

                      {!isClosed && userRole === 'con' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <textarea
                            rows={2}
                            value={rectifyNotes[snag.id] ?? snag.actionTaken ?? ''}
                            onChange={(e) =>
                              setRectifyNotes((prev) => ({
                                ...prev,
                                [snag.id]: e.target.value,
                              }))
                            }
                            placeholder="Contractor: Write rectification action taken..."
                            className="sm:col-span-7 px-3 py-2 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#181A1D] text-neutral-900 dark:text-white"
                          />
                          <div className="sm:col-span-5 flex flex-col gap-1.5">
                            <label className="h-10 rounded border border-dashed border-[#CF641F] bg-[#FBEFE6]/50 dark:bg-[#CF641F]/10 hover:bg-[#FBEFE6] flex items-center justify-center gap-1.5 px-2 text-center cursor-pointer">
                              <Camera className="w-3.5 h-3.5 text-[#CF641F] shrink-0" />
                              <span className="text-[11px] font-bold text-[#CF641F] truncate">
                                Upload / Take Close-Out Photo
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                onChange={(e) => handleAttachLiveAfterPhoto(snag, e)}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              disabled={busySnagId === snag.id}
                              onClick={() => handleContractorSubmitInline(snag)}
                              className="h-9 rounded bg-[#CF641F] hover:bg-[#b55518] text-white font-bold text-xs cursor-pointer transition-colors"
                            >
                              {busySnagId === snag.id
                                ? 'Submitting...'
                                : 'Submit Rectification'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="p-2.5 rounded bg-neutral-50 dark:bg-[#181A1D] border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-800 dark:text-neutral-200">
                          {isClosed || isRectified ? (
                            <>
                              <strong>Rectified:</strong> {snag.actionTaken || 'Completed'}
                            </>
                          ) : (
                            <span className="text-neutral-500">
                              Awaiting contractor rectification &amp; close-out photo.
                            </span>
                          )}
                        </div>
                      )}

                      {(snagPhotosGroup.after.length > 0 || pendingAfter.length > 0) && (
                        <div className="flex items-center gap-2 overflow-x-auto pt-1">
                          {snagPhotosGroup.after.map((ap) => (
                            <img
                              key={ap.id}
                              src={ap.storagePath}
                              alt="Close-out"
                              referrerPolicy="no-referrer"
                              onClick={() => onSelectSnag(snag.id)}
                              className="w-20 h-16 rounded object-cover border-2 border-[#2E7D32] cursor-pointer"
                            />
                          ))}
                          {pendingAfter.map((pa, i) => (
                            <img
                              key={i}
                              src={pa.thumbPath}
                              alt="Pending Close-out"
                              referrerPolicy="no-referrer"
                              className="w-20 h-16 rounded object-cover border-2 border-[#CF641F]"
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 3. Inspector Comment */}
                    <div className="lg:col-span-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                          3. Inspector Comment
                        </div>
                        {userRole !== 'con' && !isClosed && (
                          <button
                            type="button"
                            onClick={() => toggleVoiceDictation('live', snag.id)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                              listeningTarget?.kind === 'live' && listeningTarget?.id === snag.id
                                ? 'bg-[#B3261E] text-white animate-pulse'
                                : 'bg-[#FBEFE6] dark:bg-[#CF641F]/15 text-[#CF641F] hover:bg-[#CF641F] hover:text-white'
                            }`}
                            title="Dictate inspector comment"
                          >
                            {listeningTarget?.kind === 'live' && listeningTarget?.id === snag.id ? (
                              <>
                                <MicOff className="w-3 h-3" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Mic className="w-3 h-3" />
                                <span>Voice</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      {userRole !== 'con' && !isClosed ? (
                        <textarea
                          rows={2}
                          value={
                            inspectorComments[snag.id] ??
                            (isRejected ? snag.rejectionRemark : snag.verificationRemark) ??
                            ''
                          }
                          onChange={(e) =>
                            setInspectorComments((prev) => ({
                              ...prev,
                              [snag.id]: e.target.value,
                            }))
                          }
                          placeholder="Inspector verification or rejection comment..."
                          className="w-full px-3 py-2 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#181A1D] text-neutral-900 dark:text-white"
                        />
                      ) : (
                        <div className="p-2.5 rounded bg-neutral-50 dark:bg-[#181A1D] border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-700 dark:text-neutral-300 min-h-[56px]">
                          {isClosed
                            ? snag.verificationRemark ||
                              `Verified & Accepted by ${snag.verifiedByName}`
                            : isRejected
                            ? `Rejected: ${snag.rejectionRemark}`
                            : 'Pending Inspector review after Contractor attaches Close-Out picture.'}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
