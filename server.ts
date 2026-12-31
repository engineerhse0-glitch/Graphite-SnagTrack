import express from 'express';
import path from 'path';
import fs from 'fs';
import JSZip from 'jszip';
import * as dotenv from 'dotenv';
import { eq, and, inArray } from 'drizzle-orm';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { hashPassword } from './src/lib/passwordHash.ts';
import { db } from './src/db/index.ts';
import {
  organisations,
  profiles,
  projects,
  projectMembers,
  locations,
  trades,
  snags,
  snagPhotos,
  snagEvents,
  extensionRequests,
  numberBlocks,
  signoffs,
  notifications,
} from './src/db/schema.ts';
import {
  resolveOrCreateUserContext,
  getBootstrapBundle,
  reserveDeviceNumberBlock,
  upsertSnagRecord,
  transitionSnagServer,
  authenticateUserOnServer,
  requestPasswordResetServer,
  setPasswordWithTokenOrEmailServer,
  inviteUserByEmailServer,
  resendUserInviteServer,
  sanitizeProfile,
  isDatabaseHealthy,
  getServerMemoryDb,
  saveServerMemoryDb,
} from './src/db/repository.ts';

dotenv.config();

export const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Allow up to 25MB JSON payloads for compressed offline photo sync batches & floor plans
app.use(express.json({ limit: '25mb' }));
app.use('/src/assets', express.static(path.join(process.cwd(), 'src/assets')));

