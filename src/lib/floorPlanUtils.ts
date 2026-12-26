import type { DisciplineType, LocationNode } from '../types.ts';

export interface FloorPlanZoneMeta {
  x: number; // % left (0..100)
  y: number; // % top (0..100)
  w: number; // % width (3..100)
  h: number; // % height (3..100)
  grid?: string;
  discipline?: DisciplineType;
  tradeCode?: string;
  actionByOrgId?: string | null;
}

const ZONE_PREFIX = 'zone:';

export function serializeFloorPlanZone(meta: FloorPlanZoneMeta): string {
  const clean: FloorPlanZoneMeta = {
    x: Math.max(0, Math.min(97, Math.round(meta.x))),
    y: Math.max(0, Math.min(97, Math.round(meta.y))),
    w: Math.max(4, Math.min(100, Math.round(meta.w))),
    h: Math.max(4, Math.min(100, Math.round(meta.h))),
  };
  if (meta.grid?.trim()) clean.grid = meta.grid.trim().slice(0, 40);
  if (meta.discipline === 'civil' || meta.discipline === 'mep') {
    clean.discipline = meta.discipline;
  }
  if (meta.tradeCode?.trim()) clean.tradeCode = meta.tradeCode.trim().slice(0, 20);
  if (meta.actionByOrgId?.trim()) clean.actionByOrgId = meta.actionByOrgId.trim().slice(0, 128);
  return `${ZONE_PREFIX}${JSON.stringify(clean)}`;
}

export function parseFloorPlanZone(loc: Pick<LocationNode, 'floorPlanUrl'>): FloorPlanZoneMeta | null {
  const raw = loc.floorPlanUrl || '';
  if (!raw.startsWith(ZONE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(raw.slice(ZONE_PREFIX.length));
    if (
      typeof parsed?.x === 'number' &&
      typeof parsed?.y === 'number' &&
      typeof parsed?.w === 'number' &&
      typeof parsed?.h === 'number'
    ) {
      return {
        x: Math.max(0, Math.min(97, parsed.x)),
        y: Math.max(0, Math.min(97, parsed.y)),
        w: Math.max(4, Math.min(100, parsed.w)),
        h: Math.max(4, Math.min(100, parsed.h)),
        grid: typeof parsed.grid === 'string' ? parsed.grid : undefined,
        discipline:
          parsed.discipline === 'civil' || parsed.discipline === 'mep'
            ? parsed.discipline
            : undefined,
        tradeCode: typeof parsed.tradeCode === 'string' ? parsed.tradeCode : undefined,
        actionByOrgId:
          typeof parsed.actionByOrgId === 'string' ? parsed.actionByOrgId : null,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function parseRoomNamesList(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

export function inferLevelNameFromFilename(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  const cleaned = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Floor Level';
  return cleaned
    .split(' ')
    .map((word) => (word.length <= 3 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1)))
    .join(' ')
    .slice(0, 80);
}

export async function compressFloorPlanImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" is not a supported image. Please upload PNG, JPG, or WEBP floor plans.`);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(`Could not decode image "${file.name}".`));
      img.onload = () => {
        const MAX_WIDTH = 1600;
        const scale = img.width > MAX_WIDTH ? MAX_WIDTH / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function computeGridRefFromPin(pinX: number, pinY: number): string {
  const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const clampedX = Math.max(0, Math.min(99.9, pinX));
  const clampedY = Math.max(0, Math.min(99.9, pinY));
  const colIdx = Math.floor((clampedX / 100) * cols.length);
  const rowNum = Math.floor((clampedY / 100) * 6) + 1;
  return `${cols[colIdx]}-0${rowNum}`;
}
