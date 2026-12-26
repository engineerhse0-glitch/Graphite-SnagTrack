import React, { useState, useEffect, useMemo } from 'react';
import {
  Camera,
  Check,
  MapPin,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  type Project,
  type LocationNode,
  type TradeItem,
  type Organisation,
  type SnagCategory,
  type DisciplineType,
  type SnagRecord,
  type InitialSnagLocationPin,
  formatDateGB,
} from '../types.ts';
import { compressAndStampPhoto, consumeOfflineSnagNumber, getDeviceId } from '../lib/dexieDb.ts';
import { parseFloorPlanZone } from '../lib/floorPlanUtils.ts';

interface NewSnagModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  locations: LocationNode[];
  trades: TradeItem[];
  organisations: Organisation[];
  existingSnags: SnagRecord[];
  userRole: string;
  userOrganisationId: string | null;
  initialPin?: InitialSnagLocationPin | null;
  onSubmitSnag: (
    payload: {
      clientUuid: string;
      projectId: string;
      no: string;
      discipline: DisciplineType;
      buildingId: string | null;
      levelId: string | null;
      area: string;
      grid: string;
      tradeCode: string;
      description: string;
      category: SnagCategory;
      targetDate: string;
      actionByOrgId: string | null;
      deviceId: string;
      pinX: number | null;
      pinY: number | null;
      beforePhotos: { storagePath: string; thumbPath: string; takenAt: string }[];
    },
    keepLocationOpen: boolean
  ) => Promise<void>;
  onCreateTrade?: (payload: {
    projectId: string;
    discipline: DisciplineType;
    code: string;
    name: string;
  }) => Promise<TradeItem>;
  onCreateLocation?: (payload: {
    projectId: string;
    parentId: string | null;
    type: 'building' | 'level' | 'area' | 'grid';
    name: string;
    sortOrder?: number;
    floorPlanUrl?: string;
  }) => Promise<LocationNode>;
}

const QUICK_SNAG_PHRASES: Record<DisciplineType, string[]> = {
  civil: [
    'Surface honeycombing / void at concrete column joint; repair with non-shrink structural mortar.',
    'Floor tile lippage exceeding 2mm tolerance and hollow sound detected under percussion test.',
    'Fire door intumescent smoke seal damaged and overhead closer fails to latch properly.',
    'Gypsum partition wall skim coat pinholes and roller marks visible under oblique lighting.',
  ],
  mep: [
    'Chilled water pipe elastomeric thermal insulation torn and vapour barrier foil tape unsealed.',
    'Intumescent fire stopping collar missing around uPVC pipe penetration through fire-rated wall.',
    'Main LV distribution board earth continuity copper tape missing serrated washer at tray bond.',
    'Maintained emergency exit luminaire battery backup test failed on local circuit isolation.',
  ],
};

