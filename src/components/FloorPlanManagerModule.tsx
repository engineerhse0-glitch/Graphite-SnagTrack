import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ImagePlus,
  Layers,
  MapPin,
  Plus,
  Save,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  type DisciplineType,
  type LocationNode,
  type Organisation,
  type Project,
  type TradeItem,
} from '../types.ts';
import {
  compressFloorPlanImage,
  inferLevelNameFromFilename,
  parseFloorPlanZone,
  parseRoomNamesList,
  serializeFloorPlanZone,
  type FloorPlanZoneMeta,
} from '../lib/floorPlanUtils.ts';

interface StagedFloorPlan {
  tempId: string;
  fileName: string;
  buildingName: string;
  levelName: string;
  roomsInput: string;
  floorPlanUrl: string;
}

interface FloorPlanManagerModuleProps {
  projects: Project[];
  activeProjectId: string;
  onSelectProjectId: (id: string) => void;
  locations: LocationNode[];
  trades: TradeItem[];
  organisations: Organisation[];
  onCreateLocation: (payload: {
    projectId: string;
    parentId: string | null;
    type: 'building' | 'level' | 'area' | 'grid';
    name: string;
    sortOrder?: number;
    floorPlanUrl?: string;
  }) => Promise<LocationNode>;
  onUpdateLocation: (
    locationId: string,
    payload: { name?: string; floorPlanUrl?: string }
  ) => Promise<void>;
  onDeleteLocation: (locationId: string) => Promise<void>;
  onCreateTrade?: (payload: {
    projectId: string;
    discipline: DisciplineType;
    code: string;
    name: string;
  }) => Promise<TradeItem>;
  onRefreshWorkspace: () => Promise<void>;
}

