import * as XLSX from 'xlsx';

export interface DatabaseBackupPayload {
  version: string;
  app: string;
  exportedAt: string;
  exportedBy: {
    id: string;
    fullName: string;
    email: string;
    role: string;
  };
  source: 'postgresql' | 'server_store' | 'local_store';
  counts: Record<string, number>;
  tables: {
    organisations: Record<string, any>[];
    profiles: Record<string, any>[];
    projects: Record<string, any>[];
    projectMembers: Record<string, any>[];
    locations: Record<string, any>[];
    trades: Record<string, any>[];
    snags: Record<string, any>[];
    snagPhotos: Record<string, any>[];
    snagEvents: Record<string, any>[];
    extensionRequests: Record<string, any>[];
    numberBlocks: Record<string, any>[];
    signoffs: Record<string, any>[];
    notifications: Record<string, any>[];
  };
}

function getBackupDateStamp(isoDate?: string): string {
  const base = isoDate ? isoDate.split('T')[0] : new Date().toISOString().split('T')[0];
  return base.replace(/[^0-9-]/g, '') || 'export';
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Keep Excel cells safely below Excel's 32,767-char cell limit
function sanitizeExcelValue(value: any): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (str.length > 32000) {
    return `[Embedded data truncated for Excel (${str.length} chars) — use .json backup for full data]`;
  }
  return str;
}

function sanitizeRowsForExcel(rows: Record<string, any>[]) {
  return rows.map((row) => {
    const out: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(row)) {
      if (k === 'password') continue;
      out[k] = sanitizeExcelValue(v);
    }
    return out;
  });
}

export function downloadDatabaseJsonBackup(backup: DatabaseBackupPayload) {
  const dateStamp = getBackupDateStamp(backup.exportedAt);
  const jsonText = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, `graphite-db-backup-${dateStamp}.json`);
}

export function downloadDatabaseExcelBackup(backup: DatabaseBackupPayload) {
  const dateStamp = getBackupDateStamp(backup.exportedAt);
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    { Field: 'Application', Value: backup.app },
    { Field: 'Backup Version', Value: backup.version },
    { Field: 'Exported At (UTC)', Value: backup.exportedAt },
    { Field: 'Exported By', Value: `${backup.exportedBy.fullName} (${backup.exportedBy.email})` },
    { Field: 'Data Source', Value: backup.source },
    { Field: 'Note', Value: 'User passwords are excluded from backups for security. Use the .json backup to preserve full embedded photo data.' },
    ...Object.entries(backup.counts).map(([table, count]) => ({
      Field: `Records: ${table}`,
      Value: count,
    })),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');

  const sheetSpecs: { name: string; rows: Record<string, any>[] }[] = [
    { name: 'Projects', rows: backup.tables.projects },
    { name: 'Snags', rows: backup.tables.snags },
    { name: 'Companies', rows: backup.tables.organisations },
    { name: 'Users', rows: backup.tables.profiles },
    { name: 'ProjectMembers', rows: backup.tables.projectMembers },
    { name: 'Locations', rows: backup.tables.locations },
    { name: 'Trades', rows: backup.tables.trades },
    { name: 'Photos', rows: backup.tables.snagPhotos },
    { name: 'HistoryEvents', rows: backup.tables.snagEvents },
    { name: 'Extensions', rows: backup.tables.extensionRequests },
    { name: 'Signoffs', rows: backup.tables.signoffs },
    { name: 'NumberBlocks', rows: backup.tables.numberBlocks },
    { name: 'Notifications', rows: backup.tables.notifications },
  ];

  for (const spec of sheetSpecs) {
    const cleanRows = sanitizeRowsForExcel(spec.rows);
    const ws =
      cleanRows.length > 0
        ? XLSX.utils.json_to_sheet(cleanRows)
        : XLSX.utils.json_to_sheet([{ Info: 'No records' }]);
    XLSX.utils.book_append_sheet(wb, ws, spec.name.slice(0, 31));
  }

  XLSX.writeFile(wb, `graphite-db-backup-${dateStamp}.xlsx`);
}