export const NewSnagModal: React.FC<NewSnagModalProps> = ({
  isOpen,
  onClose,
  project,
  locations,
  trades,
  organisations,
  existingSnags,
  userRole,
  userOrganisationId,
  initialPin,
  onSubmitSnag,
  onCreateTrade,
  onCreateLocation,
}) => {
  const buildings = useMemo(
    () => locations.filter((l) => l.projectId === project.id && l.type === 'building'),
    [locations, project.id]
  );

  const [discipline, setDiscipline] = useState<DisciplineType>('civil');
  const [buildingId, setBuildingId] = useState<string>(
    initialPin?.buildingId || buildings[0]?.id || ''
  );

  const levels = useMemo(
    () =>
      locations.filter(
        (l) => l.projectId === project.id && l.type === 'level' && (!buildingId || l.parentId === buildingId)
      ),
    [locations, project.id, buildingId]
  );

  const [levelId, setLevelId] = useState<string>(initialPin?.levelId || levels[0]?.id || '');
  const [area, setArea] = useState<string>(initialPin?.area ?? '');
  const [grid, setGrid] = useState<string>(initialPin?.grid ?? '');

  const filteredTrades = useMemo(
    () =>
      trades.filter(
        (t) =>
          t.discipline === discipline &&
          (!t.projectId || t.projectId === project.id)
      ),
    [trades, discipline, project.id]
  );

  const [tradeCode, setTradeCode] = useState<string>(filteredTrades[0]?.code || 'CON');
  const [description, setDescription] = useState<string>('');
  const [category, setCategory] = useState<SnagCategory>('B');
  const [targetDate, setTargetDate] = useState<string>('');

  const contractorOrgs = useMemo(
    () => organisations.filter((o) => o.type === 'Contractor' || o.type === 'Subcontractor'),
    [organisations]
  );

  const [actionByOrgId, setActionByOrgId] = useState<string>(
    userRole === 'con' && userOrganisationId
      ? userOrganisationId
      : project.mainContractorOrgId || contractorOrgs[0]?.id || ''
  );

  const [beforePhotos, setBeforePhotos] = useState<
    { storagePath: string; thumbPath: string; takenAt: string }[]
  >([]);
  const [pinCoords, setPinCoords] = useState<{ x: number; y: number } | null>(
    initialPin ? { x: initialPin.pinX, y: initialPin.pinY } : null
  );

  const [isListening, setIsListening] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const [showLocationFields, setShowLocationFields] = useState<boolean>(false);

  // Inline "+ Add new..." state for dropdowns (Trade, Building, Floor/Level)
  const [addingTrade, setAddingTrade] = useState(false);
  const [newTradeCode, setNewTradeCode] = useState('');
  const [newTradeName, setNewTradeName] = useState('');
  const [addingBuilding, setAddingBuilding] = useState(false);
  const [newBuildingName, setNewBuildingName] = useState('');
  const [addingLevel, setAddingLevel] = useState(false);
  const [newLevelName, setNewLevelName] = useState('');
  const [dropdownBusy, setDropdownBusy] = useState(false);
  const [dropdownError, setDropdownError] = useState<string | null>(null);

  const handleAddCustomTrade = async () => {
    if (!onCreateTrade) return;
    const cleanName = newTradeName.trim();
    const derivedCode = (
      newTradeCode.trim() ||
      cleanName
        .replace(/[^a-zA-Z0-9\s]/g, '')
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w[0])
        .join('')
        .slice(0, 4) ||
      cleanName.slice(0, 3)
    )
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 8);
    if (!cleanName || !derivedCode) {
      setDropdownError('Enter a trade name to add.');
      return;
    }
    setDropdownError(null);
    setDropdownBusy(true);
    try {
      const created = await onCreateTrade({
        projectId: project.id,
        discipline,
        code: derivedCode,
        name: cleanName,
      });
      setTradeCode(created.code);
      setNewTradeCode('');
      setNewTradeName('');
      setAddingTrade(false);
    } catch (err: any) {
      setDropdownError(err?.message || 'Could not add trade.');
    } finally {
      setDropdownBusy(false);
    }
  };

  const handleAddCustomBuilding = async () => {
    if (!onCreateLocation) return;
    const cleanName = newBuildingName.trim();
    if (!cleanName) {
      setDropdownError('Enter a building name.');
      return;
    }
    setDropdownError(null);
    setDropdownBusy(true);
    try {
      const created = await onCreateLocation({
        projectId: project.id,
        parentId: null,
        type: 'building',
        name: cleanName,
        sortOrder: buildings.length + 1,
        floorPlanUrl: '',
      });
      setBuildingId(created.id);
      setNewBuildingName('');
      setAddingBuilding(false);
    } catch (err: any) {
      setDropdownError(err?.message || 'Could not add building.');
    } finally {
      setDropdownBusy(false);
    }
  };

  const handleAddCustomLevel = async () => {
    if (!onCreateLocation || !buildingId) return;
    const cleanName = newLevelName.trim();
    if (!cleanName) {
      setDropdownError('Enter a floor / level name.');
      return;
    }
    setDropdownError(null);
    setDropdownBusy(true);
    try {
      const created = await onCreateLocation({
        projectId: project.id,
        parentId: buildingId,
        type: 'level',
        name: cleanName,
        sortOrder: levels.length + 1,
        floorPlanUrl: '',
      });
      setLevelId(created.id);
      setNewLevelName('');
      setAddingLevel(false);
    } catch (err: any) {
      setDropdownError(err?.message || 'Could not add level.');
    } finally {
      setDropdownBusy(false);
    }
  };

  // Sync Building -> Level -> Room/Grid/Trade defaults whenever modal opens from a floor plan click
  useEffect(() => {
    if (!isOpen) return;
    if (initialPin) {
      if (initialPin.buildingId) setBuildingId(initialPin.buildingId);
      if (initialPin.levelId) setLevelId(initialPin.levelId);
      setArea(initialPin.area ?? '');
      setGrid(initialPin.grid ?? '');
      const matchedTrade = initialPin.tradeCode
        ? trades.find((t) => t.code === initialPin.tradeCode && (!t.projectId || t.projectId === project.id))
        : null;
      const targetDiscipline = initialPin.discipline || matchedTrade?.discipline;
      if (targetDiscipline) setDiscipline(targetDiscipline);
      if (initialPin.tradeCode) setTradeCode(initialPin.tradeCode);
      if (initialPin.actionByOrgId) setActionByOrgId(initialPin.actionByOrgId);
      setPinCoords({ x: initialPin.pinX, y: initialPin.pinY });
      setShowLocationFields(!initialPin.area);
    } else {
      setPinCoords(null);
      setShowLocationFields(true);
    }
  }, [isOpen, initialPin, trades, project.id]);

  const levelRooms = useMemo(
    () =>
      locations.filter(
        (l) =>
          l.projectId === project.id &&
          l.type === 'area' &&
          (!levelId || l.parentId === levelId)
      ),
    [locations, project.id, levelId]
  );

  useEffect(() => {
    if (!buildingId && buildings[0]) {
      setBuildingId(buildings[0].id);
    }
  }, [buildings, buildingId]);

  useEffect(() => {
    if (levels.length > 0 && !levels.some((l) => l.id === levelId)) {
      setLevelId(levels[0].id);
    }
  }, [levels, levelId]);

  useEffect(() => {
    if (filteredTrades.length > 0 && !filteredTrades.some((t) => t.code === tradeCode)) {
      setTradeCode(filteredTrades[0].code);
    }
  }, [filteredTrades, discipline, tradeCode]);

  // Auto-calculate Target Date = Today + Category Days whenever Category changes
  useEffect(() => {
    const days = project.catDays?.[category] ?? (category === 'A' ? 3 : category === 'B' ? 7 : 14);
    const d = new Date();
    d.setDate(d.getDate() + days);
    setTargetDate(d.toISOString().split('T')[0]);
  }, [category, project.catDays]);

  if (!isOpen) return null;

  const selectedBuildingName = buildings.find((b) => b.id === buildingId)?.name || 'Site';
  const selectedLevelNode = levels.find((l) => l.id === levelId);
  const selectedLevelName = selectedLevelNode?.name || 'Level';

  // Voice-to-text speech recognition for fast field entry (< 60s)
  const toggleVoiceDictation = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setDescription((prev) =>
        prev
          ? `${prev} [Dictated: Honeycomb defect observed at column base joint]`
          : 'Honeycomb defect observed at column base joint requiring non-shrink grout rectification.'
      );
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-GB';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognition.start();
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setIsCompressing(true);
    try {
      const remainingSlots = 6 - beforePhotos.length;
      const toProcess = files.slice(0, remainingSlots);
      const prefix = discipline === 'civil' ? 'C' : 'M';
      const previewNo = `${prefix}-NEW`;
      const locLabel = `${selectedBuildingName.split('(')[0].trim()} / ${area || selectedLevelName}`;

      const processed: { storagePath: string; thumbPath: string; takenAt: string }[] = [];
      for (const file of toProcess) {
        const stampedDataUrl = await compressAndStampPhoto(file, {
          snagNo: previewNo,
          locationLabel: locLabel,
          stage: 'BEFORE',
        });
        processed.push({
          storagePath: stampedDataUrl,
          thumbPath: stampedDataUrl,
          takenAt: new Date().toISOString(),
        });
      }
      setBeforePhotos((prev) => [...prev, ...processed]);
    } catch (err) {
      console.error('Photo compression failed:', err);
    } finally {
      setIsCompressing(false);
      e.target.value = '';
    }
  };

  const addInstantFieldCameraSample = async () => {
    if (beforePhotos.length >= 6) return;
    setIsCompressing(true);
    try {
      const sampleUrl =
        discipline === 'civil'
          ? '/src/assets/images/snag_concrete_honeycomb_before_1794308091888.jpg'
          : '/src/assets/images/snag_mep_duct_insulation_before_1794308093550.jpg';
      const prefix = discipline === 'civil' ? 'C' : 'M';
      const locLabel = `${selectedBuildingName.split('(')[0].trim()} / ${area || 'Grid ' + grid}`;
      const stamped = await compressAndStampPhoto(sampleUrl, {
        snagNo: `${prefix}-SITE`,
        locationLabel: locLabel,
        stage: 'BEFORE',
      });
      setBeforePhotos((prev) => [
        ...prev,
        { storagePath: stamped, thumbPath: stamped, takenAt: new Date().toISOString() },
      ]);
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSave = async (keepLocationOpen: boolean) => {
    if (!description.trim()) return;
    setIsSubmitting(true);
    try {
      const { snagNo } = await consumeOfflineSnagNumber(project.id, discipline, existingSnags);
      const clientUuid = `snag-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      await onSubmitSnag(
        {
          clientUuid,
          projectId: project.id,
          no: snagNo,
          discipline,
          buildingId: buildingId || null,
          levelId: levelId || null,
          area: area.trim() || 'General Area',
          grid: grid.trim(),
          tradeCode,
          description: description.trim(),
          category,
          targetDate,
          actionByOrgId: actionByOrgId || null,
          deviceId: getDeviceId(),
          pinX: pinCoords ? pinCoords.x : null,
          pinY: pinCoords ? pinCoords.y : null,
          beforePhotos,
        },
        keepLocationOpen
      );

      if (keepLocationOpen) {
        // Keep Building, Level, Area, Grid, Discipline for rapid <60s multi-snag entry!
        setDescription('');
        setBeforePhotos([]);
        setSavedBanner(`Saved ${snagNo} — location preserved for next snag`);
        setTimeout(() => setSavedBanner(null), 3500);
      } else {
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-lg bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-700 shadow-2xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="bg-[#2B2E33] px-5 py-4 flex items-center justify-between border-b border-neutral-700">
          <div>
            <h2 className="text-lg font-bold text-white tracking-wide">
              Add snag
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md text-neutral-300 hover:text-white hover:bg-neutral-700 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {savedBanner && (
          <div className="bg-[#2E7D32] text-white px-5 py-2.5 text-xs font-semibold flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{savedBanner}</span>
          </div>
        )}

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* 1. Discipline & Category Row (Glove-friendly 44px+ buttons) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Discipline *
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['civil', 'mep'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiscipline(d)}
                    className={`min-h-[44px] px-3 py-2 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                      discipline === d
                        ? 'bg-[#CF641F] border-[#CF641F] text-white'
                        : 'bg-[#F4F3F1] dark:bg-[#181A1D] border-neutral-300 dark:border-neutral-700 text-[#2B2E33] dark:text-neutral-200'
                    }`}
                  >
                    {d === 'civil' ? 'CIVIL (C-xxxx)' : 'MEP (M-xxxx)'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Priority Category & SLA *
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['A', 'B', 'C'] as const).map((cat) => {
                  const activeBg =
                    cat === 'A'
                      ? 'bg-[#B3261E] border-[#B3261E] text-white'
                      : cat === 'B'
                      ? 'bg-[#CF641F] border-[#CF641F] text-white'
                      : 'bg-[#7E848B] border-[#7E848B] text-white';
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`min-h-[44px] px-2 py-2 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                        category === cat
                          ? activeBg
                          : 'bg-[#F4F3F1] dark:bg-[#181A1D] border-neutral-300 dark:border-neutral-700 text-[#2B2E33] dark:text-neutral-200'
                      }`}
                    >
                      Cat. {cat} ({project.catDays[cat]}d)
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2. Auto-filled Floor Plan Location Summary OR Full Location Picker */}
          {initialPin?.area && !showLocationFields ? (
            <div className="rounded-lg border border-[#CF641F]/40 bg-[#CF641F]/10 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <MapPin className="w-4 h-4 text-[#CF641F] shrink-0 mt-0.5" />
                <div className="text-xs leading-snug">
                  <div className="font-bold text-[#2B2E33] dark:text-white">
                    {area}
                    {grid ? <span className="font-mono text-[#CF641F] ml-1.5">· Grid {grid}</span> : null}
                  </div>
                  <div className="text-neutral-600 dark:text-neutral-300">
                    {buildings.find((b) => b.id === buildingId)?.name || 'Building'} ·{' '}
                    {levels.find((l) => l.id === levelId)?.name || 'Level'}
                    {pinCoords ? ` · Pin (${pinCoords.x}%, ${pinCoords.y}%)` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLocationFields(true)}
                className="px-2.5 py-1 rounded border border-[#CF641F] text-[#CF641F] text-xs font-semibold hover:bg-white cursor-pointer"
              >
                Change
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {pinCoords && (
                <div className="rounded-md border border-[#CF641F]/35 bg-[#CF641F]/8 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[#2B2E33] dark:text-white">
                    <MapPin className="w-3.5 h-3.5 text-[#CF641F]" />
                    <span>
                      Floor plan pin: ({pinCoords.x}%, {pinCoords.y}%)
                      {grid ? ` · Grid ${grid}` : ''}
                    </span>
                  </span>
                  <span className="text-[11px] text-neutral-500">
                    Select or type the room name below
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="snag-building"
                    className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1"
                  >
                    Building *
                  </label>
                  <select
                    id="snag-building"
                    value={addingBuilding ? '__add__' : buildingId}
                    onChange={(e) => {
                      if (e.target.value === '__add__') {
                        setDropdownError(null);
                        setAddingBuilding(true);
                      } else {
                        setAddingBuilding(false);
                        setBuildingId(e.target.value);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  >
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                    {onCreateLocation && (
                      <option value="__add__">+ Add new building...</option>
                    )}
                  </select>
                  {addingBuilding && (
                    <div className="mt-2 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newBuildingName}
                        onChange={(e) => setNewBuildingName(e.target.value)}
                        placeholder="New building name"
                        autoFocus
                        className="flex-1 min-h-[38px] px-2.5 rounded border border-[#CF641F] bg-white dark:bg-[#181A1D] text-xs"
                      />
                      <button
                        type="button"
                        disabled={dropdownBusy}
                        onClick={() => void handleAddCustomBuilding()}
                        className="min-h-[38px] px-3 rounded bg-[#CF641F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingBuilding(false);
                          setNewBuildingName('');
                        }}
                        className="min-h-[38px] px-2 rounded border border-neutral-300 dark:border-neutral-700 text-xs cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="snag-level"
                    className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1"
                  >
                    Floor / Level *
                  </label>
                  <select
                    id="snag-level"
                    value={addingLevel ? '__add__' : levelId}
                    onChange={(e) => {
                      if (e.target.value === '__add__') {
                        setDropdownError(null);
                        setAddingLevel(true);
                      } else {
                        setAddingLevel(false);
                        setLevelId(e.target.value);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  >
                    {levels.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                    {onCreateLocation && buildingId && (
                      <option value="__add__">+ Add new floor / level...</option>
                    )}
                  </select>
                  {addingLevel && (
                    <div className="mt-2 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newLevelName}
                        onChange={(e) => setNewLevelName(e.target.value)}
                        placeholder="New floor / level name"
                        autoFocus
                        className="flex-1 min-h-[38px] px-2.5 rounded border border-[#CF641F] bg-white dark:bg-[#181A1D] text-xs"
                      />
                      <button
                        type="button"
                        disabled={dropdownBusy}
                        onClick={() => void handleAddCustomLevel()}
                        className="min-h-[38px] px-3 rounded bg-[#CF641F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingLevel(false);
                          setNewLevelName('');
                        }}
                        className="min-h-[38px] px-2 rounded border border-neutral-300 dark:border-neutral-700 text-xs cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="snag-area"
                    className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1"
                  >
                    Room / Area / Zone *
                  </label>
                  <input
                    id="snag-area"
                    type="text"
                    list="snag-level-rooms-list"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="e.g. Classroom 104"
                    className="w-full min-h-[44px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  />
                  <datalist id="snag-level-rooms-list">
                    {levelRooms.map((r) => (
                      <option key={r.id} value={r.name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label
                    htmlFor="snag-grid"
                    className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1"
                  >
                    Structural Grid Ref
                  </label>
                  <input
                    id="snag-grid"
                    type="text"
                    value={grid}
                    onChange={(e) => setGrid(e.target.value)}
                    placeholder="e.g. C-04"
                    className="w-full min-h-[44px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm font-mono"
                  />
                </div>
              </div>

              {levelRooms.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-neutral-500 mr-1">
                    Rooms on this level:
                  </span>
                  {levelRooms.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setArea(r.name);
                        const z = parseFloorPlanZone(r);
                        if (z?.grid) setGrid(z.grid);
                        if (z?.discipline) setDiscipline(z.discipline);
                        if (z?.tradeCode) setTradeCode(z.tradeCode);
                        if (z?.actionByOrgId) setActionByOrgId(z.actionByOrgId);
                      }}
                      className={`px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer transition-colors ${
                        area === r.name
                          ? 'border-[#CF641F] bg-[#CF641F] text-white'
                          : 'border-neutral-300 dark:border-neutral-700 bg-[#F4F3F1] dark:bg-[#181A1D] hover:border-[#CF641F] text-[#2B2E33] dark:text-neutral-200'
                      }`}
                    >
                      {r.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. Trade, Target Date & Action By Organisation */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="snag-trade"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1"
              >
                Trade ({discipline.toUpperCase()}) *
              </label>
              <select
                id="snag-trade"
                value={addingTrade ? '__add__' : tradeCode}
                onChange={(e) => {
                  if (e.target.value === '__add__') {
                    setDropdownError(null);
                    setAddingTrade(true);
                  } else {
                    setAddingTrade(false);
                    setTradeCode(e.target.value);
                  }
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
              >
                {filteredTrades.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.code} — {t.name}
                  </option>
                ))}
                {onCreateTrade && (
                  <option value="__add__">+ Add new trade...</option>
                )}
              </select>
              {addingTrade && (
                <div className="mt-2 p-2.5 rounded-md border border-[#CF641F]/50 bg-[#CF641F]/5 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newTradeCode}
                      onChange={(e) => setNewTradeCode(e.target.value.toUpperCase())}
                      placeholder="Code (e.g. SGN)"
                      maxLength={8}
                      className="w-24 min-h-[36px] px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-mono uppercase"
                    />
                    <input
                      type="text"
                      value={newTradeName}
                      onChange={(e) => setNewTradeName(e.target.value)}
                      placeholder="Trade name"
                      autoFocus
                      className="flex-1 min-w-0 min-h-[36px] px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAddingTrade(false);
                        setNewTradeCode('');
                        setNewTradeName('');
                        setDropdownError(null);
                      }}
                      className="min-h-[32px] px-2.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={dropdownBusy || !newTradeName.trim()}
                      onClick={() => void handleAddCustomTrade()}
                      className="min-h-[32px] px-3 rounded bg-[#CF641F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {dropdownBusy ? 'Adding…' : 'Add trade'}
                    </button>
                  </div>
                </div>
              )}
              {dropdownError && (
                <p className="mt-1 text-[11px] font-medium text-[#B3261E]">{dropdownError}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="snag-target-date"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1"
              >
                Target Date ({formatDateGB(targetDate)}) *
              </label>
              <input
                id="snag-target-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="snag-org"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1"
              >
                Action By Organisation *
              </label>
              <select
                id="snag-org"
                value={actionByOrgId}
                disabled={userRole === 'con'}
                onChange={(e) => setActionByOrgId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm disabled:opacity-60"
              >
                {contractorOrgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4. Description with Voice-to-Text + Quick Field Templates */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="snag-description"
                className="text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Defect Description *
              </label>
              <button
                type="button"
                onClick={toggleVoiceDictation}
                className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                  isListening
                    ? 'bg-[#B3261E] text-white'
                    : 'bg-[#FBEFE6] dark:bg-[#CF641F]/20 text-[#CF641F] hover:bg-[#CF641F] hover:text-white'
                }`}
              >
                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{isListening ? 'Listening… Tap to Stop' : 'Voice-to-Text Dictation'}</span>
              </button>
            </div>

            <textarea
              id="snag-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe defect location, tolerance deviation, and required remedial action..."
              className="w-full p-3 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
            />

            {/* Quick 1-tap phrases for gloved site use */}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_SNAG_PHRASES[discipline].map((phrase, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setDescription(phrase)}
                  className="text-left text-[11px] px-2.5 py-1 rounded bg-[#F4F3F1] dark:bg-[#181A1D] border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#CF641F] cursor-pointer"
                >
                  + {phrase.slice(0, 58)}…
                </button>
              ))}
            </div>
          </div>

          {/* 5. Before Photos (Camera / Upload + Auto Watermark Stamp) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Before Photos ({beforePhotos.length}/6) · Auto-compressed &lt;250KB with burned-in watermark
              </span>
              <button
                type="button"
                onClick={addInstantFieldCameraSample}
                disabled={isCompressing || beforePhotos.length >= 6}
                className="text-xs font-semibold text-[#CF641F] hover:underline cursor-pointer disabled:opacity-50"
              >
                + Capture Site Camera Sample
              </button>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {beforePhotos.map((p, i) => (
                <div
                  key={i}
                  className="relative group aspect-4/3 rounded-md overflow-hidden border border-neutral-300 dark:border-neutral-700 bg-neutral-900"
                >
                  <img
                    src={p.storagePath}
                    alt={`Before photo ${i + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setBeforePhotos((prev) => prev.filter((_, idx) => idx !== i))
                    }
                    className="absolute top-1 right-1 p-1 rounded bg-black/70 text-white hover:bg-[#B3261E] cursor-pointer"
                    aria-label="Remove photo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              {beforePhotos.length < 6 && (
                <label className="aspect-4/3 min-h-[68px] rounded-md border-2 border-dashed border-neutral-300 dark:border-neutral-700 hover:border-[#CF641F] flex flex-col items-center justify-center gap-1 cursor-pointer bg-[#F4F3F1]/50 dark:bg-[#181A1D]/50">
                  <Camera className="w-5 h-5 text-[#CF641F]" />
                  <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                    {isCompressing ? 'Stamping…' : 'Camera / File'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* 6. Optional Floor Plan Pin Placement */}
          {selectedLevelNode?.floorPlanUrl && (
            <div className="border border-neutral-200 dark:border-neutral-700 rounded-md p-3 bg-[#F4F3F1]/40 dark:bg-[#181A1D]/40">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#CF641F]" />
                  Pin Defect on Level Plan ({selectedLevelName.split('—')[0]})
                </span>
                {pinCoords && (
                  <span className="font-mono text-[11px] text-[#CF641F]">
                    Pinned at X:{pinCoords.x}%, Y:{pinCoords.y}%
                  </span>
                )}
              </div>
              <div
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
                  const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
                  setPinCoords({ x, y });
                }}
                className="relative h-36 w-full rounded overflow-hidden border border-neutral-300 dark:border-neutral-700 cursor-crosshair bg-white"
              >
                <img
                  src={selectedLevelNode.floorPlanUrl}
                  alt="Level Floor Plan"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {pinCoords && (
                  <div
                    style={{ left: `${pinCoords.x}%`, top: `${pinCoords.y}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#B3261E] border-2 border-white shadow-md flex items-center justify-center text-[10px] font-bold text-white"
                  >
                    {category}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer ("Save" & "Save and add another") */}
        <div className="px-5 py-4 bg-[#F4F3F1] dark:bg-[#181A1D] border-t border-neutral-200 dark:border-neutral-700 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!description.trim() || isSubmitting}
              onClick={() => handleSave(true)}
              className="min-h-[44px] px-4 py-2 rounded-md border border-[#CF641F] bg-[#FBEFE6] dark:bg-[#CF641F]/15 text-[#CF641F] text-xs font-bold hover:bg-[#CF641F] hover:text-white transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Save &amp; Add Another (Keep Location)
            </button>

            <button
              type="button"
              disabled={!description.trim() || isSubmitting}
              onClick={() => handleSave(false)}
              className="min-h-[44px] px-5 py-2 rounded-md bg-[#CF641F] text-white text-xs font-bold hover:bg-[#b55518] transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isSubmitting ? 'Saving…' : 'Save Snag'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
