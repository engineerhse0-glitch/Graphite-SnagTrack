import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckSquare,
  Filter,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Search,
  Square,
  X,
} from 'lucide-react';
import {
  type SnagRecord,
  type SnagPhoto,
  type LocationNode,
  type TradeItem,
  type Organisation,
  formatDateGB,
  isSnagOverdue,
  getStatusLabel,
} from '../types.ts';
import { compressAndStampPhoto } from '../lib/dexieDb.ts';

interface SnagRegisterModuleProps {
  snags: SnagRecord[];
  photos: SnagPhoto[];
  locations: LocationNode[];
  trades: TradeItem[];
  organisations: Organisation[];
  userRole: string;
  userOrganisationId: string | null;
  onOpenSnag: (snag: SnagRecord) => void;
  onOpenNewSnag: () => void;
  onBulkRectify: (params: {
    snagIds: string[];
    actionTaken: string;
    afterPhotos: { storagePath: string; thumbPath: string; takenAt: string }[];
  }) => Promise<void>;
}

export const SnagRegisterModule: React.FC<SnagRegisterModuleProps> = ({
  snags,
  photos,
  locations,
  trades,
  organisations,
  userRole,
  userOrganisationId,
  onOpenSnag,
  onOpenNewSnag,
  onBulkRectify,
}) => {
  // Filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [buildingFilter, setBuildingFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [tradeFilter, setTradeFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [actionByFilter, setActionByFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);

  // Pagination for 5,000+ snag performance
  const [page, setPage] = useState(1);
  const pageSize = 25;

  // Bulk contractor rectification selection
  const [selectedSnagIds, setSelectedSnagIds] = useState<string[]>([]);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkActionTaken, setBulkActionTaken] = useState('');
  const [bulkAfterPhotos, setBulkAfterPhotos] = useState<
    { storagePath: string; thumbPath: string; takenAt: string }[]
  >([]);
  const [isBulkBusy, setIsBulkBusy] = useState(false);

  const locMap = useMemo(() => new Map(locations.map((l) => [l.id, l.name])), [locations]);
  const orgMap = useMemo(() => new Map(organisations.map((o) => [o.id, o.name])), [organisations]);

  const buildings = useMemo(
    () => locations.filter((l) => l.type === 'building'),
    [locations]
  );
  const levels = useMemo(
    () =>
      locations.filter(
        (l) => l.type === 'level' && (buildingFilter === 'all' || l.parentId === buildingFilter)
      ),
    [locations, buildingFilter]
  );

  // Filter & Sort Snags
  const filteredSnags = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    const list = snags.filter((s) => {
      if (s.voided) return false;
      if (userRole === 'con' && userOrganisationId && s.actionByOrgId !== userOrganisationId) {
        return false;
      }

      if (disciplineFilter !== 'all' && s.discipline !== disciplineFilter) return false;

      if (statusFilter === 'open_incl_reopened') {
        if (s.status !== 'open' && s.status !== 'rejected') return false;
      } else if (statusFilter === 'awaiting_verification') {
        if (s.status !== 'rectified') return false;
      } else if (statusFilter === 'overdue') {
        if (!isSnagOverdue(s)) return false;
      } else if (statusFilter !== 'all' && s.status !== statusFilter) {
        return false;
      }

      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (buildingFilter !== 'all' && s.buildingId !== buildingFilter) return false;
      if (levelFilter !== 'all' && s.levelId !== levelFilter) return false;
      if (tradeFilter !== 'all' && s.tradeCode !== tradeFilter) return false;
      if (sourceFilter !== 'all' && s.source !== sourceFilter) return false;
      if (actionByFilter !== 'all' && s.actionByOrgId !== actionByFilter) return false;

      if (dateFrom && s.createdAt.split('T')[0] < dateFrom) return false;
      if (dateTo && s.createdAt.split('T')[0] > dateTo) return false;

      if (q) {
        const hay = `${s.no} ${s.description} ${s.area} ${s.grid} ${s.tradeCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    // Contractors see "My Snags" sorted Overdue first, then Category A, B, C
    return list.sort((a, b) => {
      const aOver = isSnagOverdue(a) ? 0 : 1;
      const bOver = isSnagOverdue(b) ? 0 : 1;
      if (aOver !== bOver) return aOver - bOver;
      if (a.category !== b.category) return a.category.localeCompare(b.category);
      return a.no.localeCompare(b.no);
    });
  }, [
    snags,
    userRole,
    userOrganisationId,
    searchQuery,
    disciplineFilter,
    statusFilter,
    categoryFilter,
    buildingFilter,
    levelFilter,
    tradeFilter,
    sourceFilter,
    actionByFilter,
    dateFrom,
    dateTo,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredSnags.length / pageSize));
  const paginatedSnags = useMemo(
    () => filteredSnags.slice((page - 1) * pageSize, page * pageSize),
    [filteredSnags, page]
  );

  const toggleSelectSnag = (id: string) => {
    setSelectedSnagIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setDisciplineFilter('all');
    setStatusFilter('all');
    setCategoryFilter('all');
    setBuildingFilter('all');
    setLevelFilter('all');
    setTradeFilter('all');
    setSourceFilter('all');
    setActionByFilter('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  return (
    <div className="space-y-4">
      {/* Header & Search Bar */}
      <div className="bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#2B2E33] dark:text-white">
              {userRole === 'con' ? 'My snags' : 'Snag register'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {userRole === 'con' && selectedSnagIds.length > 0 && (
              <button
                type="button"
                onClick={() => setShowBulkModal(true)}
                className="min-h-[44px] px-4 py-2 rounded-md bg-[#2E7D32] text-white text-xs font-bold hover:bg-green-800 transition-colors cursor-pointer"
              >
                Bulk Submit Rectification ({selectedSnagIds.length})
              </button>
            )}

            <button
              type="button"
              onClick={onOpenNewSnag}
              className="min-h-[44px] px-4 py-2 rounded-md bg-[#CF641F] text-white text-xs font-bold hover:bg-[#b55518] transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{userRole === 'con' ? 'Raise Self-Inspection Snag' : 'New Snag'}</span>
            </button>
          </div>
        </div>

        {/* Primary Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          {/* Free text search */}
          <div className="lg:col-span-4 relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search No (C-0001), description, area, grid..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-[#F4F3F1]/60 dark:bg-[#181A1D] text-xs"
            />
          </div>

          {/* Discipline */}
          <div className="lg:col-span-2">
            <select
              value={disciplineFilter}
              onChange={(e) => {
                setDisciplineFilter(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-semibold"
            >
              <option value="all">All Disciplines</option>
              <option value="civil">Civil (C-xxxx)</option>
              <option value="mep">MEP (M-xxxx)</option>
            </select>
          </div>

          {/* Status Filter incl. Open incl. reopened, Awaiting verification, Overdue */}
          <div className="lg:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-semibold"
            >
              <option value="all">All Statuses</option>
              <option value="open_incl_reopened">Open (incl. Reopened)</option>
              <option value="awaiting_verification">Awaiting Verification</option>
              <option value="overdue">Overdue Only</option>
              <option value="rejected">Reopened Only (Code R)</option>
              <option value="closed">Closed (Code C)</option>
            </select>
          </div>

          {/* Category */}
          <div className="lg:col-span-1">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="w-full min-h-[42px] px-2.5 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs font-semibold"
            >
              <option value="all">Cat: All</option>
              <option value="A">Cat. A</option>
              <option value="B">Cat. B</option>
              <option value="C">Cat. C</option>
            </select>
          </div>

          {/* More Filters Toggle & Reset */}
          <div className="lg:col-span-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5 text-[#CF641F]" />
              <span>Filters</span>
            </button>
            <button
              type="button"
              onClick={resetAllFilters}
              title="Reset all filters"
              className="min-h-[42px] px-2.5 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Advanced Filter Row (Building, Level, Trade, Source, Action By, Date Range) */}
        {showAdvancedFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <select
              value={buildingFilter}
              onChange={(e) => {
                setBuildingFilter(e.target.value);
                setLevelFilter('all');
              }}
              className="min-h-[38px] px-2.5 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
            >
              <option value="all">All Buildings</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="min-h-[38px] px-2.5 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
            >
              <option value="all">All Levels</option>
              {levels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            <select
              value={tradeFilter}
              onChange={(e) => setTradeFilter(e.target.value)}
              className="min-h-[38px] px-2.5 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
            >
              <option value="all">All Trades</option>
              {trades.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.code} — {t.name}
                </option>
              ))}
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="min-h-[38px] px-2.5 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
            >
              <option value="all">All Sources</option>
              <option value="consultant">Consultant Inspection</option>
              <option value="contractor">Contractor Self-Inspection</option>
            </select>

            <select
              value={actionByFilter}
              onChange={(e) => setActionByFilter(e.target.value)}
              className="min-h-[38px] px-2.5 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-xs"
            >
              <option value="all">All Action Organisations</option>
              {organisations
                .filter((o) => o.type === 'Contractor' || o.type === 'Subcontractor')
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
            </select>

            <div className="grid grid-cols-2 gap-1">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="min-h-[38px] px-1.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-[11px]"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="min-h-[38px] px-1.5 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-[11px]"
              />
            </div>
          </div>
        )}
      </div>

      {/* DESKTOP TABLE VIEW (min-width 820px) */}
      <div className="hidden min-[820px]:block bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#2B2E33] text-white font-semibold">
                {userRole === 'con' && <th className="py-3 px-3 w-9 text-center">Sel</th>}
                <th className="py-3 px-3">No</th>
                <th className="py-3 px-3">Cat</th>
                <th className="py-3 px-3">Location / Area / Grid</th>
                <th className="py-3 px-3">Trade</th>
                <th className="py-3 px-3">Defect Description</th>
                <th className="py-3 px-3">Action By</th>
                <th className="py-3 px-3">Target Date</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Photos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 tabular-nums">
              {paginatedSnags.length === 0 ? (
                <tr>
                  <td
                    colSpan={userRole === 'con' ? 10 : 9}
                    className="py-12 text-center text-sm text-neutral-500"
                  >
                    No snags match the current filter criteria.
                  </td>
                </tr>
              ) : (
                paginatedSnags.map((s) => {
                  const overdue = isSnagOverdue(s);
                  const bldg = s.buildingId ? locMap.get(s.buildingId) || '' : '';
                  const lvl = s.levelId ? locMap.get(s.levelId) || '' : '';
                  const snagPhotoList = photos.filter((p) => p.snagId === s.id);
                  const bPhotos = snagPhotoList.filter((p) => p.stage === 'before');
                  const aPhotos = snagPhotoList.filter((p) => p.stage === 'after');
                  const bCount = bPhotos.length;
                  const aCount = aPhotos.length;
                  const canBulkSelect =
                    userRole === 'con' && (s.status === 'open' || s.status === 'rejected');
                  const isSelected = selectedSnagIds.includes(s.id);

                  const catBg =
                    s.category === 'A'
                      ? 'bg-[#B3261E] text-white'
                      : s.category === 'B'
                      ? 'bg-[#CF641F] text-white'
                      : 'bg-[#7E848B] text-white';

                  const statusTextColor =
                    s.status === 'closed'
                      ? 'text-[#2E7D32] font-bold'
                      : s.status === 'rectified'
                      ? 'text-[#2F5E9E] font-bold'
                      : s.status === 'rejected'
                      ? 'text-[#B3261E] font-bold'
                      : 'text-[#B86A00] font-bold';

                  return (
                    <tr
                      key={s.id}
                      onClick={() => onOpenSnag(s)}
                      className="hover:bg-[#FBEFE6]/40 dark:hover:bg-neutral-800/50 cursor-pointer transition-colors"
                    >
                      {userRole === 'con' && (
                        <td
                          className="py-3 px-3 text-center"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (canBulkSelect) toggleSelectSnag(s.id);
                          }}
                        >
                          {canBulkSelect && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {}}
                              className="rounded accent-[#CF641F] cursor-pointer"
                            />
                          )}
                        </td>
                      )}
                      <td className="py-3 px-3 font-mono font-bold text-[#2B2E33] dark:text-white whitespace-nowrap">
                        {s.no}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block w-6 text-center py-0.5 rounded font-bold ${catBg}`}
                        >
                          {s.category}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#2B2E33] dark:text-white">
                          {s.area || 'General'} {s.grid ? `· Grid ${s.grid}` : ''}
                        </div>
                        <div className="text-[11px] text-neutral-500 truncate max-w-[200px]">
                          {[bldg.split('(')[0], lvl.split('—')[0]].filter(Boolean).join(' > ')}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold">{s.tradeCode}</td>
                      <td className="py-3 px-3 max-w-xs">
                        <p className="line-clamp-2 text-neutral-800 dark:text-neutral-200">
                          {s.description}
                        </p>
                        {s.status === 'rejected' && s.rejectionRemark && (
                          <p className="text-[11px] text-[#B3261E] font-medium line-clamp-1 mt-0.5">
                            Rejected: {s.rejectionRemark}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-neutral-600 dark:text-neutral-300">
                        {s.actionByOrgId ? orgMap.get(s.actionByOrgId) || '—' : '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-medium">{formatDateGB(s.targetDate)}</div>
                        {overdue && (
                          <div className="text-[10px] font-bold text-[#B3261E]">OVERDUE</div>
                        )}
                      </td>
                      <td className={`py-3 px-3 whitespace-nowrap ${statusTextColor}`}>
                        <div>{getStatusLabel(s.status)}</div>
                        {userRole === 'con' && (s.status === 'open' || s.status === 'rejected') && (
                          <span className="mt-1 inline-block px-2 py-0.5 rounded bg-[#CF641F] text-white text-[10px] font-bold">
                            Rectify + Attach Photo &rarr;
                          </span>
                        )}
                        {userRole !== 'con' && s.status === 'rectified' && (
                          <span className="mt-1 inline-block px-2 py-0.5 rounded bg-[#2E7D32] text-white text-[10px] font-bold">
                            Accept / De-Snag &rarr;
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {bPhotos[0] && (
                            <img
                              src={bPhotos[0].thumbPath || bPhotos[0].storagePath}
                              alt="Before"
                              referrerPolicy="no-referrer"
                              title="Before Photo (Inspector)"
                              className="w-10 h-8 object-cover rounded border border-[#B3261E]"
                            />
                          )}
                          {aPhotos[0] && (
                            <img
                              src={aPhotos[0].thumbPath || aPhotos[0].storagePath}
                              alt="After"
                              referrerPolicy="no-referrer"
                              title="Close-Out / After Photo (Contractor)"
                              className="w-10 h-8 object-cover rounded border border-[#2E7D32]"
                            />
                          )}
                          <span className="font-mono text-[11px] text-neutral-600 dark:text-neutral-400">
                            B:{bCount}/A:{aCount}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs">
            <span className="text-neutral-500 tabular-nums">
              Showing {(page - 1) * pageSize + 1}–
              {Math.min(filteredSnags.length, page * pageSize)} of {filteredSnags.length} snags
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="font-semibold tabular-nums">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* PHONE / FIELD CARD LIST VIEW (< 820px, large 44px+ touch targets for gloved hands) */}
      <div className="min-[820px]:hidden space-y-3">
        {paginatedSnags.map((s) => {
          const overdue = isSnagOverdue(s);
          const lvl = s.levelId ? locMap.get(s.levelId) || '' : '';
          const snagPhotoList = photos.filter((p) => p.snagId === s.id);
          const bCount = snagPhotoList.filter((p) => p.stage === 'before').length;
          const aCount = snagPhotoList.filter((p) => p.stage === 'after').length;

          return (
            <div
              key={s.id}
              onClick={() => onOpenSnag(s)}
              className="bg-white dark:bg-[#23262B] border border-neutral-300 dark:border-neutral-700 rounded-lg p-4 space-y-2.5 shadow-xs active:bg-[#FBEFE6]/40 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-bold">
                  <span className="font-mono text-sm text-[#2B2E33] dark:text-white">{s.no}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      s.category === 'A'
                        ? 'text-[#B3261E]'
                        : s.category === 'B'
                        ? 'text-[#CF641F]'
                        : 'text-[#7E848B]'
                    }
                  >
                    Cat. {s.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{s.tradeCode}</span>
                </div>
                <span
                  className={`font-bold ${
                    s.status === 'closed'
                      ? 'text-[#2E7D32]'
                      : s.status === 'rectified'
                      ? 'text-[#2F5E9E]'
                      : s.status === 'rejected'
                      ? 'text-[#B3261E]'
                      : 'text-[#B86A00]'
                  }`}
                >
                  {getStatusLabel(s.status)}
                </span>
              </div>

              <p className="text-sm font-medium text-[#2B2E33] dark:text-white line-clamp-2">
                {s.description}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 tabular-nums">
                <span>
                  {lvl.split('—')[0]} · {s.area}
                </span>
                <span className={overdue ? 'text-[#B3261E] font-bold' : ''}>
                  Due {formatDateGB(s.targetDate)} {overdue ? '· OVERDUE' : ''} · Photos {bCount}/{aCount}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bulk Contractor Rectification Modal */}
      {userRole === 'con' && showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-lg rounded-lg bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-700 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-700 pb-3">
              <h3 className="text-base font-bold text-[#2B2E33] dark:text-white">
                Bulk Submit Rectification ({selectedSnagIds.length} Selected Snags)
              </h3>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="p-1 text-neutral-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={3}
              value={bulkActionTaken}
              onChange={(e) => setBulkActionTaken(e.target.value)}
              placeholder="Describe rectification action applied to all selected snags in this area..."
              className="w-full p-3 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#181A1D] text-sm"
            />

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={async () => {
                  const sampleUrl =
                    '/src/assets/images/snag_concrete_honeycomb_after_1794308092382.jpg';
                  const stamped = await compressAndStampPhoto(sampleUrl, {
                    snagNo: 'BULK-RECT',
                    locationLabel: 'Batch Area Rectification',
                    stage: 'AFTER',
                  });
                  setBulkAfterPhotos([
                    {
                      storagePath: stamped,
                      thumbPath: stamped,
                      takenAt: new Date().toISOString(),
                    },
                  ]);
                }}
                className="px-3 py-2 rounded border border-[#2E7D32] text-[#2E7D32] text-xs font-semibold cursor-pointer"
              >
                + Attach Stamped After Photo ({bulkAfterPhotos.length})
              </button>

              <button
                type="button"
                disabled={!bulkActionTaken.trim() || bulkAfterPhotos.length === 0 || isBulkBusy}
                onClick={async () => {
                  setIsBulkBusy(true);
                  try {
                    await onBulkRectify({
                      snagIds: selectedSnagIds,
                      actionTaken: bulkActionTaken.trim(),
                      afterPhotos: bulkAfterPhotos,
                    });
                    setSelectedSnagIds([]);
                    setBulkActionTaken('');
                    setBulkAfterPhotos([]);
                    setShowBulkModal(false);
                  } finally {
                    setIsBulkBusy(false);
                  }
                }}
                className="px-4 py-2 rounded bg-[#2E7D32] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                Submit All ({selectedSnagIds.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