function toSqlLiteral(value: any, isJsonb = false): string {
  if (value === null || value === undefined) return 'NULL';
  if (isJsonb) {
    const json = typeof value === 'string' ? value : JSON.stringify(value);
    return `'${json.replace(/'/g, "''")}'::jsonb`;
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  const str = value instanceof Date ? value.toISOString() : String(value);
  return `'${str.replace(/'/g, "''")}'`;
}

function camelToSnake(key: string): string {
  return key.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
}

const TABLE_COLUMNS: {
  key: keyof DatabaseBackupPayload['tables'];
  sqlName: string;
  columns: { prop: string; col?: string; jsonb?: boolean }[];
}[] = [
  {
    key: 'organisations',
    sqlName: 'organisations',
    columns: [
      { prop: 'id' },
      { prop: 'name' },
      { prop: 'type' },
      { prop: 'projectManager' },
      { prop: 'phone' },
      { prop: 'email' },
      { prop: 'officeAddress' },
      { prop: 'isDemo' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'profiles',
    sqlName: 'profiles',
    // Password column intentionally omitted for security
    columns: [
      { prop: 'id' },
      { prop: 'uid' },
      { prop: 'username' },
      { prop: 'defaultRole' },
      { prop: 'fullName' },
      { prop: 'email' },
      { prop: 'phone' },
      { prop: 'organisationId' },
      { prop: 'active' },
      { prop: 'twoFactorEnabled' },
      { prop: 'isDemo' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'projects',
    sqlName: 'projects',
    columns: [
      { prop: 'id' },
      { prop: 'name' },
      { prop: 'client' },
      { prop: 'mainContractorOrgId' },
      { prop: 'consultant' },
      { prop: 'contractNo' },
      { prop: 'handoverDate' },
      { prop: 'catDays', jsonb: true },
      { prop: 'logoUrl' },
      { prop: 'weeklyReportEnabled' },
      { prop: 'lastWeeklyReportAt' },
      { prop: 'isDemo' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'projectMembers',
    sqlName: 'project_members',
    columns: [
      { prop: 'id' },
      { prop: 'projectId' },
      { prop: 'userId' },
      { prop: 'role' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'locations',
    sqlName: 'locations',
    columns: [
      { prop: 'id' },
      { prop: 'projectId' },
      { prop: 'parentId' },
      { prop: 'type' },
      { prop: 'name' },
      { prop: 'sortOrder' },
      { prop: 'floorPlanUrl' },
      { prop: 'isDemo' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'trades',
    sqlName: 'trades',
    columns: [
      { prop: 'id' },
      { prop: 'projectId' },
      { prop: 'discipline' },
      { prop: 'code' },
      { prop: 'name' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'snags',
    sqlName: 'snags',
    columns: [
      { prop: 'id' },
      { prop: 'projectId' },
      { prop: 'no' },
      { prop: 'discipline' },
      { prop: 'source' },
      { prop: 'buildingId' },
      { prop: 'levelId' },
      { prop: 'area' },
      { prop: 'grid' },
      { prop: 'tradeCode' },
      { prop: 'description' },
      { prop: 'category' },
      { prop: 'targetDate' },
      { prop: 'actionByOrgId' },
      { prop: 'status' },
      { prop: 'actionTaken' },
      { prop: 'rejectionRemark' },
      { prop: 'verificationRemark' },
      { prop: 'createdBy' },
      { prop: 'createdByName' },
      { prop: 'createdRole' },
      { prop: 'rectifiedAt' },
      { prop: 'closedAt' },
      { prop: 'verifiedBy' },
      { prop: 'verifiedByName' },
      { prop: 'voided' },
      { prop: 'voidReason' },
      { prop: 'clientUuid' },
      { prop: 'deviceId' },
      { prop: 'pinX' },
      { prop: 'pinY' },
      { prop: 'isDemo' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'snagPhotos',
    sqlName: 'snag_photos',
    columns: [
      { prop: 'id' },
      { prop: 'snagId' },
      { prop: 'stage' },
      { prop: 'storagePath' },
      { prop: 'thumbPath' },
      { prop: 'takenAt' },
      { prop: 'takenBy' },
      { prop: 'takenByName' },
      { prop: 'deviceId' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'snagEvents',
    sqlName: 'snag_events',
    columns: [
      { prop: 'id' },
      { prop: 'snagId' },
      { prop: 'action' },
      { prop: 'fromStatus' },
      { prop: 'toStatus' },
      { prop: 'note' },
      { prop: 'userId' },
      { prop: 'userName' },
      { prop: 'role' },
      { prop: 'at' },
      { prop: 'deviceId' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'extensionRequests',
    sqlName: 'extension_requests',
    columns: [
      { prop: 'id' },
      { prop: 'snagId' },
      { prop: 'requestedBy' },
      { prop: 'requestedByName' },
      { prop: 'newDate' },
      { prop: 'reason' },
      { prop: 'status' },
      { prop: 'decidedBy' },
      { prop: 'decidedByName' },
      { prop: 'decidedAt' },
      { prop: 'decisionNote' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'numberBlocks',
    sqlName: 'number_blocks',
    columns: [
      { prop: 'id' },
      { prop: 'projectId' },
      { prop: 'discipline' },
      { prop: 'deviceId' },
      { prop: 'userId' },
      { prop: 'startNo' },
      { prop: 'endNo' },
      { prop: 'nextNo' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'signoffs',
    sqlName: 'signoffs',
    columns: [
      { prop: 'id' },
      { prop: 'projectId' },
      { prop: 'locationId' },
      { prop: 'areaName' },
      { prop: 'stage' },
      { prop: 'role' },
      { prop: 'signerName' },
      { prop: 'userId' },
      { prop: 'signedAt' },
      { prop: 'signatureImagePath' },
      { prop: 'notes' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
  {
    key: 'notifications',
    sqlName: 'notifications',
    columns: [
      { prop: 'id' },
      { prop: 'projectId' },
      { prop: 'recipientUserId' },
      { prop: 'recipientOrgId' },
      { prop: 'recipientRole' },
      { prop: 'type' },
      { prop: 'title' },
      { prop: 'body' },
      { prop: 'snagId' },
      { prop: 'snagNo' },
      { prop: 'read' },
      { prop: 'createdAt' },
      { prop: 'updatedAt' },
    ],
  },
];

export function downloadDatabaseSqlBackup(backup: DatabaseBackupPayload) {
  const dateStamp = getBackupDateStamp(backup.exportedAt);
  const lines: string[] = [
    `-- Graphite SnagTrack PostgreSQL Data Backup`,
    `-- Exported at: ${backup.exportedAt}`,
    `-- Exported by: ${backup.exportedBy.fullName} (${backup.exportedBy.email})`,
    `-- Source: ${backup.source}`,
    `-- Note: User passwords (profiles.password) are excluded for security.`,
    `-- Set passwords after restoring or manage accounts through the Users module.`,
    ``,
    `BEGIN;`,
    ``,
  ];

  for (const spec of TABLE_COLUMNS) {
    const rows = backup.tables[spec.key] || [];
    lines.push(`-- Table: ${spec.sqlName} (${rows.length} rows)`);
    if (rows.length === 0) {
      lines.push('');
      continue;
    }
    const colList = spec.columns.map((c) => `"${c.col || camelToSnake(c.prop)}"`).join(', ');
    for (const row of rows) {
      const vals = spec.columns
        .map((c) => toSqlLiteral(row[c.prop], Boolean(c.jsonb)))
        .join(', ');
      lines.push(
        `INSERT INTO "${spec.sqlName}" (${colList}) VALUES (${vals}) ON CONFLICT DO NOTHING;`
      );
    }
    lines.push('');
  }

  lines.push('COMMIT;');
  lines.push('');

  const blob = new Blob([lines.join('\n')], { type: 'application/sql;charset=utf-8' });
  triggerBlobDownload(blob, `graphite-db-backup-${dateStamp}.sql`);
}
