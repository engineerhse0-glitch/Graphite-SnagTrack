export type RoleType = 'pd' | 're' | 'insp' | 'con';
export type DisciplineType = 'civil' | 'mep';
export type SnagCategory = 'A' | 'B' | 'C';
export type SnagStatus = 'open' | 'rectified' | 'closed' | 'rejected';

export interface Organisation {
  id: string;
  name: string;
  type: 'Consultant' | 'Contractor' | 'Subcontractor' | 'Client';
  projectManager?: string;
  phone?: string;
  email?: string;
  officeAddress?: string;
  isDemo: boolean;
}

export interface Profile {
  id: string;
  uid: string;
  username: string;
  defaultRole: RoleType;
  fullName: string;
  email: string;
  phone: string;
  organisationId: string | null;
  active: boolean;
  twoFactorEnabled: boolean;
  isDemo: boolean;
  hasPasswordSet?: boolean;
  invitePending?: boolean;
}

export interface Project {
  id: string;
  name: string;
  client: string;
  mainContractorOrgId: string | null;
  consultant: string;
  contractNo: string;
  handoverDate: string;
  catDays: { A: number; B: number; C: number };
  logoUrl: string;
  weeklyReportEnabled: boolean;
  lastWeeklyReportAt?: string | null;
  status?: 'Active' | 'Closed';
  isDemo: boolean;
}

export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  role: RoleType;
}

export interface LocationNode {
  id: string;
  projectId: string;
  parentId: string | null;
  type: 'building' | 'level' | 'area' | 'grid';
  name: string;
  sortOrder: number;
  floorPlanUrl: string;
}

export interface InitialSnagLocationPin {
  buildingId?: string;
  levelId?: string;
  area?: string;
  grid?: string;
  discipline?: DisciplineType;
  tradeCode?: string;
  actionByOrgId?: string | null;
  pinX: number;
  pinY: number;
}

export interface TradeItem {
  id: string;
  projectId: string | null;
  discipline: DisciplineType;
  code: string;
  name: string;
}

export interface SnagRecord {
  id: string;
  projectId: string;
  no: string;
  discipline: DisciplineType;
  source: 'consultant' | 'contractor';
  buildingId: string | null;
  levelId: string | null;
  area: string;
  grid: string;
  tradeCode: string;
  description: string;
  category: SnagCategory;
  targetDate: string;
  actionByOrgId: string | null;
  status: SnagStatus;
  actionTaken: string;
  rejectionRemark: string;
  verificationRemark: string;
  createdBy: string | null;
  createdByName: string;
  createdRole: string;
  rectifiedAt: string | null;
  closedAt: string | null;
  verifiedBy: string | null;
  verifiedByName: string;
  voided: boolean;
  voidReason: string;
  clientUuid: string;
  deviceId: string;
  pinX: number | null;
  pinY: number | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SnagPhoto {
  id: string;
  snagId: string;
  stage: 'before' | 'after';
  storagePath: string;
  thumbPath: string;
  takenAt: string;
  takenBy: string | null;
  takenByName: string;
  deviceId: string;
}

export interface SnagEvent {
  id: string;
  snagId: string;
  action: string;
  fromStatus: string;
  toStatus: string;
  note: string;
  userId: string | null;
  userName: string;
  role: string;
  at: string;
  deviceId: string;
}

export interface ExtensionRequest {
  id: string;
  snagId: string;
  requestedBy: string | null;
  requestedByName: string;
  newDate: string;
  reason: string;
  status: 'pending' | 'approved' | 'declined';
  decidedBy: string | null;
  decidedByName: string;
  decidedAt: string | null;
  decisionNote: string;
  createdAt: string;
}

export interface NumberBlock {
  id: string;
  projectId: string;
  discipline: DisciplineType;
  deviceId: string;
  userId: string | null;
  startNo: number;
  endNo: number;
  nextNo: number;
}

export interface SignoffRecord {
  id: string;
  projectId: string;
  locationId: string | null;
  areaName: string;
  stage: 'joint_snagging' | 'de_snagging';
  role: 'contractor_rep' | 'consultant_insp' | 'resident_engineer' | 'client_rep';
  signerName: string;
  userId: string | null;
  signedAt: string;
  signatureImagePath: string;
  notes: string;
}

export interface NotificationItem {
  id: string;
  projectId: string | null;
  recipientUserId: string | null;
  recipientOrgId: string | null;
  recipientRole: string;
  type: string;
  title: string;
  body: string;
  snagId: string | null;
  snagNo: string;
  read: boolean;
  createdAt: string;
}

export interface WorkspaceBundle {
  currentUser: Profile;
  currentOrganisation: Organisation | null;
  memberships: ProjectMember[];
  organisations: Organisation[];
  profiles: Profile[];
  projects: Project[];
  projectMembers: ProjectMember[];
  locations: LocationNode[];
  trades: TradeItem[];
  snags: SnagRecord[];
  photos: SnagPhoto[];
  events: SnagEvent[];
  extensionRequests: ExtensionRequest[];
  signoffs: SignoffRecord[];
  numberBlocks: NumberBlock[];
  notifications: NotificationItem[];
  hasDemoData: boolean;
}

// British English Date Formatter: DD MMM YYYY (e.g., 10 Nov 2026)
const MONTHS_GB = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDateGB(dateInput?: string | Date | null): string {
  if (!dateInput) return '—';
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return String(dateInput);
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTHS_GB[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatDateTimeGB(dateInput?: string | Date | null): string {
  if (!dateInput) return '—';
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return String(dateInput);
  const datePart = formatDateGB(d);
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${datePart}, ${hours}:${mins}`;
}

// Computed Overdue flag: not closed and target date passed
export function isSnagOverdue(snag: Pick<SnagRecord, 'status' | 'targetDate' | 'voided'>): boolean {
  if (snag.voided || snag.status === 'closed') return false;
  const todayStr = new Date().toISOString().split('T')[0];
  return snag.targetDate < todayStr;
}

export function getStatusLabel(status: SnagStatus): string {
  switch (status) {
    case 'open':
      return 'Open (O)';
    case 'rectified':
      return 'Awaiting Verification';
    case 'closed':
      return 'Closed (C)';
    case 'rejected':
      return 'Reopened (R)';
  }
}

export function getFormStatusCode(status: SnagStatus): 'O' | 'C' | 'R' {
  if (status === 'closed') return 'C';
  if (status === 'rejected') return 'R';
  return 'O';
}

export function getRoleLabel(role: RoleType): string {
  switch (role) {
    case 'pd':
      return 'Project Director';
    case 're':
      return 'Resident Engineer';
    case 'insp':
      return 'Inspector';
    case 'con':
      return 'Contractor';
  }
}

export function calculateTargetDate(
  category: SnagCategory,
  catDays: { A: number; B: number; C: number } = { A: 3, B: 7, C: 14 }
): string {
  const days = catDays?.[category] ?? (category === 'A' ? 3 : category === 'B' ? 7 : 14);
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().split('T')[0];
}

