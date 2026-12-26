import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  Plus,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import {
  type Project,
  type SnagRecord,
  type SnagPhoto,
  type Organisation,
  type LocationNode,
  type TradeItem,
  type SnagEvent,
  type SignoffRecord,
  type SnagCategory,
  type DisciplineType,
  isSnagOverdue,
  formatDateGB,
  getStatusLabel,
  calculateTargetDate,
} from '../types.ts';
import { compressAndStampPhoto, getDeviceId } from '../lib/dexieDb.ts';
import { ReportsAndSignoffModule } from './ReportsAndSignoffModule.tsx';

export type ProjectViewSubTab = 'snags' | 'quality' | 'desnagging' | 'reports';

export function isQualityIssueRecord(s: SnagRecord): boolean {
  return (
    s.grid?.toUpperCase() === 'QUALITY' ||
    s.no?.toUpperCase().startsWith('Q-') ||
    s.category === 'A'
  );
}

interface PortfolioDashboardProps {
  projects: Project[];
  allProjectsSnags: SnagRecord[];
  locations: LocationNode[];
  onOpenProjectWorkspace: (
    projectId: string,
    initialSubTab?: ProjectViewSubTab,
    initialStatusFilter?: string
  ) => void;
}

/**
 * PD Portal — Dashboard
 * Top row of 5 small tiles (Projects, Open snags, Open quality issues, Overdue, Closed this week)
 * across all active projects, followed by one table titled "Projects".
 * Clicking a tile or project row opens that project directly to Snags / Quality issues / De-snagging.
 */
