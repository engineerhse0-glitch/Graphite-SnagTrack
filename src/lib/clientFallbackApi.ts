import {
  calculateTargetDate,
  type WorkspaceBundle,
  type Profile,
  type Organisation,
  type Project,
  type ProjectMember,
  type LocationNode,
  type TradeItem,
  type SnagRecord,
  type SnagPhoto,
  type SnagEvent,
  type ExtensionRequest,
  type SignoffRecord,
  type NumberBlock,
  type NotificationItem,
  type RoleType,
  type DisciplineType,
} from '../types.ts';

const GENERATED_IMAGES = {
  concreteBefore: '/src/assets/images/snag_concrete_honeycomb_before_1794308091888.jpg',
  concreteAfter: '/src/assets/images/snag_concrete_honeycomb_after_1794308092382.jpg',
  mepBefore: '/src/assets/images/snag_mep_duct_insulation_before_1794308093550.jpg',
  mepAfter: '/src/assets/images/snag_mep_duct_insulation_after_1794308095132.jpg',
  floorPlan: '/src/assets/images/level_architectural_floorplan_1794308101017.jpg',
};

const DEFAULT_TRADES: { discipline: DisciplineType; code: string; name: string }[] = [
  { discipline: 'civil', code: 'CON', name: 'Concrete / Structure' },
  { discipline: 'civil', code: 'BLK', name: 'Blockwork & Plaster' },
  { discipline: 'civil', code: 'WPR', name: 'Waterproofing' },
  { discipline: 'civil', code: 'FLR', name: 'Flooring & Tiling' },
  { discipline: 'civil', code: 'CLG', name: 'Ceiling' },
  { discipline: 'civil', code: 'PNT', name: 'Painting & Wall Finishes' },
  { discipline: 'civil', code: 'DOR', name: 'Doors, Frames & Ironmongery' },
  { discipline: 'civil', code: 'ALU', name: 'Aluminium, Glazing & Facade' },
  { discipline: 'civil', code: 'JNR', name: 'Joinery & Fit-Out' },
  { discipline: 'civil', code: 'SAN', name: 'Sanitaryware & Accessories' },
  { discipline: 'civil', code: 'EXT', name: 'External Works & Landscaping' },
  { discipline: 'mep', code: 'HVC', name: 'HVAC' },
  { discipline: 'mep', code: 'PLB', name: 'Plumbing & Drainage' },
  { discipline: 'mep', code: 'FFP', name: 'Fire Fighting' },
  { discipline: 'mep', code: 'ELP', name: 'Electrical Power & Containment' },
  { discipline: 'mep', code: 'ELL', name: 'Lighting & Small Power' },
  { discipline: 'mep', code: 'ELV', name: 'ELV / ICT / CCTV / BMS' },
  { discipline: 'mep', code: 'FAS', name: 'Fire Alarm & Voice Evacuation' },
  { discipline: 'mep', code: 'LFT', name: 'Lifts & Escalators' },
  { discipline: 'mep', code: 'TCM', name: 'Testing & Commissioning' },
];

const STORAGE_KEY = 'graphite_vercel_store_v6';

interface ClientStore {
  organisations: Organisation[];
  profiles: (Profile & { password?: string })[];
  projects: Project[];
  projectMembers: ProjectMember[];
  locations: LocationNode[];
  snags: SnagRecord[];
  photos: SnagPhoto[];
  events: SnagEvent[];
  extensionRequests: ExtensionRequest[];
  signoffs: SignoffRecord[];
  numberBlocks: NumberBlock[];
  notifications: NotificationItem[];
  customTrades?: TradeItem[];
}

