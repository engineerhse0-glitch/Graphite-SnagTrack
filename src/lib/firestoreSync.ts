import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { auth, db } from './firebase.ts';
import type { WorkspaceBundle } from '../types.ts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity probe required by Firebase integration guidelines
let connectionChecked = false;
export async function testConnection(): Promise<void> {
  if (connectionChecked) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

// Blueprint maxLength / ID sanitization helpers (synced verbatim with firebase-blueprint.json)
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string | null | undefined, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  if (cleaned && ID_PATTERN.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

function clampStr(val: string | null | undefined, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function safeUrl(val: string | null | undefined, maxLen = 500): string | undefined {
  const raw = String(val ?? '').trim();
  if (!raw || raw.startsWith('data:')) return undefined;
  return raw.slice(0, maxLen);
}

const VALID_ROLES = ['pd', 're', 'insp', 'con'] as const;
const VALID_ORG_TYPES = ['Consultant', 'Contractor', 'Subcontractor', 'Client'] as const;
const VALID_DISCIPLINES = ['civil', 'mep'] as const;
const VALID_SOURCES = ['consultant', 'contractor'] as const;
const VALID_CATEGORIES = ['A', 'B', 'C'] as const;
const VALID_STATUSES = ['open', 'rectified', 'closed', 'rejected'] as const;
const VALID_LOC_TYPES = ['building', 'level', 'area', 'grid'] as const;
const VALID_EXT_STATUSES = ['pending', 'approved', 'declined'] as const;
const VALID_SIGNOFF_STAGES = ['joint_snagging', 'de_snagging'] as const;
const VALID_SIGNOFF_ROLES = [
  'contractor_rep',
  'consultant_insp',
  'resident_engineer',
  'client_rep',
] as const;

function pickEnum<T extends readonly string[]>(
  val: string | undefined,
  allowed: T,
  fallback: T[number]
): T[number] {
  return (allowed as readonly string[]).includes(val || '') ? (val as T[number]) : fallback;
}

function loadSyncCache(userId: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(`graphite_fs_sync_${userId}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveSyncCache(userId: string, cache: Record<string, string>) {
  try {
    localStorage.setItem(`graphite_fs_sync_${userId}`, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }
}

export async function ensureUserProfileDoc(user: FirebaseUser): Promise<void> {
  const userId = sanitizeId(user.uid, 'usr');
  const userRef = doc(db, 'users', userId);
  const path = `users/${userId}`;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: userId,
        displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Site Engineer', 120),
        email: clampStr(user.email || '', 200),
        role: 'insp',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncWorkspaceToFirestore(
  bundle: WorkspaceBundle,
  user: FirebaseUser
): Promise<{ syncedCount: number }> {
  if (!user?.emailVerified) {
    return { syncedCount: 0 };
  }
  const userId = sanitizeId(user.uid, 'usr');
  await ensureUserProfileDoc(user);

  const cache = loadSyncCache(userId);
  let syncedCount = 0;

  // Organisations
  for (const org of bundle.organisations.slice(0, 40)) {
    const id = sanitizeId(org.id, 'org');
    const key = `organisations/${id}`;
    const fields: Record<string, unknown> = {
      name: clampStr(org.name || 'Organisation', 160),
      type: pickEnum(org.type, VALID_ORG_TYPES, 'Contractor'),
    };
    if (org.projectManager) fields.projectManager = clampStr(org.projectManager, 120);
    if (org.phone) fields.phone = clampStr(org.phone, 60);
    if (org.email) fields.email = clampStr(org.email, 200);
    if (org.officeAddress) fields.officeAddress = clampStr(org.officeAddress, 300);
    const fp = JSON.stringify(fields);
    if (cache[key] === fp) continue;

    const docRef = doc(db, 'users', userId, 'organisations', id);
    try {
      if (!cache[key]) {
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          await setDoc(docRef, {
            id,
            ownerId: userId,
            ...fields,
            isDemo: Boolean(org.isDemo),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
        }
      } else {
        await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
      }
      cache[key] = fp;
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/${key}`);
    }
  }

  // Projects
  for (const proj of bundle.projects.slice(0, 40)) {
    const id = sanitizeId(proj.id, 'proj');
    const key = `projects/${id}`;
    const fields: Record<string, unknown> = {
      name: clampStr(proj.name || 'Project', 160),
      status: proj.status === 'Closed' ? 'Closed' : 'Active',
      weeklyReportEnabled: Boolean(proj.weeklyReportEnabled),
    };
    if (proj.client) fields.client = clampStr(proj.client, 160);
    if (proj.mainContractorOrgId) fields.mainContractorOrgId = sanitizeId(proj.mainContractorOrgId, 'org');
    if (proj.consultant) fields.consultant = clampStr(proj.consultant, 160);
    if (proj.contractNo) fields.contractNo = clampStr(proj.contractNo, 100);
    if (proj.handoverDate) fields.handoverDate = clampStr(proj.handoverDate, 40);
    if (proj.catDays) {
      fields.catDayA = Math.round(Number(proj.catDays.A || 3));
      fields.catDayB = Math.round(Number(proj.catDays.B || 7));
      fields.catDayC = Math.round(Number(proj.catDays.C || 14));
    }
    const fp = JSON.stringify(fields);
    if (cache[key] === fp) continue;

    const docRef = doc(db, 'users', userId, 'projects', id);
    try {
      if (!cache[key]) {
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          await setDoc(docRef, {
            id,
            ownerId: userId,
            ...fields,
            isDemo: Boolean(proj.isDemo),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
        }
      } else {
        await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
      }
      cache[key] = fp;
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/${key}`);
    }
  }

  // Locations
  for (const loc of bundle.locations.slice(0, 40)) {
    const id = sanitizeId(loc.id, 'loc');
    const key = `locations/${id}`;
    const fields: Record<string, unknown> = {
      type: pickEnum(loc.type, VALID_LOC_TYPES, 'area'),
      name: clampStr(loc.name || 'Location', 160),
      sortOrder: Math.round(Number(loc.sortOrder || 0)),
    };
    if (loc.parentId) fields.parentId = sanitizeId(loc.parentId, 'loc');
    const fpUrl = safeUrl(loc.floorPlanUrl, 500);
    if (fpUrl) fields.floorPlanUrl = fpUrl;
    const fp = JSON.stringify(fields);
    if (cache[key] === fp) continue;

    const docRef = doc(db, 'users', userId, 'locations', id);
    try {
      if (!cache[key]) {
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          await setDoc(docRef, {
            id,
            ownerId: userId,
            projectId: sanitizeId(loc.projectId, 'proj'),
            ...fields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
        }
      } else {
        await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
      }
      cache[key] = fp;
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/${key}`);
    }
  }

  // Trades
  for (const trade of bundle.trades.slice(0, 40)) {
    const id = sanitizeId(trade.id, 'trd');
    const key = `trades/${id}`;
    const fields: Record<string, unknown> = {
      discipline: pickEnum(trade.discipline, VALID_DISCIPLINES, 'civil'),
      code: clampStr(trade.code || 'GEN', 20),
      name: clampStr(trade.name || 'General', 120),
    };
    if (trade.projectId) fields.projectId = sanitizeId(trade.projectId, 'proj');
    const fp = JSON.stringify(fields);
    if (cache[key] === fp) continue;

    const docRef = doc(db, 'users', userId, 'trades', id);
    try {
      if (!cache[key]) {
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          await setDoc(docRef, {
            id,
            ownerId: userId,
            ...fields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
        }
      } else {
        await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
      }
      cache[key] = fp;
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/${key}`);
    }
  }

  // Snags (action-split updates matching firestore.rules)
  for (const snag of bundle.snags.slice(0, 60)) {
    const id = sanitizeId(snag.id, 'sng');
    const key = `snags/${id}`;
    const transitionFields: Record<string, unknown> = {
      status: pickEnum(snag.status, VALID_STATUSES, 'open'),
    };
    if (snag.actionTaken) transitionFields.actionTaken = clampStr(snag.actionTaken, 2000);
    if (snag.rejectionRemark) transitionFields.rejectionRemark = clampStr(snag.rejectionRemark, 1000);
    if (snag.verificationRemark) transitionFields.verificationRemark = clampStr(snag.verificationRemark, 1000);
    if (snag.verifiedByName) transitionFields.verifiedByName = clampStr(snag.verifiedByName, 120);

    const detailFields: Record<string, unknown> = {
      description: clampStr(snag.description || 'Snag item', 2000),
      category: pickEnum(snag.category, VALID_CATEGORIES, 'B'),
    };
    if (snag.targetDate) detailFields.targetDate = clampStr(snag.targetDate, 40);
    if (snag.actionByOrgId) detailFields.actionByOrgId = sanitizeId(snag.actionByOrgId, 'org');
    if (snag.area) detailFields.area = clampStr(snag.area, 160);
    if (snag.grid) detailFields.grid = clampStr(snag.grid, 80);
    if (snag.tradeCode) detailFields.tradeCode = clampStr(snag.tradeCode, 40);

    const fp = JSON.stringify({ t: transitionFields, d: detailFields, v: snag.voided, vr: snag.voidReason });
    if (cache[key] === fp) continue;

    const docRef = doc(db, 'users', userId, 'snags', id);
    try {
      const snap = !cache[key] ? await getDoc(docRef) : null;
      if (!cache[key] && (!snap || !snap.exists())) {
        const createPayload: Record<string, unknown> = {
          id,
          ownerId: userId,
          projectId: sanitizeId(snag.projectId, 'proj'),
          no: clampStr(snag.no || 'C-0001', 40),
          discipline: pickEnum(snag.discipline, VALID_DISCIPLINES, 'civil'),
          source: pickEnum(snag.source, VALID_SOURCES, 'consultant'),
          ...transitionFields,
          ...detailFields,
          voided: Boolean(snag.voided),
          isDemo: Boolean(snag.isDemo),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (snag.buildingId) createPayload.buildingId = sanitizeId(snag.buildingId, 'loc');
        if (snag.levelId) createPayload.levelId = sanitizeId(snag.levelId, 'loc');
        if (snag.createdByName) createPayload.createdByName = clampStr(snag.createdByName, 120);
        if (snag.createdRole) createPayload.createdRole = pickEnum(snag.createdRole, VALID_ROLES, 'insp');
        if (snag.voidReason) createPayload.voidReason = clampStr(snag.voidReason, 500);
        if (snag.clientUuid) createPayload.clientUuid = clampStr(snag.clientUuid, 128);
        if (snag.deviceId) createPayload.deviceId = clampStr(snag.deviceId, 128);
        await setDoc(docRef, createPayload);
      } else if (snag.voided) {
        await updateDoc(docRef, {
          voided: true,
          voidReason: clampStr(snag.voidReason || 'Voided', 500),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(docRef, { ...transitionFields, updatedAt: serverTimestamp() });
      }
      cache[key] = fp;
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/${key}`);
    }
  }

  // SnagEvents (append-only)
  for (const ev of bundle.events.slice(0, 60)) {
    const id = sanitizeId(ev.id, 'evt');
    const key = `snagEvents/${id}`;
    if (cache[key]) continue;
    const docRef = doc(db, 'users', userId, 'snagEvents', id);
    try {
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        const payload: Record<string, unknown> = {
          id,
          ownerId: userId,
          snagId: sanitizeId(ev.snagId, 'sng'),
          action: clampStr(ev.action || 'updated', 80),
          createdAt: serverTimestamp(),
        };
        if (ev.fromStatus) payload.fromStatus = clampStr(ev.fromStatus, 40);
        if (ev.toStatus) payload.toStatus = clampStr(ev.toStatus, 40);
        if (ev.note) payload.note = clampStr(ev.note, 1000);
        if (ev.userName) payload.userName = clampStr(ev.userName, 120);
        if (ev.role) payload.role = clampStr(ev.role, 40);
        if (ev.deviceId) payload.deviceId = clampStr(ev.deviceId, 128);
        await setDoc(docRef, payload);
      }
      cache[key] = '1';
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/${key}`);
    }
  }

  // Extension Requests
  for (const ext of bundle.extensionRequests.slice(0, 40)) {
    const id = sanitizeId(ext.id, 'ext');
    const key = `extensionRequests/${id}`;
    const status = pickEnum(ext.status, VALID_EXT_STATUSES, 'pending');
    const fp = JSON.stringify({ status, d: ext.decidedByName, n: ext.decisionNote });
    if (cache[key] === fp) continue;
    const docRef = doc(db, 'users', userId, 'extensionRequests', id);
    try {
      if (!cache[key]) {
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          const payload: Record<string, unknown> = {
            id,
            ownerId: userId,
            snagId: sanitizeId(ext.snagId, 'sng'),
            newDate: clampStr(ext.newDate || '', 40),
            status,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (ext.requestedByName) payload.requestedByName = clampStr(ext.requestedByName, 120);
          if (ext.reason) payload.reason = clampStr(ext.reason, 1000);
          if (ext.decidedByName) payload.decidedByName = clampStr(ext.decidedByName, 120);
          if (ext.decisionNote) payload.decisionNote = clampStr(ext.decisionNote, 1000);
          await setDoc(docRef, payload);
        }
      } else {
        const updatePayload: Record<string, unknown> = {
          status,
          updatedAt: serverTimestamp(),
        };
        if (ext.decidedByName) updatePayload.decidedByName = clampStr(ext.decidedByName, 120);
        if (ext.decisionNote) updatePayload.decisionNote = clampStr(ext.decisionNote, 1000);
        await updateDoc(docRef, updatePayload);
      }
      cache[key] = fp;
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/${key}`);
    }
  }

  // Sign-offs (append-only)
  for (const sf of bundle.signoffs.slice(0, 40)) {
    const id = sanitizeId(sf.id, 'sgn');
    const key = `signoffs/${id}`;
    if (cache[key]) continue;
    const docRef = doc(db, 'users', userId, 'signoffs', id);
    try {
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        const payload: Record<string, unknown> = {
          id,
          ownerId: userId,
          projectId: sanitizeId(sf.projectId, 'proj'),
          stage: pickEnum(sf.stage, VALID_SIGNOFF_STAGES, 'joint_snagging'),
          role: pickEnum(sf.role, VALID_SIGNOFF_ROLES, 'resident_engineer'),
          signerName: clampStr(sf.signerName || 'Signer', 120),
          createdAt: serverTimestamp(),
        };
        if (sf.locationId) payload.locationId = sanitizeId(sf.locationId, 'loc');
        if (sf.areaName) payload.areaName = clampStr(sf.areaName, 160);
        if (sf.notes) payload.notes = clampStr(sf.notes, 1000);
        await setDoc(docRef, payload);
      }
      cache[key] = '1';
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/${key}`);
    }
  }

  // Notifications
  for (const notif of bundle.notifications.slice(0, 40)) {
    const id = sanitizeId(notif.id, 'ntf');
    const key = `notifications/${id}`;
    const fp = JSON.stringify({ read: Boolean(notif.read) });
    if (cache[key] === fp) continue;
    const docRef = doc(db, 'users', userId, 'notifications', id);
    try {
      if (!cache[key]) {
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          const payload: Record<string, unknown> = {
            id,
            ownerId: userId,
            title: clampStr(notif.title || 'Update', 200),
            read: Boolean(notif.read),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (notif.projectId) payload.projectId = sanitizeId(notif.projectId, 'proj');
          if (notif.type) payload.type = clampStr(notif.type, 60);
          if (notif.body) payload.body = clampStr(notif.body, 1000);
          if (notif.snagId) payload.snagId = sanitizeId(notif.snagId, 'sng');
          if (notif.snagNo) payload.snagNo = clampStr(notif.snagNo, 40);
          await setDoc(docRef, payload);
        } else {
          await updateDoc(docRef, { read: Boolean(notif.read), updatedAt: serverTimestamp() });
        }
      } else {
        await updateDoc(docRef, { read: Boolean(notif.read), updatedAt: serverTimestamp() });
      }
      cache[key] = fp;
      syncedCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/${key}`);
    }
  }

  saveSyncCache(userId, cache);
  return { syncedCount };
}

export async function loadCollectionCountForUser(
  user: FirebaseUser,
  collectionName: 'projects' | 'snags' | 'organisations'
): Promise<number> {
  const userId = sanitizeId(user.uid, 'usr');
  const colPath = `users/${userId}/${collectionName}`;
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}
