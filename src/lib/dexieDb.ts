import Dexie, { type Table } from 'dexie';
import type {
  SnagRecord,
  SnagPhoto,
  SnagEvent,
  NumberBlock,
  WorkspaceBundle,
} from '../types.ts';

export interface OutboxItem {
  id?: number;
  clientUuid: string;
  operation: 'create_snag' | 'transition_snag' | 'request_extension';
  endpoint: string;
  payload: any;
  description: string;
  createdAt: string;
  retryCount: number;
  lastError?: string;
}

export interface ReferenceCacheRecord {
  key: string;
  bundle: WorkspaceBundle;
  updatedAt: string;
}

class GraphiteOfflineDB extends Dexie {
  snags!: Table<SnagRecord, string>;
  photos!: Table<SnagPhoto, string>;
  events!: Table<SnagEvent, string>;
  numberBlocks!: Table<NumberBlock, string>;
  outbox!: Table<OutboxItem, number>;
  referenceCache!: Table<ReferenceCacheRecord, string>;

  constructor() {
    super('GraphiteSnagTrackDB');
    this.version(1).stores({
      snags: 'id, projectId, no, discipline, status, category, actionByOrgId, clientUuid',
      photos: 'id, snagId, stage',
      events: 'id, snagId, at',
      numberBlocks: 'id, [projectId+discipline+deviceId]',
      outbox: '++id, clientUuid, operation, createdAt',
      referenceCache: 'key',
    });
  }
}

export const localDb = new GraphiteOfflineDB();

// Get or generate persistent device ID for offline number blocks and audit events
export function getDeviceId(): string {
  const key = 'graphite_snagtrack_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `field-dev-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

// Clear session-cached IndexedDB tables on logout while preserving shared persistent workspace store
export async function clearOfflineDatabaseOnLogout() {
  try {
    const sharedStore = await localDb.referenceCache.get('shared-Persistent-Workspace-v2');
    await localDb.snags.clear();
    await localDb.photos.clear();
    await localDb.events.clear();
    await localDb.numberBlocks.clear();
    await localDb.outbox.clear();
    await localDb.referenceCache.clear();
    if (sharedStore) {
      await localDb.referenceCache.put(sharedStore);
    }
  } catch (err) {
    console.error('Failed to clear offline DB:', err);
  }
}

// Consume next sequential snag number from local device NumberBlock (C-0001 / M-0001)
export async function consumeOfflineSnagNumber(
  projectId: string,
  discipline: 'civil' | 'mep',
  existingSnags: SnagRecord[]
): Promise<{ snagNo: string; remainingInBlock: number }> {
  const deviceId = getDeviceId();
  const blocks = await localDb.numberBlocks
    .where('[projectId+discipline+deviceId]')
    .equals([projectId, discipline, deviceId])
    .toArray();

  const prefix = discipline === 'civil' ? 'C' : 'M';
  const activeBlock = blocks.find((b) => b.nextNo <= b.endNo);

  if (activeBlock) {
    const allocated = activeBlock.nextNo;
    const nextNo = allocated + 1;
    await localDb.numberBlocks.update(activeBlock.id, { nextNo });
    return {
      snagNo: `${prefix}-${String(allocated).padStart(4, '0')}`,
      remainingInBlock: activeBlock.endNo - nextNo + 1,
    };
  }

  // Fallback local calculation if block not yet reserved
  let maxNum = 0;
  for (const s of existingSnags) {
    if (s.projectId === projectId && s.discipline === discipline) {
      const n = parseInt(s.no.replace(/[^0-9]/g, ''), 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  const next = maxNum + 1;
  return {
    snagNo: `${prefix}-${String(next).padStart(4, '0')}`,
    remainingInBlock: 0,
  };
}

/**
 * Client-side Photo Compression & Watermark Burner
 * - Resizes image to max 1280px dimension
 * - Burns a dark graphite banner into the bottom of the image with:
 *   Snag No | DD MMM YYYY HH:mm | Building / Level / Area
 * - Outputs JPEG at ~0.72 quality (<250KB target)
 */
export async function compressAndStampPhoto(
  fileOrDataUrl: File | string,
  stampMeta: {
    snagNo: string;
    locationLabel: string;
    stage: 'BEFORE' | 'AFTER';
  }
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      const maxDim = 1280;
      let width = img.width || 960;
      let height = img.height || 720;

      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return reject(new Error('Canvas context unavailable'));
      }

      // 1. Draw photo
      ctx.drawImage(img, 0, 0, width, height);

      // 2. Burn timestamp & snag metadata bar at the bottom
      const barHeight = Math.max(44, Math.round(height * 0.075));
      ctx.fillStyle = 'rgba(43, 46, 51, 0.88)';
      ctx.fillRect(0, height - barHeight, width, barHeight);

      // Orange accent stripe on left of watermark bar
      ctx.fillStyle = stampMeta.stage === 'BEFORE' ? '#B3261E' : '#2E7D32';
      ctx.fillRect(0, height - barHeight, 10, barHeight);

      const now = new Date();
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const dtStr = `${String(now.getDate()).padStart(2, '0')} ${months[now.getMonth()]} ${now.getFullYear()} ${String(
        now.getHours()
      ).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      const fontSize = Math.max(13, Math.round(barHeight * 0.36));
      ctx.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';

      const stampText = `${stampMeta.stage} · ${stampMeta.snagNo}  |  ${dtStr}  |  ${stampMeta.locationLabel}`;
      ctx.fillText(stampText, 22, height - barHeight / 2, width - 36);

      // 3. Export compressed JPEG (~0.72 quality, < 250KB)
      const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.72);
      resolve(compressedDataUrl);
    };

    img.onerror = (err) => reject(err);

    if (typeof fileOrDataUrl === 'string') {
      img.src = fileOrDataUrl;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(fileOrDataUrl);
    }
  });
}
