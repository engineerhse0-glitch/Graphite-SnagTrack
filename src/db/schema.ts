import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
} from 'drizzle-orm/pg-core';

export const organisations = pgTable('organisations', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  type: text('type').notNull(), // 'Consultant' | 'Contractor' | 'Subcontractor' | 'Client'
  projectManager: text('project_manager').default('').notNull(),
  phone: text('phone').default('').notNull(),
  email: text('email').default('').notNull(),
  officeAddress: text('office_address').default('').notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const profiles = pgTable('profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID or internal user UID
  username: text('username').default('').notNull(),
  password: text('password').default('').notNull(),
  defaultRole: text('default_role').default('insp').notNull(), // 'pd' | 're' | 'insp' | 'con'
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').default('').notNull(),
  organisationId: uuid('organisation_id').references(() => organisations.id),
  active: boolean('active').default(true).notNull(),
  twoFactorEnabled: boolean('two_factor_enabled').default(false).notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  client: text('client').notNull(),
  mainContractorOrgId: uuid('main_contractor_org_id').references(() => organisations.id),
  consultant: text('consultant').default('Graphite International LLC').notNull(),
  contractNo: text('contract_no').notNull(),
  handoverDate: text('handover_date').notNull(), // YYYY-MM-DD
  catDays: jsonb('cat_days').$type<{ A: number; B: number; C: number }>().default({ A: 3, B: 7, C: 14 }).notNull(),
  logoUrl: text('logo_url').default('').notNull(),
  weeklyReportEnabled: boolean('weekly_report_enabled').default(true).notNull(),
  lastWeeklyReportAt: timestamp('last_weekly_report_at'),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projectMembers = pgTable('project_members', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id').references(() => projects.id).notNull(),
  userId: uuid('user_id').references(() => profiles.id).notNull(),
  role: text('role').notNull(), // 'pd' | 're' | 'insp' | 'con'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const locations = pgTable('locations', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id').references(() => projects.id).notNull(),
  parentId: uuid('parent_id'),
  type: text('type').notNull(), // 'building' | 'level' | 'area' | 'grid'
  name: text('name').notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  floorPlanUrl: text('floor_plan_url').default('').notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const trades = pgTable('trades', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id').references(() => projects.id), // nullable for default trades
  discipline: text('discipline').notNull(), // 'civil' | 'mep'
  code: text('code').notNull(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const snags = pgTable('snags', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id').references(() => projects.id).notNull(),
  no: text('no').notNull(), // C-0001 or M-0001
  discipline: text('discipline').notNull(), // 'civil' | 'mep'
  source: text('source').default('consultant').notNull(), // 'consultant' | 'contractor'
  buildingId: uuid('building_id').references(() => locations.id),
  levelId: uuid('level_id').references(() => locations.id),
  area: text('area').default('').notNull(),
  grid: text('grid').default('').notNull(),
  tradeCode: text('trade_code').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(), // 'A' | 'B' | 'C'
  targetDate: text('target_date').notNull(), // YYYY-MM-DD
  actionByOrgId: uuid('action_by_org_id').references(() => organisations.id),
  status: text('status').default('open').notNull(), // 'open' | 'rectified' | 'closed' | 'rejected'
  actionTaken: text('action_taken').default('').notNull(),
  rejectionRemark: text('rejection_remark').default('').notNull(),
  verificationRemark: text('verification_remark').default('').notNull(),
  createdBy: uuid('created_by').references(() => profiles.id),
  createdByName: text('created_by_name').default('').notNull(),
  createdRole: text('created_role').default('insp').notNull(),
  rectifiedAt: timestamp('rectified_at'),
  closedAt: timestamp('closed_at'),
  verifiedBy: uuid('verified_by').references(() => profiles.id),
  verifiedByName: text('verified_by_name').default('').notNull(),
  voided: boolean('voided').default(false).notNull(),
  voidReason: text('void_reason').default('').notNull(),
  clientUuid: text('client_uuid').notNull().unique(),
  deviceId: text('device_id').default('web-client').notNull(),
  pinX: integer('pin_x'),
  pinY: integer('pin_y'),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const snagPhotos = pgTable('snag_photos', {
  id: uuid('id').defaultRandom().primaryKey(),
  snagId: uuid('snag_id').references(() => snags.id).notNull(),
  stage: text('stage').notNull(), // 'before' | 'after'
  storagePath: text('storage_path').notNull(),
  thumbPath: text('thumb_path').notNull(),
  takenAt: timestamp('taken_at').defaultNow().notNull(),
  takenBy: uuid('taken_by').references(() => profiles.id),
  takenByName: text('taken_by_name').default('').notNull(),
  deviceId: text('device_id').default('web-client').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const snagEvents = pgTable('snag_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  snagId: uuid('snag_id').references(() => snags.id).notNull(),
  action: text('action').notNull(),
  fromStatus: text('from_status').default('').notNull(),
  toStatus: text('to_status').default('').notNull(),
  note: text('note').default('').notNull(),
  userId: uuid('user_id').references(() => profiles.id),
  userName: text('user_name').default('').notNull(),
  role: text('role').default('').notNull(),
  at: timestamp('at').defaultNow().notNull(),
  deviceId: text('device_id').default('web-client').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const extensionRequests = pgTable('extension_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  snagId: uuid('snag_id').references(() => snags.id).notNull(),
  requestedBy: uuid('requested_by').references(() => profiles.id),
  requestedByName: text('requested_by_name').default('').notNull(),
  newDate: text('new_date').notNull(),
  reason: text('reason').notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'approved' | 'declined'
  decidedBy: uuid('decided_by').references(() => profiles.id),
  decidedByName: text('decided_by_name').default('').notNull(),
  decidedAt: timestamp('decided_at'),
  decisionNote: text('decision_note').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const numberBlocks = pgTable('number_blocks', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id').references(() => projects.id).notNull(),
  discipline: text('discipline').notNull(), // 'civil' | 'mep'
  deviceId: text('device_id').notNull(),
  userId: uuid('user_id').references(() => profiles.id),
  startNo: integer('start_no').notNull(),
  endNo: integer('end_no').notNull(),
  nextNo: integer('next_no').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const signoffs = pgTable('signoffs', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id').references(() => projects.id).notNull(),
  locationId: uuid('location_id').references(() => locations.id),
  areaName: text('area_name').default('General').notNull(),
  stage: text('stage').notNull(), // 'joint_snagging' | 'de_snagging'
  role: text('role').notNull(), // 'contractor_rep' | 'consultant_insp' | 'resident_engineer' | 'client_rep'
  signerName: text('signer_name').notNull(),
  userId: uuid('user_id').references(() => profiles.id),
  signedAt: timestamp('signed_at').defaultNow().notNull(),
  signatureImagePath: text('signature_image_path').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id').references(() => projects.id),
  recipientUserId: uuid('recipient_user_id').references(() => profiles.id),
  recipientOrgId: uuid('recipient_org_id').references(() => organisations.id),
  recipientRole: text('recipient_role').default('').notNull(),
  type: text('type').notNull(), // 'assignment' | 'rejection' | 'rectified' | 'extension' | 'digest' | 'weekly_report'
  title: text('title').notNull(),
  body: text('body').notNull(),
  snagId: uuid('snag_id').references(() => snags.id),
  snagNo: text('snag_no').default('').notNull(),
  read: boolean('read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