function createInitialStore(): ClientStore {
  const nowIso = new Date().toISOString();
  const orgGraphiteId = 'bc1c221c-726b-4581-a46d-efaefbb84390';
  const orgChicagoId = '1aad541d-2a67-4707-ae53-ea54c5c1b865';
  const orgElectroId = 'd64ccc5b-831e-4d78-8afb-442d342a529a';
  const orgMarjanId = 'a90c1122-3b4d-4e5f-8a1b-2c3d4e5f6a7b';

  const profPdId = '05e4b057-4bfb-40e1-bc4e-d867d39a8f90';
  const profReId = '965925df-cbe1-4ba9-8d27-6035262896db';
  const profInspId = 'ce8aba93-77b5-4480-a6c0-137efa021216';
  const profConCivilId = '66c87bff-a061-4809-af35-e92f8a07266b';
  const profConMepId = '85b91d78-44e1-4c93-a4db-8c9ce6702fb4';

  const rakProjId = 'e41b2c3d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const bldgAcademicId = 'b1000000-0000-4000-8000-000000000001';
  const bldgSportsId = 'b1000000-0000-4000-8000-000000000002';
  const lvlGroundAcadId = 'b2000000-0000-4000-8000-000000000001';
  const lvlFirstAcadId = 'b2000000-0000-4000-8000-000000000002';
  const lvlGroundSportsId = 'b2000000-0000-4000-8000-000000000003';

  return {
    organisations: [
      {
        id: orgGraphiteId,
        name: 'Graphite International LLC',
        type: 'Consultant',
        projectManager: 'Dhafir Al Jewad',
        phone: '+971 4 388 9200',
        email: 'info@graphite-intl.ae',
        officeAddress: 'Office 1402, Business Bay Tower, Dubai, UAE',
        isDemo: false,
      },
      {
        id: orgChicagoId,
        name: 'Chicago Maintenance and Contracting LLC',
        type: 'Contractor',
        projectManager: 'Eng. Rakesh',
        phone: '+971 4 399 5000',
        email: 'rakesh@chicago.ae',
        officeAddress: 'Sheikh Zayed Road, Trade Centre 1, Dubai, UAE',
        isDemo: false,
      },
      {
        id: orgElectroId,
        name: 'Electro RAK',
        type: 'Subcontractor',
        projectManager: 'Eng. Faisal Qureshi',
        phone: '+971 4 266 7410',
        email: 'f.qureshi@emirates-mep.ae',
        officeAddress: 'Plot 34, Al Quoz Industrial Area 3, Dubai, UAE',
        isDemo: false,
      },
      {
        id: orgMarjanId,
        name: 'Marjan',
        type: 'Client',
        projectManager: 'Peter',
        phone: '+971 7 236 1900',
        email: 'estates@rak-academy.ae',
        officeAddress: 'Al Hamra Village Academic Campus, Ras Al Khaimah, UAE',
        isDemo: false,
      },
    ],
    profiles: [
      {
        id: profPdId,
        uid: 'user-pd-dhafir',
        username: 'admin',
        password: 'admin',
        defaultRole: 'pd',
        fullName: 'Dhafir Al Jewad',
        email: 'd.aljewad@graphite-intl.ae',
        phone: '+971 50 482 9100',
        organisationId: orgGraphiteId,
        active: true,
        twoFactorEnabled: false,
        isDemo: false,
        hasPasswordSet: true,
        invitePending: false,
      },
      {
        id: profReId,
        uid: 'user-re-mahmoud',
        username: 'm.saady',
        password: 're',
        defaultRole: 're',
        fullName: 'Mahmoud Saady',
        email: 'm.saady@graphite-intl.ae',
        phone: '+971 52 719 3402',
        organisationId: orgGraphiteId,
        active: true,
        twoFactorEnabled: false,
        isDemo: false,
        hasPasswordSet: true,
        invitePending: false,
      },
      {
        id: profInspId,
        uid: 'user-insp-kasim',
        username: 'kasim',
        password: 'kasim',
        defaultRole: 'insp',
        fullName: 'Abul Kasim',
        email: 'kasim@graphite-arch.com',
        phone: '+971 55 831 2094',
        organisationId: orgGraphiteId,
        active: true,
        twoFactorEnabled: false,
        isDemo: false,
        hasPasswordSet: true,
        invitePending: false,
      },
      {
        id: profConCivilId,
        uid: 'user-con-rakesh',
        username: 'rakesh',
        password: 'rakesh',
        defaultRole: 'con',
        fullName: 'Rakesh Kumar',
        email: 'rakesh@chicago.ae',
        phone: '+971 56 392 8810',
        organisationId: orgChicagoId,
        active: true,
        twoFactorEnabled: false,
        isDemo: false,
        hasPasswordSet: true,
        invitePending: false,
      },
      {
        id: profConMepId,
        uid: 'user-con-faisal',
        username: 'f.qureshi',
        password: 'contractor',
        defaultRole: 'con',
        fullName: 'Eng. Faisal Qureshi',
        email: 'f.qureshi@emirates-mep.ae',
        phone: '+971 54 910 4421',
        organisationId: orgElectroId,
        active: true,
        twoFactorEnabled: false,
        isDemo: false,
        hasPasswordSet: true,
        invitePending: false,
      },
    ],
    projects: [
      {
        id: rakProjId,
        name: 'RAK Academy Al Hamra',
        client: 'Marjan',
        mainContractorOrgId: orgChicagoId,
        consultant: 'Graphite International LLC',
        contractNo: 'GI-RAK-2026-CRK-01',
        handoverDate: '2026-12-15',
        catDays: { A: 3, B: 7, C: 14 },
        logoUrl: '',
        weeklyReportEnabled: true,
        lastWeeklyReportAt: null,
        status: 'Active',
        isDemo: false,
      },
    ],
    projectMembers: [
      { id: 'pm-rak-1', projectId: rakProjId, userId: profPdId, role: 'pd' },
      { id: 'pm-rak-2', projectId: rakProjId, userId: profReId, role: 're' },
      { id: 'pm-rak-3', projectId: rakProjId, userId: profInspId, role: 'insp' },
      { id: 'pm-rak-4', projectId: rakProjId, userId: profConCivilId, role: 'con' },
      { id: 'pm-rak-5', projectId: rakProjId, userId: profConMepId, role: 'con' },
    ],
    locations: [
      { id: bldgAcademicId, projectId: rakProjId, parentId: null, type: 'building', name: 'Main Academic Block', sortOrder: 1, floorPlanUrl: '' },
      { id: bldgSportsId, projectId: rakProjId, parentId: null, type: 'building', name: 'Sports & Auditorium Complex', sortOrder: 2, floorPlanUrl: '' },
      { id: lvlGroundAcadId, projectId: rakProjId, parentId: bldgAcademicId, type: 'level', name: 'Ground Floor — Academic & Labs', sortOrder: 1, floorPlanUrl: GENERATED_IMAGES.floorPlan },
      { id: lvlFirstAcadId, projectId: rakProjId, parentId: bldgAcademicId, type: 'level', name: 'First Floor — Classrooms & IT Wing', sortOrder: 2, floorPlanUrl: GENERATED_IMAGES.floorPlan },
      { id: lvlGroundSportsId, projectId: rakProjId, parentId: bldgSportsId, type: 'level', name: 'Ground Floor — Sports Hall & Plant', sortOrder: 3, floorPlanUrl: GENERATED_IMAGES.floorPlan },
      { id: 'b3000000-0000-4000-8000-000000000001', projectId: rakProjId, parentId: lvlGroundAcadId, type: 'area', name: 'Science Laboratory G-04', sortOrder: 1, floorPlanUrl: '' },
      { id: 'b3000000-0000-4000-8000-000000000002', projectId: rakProjId, parentId: lvlGroundAcadId, type: 'area', name: 'Main Reception & Administration', sortOrder: 2, floorPlanUrl: '' },
      { id: 'b3000000-0000-4000-8000-000000000003', projectId: rakProjId, parentId: lvlFirstAcadId, type: 'area', name: 'Classroom Wing 1A', sortOrder: 1, floorPlanUrl: '' },
      { id: 'b3000000-0000-4000-8000-000000000004', projectId: rakProjId, parentId: lvlGroundSportsId, type: 'area', name: 'Multipurpose Sports Hall', sortOrder: 1, floorPlanUrl: '' },
    ],
    snags: [
      {
        id: 'c1000000-0000-4000-8000-000000000001',
        projectId: rakProjId,
        no: 'C-0001',
        discipline: 'civil',
        source: 'consultant',
        buildingId: bldgAcademicId,
        levelId: lvlGroundAcadId,
        area: 'Science Laboratory G-04',
        grid: 'C-04',
        tradeCode: 'CON',
        description: 'Surface honeycombing and exposed coarse aggregate at structural column C-04 base joint (45mm depth) in Science Laboratory G-04. Requires non-shrink structural repair mortar per approved method statement.',
        category: 'A',
        targetDate: '2026-11-08',
        actionByOrgId: orgChicagoId,
        status: 'open',
        actionTaken: '',
        rejectionRemark: '',
        verificationRemark: '',
        createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
        updatedAt: nowIso,
        createdBy: profInspId,
        createdByName: 'Abul Kasim',
        createdRole: 'insp',
        rectifiedAt: null,
        closedAt: null,
        verifiedBy: null,
        verifiedByName: '',
        voided: false,
        voidReason: '',
        clientUuid: 'rak-snag-c-0001',
        deviceId: 'ipad-pro-site-01',
        pinX: 28,
        pinY: 42,
        isDemo: false,
      },
      {
        id: 'c1000000-0000-4000-8000-000000000002',
        projectId: rakProjId,
        no: 'C-0002',
        discipline: 'civil',
        source: 'consultant',
        buildingId: bldgAcademicId,
        levelId: lvlGroundAcadId,
        area: 'Main Reception & Administration',
        grid: 'D-05',
        tradeCode: 'FLR',
        description: 'Porcelain floor tile lippage exceeding 2mm tolerance adjacent to Main Reception entrance threshold and hollow sound detected on 4 tiles.',
        category: 'B',
        targetDate: '2026-11-16',
        actionByOrgId: orgChicagoId,
        status: 'rectified',
        actionTaken: 'Removed 4 affected 600x600mm porcelain tiles, re-levelled screed bed with polymer-modified adhesive, grouted with epoxy joint filler and checked with 2m straightedge.',
        rejectionRemark: '',
        verificationRemark: '',
        createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
        updatedAt: nowIso,
        createdBy: profInspId,
        createdByName: 'Abul Kasim',
        createdRole: 'insp',
        rectifiedAt: new Date(Date.now() - 86400000 * 1).toISOString(),
        closedAt: null,
        verifiedBy: null,
        verifiedByName: '',
        voided: false,
        voidReason: '',
        clientUuid: 'rak-snag-c-0002',
        deviceId: 'ipad-pro-site-01',
        pinX: 48,
        pinY: 52,
        isDemo: false,
      },
      {
        id: 'c1000000-0000-4000-8000-000000000003',
        projectId: rakProjId,
        no: 'C-0003',
        discipline: 'civil',
        source: 'consultant',
        buildingId: bldgAcademicId,
        levelId: lvlFirstAcadId,
        area: 'Classroom Wing 1A',
        grid: 'B-02',
        tradeCode: 'DOR',
        description: 'FD60 fire-rated timber classroom door intumescent smoke seal damaged along latch stile and overhead closer fails to latch from 15-degree opening angle.',
        category: 'A',
        targetDate: '2026-11-09',
        actionByOrgId: orgChicagoId,
        status: 'rejected',
        actionTaken: 'Adjusted door closer tension screw along top jamb.',
        rejectionRemark: 'Intumescent brush smoke seal along latch stile was not replaced and 4mm perimeter gap exceeds fire certification tolerance. Replace seal and re-submit.',
        verificationRemark: '',
        createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
        updatedAt: nowIso,
        createdBy: profReId,
        createdByName: 'Mahmoud Saady',
        createdRole: 're',
        rectifiedAt: null,
        closedAt: null,
        verifiedBy: null,
        verifiedByName: '',
        voided: false,
        voidReason: '',
        clientUuid: 'rak-snag-c-0003',
        deviceId: 'iphone-15-re',
        pinX: 22,
        pinY: 36,
        isDemo: false,
      },
      {
        id: 'c1000000-0000-4000-8000-000000000004',
        projectId: rakProjId,
        no: 'M-0001',
        discipline: 'mep',
        source: 'consultant',
        buildingId: bldgSportsId,
        levelId: lvlGroundSportsId,
        area: 'Multipurpose Sports Hall',
        grid: 'D-03',
        tradeCode: 'HVC',
        description: 'Torn elastomeric thermal insulation and unsealed vapour barrier aluminium foil tape on 100mm chilled water supply header serving Sports Hall AHU-02.',
        category: 'A',
        targetDate: '2026-11-14',
        actionByOrgId: orgElectroId,
        status: 'rectified',
        actionTaken: 'Replaced damaged 25mm Class O elastomeric pipe insulation section, sealed all longitudinal and circumferential joints with adhesive-backed aluminium foil vapour tape.',
        rejectionRemark: '',
        verificationRemark: '',
        createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
        updatedAt: nowIso,
        createdBy: profInspId,
        createdByName: 'Abul Kasim',
        createdRole: 'insp',
        rectifiedAt: new Date(Date.now() - 3600000 * 6).toISOString(),
        closedAt: null,
        verifiedBy: null,
        verifiedByName: '',
        voided: false,
        voidReason: '',
        clientUuid: 'rak-snag-m-0001',
        deviceId: 'ipad-pro-site-01',
        pinX: 58,
        pinY: 32,
        isDemo: false,
      },
      {
        id: 'c1000000-0000-4000-8000-000000000005',
        projectId: rakProjId,
        no: 'M-0002',
        discipline: 'mep',
        source: 'consultant',
        buildingId: bldgAcademicId,
        levelId: lvlGroundAcadId,
        area: 'Main Reception & Administration',
        grid: 'D-04',
        tradeCode: 'FAS',
        description: 'Addressable optical smoke detector loop L1-D042 in Main Reception missing protective dust cover removal and phenolic engraved loop address label.',
        category: 'C',
        targetDate: '2026-11-20',
        actionByOrgId: orgElectroId,
        status: 'closed',
        actionTaken: 'Removed construction dust cap, vacuum-cleaned chamber, affixed trauma-etched red/white address label L1-D042, and verified cause-and-effect at FACP.',
        rejectionRemark: '',
        verificationRemark: 'Verified detector polling and address label at Main Fire Alarm Control Panel.',
        createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
        updatedAt: nowIso,
        createdBy: profInspId,
        createdByName: 'Abul Kasim',
        createdRole: 'insp',
        rectifiedAt: new Date(Date.now() - 86400000 * 3).toISOString(),
        closedAt: new Date(Date.now() - 86400000 * 1).toISOString(),
        verifiedBy: profInspId,
        verifiedByName: 'Abul Kasim',
        voided: false,
        voidReason: '',
        clientUuid: 'rak-snag-m-0002',
        deviceId: 'ipad-pro-site-01',
        pinX: 52,
        pinY: 48,
        isDemo: false,
      },
    ],
    photos: [
      { id: 'sp-1', snagId: 'c1000000-0000-4000-8000-000000000001', stage: 'before', storagePath: GENERATED_IMAGES.concreteBefore, thumbPath: GENERATED_IMAGES.concreteBefore, takenAt: nowIso, takenBy: profInspId, takenByName: 'Abul Kasim', deviceId: 'ipad-pro-site-01' },
      { id: 'sp-2', snagId: 'c1000000-0000-4000-8000-000000000002', stage: 'before', storagePath: GENERATED_IMAGES.concreteBefore, thumbPath: GENERATED_IMAGES.concreteBefore, takenAt: nowIso, takenBy: profInspId, takenByName: 'Abul Kasim', deviceId: 'ipad-pro-site-01' },
      { id: 'sp-3', snagId: 'c1000000-0000-4000-8000-000000000002', stage: 'after', storagePath: GENERATED_IMAGES.concreteAfter, thumbPath: GENERATED_IMAGES.concreteAfter, takenAt: nowIso, takenBy: profConCivilId, takenByName: 'Rakesh Kumar', deviceId: 'android-con-02' },
      { id: 'sp-4', snagId: 'c1000000-0000-4000-8000-000000000003', stage: 'before', storagePath: GENERATED_IMAGES.concreteBefore, thumbPath: GENERATED_IMAGES.concreteBefore, takenAt: nowIso, takenBy: profReId, takenByName: 'Mahmoud Saady', deviceId: 'iphone-15-re' },
      { id: 'sp-5', snagId: 'c1000000-0000-4000-8000-000000000003', stage: 'after', storagePath: GENERATED_IMAGES.concreteAfter, thumbPath: GENERATED_IMAGES.concreteAfter, takenAt: nowIso, takenBy: profConCivilId, takenByName: 'Rakesh Kumar', deviceId: 'android-con-02' },
      { id: 'sp-6', snagId: 'c1000000-0000-4000-8000-000000000004', stage: 'before', storagePath: GENERATED_IMAGES.mepBefore, thumbPath: GENERATED_IMAGES.mepBefore, takenAt: nowIso, takenBy: profInspId, takenByName: 'Abul Kasim', deviceId: 'ipad-pro-site-01' },
      { id: 'sp-7', snagId: 'c1000000-0000-4000-8000-000000000004', stage: 'after', storagePath: GENERATED_IMAGES.mepAfter, thumbPath: GENERATED_IMAGES.mepAfter, takenAt: nowIso, takenBy: profConMepId, takenByName: 'Eng. Faisal Qureshi', deviceId: 'android-mep-01' },
      { id: 'sp-8', snagId: 'c1000000-0000-4000-8000-000000000005', stage: 'before', storagePath: GENERATED_IMAGES.mepBefore, thumbPath: GENERATED_IMAGES.mepBefore, takenAt: nowIso, takenBy: profInspId, takenByName: 'Abul Kasim', deviceId: 'ipad-pro-site-01' },
      { id: 'sp-9', snagId: 'c1000000-0000-4000-8000-000000000005', stage: 'after', storagePath: GENERATED_IMAGES.mepAfter, thumbPath: GENERATED_IMAGES.mepAfter, takenAt: nowIso, takenBy: profConMepId, takenByName: 'Eng. Faisal Qureshi', deviceId: 'android-mep-01' },
    ],
    events: [
      { id: 'se-1', snagId: 'c1000000-0000-4000-8000-000000000001', action: 'snag_raised', fromStatus: '', toStatus: 'open', note: 'Raised CIVIL Category A snag (CON) at Science Laboratory G-04', userId: profInspId, userName: 'Abul Kasim', role: 'insp', at: nowIso, deviceId: 'ipad-pro-site-01' },
      { id: 'se-2', snagId: 'c1000000-0000-4000-8000-000000000002', action: 'snag_raised', fromStatus: '', toStatus: 'open', note: 'Raised CIVIL Category B snag (FLR) at Main Reception & Administration', userId: profInspId, userName: 'Abul Kasim', role: 'insp', at: nowIso, deviceId: 'ipad-pro-site-01' },
      { id: 'se-3', snagId: 'c1000000-0000-4000-8000-000000000002', action: 'rectification_submitted', fromStatus: 'open', toStatus: 'rectified', note: 'Removed 4 affected porcelain tiles and re-levelled screed bed.', userId: profConCivilId, userName: 'Rakesh Kumar', role: 'con', at: nowIso, deviceId: 'android-con-02' },
    ],
    extensionRequests: [],
    signoffs: [],
    numberBlocks: [
      { id: 'nb-1', projectId: rakProjId, discipline: 'civil', deviceId: 'web-client', userId: profInspId, startNo: 4, endNo: 53, nextNo: 4 },
      { id: 'nb-2', projectId: rakProjId, discipline: 'mep', deviceId: 'web-client', userId: profInspId, startNo: 3, endNo: 52, nextNo: 3 },
    ],
    notifications: [],
  };
}

