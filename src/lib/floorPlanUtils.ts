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

export interface PresetFloorPlanZone {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  grid: string;
  discipline: DisciplineType;
  tradeCode: string;
}

// Default clickable room/zone map matching the built-in architectural CAD drawing
// (level_architectural_floorplan_1794308101017.jpg). Custom mapped zones always take priority.
export const DEFAULT_FLOOR_PLAN_ZONES: PresetFloorPlanZone[] = [
  // North Wing (Grid 1–3)
  { id: 'cad-office-a1', name: 'Office A1 (16.78 sqm)', x: 13.5, y: 15, w: 8.1, h: 17.5, grid: 'A-02', discipline: 'civil', tradeCode: 'PNT' },
  { id: 'cad-office-b1', name: 'Office B1 (15.76 sqm)', x: 21.8, y: 15, w: 8.0, h: 17.5, grid: 'B-02', discipline: 'civil', tradeCode: 'CLG' },
  { id: 'cad-stairs-north', name: 'Stairs North ST-01', x: 30.0, y: 15, w: 6.2, h: 18.0, grid: 'B-02', discipline: 'civil', tradeCode: 'MTL' },
  { id: 'cad-mep-north', name: 'MEP Plant Room North', x: 36.4, y: 20.5, w: 7.2, h: 12.5, grid: 'C-02', discipline: 'mep', tradeCode: 'HVC' },
  { id: 'cad-reception', name: 'Reception Area', x: 43.8, y: 24.5, w: 12.2, h: 8.5, grid: 'C-02', discipline: 'civil', tradeCode: 'JNR' },
  { id: 'cad-mep-east', name: 'MEP Plant Room East', x: 56.2, y: 20.5, w: 7.2, h: 12.5, grid: 'D-02', discipline: 'mep', tradeCode: 'ELE' },
  { id: 'cad-stairs-south', name: 'Stairs South ST-02', x: 63.6, y: 15, w: 6.2, h: 18.0, grid: 'E-02', discipline: 'civil', tradeCode: 'LSF' },
  { id: 'cad-office-ne', name: 'Office NE (18.75 sqm)', x: 70.0, y: 15, w: 7.4, h: 17.5, grid: 'E-02', discipline: 'civil', tradeCode: 'PNT' },
  { id: 'cad-office-fne', name: 'Office Far NE (16.38 sqm)', x: 77.6, y: 15, w: 8.1, h: 17.5, grid: 'F-02', discipline: 'civil', tradeCode: 'GLZ' },

  // Middle Wing (Grid 3–6)
  { id: 'cad-exec-a3', name: 'Executive Office', x: 13.5, y: 32.8, w: 8.1, h: 9.8, grid: 'A-03', discipline: 'civil', tradeCode: 'JNR' },
  { id: 'cad-open-plan', name: 'Open Plan Area (16.36 sqm)', x: 13.5, y: 42.9, w: 10.1, h: 16.5, grid: 'A-05', discipline: 'civil', tradeCode: 'FLR' },
  { id: 'cad-toilet-west-n', name: 'West Toilets (North)', x: 23.8, y: 32.8, w: 6.0, h: 11.2, grid: 'B-03', discipline: 'mep', tradeCode: 'PLB' },
  { id: 'cad-west-lift', name: 'West Service Lift Lobby', x: 30.0, y: 33.2, w: 3.4, h: 10.8, grid: 'B-03', discipline: 'mep', tradeCode: 'LFT' },
  { id: 'cad-corr-west', name: 'West Corridor', x: 23.8, y: 44.2, w: 9.6, h: 6.4, grid: 'B-05', discipline: 'civil', tradeCode: 'FLR' },
  { id: 'cad-toilet-west-s', name: 'West Toilets (South)', x: 23.8, y: 50.8, w: 9.6, h: 8.6, grid: 'B-05', discipline: 'mep', tradeCode: 'PLB' },
  { id: 'cad-smoke-west', name: 'Smoke Lobby West', x: 33.6, y: 33.2, w: 2.8, h: 26.2, grid: 'C-04', discipline: 'civil', tradeCode: 'LSF' },
  { id: 'cad-west-lounge', name: 'West Lounge & Work Area', x: 36.6, y: 33.2, w: 7.0, h: 26.2, grid: 'C-05', discipline: 'civil', tradeCode: 'JNR' },
  { id: 'cad-lift-lobby', name: 'Central Lift Lobby', x: 43.8, y: 33.2, w: 12.2, h: 26.2, grid: 'C-04', discipline: 'mep', tradeCode: 'LFT' },
  { id: 'cad-reception-desk', name: 'Reception Desk Area', x: 56.2, y: 33.2, w: 7.1, h: 26.2, grid: 'D-04', discipline: 'civil', tradeCode: 'JNR' },
  { id: 'cad-smoke-east', name: 'Smoke Lobby East', x: 63.5, y: 33.2, w: 2.8, h: 26.2, grid: 'E-04', discipline: 'civil', tradeCode: 'LSF' },
  { id: 'cad-east-lift', name: 'East Service Lift Lobby', x: 66.5, y: 33.2, w: 3.3, h: 10.8, grid: 'E-03', discipline: 'mep', tradeCode: 'LFT' },
  { id: 'cad-toilet-east-n', name: 'East Toilets (North)', x: 70.0, y: 32.8, w: 7.4, h: 11.2, grid: 'E-03', discipline: 'mep', tradeCode: 'PLB' },
  { id: 'cad-corr-east', name: 'East Corridor', x: 66.5, y: 44.2, w: 10.9, h: 6.4, grid: 'E-05', discipline: 'civil', tradeCode: 'FLR' },
  { id: 'cad-toilet-east-s', name: 'East Toilets (South)', x: 66.5, y: 50.8, w: 10.9, h: 8.6, grid: 'E-05', discipline: 'mep', tradeCode: 'PLB' },
  { id: 'cad-pantry', name: 'Pantry (17.50 sqm)', x: 77.6, y: 32.8, w: 8.1, h: 9.2, grid: 'F-03', discipline: 'mep', tradeCode: 'PLB' },
  { id: 'cad-boardroom', name: 'Boardroom (12.49 sqm)', x: 77.6, y: 42.2, w: 8.1, h: 8.6, grid: 'F-04', discipline: 'civil', tradeCode: 'DOR' },
  { id: 'cad-boardroom-mid', name: 'Boardroom Middle', x: 77.6, y: 51.0, w: 8.1, h: 8.4, grid: 'F-05', discipline: 'civil', tradeCode: 'DOR' },

  // South Corridor & Lower Wing (Grid 6–8)
  { id: 'cad-meeting-sw', name: 'Meeting Room (16.35 sqm)', x: 13.5, y: 59.6, w: 7.6, h: 9.8, grid: 'A-06', discipline: 'mep', tradeCode: 'LTG' },
  { id: 'cad-corr-sw', name: 'South-West Corridor', x: 21.3, y: 59.6, w: 22.3, h: 6.4, grid: 'C-06', discipline: 'civil', tradeCode: 'FLR' },
  { id: 'cad-waiting', name: 'Waiting Area', x: 43.8, y: 59.6, w: 12.2, h: 6.4, grid: 'D-06', discipline: 'civil', tradeCode: 'FLR' },
  { id: 'cad-corr-se', name: 'South-East Corridor', x: 56.2, y: 59.6, w: 21.2, h: 5.8, grid: 'E-06', discipline: 'civil', tradeCode: 'FLR' },
  { id: 'cad-boardroom-se', name: 'Boardroom (12.09 sqm)', x: 77.6, y: 59.6, w: 8.1, h: 9.8, grid: 'F-06', discipline: 'civil', tradeCode: 'DOR' },
  { id: 'cad-office-sw', name: 'Office SW (12.66 sqm)', x: 13.5, y: 69.6, w: 9.9, h: 10.7, grid: 'A-07', discipline: 'civil', tradeCode: 'FLR' },
  { id: 'cad-office-s', name: 'Office South (13.39 sqm)', x: 23.6, y: 66.2, w: 9.8, h: 14.1, grid: 'B-07', discipline: 'civil', tradeCode: 'PNT' },
  { id: 'cad-exec-suite', name: 'Executive Suite (12.78 sqm)', x: 33.6, y: 66.2, w: 10.0, h: 14.1, grid: 'C-07', discipline: 'civil', tradeCode: 'JNR' },
  { id: 'cad-core', name: 'Core', x: 43.8, y: 66.2, w: 12.2, h: 14.1, grid: 'D-07', discipline: 'civil', tradeCode: 'CON' },
  { id: 'cad-mech-room', name: 'Mechanical Room (57 sqm)', x: 56.2, y: 65.6, w: 8.1, h: 7.4, grid: 'D-06', discipline: 'mep', tradeCode: 'HVC' },
  { id: 'cad-mep-south', name: 'MEP Plant Room South (12.50 sqm)', x: 56.2, y: 73.2, w: 8.1, h: 7.1, grid: 'D-07', discipline: 'mep', tradeCode: 'DRN' },
  { id: 'cad-fire-pump', name: 'Fire Pump Room', x: 64.5, y: 65.6, w: 3.4, h: 14.7, grid: 'E-07', discipline: 'mep', tradeCode: 'FFS' },
  { id: 'cad-toilet-se', name: 'Toilet SE (7.58 sqm)', x: 68.1, y: 65.6, w: 7.0, h: 6.8, grid: 'E-07', discipline: 'mep', tradeCode: 'PLB' },
  { id: 'cad-pantry-se', name: 'Pantry SE (3.20 sqm)', x: 68.1, y: 72.6, w: 7.0, h: 7.7, grid: 'E-08', discipline: 'mep', tradeCode: 'PLB' },
  { id: 'cad-east-vestibule', name: 'East Entry Lobby', x: 75.3, y: 65.6, w: 2.1, h: 3.8, grid: 'F-07', discipline: 'civil', tradeCode: 'FLR' },
  { id: 'cad-office-se', name: 'Office SE (15.66 sqm)', x: 75.3, y: 69.6, w: 10.4, h: 10.7, grid: 'F-07', discipline: 'civil', tradeCode: 'GLZ' },
];