// Lightweight real-time sync stream (SSE) — sends only opaque refresh events;
// clients re-fetch role-filtered data through authenticated /api/bootstrap.
const sseClients = new Set<express.Response>();
function broadcastWorkspaceUpdate(payload: {
  type: string;
  projectId?: string;
  snagNo?: string;
  area?: string;
}) {
  const message = `data: ${JSON.stringify({ ...payload, ts: Date.now() })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(message);
    } catch {
      sseClients.delete(client);
    }
  }
}

app.get('/api/events/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

function logApiError(req: express.Request, error: any) {
  console.error(
    `[API ERROR] ${new Date().toISOString()} ${req.method} ${req.originalUrl}:`,
    error?.stack || error?.message || error
  );
}

// Helper to resolve current user context from AuthRequest
async function getReqUserContext(req: AuthRequest) {
  const uid = req.user?.uid || 'user-pd-dhafir';
  const email = req.user?.email || '';
  const name = req.user?.name as string | undefined;
  return await resolveOrCreateUserContext(uid, email, name);
}

// 1. Bootstrap Bundle (server source of truth + role-based filtering)
app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const bundle = await getBootstrapBundle(userCtx);
    res.json(bundle);
  } catch (error: any) {
    logApiError(req, error);
    res.status(500).json({ error: error.message || 'Failed to load workspace data' });
  }
});

// 2. Reserve Offline Number Block (50 numbers per project & discipline)
app.post('/api/number-blocks/reserve', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { projectId, discipline, deviceId } = req.body;
    const block = await reserveDeviceNumberBlock(
      projectId,
      discipline,
      deviceId || 'web-client',
      userCtx.profile.id
    );
    res.json(block);
  } catch (error: any) {
    logApiError(req, error);
    res.status(500).json({ error: error.message || 'Failed to reserve number block' });
  }
});

// 3. Create / Upsert Snag (Idempotent via clientUuid)
app.post('/api/snags', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const snag = await upsertSnagRecord(userCtx, req.body);
    broadcastWorkspaceUpdate({
      type: 'snag_created',
      projectId: snag.projectId,
      snagNo: snag.no,
      area: snag.area,
    });
    res.json(snag);
  } catch (error: any) {
    logApiError(req, error);
    const status = error.message?.startsWith('Forbidden') ? 403 : 400;
    res.status(status).json({ error: error.message || 'Failed to save snag' });
  }
});

// 4. Atomic Status Transition (transition_snag)
app.post('/api/snags/:id/transition', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const updated = await transitionSnagServer(userCtx, {
      snagId: req.params.id,
      ...req.body,
    });
    broadcastWorkspaceUpdate({
      type: 'snag_updated',
      projectId: updated.projectId,
      snagNo: updated.no,
      area: updated.area,
    });
    res.json(updated);
  } catch (error: any) {
    logApiError(req, error);
    const status = error.message?.startsWith('Forbidden') ? 403 : 400;
    res.status(status).json({ error: error.message || 'Failed to transition snag' });
  }
});

// 5. Bulk Rectification Submission for Contractor (Multiple Snags in Same Area)
app.post('/api/snags/bulk-rectify', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { snagIds, actionTaken, afterPhotos, deviceId } = req.body;
    if (!Array.isArray(snagIds) || snagIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one snag for bulk rectification.' });
    }
    const results = [];
    for (const snagId of snagIds) {
      const updated = await transitionSnagServer(userCtx, {
        snagId,
        toStatus: 'rectified',
        actionTaken,
        afterPhotos,
        deviceId,
      });
      results.push(updated);
    }
    broadcastWorkspaceUpdate({
      type: 'snag_updated',
      projectId: results[0]?.projectId,
    });
    res.json({ updatedCount: results.length, snags: results });
  } catch (error: any) {
    logApiError(req, error);
    const status = error.message?.startsWith('Forbidden') ? 403 : 400;
    res.status(status).json({ error: error.message || 'Bulk rectification failed' });
  }
});

// 6. Consultant Target Date Update (Logged)
app.post('/api/snags/:id/target-date', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { newTargetDate, reason, deviceId } = req.body;
    const usePg = await isDatabaseHealthy();

    if (!usePg) {
      const store = getServerMemoryDb();
      const snag = store.snags.find((s) => s.id === req.params.id);
      if (!snag) return res.status(404).json({ error: 'Snag not found' });
      const oldDate = snag.targetDate;
      snag.targetDate = newTargetDate;
      snag.updatedAt = new Date();
      store.snagEvents.push({
        id: `se-${Date.now()}`,
        snagId: snag.id,
        action: 'target_date_changed',
        fromStatus: snag.status,
        toStatus: snag.status,
        note: `Target date updated from ${oldDate} to ${newTargetDate}${reason ? ` — ${reason}` : ''}`,
        userId: userCtx.profile.id,
        userName: userCtx.profile.fullName,
        role: userCtx.profile.defaultRole,
        at: new Date(),
        deviceId: deviceId || 'web-client',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      saveServerMemoryDb();
      broadcastWorkspaceUpdate({ type: 'snag_updated', projectId: snag.projectId, snagNo: snag.no });
      return res.json(snag);
    }

    const existingRows = await db.select().from(snags).where(eq(snags.id, req.params.id));
    const snag = existingRows[0];
    if (!snag) return res.status(404).json({ error: 'Snag not found' });

    const isGlobalPd = userCtx.memberships.some((m) => m.role === 'pd') || userCtx.profile.defaultRole === 'pd';
    const role = isGlobalPd
      ? 'pd'
      : userCtx.memberships.find((m) => m.projectId === snag.projectId)?.role || userCtx.profile.defaultRole;

    if (!role || !['pd', 're', 'insp'].includes(role)) {
      return res.status(403).json({
        error: 'Forbidden: Only Consultant (PD, RE, INSP) can directly change target date. Contractors must request an extension.',
      });
    }

    const [updated] = await db
      .update(snags)
      .set({ targetDate: newTargetDate, updatedAt: new Date() })
      .where(eq(snags.id, snag.id))
      .returning();

    await db.insert(snagEvents).values({
      snagId: snag.id,
      action: 'target_date_changed',
      fromStatus: snag.status,
      toStatus: snag.status,
      note: `Target date updated from ${snag.targetDate} to ${newTargetDate}${reason ? ` — ${reason}` : ''}`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role,
      at: new Date(),
      deviceId: deviceId || 'web-client',
    });

    broadcastWorkspaceUpdate({ type: 'snag_updated', projectId: updated.projectId, snagNo: updated.no });
    res.json(updated);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to update target date' });
  }
});

// 7. Add Photos to Existing Snag (Max 6 per stage)
app.post('/api/snags/:id/photos', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { stage, photos, deviceId } = req.body;
    const usePg = await isDatabaseHealthy();

    if (!usePg) {
      const store = getServerMemoryDb();
      const inserted = (photos || []).slice(0, 6).map((p: any, idx: number) => {
        const item = {
          id: `sp-${Date.now()}-${idx}`,
          snagId: req.params.id,
          stage,
          storagePath: p.storagePath,
          thumbPath: p.thumbPath || p.storagePath,
          takenAt: p.takenAt ? new Date(p.takenAt) : new Date(),
          takenBy: userCtx.profile.id,
          takenByName: userCtx.profile.fullName,
          deviceId: deviceId || 'web-client',
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        store.snagPhotos.push(item);
        return item;
      });
      saveServerMemoryDb();
      broadcastWorkspaceUpdate({ type: 'snag_updated' });
      return res.json(inserted);
    }

    const existingPhotos = await db
      .select()
      .from(snagPhotos)
      .where(and(eq(snagPhotos.snagId, req.params.id), eq(snagPhotos.stage, stage)));

    if (existingPhotos.length >= 6) {
      return res.status(400).json({ error: `Maximum 6 ${stage} photos allowed per snag.` });
    }

    const slotsRemaining = 6 - existingPhotos.length;
    const toInsert = (photos || []).slice(0, slotsRemaining);

    const inserted = await db
      .insert(snagPhotos)
      .values(
        toInsert.map((p: any) => ({
          snagId: req.params.id,
          stage,
          storagePath: p.storagePath,
          thumbPath: p.thumbPath || p.storagePath,
          takenAt: p.takenAt ? new Date(p.takenAt) : new Date(),
          takenBy: userCtx.profile.id,
          takenByName: userCtx.profile.fullName,
          deviceId: deviceId || 'web-client',
        }))
      )
      .returning();

    broadcastWorkspaceUpdate({ type: 'snag_updated' });
    res.json(inserted);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to upload photos' });
  }
});

// 7b. Delete a Photo from a Snag
app.delete('/api/snags/:id/photos/:photoId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const snagId = req.params.id;
    const photoId = req.params.photoId;
    const usePg = await isDatabaseHealthy();

    if (!usePg) {
      const store = getServerMemoryDb();
      const idx = store.snagPhotos.findIndex(
        (p: any) => p.id === photoId && p.snagId === snagId
      );
      if (idx === -1) {
        return res.status(404).json({ error: 'Photo not found.' });
      }
      store.snagPhotos.splice(idx, 1);
      saveServerMemoryDb();
      return res.json({ ok: true, id: photoId });
    }

    const deleted = await db
      .delete(snagPhotos)
      .where(and(eq(snagPhotos.id, photoId), eq(snagPhotos.snagId, snagId)))
      .returning();

    if (!deleted || deleted.length === 0) {
      return res.status(404).json({ error: 'Photo not found.' });
    }

    broadcastWorkspaceUpdate({ type: 'snag_updated' });
    res.json({ ok: true, id: photoId });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to delete photo' });
  }
});

// 8. Void Snag with Reason (PD Only - No hard deletes!)
app.post('/api/snags/:id/void', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { reason, deviceId } = req.body;
    const isGlobalPd = userCtx.memberships.some((m) => m.role === 'pd') || userCtx.profile.defaultRole === 'pd';
    if (!isGlobalPd) {
      return res.status(403).json({
        error: 'Forbidden: Only a Project Director (PD) can void a snag.',
      });
    }
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Mandatory void reason is required.' });
    }

    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const snag = store.snags.find((s) => s.id === req.params.id);
      if (!snag) return res.status(404).json({ error: 'Snag not found' });
      snag.voided = true;
      snag.voidReason = reason.trim();
      snag.updatedAt = new Date();
      saveServerMemoryDb();
      broadcastWorkspaceUpdate({ type: 'snag_updated', projectId: snag.projectId, snagNo: snag.no });
      return res.json(snag);
    }

    const existingRows = await db.select().from(snags).where(eq(snags.id, req.params.id));
    const snag = existingRows[0];
    if (!snag) return res.status(404).json({ error: 'Snag not found' });

    const [updated] = await db
      .update(snags)
      .set({ voided: true, voidReason: reason.trim(), updatedAt: new Date() })
      .where(eq(snags.id, snag.id))
      .returning();

    await db.insert(snagEvents).values({
      snagId: snag.id,
      action: 'snag_voided',
      fromStatus: snag.status,
      toStatus: snag.status,
      note: `Voided by Project Director: ${reason.trim()}`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role: 'pd',
      at: new Date(),
      deviceId: deviceId || 'web-client',
    });

    broadcastWorkspaceUpdate({ type: 'snag_updated', projectId: updated.projectId, snagNo: updated.no });
    res.json(updated);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to void snag' });
  }
});

// 9. Target Date Extension Requests
app.post('/api/extensions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { snagId, newDate, reason, deviceId } = req.body;
    if (!newDate || !reason?.trim()) {
      return res.status(400).json({ error: 'Proposed new target date and reason are required.' });
    }

    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const ext = {
        id: `ext-${Date.now()}`,
        snagId,
        requestedBy: userCtx.profile.id,
        requestedByName: userCtx.profile.fullName,
        newDate,
        reason: reason.trim(),
        status: 'pending',
        decidedBy: null,
        decidedByName: '',
        decidedAt: null,
        decisionNote: '',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.extensionRequests.push(ext);
      saveServerMemoryDb();
      return res.json(ext);
    }

    const existingRows = await db.select().from(snags).where(eq(snags.id, snagId));
    const snag = existingRows[0];
    if (!snag) return res.status(404).json({ error: 'Snag not found' });

    const [ext] = await db
      .insert(extensionRequests)
      .values({
        snagId,
        requestedBy: userCtx.profile.id,
        requestedByName: userCtx.profile.fullName,
        newDate,
        reason: reason.trim(),
        status: 'pending',
      })
      .returning();

    await db.insert(snagEvents).values({
      snagId,
      action: 'extension_requested',
      fromStatus: snag.status,
      toStatus: snag.status,
      note: `Requested target date extension to ${newDate}: ${reason.trim()}`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role: 'con',
      at: new Date(),
      deviceId: deviceId || 'web-client',
    });

    broadcastWorkspaceUpdate({ type: 'snag_updated', projectId: snag.projectId, snagNo: snag.no });
    res.json(ext);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to request extension' });
  }
});

app.post('/api/extensions/:id/decide', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { status, decisionNote, deviceId } = req.body;
    const usePg = await isDatabaseHealthy();

    if (!usePg) {
      const store = getServerMemoryDb();
      const ext = store.extensionRequests.find((e) => e.id === req.params.id);
      if (!ext) return res.status(404).json({ error: 'Extension request not found' });
      ext.status = status;
      ext.decidedBy = userCtx.profile.id;
      ext.decidedByName = userCtx.profile.fullName;
      ext.decidedAt = new Date();
      ext.decisionNote = decisionNote || '';
      if (status === 'approved') {
        const snag = store.snags.find((s) => s.id === ext.snagId);
        if (snag) snag.targetDate = ext.newDate;
      }
      saveServerMemoryDb();
      broadcastWorkspaceUpdate({ type: 'snag_updated' });
      return res.json(ext);
    }

    const extRows = await db
      .select()
      .from(extensionRequests)
      .where(eq(extensionRequests.id, req.params.id));
    const ext = extRows[0];
    if (!ext) return res.status(404).json({ error: 'Extension request not found' });

    const snagRows = await db.select().from(snags).where(eq(snags.id, ext.snagId));
    const snag = snagRows[0];
    if (!snag) return res.status(404).json({ error: 'Snag not found' });

    const [updatedExt] = await db
      .update(extensionRequests)
      .set({
        status,
        decidedBy: userCtx.profile.id,
        decidedByName: userCtx.profile.fullName,
        decidedAt: new Date(),
        decisionNote: decisionNote || '',
        updatedAt: new Date(),
      })
      .where(eq(extensionRequests.id, ext.id))
      .returning();

    if (status === 'approved') {
      await db
        .update(snags)
        .set({ targetDate: ext.newDate, updatedAt: new Date() })
        .where(eq(snags.id, snag.id));
    }

    await db.insert(snagEvents).values({
      snagId: snag.id,
      action: status === 'approved' ? 'extension_approved' : 'extension_declined',
      fromStatus: snag.status,
      toStatus: snag.status,
      note: `Extension to ${ext.newDate} ${status.toUpperCase()} by ${userCtx.profile.fullName}${
        decisionNote ? ` — ${decisionNote}` : ''
      }`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role: userCtx.profile.defaultRole,
      at: new Date(),
      deviceId: deviceId || 'web-client',
    });

    broadcastWorkspaceUpdate({ type: 'snag_updated', projectId: snag.projectId, snagNo: snag.no });
    res.json(updatedExt);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to decide extension request' });
  }
});

// 10. Projects & Setup (PD / RE) — Enforces Unique Contract Number & Project Name (A6)
app.post('/api/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isAllowed =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 'pd' || m.role === 're');
    if (!isAllowed) {
      return res.status(403).json({ error: 'Forbidden: Only PD or RE can create projects.' });
    }

    const {
      name,
      client,
      mainContractorOrgId,
      consultant,
      contractNo,
      handoverDate,
      catDays,
      logoUrl,
      buildings,
    } = req.body;

    const cleanName = String(name || '').trim();
    const cleanContract = String(contractNo || '').trim();
    if (!cleanName || !cleanContract) {
      return res.status(400).json({ error: 'Project no. and Project name are required.' });
    }

    const usePg = await isDatabaseHealthy();
    const existingProjs = usePg
      ? await db.select().from(projects)
      : getServerMemoryDb().projects;

    const duplicate = existingProjs.find(
      (p) =>
        p.contractNo.trim().toLowerCase() === cleanContract.toLowerCase() ||
        p.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      return res.status(400).json({
        error: `A project with number "${cleanContract}" or name "${cleanName}" already exists.`,
      });
    }

    if (!usePg) {
      const store = getServerMemoryDb();
      const now = new Date();
      const created = {
        id: `proj-${Date.now()}`,
        name: cleanName,
        client: client || '',
        mainContractorOrgId: mainContractorOrgId || null,
        consultant: consultant || 'Graphite International LLC',
        contractNo: cleanContract,
        handoverDate: handoverDate || '2026-12-31',
        catDays: catDays || { A: 3, B: 7, C: 14 },
        logoUrl: logoUrl || '',
        weeklyReportEnabled: true,
        lastWeeklyReportAt: null,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      store.projects.push(created);
      store.projectMembers.push({
        id: `pm-${Date.now()}`,
        projectId: created.id,
        userId: userCtx.profile.id,
        role: userCtx.profile.defaultRole === 're' ? 're' : 'pd',
        createdAt: now,
        updatedAt: now,
      });

      if (Array.isArray(buildings)) {
        let sortIdx = 1;
        for (const b of buildings) {
          const bName = String(b?.name || '').trim();
          if (!bName) continue;
          const bId = `loc-b-${Date.now()}-${sortIdx++}`;
          store.locations.push({
            id: bId,
            projectId: created.id,
            parentId: null,
            type: 'building',
            name: bName,
            sortOrder: sortIdx,
            floorPlanUrl: '',
            isDemo: false,
            createdAt: now,
            updatedAt: now,
          });
          if (Array.isArray(b.levels)) {
            for (const lvl of b.levels) {
              const lName = String(typeof lvl === 'string' ? lvl : lvl?.name || '').trim();
              if (!lName) continue;
              const lFloorPlanUrl = typeof lvl === 'object' && lvl?.floorPlanUrl ? String(lvl.floorPlanUrl) : '';
              const lId = `loc-l-${Date.now()}-${sortIdx++}`;
              store.locations.push({
                id: lId,
                projectId: created.id,
                parentId: bId,
                type: 'level',
                name: lName,
                sortOrder: sortIdx,
                floorPlanUrl: lFloorPlanUrl,
                isDemo: false,
                createdAt: now,
                updatedAt: now,
              });
              if (typeof lvl === 'object' && Array.isArray(lvl?.rooms)) {
                for (const rm of lvl.rooms) {
                  const rName = String(typeof rm === 'string' ? rm : rm?.name || '').trim();
                  if (!rName) continue;
                  const rMeta = typeof rm === 'object' && rm?.floorPlanUrl ? String(rm.floorPlanUrl) : '';
                  store.locations.push({
                    id: `loc-a-${Date.now()}-${sortIdx++}`,
                    projectId: created.id,
                    parentId: lId,
                    type: 'area',
                    name: rName,
                    sortOrder: sortIdx,
                    floorPlanUrl: rMeta,
                    isDemo: false,
                    createdAt: now,
                    updatedAt: now,
                  });
                }
              }
            }
          }
        }
      }

      saveServerMemoryDb();
      return res.json({ ...created, status: 'Active' });
    }

    const [created] = await db
      .insert(projects)
      .values({
        name: cleanName,
        client: client || '',
        mainContractorOrgId: mainContractorOrgId || null,
        consultant: consultant || 'Graphite International LLC',
        contractNo: cleanContract,
        handoverDate: handoverDate || '2026-12-31',
        catDays: catDays || { A: 3, B: 7, C: 14 },
        logoUrl: logoUrl || '',
        weeklyReportEnabled: true,
        isDemo: false,
      })
      .returning();

    await db.insert(projectMembers).values({
      projectId: created.id,
      userId: userCtx.profile.id,
      role: userCtx.profile.defaultRole === 're' ? 're' : 'pd',
    });

    if (Array.isArray(buildings)) {
      let sortIdx = 1;
      for (const b of buildings) {
        const bName = String(b?.name || '').trim();
        if (!bName) continue;
        const [bRow] = await db
          .insert(locations)
          .values({
            projectId: created.id,
            parentId: null,
            type: 'building',
            name: bName,
            sortOrder: sortIdx++,
          })
          .returning();
        if (Array.isArray(b.levels)) {
          for (const lvl of b.levels) {
            const lName = String(typeof lvl === 'string' ? lvl : lvl?.name || '').trim();
            if (!lName) continue;
            const lFloorPlanUrl = typeof lvl === 'object' && lvl?.floorPlanUrl ? String(lvl.floorPlanUrl) : '';
            const [lRow] = await db
              .insert(locations)
              .values({
                projectId: created.id,
                parentId: bRow.id,
                type: 'level',
                name: lName,
                sortOrder: sortIdx++,
                floorPlanUrl: lFloorPlanUrl,
              })
              .returning();
            if (typeof lvl === 'object' && Array.isArray(lvl?.rooms)) {
              for (const rm of lvl.rooms) {
                const rName = String(typeof rm === 'string' ? rm : rm?.name || '').trim();
                if (!rName) continue;
                const rMeta = typeof rm === 'object' && rm?.floorPlanUrl ? String(rm.floorPlanUrl) : '';
                await db.insert(locations).values({
                  projectId: created.id,
                  parentId: lRow.id,
                  type: 'area',
                  name: rName,
                  sortOrder: sortIdx++,
                  floorPlanUrl: rMeta,
                });
              }
            }
          }
        }
      }
    }

    res.json({ ...created, status: 'Active' });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to create project' });
  }
});

app.put('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isAllowed =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 'pd' || m.role === 're');
    if (!isAllowed) {
      return res.status(403).json({ error: 'Forbidden: Only PD or RE can edit projects.' });
    }

    const {
      name,
      client,
      mainContractorOrgId,
      consultant,
      contractNo,
      handoverDate,
      catDays,
      logoUrl,
      weeklyReportEnabled,
      status,
      buildings,
    } = req.body;

    const usePg = await isDatabaseHealthy();
    const existingProjs = usePg
      ? await db.select().from(projects)
      : getServerMemoryDb().projects;

    const currentProj = existingProjs.find((p) => p.id === req.params.id);
    if (!currentProj) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const cleanContract =
      contractNo !== undefined ? String(contractNo || '').trim() : currentProj.contractNo;
    const cleanName = name !== undefined ? String(name || '').trim() : currentProj.name;

    const duplicate = existingProjs.find(
      (p) =>
        p.id !== req.params.id &&
        p.contractNo.trim().toLowerCase() === cleanContract.toLowerCase()
    );
    if (duplicate) {
      return res.status(400).json({
        error: `Another project already uses project number "${cleanContract}".`,
      });
    }

    const nextWeeklyEnabled =
      status !== undefined
        ? status !== 'Closed'
        : weeklyReportEnabled !== undefined
        ? weeklyReportEnabled
        : currentProj.weeklyReportEnabled;

    if (!usePg) {
      const store = getServerMemoryDb();
      const target = store.projects.find((p) => p.id === req.params.id);
      if (!target) return res.status(404).json({ error: 'Project not found' });
      const now = new Date();
      Object.assign(target, {
        name: cleanName,
        client: client !== undefined ? client : target.client,
        mainContractorOrgId:
          mainContractorOrgId !== undefined ? mainContractorOrgId || null : target.mainContractorOrgId,
        consultant: consultant !== undefined ? consultant : target.consultant,
        contractNo: cleanContract,
        handoverDate: handoverDate !== undefined ? handoverDate : target.handoverDate,
        catDays: catDays !== undefined ? catDays : target.catDays,
        logoUrl: logoUrl !== undefined ? logoUrl : target.logoUrl,
        weeklyReportEnabled: nextWeeklyEnabled,
        updatedAt: now,
      });

      if (Array.isArray(buildings)) {
        const existingLocs = store.locations.filter((l) => l.projectId === target.id);
        let sortIdx = existingLocs.length + 1;
        for (const b of buildings) {
          const bName = String(b?.name || '').trim();
          if (!bName) continue;
          let bNode = existingLocs.find(
            (l) => l.type === 'building' && (l.id === b.id || l.name.toLowerCase() === bName.toLowerCase())
          );
          if (!bNode) {
            bNode = {
              id: `loc-b-${Date.now()}-${sortIdx++}`,
              projectId: target.id,
              parentId: null,
              type: 'building',
              name: bName,
              sortOrder: sortIdx,
              floorPlanUrl: '',
              isDemo: false,
              createdAt: now,
              updatedAt: now,
            };
            store.locations.push(bNode);
            existingLocs.push(bNode);
          } else {
            bNode.name = bName;
            bNode.updatedAt = now;
          }
          if (Array.isArray(b.levels)) {
            for (const lvl of b.levels) {
              const lName = String(typeof lvl === 'string' ? lvl : lvl?.name || '').trim();
              if (!lName) continue;
              const lFloorPlanUrl = typeof lvl === 'object' && lvl?.floorPlanUrl ? String(lvl.floorPlanUrl) : '';
              let existingLvl = existingLocs.find(
                (l) =>
                  l.type === 'level' &&
                  l.parentId === bNode!.id &&
                  ((typeof lvl === 'object' && lvl?.id && l.id === lvl.id) ||
                    l.name.toLowerCase() === lName.toLowerCase())
              );
              if (!existingLvl) {
                existingLvl = {
                  id: `loc-l-${Date.now()}-${sortIdx++}`,
                  projectId: target.id,
                  parentId: bNode.id,
                  type: 'level' as const,
                  name: lName,
                  sortOrder: sortIdx,
                  floorPlanUrl: lFloorPlanUrl,
                  isDemo: false,
                  createdAt: now,
                  updatedAt: now,
                };
                store.locations.push(existingLvl);
                existingLocs.push(existingLvl);
              } else if (lFloorPlanUrl) {
                existingLvl.floorPlanUrl = lFloorPlanUrl;
                existingLvl.updatedAt = now;
              }
              if (typeof lvl === 'object' && Array.isArray(lvl?.rooms)) {
                for (const rm of lvl.rooms) {
                  const rName = String(typeof rm === 'string' ? rm : rm?.name || '').trim();
                  if (!rName) continue;
                  const existingRoom = existingLocs.find(
                    (l) =>
                      l.type === 'area' &&
                      l.parentId === existingLvl!.id &&
                      l.name.toLowerCase() === rName.toLowerCase()
                  );
                  const rMeta = typeof rm === 'object' && rm?.floorPlanUrl ? String(rm.floorPlanUrl) : '';
                  if (!existingRoom) {
                    const newRoom = {
                      id: `loc-a-${Date.now()}-${sortIdx++}`,
                      projectId: target.id,
                      parentId: existingLvl.id,
                      type: 'area' as const,
                      name: rName,
                      sortOrder: sortIdx,
                      floorPlanUrl: rMeta,
                      isDemo: false,
                      createdAt: now,
                      updatedAt: now,
                    };
                    store.locations.push(newRoom);
                    existingLocs.push(newRoom);
                  } else if (rMeta) {
                    existingRoom.floorPlanUrl = rMeta;
                    existingRoom.updatedAt = now;
                  }
                }
              }
            }
          }
        }
      }

      saveServerMemoryDb();
      return res.json({
        ...target,
        status: target.weeklyReportEnabled === false ? 'Closed' : 'Active',
      });
    }

    const [updated] = await db
      .update(projects)
      .set({
        name: cleanName,
        client: client !== undefined ? client : currentProj.client,
        mainContractorOrgId:
          mainContractorOrgId !== undefined
            ? mainContractorOrgId || null
            : currentProj.mainContractorOrgId,
        consultant: consultant !== undefined ? consultant : currentProj.consultant,
        contractNo: cleanContract,
        handoverDate: handoverDate !== undefined ? handoverDate : currentProj.handoverDate,
        catDays: catDays !== undefined ? catDays : currentProj.catDays,
        logoUrl: logoUrl !== undefined ? logoUrl : currentProj.logoUrl,
        weeklyReportEnabled: nextWeeklyEnabled,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, req.params.id))
      .returning();

    if (Array.isArray(buildings)) {
      const existingLocs = await db
        .select()
        .from(locations)
        .where(eq(locations.projectId, updated.id));
      let sortIdx = existingLocs.length + 1;
      for (const b of buildings) {
        const bName = String(b?.name || '').trim();
        if (!bName) continue;
        let bNode = existingLocs.find(
          (l) => l.type === 'building' && (l.id === b.id || l.name.toLowerCase() === bName.toLowerCase())
        );
        if (!bNode) {
          const [createdB] = await db
            .insert(locations)
            .values({
              projectId: updated.id,
              parentId: null,
              type: 'building',
              name: bName,
              sortOrder: sortIdx++,
            })
            .returning();
          bNode = createdB;
          existingLocs.push(createdB);
        } else if (bNode.name !== bName) {
          await db
            .update(locations)
            .set({ name: bName, updatedAt: new Date() })
            .where(eq(locations.id, bNode.id));
        }

        if (Array.isArray(b.levels)) {
          for (const lvl of b.levels) {
            const lName = String(typeof lvl === 'string' ? lvl : lvl?.name || '').trim();
            if (!lName) continue;
            const lFloorPlanUrl = typeof lvl === 'object' && lvl?.floorPlanUrl ? String(lvl.floorPlanUrl) : '';
            let existingLvl = existingLocs.find(
              (l) =>
                l.type === 'level' &&
                l.parentId === bNode!.id &&
                ((typeof lvl === 'object' && lvl?.id && l.id === lvl.id) ||
                  l.name.toLowerCase() === lName.toLowerCase())
            );
            if (!existingLvl) {
              const [createdL] = await db
                .insert(locations)
                .values({
                  projectId: updated.id,
                  parentId: bNode.id,
                  type: 'level',
                  name: lName,
                  sortOrder: sortIdx++,
                  floorPlanUrl: lFloorPlanUrl,
                })
                .returning();
              existingLvl = createdL;
              existingLocs.push(createdL);
            } else if (lFloorPlanUrl) {
              await db
                .update(locations)
                .set({ floorPlanUrl: lFloorPlanUrl, updatedAt: new Date() })
                .where(eq(locations.id, existingLvl.id));
            }
            if (typeof lvl === 'object' && Array.isArray(lvl?.rooms)) {
              for (const rm of lvl.rooms) {
                const rName = String(typeof rm === 'string' ? rm : rm?.name || '').trim();
                if (!rName) continue;
                const existingRoom = existingLocs.find(
                  (l) =>
                    l.type === 'area' &&
                    l.parentId === existingLvl!.id &&
                    l.name.toLowerCase() === rName.toLowerCase()
                );
                const rMeta = typeof rm === 'object' && rm?.floorPlanUrl ? String(rm.floorPlanUrl) : '';
                if (!existingRoom) {
                  const [createdR] = await db
                    .insert(locations)
                    .values({
                      projectId: updated.id,
                      parentId: existingLvl.id,
                      type: 'area',
                      name: rName,
                      sortOrder: sortIdx++,
                      floorPlanUrl: rMeta,
                    })
                    .returning();
                  existingLocs.push(createdR);
                } else if (rMeta) {
                  await db
                    .update(locations)
                    .set({ floorPlanUrl: rMeta, updatedAt: new Date() })
                    .where(eq(locations.id, existingRoom.id));
                }
              }
            }
          }
        }
      }
    }

    res.json({
      ...updated,
      status: updated.weeklyReportEnabled === false ? 'Closed' : 'Active',
    });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to update project' });
  }
});

// 11. Locations & Floor Plans (PD / RE)
app.post('/api/locations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { projectId, parentId, type, name, sortOrder, floorPlanUrl } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const created = {
        id: `loc-${Date.now()}`,
        projectId,
        parentId: parentId || null,
        type,
        name,
        sortOrder: sortOrder || 1,
        floorPlanUrl: floorPlanUrl || '',
        isDemo: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.locations.push(created);
      saveServerMemoryDb();
      return res.json(created);
    }

    const [created] = await db
      .insert(locations)
      .values({
        projectId,
        parentId: parentId || null,
        type,
        name,
        sortOrder: sortOrder || 1,
        floorPlanUrl: floorPlanUrl || '',
        isDemo: false,
      })
      .returning();
    res.json(created);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to create location' });
  }
});

app.put('/api/locations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { name, floorPlanUrl } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const loc = store.locations.find((l) => l.id === req.params.id);
      if (!loc) return res.status(404).json({ error: 'Location not found' });
      if (name !== undefined) loc.name = name;
      if (floorPlanUrl !== undefined) loc.floorPlanUrl = floorPlanUrl;
      loc.updatedAt = new Date();
      saveServerMemoryDb();
      return res.json(loc);
    }

    const [updated] = await db
      .update(locations)
      .set({
        ...(name !== undefined ? { name } : {}),
        ...(floorPlanUrl !== undefined ? { floorPlanUrl } : {}),
        updatedAt: new Date(),
      })
      .where(eq(locations.id, req.params.id))
      .returning();
    res.json(updated);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to update location' });
  }
});

app.delete('/api/locations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      store.locations = store.locations.filter(
        (l) => l.id !== req.params.id && l.parentId !== req.params.id
      );
      saveServerMemoryDb();
      return res.json({ ok: true });
    }
    await db.delete(locations).where(eq(locations.parentId, req.params.id));
    await db.delete(locations).where(eq(locations.id, req.params.id));
    res.json({ ok: true });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to delete location' });
  }
});

app.post('/api/locations/bulk-import', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { projectId, rows } = req.body;
    if (!projectId || !Array.isArray(rows)) {
      return res.status(400).json({ error: 'Invalid location import rows' });
    }

    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      let importedCount = 0;
      for (const row of rows) {
        const bName = (row.building || '').trim();
        const lName = (row.level || '').trim();
        const aName = (row.area || '').trim();
        if (!bName) continue;
        let b = store.locations.find(
          (loc) => loc.projectId === projectId && loc.type === 'building' && loc.name.toLowerCase() === bName.toLowerCase()
        );
        if (!b) {
          b = {
            id: `loc-b-${Date.now()}-${importedCount}`,
            projectId,
            parentId: null,
            type: 'building',
            name: bName,
            sortOrder: importedCount + 1,
            floorPlanUrl: '',
            isDemo: false,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          store.locations.push(b);
          importedCount++;
        }
        if (lName) {
          let l = store.locations.find(
            (loc) => loc.projectId === projectId && loc.type === 'level' && loc.parentId === b!.id && loc.name.toLowerCase() === lName.toLowerCase()
          );
          if (!l) {
            l = {
              id: `loc-l-${Date.now()}-${importedCount}`,
              projectId,
              parentId: b.id,
              type: 'level',
              name: lName,
              sortOrder: importedCount + 1,
              floorPlanUrl: '',
              isDemo: false,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            store.locations.push(l);
            importedCount++;
          }
          if (aName) {
            store.locations.push({
              id: `loc-a-${Date.now()}-${importedCount}`,
              projectId,
              parentId: l.id,
              type: 'area',
              name: aName,
              sortOrder: importedCount + 1,
              floorPlanUrl: '',
              isDemo: false,
              createdAt: new Date(),
              updatedAt: new Date(),
            });
            importedCount++;
          }
        }
      }
      saveServerMemoryDb();
      return res.json({
        importedCount,
        locations: store.locations.filter((l) => l.projectId === projectId),
      });
    }

    const existingLocs = await db
      .select()
      .from(locations)
      .where(eq(locations.projectId, projectId));

    const buildingMap = new Map<string, string>();
    const levelMap = new Map<string, string>();

    for (const loc of existingLocs) {
      if (loc.type === 'building') buildingMap.set(loc.name.toLowerCase(), loc.id);
      if (loc.type === 'level') levelMap.set(`${loc.parentId}:${loc.name.toLowerCase()}`, loc.id);
    }

    let importedCount = 0;
    for (const row of rows) {
      const bName = (row.building || '').trim();
      const lName = (row.level || '').trim();
      const aName = (row.area || '').trim();
      if (!bName) continue;

      let bId = buildingMap.get(bName.toLowerCase());
      if (!bId) {
        const [b] = await db
          .insert(locations)
          .values({ projectId, parentId: null, type: 'building', name: bName, sortOrder: importedCount + 1 })
          .returning();
        bId = b.id;
        buildingMap.set(bName.toLowerCase(), bId);
        importedCount++;
      }

      if (lName) {
        const lKey = `${bId}:${lName.toLowerCase()}`;
        let lId = levelMap.get(lKey);
        if (!lId) {
          const [l] = await db
            .insert(locations)
            .values({ projectId, parentId: bId, type: 'level', name: lName, sortOrder: importedCount + 1 })
            .returning();
          lId = l.id;
          levelMap.set(lKey, lId);
          importedCount++;
        }

        if (aName) {
          await db.insert(locations).values({
            projectId,
            parentId: lId,
            type: 'area',
            name: aName,
            sortOrder: importedCount + 1,
          });
          importedCount++;
        }
      }
    }

    const updatedLocs = await db
      .select()
      .from(locations)
      .where(eq(locations.projectId, projectId));
    res.json({ importedCount, locations: updatedLocs });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to import locations' });
  }
});

// 12. Trades Management
app.post('/api/trades', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { projectId, discipline, code, name } = req.body;
    const cleanDiscipline = discipline === 'mep' ? 'mep' : 'civil';
    const cleanName = String(name || '').trim();
    const cleanCode = String(code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 8);
    if (!cleanCode || !cleanName) {
      return res.status(400).json({ error: 'Trade code and name are required.' });
    }
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const existing = store.trades.find(
        (t: any) =>
          t.discipline === cleanDiscipline &&
          String(t.code || '').toUpperCase() === cleanCode &&
          (!t.projectId || t.projectId === (projectId || null))
      );
      if (existing) {
        return res.json(existing);
      }
      const created = {
        id: `trade-${Date.now()}`,
        projectId: projectId || null,
        discipline: cleanDiscipline,
        code: cleanCode,
        name: cleanName,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.trades.push(created);
      saveServerMemoryDb();
      return res.json(created);
    }

    const [created] = await db
      .insert(trades)
      .values({
        projectId: projectId || null,
        discipline: cleanDiscipline,
        code: cleanCode,
        name: cleanName,
      })
      .returning();
    res.json(created);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to create trade' });
  }
});

// 13. Digital Sign-Off per Inspection Round
app.post('/api/signoffs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { projectId, locationId, areaName, stage, role, signerName, signatureImagePath, notes } =
      req.body;

    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const created = {
        id: `sg-${Date.now()}`,
        projectId,
        locationId: locationId || null,
        areaName: areaName || 'General Area',
        stage,
        role,
        signerName: signerName || userCtx.profile.fullName,
        userId: userCtx.profile.id,
        signedAt: new Date(),
        signatureImagePath,
        notes: notes || '',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.signoffs.push(created);
      saveServerMemoryDb();
      broadcastWorkspaceUpdate({ type: 'signoff_updated', projectId });
      return res.json(created);
    }

    const [created] = await db
      .insert(signoffs)
      .values({
        projectId,
        locationId: locationId || null,
        areaName: areaName || 'General Area',
        stage,
        role,
        signerName: signerName || userCtx.profile.fullName,
        userId: userCtx.profile.id,
        signatureImagePath,
        notes: notes || '',
      })
      .returning();

    broadcastWorkspaceUpdate({ type: 'signoff_updated', projectId });
    res.json(created);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to record digital sign-off' });
  }
});

// 14. Unified Server-Side Authentication & Self-Service Password Management (A1, A2, A4)
app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const identifier = String(username || email || '').trim();
    const result = await authenticateUserOnServer(identifier, String(password || ''));
    res.json(result);
  } catch (error: any) {
    logApiError(req, error);
    res.status(401).json({ error: error.message || 'Invalid email/username or password.' });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const { email, emailOrUsername } = req.body;
    const result = await requestPasswordResetServer(String(email || emailOrUsername || ''));
    res.json({
      ...result,
      resetUrl: `/?mode=set-password&token=${result.resetToken}&email=${encodeURIComponent(result.email)}`,
      message: `Password reset email dispatched to ${result.email}.`,
    });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Unable to process password reset request.' });
  }
});

app.post('/api/auth/set-password', async (req, res) => {
  try {
    const { email, emailOrUsername, token, newPassword } = req.body;
    const result = await setPasswordWithTokenOrEmailServer({
      email: String(email || emailOrUsername || ''),
      token,
      newPassword,
    });
    res.json({
      ...result,
      user: {
        email: result.email,
        username: result.username,
        fullName: result.fullName,
      },
    });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to set password.' });
  }
});

// 15. Companies (Organisations) & User Invitations by Email (PD / RE only — Never sets or exposes passwords)
app.post('/api/organisations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { name, type, projectManager, phone, email, officeAddress } = req.body;
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ error: 'Company name is required.' });
    }
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const created = {
        id: `org-${Date.now()}`,
        name: cleanName,
        type: type || 'Contractor',
        projectManager: String(projectManager || '').trim(),
        phone: String(phone || '').trim(),
        email: String(email || '').trim(),
        officeAddress: String(officeAddress || '').trim(),
        isDemo: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.organisations.push(created);
      saveServerMemoryDb();
      return res.json(created);
    }

    const [created] = await db
      .insert(organisations)
      .values({
        name: cleanName,
        type: type || 'Contractor',
        projectManager: String(projectManager || '').trim(),
        phone: String(phone || '').trim(),
        email: String(email || '').trim(),
        officeAddress: String(officeAddress || '').trim(),
        isDemo: false,
      })
      .returning();
    res.json(created);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to add company' });
  }
});

app.put('/api/organisations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isAllowed =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 'pd' || m.role === 're');
    if (!isAllowed) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const { name, type, projectManager, phone, email, officeAddress } = req.body;
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ error: 'Company name is required.' });
    }

    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const org = store.organisations.find((o) => o.id === req.params.id);
      if (!org) return res.status(404).json({ error: 'Company not found' });
      org.name = cleanName;
      if (type) org.type = type;
      if (projectManager !== undefined) org.projectManager = String(projectManager).trim();
      if (phone !== undefined) org.phone = String(phone).trim();
      if (email !== undefined) org.email = String(email).trim();
      if (officeAddress !== undefined) org.officeAddress = String(officeAddress).trim();
      org.updatedAt = new Date();
      saveServerMemoryDb();
      return res.json(org);
    }

    const [updated] = await db
      .update(organisations)
      .set({
        name: cleanName,
        ...(type ? { type } : {}),
        ...(projectManager !== undefined ? { projectManager: String(projectManager).trim() } : {}),
        ...(phone !== undefined ? { phone: String(phone).trim() } : {}),
        ...(email !== undefined ? { email: String(email).trim() } : {}),
        ...(officeAddress !== undefined ? { officeAddress: String(officeAddress).trim() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(organisations.id, req.params.id))
      .returning();
    res.json(updated);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to update company' });
  }
});

app.delete('/api/organisations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isAllowed =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 'pd' || m.role === 're');
    if (!isAllowed) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const orgId = req.params.id;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      store.profiles.forEach((p) => {
        if (p.organisationId === orgId) p.organisationId = null;
      });
      store.projects.forEach((p) => {
        if (p.mainContractorOrgId === orgId) p.mainContractorOrgId = null;
      });
      store.snags.forEach((s) => {
        if (s.actionByOrgId === orgId) s.actionByOrgId = null;
      });
      store.organisations = store.organisations.filter((o) => o.id !== orgId);
      saveServerMemoryDb();
      return res.json({ ok: true });
    }

    await db
      .update(profiles)
      .set({ organisationId: null })
      .where(eq(profiles.organisationId, orgId));
    await db
      .update(projects)
      .set({ mainContractorOrgId: null })
      .where(eq(projects.mainContractorOrgId, orgId));
    await db
      .update(snags)
      .set({ actionByOrgId: null })
      .where(eq(snags.actionByOrgId, orgId));
    await db.delete(organisations).where(eq(organisations.id, orgId));
    res.json({ ok: true });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to delete company' });
  }
});

app.post('/api/team/invite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.memberships.some((m) => m.role === 'pd');
    const isRe =
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 're');
    if (!isPd && !isRe) {
      return res.status(403).json({ error: 'Forbidden: Only PD or RE can create users.' });
    }
    if (!isPd && req.body.role === 'pd') {
      return res.status(403).json({ error: 'Resident Engineers cannot create a Project Director.' });
    }

    const result = await inviteUserByEmailServer(req.body);
    res.json({
      ...result,
      message: `User ${result.profile.fullName} (User ID: ${result.profile.username}) created.`,
    });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to create user' });
  }
});

app.post('/api/team/profile/:id/resend-invite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.memberships.some((m) => m.role === 'pd');
    const isRe =
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 're');
    if (!isPd && !isRe) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const result = await resendUserInviteServer(req.params.id);
    res.json({
      ...result,
      inviteUrl: `/?mode=set-password&token=${result.inviteToken}&email=${encodeURIComponent(result.email)}`,
      message: `Invitation email resent to ${result.email}.`,
    });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to resend invite.' });
  }
});

app.post('/api/team/profile/:id/reset-password-email', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.memberships.some((m) => m.role === 'pd');
    const isRe =
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 're');
    if (!isPd && !isRe) {
      return res.status(403).json({ error: 'Forbidden: Only PD or RE can dispatch password reset emails.' });
    }

    const result = await requestPasswordResetServer(req.params.id);
    res.json({
      ...result,
      resetUrl: `/?mode=set-password&token=${result.resetToken}&email=${encodeURIComponent(result.email)}`,
      message: `Password reset email sent to ${result.email}.`,
    });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to send password reset email.' });
  }
});

app.put('/api/team/profile/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.memberships.some((m) => m.role === 'pd');
    const isRe =
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 're');
    if (!isPd && !isRe) {
      return res.status(403).json({ error: 'Forbidden: Only PD or RE can update user profiles.' });
    }

    const {
      active,
      twoFactorEnabled,
      role,
      projectId,
      projectIds,
      organisationId,
      fullName,
      username,
      email,
      password,
    } = req.body;
    const cleanUsername = username !== undefined ? String(username).trim().toLowerCase() : undefined;
    const cleanEmail = email !== undefined ? String(email).trim().toLowerCase() : undefined;
    const cleanPassword = password !== undefined && String(password).trim().length > 0
      ? hashPassword(String(password).trim())
      : undefined;

    const usePg = await isDatabaseHealthy();

    if (!usePg) {
      const store = getServerMemoryDb();
      const prof = store.profiles.find((p) => p.id === req.params.id);
      if (!prof) return res.status(404).json({ error: 'User not found' });
      if (!isPd && (prof.defaultRole === 'pd' || role === 'pd')) {
        return res.status(403).json({ error: 'Resident Engineers cannot modify a Project Director.' });
      }
      if (active !== undefined) prof.active = active;
      if (twoFactorEnabled !== undefined) prof.twoFactorEnabled = twoFactorEnabled;
      if (role !== undefined) prof.defaultRole = role;
      if (organisationId !== undefined) prof.organisationId = organisationId;
      if (fullName !== undefined && String(fullName).trim()) prof.fullName = String(fullName).trim();
      if (cleanUsername) prof.username = cleanUsername;
      if (cleanEmail) prof.email = cleanEmail;
      if (cleanPassword) prof.password = cleanPassword;
      prof.updatedAt = new Date();

      const nextRole = role || prof.defaultRole;
      if (Array.isArray(projectIds)) {
        store.projectMembers = store.projectMembers.filter((m) => m.userId !== prof.id);
        for (const pid of projectIds) {
          store.projectMembers.push({
            id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            projectId: pid,
            userId: prof.id,
            role: nextRole,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
      } else if (role && projectId) {
        const existingMem = store.projectMembers.find(
          (m) => m.projectId === projectId && m.userId === prof.id
        );
        if (existingMem) {
          existingMem.role = role;
        } else {
          store.projectMembers.push({
            id: `pm-${Date.now()}`,
            projectId,
            userId: prof.id,
            role,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
      }

      saveServerMemoryDb();
      return res.json(sanitizeProfile(prof));
    }

    const targetRows = await db.select().from(profiles).where(eq(profiles.id, req.params.id));
    const targetProf = targetRows[0];
    if (!targetProf) return res.status(404).json({ error: 'User not found' });
    if (!isPd && (targetProf.defaultRole === 'pd' || role === 'pd')) {
      return res.status(403).json({ error: 'Resident Engineers cannot modify a Project Director.' });
    }

    const [updated] = await db
      .update(profiles)
      .set({
        ...(active !== undefined ? { active } : {}),
        ...(twoFactorEnabled !== undefined ? { twoFactorEnabled } : {}),
        ...(role !== undefined ? { defaultRole: role } : {}),
        ...(organisationId !== undefined ? { organisationId } : {}),
        ...(fullName !== undefined && String(fullName).trim() ? { fullName: String(fullName).trim() } : {}),
        ...(cleanUsername ? { username: cleanUsername } : {}),
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanPassword ? { password: cleanPassword } : {}),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.params.id))
      .returning();

    if (fullName !== undefined && String(fullName).trim()) {
      const syncedName = String(fullName).trim();
      await db
        .update(snags)
        .set({ createdByName: syncedName, updatedAt: new Date() })
        .where(eq(snags.createdBy, req.params.id));
      await db
        .update(snags)
        .set({ verifiedByName: syncedName, updatedAt: new Date() })
        .where(eq(snags.verifiedBy, req.params.id));
      await db
        .update(snagPhotos)
        .set({ takenByName: syncedName, updatedAt: new Date() })
        .where(eq(snagPhotos.takenBy, req.params.id));
      await db
        .update(snagEvents)
        .set({ userName: syncedName, updatedAt: new Date() })
        .where(eq(snagEvents.userId, req.params.id));
    }

    const nextRole = role || updated.defaultRole;
    if (Array.isArray(projectIds)) {
      await db.delete(projectMembers).where(eq(projectMembers.userId, req.params.id));
      for (const pid of projectIds) {
        await db.insert(projectMembers).values({
          projectId: pid,
          userId: req.params.id,
          role: nextRole,
        });
      }
    } else if (role && projectId) {
      const existingMember = await db
        .select()
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, projectId),
            eq(projectMembers.userId, req.params.id)
          )
        );
      if (existingMember.length > 0) {
        await db
          .update(projectMembers)
          .set({ role, updatedAt: new Date() })
          .where(eq(projectMembers.id, existingMember[0].id));
      } else {
        await db.insert(projectMembers).values({
          projectId,
          userId: req.params.id,
          role,
        });
      }
    }

    res.json(sanitizeProfile(updated));
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to update user profile' });
  }
});

app.delete('/api/team/profile/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.memberships.some((m) => m.role === 'pd');
    const isRe =
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 're');
    if (!isPd && !isRe) {
      return res.status(403).json({ error: 'Forbidden: Only PD or RE can delete users.' });
    }

    const targetId = req.params.id;
    if (targetId === userCtx.profile.id) {
      return res.status(400).json({ error: 'Cannot delete your own account.' });
    }

    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const targetProf = store.profiles.find((p) => p.id === targetId);
      if (!targetProf) return res.status(404).json({ error: 'User not found' });
      if (!isPd && targetProf.defaultRole === 'pd') {
        return res.status(403).json({ error: 'Resident Engineers cannot delete a Project Director.' });
      }
      store.projectMembers = store.projectMembers.filter((m) => m.userId !== targetId);
      store.snags.forEach((s) => {
        if (s.createdBy === targetId) s.createdBy = null;
        if (s.verifiedBy === targetId) s.verifiedBy = null;
      });
      store.snagPhotos.forEach((ph) => {
        if (ph.takenBy === targetId) ph.takenBy = null;
      });
      store.snagEvents.forEach((ev) => {
        if (ev.userId === targetId) ev.userId = null;
      });
      store.extensionRequests.forEach((ex) => {
        if (ex.requestedBy === targetId) ex.requestedBy = null;
        if (ex.decidedBy === targetId) ex.decidedBy = null;
      });
      store.numberBlocks.forEach((nb) => {
        if (nb.userId === targetId) nb.userId = null;
      });
      store.signoffs.forEach((sg) => {
        if (sg.userId === targetId) sg.userId = null;
      });
      store.notifications = store.notifications.filter((n) => n.recipientUserId !== targetId);
      store.profiles = store.profiles.filter((p) => p.id !== targetId);
      saveServerMemoryDb();
      return res.json({ ok: true });
    }

    const targetRows = await db.select().from(profiles).where(eq(profiles.id, targetId));
    const targetProf = targetRows[0];
    if (!targetProf) return res.status(404).json({ error: 'User not found' });
    if (!isPd && targetProf.defaultRole === 'pd') {
      return res.status(403).json({ error: 'Resident Engineers cannot delete a Project Director.' });
    }

    await db.update(snags).set({ createdBy: null }).where(eq(snags.createdBy, targetId));
    await db.update(snags).set({ verifiedBy: null }).where(eq(snags.verifiedBy, targetId));
    await db.update(snagPhotos).set({ takenBy: null }).where(eq(snagPhotos.takenBy, targetId));
    await db.update(snagEvents).set({ userId: null }).where(eq(snagEvents.userId, targetId));
    await db
      .update(extensionRequests)
      .set({ requestedBy: null })
      .where(eq(extensionRequests.requestedBy, targetId));
    await db
      .update(extensionRequests)
      .set({ decidedBy: null })
      .where(eq(extensionRequests.decidedBy, targetId));
    await db.update(numberBlocks).set({ userId: null }).where(eq(numberBlocks.userId, targetId));
    await db.update(signoffs).set({ userId: null }).where(eq(signoffs.userId, targetId));
    await db
      .delete(notifications)
      .where(eq(notifications.recipientUserId, targetId));
    await db.delete(projectMembers).where(eq(projectMembers.userId, targetId));
    await db.delete(profiles).where(eq(profiles.id, targetId));

    res.json({ ok: true });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to delete user' });
  }
});

// 16. Notifications & Scheduled Digest / Weekly Report Trigger
app.post('/api/notifications/mark-read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { notificationIds } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      if (Array.isArray(notificationIds)) {
        store.notifications.forEach((n) => {
          if (notificationIds.includes(n.id)) n.read = true;
        });
        saveServerMemoryDb();
      }
      return res.json({ ok: true });
    }

    if (Array.isArray(notificationIds) && notificationIds.length > 0) {
      await db
        .update(notifications)
        .set({ read: true, updatedAt: new Date() })
        .where(inArray(notifications.id, notificationIds));
    }
    res.json({ ok: true });
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to mark notifications read' });
  }
});

app.post('/api/notifications/trigger-digest', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { projectId, mode } = req.body;
    const usePg = await isDatabaseHealthy();
    const projectSnags = usePg
      ? await db
          .select()
          .from(snags)
          .where(and(eq(snags.projectId, projectId), eq(snags.voided, false)))
      : getServerMemoryDb().snags.filter((s) => s.projectId === projectId && !s.voided);

    const todayStr = new Date().toISOString().split('T')[0];
    const in48h = new Date(Date.now() + 86400000 * 2).toISOString().split('T')[0];

    const overdueCount = projectSnags.filter(
      (s) => s.status !== 'closed' && s.targetDate < todayStr
    ).length;
    const due48hCount = projectSnags.filter(
      (s) => s.status !== 'closed' && s.targetDate >= todayStr && s.targetDate <= in48h
    ).length;
    const awaitingCount = projectSnags.filter((s) => s.status === 'rectified').length;

    const title =
      mode === 'weekly_report'
        ? 'Scheduled Monday 08:00 GST Weekly Report Dispatched'
        : 'Daily 48-Hour & Overdue Snag Digest Dispatched';
    const body =
      mode === 'weekly_report'
        ? `Weekly Snagging & De-Snagging Report sent to PD, RE, and Contractor PMs (${projectSnags.length} total snags, ${overdueCount} overdue, ${awaitingCount} awaiting verification).`
        : `Daily Digest dispatched via Email & Web Push: ${overdueCount} Overdue snags and ${due48hCount} snags due within 48 hours.`;

    if (!usePg) {
      const store = getServerMemoryDb();
      const notif = {
        id: `notif-${Date.now()}`,
        projectId,
        recipientUserId: null,
        recipientOrgId: null,
        recipientRole: 'pd',
        type: mode === 'weekly_report' ? 'weekly_report' : 'digest',
        title,
        body,
        snagId: null,
        snagNo: '',
        read: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.notifications.unshift(notif);
      saveServerMemoryDb();
      return res.json(notif);
    }

    const [notif] = await db
      .insert(notifications)
      .values({
        projectId,
        recipientRole: 'pd',
        type: mode === 'weekly_report' ? 'weekly_report' : 'digest',
        title,
        body,
        read: false,
      })
      .returning();

    if (mode === 'weekly_report') {
      await db
        .update(projects)
        .set({ lastWeeklyReportAt: new Date(), updatedAt: new Date() })
        .where(eq(projects.id, projectId));
    }

    res.json(notif);
  } catch (error: any) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || 'Failed to dispatch digest' });
  }
});

// Shared helper for full DB snapshot (always strips password hashes)
async function collectDatabaseBackupSnapshot(
  userCtx: Awaited<ReturnType<typeof getReqUserContext>>,
  role: 'pd' | 're'
) {
  const usePg = await isDatabaseHealthy();
  let tableData;
  if (usePg) {
    const [
      orgRows,
      profileRows,
      projectRows,
      memberRows,
      locationRows,
      tradeRows,
      snagRows,
      photoRows,
      eventRows,
      extRows,
      blockRows,
      signoffRows,
      notifRows,
    ] = await Promise.all([
      db.select().from(organisations),
      db.select().from(profiles),
      db.select().from(projects),
      db.select().from(projectMembers),
      db.select().from(locations),
      db.select().from(trades),
      db.select().from(snags),
      db.select().from(snagPhotos),
      db.select().from(snagEvents),
      db.select().from(extensionRequests),
      db.select().from(numberBlocks),
      db.select().from(signoffs),
      db.select().from(notifications),
    ]);
    tableData = {
      organisations: orgRows,
      profiles: profileRows.map((p) => sanitizeProfile(p)),
      projects: projectRows,
      projectMembers: memberRows,
      locations: locationRows,
      trades: tradeRows,
      snags: snagRows,
      snagPhotos: photoRows,
      snagEvents: eventRows,
      extensionRequests: extRows,
      numberBlocks: blockRows,
      signoffs: signoffRows,
      notifications: notifRows,
    };
  } else {
    const store = getServerMemoryDb();
    tableData = {
      organisations: store.organisations,
      profiles: store.profiles.map((p) => sanitizeProfile(p)),
      projects: store.projects,
      projectMembers: store.projectMembers,
      locations: store.locations,
      trades: store.trades,
      snags: store.snags,
      snagPhotos: store.snagPhotos,
      snagEvents: store.snagEvents,
      extensionRequests: store.extensionRequests,
      numberBlocks: store.numberBlocks,
      signoffs: store.signoffs,
      notifications: store.notifications,
    };
  }

  const counts = {
    organisations: tableData.organisations.length,
    profiles: tableData.profiles.length,
    projects: tableData.projects.length,
    projectMembers: tableData.projectMembers.length,
    locations: tableData.locations.length,
    trades: tableData.trades.length,
    snags: tableData.snags.length,
    snagPhotos: tableData.snagPhotos.length,
    snagEvents: tableData.snagEvents.length,
    extensionRequests: tableData.extensionRequests.length,
    numberBlocks: tableData.numberBlocks.length,
    signoffs: tableData.signoffs.length,
    notifications: tableData.notifications.length,
  };

  return {
    version: '1.0',
    app: 'Graphite SnagTrack',
    exportedAt: new Date().toISOString(),
    exportedBy: {
      id: userCtx.profile.id,
      fullName: userCtx.profile.fullName,
      email: userCtx.profile.email,
      role,
    },
    source: usePg ? 'postgresql' : 'server_store',
    counts,
    tables: tableData,
  };
}

function shouldSkipBackupDir(dirName: string): boolean {
  const skipDirs = new Set([
    'node_modules',
    '.git',
    'dist',
    'dev-dist',
    'build',
    'coverage',
    '.vercel',
    '.cache',
    '.next',
    '.aistudio',
    'tmp',
    '.tmp',
  ]);
  return skipDirs.has(dirName);
}

function shouldSkipBackupFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (lower === '.env.example') return false;
  if (lower === '.env' || lower.startsWith('.env.')) return true;
  if (lower === '.ds_store' || lower === 'thumbs.db') return true;
  if (
    lower.endsWith('.log') ||
    lower.endsWith('.pem') ||
    lower.endsWith('.key') ||
    lower.endsWith('.p12') ||
    lower.endsWith('.pfx') ||
    lower.endsWith('.sqlite') ||
    lower.endsWith('.db')
  ) {
    return true;
  }
  if (
    lower.includes('service-account') ||
    lower.includes('credentials') ||
    lower.includes('secret')
  ) {
    return true;
  }
  return false;
}

// 17. Full Database Backup Export (PD / RE only — strips password hashes)
app.get('/api/backup/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.memberships.some((m) => m.role === 'pd');
    const isRe =
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 're');
    if (!isPd && !isRe) {
      return res
        .status(403)
        .json({ error: 'Forbidden: Only Project Director (PD) or Resident Engineer (RE) can export database backups.' });
    }

    const payload = await collectDatabaseBackupSnapshot(userCtx, isPd ? 'pd' : 're');
    const dateStamp = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="graphite-db-backup-${dateStamp}.json"`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json(payload);
  } catch (error: any) {
    logApiError(req, error);
    res.status(500).json({ error: error.message || 'Failed to export database backup' });
  }
});

