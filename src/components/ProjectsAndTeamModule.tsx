import React, { useMemo, useState } from 'react';
import {
  type Project,
  type Organisation,
  type Profile,
  type ProjectMember,
  type LocationNode,
  type RoleType,
  type SnagRecord,
  formatDateGB,
  getRoleLabel,
} from '../types.ts';

import { ImagePlus, Trash2 } from 'lucide-react';
import {
  compressFloorPlanImage,
  inferLevelNameFromFilename,
  parseRoomNamesList,
  serializeFloorPlanZone,
} from '../lib/floorPlanUtils.ts';

interface LevelDraft {
  id?: string;
  name: string;
  floorPlanUrl?: string;
  roomsInput: string;
}

interface BuildingDraft {
  id?: string;
  name: string;
  levels: LevelDraft[];
  newLevelInput: string;
}

export interface ProjectLevelPayload {
  id?: string;
  name: string;
  floorPlanUrl?: string;
  rooms?: { name: string; floorPlanUrl?: string }[];
}

export interface ProjectsModuleProps {
  projects: Project[];
  organisations: Organisation[];
  locations: LocationNode[];
  onOpenProject: (projectId: string) => void;
  onManageFloorPlans?: (projectId: string) => void;
  onCreateProject: (data: {
    contractNo: string;
    name: string;
    client: string;
    mainContractorOrgId: string | null;
    handoverDate: string;
    buildings: { name: string; levels: ProjectLevelPayload[] }[];
  }) => Promise<void>;
  onUpdateProject: (
    projectId: string,
    data: {
      contractNo?: string;
      name?: string;
      client?: string;
      mainContractorOrgId?: string | null;
      handoverDate?: string;
      status?: 'Active' | 'Closed';
      buildings?: { id?: string; name: string; levels: ProjectLevelPayload[] }[];
    }
  ) => Promise<void>;
}