export const PortfolioDashboardModule: React.FC<PortfolioDashboardProps> = ({
  projects,
  allProjectsSnags,
  onOpenProjectWorkspace,
}) => {
  const activeProjects = useMemo(
    () =>
      projects.filter(
        (p) => p.status !== 'Closed' && p.weeklyReportEnabled !== false
      ),
    [projects]
  );

  const summary = useMemo(() => {
    const activeProjectIds = new Set(activeProjects.map((p) => p.id));
    const validSnags = allProjectsSnags.filter(
      (s) => !s.voided && activeProjectIds.has(s.projectId)
    );
    const openSnags = validSnags.filter((s) => s.status !== 'closed').length;
    const openQualityIssues = validSnags.filter(
      (s) => s.status !== 'closed' && isQualityIssueRecord(s)
    ).length;
    const overdue = validSnags.filter((s) => isSnagOverdue(s)).length;

    const sevenDaysAgo = Date.now() - 7 * 86400000;
    const closedThisWeek = validSnags.filter((s) => {
      if (s.status !== 'closed') return false;
      const closedTime = s.closedAt
        ? new Date(s.closedAt).getTime()
        : s.updatedAt
        ? new Date(s.updatedAt).getTime()
        : 0;
      return closedTime >= sevenDaysAgo;
    }).length;

    return {
      projectsCount: activeProjects.length,
      openSnags,
      openQualityIssues,
      overdue,
      closedThisWeek,
    };
  }, [activeProjects, allProjectsSnags]);

  const rows = useMemo(() => {
    return activeProjects.map((proj) => {
      const pSnags = allProjectsSnags.filter(
        (s) => s.projectId === proj.id && !s.voided
      );
      const openSnags = pSnags.filter((s) => s.status !== 'closed').length;
      const openQualityIssues = pSnags.filter(
        (s) => s.status !== 'closed' && isQualityIssueRecord(s)
      ).length;
      const overdue = pSnags.filter((s) => isSnagOverdue(s)).length;
      return {
        proj,
        openSnags,
        openQualityIssues,
        overdue,
      };
    });
  }, [activeProjects, allProjectsSnags]);

  const defaultProjectId = activeProjects[0]?.id || projects[0]?.id || '';

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#2B2E33] dark:text-white">
        Dashboard
      </h1>

      {/* 5 small tiles: totals across all active projects */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-stretch">
        <button
          type="button"
          onClick={() =>
            defaultProjectId &&
            onOpenProjectWorkspace(defaultProjectId, 'snags', 'all')
          }
          className="h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F] rounded-lg p-4 cursor-pointer transition-colors"
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            Projects
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#2B2E33] dark:text-white">
            {summary.projectsCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            defaultProjectId &&
            onOpenProjectWorkspace(defaultProjectId, 'snags', 'open_all')
          }
          className="h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F] rounded-lg p-4 cursor-pointer transition-colors"
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            Open snags
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#B86A00]">
            {summary.openSnags}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            defaultProjectId &&
            onOpenProjectWorkspace(defaultProjectId, 'quality', 'open_all')
          }
          className="h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F] rounded-lg p-4 cursor-pointer transition-colors"
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            Open quality issues
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#2B2E33] dark:text-white">
            {summary.openQualityIssues}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            defaultProjectId &&
            onOpenProjectWorkspace(defaultProjectId, 'snags', 'overdue')
          }
          className="h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F] rounded-lg p-4 cursor-pointer transition-colors"
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            Overdue
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#B3261E]">
            {summary.overdue}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            defaultProjectId &&
            onOpenProjectWorkspace(defaultProjectId, 'desnagging', 'closed')
          }
          className="h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F] rounded-lg p-4 cursor-pointer transition-colors"
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            Closed this week
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#2E7D32]">
            {summary.closedThisWeek}
          </div>
        </button>
      </div>

      {/* Projects Table */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <h2 className="text-base font-bold text-[#2B2E33] dark:text-white">
            Projects
          </h2>
        </div>

        {rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            No projects yet
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#F4F3F1]/60 dark:bg-[#181A1D]/60 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                  <th className="py-3 px-4 whitespace-nowrap">Project no.</th>
                  <th className="py-3 px-4 whitespace-nowrap">Project name</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Open snags
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Open quality issues
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Overdue
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">Handover date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 tabular-nums">
                {rows.map((row) => (
                  <tr
                    key={row.proj.id}
                    onClick={() =>
                      onOpenProjectWorkspace(row.proj.id, 'snags', 'all')
                    }
                    className="hover:bg-[#FBEFE6]/50 dark:hover:bg-neutral-800/50 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#2B2E33] dark:text-white whitespace-nowrap">
                      {row.proj.contractNo}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-[#CF641F] hover:underline whitespace-nowrap">
                      {row.proj.name}
                    </td>
                    <td
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenProjectWorkspace(row.proj.id, 'snags', 'open_all');
                      }}
                      className="py-3.5 px-4 text-right font-semibold text-[#B86A00] hover:underline whitespace-nowrap"
                    >
                      {row.openSnags}
                    </td>
                    <td
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenProjectWorkspace(
                          row.proj.id,
                          'quality',
                          'open_all'
                        );
                      }}
                      className="py-3.5 px-4 text-right font-semibold text-[#2B2E33] dark:text-white hover:underline whitespace-nowrap"
                    >
                      {row.openQualityIssues}
                    </td>
                    <td
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenProjectWorkspace(row.proj.id, 'snags', 'overdue');
                      }}
                      className="py-3.5 px-4 text-right text-[#B3261E] font-semibold hover:underline whitespace-nowrap"
                    >
                      {row.overdue}
                    </td>
                    <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                      {formatDateGB(row.proj.handoverDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

interface MyProjectsInspectorProps {
  projects: Project[];
  allProjectsSnags: SnagRecord[];
  locations: LocationNode[];
  onOpenProjectAction: (
    projectId: string,
    targetTab: 'checklist' | 'register' | 'verification' | 'floorplan'
  ) => void;
}

/**
 * Inspector Home Screen — "My projects" (assigned projects only)
 */
export const MyProjectsInspectorModule: React.FC<MyProjectsInspectorProps> = ({
  projects,
  allProjectsSnags,
  onOpenProjectAction,
}) => {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#2B2E33] dark:text-white">
        My projects
      </h1>

      {projects.length === 0 ? (
        <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-8 text-center text-sm text-neutral-500">
          No projects yet
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {projects.map((proj) => {
            const pSnags = allProjectsSnags.filter(
              (s) => s.projectId === proj.id && !s.voided
            );
            const openCount = pSnags.filter((s) => s.status !== 'closed').length;
            const awaitingCount = pSnags.filter(
              (s) => s.status === 'rectified'
            ).length;

            return (
              <div
                key={proj.id}
                className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-5 space-y-4"
              >
                <div className="border-b border-neutral-200 dark:border-neutral-800 pb-3">
                  <div className="text-xs font-mono text-neutral-500">
                    {proj.contractNo}
                  </div>
                  <h2 className="text-lg font-bold text-[#2B2E33] dark:text-white">
                    {proj.name}
                  </h2>
                </div>

                <div className="grid grid-cols-3 gap-3 text-sm items-start">
                  <div className="min-w-0">
                    <div className="text-xs text-neutral-500">Client</div>
                    <div className="font-semibold break-words leading-snug">{proj.client || '—'}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-neutral-500">Open snags</div>
                    <div className="font-semibold tabular-nums">{openCount}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-neutral-500">Handover date</div>
                    <div className="font-semibold whitespace-nowrap tabular-nums">
                      {formatDateGB(proj.handoverDate)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenProjectAction(proj.id, 'checklist')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-semibold cursor-pointer"
                  >
                    Snag form
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenProjectAction(proj.id, 'verification')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded bg-[#2F5E9E] hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Verify ({awaitingCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenProjectAction(proj.id, 'register')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded bg-[#2B2E33] hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Snag register
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface DashboardModuleProps {
  activeProject: Project;
  snags: SnagRecord[];
  photos?: SnagPhoto[];
  organisations: Organisation[];
  locations: LocationNode[];
  trades: TradeItem[];
  events: SnagEvent[];
  signoffs?: SignoffRecord[];
  userRole: string;
  currentUserFullName?: string;
  initialSubTab?: ProjectViewSubTab;
  initialStatusFilter?: string;
  onOpenSnag: (snag: SnagRecord) => void;
  onOpenNewSnag?: () => void;
  onCreateSnag?: (payload: any) => Promise<void>;
  onTransitionStatus?: (params: {
    snagId: string;
    toStatus: 'open' | 'rectified' | 'closed' | 'rejected';
    note?: string;
    actionTaken?: string;
    afterPhotos?: { storagePath: string; thumbPath: string; takenAt: string }[];
  }) => Promise<void>;
  onSaveSignoff?: (payload: {
    projectId: string;
    areaName: string;
    stage: 'joint_snagging' | 'de_snagging';
    role:
      | 'contractor_rep'
      | 'consultant_insp'
      | 'resident_engineer'
      | 'client_rep';
    signerName: string;
    signatureImagePath: string;
    notes: string;
  }) => Promise<void>;
  onTriggerDigest?: (mode: 'daily_digest' | 'weekly_report') => Promise<void>;
  onRefreshWorkspace?: () => Promise<void>;
  onBackToPortfolio?: () => void;
}

/**
 * PD / RE Project Workspace:
 * Shows Project details, live KPI tiles, and full interactive tabs for:
 * 1. Snags (Live Snags pushed by Inspectors + Contractor status)
 * 2. Quality issues (Quality Issues / Category A critical observations + Add quality issue)
 * 3. De-snagging & Close-outs (Side-by-side Inspector Before Photo vs Contractor Close-Out Photo & Verification)
 * 4. Reports & Sign-off (PDF / Excel exports & Digital Sign-offs)
 */
export const DashboardModule: React.FC<DashboardModuleProps> = ({
  activeProject,
  snags,
  photos = [],
  organisations,
  locations,
  trades,
  signoffs = [],
  currentUserFullName = 'Project Director',
  initialSubTab = 'snags',
  initialStatusFilter = 'all',
  onOpenSnag,
  onOpenNewSnag,
  onCreateSnag,
  onTransitionStatus,
  onSaveSignoff,
  onTriggerDigest,
  onRefreshWorkspace,
  onBackToPortfolio,
}) => {
  const [subTab, setSubTab] = useState<ProjectViewSubTab>(initialSubTab);
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busySnagId, setBusySnagId] = useState<string | null>(null);

  // Reject modal state for quick rejection from table/card
  const [rejectingSnag, setRejectingSnag] = useState<SnagRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Add Quality Issue modal state
  const [showAddQualityModal, setShowAddQualityModal] = useState(false);
  const [qDiscipline, setQDiscipline] = useState<DisciplineType>('civil');
  const [qBuildingId, setQBuildingId] = useState<string>('');
  const [qLevelId, setQLevelId] = useState<string>('');
  const [qArea, setQArea] = useState('');
  const [qTradeCode, setQTradeCode] = useState('CON');
  const [qCategory, setQCategory] = useState<SnagCategory>('A');
  const [qDescription, setQDescription] = useState('');
  const [qContractorId, setQContractorId] = useState<string>(
    activeProject.mainContractorOrgId || ''
  );
  const [qPhotos, setQPhotos] = useState<
    { storagePath: string; thumbPath: string; takenAt: string }[]
  >([]);
  const [qSaving, setQSaving] = useState(false);
  const [qError, setQError] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  const validSnags = useMemo(
    () => snags.filter((s) => !s.voided),
    [snags]
  );

  const locMap = useMemo(
    () => new Map(locations.map((l) => [l.id, l.name])),
    [locations]
  );
  const orgMap = useMemo(
    () => new Map(organisations.map((o) => [o.id, o.name])),
    [organisations]
  );

  const mainContractorName = useMemo(() => {
    if (!activeProject.mainContractorOrgId) return '—';
    return orgMap.get(activeProject.mainContractorOrgId) || '—';
  }, [activeProject.mainContractorOrgId, orgMap]);

  const metrics = useMemo(() => {
    const openSnags = validSnags.filter((s) => s.status !== 'closed').length;
    const openQuality = validSnags.filter(
      (s) => s.status !== 'closed' && isQualityIssueRecord(s)
    ).length;
    const awaitingVerify = validSnags.filter(
      (s) => s.status === 'rectified'
    ).length;
    const overdue = validSnags.filter((s) => isSnagOverdue(s)).length;
    const closed = validSnags.filter((s) => s.status === 'closed').length;

    return {
      openSnags,
      openQuality,
      awaitingVerify,
      overdue,
      closed,
    };
  }, [validSnags]);

  const filteredRecords = useMemo(() => {
    const q = search.toLowerCase().trim();
    return validSnags.filter((s) => {
      if (subTab === 'quality' && !isQualityIssueRecord(s)) return false;

      if (statusFilter === 'open_all') {
        if (s.status === 'closed') return false;
      } else if (statusFilter === 'open') {
        if (s.status !== 'open' && s.status !== 'rejected') return false;
      } else if (statusFilter === 'rectified') {
        if (s.status !== 'rectified') return false;
      } else if (statusFilter === 'closed') {
        if (s.status !== 'closed') return false;
      } else if (statusFilter === 'overdue') {
        if (!isSnagOverdue(s)) return false;
      }

      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (disciplineFilter !== 'all' && s.discipline !== disciplineFilter)
        return false;

      if (q) {
        const bName = s.buildingId ? locMap.get(s.buildingId) || '' : '';
        const lName = s.levelId ? locMap.get(s.levelId) || '' : '';
        const cName = s.actionByOrgId ? orgMap.get(s.actionByOrgId) || '' : '';
        const hay = `${s.no} ${s.description} ${s.area} ${s.tradeCode} ${s.createdByName} ${s.actionTaken} ${bName} ${lName} ${cName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    validSnags,
    subTab,
    statusFilter,
    categoryFilter,
    disciplineFilter,
    search,
    locMap,
    orgMap,
  ]);

  const handleQuickAcceptClose = async (snag: SnagRecord) => {
    if (!onTransitionStatus) {
      onOpenSnag(snag);
      return;
    }
    setBusySnagId(snag.id);
    try {
      await onTransitionStatus({
        snagId: snag.id,
        toStatus: 'closed',
        note: 'Verified and closed by Project Director / Resident Engineer.',
      });
    } finally {
      setBusySnagId(null);
    }
  };

  const handleQuickRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingSnag || !onTransitionStatus || !rejectReason.trim()) return;
    setBusySnagId(rejectingSnag.id);
    try {
      await onTransitionStatus({
        snagId: rejectingSnag.id,
        toStatus: 'rejected',
        note: rejectReason.trim(),
      });
      setRejectingSnag(null);
      setRejectReason('');
    } finally {
      setBusySnagId(null);
    }
  };

  const buildings = useMemo(
    () => locations.filter((l) => l.type === 'building'),
    [locations]
  );
  const levelsForBuilding = useMemo(
    () =>
      locations.filter(
        (l) =>
          l.type === 'level' && (!qBuildingId || l.parentId === qBuildingId)
      ),
    [locations, qBuildingId]
  );
  const contractorCompanies = useMemo(
    () =>
      organisations.filter(
        (o) => o.type === 'Contractor' || o.type === 'Subcontractor'
      ),
    [organisations]
  );

  const openQualityModal = () => {
    const firstBldg = buildings[0]?.id || '';
    const firstLvl =
      locations.find((l) => l.type === 'level' && l.parentId === firstBldg)
        ?.id || '';
    setQDiscipline('civil');
    setQBuildingId(firstBldg);
    setQLevelId(firstLvl);
    setQArea('');
    setQTradeCode('CON');
    setQCategory('A');
    setQDescription('');
    setQContractorId(
      activeProject.mainContractorOrgId || contractorCompanies[0]?.id || ''
    );
    setQPhotos([]);
    setQError(null);
    setShowAddQualityModal(true);
  };

  const handleUploadQualityPhoto = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const processed: { storagePath: string; thumbPath: string; takenAt: string }[] =
      [];
    for (const file of files.slice(0, 4 - qPhotos.length)) {
      const stamped = await compressAndStampPhoto(file, {
        snagNo: 'QUALITY',
        locationLabel: qArea || activeProject.name,
        stage: 'BEFORE',
      });
      processed.push({
        storagePath: stamped,
        thumbPath: stamped,
        takenAt: new Date().toISOString(),
      });
    }
    setQPhotos((prev) => [...prev, ...processed]);
    e.target.value = '';
  };

  const handleCreateQualityIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateSnag) return;
    if (!qDescription.trim()) {
      setQError('Description is required.');
      return;
    }
    setQSaving(true);
    setQError(null);
    try {
      const nextNum = validSnags.length + 1;
      const issueNo = `Q-${String(nextNum).padStart(4, '0')}`;
      const targetDate = calculateTargetDate(qCategory, activeProject.catDays);
      await onCreateSnag({
        projectId: activeProject.id,
        no: issueNo,
        discipline: qDiscipline,
        buildingId: qBuildingId || null,
        levelId: qLevelId || null,
        area: qArea.trim() || 'General Site Area',
        grid: 'QUALITY',
        tradeCode: qTradeCode,
        description: qDescription.trim(),
        category: qCategory,
        targetDate,
        actionByOrgId: qContractorId || activeProject.mainContractorOrgId,
        beforePhotos: qPhotos,
        clientUuid: `quality-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 7)}`,
        deviceId: getDeviceId(),
      });
      setShowAddQualityModal(false);
      setSubTab('quality');
    } catch (err: any) {
      setQError(err.message || 'Failed to add quality issue');
    } finally {
      setQSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-[#2B2E33] dark:text-white">
          {activeProject.name}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {onRefreshWorkspace && (
            <button
              type="button"
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefreshWorkspace();
                } finally {
                  setRefreshing(false);
                }
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-xs font-semibold text-[#2B2E33] dark:text-white flex items-center gap-1.5 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          )}
          {onOpenNewSnag && (
            <button
              type="button"
              onClick={onOpenNewSnag}
              className="min-h-[38px] px-3.5 py-1.5 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add snag</span>
            </button>
          )}
          {onCreateSnag && (
            <button
              type="button"
              onClick={openQualityModal}
              className="min-h-[38px] px-3.5 py-1.5 rounded bg-[#2B2E33] hover:bg-neutral-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add quality issue</span>
            </button>
          )}
          {onBackToPortfolio && (
            <button
              type="button"
              onClick={onBackToPortfolio}
              className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-xs font-semibold text-[#2B2E33] dark:text-white cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800"
            >
              Back
            </button>
          )}
        </div>
      </div>

      {/* Project Summary Details */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-5">
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-6 gap-y-4 text-sm">
          <div className="min-w-0">
            <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Project no.
            </dt>
            <dd className="mt-1 font-mono font-bold text-[#2B2E33] dark:text-white break-words">
              {activeProject.contractNo}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Project name
            </dt>
            <dd className="mt-1 font-bold text-[#2B2E33] dark:text-white break-words leading-snug">
              {activeProject.name}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Client
            </dt>
            <dd className="mt-1 font-semibold text-[#2B2E33] dark:text-white break-words leading-snug">
              {activeProject.client || '—'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Main contractor
            </dt>
            <dd className="mt-1 font-semibold text-[#2B2E33] dark:text-white break-words leading-snug">
              {mainContractorName}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Handover date
            </dt>
            <dd className="mt-1 font-semibold text-[#2B2E33] dark:text-white whitespace-nowrap">
              {formatDateGB(activeProject.handoverDate)}
            </dd>
          </div>
        </dl>
      </div>

      {/* 5 Clickable Project KPI Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-stretch">
        <button
          type="button"
          onClick={() => {
            setSubTab('snags');
            setStatusFilter('open_all');
          }}
          className={`h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border rounded-lg p-4 cursor-pointer transition-colors ${
            subTab === 'snags' && statusFilter === 'open_all'
              ? 'border-[#CF641F] ring-1 ring-[#CF641F]'
              : 'border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F]'
          }`}
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            Open snags
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#B86A00]">
            {metrics.openSnags}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('quality');
            setStatusFilter('open_all');
          }}
          className={`h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border rounded-lg p-4 cursor-pointer transition-colors ${
            subTab === 'quality'
              ? 'border-[#CF641F] ring-1 ring-[#CF641F]'
              : 'border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F]'
          }`}
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            Open quality issues
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#2B2E33] dark:text-white">
            {metrics.openQuality}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('desnagging');
            setStatusFilter('rectified');
          }}
          className={`h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border rounded-lg p-4 cursor-pointer transition-colors ${
            subTab === 'desnagging' && statusFilter === 'rectified'
              ? 'border-[#CF641F] ring-1 ring-[#CF641F]'
              : 'border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F]'
          }`}
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            De-snagging review
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#2F5E9E]">
            {metrics.awaitingVerify}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('snags');
            setStatusFilter('overdue');
          }}
          className={`h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border rounded-lg p-4 cursor-pointer transition-colors ${
            statusFilter === 'overdue'
              ? 'border-[#CF641F] ring-1 ring-[#CF641F]'
              : 'border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F]'
          }`}
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            Overdue
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#B3261E]">
            {metrics.overdue}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('desnagging');
            setStatusFilter('closed');
          }}
          className={`h-full flex flex-col justify-between text-left bg-white dark:bg-[#23262B] border rounded-lg p-4 cursor-pointer transition-colors ${
            statusFilter === 'closed'
              ? 'border-[#CF641F] ring-1 ring-[#CF641F]'
              : 'border-neutral-200 dark:border-neutral-800 hover:border-[#CF641F]'
          }`}
        >
          <div className="text-xs font-medium leading-snug text-neutral-500 dark:text-neutral-400">
            Closed / Verified
          </div>
          <div className="mt-3 text-2xl font-bold leading-none tabular-nums text-[#2E7D32]">
            {metrics.closed}
          </div>
        </button>
      </div>

      {/* Navigation Tabs inside Project */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-3">
        <button
          type="button"
          onClick={() => {
            setSubTab('snags');
            setStatusFilter('all');
          }}
          className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
            subTab === 'snags'
              ? 'bg-[#CF641F] text-white'
              : 'bg-white dark:bg-[#23262B] border border-neutral-300 dark:border-neutral-700 text-[#2B2E33] dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          Snags ({validSnags.length})
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('quality');
            setStatusFilter('all');
          }}
          className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
            subTab === 'quality'
              ? 'bg-[#CF641F] text-white'
              : 'bg-white dark:bg-[#23262B] border border-neutral-300 dark:border-neutral-700 text-[#2B2E33] dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          Quality issues (
          {validSnags.filter((s) => isQualityIssueRecord(s)).length})
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('desnagging');
            setStatusFilter('all');
          }}
          className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
            subTab === 'desnagging'
              ? 'bg-[#CF641F] text-white'
              : 'bg-white dark:bg-[#23262B] border border-neutral-300 dark:border-neutral-700 text-[#2B2E33] dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          De-snagging &amp; Close-outs (
          {metrics.awaitingVerify + metrics.closed})
        </button>

        <button
          type="button"
          onClick={() => setSubTab('reports')}
          className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
            subTab === 'reports'
              ? 'bg-[#CF641F] text-white'
              : 'bg-white dark:bg-[#23262B] border border-neutral-300 dark:border-neutral-700 text-[#2B2E33] dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          Reports &amp; Sign-off
        </button>
      </div>

      {/* Filters Bar for Snags, Quality issues, and De-snagging */}
      {subTab !== 'reports' && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search snag no., location, inspector, contractor..."
              className="w-full h-10 pl-9 pr-3.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-sm"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Status"
            className="h-10 px-3 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-sm"
          >
            <option value="all">All statuses</option>
            <option value="open_all">All open (Unclosed)</option>
            <option value="open">Open / Re-opened</option>
            <option value="rectified">
              De-snagged · Awaiting verification
            </option>
            <option value="closed">Closed / Verified</option>
            <option value="overdue">Overdue</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Category"
            className="h-10 px-3 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-sm"
          >
            <option value="all">All categories</option>
            <option value="A">Category A</option>
            <option value="B">Category B</option>
            <option value="C">Category C</option>
          </select>

          <select
            value={disciplineFilter}
            onChange={(e) => setDisciplineFilter(e.target.value)}
            aria-label="Discipline"
            className="h-10 px-3 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#23262B] text-sm"
          >
            <option value="all">All disciplines</option>
            <option value="civil">Civil</option>
            <option value="mep">MEP</option>
          </select>
        </div>
      )}

      {/* TAB 1 & 2: SNAGS OR QUALITY ISSUES REGISTER TABLE */}
      {(subTab === 'snags' || subTab === 'quality') && (
        <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
          {filteredRecords.length === 0 ? (
            <div className="p-8 text-center text-sm text-neutral-500">
              {subTab === 'quality'
                ? 'No quality issues found'
                : 'No snags found'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#F4F3F1]/60 dark:bg-[#181A1D]/60 text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                    <th className="py-3 px-4 whitespace-nowrap">No.</th>
                    <th className="py-3 px-4 whitespace-nowrap">Location</th>
                    <th className="py-3 px-4 whitespace-nowrap">Trade</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 whitespace-nowrap">
                      Inspector &amp; Photo
                    </th>
                    <th className="py-3 px-4">
                      Contractor De-snagging &amp; Close-out
                    </th>
                    <th className="py-3 px-4 whitespace-nowrap">Cat</th>
                    <th className="py-3 px-4 whitespace-nowrap">Target date</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {filteredRecords.map((snag) => {
                    const bName = snag.buildingId
                      ? locMap.get(snag.buildingId) || ''
                      : '';
                    const lName = snag.levelId
                      ? locMap.get(snag.levelId) || ''
                      : '';
                    const contractorName = snag.actionByOrgId
                      ? orgMap.get(snag.actionByOrgId) || 'Unassigned'
                      : 'Unassigned';
                    const sPhotos = photos.filter((p) => p.snagId === snag.id);
                    const beforePh = sPhotos.filter(
                      (p) => p.stage === 'before'
                    );
                    const afterPh = sPhotos.filter((p) => p.stage === 'after');
                    const overdue = isSnagOverdue(snag);

                    return (
                      <tr
                        key={snag.id}
                        className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                      >
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-[#CF641F] whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenSnag(snag)}
                            className="hover:underline cursor-pointer"
                          >
                            {snag.no}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                          <div className="font-semibold text-[#2B2E33] dark:text-white">
                            {snag.area || '—'}
                          </div>
                          <div className="text-neutral-500">
                            {[bName, lName].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold whitespace-nowrap">
                          {snag.tradeCode}
                        </td>
                        <td className="py-3.5 px-4 text-xs max-w-xs">
                          <div className="line-clamp-2 text-[#2B2E33] dark:text-neutral-200">
                            {snag.description}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {beforePh[0] && (
                              <button
                                type="button"
                                onClick={() => onOpenSnag(snag)}
                                className="w-10 h-10 rounded overflow-hidden border border-neutral-300 dark:border-neutral-700 shrink-0 cursor-pointer"
                              >
                                <img
                                  src={
                                    beforePh[0].thumbPath ||
                                    beforePh[0].storagePath
                                  }
                                  alt="Before"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            )}
                            <div>
                              <div className="font-semibold text-[#2B2E33] dark:text-white">
                                {snag.createdByName || 'Inspector'}
                              </div>
                              <div className="text-[11px] text-neutral-500">
                                {beforePh.length} photo
                                {beforePh.length === 1 ? '' : 's'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs max-w-xs">
                          <div className="flex items-center gap-2">
                            {afterPh[0] && (
                              <button
                                type="button"
                                onClick={() => onOpenSnag(snag)}
                                className="w-10 h-10 rounded overflow-hidden border border-[#2E7D32] shrink-0 cursor-pointer"
                              >
                                <img
                                  src={
                                    afterPh[0].thumbPath ||
                                    afterPh[0].storagePath
                                  }
                                  alt="Close-out"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-[#2B2E33] dark:text-white truncate">
                                {contractorName}
                              </div>
                              {snag.actionTaken ? (
                                <div className="text-[11px] text-[#2E7D32] line-clamp-1">
                                  {snag.actionTaken}
                                </div>
                              ) : (
                                <div className="text-[11px] text-neutral-400">
                                  Pending rectification
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs font-bold whitespace-nowrap">
                          Cat {snag.category}
                        </td>
                        <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                          <span
                            className={
                              overdue
                                ? 'text-[#B3261E] font-bold'
                                : 'text-neutral-600 dark:text-neutral-300'
                            }
                          >
                            {formatDateGB(snag.targetDate)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-bold ${
                              snag.status === 'closed'
                                ? 'text-[#2E7D32]'
                                : snag.status === 'rectified'
                                ? 'text-[#2F5E9E]'
                                : snag.status === 'rejected'
                                ? 'text-[#B3261E]'
                                : 'text-[#B86A00]'
                            }`}
                          >
                            {getStatusLabel(snag.status)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenSnag(snag)}
                            className="px-2.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                          >
                            View
                          </button>
                          {snag.status === 'rectified' && onTransitionStatus && (
                            <>
                              <button
                                type="button"
                                disabled={busySnagId === snag.id}
                                onClick={() => handleQuickAcceptClose(snag)}
                                className="px-2.5 py-1 rounded bg-[#2E7D32] hover:bg-green-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                disabled={busySnagId === snag.id}
                                onClick={() => {
                                  setRejectingSnag(snag);
                                  setRejectReason('');
                                }}
                                className="px-2.5 py-1 rounded border border-[#B3261E] text-[#B3261E] hover:bg-[#B3261E]/10 text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                Reject
                              </button>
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
      )}

      {/* TAB 3: DE-SNAGGING & CLOSE-OUTS (SIDE-BY-SIDE BEFORE & AFTER COMPARISON) */}
      {subTab === 'desnagging' && (
        <div className="space-y-4">
          {filteredRecords.length === 0 ? (
            <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-8 text-center text-sm text-neutral-500">
              No items matching this filter
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {filteredRecords.map((snag) => {
                const sPhotos = photos.filter((p) => p.snagId === snag.id);
                const beforePh = sPhotos.filter((p) => p.stage === 'before');
                const afterPh = sPhotos.filter((p) => p.stage === 'after');
                const bName = snag.buildingId
                  ? locMap.get(snag.buildingId) || ''
                  : '';
                const lName = snag.levelId
                  ? locMap.get(snag.levelId) || ''
                  : '';
                const contractorName = snag.actionByOrgId
                  ? orgMap.get(snag.actionByOrgId) || 'Unassigned'
                  : 'Unassigned';

                return (
                  <div
                    key={snag.id}
                    className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono text-sm font-bold text-[#CF641F]">
                          {snag.no}
                        </span>
                        <span className="text-xs font-semibold text-[#2B2E33] dark:text-white">
                          {[bName, lName, snag.area]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800">
                          {snag.tradeCode} · Cat {snag.category}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded ${
                            snag.status === 'closed'
                              ? 'bg-[#2E7D32]/15 text-[#2E7D32]'
                              : snag.status === 'rectified'
                              ? 'bg-[#2F5E9E]/15 text-[#2F5E9E]'
                              : snag.status === 'rejected'
                              ? 'bg-[#B3261E]/15 text-[#B3261E]'
                              : 'bg-[#B86A00]/15 text-[#B86A00]'
                          }`}
                        >
                          {getStatusLabel(snag.status)}
                        </span>

                        <button
                          type="button"
                          onClick={() => onOpenSnag(snag)}
                          className="min-h-[34px] px-3 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View details</span>
                        </button>

                        {snag.status === 'rectified' && onTransitionStatus && (
                          <>
                            <button
                              type="button"
                              disabled={busySnagId === snag.id}
                              onClick={() => handleQuickAcceptClose(snag)}
                              className="min-h-[34px] px-3 py-1 rounded bg-[#2E7D32] hover:bg-green-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Accept &amp; Close</span>
                            </button>
                            <button
                              type="button"
                              disabled={busySnagId === snag.id}
                              onClick={() => {
                                setRejectingSnag(snag);
                                setRejectReason('');
                              }}
                              className="min-h-[34px] px-3 py-1 rounded border border-[#B3261E] text-[#B3261E] hover:bg-[#B3261E]/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Side-by-Side Inspector vs Contractor De-snagging */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Left: Consultant Inspector Snag */}
                      <div className="p-3.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#F4F3F1]/40 dark:bg-[#181A1D]/60 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#2B2E33] dark:text-white">
                            Inspector Snag ({snag.createdByName || 'Inspector'})
                          </span>
                          <span className="text-neutral-500">
                            {formatDateGB(snag.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-[#2B2E33] dark:text-neutral-200">
                          {snag.description}
                        </p>
                        {beforePh.length > 0 ? (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {beforePh.map((ph) => (
                              <button
                                key={ph.id}
                                type="button"
                                onClick={() => onOpenSnag(snag)}
                                className="w-24 h-20 rounded overflow-hidden border border-neutral-300 dark:border-neutral-700 cursor-pointer"
                              >
                                <img
                                  src={ph.thumbPath || ph.storagePath}
                                  alt="Inspector Before"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="text-xs text-neutral-400">
                            No inspector photo attached
                          </div>
                        )}
                      </div>

                      {/* Right: Contractor De-snagging & Close-out */}
                      <div className="p-3.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#F4F3F1]/40 dark:bg-[#181A1D]/60 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#2B2E33] dark:text-white">
                            Contractor Close-out ({contractorName})
                          </span>
                          {snag.rectifiedAt && (
                            <span className="text-neutral-500">
                              {formatDateGB(snag.rectifiedAt)}
                            </span>
                          )}
                        </div>
                        {snag.actionTaken ? (
                          <p className="text-xs text-[#2E7D32] font-medium">
                            {snag.actionTaken}
                          </p>
                        ) : (
                          <p className="text-xs text-neutral-400">
                            Awaiting contractor rectification &amp; close-out
                            photo
                          </p>
                        )}
                        {afterPh.length > 0 ? (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {afterPh.map((ph) => (
                              <button
                                key={ph.id}
                                type="button"
                                onClick={() => onOpenSnag(snag)}
                                className="w-24 h-20 rounded overflow-hidden border-2 border-[#2E7D32] cursor-pointer"
                              >
                                <img
                                  src={ph.thumbPath || ph.storagePath}
                                  alt="Contractor Close-out"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="text-xs text-neutral-400">
                            No close-out photo uploaded yet
                          </div>
                        )}
                        {snag.status === 'closed' && snag.verifiedByName && (
                          <div className="text-[11px] font-semibold text-[#2E7D32] pt-1">
                            Verified &amp; closed by {snag.verifiedByName}{' '}
                            {snag.closedAt
                              ? `on ${formatDateGB(snag.closedAt)}`
                              : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: REPORTS & SIGN-OFF */}
      {subTab === 'reports' && onSaveSignoff && onTriggerDigest && (
        <ReportsAndSignoffModule
          project={activeProject}
          snags={validSnags}
          photos={photos}
          organisations={organisations}
          locations={locations}
          signoffs={signoffs}
          currentUserFullName={currentUserFullName}
          onSaveSignoff={onSaveSignoff}
          onTriggerDigest={onTriggerDigest}
        />
      )}

      {/* Quick Reject Rectification Modal */}
      {rejectingSnag && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full max-w-md p-6 space-y-4 shadow-xl">
            <h2 className="text-lg font-bold text-[#2B2E33] dark:text-white">
              Reject {rejectingSnag.no}
            </h2>
            <form onSubmit={handleQuickRejectSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Reason
                </label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full p-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectingSnag(null)}
                  className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busySnagId === rejectingSnag.id}
                  className="min-h-[38px] px-4 py-1.5 rounded bg-[#B3261E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Quality Issue Modal */}
      {showAddQualityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full max-w-lg p-6 space-y-4 shadow-xl my-8">
            <h2 className="text-lg font-bold text-[#2B2E33] dark:text-white">
              Add quality issue
            </h2>

            {qError && (
              <div className="p-3 rounded border border-[#B3261E] bg-[#B3261E]/10 text-xs text-[#B3261E]">
                {qError}
              </div>
            )}

            <form
              onSubmit={handleCreateQualityIssueSubmit}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Discipline
                  </label>
                  <select
                    value={qDiscipline}
                    onChange={(e) =>
                      setQDiscipline(e.target.value as DisciplineType)
                    }
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  >
                    <option value="civil">Civil</option>
                    <option value="mep">MEP</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Category
                  </label>
                  <select
                    value={qCategory}
                    onChange={(e) =>
                      setQCategory(e.target.value as SnagCategory)
                    }
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  >
                    <option value="A">Category A</option>
                    <option value="B">Category B</option>
                    <option value="C">Category C</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Building
                  </label>
                  <select
                    value={qBuildingId}
                    onChange={(e) => {
                      setQBuildingId(e.target.value);
                      const firstLvl =
                        locations.find(
                          (l) =>
                            l.type === 'level' && l.parentId === e.target.value
                        )?.id || '';
                      setQLevelId(firstLvl);
                    }}
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  >
                    <option value="">—</option>
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Level
                  </label>
                  <select
                    value={qLevelId}
                    onChange={(e) => setQLevelId(e.target.value)}
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  >
                    <option value="">—</option>
                    {levelsForBuilding.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Area
                  </label>
                  <input
                    type="text"
                    required
                    value={qArea}
                    onChange={(e) => setQArea(e.target.value)}
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Trade
                  </label>
                  <select
                    value={qTradeCode}
                    onChange={(e) => setQTradeCode(e.target.value)}
                    className="w-full h-10 px-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                  >
                    {trades
                      .filter((t) => t.discipline === qDiscipline)
                      .map((t) => (
                        <option key={t.code} value={t.code}>
                          {t.code} — {t.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Contractor
                </label>
                <select
                  value={qContractorId}
                  onChange={(e) => setQContractorId(e.target.value)}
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
                  Description
                </label>
                <textarea
                  required
                  rows={3}
                  value={qDescription}
                  onChange={(e) => setQDescription(e.target.value)}
                  className="w-full p-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Photos
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="min-h-[38px] px-3.5 py-1.5 rounded border border-dashed border-neutral-400 dark:border-neutral-600 text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:border-[#CF641F]">
                    <Camera className="w-3.5 h-3.5 text-[#CF641F]" />
                    <span>Upload photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleUploadQualityPhoto}
                      className="hidden"
                    />
                  </label>
                  {qPhotos.map((ph, idx) => (
                    <div
                      key={idx}
                      className="relative w-12 h-12 rounded overflow-hidden border border-neutral-300"
                    >
                      <img
                        src={ph.thumbPath}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddQualityModal(false)}
                  className="min-h-[38px] px-4 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={qSaving}
                  className="min-h-[38px] px-4 py-1.5 rounded bg-[#CF641F] hover:bg-[#b55518] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