// 18. Full Project Source Code + Optional Live Database ZIP (PD / RE only)
app.get('/api/backup/source-zip', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd =
      userCtx.profile.defaultRole === 'pd' ||
      userCtx.memberships.some((m) => m.role === 'pd');
    const isRe =
      userCtx.profile.defaultRole === 're' ||
      userCtx.memberships.some((m) => m.role === 're');
    if (!isPd && !isRe) {
      return res.status(403).json({
        error: 'Forbidden: Only Project Director (PD) or Resident Engineer (RE) can download project backups.',
      });
    }

    const rootDir = path.resolve(process.cwd());
    if (!fs.existsSync(path.join(rootDir, 'src'))) {
      return res.status(404).json({
        error: 'Project source files are only available from the live AI Studio app server. Open the AI Studio app link to download the full source ZIP.',
      });
    }

    const includeDb = String(req.query.includeDatabase || 'true').toLowerCase() !== 'false';
    const dateStamp = new Date().toISOString().split('T')[0];
    const folderPrefix = `graphite-snagtrack-${dateStamp}`;
    const zip = new JSZip();
    const projectFolder = zip.folder(folderPrefix);
    if (!projectFolder) {
      throw new Error('Could not initialize backup archive.');
    }

    let fileCount = 0;
    const maxFileSize = 25 * 1024 * 1024; // 25 MB safety limit per file

    const walkDirectory = (currentDir: string) => {
      const entries = fs.readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const absPath = path.resolve(currentDir, entry.name);
        // Strictly keep reads confined inside project root directory
        if (!absPath.startsWith(rootDir + path.sep)) continue;

        let stats: fs.Stats;
        try {
          stats = fs.lstatSync(absPath);
        } catch {
          continue;
        }
        if (stats.isSymbolicLink()) continue;

        if (stats.isDirectory()) {
          if (shouldSkipBackupDir(entry.name)) continue;
          walkDirectory(absPath);
        } else if (stats.isFile()) {
          if (shouldSkipBackupFile(entry.name)) continue;
          if (stats.size > maxFileSize) continue;
          const relPath = path.relative(rootDir, absPath).replace(/\\/g, '/');
          projectFolder.file(relPath, fs.readFileSync(absPath));
          fileCount++;
        }
      }
    };

    walkDirectory(rootDir);

    if (includeDb) {
      const dbSnapshot = await collectDatabaseBackupSnapshot(userCtx, isPd ? 'pd' : 're');
      projectFolder.file(
        `database-backup/graphite-db-backup-${dateStamp}.json`,
        JSON.stringify(dbSnapshot, null, 2)
      );
    }

    projectFolder.file(
      'BACKUP_README.txt',
      [
        'Graphite SnagTrack — Complete Backup Package',
        `Exported At: ${new Date().toISOString()}`,
        `Exported By: ${userCtx.profile.fullName} (${userCtx.profile.email})`,
        `Source Files Included: ${fileCount}`,
        `Database Backup Included: ${includeDb ? `YES (database-backup/graphite-db-backup-${dateStamp}.json)` : 'NO'}`,
        '',
        'How to run this project on your computer:',
        '1. Unzip this folder.',
        '2. Install Node.js (v20 or newer).',
        '3. Open a terminal inside the unzipped folder and run: npm install',
        '4. Run locally: npm run dev',
        '5. Build for production: npm run build',
        '',
        'Security Note:',
        'Secret .env files, private keys, and user passwords are excluded from this backup.',
      ].join('\n')
    );

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const filename = includeDb
      ? `graphite-complete-backup-${dateStamp}.zip`
      : `graphite-source-code-${dateStamp}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  } catch (error: any) {
    logApiError(req, error);
    res.status(500).json({ error: error.message || 'Failed to generate project ZIP backup' });
  }
});

async function startServer() {
  const distPath = path.join(process.cwd(), 'dist');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(path.join(distPath, 'index.html'))) {
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 @vite/client still opens an HMR WebSocket in middleware mode even with hmr/ws disabled.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code
          .replace(
            'async connect(handlers) {',
            'async connect(_handlers) { return;'
          )
          .replace(
            'ws.send(JSON.stringify(data));',
            'if (ws?.readyState === 1) ws.send(JSON.stringify(data));'
          )
          .replace(
            'send(data) {\n\t\t\twsTransport.send(data);\n\t\t}',
            'send(_data) {}'
          );
        res.setHeader('Cache-Control', 'no-cache');
        res.type('application/javascript').send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Graphite SnagTrack server running on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default function vercelHandler(req: any, res: any) {
  return app(req, res);
}