export const ProjectsModule: React.FC<ProjectsModuleProps> = ({
  projects,
  organisations,
  locations,
  onOpenProject,
  onManageFloorPlans,
  onCreateProject,
  onUpdateProject,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'Closed'>('all');

  // Add / Edit project modal state
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projectNo, setProjectNo] = useState('');
  const [projectName, setProjectName] = useState('');
  const [client, setClient] = useState('');
  const [mainContractorId, setMainContractorId] = useState('');
  const [handoverDate, setHandoverDate] = useState('2026-12-31');
  const [buildings, setBuildings] = useState<BuildingDraft[]>([]);
  const [newBuildingName, setNewBuildingName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [processingPlans, setProcessingPlans] = useState(false);

  // Close confirmation state
  const [confirmCloseProject, setConfirmCloseProject] = useState<Project | null>(null);

  const contractorCompanies = useMemo(
    () =>
      organisations.filter(
        (o) => o.type === 'Contractor' || o.type === 'Subcontractor'
      ),
    [organisations]
  );

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const pStatus = p.status || (p.weeklyReportEnabled === false ? 'Closed' : 'Active');
      if (statusFilter !== 'all' && pStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        p.contractNo.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.client || '').toLowerCase().includes(q)
      );
    });
  }, [projects, search, statusFilter]);

  const openAddModal = () => {
    setModalMode('add');
    setEditingProjectId(null);
    setProjectNo('');
    setProjectName('');
    setClient('');
    setMainContractorId(contractorCompanies[0]?.id || '');
    setHandoverDate('2026-12-31');
    setBuildings([]);
    setNewBuildingName('');
    setFormError(null);
  };

  const openEditModal = (proj: Project) => {
    setModalMode('edit');
    setEditingProjectId(proj.id);
    setProjectNo(proj.contractNo);
    setProjectName(proj.name);
    setClient(proj.client || '');
    setMainContractorId(proj.mainContractorOrgId || '');
    setHandoverDate(proj.handoverDate || '2026-12-31');

    const projLocs = locations.filter((l) => l.projectId === proj.id);
    const projBuildings = projLocs.filter((l) => l.type === 'building');
    const draftBldgs: BuildingDraft[] = projBuildings.map((b) => ({
      id: b.id,
      name: b.name,
      levels: projLocs
        .filter((l) => l.type === 'level' && l.parentId === b.id)
        .map((l) => {
          const roomNames = projLocs
            .filter((a) => a.type === 'area' && a.parentId === l.id)
            .map((a) => a.name);
          return {
            id: l.id,
            name: l.name,
            floorPlanUrl: l.floorPlanUrl || '',
            roomsInput: roomNames.join(', '),
          };
        }),
      newLevelInput: '',
    }));
    setBuildings(draftBldgs);
    setNewBuildingName('');
    setFormError(null);
  };

  const handleAddBuildingToDraft = () => {
    const clean = newBuildingName.trim();
    if (!clean) return;
    setBuildings((prev) => [
      ...prev,
      { name: clean, levels: [], newLevelInput: '' },
    ]);
    setNewBuildingName('');
  };

  const handleRemoveBuildingFromDraft = (idx: number) => {
    setBuildings((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddLevelToBuilding = (bIdx: number) => {
    setBuildings((prev) =>
      prev.map((b, i) => {
        if (i !== bIdx) return b;
        const cleanLvl = b.newLevelInput.trim();
        if (!cleanLvl) return b;
        return {
          ...b,
          levels: [...b.levels, { name: cleanLvl, floorPlanUrl: '', roomsInput: '' }],
          newLevelInput: '',
        };
      })
    );
  };

  const handleRemoveLevelFromBuilding = (bIdx: number, lIdx: number) => {
    setBuildings((prev) =>
      prev.map((b, i) => {
        if (i !== bIdx) return b;
        return {
          ...b,
          levels: b.levels.filter((_, j) => j !== lIdx),
        };
      })
    );
  };

  const handleAttachImageToLevel = async (bIdx: number, lIdx: number, file?: File) => {
    if (!file) return;
    setFormError(null);
    setProcessingPlans(true);
    try {
      const compressed = await compressFloorPlanImage(file);
      setBuildings((prev) =>
        prev.map((b, i) =>
          i !== bIdx
            ? b
            : {
                ...b,
                levels: b.levels.map((l, j) =>
                  j === lIdx ? { ...l, floorPlanUrl: compressed } : l
                ),
              }
        )
      );
    } catch (err: any) {
      setFormError(err?.message || 'Could not attach floor plan image.');
    } finally {
      setProcessingPlans(false);
    }
  };

  const handleBulkUploadFloorPlans = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setFormError(null);
    setProcessingPlans(true);
    try {
      const uploaded: LevelDraft[] = [];
      for (const file of Array.from(files)) {
        const compressed = await compressFloorPlanImage(file);
        uploaded.push({
          name: inferLevelNameFromFilename(file.name),
          floorPlanUrl: compressed,
          roomsInput: '',
        });
      }
      setBuildings((prev) => {
        if (prev.length === 0) {
          const targetBldgName = newBuildingName.trim() || 'Main Building';
          return [{ name: targetBldgName, levels: uploaded, newLevelInput: '' }];
        }
        return prev.map((b, i) =>
          i === prev.length - 1 ? { ...b, levels: [...b.levels, ...uploaded] } : b
        );
      });
      if (newBuildingName.trim()) setNewBuildingName('');
    } catch (err: any) {
      setFormError(err?.message || 'Could not process floor plan images.');
    } finally {
      setProcessingPlans(false);
    }
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanNo = projectNo.trim();
    const cleanName = projectName.trim();
    if (!cleanNo || !cleanName) {
      setFormError('Project no. and Project name are required.');
      return;
    }

    // Include any pending building name in the input box if user didn't click Add building
    const finalBuildings = [...buildings];
    if (newBuildingName.trim()) {
      finalBuildings.push({
        name: newBuildingName.trim(),
        levels: [],
        newLevelInput: '',
      });
    }

    const serializeLevels = (lvls: LevelDraft[]): ProjectLevelPayload[] =>
      lvls
        .filter((l) => l.name.trim())
        .map((l) => {
          const roomNames = parseRoomNamesList(l.roomsInput);
          return {
            id: l.id,
            name: l.name.trim(),
            floorPlanUrl: l.floorPlanUrl || '',
            rooms: roomNames.map((rName, idx) => {
              const col = idx % 4;
              const row = Math.floor(idx / 4);
              return {
                name: rName,
                floorPlanUrl: serializeFloorPlanZone({
                  x: 6 + col * 23,
                  y: 10 + (row % 4) * 21,
                  w: 20,
                  h: 17,
                }),
              };
            }),
          };
        });

    setSaving(true);
    try {
      if (modalMode === 'add') {
        await onCreateProject({
          contractNo: cleanNo,
          name: cleanName,
          client: client.trim(),
          mainContractorOrgId: mainContractorId || null,
          handoverDate,
          buildings: finalBuildings.map((b) => ({
            name: b.name,
            levels: serializeLevels(b.levels),
          })),
        });
      } else if (modalMode === 'edit' && editingProjectId) {
        await onUpdateProject(editingProjectId, {
          contractNo: cleanNo,
          name: cleanName,
          client: client.trim(),
          mainContractorOrgId: mainContractorId || null,
          handoverDate,
          buildings: finalBuildings.map((b) => ({
            id: b.id,
            name: b.name,
            levels: serializeLevels(b.levels),
          })),
        });
      }
      setModalMode(null);
    } catch (err: any) {
      setFormError(err.message || 'Could not save project');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmClose = async () => {
    if (!confirmCloseProject) return;
    setSaving(true);
    try {
      await onUpdateProject(confirmCloseProject.id, { status: 'Closed' });
      setConfirmCloseProject(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-[#2B2E33] dark:text-white">
          Projects
        </h1>
        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[40px] px-4 py-2 rounded-md bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold cursor-pointer"
        >
          Add project
        </button>
      </div>

      {/* Search box and status filter */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search"
          aria-label="Search"
          className="h-10 px-3.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-sm w-full sm:w-64"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          aria-label="Status"
          className="h-10 px-3.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-sm"
        >
          <option value="all">All</option>
          <option value="Active">Active</option>
          <option value="Closed">Closed</option>
        </select>
      </div>

      {/* Projects Table */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        {filteredProjects.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            No projects yet
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#F4F3F1]/60 dark:bg-[#181A1D]/60 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                  <th className="py-3 px-4">Project no.</th>
                  <th className="py-3 px-4">Project name</th>
                  <th className="py-3 px-4">Client</th>
                  <th className="py-3 px-4">Handover date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 tabular-nums">
                {filteredProjects.map((proj) => {
                  const status =
                    proj.status ||
                    (proj.weeklyReportEnabled === false ? 'Closed' : 'Active');
                  return (
                    <tr
                      key={proj.id}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                    >
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold">
                        {proj.contractNo}
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj.id)}
                          className="font-semibold text-[#CF641F] hover:underline text-left cursor-pointer"
                        >
                          {proj.name}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300">
                        {proj.client || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300">
                        {formatDateGB(proj.handoverDate)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            status === 'Active'
                              ? 'text-[#2E7D32]'
                              : 'text-neutral-500'
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                        {onManageFloorPlans && (
                          <button
                            type="button"
                            onClick={() => onManageFloorPlans(proj.id)}
                            className="px-2.5 py-1 rounded border border-[#CF641F] text-[#CF641F] text-xs font-semibold hover:bg-[#CF641F]/10 cursor-pointer"
                          >
                            Floor plans
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(proj)}
                          className="px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          Edit
                        </button>
                        {status === 'Active' && (
                          <button
                            type="button"
                            onClick={() => setConfirmCloseProject(proj)}
                            className="px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-[#B3261E] hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                          >
                            Close
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Project Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full max-w-2xl p-6 space-y-4 shadow-xl my-8 max-h-[92vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-[#2B2E33] dark:text-white">
              {modalMode === 'add' ? 'Add project' : 'Edit project'}
            </h2>

            {formError && (
              <div className="p-3 rounded border border-[#B3261E] bg-[#B3261E]/10 text-xs text-[#B3261E] font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveProject} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Project no.
                </label>
                <input
                  type="text"
                  required
                  value={projectNo}
                  onChange={(e) => setProjectNo(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Project name
                </label>
                <input
                  type="text"
                  required
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Client
                </label>
                <input
                  type="text"
                  value={client}
                  onChange={(e) => setClient(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Main contractor
                </label>
                <select
                  value={mainContractorId}
                  onChange={(e) => setMainContractorId(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                >
                  <option value="">—</option>
                  {contractorCompanies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Handover date
                </label>
                <input
                  type="date"
                  value={handoverDate}
                  onChange={(e) => setHandoverDate(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              {/* Buildings, Levels & Bulk Floor Plans */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Buildings, Levels &amp; Floor Plans
                  </label>
                  <label className="h-8 px-3 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{processingPlans ? 'Processing…' : 'Upload multiple floor plans'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        void handleBulkUploadFloorPlans(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                <div className="space-y-3 border border-neutral-200 dark:border-neutral-800 rounded p-3">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newBuildingName}
                      onChange={(e) => setNewBuildingName(e.target.value)}
                      placeholder="Building name (e.g. Main Academic Block)"
                      className="flex-1 h-9 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddBuildingToDraft}
                      className="h-9 px-3 rounded bg-[#2B2E33] text-white text-xs font-semibold cursor-pointer"
                    >
                      Add building
                    </button>
                  </div>

                  {buildings.length === 0 && (
                    <p className="text-[11px] text-neutral-500 text-center py-2">
                      Add a building above or click <strong>Upload multiple floor plans</strong> to attach all floor drawings at once.
                    </p>
                  )}

                  {buildings.map((b, bIdx) => (
                    <div
                      key={bIdx}
                      className="p-2.5 rounded border border-neutral-200 dark:border-neutral-700 bg-[#F4F3F1]/50 dark:bg-[#181A1D] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <input
                          type="text"
                          value={b.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBuildings((prev) =>
                              prev.map((item, i) => (i === bIdx ? { ...item, name: val } : item))
                            );
                          }}
                          className="text-xs font-bold bg-transparent border-b border-transparent focus:border-[#CF641F] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveBuildingFromDraft(bIdx)}
                          className="text-xs text-[#B3261E] hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>

                      {b.levels.length > 0 && (
                        <div className="space-y-2">
                          {b.levels.map((lvl, lIdx) => (
                            <div
                              key={lIdx}
                              className="p-2 rounded bg-white dark:bg-[#23262B] border border-neutral-300 dark:border-neutral-700 grid grid-cols-1 sm:grid-cols-[64px_1fr_1.2fr_auto] gap-2 items-center"
                            >
                              {lvl.floorPlanUrl ? (
                                <img
                                  src={lvl.floorPlanUrl}
                                  alt={lvl.name}
                                  className="w-16 h-11 rounded object-cover border border-neutral-200 bg-white"
                                />
                              ) : (
                                <div className="w-16 h-11 rounded border border-dashed border-neutral-300 dark:border-neutral-600 flex items-center justify-center text-[9px] text-neutral-400">
                                  No plan
                                </div>
                              )}
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  value={lvl.name}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setBuildings((prev) =>
                                      prev.map((item, i) =>
                                        i !== bIdx
                                          ? item
                                          : {
                                              ...item,
                                              levels: item.levels.map((lv, j) =>
                                                j === lIdx ? { ...lv, name: val } : lv
                                              ),
                                            }
                                      )
                                    );
                                  }}
                                  placeholder="Floor / Level name"
                                  className="w-full h-8 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-semibold"
                                />
                                <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#CF641F] hover:underline cursor-pointer">
                                  <ImagePlus className="w-3 h-3" />
                                  <span>{lvl.floorPlanUrl ? 'Replace plan' : 'Attach plan'}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="sr-only"
                                    onChange={(e) => {
                                      void handleAttachImageToLevel(bIdx, lIdx, e.target.files?.[0]);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              </div>
                              <input
                                type="text"
                                value={lvl.roomsInput}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setBuildings((prev) =>
                                    prev.map((item, i) =>
                                      i !== bIdx
                                        ? item
                                        : {
                                            ...item,
                                            levels: item.levels.map((lv, j) =>
                                              j === lIdx ? { ...lv, roomsInput: val } : lv
                                            ),
                                          }
                                    )
                                  );
                                }}
                                placeholder="Rooms / Classrooms (Class 101, Lab...)"
                                className="w-full h-8 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveLevelFromBuilding(bIdx, lIdx)}
                                className="p-1.5 text-neutral-400 hover:text-[#B3261E] cursor-pointer"
                                title="Remove floor"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={b.newLevelInput}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBuildings((prev) =>
                              prev.map((item, i) =>
                                i === bIdx
                                  ? { ...item, newLevelInput: val }
                                  : item
                              )
                            );
                          }}
                          placeholder="Add level manually (e.g. Ground Floor)"
                          className="flex-1 h-8 px-2.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddLevelToBuilding(bIdx)}
                          className="h-8 px-2.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-xs font-semibold cursor-pointer"
                        >
                          Add level
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[38px] px-4 py-1.5 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Close Confirmation Modal */}
      {confirmCloseProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full max-w-sm p-6 space-y-4 shadow-xl">
            <h2 className="text-base font-bold text-[#2B2E33] dark:text-white">
              Close {confirmCloseProject.name}?
            </h2>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCloseProject(null)}
                className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmClose}
                className="min-h-[38px] px-4 py-1.5 rounded bg-[#B3261E] text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export interface UsersModuleProps {
  profiles: Profile[];
  organisations: Organisation[];
  projects: Project[];
  projectMembers: ProjectMember[];
  currentUserId?: string;
  currentUserRole: RoleType;
  onInviteUser: (data: {
    fullName: string;
    username: string;
    password: string;
    email?: string;
    organisationId: string;
    role: RoleType;
    projectIds: string[];
  }) => Promise<any>;
  onUpdateUser: (
    profileId: string,
    data: {
      fullName?: string;
      username?: string;
      password?: string;
      email?: string;
      organisationId?: string;
      role?: RoleType;
      projectIds?: string[];
      active?: boolean;
    }
  ) => Promise<void>;
  onResendInvite?: (profileId: string) => Promise<any>;
  onSendPasswordReset?: (profileId: string) => Promise<any>;
  onDeleteUser: (profileId: string) => Promise<void>;
}

export const UsersModule: React.FC<UsersModuleProps> = ({
  profiles,
  organisations,
  projects,
  projectMembers,
  currentUserId,
  currentUserRole,
  onInviteUser,
  onUpdateUser,
  onDeleteUser,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newCompanyId, setNewCompanyId] = useState(
    organisations[0]?.id || ''
  );
  const [newRole, setNewRole] = useState<RoleType>('insp');
  const [newProjectIds, setNewProjectIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Edit user modal state
  const [editingUser, setEditingUser] = useState<Profile | null>(null);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCompanyId, setEditCompanyId] = useState('');
  const [editRole, setEditRole] = useState<RoleType>('insp');
  const [editProjectIds, setEditProjectIds] = useState<string[]>([]);

  // Delete confirmation modal state
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<Profile | null>(null);

  // Success banner when user is created or updated
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const openAddModal = () => {
    setNewName('');
    setNewUsername('');
    setNewPassword('');
    setNewEmail('');
    setNewCompanyId(organisations[0]?.id || '');
    setNewRole('insp');
    setNewProjectIds(projects[0] ? [projects[0].id] : []);
    setFormError(null);
    setShowAddModal(true);
  };

  const openEditUserModal = (user: Profile) => {
    const userMemProjectIds = projectMembers
      .filter((m) => m.userId === user.id)
      .map((m) => m.projectId);
    setEditingUser(user);
    setEditName(user.fullName.replace(/\s*\([^)]*\)\s*$/, '').trim());
    setEditUsername(user.username || '');
    setEditPassword('');
    setEditEmail(user.email || '');
    setEditCompanyId(user.organisationId || organisations[0]?.id || '');
    setEditRole(user.defaultRole);
    setEditProjectIds(userMemProjectIds);
    setFormError(null);
  };

  const toggleProjectSelection = (
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    projectId: string
  ) => {
    if (list.includes(projectId)) {
      setList(list.filter((id) => id !== projectId));
    } else {
      setList([...list, projectId]);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newName.trim() || !newUsername.trim() || !newPassword.trim() || !newCompanyId) {
      setFormError('Name, User ID, Password and Company are required.');
      return;
    }
    setSaving(true);
    try {
      const cleanId = newUsername.trim().toLowerCase();
      await onInviteUser({
        fullName: newName.trim(),
        username: cleanId,
        password: newPassword.trim(),
        email: newEmail.trim() || `${cleanId}@graphite-intl.ae`,
        organisationId: newCompanyId,
        role: newRole,
        projectIds: newProjectIds,
      });
      setShowAddModal(false);
      setStatusBanner(`User ${newName.trim()} (User ID: ${cleanId}) created.`);
    } catch (err: any) {
      setFormError(err.message || 'Failed to add user');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setFormError(null);
    if (!editName.trim() || !editUsername.trim()) {
      setFormError('Name and User ID are required.');
      return;
    }
    setSaving(true);
    try {
      const cleanId = editUsername.trim().toLowerCase();
      await onUpdateUser(editingUser.id, {
        fullName: editName.trim(),
        username: cleanId,
        email: editEmail.trim() || `${cleanId}@graphite-intl.ae`,
        organisationId: editCompanyId || undefined,
        role: editRole,
        projectIds: editProjectIds,
        ...(editPassword.trim() ? { password: editPassword.trim() } : {}),
      });
      setEditingUser(null);
      setStatusBanner(`User ${editName.trim()} (User ID: ${cleanId}) updated.`);
    } catch (err: any) {
      setFormError(err.message || 'Failed to update user');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!confirmDeleteUser) return;
    setSaving(true);
    setFormError(null);
    try {
      await onDeleteUser(confirmDeleteUser.id);
      setConfirmDeleteUser(null);
    } catch (err: any) {
      setFormError(err.message || 'Failed to delete user');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-[#2B2E33] dark:text-white">
          Users
        </h1>
        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[40px] px-4 py-2 rounded-md bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold cursor-pointer"
        >
          Add user
        </button>
      </div>

      {statusBanner && (
        <div className="p-3.5 rounded-lg border border-[#2E7D32] bg-[#2E7D32]/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-[#2E7D32]">
            {statusBanner}
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-neutral-500 hover:text-neutral-800 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        {profiles.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            No users yet
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#F4F3F1]/60 dark:bg-[#181A1D]/60 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                  <th className="py-3 px-4 whitespace-nowrap">Name</th>
                  <th className="py-3 px-4 whitespace-nowrap">User ID</th>
                  <th className="py-3 px-4 whitespace-nowrap">Email</th>
                  <th className="py-3 px-4 whitespace-nowrap">Company</th>
                  <th className="py-3 px-4 whitespace-nowrap">Role</th>
                  <th className="py-3 px-4 whitespace-nowrap">Projects</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {profiles.map((p) => {
                  const cleanDisplayName = p.fullName
                    .replace(/\s*\([^)]*\)\s*$/, '')
                    .trim();
                  const companyName =
                    organisations.find((o) => o.id === p.organisationId)?.name ||
                    '—';
                  const assignedProjectNames = projectMembers
                    .filter((m) => m.userId === p.id)
                    .map(
                      (m) =>
                        projects.find((pr) => pr.id === m.projectId)?.name || ''
                    )
                    .filter(Boolean);
                  const statusLabel = !p.active ? 'Disabled' : 'Active';
                  const canModify =
                    currentUserRole === 'pd' || p.defaultRole !== 'pd';
                  const isSelf = currentUserId === p.id;

                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                    >
                      <td className="py-3.5 px-4 font-semibold text-[#2B2E33] dark:text-white whitespace-nowrap">
                        {cleanDisplayName}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono font-bold text-[#CF641F] whitespace-nowrap">
                        {p.username}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                        {p.email}
                      </td>
                      <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                        {companyName}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {getRoleLabel(p.defaultRole)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                        {p.defaultRole === 'pd' || p.defaultRole === 're'
                          ? assignedProjectNames.length > 0
                            ? assignedProjectNames.join(', ')
                            : 'All projects'
                          : assignedProjectNames.join(', ') || '—'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            statusLabel === 'Active'
                              ? 'text-[#2E7D32]'
                              : 'text-[#B3261E]'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {canModify && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditUserModal(p)}
                              className="px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateUser(p.id, { active: !p.active })}
                              className={`px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer ${
                                p.active ? 'text-[#B3261E]' : 'text-[#2E7D32]'
                              }`}
                            >
                              {p.active ? 'Disable' : 'Enable'}
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFormError(null);
                                  setConfirmDeleteUser(p);
                                }}
                                className="px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-[#B3261E] hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add User Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full max-w-md p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-[#2B2E33] dark:text-white">
              Add user
            </h2>

            {formError && (
              <div className="p-3 rounded border border-[#B3261E] bg-[#B3261E]/10 text-xs text-[#B3261E]">
                {formError}
              </div>
            )}

            <form onSubmit={handleAddSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    User ID
                  </label>
                  <input
                    type="text"
                    required
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Password
                  </label>
                  <input
                    type="text"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Company
                </label>
                <select
                  value={newCompanyId}
                  onChange={(e) => setNewCompanyId(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                >
                  {organisations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Role
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as RoleType)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                >
                  {currentUserRole === 'pd' && (
                    <option value="pd">Project Director</option>
                  )}
                  <option value="re">Resident Engineer</option>
                  <option value="insp">Inspector</option>
                  <option value="con">Contractor</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Projects
                </label>
                <div className="max-h-36 overflow-y-auto border border-neutral-300 dark:border-neutral-700 rounded p-2.5 space-y-1.5 bg-white dark:bg-[#181A1D]">
                  {projects.map((pr) => (
                    <label
                      key={pr.id}
                      className="flex items-center gap-2 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={newProjectIds.includes(pr.id)}
                        onChange={() =>
                          toggleProjectSelection(
                            newProjectIds,
                            setNewProjectIds,
                            pr.id
                          )
                        }
                        className="w-4 h-4 accent-[#CF641F]"
                      />
                      <span>{pr.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[38px] px-4 py-1.5 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full max-w-md p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-[#2B2E33] dark:text-white">
              Edit user
            </h2>

            {formError && (
              <div className="p-3 rounded border border-[#B3261E] bg-[#B3261E]/10 text-xs text-[#B3261E]">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveEditUser} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    User ID
                  </label>
                  <input
                    type="text"
                    required
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Password
                  </label>
                  <input
                    type="text"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Company
                </label>
                <select
                  value={editCompanyId}
                  onChange={(e) => setEditCompanyId(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                >
                  {organisations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Role
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as RoleType)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                >
                  {currentUserRole === 'pd' && (
                    <option value="pd">Project Director</option>
                  )}
                  <option value="re">Resident Engineer</option>
                  <option value="insp">Inspector</option>
                  <option value="con">Contractor</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Projects
                </label>
                <div className="max-h-36 overflow-y-auto border border-neutral-300 dark:border-neutral-700 rounded p-2.5 space-y-1.5 bg-white dark:bg-[#181A1D]">
                  {projects.map((pr) => (
                    <label
                      key={pr.id}
                      className="flex items-center gap-2 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={editProjectIds.includes(pr.id)}
                        onChange={() =>
                          toggleProjectSelection(
                            editProjectIds,
                            setEditProjectIds,
                            pr.id
                          )
                        }
                        className="w-4 h-4 accent-[#CF641F]"
                      />
                      <span>{pr.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[38px] px-4 py-1.5 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full max-w-sm p-6 space-y-4 shadow-xl">
            <h2 className="text-base font-bold text-[#2B2E33] dark:text-white">
              Delete{' '}
              {confirmDeleteUser.fullName
                .replace(/\s*\([^)]*\)\s*$/, '')
                .trim()}
              ?
            </h2>

            {formError && (
              <div className="p-3 rounded border border-[#B3261E] bg-[#B3261E]/10 text-xs text-[#B3261E]">
                {formError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmDeleteUser}
                className="min-h-[38px] px-4 py-1.5 rounded bg-[#B3261E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export interface CompanyFormPayload {
  name: string;
  type: Organisation['type'];
  projectManager: string;
  phone: string;
  email: string;
  officeAddress: string;
}

export interface CompaniesModuleProps {
  organisations: Organisation[];
  profiles: Profile[];
  snags: SnagRecord[];
  onCreateCompany: (payload: CompanyFormPayload) => Promise<void>;
  onUpdateCompany: (id: string, payload: CompanyFormPayload) => Promise<void>;
  onDeleteCompany: (id: string) => Promise<void>;
}

export const CompaniesModule: React.FC<CompaniesModuleProps> = ({
  organisations,
  profiles,
  onCreateCompany,
  onUpdateCompany,
  onDeleteCompany,
}) => {
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [companyType, setCompanyType] =
    useState<Organisation['type']>('Contractor');
  const [projectManager, setProjectManager] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [confirmDeleteCompany, setConfirmDeleteCompany] =
    useState<Organisation | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openAddModal = () => {
    setModalMode('add');
    setEditingCompanyId(null);
    setCompanyName('');
    setCompanyType('Contractor');
    setProjectManager('');
    setPhone('');
    setEmail('');
    setOfficeAddress('');
    setFormError(null);
  };

  const openEditModal = (org: Organisation) => {
    setModalMode('edit');
    setEditingCompanyId(org.id);
    setCompanyName(org.name);
    setCompanyType(org.type);
    setProjectManager(org.projectManager || '');
    setPhone(org.phone || '');
    setEmail(org.email || '');
    setOfficeAddress(org.officeAddress || '');
    setFormError(null);
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!companyName.trim()) {
      setFormError('Company name is required.');
      return;
    }
    setSaving(true);
    try {
      const payload: CompanyFormPayload = {
        name: companyName.trim(),
        type: companyType,
        projectManager: projectManager.trim(),
        phone: phone.trim(),
        email: email.trim(),
        officeAddress: officeAddress.trim(),
      };
      if (modalMode === 'add') {
        await onCreateCompany(payload);
      } else if (modalMode === 'edit' && editingCompanyId) {
        await onUpdateCompany(editingCompanyId, payload);
      }
      setModalMode(null);
    } catch (err: any) {
      setFormError(err.message || 'Failed to save company');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteCompany = async () => {
    if (!confirmDeleteCompany) return;
    setSaving(true);
    setFormError(null);
    try {
      await onDeleteCompany(confirmDeleteCompany.id);
      setConfirmDeleteCompany(null);
    } catch (err: any) {
      setFormError(err.message || 'Failed to delete company');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-[#2B2E33] dark:text-white">
          Companies
        </h1>
        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[40px] px-4 py-2 rounded-md bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold cursor-pointer"
        >
          Add company
        </button>
      </div>

      {/* Companies Table */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        {organisations.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            No companies yet
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#F4F3F1]/60 dark:bg-[#181A1D]/60 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                  <th className="py-3 px-4 whitespace-nowrap">Company name</th>
                  <th className="py-3 px-4 whitespace-nowrap">Type</th>
                  <th className="py-3 px-4 whitespace-nowrap">Project manager</th>
                  <th className="py-3 px-4 whitespace-nowrap">Phone</th>
                  <th className="py-3 px-4 whitespace-nowrap">Office address</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Users</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 tabular-nums">
                {organisations.map((org) => {
                  const userCount = profiles.filter(
                    (p) => p.organisationId === org.id
                  ).length;

                  return (
                    <tr
                      key={org.id}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                    >
                      <td className="py-3.5 px-4 font-semibold text-[#2B2E33] dark:text-white whitespace-nowrap">
                        {org.name}
                      </td>
                      <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                        {org.type}
                      </td>
                      <td className="py-3.5 px-4 text-neutral-700 dark:text-neutral-200 whitespace-nowrap">
                        {org.projectManager || '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                        {org.phone || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                        {org.officeAddress || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {userCount}
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(org)}
                          className="px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormError(null);
                            setConfirmDeleteCompany(org);
                          }}
                          className="px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-[#B3261E] hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Company Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full max-w-md p-6 space-y-4 shadow-xl">
            <h2 className="text-lg font-bold text-[#2B2E33] dark:text-white">
              {modalMode === 'add' ? 'Add company' : 'Edit company'}
            </h2>

            {formError && (
              <div className="p-3 rounded border border-[#B3261E] bg-[#B3261E]/10 text-xs text-[#B3261E]">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveCompany} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Company name
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Type
                </label>
                <select
                  value={companyType}
                  onChange={(e) =>
                    setCompanyType(e.target.value as Organisation['type'])
                  }
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                >
                  <option value="Contractor">Contractor</option>
                  <option value="Subcontractor">Subcontractor</option>
                  <option value="Consultant">Consultant</option>
                  <option value="Client">Client</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Project manager
                </label>
                <input
                  type="text"
                  value={projectManager}
                  onChange={(e) => setProjectManager(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Phone
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Office address
                </label>
                <input
                  type="text"
                  value={officeAddress}
                  onChange={(e) => setOfficeAddress(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[38px] px-4 py-1.5 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Company Confirmation Modal */}
      {confirmDeleteCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full max-w-sm p-6 space-y-4 shadow-xl">
            <h2 className="text-base font-bold text-[#2B2E33] dark:text-white">
              Delete {confirmDeleteCompany.name}?
            </h2>

            {formError && (
              <div className="p-3 rounded border border-[#B3261E] bg-[#B3261E]/10 text-xs text-[#B3261E]">
                {formError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteCompany(null)}
                className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmDeleteCompany}
                className="min-h-[38px] px-4 py-1.5 rounded bg-[#B3261E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