function getStore(): ClientStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Could not read local fallback store:', e);
  }
  const initial = createInitialStore();
  saveStore(initial);
  return initial;
}

function saveStore(store: ClientStore) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch (e) {
    console.warn('Could not save local fallback store:', e);
  }
}

export function handleClientFallbackLogin(identifier: string, plainPassword: string) {
  const store = getStore();
  const cleanId = String(identifier || '')
    .trim()
    .toLowerCase()
    .replace(/^ya\s+/i, '')
    .replace(/^[(`"']+|[)`"']+$/g, '')
    .trim();
  const cleanPass = String(plainPassword || '').trim();

  if (!cleanId || !cleanPass) {
    throw new Error('Please enter both your email/username and password.');
  }

  let matched = store.profiles.find(
    (p) => p.username.toLowerCase() === cleanId || p.email.toLowerCase() === cleanId
  );

  if (!matched) {
    matched = store.profiles.find((p) => {
      const emailLower = p.email.toLowerCase();
      if (p.defaultRole === 'pd' && (cleanId === 'admin' || cleanId === 'pd' || cleanId === 'd.aljewad')) {
        return true;
      }
      if (
        p.defaultRole === 'insp' &&
        (cleanId === 'inspector' || cleanId === 'insp' || cleanId === 'kasim' || cleanId === 'vikram')
      ) {
        return true;
      }
      if (
        (emailLower === 'rakesh@chicago.ae' || emailLower === 'm.hassan@alhabtoor-civil.ae') &&
        (cleanId === 'contractor' || cleanId === 'con' || cleanId === 'rakesh' || cleanId === 'mahmoud')
      ) {
        return true;
      }
      if (
        emailLower === 'f.qureshi@emirates-mep.ae' &&
        (cleanId === 'mep' || cleanId === 'faisal')
      ) {
        return true;
      }
      if (p.defaultRole === 're' && (cleanId === 're' || cleanId === 'saady')) {
        return true;
      }
      return false;
    });
  }

  if (!matched) {
    throw new Error('Invalid email/username or password.');
  }

  if (!matched.active) {
    throw new Error('This account has been disabled. Please contact your Project Director.');
  }

  const passLower = cleanPass.toLowerCase();
  const roleShortcutValid =
    passLower === matched.username.toLowerCase() ||
    (matched.defaultRole === 'pd' && passLower === 'admin') ||
    (matched.defaultRole === 'insp' &&
      (passLower === 'inspector' || passLower === 'admin' || passLower === 'kasim' || cleanPass === 'Graphite@INSP2026')) ||
    (matched.defaultRole === 'con' &&
      (passLower === 'contractor' || passLower === 'admin' || passLower === 'rakesh' || cleanPass === 'Graphite@CON2026')) ||
    (matched.defaultRole === 're' &&
      (passLower === 're' || passLower === 'admin' || cleanPass === 'Graphite@RE2026'));

  if (!roleShortcutValid && matched.password && matched.password !== cleanPass) {
    throw new Error('Invalid email/username or password.');
  }

  const memberships = store.projectMembers.filter((m) => m.userId === matched!.id);
  const primaryRole: RoleType =
    memberships.find((m) => m.role === 'pd')?.role ||
    memberships.find((m) => m.role === 're')?.role ||
    memberships[0]?.role ||
    matched.defaultRole ||
    'insp';

  return {
    token: `demo-token-${matched.uid}`,
    uid: matched.uid,
    role: primaryRole,
    profile: matched,
    user: {
      id: matched.uid,
      profileId: matched.id,
      username: matched.username,
      email: matched.email,
      fullName: matched.fullName,
      role: primaryRole,
    },
  };
}

export function handleClientFallbackApi(
  url: string,
  options: RequestInit | undefined,
  activePersonaUid: string
): any {
  const store = getStore();
  const method = (options?.method || 'GET').toUpperCase();
  const body = options?.body ? JSON.parse(String(options.body)) : {};

  const currentUser =
    store.profiles.find((p) => p.uid === activePersonaUid || p.id === activePersonaUid) ||
    store.profiles[0];
  const memberships = store.projectMembers.filter((m) => m.userId === currentUser.id);
  const isGlobalPdOrRe =
    currentUser.defaultRole === 'pd' ||
    currentUser.defaultRole === 're' ||
    memberships.some((m) => m.role === 'pd' || m.role === 're');

  if (url === '/api/bootstrap' && method === 'GET') {
    const visibleProjects = isGlobalPdOrRe
      ? store.projects
      : store.projects.filter((pr) => memberships.some((m) => m.projectId === pr.id));
    const visibleProjIds = new Set(visibleProjects.map((p) => p.id));
    const visibleSnags = store.snags.filter((s) => {
      if (!visibleProjIds.has(s.projectId) || s.voided) return false;
      if (currentUser.defaultRole === 'con' && !isGlobalPdOrRe) {
        return s.actionByOrgId === currentUser.organisationId;
      }
      return true;
    });
    const visibleSnagIds = new Set(visibleSnags.map((s) => s.id));

    const bundle: WorkspaceBundle = {
      currentUser,
      currentOrganisation:
        store.organisations.find((o) => o.id === currentUser.organisationId) || null,
      memberships,
      organisations: store.organisations,
      profiles: isGlobalPdOrRe ? store.profiles : [currentUser],
      projects: visibleProjects,
      projectMembers: store.projectMembers,
      locations: store.locations.filter((l) => visibleProjIds.has(l.projectId)),
      trades: [
        ...DEFAULT_TRADES.map((t, idx) => ({
          id: `trade-${idx + 1}`,
          projectId: null,
          discipline: t.discipline,
          code: t.code,
          name: t.name,
        })),
        ...(store.customTrades || []),
      ],
      snags: visibleSnags,
      photos: store.photos.filter((ph) => visibleSnagIds.has(ph.snagId)),
      events: store.events.filter((ev) => visibleSnagIds.has(ev.snagId)),
      extensionRequests: store.extensionRequests,
      signoffs: store.signoffs,
      numberBlocks: store.numberBlocks,
      notifications: store.notifications,
      hasDemoData: false,
    };
    return bundle;
  }

  if (url === '/api/number-blocks/reserve' && method === 'POST') {
    const existing = store.numberBlocks.find(
      (b) => b.projectId === body.projectId && b.discipline === body.discipline
    );
    if (existing) return existing;
    const block: NumberBlock = {
      id: `nb-${Date.now()}`,
      projectId: body.projectId,
      discipline: body.discipline,
      deviceId: body.deviceId || 'web-client',
      userId: currentUser.id,
      startNo: 10,
      endNo: 59,
      nextNo: 10,
    };
    store.numberBlocks.push(block);
    saveStore(store);
    return block;
  }

  if (url === '/api/projects' && method === 'POST') {
    const newProj: Project = {
      id: `proj-${Date.now()}`,
      name: body.name,
      client: body.client || '',
      mainContractorOrgId: body.mainContractorOrgId || null,
      consultant: body.consultant || 'Graphite International LLC',
      contractNo: body.contractNo,
      handoverDate: body.handoverDate || '2026-12-31',
      catDays: body.catDays || { A: 3, B: 7, C: 14 },
      logoUrl: '',
      weeklyReportEnabled: true,
      status: 'Active',
      isDemo: false,
    };
    store.projects.push(newProj);
    if (Array.isArray(body.buildings)) {
      body.buildings.forEach((b: any, bIdx: number) => {
        const bId = `bldg-${Date.now()}-${bIdx}`;
        store.locations.push({
          id: bId,
          projectId: newProj.id,
          parentId: null,
          type: 'building',
          name: b.name,
          sortOrder: bIdx + 1,
          floorPlanUrl: '',
        });
        if (Array.isArray(b.levels)) {
          b.levels.forEach((lvl: any, lIdx: number) => {
            const lvlName = typeof lvl === 'string' ? lvl : lvl?.name || '';
            if (!lvlName) return;
            const lvlId = `lvl-${Date.now()}-${bIdx}-${lIdx}`;
            const fpUrl = typeof lvl === 'object' && lvl?.floorPlanUrl ? lvl.floorPlanUrl : '';
            store.locations.push({
              id: lvlId,
              projectId: newProj.id,
              parentId: bId,
              type: 'level',
              name: lvlName,
              sortOrder: lIdx + 1,
              floorPlanUrl: fpUrl,
            });
            if (typeof lvl === 'object' && Array.isArray(lvl?.rooms)) {
              lvl.rooms.forEach((rm: any, rIdx: number) => {
                const rName = typeof rm === 'string' ? rm : rm?.name || '';
                if (!rName) return;
                store.locations.push({
                  id: `area-${Date.now()}-${bIdx}-${lIdx}-${rIdx}`,
                  projectId: newProj.id,
                  parentId: lvlId,
                  type: 'area',
                  name: rName,
                  sortOrder: rIdx + 1,
                  floorPlanUrl: typeof rm === 'object' && rm?.floorPlanUrl ? rm.floorPlanUrl : '',
                });
              });
            }
          });
        }
      });
    }
    saveStore(store);
    return newProj;
  }

  if (url.startsWith('/api/projects/') && method === 'PUT') {
    const id = url.replace('/api/projects/', '');
    const proj = store.projects.find((p) => p.id === id);
    if (!proj) throw new Error('Project not found');
    const { buildings, ...rest } = body;
    Object.assign(proj, rest);
    if (Array.isArray(buildings)) {
      buildings.forEach((b: any, bIdx: number) => {
        const bName = String(b?.name || '').trim();
        if (!bName) return;
        let bNode = store.locations.find(
          (l) => l.projectId === proj.id && l.type === 'building' && (l.id === b.id || l.name.toLowerCase() === bName.toLowerCase())
        );
        if (!bNode) {
          bNode = {
            id: `bldg-${Date.now()}-${bIdx}`,
            projectId: proj.id,
            parentId: null,
            type: 'building',
            name: bName,
            sortOrder: bIdx + 1,
            floorPlanUrl: '',
          };
          store.locations.push(bNode);
        } else {
          bNode.name = bName;
        }
        if (Array.isArray(b.levels)) {
          b.levels.forEach((lvl: any, lIdx: number) => {
            const lvlName = String(typeof lvl === 'string' ? lvl : lvl?.name || '').trim();
            if (!lvlName) return;
            const fpUrl = typeof lvl === 'object' && lvl?.floorPlanUrl ? lvl.floorPlanUrl : '';
            let lvlNode = store.locations.find(
              (l) => l.projectId === proj.id && l.type === 'level' && l.parentId === bNode!.id && l.name.toLowerCase() === lvlName.toLowerCase()
            );
            if (!lvlNode) {
              lvlNode = {
                id: `lvl-${Date.now()}-${bIdx}-${lIdx}`,
                projectId: proj.id,
                parentId: bNode!.id,
                type: 'level',
                name: lvlName,
                sortOrder: lIdx + 1,
                floorPlanUrl: fpUrl,
              };
              store.locations.push(lvlNode);
            } else if (fpUrl) {
              lvlNode.floorPlanUrl = fpUrl;
            }
            if (typeof lvl === 'object' && Array.isArray(lvl?.rooms)) {
              lvl.rooms.forEach((rm: any, rIdx: number) => {
                const rName = String(typeof rm === 'string' ? rm : rm?.name || '').trim();
                if (!rName) return;
                const rMeta = typeof rm === 'object' && rm?.floorPlanUrl ? rm.floorPlanUrl : '';
                const existingRoom = store.locations.find(
                  (l) => l.projectId === proj.id && l.type === 'area' && l.parentId === lvlNode!.id && l.name.toLowerCase() === rName.toLowerCase()
                );
                if (!existingRoom) {
                  store.locations.push({
                    id: `area-${Date.now()}-${bIdx}-${lIdx}-${rIdx}`,
                    projectId: proj.id,
                    parentId: lvlNode!.id,
                    type: 'area',
                    name: rName,
                    sortOrder: rIdx + 1,
                    floorPlanUrl: rMeta,
                  });
                } else if (rMeta) {
                  existingRoom.floorPlanUrl = rMeta;
                }
              });
            }
          });
        }
      });
    }
    saveStore(store);
    return proj;
  }

  if (url === '/api/locations' && method === 'POST') {
    const loc: LocationNode = {
      id: `loc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      projectId: body.projectId,
      parentId: body.parentId || null,
      type: body.type,
      name: body.name,
      sortOrder: body.sortOrder || 1,
      floorPlanUrl: body.floorPlanUrl || '',
    };
    store.locations.push(loc);
    saveStore(store);
    return loc;
  }

  if (url.startsWith('/api/locations/') && method === 'PUT') {
    const id = url.replace('/api/locations/', '');
    const loc = store.locations.find((l) => l.id === id);
    if (!loc) throw new Error('Location not found');
    if (body.name !== undefined) loc.name = body.name;
    if (body.floorPlanUrl !== undefined) loc.floorPlanUrl = body.floorPlanUrl;
    saveStore(store);
    return loc;
  }

  if (url.startsWith('/api/locations/') && method === 'DELETE') {
    const id = url.replace('/api/locations/', '');
    store.locations = store.locations.filter((l) => l.id !== id && l.parentId !== id);
    saveStore(store);
    return { ok: true };
  }

  if (url === '/api/trades' && method === 'POST') {
    const cleanDiscipline = body.discipline === 'mep' ? 'mep' : 'civil';
    const cleanName = String(body.name || '').trim();
    const cleanCode = String(body.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 8);
    if (!cleanCode || !cleanName) {
      throw new Error('Trade code and name are required.');
    }
    const allTrades: TradeItem[] = [
      ...DEFAULT_TRADES.map((t, idx) => ({
        id: `trade-${idx + 1}`,
        projectId: null,
        discipline: t.discipline,
        code: t.code,
        name: t.name,
      })),
      ...(store.customTrades || []),
    ];
    const existing = allTrades.find(
      (t) =>
        t.discipline === cleanDiscipline &&
        t.code.toUpperCase() === cleanCode &&
        (!t.projectId || t.projectId === (body.projectId || null))
    );
    if (existing) return existing;
    const trade: TradeItem = {
      id: `trade-${Date.now()}`,
      projectId: body.projectId || null,
      discipline: cleanDiscipline,
      code: cleanCode,
      name: cleanName,
    };
    store.customTrades = [...(store.customTrades || []), trade];
    saveStore(store);
    return trade;
  }

  if (url === '/api/organisations' && method === 'POST') {
    const org: Organisation = {
      id: `org-${Date.now()}`,
      name: body.name,
      type: body.type || 'Contractor',
      projectManager: body.projectManager || '',
      phone: body.phone || '',
      email: body.email || '',
      officeAddress: body.officeAddress || '',
      isDemo: false,
    };
    store.organisations.push(org);
    saveStore(store);
    return org;
  }

  if (url.startsWith('/api/organisations/') && method === 'PUT') {
    const id = url.replace('/api/organisations/', '');
    const org = store.organisations.find((o) => o.id === id);
    if (!org) throw new Error('Company not found');
    Object.assign(org, body);
    saveStore(store);
    return org;
  }

  if (url.startsWith('/api/organisations/') && method === 'DELETE') {
    const id = url.replace('/api/organisations/', '');
    store.organisations = store.organisations.filter((o) => o.id !== id);
    saveStore(store);
    return { ok: true };
  }

  if (url === '/api/team/invite' && method === 'POST') {
    const cleanUsername = String(body.username || body.email?.split('@')[0] || `user.${Date.now()}`)
      .trim()
      .toLowerCase();
    const cleanEmail = String(body.email || `${cleanUsername}@graphite-intl.ae`)
      .trim()
      .toLowerCase();
    const cleanPassword = String(body.password || cleanUsername).trim();

    let target = store.profiles.find(
      (p) => p.username.toLowerCase() === cleanUsername || p.email.toLowerCase() === cleanEmail
    );
    if (!target) {
      target = {
        id: `prof-${Date.now()}`,
        uid: `user-${Date.now()}`,
        username: cleanUsername,
        password: cleanPassword,
        defaultRole: body.role || 'insp',
        fullName: body.fullName,
        email: cleanEmail,
        phone: body.phone || '',
        organisationId: body.organisationId,
        active: true,
        twoFactorEnabled: false,
        isDemo: false,
        hasPasswordSet: true,
        invitePending: false,
      };
      store.profiles.push(target);
    } else {
      target.fullName = body.fullName;
      target.username = cleanUsername;
      target.password = cleanPassword;
      target.email = cleanEmail;
      target.defaultRole = body.role || target.defaultRole;
      target.organisationId = body.organisationId || target.organisationId;
      target.active = true;
    }

    if (Array.isArray(body.projectIds)) {
      store.projectMembers = store.projectMembers.filter((m) => m.userId !== target!.id);
      body.projectIds.forEach((pid: string, idx: number) => {
        store.projectMembers.push({
          id: `pm-${Date.now()}-${idx}`,
          projectId: pid,
          userId: target!.id,
          role: target!.defaultRole,
        });
      });
    }
    saveStore(store);
    return {
      profile: target,
      role: target.defaultRole,
      projectIds: body.projectIds || [],
      message: `User ${target.fullName} (User ID: ${target.username}) created.`,
    };
  }

  if (url.startsWith('/api/team/profile/') && method === 'PUT') {
    const id = url.replace('/api/team/profile/', '');
    const prof = store.profiles.find((p) => p.id === id);
    if (!prof) throw new Error('User not found');
    if (body.fullName) {
      prof.fullName = String(body.fullName).trim();
      store.snags.forEach((s) => {
        if (s.createdBy === id) s.createdByName = prof.fullName;
        if (s.verifiedBy === id) s.verifiedByName = prof.fullName;
      });
      store.photos.forEach((ph) => {
        if (ph.takenBy === id) ph.takenByName = prof.fullName;
      });
      store.events.forEach((ev) => {
        if (ev.userId === id) ev.userName = prof.fullName;
      });
    }
    if (body.username) prof.username = String(body.username).trim().toLowerCase();
    if (body.email) prof.email = String(body.email).trim().toLowerCase();
    if (body.password && String(body.password).trim()) {
      prof.password = String(body.password).trim();
    }
    if (body.organisationId !== undefined) prof.organisationId = body.organisationId;
    if (body.role !== undefined) prof.defaultRole = body.role;
    if (body.active !== undefined) prof.active = body.active;

    if (Array.isArray(body.projectIds)) {
      store.projectMembers = store.projectMembers.filter((m) => m.userId !== id);
      body.projectIds.forEach((pid: string, idx: number) => {
        store.projectMembers.push({
          id: `pm-${Date.now()}-${idx}`,
          projectId: pid,
          userId: id,
          role: prof.defaultRole,
        });
      });
    }
    saveStore(store);
    return prof;
  }

  if (url.startsWith('/api/team/profile/') && method === 'DELETE') {
    const id = url.replace('/api/team/profile/', '');
    store.profiles = store.profiles.filter((p) => p.id !== id);
    store.projectMembers = store.projectMembers.filter((m) => m.userId !== id);
    saveStore(store);
    return { ok: true };
  }

  if (url === '/api/snags' && method === 'POST') {
    const nowIso = new Date().toISOString();
    const cat = (body.category || 'B') as 'A' | 'B' | 'C';
    const snag: SnagRecord = {
      id: body.id || `snag-${Date.now()}`,
      projectId: body.projectId,
      no: body.no || `C-000${store.snags.length + 1}`,
      discipline: body.discipline || 'civil',
      source: body.source || 'consultant',
      buildingId: body.buildingId,
      levelId: body.levelId,
      area: body.area || '',
      grid: body.grid || '',
      tradeCode: body.tradeCode || 'CON',
      description: body.description,
      category: cat,
      targetDate: body.targetDate || calculateTargetDate(cat),
      actionByOrgId: body.actionByOrgId || null,
      status: 'open',
      actionTaken: '',
      rejectionRemark: '',
      verificationRemark: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: currentUser.id,
      createdByName: currentUser.fullName,
      createdRole: currentUser.defaultRole,
      rectifiedAt: null,
      closedAt: null,
      verifiedBy: null,
      verifiedByName: '',
      voided: false,
      voidReason: '',
      clientUuid: body.clientUuid || `uuid-${Date.now()}`,
      deviceId: body.deviceId || 'web-client',
      pinX: body.pinX ?? null,
      pinY: body.pinY ?? null,
      isDemo: false,
    };
    store.snags.unshift(snag);
    if (Array.isArray(body.photos)) {
      body.photos.forEach((ph: any, idx: number) => {
        store.photos.push({
          id: ph.id || `ph-${Date.now()}-${idx}`,
          snagId: snag.id,
          stage: ph.stage || 'before',
          storagePath: ph.storagePath,
          thumbPath: ph.thumbPath || ph.storagePath,
          takenAt: nowIso,
          takenBy: currentUser.id,
          takenByName: currentUser.fullName,
          deviceId: body.deviceId || 'web-client',
        });
      });
    }
    store.events.unshift({
      id: `ev-${Date.now()}`,
      snagId: snag.id,
      action: 'snag_raised',
      fromStatus: '',
      toStatus: 'open',
      note: `Raised ${snag.discipline.toUpperCase()} Category ${snag.category} snag (${snag.tradeCode})`,
      userId: currentUser.id,
      userName: currentUser.fullName,
      role: currentUser.defaultRole,
      at: nowIso,
      deviceId: body.deviceId || 'web-client',
    });
    const notifTitle = `New Snag Raised · ${snag.no}`;
    const notifBody = `${currentUser.fullName} raised Cat. ${snag.category} (${snag.tradeCode}) at ${snag.area || 'Site'}: ${String(snag.description || '').slice(0, 90)}`;
    const clientOrgs = store.organisations.filter((o) => o.type === 'Client');
    store.notifications.unshift(
      {
        id: `nt-${Date.now()}-re`,
        projectId: snag.projectId,
        recipientUserId: null,
        recipientOrgId: null,
        recipientRole: 're',
        type: 'assignment',
        title: notifTitle,
        body: notifBody,
        snagId: snag.id,
        snagNo: snag.no,
        read: false,
        createdAt: nowIso,
      },
      {
        id: `nt-${Date.now()}-pd`,
        projectId: snag.projectId,
        recipientUserId: null,
        recipientOrgId: null,
        recipientRole: 'pd',
        type: 'assignment',
        title: notifTitle,
        body: notifBody,
        snagId: snag.id,
        snagNo: snag.no,
        read: false,
        createdAt: nowIso,
      }
    );
    clientOrgs.forEach((org, idx) => {
      store.notifications.unshift({
        id: `nt-${Date.now()}-cl-${idx}`,
        projectId: snag.projectId,
        recipientUserId: null,
        recipientOrgId: org.id,
        recipientRole: '',
        type: 'assignment',
        title: notifTitle,
        body: notifBody,
        snagId: snag.id,
        snagNo: snag.no,
        read: false,
        createdAt: nowIso,
      });
    });
    if (snag.actionByOrgId) {
      store.notifications.unshift({
        id: `nt-${Date.now()}-con`,
        projectId: snag.projectId,
        recipientUserId: null,
        recipientOrgId: snag.actionByOrgId,
        recipientRole: 'con',
        type: 'assignment',
        title: `New Snag Assigned · ${snag.no}`,
        body: notifBody,
        snagId: snag.id,
        snagNo: snag.no,
        read: false,
        createdAt: nowIso,
      });
    }
    saveStore(store);
    return snag;
  }

  if (url.endsWith('/transition') && method === 'POST') {
    const snagId = url.replace('/api/snags/', '').replace('/transition', '');
    const snag = store.snags.find((s) => s.id === snagId);
    if (!snag) throw new Error('Snag not found');
    const prev = snag.status;
    const nowIso = new Date().toISOString();
    snag.status = body.toStatus;
    snag.updatedAt = nowIso;
    if (body.actionTaken !== undefined) snag.actionTaken = body.actionTaken;
    if (body.rejectionRemark !== undefined) snag.rejectionRemark = body.rejectionRemark;
    if (body.verificationRemark !== undefined) snag.verificationRemark = body.verificationRemark;
    if (body.toStatus === 'rectified') snag.rectifiedAt = nowIso;
    if (body.toStatus === 'closed') {
      snag.closedAt = nowIso;
      snag.verifiedBy = currentUser.id;
      snag.verifiedByName = currentUser.fullName;
    }
    if (Array.isArray(body.afterPhotos)) {
      body.afterPhotos.forEach((ph: any, idx: number) => {
        store.photos.push({
          id: ph.id || `ph-after-${Date.now()}-${idx}`,
          snagId: snag.id,
          stage: 'after',
          storagePath: ph.storagePath,
          thumbPath: ph.thumbPath || ph.storagePath,
          takenAt: nowIso,
          takenBy: currentUser.id,
          takenByName: currentUser.fullName,
          deviceId: body.deviceId || 'web-client',
        });
      });
    }
    store.events.unshift({
      id: `ev-${Date.now()}`,
      snagId: snag.id,
      action:
        body.toStatus === 'rectified'
          ? 'rectification_submitted'
          : body.toStatus === 'closed'
          ? 'verified_and_closed'
          : 'verification_rejected',
      fromStatus: prev,
      toStatus: body.toStatus,
      note: body.note || body.actionTaken || body.rejectionRemark || '',
      userId: currentUser.id,
      userName: currentUser.fullName,
      role: currentUser.defaultRole,
      at: nowIso,
      deviceId: body.deviceId || 'web-client',
    });
    saveStore(store);
    return snag;
  }

  const deletePhotoMatch = url.match(/^\/api\/snags\/([^/]+)\/photos\/([^/]+)$/);
  if (deletePhotoMatch && method === 'DELETE') {
    const [, snagId, photoId] = deletePhotoMatch;
    store.photos = store.photos.filter(
      (ph) => !(ph.snagId === snagId && ph.id === photoId)
    );
    saveStore(store);
    return { ok: true, id: photoId };
  }

  if (url === '/api/signoffs' && method === 'POST') {
    const rec: SignoffRecord = {
      id: `so-${Date.now()}`,
      projectId: body.projectId,
      locationId: body.locationId || null,
      areaName: body.areaName || body.reportScope || 'Full Register',
      stage: body.stage || 'final',
      role: body.role || currentUser.defaultRole,
      signerName: body.signerName || body.fullName || currentUser.fullName,
      userId: currentUser.id,
      signedAt: new Date().toISOString(),
      signatureImagePath: body.signatureImagePath || body.signatureDataUrl || '',
      notes: body.notes || '',
    };
    store.signoffs.unshift(rec);
    saveStore(store);
    return rec;
  }

  if (url === '/api/backup/export' && method === 'GET') {
    if (!isGlobalPdOrRe) {
      throw new Error('Forbidden: Only Project Director (PD) or Resident Engineer (RE) can export database backups.');
    }
    const safeProfiles = store.profiles.map(({ password: _pw, ...rest }) => ({
      ...rest,
      hasPasswordSet: true,
      invitePending: false,
    }));
    const trades = DEFAULT_TRADES.map((t, idx) => ({
      id: `trade-${idx + 1}`,
      projectId: null,
      discipline: t.discipline,
      code: t.code,
      name: t.name,
    }));
    const tableData = {
      organisations: store.organisations,
      profiles: safeProfiles,
      projects: store.projects,
      projectMembers: store.projectMembers,
      locations: store.locations,
      trades,
      snags: store.snags,
      snagPhotos: store.photos,
      snagEvents: store.events,
      extensionRequests: store.extensionRequests,
      numberBlocks: store.numberBlocks,
      signoffs: store.signoffs,
      notifications: store.notifications,
    };
    return {
      version: '1.0',
      app: 'Graphite SnagTrack',
      exportedAt: new Date().toISOString(),
      exportedBy: {
        id: currentUser.id,
        fullName: currentUser.fullName,
        email: currentUser.email,
        role: currentUser.defaultRole === 're' ? 're' : 'pd',
      },
      source: 'local_store',
      counts: {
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
      },
      tables: tableData,
    };
  }

  return { ok: true };
}
