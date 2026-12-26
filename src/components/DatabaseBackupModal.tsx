import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FolderArchive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  downloadDatabaseExcelBackup,
  downloadDatabaseJsonBackup,
  downloadDatabaseSqlBackup,
  type DatabaseBackupPayload,
} from '../lib/databaseBackup.ts';

interface DatabaseBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onFetchBackup: () => Promise<DatabaseBackupPayload>;
  onDownloadSourceZip: (includeDatabase: boolean) => Promise<void>;
}

const TABLE_LABELS: { key: keyof DatabaseBackupPayload['tables']; label: string }[] = [
  { key: 'projects', label: 'Projects' },
  { key: 'snags', label: 'Snags' },
  { key: 'snagPhotos', label: 'Photos' },
  { key: 'organisations', label: 'Companies' },
  { key: 'profiles', label: 'Users' },
  { key: 'locations', label: 'Locations' },
  { key: 'snagEvents', label: 'History Events' },
  { key: 'signoffs', label: 'Sign-offs' },
  { key: 'extensionRequests', label: 'Extensions' },
  { key: 'trades', label: 'Trades' },
  { key: 'numberBlocks', label: 'Number Blocks' },
  { key: 'notifications', label: 'Notifications' },
];

export const DatabaseBackupModal: React.FC<DatabaseBackupModalProps> = ({
  isOpen,
  onClose,
  onFetchBackup,
  onDownloadSourceZip,
}) => {
  const [backup, setBackup] = useState<DatabaseBackupPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [zipBusy, setZipBusy] = useState<'complete' | 'source' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);
  const [lastDownloaded, setLastDownloaded] = useState<string | null>(null);

  const loadSnapshot = async () => {
    setIsLoading(true);
    setError(null);
    setZipError(null);
    setLastDownloaded(null);
    try {
      const data = await onFetchBackup();
      setBackup(data);
    } catch (err: any) {
      setError(err?.message || 'Could not load database backup snapshot.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleZipDownload = async (includeDatabase: boolean) => {
    setZipBusy(includeDatabase ? 'complete' : 'source');
    setZipError(null);
    setLastDownloaded(null);
    try {
      await onDownloadSourceZip(includeDatabase);
      setLastDownloaded(
        includeDatabase
          ? 'Downloaded complete ZIP folder (all project source files + live database backup).'
          : 'Downloaded project source code ZIP folder.'
      );
    } catch (err: any) {
      setZipError(err?.message || 'Could not generate project ZIP download.');
    } finally {
      setZipBusy(null);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadSnapshot();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const totalRecords = backup
    ? Object.values(backup.counts || {}).reduce((sum, n) => sum + Number(n || 0), 0)
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-[#2B2E33] text-white flex items-center justify-between border-b border-neutral-700">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#CF641F] flex items-center justify-center">
              <Database className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold">Project &amp; Database Backup</h2>
              <p className="text-xs text-neutral-300">
                Download your full software folder and live database to your computer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-neutral-700 text-neutral-300 hover:text-white cursor-pointer"
            aria-label="Close backup modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Status messages */}
          {lastDownloaded && (
            <div className="p-3 rounded-lg bg-[#2E7D32]/15 border border-[#2E7D32]/40 text-[#2E7D32] text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{lastDownloaded}</span>
            </div>
          )}

          {zipError && (
            <div className="p-3 rounded-lg border border-[#B3261E] bg-[#B3261E]/10 text-[#B3261E] text-xs font-medium">
              {zipError}
            </div>
          )}

          {/* One-Click Full Project Folder Download */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-neutral-500">
              One-Click Complete Folder (.zip)
            </div>

            <button
              type="button"
              disabled={zipBusy !== null}
              onClick={() => handleZipDownload(true)}
              className="w-full p-4 rounded-lg bg-[#CF641F] hover:bg-[#b55518] disabled:opacity-60 text-white transition-colors flex items-center justify-between gap-4 text-left cursor-pointer shadow-sm"
            >
              <div className="flex items-center gap-3">
                {zipBusy === 'complete' ? (
                  <Loader2 className="w-6 h-6 animate-spin shrink-0" />
                ) : (
                  <FolderArchive className="w-6 h-6 shrink-0" />
                )}
                <div>
                  <div className="text-sm font-bold">
                    {zipBusy === 'complete'
                      ? 'Building complete ZIP folder…'
                      : 'Download Everything (.zip) — Code + Database'}
                  </div>
                  <div className="text-xs text-orange-100">
                    All software source files plus live database JSON inside one ready-to-save folder
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              disabled={zipBusy !== null}
              onClick={() => handleZipDownload(false)}
              className="w-full p-3.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-[#181A1D] disabled:opacity-60 transition-colors flex items-center justify-between gap-4 text-left cursor-pointer"
            >
              <div className="flex items-center gap-3">
                {zipBusy === 'source' ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[#CF641F] shrink-0" />
                ) : (
                  <FolderArchive className="w-5 h-5 text-[#2B2E33] dark:text-neutral-200 shrink-0" />
                )}
                <div>
                  <div className="text-sm font-bold text-[#2B2E33] dark:text-white">
                    {zipBusy === 'source' ? 'Packaging source code…' : 'Project Source Code Only (.zip)'}
                  </div>
                  <div className="text-xs text-neutral-500">
                    All React, server, config, and asset files (excludes node_modules &amp; secrets)
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 text-neutral-500 shrink-0" />
            </button>
          </div>

          {isLoading ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-neutral-500">
              <Loader2 className="w-6 h-6 animate-spin text-[#CF641F]" />
              <div className="text-xs font-semibold">Loading live database summary…</div>
            </div>
          ) : error ? (
            <div className="p-4 rounded-lg border border-[#B3261E] bg-[#B3261E]/10 text-[#B3261E] text-xs flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={loadSnapshot}
                className="px-3 py-1.5 rounded bg-[#B3261E] text-white font-bold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          ) : (
            backup && (
              <>
                {/* Snapshot Summary */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#F4F3F1] dark:bg-[#181A1D] border border-neutral-200 dark:border-neutral-800">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-[#2B2E33] dark:text-white">
                      {totalRecords} total records across 13 tables
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      Snapshot ready · {new Date(backup.exportedAt).toLocaleString('en-GB')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={loadSnapshot}
                    className="min-h-[34px] px-3 py-1 rounded border border-neutral-300 dark:border-neutral-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-white dark:hover:bg-[#23262B] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refresh</span>
                  </button>
                </div>

                {/* Record Counts Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {TABLE_LABELS.map((item) => (
                    <div
                      key={item.key}
                      className="p-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#181A1D]"
                    >
                      <div className="text-[11px] text-neutral-500 font-medium">{item.label}</div>
                      <div className="text-lg font-bold font-mono text-[#2B2E33] dark:text-white tabular-nums">
                        {backup.counts[item.key] ?? 0}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Database-Only Download Options */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                    Database-Only Export Formats
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      downloadDatabaseJsonBackup(backup);
                      setLastDownloaded('Downloaded full JSON backup to your computer.');
                    }}
                    className="w-full p-4 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-[#181A1D] transition-colors flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <FileJson className="w-6 h-6 text-[#CF641F] shrink-0" />
                      <div>
                        <div className="text-sm font-bold text-[#2B2E33] dark:text-white">
                          Full Database Backup (.json)
                        </div>
                        <div className="text-xs text-neutral-500">
                          Complete database snapshot including all tables and embedded photo data
                        </div>
                      </div>
                    </div>
                    <Download className="w-4 h-4 text-[#CF641F] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      downloadDatabaseExcelBackup(backup);
                      setLastDownloaded('Downloaded multi-sheet Excel (.xlsx) backup.');
                    }}
                    className="w-full p-4 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-[#181A1D] transition-colors flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <FileSpreadsheet className="w-6 h-6 text-[#2E7D32] shrink-0" />
                      <div>
                        <div className="text-sm font-bold text-[#2B2E33] dark:text-white">
                          Excel Workbook (.xlsx)
                        </div>
                        <div className="text-xs text-neutral-500">
                          Separate sheet for every table — easy to open and review in Excel
                        </div>
                      </div>
                    </div>
                    <Download className="w-4 h-4 text-neutral-500 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      downloadDatabaseSqlBackup(backup);
                      setLastDownloaded('Downloaded PostgreSQL (.sql) data dump.');
                    }}
                    className="w-full p-4 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-[#181A1D] transition-colors flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <FileCode2 className="w-6 h-6 text-[#2F5E9E] shrink-0" />
                      <div>
                        <div className="text-sm font-bold text-[#2B2E33] dark:text-white">
                          PostgreSQL Dump (.sql)
                        </div>
                        <div className="text-xs text-neutral-500">
                          SQL INSERT archive for restoring into PostgreSQL, Cloud SQL, or Supabase
                        </div>
                      </div>
                    </div>
                    <Download className="w-4 h-4 text-neutral-500 shrink-0" />
                  </button>
                </div>

                {/* Security Note */}
                <div className="p-3 rounded-lg bg-[#F4F3F1] dark:bg-[#181A1D] border border-neutral-200 dark:border-neutral-800 flex items-start gap-2.5 text-[11px] text-neutral-600 dark:text-neutral-300">
                  <ShieldCheck className="w-4 h-4 text-[#2E7D32] shrink-0 mt-0.5" />
                  <span>
                    Secret .env files, private keys, node_modules, and user passwords are automatically excluded for safety.
                  </span>
                </div>
              </>
            )
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-neutral-200 dark:border-neutral-800 flex justify-end bg-[#F4F3F1] dark:bg-[#181A1D]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#2B2E33] hover:bg-neutral-700 text-white text-xs font-bold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