export function inferZoneMetaFromAreaName(areaName: string): {
  discipline: DisciplineType;
  tradeCode: string;
  grid?: string;
} {
  const n = (areaName || '').toLowerCase();
  if (n.includes('pump') || n.includes('fire')) {
    return { discipline: 'mep', tradeCode: 'FFS' };
  }
  if (n.includes('mep') || n.includes('plant') || n.includes('mechanical') || n.includes('hvac') || n.includes('ahu')) {
    return { discipline: 'mep', tradeCode: 'HVC' };
  }
  if (n.includes('lift') || n.includes('elevator')) {
    return { discipline: 'mep', tradeCode: 'LFT' };
  }
  if (n.includes('elec') || n.includes('switchgear') || n.includes('lv room') || n.includes('it wing')) {
    return { discipline: 'mep', tradeCode: 'ELE' };
  }
  if (n.includes('toilet') || n.includes('washroom') || n.includes('wc') || n.includes('pantry') || n.includes('wet')) {
    return { discipline: 'mep', tradeCode: 'PLB' };
  }
  if (n.includes('drain')) {
    return { discipline: 'mep', tradeCode: 'DRN' };
  }
  if (n.includes('science lab') || n.includes('laboratory')) {
    return { discipline: 'civil', tradeCode: 'CON', grid: 'C-04' };
  }
  if (n.includes('reception') || n.includes('admin') || n.includes('executive') || n.includes('joinery')) {
    return { discipline: 'civil', tradeCode: 'JNR', grid: 'C-02' };
  }
  if (n.includes('classroom')) {
    return { discipline: 'civil', tradeCode: 'PNT', grid: 'B-02' };
  }
  if (n.includes('sports hall') || n.includes('auditorium')) {
    return { discipline: 'mep', tradeCode: 'HVC', grid: 'D-03' };
  }
  if (n.includes('stair')) {
    return { discipline: 'civil', tradeCode: 'MTL' };
  }
  if (n.includes('boardroom') || n.includes('meeting')) {
    return { discipline: 'civil', tradeCode: 'DOR' };
  }
  if (n.includes('corridor') || n.includes('lobby') || n.includes('open plan')) {
    return { discipline: 'civil', tradeCode: 'FLR' };
  }
  if (n.includes('office')) {
    return { discipline: 'civil', tradeCode: 'CLG' };
  }
  return { discipline: 'civil', tradeCode: 'CON' };
}

export function resolveContractorForDiscipline(
  orgs: { id: string; name: string; type: string }[],
  discipline: DisciplineType,
  mainContractorOrgId?: string | null
): string | null {
  const contractors = orgs.filter(
    (o) => o.type === 'Contractor' || o.type === 'Subcontractor'
  );
  if (contractors.length === 0) return null;
  if (discipline === 'mep') {
    const mepOrg = contractors.find((o) =>
      /mep|electro|mechanical|hvac|plumb|fire/i.test(o.name)
    );
    if (mepOrg) return mepOrg.id;
  }
  if (mainContractorOrgId && contractors.some((o) => o.id === mainContractorOrgId)) {
    return mainContractorOrgId;
  }
  return contractors[0].id;
}

