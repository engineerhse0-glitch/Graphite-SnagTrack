import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Compass,
  FolderTree,
  Layers,
  MapPin,
  Plus,
  Settings2,
  XCircle,
} from 'lucide-react';
import {
  type SnagRecord,
  type SnagPhoto,
  type LocationNode,
  type Organisation,
  type InitialSnagLocationPin,
  formatDateGB,
  isSnagOverdue,
  getStatusLabel,
} from '../types.ts';
import { GENERATED_IMAGES } from '../db/seedData.ts';
import {
  computeGridRefFromPin,
  DEFAULT_FLOOR_PLAN_ZONES,
  inferZoneMetaFromAreaName,
  parseFloorPlanZone,
  resolveContractorForDiscipline,
} from '../lib/floorPlanUtils.ts';

interface VerificationQueueProps {
  snags: SnagRecord[];
  photos: SnagPhoto[];
  locations: LocationNode[];
  organisations: Organisation[];
  onOpenSnag: (snag: SnagRecord) => void;
}

export const VerificationQueueModule: React.FC<VerificationQueueProps> = ({
  snags,
  photos,
  locations,
  organisations,
  onOpenSnag,
}) => {
  const locMap = useMemo(() => new Map(locations.map((l) => [l.id, l.name])), [locations]);
  const orgMap = useMemo(() => new Map(organisations.map((o) => [o.id, o.name])), [organisations]);

  const awaitingSnags = useMemo(
    () => snags.filter((s) => !s.voided && s.status === 'rectified'),
    [snags]
  );

  // Group hierarchically by Building > Level > Area for efficient site walk
  const groupedTree = useMemo(() => {
    const tree = new Map<
      string,
      Map<string, Map<string, SnagRecord[]>>
    >();

    for (const s of awaitingSnags) {
      const bName = s.buildingId ? locMap.get(s.buildingId) || 'Unassigned Building' : 'General Building';
      const lName = s.levelId ? locMap.get(s.levelId) || 'Unassigned Level' : 'General Level';
      const aName = s.area || 'General Area';

      if (!tree.has(bName)) tree.set(bName, new Map());
      const lMap = tree.get(bName)!;
      if (!lMap.has(lName)) lMap.set(lName, new Map());
      const aMap = lMap.get(lName)!;
      if (!aMap.has(aName)) aMap.set(aName, []);
      aMap.get(aName)!.push(s);
    }
    return tree;
  }, [awaitingSnags, locMap]);

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-[#2B2E33] dark:text-white">
          Verify queue
        </h1>
      </div>

      {awaitingSnags.length === 0 ? (
        <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-8 text-center text-sm text-neutral-500">
          No snags waiting for verification
        </div>
      ) : (
        Array.from(groupedTree.entries()).map(([bldgName, levelMap]) => (
          <div
            key={bldgName}
            className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden"
          >
            <div className="bg-[#2B2E33] text-white px-5 py-3 font-heading text-sm font-bold tracking-wide flex items-center justify-between">
              <span>{bldgName}</span>
              <span className="text-xs text-neutral-300 font-sans">
                {Array.from(levelMap.values()).reduce(
                  (acc, aMap) =>
                    acc + Array.from(aMap.values()).reduce((sum, list) => sum + list.length, 0),
                  0
                )}{' '}
                items ready
              </span>
            </div>

            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {Array.from(levelMap.entries()).map(([lvlName, areaMap]) => (
                <div key={lvlName} className="p-4 space-y-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#CF641F] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" />
                    <span>{lvlName}</span>
                  </div>

                  <div className="space-y-3 pl-2 sm:pl-4">
                    {Array.from(areaMap.entries()).map(([areaName, areaSnags]) => (
                      <div
                        key={areaName}
                        className="border border-neutral-200 dark:border-neutral-800 rounded-md overflow-hidden"
                      >
                        <div className="bg-[#F4F3F1] dark:bg-[#181A1D] px-4 py-2 text-xs font-semibold text-[#2B2E33] dark:text-neutral-200 flex items-center justify-between">
                          <span>
                            Area: {areaName} ({areaSnags.length})
                          </span>
                        </div>

                        <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                          {areaSnags.map((s) => {
                            const beforePhoto = photos.find(
                              (p) => p.snagId === s.id && p.stage === 'before'
                            );
                            const afterPhoto = photos.find(
                              (p) => p.snagId === s.id && p.stage === 'after'
                            );
                            return (
                              <div
                                key={s.id}
                                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/30"
                              >
                                <div className="space-y-1.5 flex-1">
                                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                                    <span className="font-mono text-sm font-bold text-[#2B2E33] dark:text-white">
                                      {s.no}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={
                                        s.category === 'A'
                                          ? 'text-[#B3261E] font-bold'
                                          : s.category === 'B'
                                          ? 'text-[#CF641F] font-bold'
                                          : 'text-[#7E848B]'
                                      }
                                    >
                                      Cat. {s.category}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>{s.tradeCode}</span>
                                    {s.grid && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono">Grid {s.grid}</span>
                                      </>
                                    )}
                                    <span aria-hidden="true">·</span>
                                    <span className="text-neutral-500">
                                      {s.actionByOrgId ? orgMap.get(s.actionByOrgId) : ''}
                                    </span>
                                  </div>
                                  <p className="text-sm text-[#2B2E33] dark:text-neutral-200">
                                    {s.description}
                                  </p>
                                  <p className="text-xs text-[#2E7D32] font-medium">
                                    Contractor Action: {s.actionTaken}
                                  </p>
                                </div>

                                {/* Side-by-side mini thumbnails */}
                                <div className="flex items-center gap-2 shrink-0">
                                  {beforePhoto && (
                                    <div className="w-20 h-14 rounded overflow-hidden border border-neutral-300 relative">
                                      <img
                                        src={beforePhoto.storagePath}
                                        alt="Before"
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                      <span className="absolute bottom-0 inset-x-0 bg-[#B3261E] text-white text-[9px] font-bold text-center">
                                        BEFORE
                                      </span>
                                    </div>
                                  )}
                                  {afterPhoto && (
                                    <div className="w-20 h-14 rounded overflow-hidden border border-neutral-300 relative">
                                      <img
                                        src={afterPhoto.storagePath}
                                        alt="After"
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                      <span className="absolute bottom-0 inset-x-0 bg-[#2E7D32] text-white text-[9px] font-bold text-center">
                                        AFTER
                                      </span>
                                    </div>
                                  )}
                                </div>

                                {/* Inspect Action (Close / Reject available inside inspection drawer) */}
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onOpenSnag(s)}
                                    className="min-h-[44px] px-4 py-2 rounded-md bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <span>Inspect</span>
                                    <ChevronRight className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
};

interface FloorPlanPinViewerProps {
  projectId: string;
  locations: LocationNode[];
  snags: SnagRecord[];
  organisations?: Organisation[];
  mainContractorOrgId?: string | null;
  canManagePlans?: boolean;
  onOpenManagePlans?: () => void;
  onOpenSnag: (snag: SnagRecord) => void;
  onRaiseSnagAtPin: (pin: InitialSnagLocationPin) => void;
}

export const FloorPlanPinViewer: React.FC<FloorPlanPinViewerProps> = ({
  projectId,
  locations,
  snags,
  organisations = [],
  mainContractorOrgId = null,
  canManagePlans,
  onOpenManagePlans,
  onOpenSnag,
  onRaiseSnagAtPin,
}) => {
  const buildings = useMemo(
    () => locations.filter((l) => l.projectId === projectId && l.type === 'building'),
    [locations, projectId]
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    buildings[0]?.id || ''
  );

  useEffect(() => {
    if (buildings.length > 0 && !buildings.some((b) => b.id === selectedBuildingId)) {
      setSelectedBuildingId(buildings[0].id);
    } else if (buildings.length === 0) {
      setSelectedBuildingId('');
    }
  }, [buildings, selectedBuildingId, projectId]);

  const levels = useMemo(
    () =>
      locations.filter(
        (l) =>
          l.projectId === projectId &&
          l.type === 'level' &&
          (!selectedBuildingId || l.parentId === selectedBuildingId)
      ),
    [locations, projectId, selectedBuildingId]
  );

  const [selectedLevelId, setSelectedLevelId] = useState<string>(levels[0]?.id || '');

  useEffect(() => {
    if (levels.length > 0 && !levels.some((l) => l.id === selectedLevelId)) {
      setSelectedLevelId(levels[0].id);
    } else if (levels.length === 0) {
      setSelectedLevelId('');
    }
  }, [levels, selectedLevelId, projectId]);

  const activeLevel =
    levels.find((l) => l.id === selectedLevelId) || levels[0] || null;

  const levelRooms = useMemo(
    () =>
      activeLevel
        ? locations.filter(
            (l) =>
              l.projectId === projectId &&
              l.type === 'area' &&
              l.parentId === activeLevel.id
          )
        : [],
    [locations, projectId, activeLevel]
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

  const isUsingDefaultPlan =
    !activeLevel?.floorPlanUrl || activeLevel.floorPlanUrl === GENERATED_IMAGES.floorPlan;

  const hasCustomZones = useMemo(
    () => levelRooms.some((room) => !!parseFloorPlanZone(room)),
    [levelRooms]
  );

  const visiblePresetZones = useMemo(
    () => (isUsingDefaultPlan && !hasCustomZones ? DEFAULT_FLOOR_PLAN_ZONES : []),
    [isUsingDefaultPlan, hasCustomZones]
  );

  const triggerRoomSnag = (room: LocationNode, customPinX?: number, customPinY?: number) => {
    if (!activeLevel) return;
    const zone = parseFloorPlanZone(room);
    const inferred = inferZoneMetaFromAreaName(room.name);
    const nextDiscipline = zone?.discipline || inferred.discipline;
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
    onRaiseSnagAtPin({
      buildingId: selectedBuildingId || activeLevel.parentId || buildings[0]?.id || '',
      levelId: activeLevel.id,
      area: room.name,
      grid: zone?.grid || inferred.grid || computeGridRefFromPin(pinX, pinY),
      discipline: nextDiscipline,
      tradeCode: zone?.tradeCode || inferred.tradeCode,
      actionByOrgId:
        zone?.actionByOrgId ||
        resolveContractorForDiscipline(organisations, nextDiscipline, mainContractorOrgId),
      pinX,
      pinY,
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#2B2E33] dark:text-white">
            Floor plan
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Tap any room or classroom below to log a snag with all location fields auto-filled.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedBuildingId}
            onChange={(e) => {
              const newB = e.target.value;
              setSelectedBuildingId(newB);
              const firstLvl = locations.find(
                (l) => l.projectId === projectId && l.type === 'level' && l.parentId === newB
              );
              if (firstLvl) setSelectedLevelId(firstLvl.id);
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-semibold"
          >
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={activeLevel?.id || ''}
            onChange={(e) => setSelectedLevelId(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-semibold"
          >
            {levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>

          {canManagePlans && onOpenManagePlans && (
            <button
              type="button"
              onClick={onOpenManagePlans}
              className="min-h-[40px] px-3 py-1.5 rounded-md bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Manage plans</span>
            </button>
          )}
        </div>
      </div>

      {/* Room / Classroom quick-tap chips */}
      {levelRooms.length > 0 && (
        <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-neutral-500 mr-1 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-[#CF641F]" />
            <span>Quick tap room:</span>
          </span>
          {levelRooms.map((room) => {
            const z = parseFloorPlanZone(room);
            const openCount = openSnagCountByRoom.get(room.name.trim().toLowerCase()) || 0;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => triggerRoomSnag(room)}
                className="px-3 py-1.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-[#F4F3F1] dark:bg-[#181A1D] hover:border-[#CF641F] hover:bg-[#CF641F]/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>{room.name}</span>
                {z?.grid && (
                  <span className="text-[10px] font-mono text-neutral-500">
                    ({z.grid})
                  </span>
                )}
                {openCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#B86A00] text-white text-[10px] font-mono font-bold">
                    {openCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive Floor Plan Canvas */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4">
        <div className="w-full flex justify-center items-center rounded-lg overflow-hidden border border-neutral-300 dark:border-neutral-700 bg-white">
          <div
            onClick={(e) => {
              if (!activeLevel) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const pinX = Math.round(((e.clientX - rect.left) / rect.width) * 100);
              const pinY = Math.round(((e.clientY - rect.top) / rect.height) * 100);
              // Hit-test mapped room zones first in case click landed on a child edge or label
              const matchedRoom = levelRooms.find((room) => {
                const z = parseFloorPlanZone(room);
                if (!z) return false;
                return pinX >= z.x && pinX <= z.x + z.w && pinY >= z.y && pinY <= z.y + z.h;
              });
              if (matchedRoom) {
                triggerRoomSnag(matchedRoom, pinX, pinY);
                return;
              }
              const matchedPreset = visiblePresetZones.find(
                (z) => pinX >= z.x && pinX <= z.x + z.w && pinY >= z.y && pinY <= z.y + z.h
              );
              if (matchedPreset) {
                onRaiseSnagAtPin({
                  buildingId: selectedBuildingId || activeLevel.parentId || buildings[0]?.id || '',
                  levelId: activeLevel.id,
                  area: matchedPreset.name,
                  grid: matchedPreset.grid || computeGridRefFromPin(pinX, pinY),
                  discipline: matchedPreset.discipline,
                  tradeCode: matchedPreset.tradeCode,
                  actionByOrgId: resolveContractorForDiscipline(
                    organisations,
                    matchedPreset.discipline,
                    mainContractorOrgId
                  ),
                  pinX,
                  pinY,
                });
                return;
              }
              onRaiseSnagAtPin({
                buildingId: selectedBuildingId || activeLevel.parentId || buildings[0]?.id || '',
                levelId: activeLevel.id,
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
              alt="Level CAD Floor Plan"
              referrerPolicy="no-referrer"
              className="block max-h-[640px] w-auto max-w-full h-auto bg-white"
            />

          {/* Clickable Room / Classroom Zones */}
          {levelRooms.map((room) => {
            const zone = parseFloorPlanZone(room);
            if (!zone) return null;
            const openCount = openSnagCountByRoom.get(room.name.trim().toLowerCase()) || 0;
            return (
              <button
                key={room.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = e.currentTarget.parentElement!.getBoundingClientRect();
                  const pinX = Math.round(((e.clientX - rect.left) / rect.width) * 100);
                  const pinY = Math.round(((e.clientY - rect.top) / rect.height) * 100);
                  triggerRoomSnag(room, pinX, pinY);
                }}
                style={{
                  left: `${zone.x}%`,
                  top: `${zone.y}%`,
                  width: `${zone.w}%`,
                  height: `${zone.h}%`,
                }}
                className="absolute rounded border-2 border-[#CF641F]/80 bg-[#CF641F]/12 hover:bg-[#CF641F]/28 hover:border-[#CF641F] flex flex-col items-center justify-center p-1 text-center transition-colors cursor-pointer group"
                title={`Click to log snag in ${room.name}${zone.grid ? ` (Grid ${zone.grid})` : ''}`}
              >
                <span className="px-1.5 py-0.5 rounded bg-white/95 text-[#2B2E33] text-[10px] font-bold shadow-sm max-w-full truncate group-hover:bg-[#CF641F] group-hover:text-white transition-colors">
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
            const isMep = zone.discipline === 'mep';
            return (
              <button
                key={zone.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!activeLevel) return;
                  const rect = e.currentTarget.parentElement!.getBoundingClientRect();
                  const pinX = Math.max(
                    0,
                    Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100))
                  );
                  const pinY = Math.max(
                    0,
                    Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100))
                  );
                  onRaiseSnagAtPin({
                    buildingId:
                      selectedBuildingId || activeLevel.parentId || buildings[0]?.id || '',
                    levelId: activeLevel.id,
                    area: zone.name,
                    grid: zone.grid,
                    discipline: zone.discipline,
                    tradeCode: zone.tradeCode,
                    actionByOrgId: resolveContractorForDiscipline(
                      organisations,
                      zone.discipline,
                      mainContractorOrgId
                    ),
                    pinX,
                    pinY,
                  });
                }}
                style={{
                  left: `${zone.x}%`,
                  top: `${zone.y}%`,
                  width: `${zone.w}%`,
                  height: `${zone.h}%`,
                }}
                className={`absolute rounded border transition-colors cursor-pointer ${
                  isMep
                    ? 'border-[#2F5E9E]/45 bg-[#2F5E9E]/8 hover:bg-[#2F5E9E]/22 hover:border-[#2F5E9E]'
                    : 'border-[#CF641F]/40 bg-[#CF641F]/6 hover:bg-[#CF641F]/20 hover:border-[#CF641F]'
                }`}
                title={`Click to log ${zone.discipline.toUpperCase()} (${zone.tradeCode}) snag in ${zone.name} · Grid ${zone.grid}`}
              >
                <span className="sr-only">{zone.name}</span>
              </button>
            );
          })}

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
                  onOpenSnag(s);
                }}
                style={{ left: `${s.pinX}%`, top: `${s.pinY}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-1 rounded shadow-lg border-2 border-white ${bgColor} text-white text-[11px] font-mono font-bold hover:scale-110 transition-transform cursor-pointer z-10`}
                title={`${s.no} · Cat. ${s.category} · ${s.description}`}
              >
                {s.no} ({s.category})
              </button>
            );
          })}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between text-xs text-neutral-500 gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span>Zones:</span>
            <span className="text-[#CF641F] font-semibold">Civil</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#2F5E9E] font-semibold">MEP</span>
            <span aria-hidden="true">|</span>
            <span>Pins:</span>
            <span className="text-[#B86A00] font-semibold">Open (O)</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#2F5E9E] font-semibold">Awaiting Verification</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#B3261E] font-semibold">Reopened (R)</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#2E7D32] font-semibold">Closed (C)</span>
          </div>
          <span>Click any room to auto-fill area, grid, discipline, trade &amp; contractor</span>
        </div>
      </div>
    </div>
  );
};