export const FloorPlanManagerModule: React.FC<FloorPlanManagerModuleProps> = ({
  projects,
  activeProjectId,
  onSelectProjectId,
  locations,
  trades,
  organisations,
  onCreateLocation,
  onUpdateLocation,
  onDeleteLocation,
  onCreateTrade,
  onRefreshWorkspace,
}) => {
  const activeProject =
    projects.find((p) => p.id === activeProjectId) || projects[0] || null;
  const projectId = activeProject?.id || '';

  const projectLocations = useMemo(
    () => locations.filter((l) => l.projectId === projectId),
    [locations, projectId]
  );
  const buildings = useMemo(
    () => projectLocations.filter((l) => l.type === 'building'),
    [projectLocations]
  );
  const levels = useMemo(
    () => projectLocations.filter((l) => l.type === 'level'),
    [projectLocations]
  );
  const contractorOrgs = useMemo(
    () =>
      organisations.filter(
        (o) => o.type === 'Contractor' || o.type === 'Subcontractor'
      ),
    [organisations]
  );

  const [selectedLevelId, setSelectedLevelId] = useState<string>('');
  const activeLevel =
    levels.find((l) => l.id === selectedLevelId) || levels[0] || null;

  const levelRooms = useMemo(
    () =>
      activeLevel
        ? projectLocations.filter(
            (l) => l.type === 'area' && l.parentId === activeLevel.id
          )
        : [],
    [projectLocations, activeLevel]
  );

  // Bulk upload staging state
  const [stagedPlans, setStagedPlans] = useState<StagedFloorPlan[]>([]);
  const [defaultBuildingName, setDefaultBuildingName] = useState<string>('');
  const [uploadBusy, setUploadBusy] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Room zone drawing & editing state
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [drawMode, setDrawMode] = useState(false);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [drawRect, setDrawRect] = useState<FloorPlanZoneMeta | null>(null);

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [roomName, setRoomName] = useState('');
  const [roomGrid, setRoomGrid] = useState('');
  const [roomDiscipline, setRoomDiscipline] = useState<'' | DisciplineType>('');
  const [roomTradeCode, setRoomTradeCode] = useState('');
  const [roomOrgId, setRoomOrgId] = useState('');
  const [roomRect, setRoomRect] = useState<FloorPlanZoneMeta>({
    x: 20,
    y: 20,
    w: 22,
    h: 18,
  });
  const [roomSaving, setRoomSaving] = useState(false);
  const [addingTrade, setAddingTrade] = useState(false);
  const [newTradeCode, setNewTradeCode] = useState('');
  const [newTradeName, setNewTradeName] = useState('');

  // Quick bulk room text adder for active level
  const [quickRoomsText, setQuickRoomsText] = useState('');

  const filteredTrades = useMemo(
    () =>
      trades.filter(
        (t) =>
          (!roomDiscipline || t.discipline === roomDiscipline) &&
          (!t.projectId || t.projectId === projectId)
      ),
    [trades, roomDiscipline, projectId]
  );

  const stageFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage(null);
    setSaveMessage(null);
    setUploadBusy(true);
    try {
      const next: StagedFloorPlan[] = [];
      const fallbackBldg =
        defaultBuildingName.trim() || buildings[0]?.name || 'Main Building';
      for (const file of Array.from(fileList)) {
        const compressed = await compressFloorPlanImage(file);
        next.push({
          tempId: `stage-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          buildingName: fallbackBldg,
          levelName: inferLevelNameFromFilename(file.name),
          roomsInput: '',
          floorPlanUrl: compressed,
        });
      }
      setStagedPlans((prev) => [...prev, ...next]);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not process floor plan image.');
    } finally {
      setUploadBusy(false);
    }
  };

  const handleSaveStagedPlans = async () => {
    if (!projectId || stagedPlans.length === 0) return;
    setErrorMessage(null);
    setSaveMessage(null);
    setUploadBusy(true);
    try {
      const bldgCache = new Map<string, LocationNode>();
      for (const b of buildings) {
        bldgCache.set(b.name.trim().toLowerCase(), b);
      }
      let createdLevels = 0;
      let createdRooms = 0;
      let lastLevelId = '';

      for (const plan of stagedPlans) {
        const bName = plan.buildingName.trim() || 'Main Building';
        const lName = plan.levelName.trim() || 'Floor Level';
        let bNode = bldgCache.get(bName.toLowerCase());
        if (!bNode) {
          bNode = await onCreateLocation({
            projectId,
            parentId: null,
            type: 'building',
            name: bName,
            sortOrder: bldgCache.size + 1,
            floorPlanUrl: '',
          });
          bldgCache.set(bName.toLowerCase(), bNode);
        }

        const existingLvl = levels.find(
          (l) =>
            l.parentId === bNode!.id &&
            l.name.trim().toLowerCase() === lName.toLowerCase()
        );
        let lvlNode: LocationNode;
        if (existingLvl) {
          await onUpdateLocation(existingLvl.id, {
            floorPlanUrl: plan.floorPlanUrl,
          });
          lvlNode = existingLvl;
        } else {
          lvlNode = await onCreateLocation({
            projectId,
            parentId: bNode.id,
            type: 'level',
            name: lName,
            sortOrder: levels.length + createdLevels + 1,
            floorPlanUrl: plan.floorPlanUrl,
          });
          createdLevels++;
        }
        lastLevelId = lvlNode.id;

        const roomNames = parseRoomNamesList(plan.roomsInput);
        for (let idx = 0; idx < roomNames.length; idx++) {
          const rName = roomNames[idx];
          const col = idx % 4;
          const row = Math.floor(idx / 4);
          const autoZone = serializeFloorPlanZone({
            x: 6 + col * 23,
            y: 10 + (row % 4) * 21,
            w: 20,
            h: 17,
          });
          await onCreateLocation({
            projectId,
            parentId: lvlNode.id,
            type: 'area',
            name: rName,
            sortOrder: idx + 1,
            floorPlanUrl: autoZone,
          });
          createdRooms++;
        }
      }

      await onRefreshWorkspace();
      setStagedPlans([]);
      if (lastLevelId) setSelectedLevelId(lastLevelId);
      setSaveMessage(
        `Saved ${createdLevels || stagedPlans.length} floor plan(s)${
          createdRooms > 0 ? ` and ${createdRooms} room zone(s)` : ''
        }.`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save floor plans.');
    } finally {
      setUploadBusy(false);
    }
  };

  const handleReplaceLevelImage = async (file: File | undefined) => {
    if (!file || !activeLevel) return;
    setErrorMessage(null);
    setSaveMessage(null);
    setUploadBusy(true);
    try {
      const compressed = await compressFloorPlanImage(file);
      await onUpdateLocation(activeLevel.id, { floorPlanUrl: compressed });
      await onRefreshWorkspace();
      setSaveMessage(`Updated floor plan drawing for "${activeLevel.name}".`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to attach floor plan.');
    } finally {
      setUploadBusy(false);
    }
  };

  const openRoomForEdit = (room: LocationNode) => {
    const z = parseFloorPlanZone(room);
    setSelectedRoomId(room.id);
    setRoomName(room.name);
    setRoomGrid(z?.grid || '');
    setRoomDiscipline(z?.discipline || '');
    setRoomTradeCode(z?.tradeCode || '');
    setRoomOrgId(z?.actionByOrgId || '');
    setRoomRect(z || { x: 18, y: 18, w: 22, h: 18 });
    setDrawMode(false);
    setDrawRect(null);
  };

  const startNewRoomAtRect = (rect: FloorPlanZoneMeta) => {
    setSelectedRoomId('__new__');
    setRoomName('');
    setRoomGrid('');
    setRoomDiscipline('');
    setRoomTradeCode('');
    setRoomOrgId(activeProject?.mainContractorOrgId || '');
    setRoomRect(rect);
    setDrawMode(false);
    setDrawRect(null);
  };

  const getRelativePercent = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = canvasRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !activeLevel?.floorPlanUrl) return;
    const pt = getRelativePercent(e);
    setDrawStart(pt);
    setDrawRect({ x: pt.x, y: pt.y, w: 4, h: 4 });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !drawStart) return;
    const pt = getRelativePercent(e);
    const x = Math.min(drawStart.x, pt.x);
    const y = Math.min(drawStart.y, pt.y);
    const w = Math.max(6, Math.abs(pt.x - drawStart.x));
    const h = Math.max(6, Math.abs(pt.y - drawStart.y));
    setDrawRect({ x, y, w, h });
  };

  const handleCanvasPointerUp = () => {
    if (!drawMode || !drawStart || !drawRect) return;
    setDrawStart(null);
    startNewRoomAtRect({
      x: Math.round(drawRect.x),
      y: Math.round(drawRect.y),
      w: Math.max(8, Math.round(drawRect.w)),
      h: Math.max(8, Math.round(drawRect.h)),
    });
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLevel || !roomName.trim()) {
      setErrorMessage('Room / Classroom name is required.');
      return;
    }
    setErrorMessage(null);
    setSaveMessage(null);
    setRoomSaving(true);
    try {
      const serialized = serializeFloorPlanZone({
        ...roomRect,
        grid: roomGrid,
        discipline: roomDiscipline || undefined,
        tradeCode: roomTradeCode || undefined,
        actionByOrgId: roomOrgId || null,
      });

      if (selectedRoomId && selectedRoomId !== '__new__') {
        await onUpdateLocation(selectedRoomId, {
          name: roomName.trim(),
          floorPlanUrl: serialized,
        });
        setSaveMessage(`Updated room "${roomName.trim()}".`);
      } else {
        const created = await onCreateLocation({
          projectId,
          parentId: activeLevel.id,
          type: 'area',
          name: roomName.trim(),
          sortOrder: levelRooms.length + 1,
          floorPlanUrl: serialized,
        });
        setSelectedRoomId(created.id);
        setSaveMessage(`Added clickable room "${roomName.trim()}".`);
      }
      await onRefreshWorkspace();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save room zone.');
    } finally {
      setRoomSaving(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!selectedRoomId || selectedRoomId === '__new__') {
      setSelectedRoomId(null);
      return;
    }
    setRoomSaving(true);
    setErrorMessage(null);
    try {
      await onDeleteLocation(selectedRoomId);
      setSelectedRoomId(null);
      await onRefreshWorkspace();
      setSaveMessage('Room zone removed.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not remove room.');
    } finally {
      setRoomSaving(false);
    }
  };

  const handleQuickAddRooms = async () => {
    if (!activeLevel) return;
    const names = parseRoomNamesList(quickRoomsText);
    if (names.length === 0) return;
    setRoomSaving(true);
    setErrorMessage(null);
    try {
      for (let i = 0; i < names.length; i++) {
        const idx = levelRooms.length + i;
        const col = idx % 4;
        const row = Math.floor(idx / 4);
        await onCreateLocation({
          projectId,
          parentId: activeLevel.id,
          type: 'area',
          name: names[i],
          sortOrder: idx + 1,
          floorPlanUrl: serializeFloorPlanZone({
            x: 6 + col * 23,
            y: 10 + (row % 4) * 21,
            w: 20,
            h: 17,
          }),
        });
      }
      setQuickRoomsText('');
      await onRefreshWorkspace();
      setSaveMessage(`Added ${names.length} room(s) to ${activeLevel.name}.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not add rooms.');
    } finally {
      setRoomSaving(false);
    }
  };

  if (!activeProject) {
    return (
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-8 text-center text-sm text-neutral-500">
        Create a project first to upload floor plans and map clickable rooms.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#2B2E33] dark:text-white">
            Floor Plans &amp; Room Zones
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Upload multiple drawings at once and define clickable classrooms/rooms so inspectors auto-fill snag details on a single tap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeProject.id}
            onChange={(e) => {
              onSelectProjectId(e.target.value);
              setSelectedLevelId('');
              setSelectedRoomId(null);
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-semibold"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.contractNo} — {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {saveMessage && (
        <div className="px-4 py-2.5 rounded-md border border-green-300 bg-green-50 dark:bg-green-950/30 dark:border-green-800 text-xs font-semibold text-green-800 dark:text-green-200 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {saveMessage}
          </span>
          <button type="button" onClick={() => setSaveMessage(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="px-4 py-2.5 rounded-md border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center justify-between">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Bulk Upload Multiple Floor Plans */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#CF641F]" />
            <h2 className="text-sm font-bold text-[#2B2E33] dark:text-white">
              Bulk Upload Floor Plans
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={defaultBuildingName}
              onChange={(e) => setDefaultBuildingName(e.target.value)}
              placeholder={buildings[0]?.name || 'Default Building (e.g. Main Block)'}
              list="fp-buildings-list"
              className="h-9 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs w-56"
            />
            <datalist id="fp-buildings-list">
              {buildings.map((b) => (
                <option key={b.id} value={b.name} />
              ))}
            </datalist>

            <label className="h-9 px-3.5 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <ImagePlus className="w-4 h-4" />
              <span>{uploadBusy ? 'Processing…' : 'Select multiple drawings'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  void stageFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void stageFiles(e.dataTransfer.files);
          }}
          className={`border-2 border-dashed rounded-lg p-5 text-center transition-colors ${
            dragActive
              ? 'border-[#CF641F] bg-[#CF641F]/5'
              : 'border-neutral-300 dark:border-neutral-700 bg-[#F4F3F1]/50 dark:bg-[#181A1D]/50'
          }`}
        >
          <p className="text-xs text-neutral-600 dark:text-neutral-300 font-medium">
            Drag and drop all project floor plans here (PNG, JPG, WEBP) to upload them together in one batch.
          </p>
        </div>

        {stagedPlans.length > 0 && (
          <div className="space-y-3">
            {stagedPlans.map((plan, idx) => (
              <div
                key={plan.tempId}
                className="p-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F4F3F1]/60 dark:bg-[#181A1D] grid grid-cols-1 md:grid-cols-[88px_1fr_1fr_1.4fr_auto] gap-3 items-center"
              >
                <img
                  src={plan.floorPlanUrl}
                  alt={plan.fileName}
                  className="w-22 h-14 object-cover rounded border border-neutral-300 bg-white"
                />
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-0.5">
                    Building
                  </label>
                  <input
                    type="text"
                    value={plan.buildingName}
                    list="fp-buildings-list"
                    onChange={(e) => {
                      const val = e.target.value;
                      setStagedPlans((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, buildingName: val } : item))
                      );
                    }}
                    className="w-full h-9 px-2.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-0.5">
                    Floor / Level
                  </label>
                  <input
                    type="text"
                    value={plan.levelName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStagedPlans((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, levelName: val } : item))
                      );
                    }}
                    className="w-full h-9 px-2.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-neutral-500 mb-0.5">
                    Rooms / Classrooms (comma-separated, optional)
                  </label>
                  <input
                    type="text"
                    value={plan.roomsInput}
                    placeholder="e.g. Class 101, Class 102, Corridor, Lab"
                    onChange={(e) => {
                      const val = e.target.value;
                      setStagedPlans((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, roomsInput: val } : item))
                      );
                    }}
                    className="w-full h-9 px-2.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setStagedPlans((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="p-2 rounded text-neutral-500 hover:text-[#B3261E] cursor-pointer"
                  title="Remove"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStagedPlans([])}
                className="h-9 px-4 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
              >
                Clear queue
              </button>
              <button
                type="button"
                disabled={uploadBusy}
                onClick={() => void handleSaveStagedPlans()}
                className="h-9 px-4 rounded bg-[#2B2E33] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {uploadBusy
                    ? 'Saving…'
                    : `Save all ${stagedPlans.length} floor plan${stagedPlans.length > 1 ? 's' : ''}`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Existing Levels & Interactive Room Zone Mapper */}
      <div className="grid grid-cols-1 xl:grid-cols-[280px_1fr_300px] gap-4">
        {/* Left: Levels list */}
        <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-3 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-neutral-500">
            <Layers className="w-3.5 h-3.5 text-[#CF641F]" />
            <span>Project Floors ({levels.length})</span>
          </div>

          {levels.length === 0 ? (
            <p className="text-xs text-neutral-500 py-4 text-center">
              No floors added yet. Upload floor plans above.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto">
              {levels.map((lvl) => {
                const bName =
                  buildings.find((b) => b.id === lvl.parentId)?.name || 'Building';
                const roomCount = projectLocations.filter(
                  (a) => a.type === 'area' && a.parentId === lvl.id
                ).length;
                const active = activeLevel?.id === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => {
                      setSelectedLevelId(lvl.id);
                      setSelectedRoomId(null);
                      setDrawMode(false);
                    }}
                    className={`w-full text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#CF641F] bg-[#CF641F]/10'
                        : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                    }`}
                  >
                    <div className="text-[10px] font-semibold uppercase text-neutral-500 flex items-center gap-1">
                      <Building2 className="w-3 h-3" />
                      <span className="truncate">{bName}</span>
                    </div>
                    <div className="text-xs font-bold text-[#2B2E33] dark:text-white mt-0.5">
                      {lvl.name}
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-[10px] font-semibold">
                      <span
                        className={
                          lvl.floorPlanUrl ? 'text-[#2E7D32]' : 'text-[#B86A00]'
                        }
                      >
                        {lvl.floorPlanUrl ? 'Drawing attached' : 'No drawing'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-neutral-500">{roomCount} rooms</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Center: Floor Plan Canvas with Clickable Room Zones */}
        <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-3">
          {!activeLevel ? (
            <div className="py-16 text-center text-sm text-neutral-500">
              Select a floor on the left to attach a drawing or map clickable rooms.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#2B2E33] dark:text-white">
                    {activeLevel.name}
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Draw boxes over classrooms/rooms so inspectors can tap them directly to auto-fill snags.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="h-9 px-3 rounded border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-[#CF641F]" />
                    <span>{activeLevel.floorPlanUrl ? 'Replace drawing' : 'Attach drawing'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        void handleReplaceLevelImage(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {activeLevel.floorPlanUrl && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDrawMode((v) => !v)}
                        className={`h-9 px-3 rounded text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                          drawMode
                            ? 'bg-[#CF641F] text-white'
                            : 'bg-[#2B2E33] text-white hover:bg-black'
                        }`}
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>{drawMode ? 'Drag on plan…' : 'Draw room zone'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          startNewRoomAtRect({ x: 38, y: 38, w: 22, h: 18 })
                        }
                        className="h-9 px-3 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add room</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {activeLevel.floorPlanUrl ? (
                <div className="w-full flex justify-center items-center rounded-lg overflow-hidden border border-neutral-300 dark:border-neutral-700 bg-white">
                  <div
                    ref={canvasRef}
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerUp={handleCanvasPointerUp}
                    className={`relative inline-block max-w-full overflow-hidden select-none ${
                      drawMode ? 'cursor-crosshair touch-none' : 'cursor-default'
                    }`}
                  >
                    <img
                      src={activeLevel.floorPlanUrl}
                      alt={activeLevel.name}
                      draggable={false}
                      className="block max-h-[580px] w-auto max-w-full h-auto bg-white"
                    />

                  {/* Mapped Room Zones */}
                  {levelRooms.map((room) => {
                    const zone = parseFloorPlanZone(room);
                    if (!zone) return null;
                    const isSelected = selectedRoomId === room.id;
                    const displayRect = isSelected ? roomRect : zone;
                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openRoomForEdit(room);
                        }}
                        style={{
                          left: `${displayRect.x}%`,
                          top: `${displayRect.y}%`,
                          width: `${displayRect.w}%`,
                          height: `${displayRect.h}%`,
                        }}
                        className={`absolute rounded border-2 flex flex-col items-center justify-center p-1 text-center transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#CF641F] bg-[#CF641F]/30 text-[#2B2E33] shadow-lg'
                            : 'border-[#2B2E33]/80 bg-[#CF641F]/15 hover:bg-[#CF641F]/28 text-[#2B2E33]'
                        }`}
                      >
                        <span className="px-1.5 py-0.5 rounded bg-white/95 text-[10px] font-bold leading-tight shadow-sm max-w-full truncate">
                          {room.name}
                        </span>
                        {zone.grid && (
                          <span className="mt-0.5 px-1 rounded bg-[#2B2E33]/85 text-white text-[9px] font-mono">
                            {zone.grid}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {/* Active drag preview */}
                  {drawRect && (
                    <div
                      style={{
                        left: `${drawRect.x}%`,
                        top: `${drawRect.y}%`,
                        width: `${drawRect.w}%`,
                        height: `${drawRect.h}%`,
                      }}
                      className="absolute border-2 border-dashed border-[#CF641F] bg-[#CF641F]/25 pointer-events-none"
                    />
                  )}

                  {/* Unsaved new room preview */}
                  {selectedRoomId === '__new__' && (
                    <div
                      style={{
                        left: `${roomRect.x}%`,
                        top: `${roomRect.y}%`,
                        width: `${roomRect.w}%`,
                        height: `${roomRect.h}%`,
                      }}
                      className="absolute border-2 border-[#CF641F] bg-[#CF641F]/30 flex items-center justify-center pointer-events-none"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-white text-[10px] font-bold text-[#CF641F]">
                        {roomName || 'New Room'}
                      </span>
                    </div>
                  )}
                  </div>
                </div>
              ) : (
                <div className="py-16 border-2 border-dashed border-neutral-300 dark:border-neutral-700 rounded-lg text-center space-y-2">
                  <p className="text-xs text-neutral-500">
                    No floor plan drawing attached to this level yet.
                  </p>
                  <label className="inline-flex h-9 px-4 rounded bg-[#CF641F] text-white text-xs font-bold items-center gap-1.5 cursor-pointer">
                    <ImagePlus className="w-4 h-4" />
                    <span>Upload drawing</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        void handleReplaceLevelImage(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              )}

              {/* Quick batch room text adder */}
              <div className="flex flex-wrap gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                <input
                  type="text"
                  value={quickRoomsText}
                  onChange={(e) => setQuickRoomsText(e.target.value)}
                  placeholder="Quick add rooms (comma-separated: Class 101, Class 102, Corridor)"
                  className="flex-1 min-w-[220px] h-9 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                />
                <button
                  type="button"
                  disabled={roomSaving || !quickRoomsText.trim()}
                  onClick={() => void handleQuickAddRooms()}
                  className="h-9 px-3 rounded bg-[#2B2E33] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Add rooms
                </button>
              </div>
            </>
          )}
        </div>

        {/* Right: Selected Room Zone Editor */}
        <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-neutral-500">
            <MapPin className="w-3.5 h-3.5 text-[#CF641F]" />
            <span>Room / Zone Details</span>
          </div>

          {!selectedRoomId ? (
            <div className="space-y-3">
              <p className="text-xs text-neutral-500">
                Click any room box on the drawing or select one below to edit its auto-fill snag defaults.
              </p>
              <div className="space-y-1 max-h-[340px] overflow-y-auto">
                {levelRooms.map((room) => {
                  const z = parseFloorPlanZone(room);
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => openRoomForEdit(room)}
                      className="w-full text-left px-2.5 py-2 rounded border border-neutral-200 dark:border-neutral-700 hover:border-[#CF641F] text-xs flex items-center justify-between cursor-pointer"
                    >
                      <span className="font-semibold truncate">{room.name}</span>
                      <span className="text-[10px] font-mono text-neutral-500">
                        {z?.grid || (z ? 'Mapped' : 'No box')}
                      </span>
                    </button>
                  );
                })}
                {levelRooms.length === 0 && (
                  <p className="text-xs text-neutral-400 italic py-2">
                    No rooms mapped on this floor yet.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveRoom} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Room / Classroom Name *
                </label>
                <input
                  type="text"
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="e.g. Classroom G-04"
                  className="w-full h-9 px-2.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Structural Grid Ref (auto-fills)
                </label>
                <input
                  type="text"
                  value={roomGrid}
                  onChange={(e) => setRoomGrid(e.target.value)}
                  placeholder="e.g. C-04"
                  className="w-full h-9 px-2.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Default Discipline
                  </label>
                  <select
                    value={roomDiscipline}
                    onChange={(e) => setRoomDiscipline(e.target.value as '' | DisciplineType)}
                    className="w-full h-9 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                  >
                    <option value="">Any</option>
                    <option value="civil">Civil</option>
                    <option value="mep">MEP</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Default Trade
                  </label>
                  <select
                    value={addingTrade ? '__add__' : roomTradeCode}
                    onChange={(e) => {
                      if (e.target.value === '__add__') {
                        setAddingTrade(true);
                      } else {
                        setAddingTrade(false);
                        setRoomTradeCode(e.target.value);
                      }
                    }}
                    className="w-full h-9 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                  >
                    <option value="">Any</option>
                    {filteredTrades.map((t) => (
                      <option key={t.id} value={t.code}>
                        {t.code}
                      </option>
                    ))}
                    {onCreateTrade && (
                      <option value="__add__">+ Add new trade...</option>
                    )}
                  </select>
                </div>
              </div>

              {addingTrade && onCreateTrade && (
                <div className="p-2 rounded border border-[#CF641F]/50 bg-[#CF641F]/5 space-y-2">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newTradeCode}
                      onChange={(e) => setNewTradeCode(e.target.value.toUpperCase())}
                      placeholder="Code"
                      maxLength={8}
                      className="w-20 h-8 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-mono uppercase"
                    />
                    <input
                      type="text"
                      value={newTradeName}
                      onChange={(e) => setNewTradeName(e.target.value)}
                      placeholder="Trade name"
                      className="flex-1 min-w-0 h-8 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAddingTrade(false);
                        setNewTradeCode('');
                        setNewTradeName('');
                      }}
                      className="h-7 px-2 rounded border border-neutral-300 dark:border-neutral-700 text-[11px] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!newTradeName.trim() || roomSaving}
                      onClick={async () => {
                        const cleanName = newTradeName.trim();
                        const code = (newTradeCode.trim() || cleanName.slice(0, 3))
                          .toUpperCase()
                          .replace(/[^A-Z0-9_-]/g, '')
                          .slice(0, 8);
                        if (!cleanName || !code) return;
                        setRoomSaving(true);
                        try {
                          const created = await onCreateTrade({
                            projectId,
                            discipline: roomDiscipline || 'civil',
                            code,
                            name: cleanName,
                          });
                          setRoomTradeCode(created.code);
                          setAddingTrade(false);
                          setNewTradeCode('');
                          setNewTradeName('');
                        } catch (err: any) {
                          setErrorMessage(err?.message || 'Could not add trade.');
                        } finally {
                          setRoomSaving(false);
                        }
                      }}
                      className="h-7 px-2.5 rounded bg-[#CF641F] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Default Contractor
                </label>
                <select
                  value={roomOrgId}
                  onChange={(e) => setRoomOrgId(e.target.value)}
                  className="w-full h-9 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                >
                  <option value="">Project default</option>
                  {contractorOrgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Zone box fine-tuning sliders */}
              <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 grid grid-cols-2 gap-2 text-[10px]">
                <label className="space-y-0.5">
                  <span className="font-semibold text-neutral-500">X ({Math.round(roomRect.x)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={92}
                    value={roomRect.x}
                    onChange={(e) =>
                      setRoomRect((r) => ({ ...r, x: Number(e.target.value) }))
                    }
                    className="w-full accent-[#CF641F]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="font-semibold text-neutral-500">Y ({Math.round(roomRect.y)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={92}
                    value={roomRect.y}
                    onChange={(e) =>
                      setRoomRect((r) => ({ ...r, y: Number(e.target.value) }))
                    }
                    className="w-full accent-[#CF641F]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="font-semibold text-neutral-500">Width ({Math.round(roomRect.w)}%)</span>
                  <input
                    type="range"
                    min={6}
                    max={80}
                    value={roomRect.w}
                    onChange={(e) =>
                      setRoomRect((r) => ({ ...r, w: Number(e.target.value) }))
                    }
                    className="w-full accent-[#CF641F]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="font-semibold text-neutral-500">Height ({Math.round(roomRect.h)}%)</span>
                  <input
                    type="range"
                    min={6}
                    max={80}
                    value={roomRect.h}
                    onChange={(e) =>
                      setRoomRect((r) => ({ ...r, h: Number(e.target.value) }))
                    }
                    className="w-full accent-[#CF641F]"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={roomSaving}
                  className="flex-1 h-9 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {roomSaving ? 'Saving…' : 'Save room'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteRoom()}
                  className="h-9 px-3 rounded border border-red-300 text-[#B3261E] hover:bg-red-50 text-xs font-semibold cursor-pointer"
                  title="Delete room"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRoomId(null)}
                  className="h-9 px-2.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
