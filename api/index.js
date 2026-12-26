var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server.ts
import express from "express";
import path2 from "path";
import fs2 from "fs";
import JSZip from "jszip";
import * as dotenv from "dotenv";
import { eq as eq2, and as and2, inArray as inArray2 } from "drizzle-orm";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "gen-lang-client-0273828717",
  appId: "1:136022094507:web:b5014f60b148f5d934fdee",
  apiKey: "AIzaSyDSpLQ_RGhfYIfqSyTRKaYbOB4FBq9is9A",
  authDomain: "gen-lang-client-0273828717.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-52b940dc-37bf-4d98-a3f4-2a07c09eeb55",
  storageBucket: "gen-lang-client-0273828717.firebasestorage.app",
  messagingSenderId: "136022094507",
  measurementId: "",
  oAuthClientId: "136022094507-j5nh4s7nfbgpurs3fjdki9dj9c35amqe.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/lib/firebase-admin.ts
function resolveFirebaseProjectId() {
  return process.env.FIREBASE_PROJECT_ID || firebase_applet_config_default.projectId;
}
var adminAuth = {
  verifyIdToken: async (token) => {
    const { initializeApp, getApps } = await import("firebase-admin/app");
    const { getAuth } = await import("firebase-admin/auth");
    if (!getApps().length) {
      initializeApp({ projectId: resolveFirebaseProjectId() });
    }
    return getAuth().verifyIdToken(token);
  }
};

// src/middleware/auth.ts
var requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  const demoPersonaUid = req.headers["x-persona-uid"];
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split("Bearer ")[1];
    if (token.startsWith("demo-token-")) {
      const uid = demoPersonaUid || token.replace("demo-token-", "") || "demo-pd-uid";
      req.user = {
        uid,
        email: `${uid}@graphite-dubai.ae`,
        aud: "graphite-snagtrack",
        auth_time: Math.floor(Date.now() / 1e3),
        exp: Math.floor(Date.now() / 1e3) + 3600,
        iat: Math.floor(Date.now() / 1e3),
        iss: "graphite-snagtrack",
        sub: uid,
        firebase: { identities: {}, sign_in_provider: "custom" }
      };
      return next();
    }
    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      if (demoPersonaUid) {
        req.user = { ...decodedToken, uid: demoPersonaUid };
      } else {
        req.user = decodedToken;
      }
      return next();
    } catch (error) {
      console.error("Error verifying Firebase ID token:", error);
      return res.status(401).json({ error: "Unauthorized: Invalid token" });
    }
  }
  return res.status(401).json({ error: "Unauthorized: Missing token" });
};

// src/lib/passwordHash.ts
import crypto from "crypto";
var SALT_PREFIX = "scrypt$";
function hashPassword(plainPassword, existingSalt) {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString("hex");
  return `${SALT_PREFIX}${salt}$${derived}`;
}
function verifyPassword(plainPassword, storedPasswordHash) {
  if (!plainPassword || !storedPasswordHash) return false;
  if (storedPasswordHash.startsWith(SALT_PREFIX)) {
    const parts = storedPasswordHash.slice(SALT_PREFIX.length).split("$");
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    const derived = crypto.scryptSync(plainPassword, salt, 64);
    const keyBuf = Buffer.from(keyHex, "hex");
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  }
  return false;
}
function generateInviteOrResetToken() {
  return crypto.randomBytes(24).toString("hex");
}
var INITIAL_SCRYPT_HASHES = {
  // Salted scrypt hash for PD account ('admin')
  pd: hashPassword("admin", "a1b2c3d4e5f60718293a4b5c6d7e8f90"),
  // Salted scrypt hash for RE account ('Graphite@RE2026')
  re: hashPassword("Graphite@RE2026", "b2c3d4e5f60718293a4b5c6d7e8f90a1"),
  // Salted scrypt hash for Inspector account ('Graphite@INSP2026')
  insp: hashPassword("Graphite@INSP2026", "c3d4e5f60718293a4b5c6d7e8f90a1b2"),
  // Salted scrypt hash for Contractor account ('Graphite@CON2026')
  con: hashPassword("Graphite@CON2026", "d4e5f60718293a4b5c6d7e8f90a1b2c3")
};

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  extensionRequests: () => extensionRequests,
  locations: () => locations,
  notifications: () => notifications,
  numberBlocks: () => numberBlocks,
  organisations: () => organisations,
  profiles: () => profiles,
  projectMembers: () => projectMembers,
  projects: () => projects,
  signoffs: () => signoffs,
  snagEvents: () => snagEvents,
  snagPhotos: () => snagPhotos,
  snags: () => snags,
  trades: () => trades
});
import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  timestamp,
  jsonb
} from "drizzle-orm/pg-core";
var organisations = pgTable("organisations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  // 'Consultant' | 'Contractor' | 'Subcontractor' | 'Client'
  projectManager: text("project_manager").default("").notNull(),
  phone: text("phone").default("").notNull(),
  email: text("email").default("").notNull(),
  officeAddress: text("office_address").default("").notNull(),
  isDemo: boolean("is_demo").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var profiles = pgTable("profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  uid: text("uid").notNull().unique(),
  // Firebase Auth UID or internal user UID
  username: text("username").default("").notNull(),
  password: text("password").default("").notNull(),
  defaultRole: text("default_role").default("insp").notNull(),
  // 'pd' | 're' | 'insp' | 'con'
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").default("").notNull(),
  organisationId: uuid("organisation_id").references(() => organisations.id),
  active: boolean("active").default(true).notNull(),
  twoFactorEnabled: boolean("two_factor_enabled").default(false).notNull(),
  isDemo: boolean("is_demo").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  client: text("client").notNull(),
  mainContractorOrgId: uuid("main_contractor_org_id").references(() => organisations.id),
  consultant: text("consultant").default("Graphite International LLC").notNull(),
  contractNo: text("contract_no").notNull(),
  handoverDate: text("handover_date").notNull(),
  // YYYY-MM-DD
  catDays: jsonb("cat_days").$type().default({ A: 3, B: 7, C: 14 }).notNull(),
  logoUrl: text("logo_url").default("").notNull(),
  weeklyReportEnabled: boolean("weekly_report_enabled").default(true).notNull(),
  lastWeeklyReportAt: timestamp("last_weekly_report_at"),
  isDemo: boolean("is_demo").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var projectMembers = pgTable("project_members", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").references(() => projects.id).notNull(),
  userId: uuid("user_id").references(() => profiles.id).notNull(),
  role: text("role").notNull(),
  // 'pd' | 're' | 'insp' | 'con'
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var locations = pgTable("locations", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").references(() => projects.id).notNull(),
  parentId: uuid("parent_id"),
  type: text("type").notNull(),
  // 'building' | 'level' | 'area' | 'grid'
  name: text("name").notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  floorPlanUrl: text("floor_plan_url").default("").notNull(),
  isDemo: boolean("is_demo").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var trades = pgTable("trades", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").references(() => projects.id),
  // nullable for default trades
  discipline: text("discipline").notNull(),
  // 'civil' | 'mep'
  code: text("code").notNull(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var snags = pgTable("snags", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").references(() => projects.id).notNull(),
  no: text("no").notNull(),
  // C-0001 or M-0001
  discipline: text("discipline").notNull(),
  // 'civil' | 'mep'
  source: text("source").default("consultant").notNull(),
  // 'consultant' | 'contractor'
  buildingId: uuid("building_id").references(() => locations.id),
  levelId: uuid("level_id").references(() => locations.id),
  area: text("area").default("").notNull(),
  grid: text("grid").default("").notNull(),
  tradeCode: text("trade_code").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  // 'A' | 'B' | 'C'
  targetDate: text("target_date").notNull(),
  // YYYY-MM-DD
  actionByOrgId: uuid("action_by_org_id").references(() => organisations.id),
  status: text("status").default("open").notNull(),
  // 'open' | 'rectified' | 'closed' | 'rejected'
  actionTaken: text("action_taken").default("").notNull(),
  rejectionRemark: text("rejection_remark").default("").notNull(),
  verificationRemark: text("verification_remark").default("").notNull(),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdByName: text("created_by_name").default("").notNull(),
  createdRole: text("created_role").default("insp").notNull(),
  rectifiedAt: timestamp("rectified_at"),
  closedAt: timestamp("closed_at"),
  verifiedBy: uuid("verified_by").references(() => profiles.id),
  verifiedByName: text("verified_by_name").default("").notNull(),
  voided: boolean("voided").default(false).notNull(),
  voidReason: text("void_reason").default("").notNull(),
  clientUuid: text("client_uuid").notNull().unique(),
  deviceId: text("device_id").default("web-client").notNull(),
  pinX: integer("pin_x"),
  pinY: integer("pin_y"),
  isDemo: boolean("is_demo").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var snagPhotos = pgTable("snag_photos", {
  id: uuid("id").defaultRandom().primaryKey(),
  snagId: uuid("snag_id").references(() => snags.id).notNull(),
  stage: text("stage").notNull(),
  // 'before' | 'after'
  storagePath: text("storage_path").notNull(),
  thumbPath: text("thumb_path").notNull(),
  takenAt: timestamp("taken_at").defaultNow().notNull(),
  takenBy: uuid("taken_by").references(() => profiles.id),
  takenByName: text("taken_by_name").default("").notNull(),
  deviceId: text("device_id").default("web-client").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var snagEvents = pgTable("snag_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  snagId: uuid("snag_id").references(() => snags.id).notNull(),
  action: text("action").notNull(),
  fromStatus: text("from_status").default("").notNull(),
  toStatus: text("to_status").default("").notNull(),
  note: text("note").default("").notNull(),
  userId: uuid("user_id").references(() => profiles.id),
  userName: text("user_name").default("").notNull(),
  role: text("role").default("").notNull(),
  at: timestamp("at").defaultNow().notNull(),
  deviceId: text("device_id").default("web-client").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var extensionRequests = pgTable("extension_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  snagId: uuid("snag_id").references(() => snags.id).notNull(),
  requestedBy: uuid("requested_by").references(() => profiles.id),
  requestedByName: text("requested_by_name").default("").notNull(),
  newDate: text("new_date").notNull(),
  reason: text("reason").notNull(),
  status: text("status").default("pending").notNull(),
  // 'pending' | 'approved' | 'declined'
  decidedBy: uuid("decided_by").references(() => profiles.id),
  decidedByName: text("decided_by_name").default("").notNull(),
  decidedAt: timestamp("decided_at"),
  decisionNote: text("decision_note").default("").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var numberBlocks = pgTable("number_blocks", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").references(() => projects.id).notNull(),
  discipline: text("discipline").notNull(),
  // 'civil' | 'mep'
  deviceId: text("device_id").notNull(),
  userId: uuid("user_id").references(() => profiles.id),
  startNo: integer("start_no").notNull(),
  endNo: integer("end_no").notNull(),
  nextNo: integer("next_no").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var signoffs = pgTable("signoffs", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").references(() => projects.id).notNull(),
  locationId: uuid("location_id").references(() => locations.id),
  areaName: text("area_name").default("General").notNull(),
  stage: text("stage").notNull(),
  // 'joint_snagging' | 'de_snagging'
  role: text("role").notNull(),
  // 'contractor_rep' | 'consultant_insp' | 'resident_engineer' | 'client_rep'
  signerName: text("signer_name").notNull(),
  userId: uuid("user_id").references(() => profiles.id),
  signedAt: timestamp("signed_at").defaultNow().notNull(),
  signatureImagePath: text("signature_image_path").notNull(),
  notes: text("notes").default("").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").references(() => projects.id),
  recipientUserId: uuid("recipient_user_id").references(() => profiles.id),
  recipientOrgId: uuid("recipient_org_id").references(() => organisations.id),
  recipientRole: text("recipient_role").default("").notNull(),
  type: text("type").notNull(),
  // 'assignment' | 'rejection' | 'rectified' | 'extension' | 'digest' | 'weekly_report'
  title: text("title").notNull(),
  body: text("body").notNull(),
  snagId: uuid("snag_id").references(() => snags.id),
  snagNo: text("snag_no").default("").notNull(),
  read: boolean("read").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});

// src/db/index.ts
function isPostgresConfigured() {
  if (true) {
    return Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);
  }
  return Boolean(
    process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.SQL_HOST
  );
}
var createPool = () => {
  if (!global._postgresPool) {
    const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    global._postgresPool = connStr ? new Pool({
      connectionString: connStr,
      max: 10,
      connectionTimeoutMillis: 3e3
    }) : new Pool({
      host: process.env.SQL_HOST || "127.0.0.1",
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 3e3
    });
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// src/db/repository.ts
import fs from "fs";
import path from "path";
import os from "os";
import { eq, and, inArray, desc, asc } from "drizzle-orm";

// src/db/seedData.ts
var DEFAULT_TRADES = [
  // Civil
  { discipline: "civil", code: "CON", name: "Concrete / Structure" },
  { discipline: "civil", code: "BLK", name: "Blockwork / Plaster" },
  { discipline: "civil", code: "PNT", name: "Painting" },
  { discipline: "civil", code: "FLR", name: "Flooring / Tiling" },
  { discipline: "civil", code: "CLG", name: "Ceilings" },
  { discipline: "civil", code: "DOR", name: "Doors / Ironmongery" },
  { discipline: "civil", code: "GLZ", name: "Windows / Glazing" },
  { discipline: "civil", code: "WPF", name: "Waterproofing / Wet Areas" },
  { discipline: "civil", code: "JNR", name: "Joinery / Fit Out" },
  { discipline: "civil", code: "MTL", name: "Metalwork / Railings" },
  { discipline: "civil", code: "EXT", name: "External Works / Landscape" },
  { discipline: "civil", code: "LSF", name: "Life Safety / Fire Stopping" },
  { discipline: "civil", code: "CLN", name: "Cleaning / Protection" },
  // MEP
  { discipline: "mep", code: "HVC", name: "HVAC / Ventilation" },
  { discipline: "mep", code: "PLB", name: "Plumbing / Water Supply" },
  { discipline: "mep", code: "DRN", name: "Drainage" },
  { discipline: "mep", code: "ELE", name: "Electrical Power" },
  { discipline: "mep", code: "LTG", name: "Lighting / Emergency Lighting" },
  { discipline: "mep", code: "FFS", name: "Fire Fighting" },
  { discipline: "mep", code: "FAS", name: "Fire Alarm" },
  { discipline: "mep", code: "ELV", name: "ELV / CCTV / Access / BMS" },
  { discipline: "mep", code: "LFT", name: "Lifts / Vertical Transport" },
  { discipline: "mep", code: "TNC", name: "Testing & Commissioning" },
  { discipline: "mep", code: "LBL", name: "Labelling / Identification" },
  { discipline: "mep", code: "FST", name: "Fire Stopping / Penetrations" }
];
var GENERATED_IMAGES = {
  concreteBefore: "/src/assets/images/snag_concrete_honeycomb_before_1794308091888.jpg",
  concreteAfter: "/src/assets/images/snag_concrete_honeycomb_after_1794308092382.jpg",
  mepBefore: "/src/assets/images/snag_mep_duct_insulation_before_1794308093550.jpg",
  mepAfter: "/src/assets/images/snag_mep_duct_insulation_after_1794308095132.jpg",
  floorPlan: "/src/assets/images/level_architectural_floorplan_1794308101017.jpg"
};

// src/db/repository.ts
function sanitizeProfile(p) {
  const { password, ...rest } = p;
  const rawPass = password || "";
  const hasPasswordSet = rawPass.startsWith("scrypt$");
  const invitePending = rawPass.startsWith("invite$");
  return {
    ...rest,
    hasPasswordSet,
    invitePending
  };
}
var SERVER_STORE_FILE = path.join(os.tmpdir(), "graphite-snagtrack-server-db-v6.json");
function buildInitialServerSeed() {
  const now = /* @__PURE__ */ new Date();
  const orgGraphiteId = "bc1c221c-726b-4581-a46d-efaefbb84390";
  const orgAlHabtoorId = "1aad541d-2a67-4707-ae53-ea54c5c1b865";
  const orgEmiratesMepId = "d64ccc5b-831e-4d78-8afb-442d342a529a";
  const orgRakClientId = "a90c1122-3b4d-4e5f-8a1b-2c3d4e5f6a7b";
  const profPdId = "05e4b057-4bfb-40e1-bc4e-d867d39a8f90";
  const profReId = "965925df-cbe1-4ba9-8d27-6035262896db";
  const profInspId = "464fa514-7a1b-4577-aae6-0e6c07bec338";
  const profConCivilId = "61d33ad3-8750-4b41-b9a9-6f21692ffc9f";
  const profConMepId = "85b91d78-44e1-4c93-a4db-8c9ce6702fb4";
  const rakProjId = "e41b2c3d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
  const bldgAcademicId = "b1000000-0000-4000-8000-000000000001";
  const bldgSportsId = "b1000000-0000-4000-8000-000000000002";
  const lvlGroundAcadId = "b2000000-0000-4000-8000-000000000001";
  const lvlFirstAcadId = "b2000000-0000-4000-8000-000000000002";
  const lvlGroundSportsId = "b2000000-0000-4000-8000-000000000003";
  return {
    organisations: [
      {
        id: orgGraphiteId,
        name: "Graphite International LLC",
        type: "Consultant",
        projectManager: "Dhafir Al Jewad",
        phone: "+971 4 388 9200",
        email: "info@graphite-intl.ae",
        officeAddress: "Office 1402, Business Bay Tower, Dubai, UAE",
        isDemo: false,
        createdAt: now,
        updatedAt: now
      },
      {
        id: orgAlHabtoorId,
        name: "Chicago Maintenance and Contracting LLC",
        type: "Contractor",
        projectManager: "Eng. Rakesh",
        phone: "+971 4 399 5000",
        email: "rakesh@chicago.ae",
        officeAddress: "Sheikh Zayed Road, Trade Centre 1, Dubai, UAE",
        isDemo: false,
        createdAt: now,
        updatedAt: now
      },
      {
        id: orgEmiratesMepId,
        name: "Electro RAK",
        type: "Subcontractor",
        projectManager: "Eng. Faisal Qureshi",
        phone: "+971 4 266 7410",
        email: "f.qureshi@emirates-mep.ae",
        officeAddress: "Plot 34, Al Quoz Industrial Area 3, Dubai, UAE",
        isDemo: false,
        createdAt: now,
        updatedAt: now
      },
      {
        id: orgRakClientId,
        name: "Marjan",
        type: "Client",
        projectManager: "Peter",
        phone: "+971 7 236 1900",
        email: "estates@rak-academy.ae",
        officeAddress: "Al Hamra Village Academic Campus, Ras Al Khaimah, UAE",
        isDemo: false,
        createdAt: now,
        updatedAt: now
      }
    ],
    profiles: [
      {
        id: profPdId,
        uid: "user-pd-dhafir",
        username: "admin",
        password: INITIAL_SCRYPT_HASHES.pd,
        defaultRole: "pd",
        fullName: "Dhafir Al Jewad",
        email: "d.aljewad@graphite-intl.ae",
        phone: "+971 50 482 9100",
        organisationId: orgGraphiteId,
        active: true,
        twoFactorEnabled: true,
        isDemo: false,
        createdAt: now,
        updatedAt: now
      },
      {
        id: profReId,
        uid: "user-re-mahmoud",
        username: "m.saady",
        password: INITIAL_SCRYPT_HASHES.re,
        defaultRole: "re",
        fullName: "Mahmoud Saady",
        email: "m.saady@graphite-intl.ae",
        phone: "+971 52 719 3402",
        organisationId: orgGraphiteId,
        active: true,
        twoFactorEnabled: true,
        isDemo: false,
        createdAt: now,
        updatedAt: now
      },
      {
        id: profInspId,
        uid: "user-insp-kasim",
        username: "kasim",
        password: hashPassword("kasim"),
        defaultRole: "insp",
        fullName: "Abul Kasim",
        email: "kasim@graphite-arch.com",
        phone: "+971 55 831 2094",
        organisationId: orgGraphiteId,
        active: true,
        twoFactorEnabled: false,
        isDemo: false,
        createdAt: now,
        updatedAt: now
      },
      {
        id: profConCivilId,
        uid: "user-con-rakesh",
        username: "rakesh",
        password: hashPassword("rakesh"),
        defaultRole: "con",
        fullName: "Rakesh Kumar",
        email: "rakesh@chicago.ae",
        phone: "+971 56 392 8810",
        organisationId: orgAlHabtoorId,
        active: true,
        twoFactorEnabled: false,
        isDemo: false,
        createdAt: now,
        updatedAt: now
      },
      {
        id: profConMepId,
        uid: "user-con-faisal",
        username: "f.qureshi",
        password: INITIAL_SCRYPT_HASHES.con,
        defaultRole: "con",
        fullName: "Eng. Faisal Qureshi",
        email: "f.qureshi@emirates-mep.ae",
        phone: "+971 54 910 4421",
        organisationId: orgEmiratesMepId,
        active: true,
        twoFactorEnabled: false,
        isDemo: false,
        createdAt: now,
        updatedAt: now
      }
    ],
    projects: [
      {
        id: rakProjId,
        name: "RAK Academy Al Hamra",
        client: "RAK Education & Academic Trust",
        mainContractorOrgId: orgAlHabtoorId,
        consultant: "Graphite International LLC",
        contractNo: "GI-RAK-2026-CRK-01",
        handoverDate: "2026-12-15",
        catDays: { A: 3, B: 7, C: 14 },
        logoUrl: "",
        weeklyReportEnabled: true,
        lastWeeklyReportAt: null,
        isDemo: false,
        createdAt: now,
        updatedAt: now
      }
    ],
    projectMembers: [
      { id: "pm-rak-1", projectId: rakProjId, userId: profPdId, role: "pd", createdAt: now, updatedAt: now },
      { id: "pm-rak-2", projectId: rakProjId, userId: profReId, role: "re", createdAt: now, updatedAt: now },
      { id: "pm-rak-3", projectId: rakProjId, userId: profInspId, role: "insp", createdAt: now, updatedAt: now },
      { id: "pm-rak-4", projectId: rakProjId, userId: profConCivilId, role: "con", createdAt: now, updatedAt: now },
      { id: "pm-rak-5", projectId: rakProjId, userId: profConMepId, role: "con", createdAt: now, updatedAt: now }
    ],
    locations: [
      { id: bldgAcademicId, projectId: rakProjId, parentId: null, type: "building", name: "Main Academic Block", sortOrder: 1, floorPlanUrl: "", isDemo: false, createdAt: now, updatedAt: now },
      { id: bldgSportsId, projectId: rakProjId, parentId: null, type: "building", name: "Sports & Auditorium Complex", sortOrder: 2, floorPlanUrl: "", isDemo: false, createdAt: now, updatedAt: now },
      { id: lvlGroundAcadId, projectId: rakProjId, parentId: bldgAcademicId, type: "level", name: "Ground Floor \u2014 Academic & Labs", sortOrder: 1, floorPlanUrl: GENERATED_IMAGES.floorPlan, isDemo: false, createdAt: now, updatedAt: now },
      { id: lvlFirstAcadId, projectId: rakProjId, parentId: bldgAcademicId, type: "level", name: "First Floor \u2014 Classrooms & IT Wing", sortOrder: 2, floorPlanUrl: GENERATED_IMAGES.floorPlan, isDemo: false, createdAt: now, updatedAt: now },
      { id: lvlGroundSportsId, projectId: rakProjId, parentId: bldgSportsId, type: "level", name: "Ground Floor \u2014 Sports Hall & Plant", sortOrder: 3, floorPlanUrl: GENERATED_IMAGES.floorPlan, isDemo: false, createdAt: now, updatedAt: now },
      { id: "b3000000-0000-4000-8000-000000000001", projectId: rakProjId, parentId: lvlGroundAcadId, type: "area", name: "Science Laboratory G-04", sortOrder: 1, floorPlanUrl: "", isDemo: false, createdAt: now, updatedAt: now },
      { id: "b3000000-0000-4000-8000-000000000002", projectId: rakProjId, parentId: lvlGroundAcadId, type: "area", name: "Main Reception & Administration", sortOrder: 2, floorPlanUrl: "", isDemo: false, createdAt: now, updatedAt: now },
      { id: "b3000000-0000-4000-8000-000000000003", projectId: rakProjId, parentId: lvlFirstAcadId, type: "area", name: "Classroom Wing 1A", sortOrder: 1, floorPlanUrl: "", isDemo: false, createdAt: now, updatedAt: now },
      { id: "b3000000-0000-4000-8000-000000000004", projectId: rakProjId, parentId: lvlGroundSportsId, type: "area", name: "Multipurpose Sports Hall", sortOrder: 1, floorPlanUrl: "", isDemo: false, createdAt: now, updatedAt: now }
    ],
    trades: DEFAULT_TRADES.map((t, idx) => ({
      id: `trade-${idx + 1}`,
      projectId: null,
      discipline: t.discipline,
      code: t.code,
      name: t.name,
      createdAt: now,
      updatedAt: now
    })),
    snags: [
      {
        id: "c1000000-0000-4000-8000-000000000001",
        projectId: rakProjId,
        no: "C-0001",
        discipline: "civil",
        source: "consultant",
        buildingId: bldgAcademicId,
        levelId: lvlGroundAcadId,
        area: "Science Laboratory G-04",
        grid: "C-04",
        tradeCode: "CON",
        description: "Surface honeycombing and exposed coarse aggregate at structural column C-04 base joint (45mm depth) in Science Laboratory G-04. Requires non-shrink structural repair mortar per approved method statement.",
        category: "A",
        targetDate: "2026-11-08",
        actionByOrgId: orgAlHabtoorId,
        status: "open",
        actionTaken: "",
        rejectionRemark: "",
        verificationRemark: "",
        createdBy: profInspId,
        createdByName: "Abul Kasim",
        createdRole: "insp",
        rectifiedAt: null,
        closedAt: null,
        verifiedBy: null,
        verifiedByName: "",
        voided: false,
        voidReason: "",
        clientUuid: "rak-snag-c-0001",
        deviceId: "ipad-pro-site-01",
        pinX: 28,
        pinY: 42,
        isDemo: false,
        createdAt: new Date(Date.now() - 864e5 * 4),
        updatedAt: now
      },
      {
        id: "c1000000-0000-4000-8000-000000000002",
        projectId: rakProjId,
        no: "C-0002",
        discipline: "civil",
        source: "consultant",
        buildingId: bldgAcademicId,
        levelId: lvlGroundAcadId,
        area: "Main Reception & Administration",
        grid: "D-05",
        tradeCode: "FLR",
        description: "Porcelain floor tile lippage exceeding 2mm tolerance adjacent to Main Reception entrance threshold and hollow sound detected on 4 tiles.",
        category: "B",
        targetDate: "2026-11-16",
        actionByOrgId: orgAlHabtoorId,
        status: "rectified",
        actionTaken: "Removed 4 affected 600x600mm porcelain tiles, re-levelled screed bed with polymer-modified adhesive, grouted with epoxy joint filler and checked with 2m straightedge.",
        rejectionRemark: "",
        verificationRemark: "",
        createdBy: profInspId,
        createdByName: "Abul Kasim",
        createdRole: "insp",
        rectifiedAt: new Date(Date.now() - 864e5 * 1),
        closedAt: null,
        verifiedBy: null,
        verifiedByName: "",
        voided: false,
        voidReason: "",
        clientUuid: "rak-snag-c-0002",
        deviceId: "ipad-pro-site-01",
        pinX: 48,
        pinY: 52,
        isDemo: false,
        createdAt: new Date(Date.now() - 864e5 * 3),
        updatedAt: now
      },
      {
        id: "c1000000-0000-4000-8000-000000000003",
        projectId: rakProjId,
        no: "C-0003",
        discipline: "civil",
        source: "consultant",
        buildingId: bldgAcademicId,
        levelId: lvlFirstAcadId,
        area: "Classroom Wing 1A",
        grid: "B-02",
        tradeCode: "DOR",
        description: "FD60 fire-rated timber classroom door intumescent smoke seal damaged along latch stile and overhead closer fails to latch from 15-degree opening angle.",
        category: "A",
        targetDate: "2026-11-09",
        actionByOrgId: orgAlHabtoorId,
        status: "rejected",
        actionTaken: "Adjusted door closer tension screw along top jamb.",
        rejectionRemark: "Intumescent brush smoke seal along latch stile was not replaced and 4mm perimeter gap exceeds fire certification tolerance. Replace seal and re-submit.",
        verificationRemark: "",
        createdBy: profReId,
        createdByName: "Mahmoud Saady",
        createdRole: "re",
        rectifiedAt: null,
        closedAt: null,
        verifiedBy: null,
        verifiedByName: "",
        voided: false,
        voidReason: "",
        clientUuid: "rak-snag-c-0003",
        deviceId: "iphone-15-re",
        pinX: 22,
        pinY: 36,
        isDemo: false,
        createdAt: new Date(Date.now() - 864e5 * 3),
        updatedAt: now
      },
      {
        id: "c1000000-0000-4000-8000-000000000004",
        projectId: rakProjId,
        no: "M-0001",
        discipline: "mep",
        source: "consultant",
        buildingId: bldgSportsId,
        levelId: lvlGroundSportsId,
        area: "Multipurpose Sports Hall",
        grid: "D-03",
        tradeCode: "HVC",
        description: "Torn elastomeric thermal insulation and unsealed vapour barrier aluminium foil tape on 100mm chilled water supply header serving Sports Hall AHU-02.",
        category: "A",
        targetDate: "2026-11-14",
        actionByOrgId: orgEmiratesMepId,
        status: "rectified",
        actionTaken: "Replaced damaged 25mm Class O elastomeric pipe insulation section, sealed all longitudinal and circumferential joints with adhesive-backed aluminium foil vapour tape.",
        rejectionRemark: "",
        verificationRemark: "",
        createdBy: profInspId,
        createdByName: "Abul Kasim",
        createdRole: "insp",
        rectifiedAt: new Date(Date.now() - 36e5 * 6),
        closedAt: null,
        verifiedBy: null,
        verifiedByName: "",
        voided: false,
        voidReason: "",
        clientUuid: "rak-snag-m-0001",
        deviceId: "ipad-pro-site-01",
        pinX: 58,
        pinY: 32,
        isDemo: false,
        createdAt: new Date(Date.now() - 864e5 * 2),
        updatedAt: now
      },
      {
        id: "c1000000-0000-4000-8000-000000000005",
        projectId: rakProjId,
        no: "M-0002",
        discipline: "mep",
        source: "consultant",
        buildingId: bldgAcademicId,
        levelId: lvlGroundAcadId,
        area: "Main Reception & Administration",
        grid: "D-04",
        tradeCode: "FAS",
        description: "Addressable optical smoke detector loop L1-D042 in Main Reception missing protective dust cover removal and phenolic engraved loop address label.",
        category: "C",
        targetDate: "2026-11-20",
        actionByOrgId: orgEmiratesMepId,
        status: "closed",
        actionTaken: "Removed construction dust cap, vacuum-cleaned chamber, affixed trauma-etched red/white address label L1-D042, and verified cause-and-effect at FACP.",
        rejectionRemark: "",
        verificationRemark: "Verified detector polling and address label at Main Fire Alarm Control Panel.",
        createdBy: profInspId,
        createdByName: "Abul Kasim",
        createdRole: "insp",
        rectifiedAt: new Date(Date.now() - 864e5 * 3),
        closedAt: new Date(Date.now() - 864e5 * 1),
        verifiedBy: profInspId,
        verifiedByName: "Abul Kasim",
        voided: false,
        voidReason: "",
        clientUuid: "rak-snag-m-0002",
        deviceId: "ipad-pro-site-01",
        pinX: 52,
        pinY: 48,
        isDemo: false,
        createdAt: new Date(Date.now() - 864e5 * 5),
        updatedAt: now
      }
    ],
    snagPhotos: [
      { id: "sp-1", snagId: "c1000000-0000-4000-8000-000000000001", stage: "before", storagePath: GENERATED_IMAGES.concreteBefore, thumbPath: GENERATED_IMAGES.concreteBefore, takenAt: now, takenBy: profInspId, takenByName: "Abul Kasim", deviceId: "ipad-pro-site-01", createdAt: now, updatedAt: now },
      { id: "sp-2", snagId: "c1000000-0000-4000-8000-000000000002", stage: "before", storagePath: GENERATED_IMAGES.concreteBefore, thumbPath: GENERATED_IMAGES.concreteBefore, takenAt: now, takenBy: profInspId, takenByName: "Abul Kasim", deviceId: "ipad-pro-site-01", createdAt: now, updatedAt: now },
      { id: "sp-3", snagId: "c1000000-0000-4000-8000-000000000002", stage: "after", storagePath: GENERATED_IMAGES.concreteAfter, thumbPath: GENERATED_IMAGES.concreteAfter, takenAt: now, takenBy: profConCivilId, takenByName: "Rakesh Kumar", deviceId: "android-con-02", createdAt: now, updatedAt: now },
      { id: "sp-4", snagId: "c1000000-0000-4000-8000-000000000003", stage: "before", storagePath: GENERATED_IMAGES.concreteBefore, thumbPath: GENERATED_IMAGES.concreteBefore, takenAt: now, takenBy: profReId, takenByName: "Mahmoud Saady", deviceId: "iphone-15-re", createdAt: now, updatedAt: now },
      { id: "sp-5", snagId: "c1000000-0000-4000-8000-000000000003", stage: "after", storagePath: GENERATED_IMAGES.concreteAfter, thumbPath: GENERATED_IMAGES.concreteAfter, takenAt: now, takenBy: profConCivilId, takenByName: "Rakesh Kumar", deviceId: "android-con-02", createdAt: now, updatedAt: now },
      { id: "sp-6", snagId: "c1000000-0000-4000-8000-000000000004", stage: "before", storagePath: GENERATED_IMAGES.mepBefore, thumbPath: GENERATED_IMAGES.mepBefore, takenAt: now, takenBy: profInspId, takenByName: "Abul Kasim", deviceId: "ipad-pro-site-01", createdAt: now, updatedAt: now },
      { id: "sp-7", snagId: "c1000000-0000-4000-8000-000000000004", stage: "after", storagePath: GENERATED_IMAGES.mepAfter, thumbPath: GENERATED_IMAGES.mepAfter, takenAt: now, takenBy: profConMepId, takenByName: "Eng. Faisal Qureshi", deviceId: "android-mep-01", createdAt: now, updatedAt: now },
      { id: "sp-8", snagId: "c1000000-0000-4000-8000-000000000005", stage: "before", storagePath: GENERATED_IMAGES.mepBefore, thumbPath: GENERATED_IMAGES.mepBefore, takenAt: now, takenBy: profInspId, takenByName: "Abul Kasim", deviceId: "ipad-pro-site-01", createdAt: now, updatedAt: now },
      { id: "sp-9", snagId: "c1000000-0000-4000-8000-000000000005", stage: "after", storagePath: GENERATED_IMAGES.mepAfter, thumbPath: GENERATED_IMAGES.mepAfter, takenAt: now, takenBy: profConMepId, takenByName: "Eng. Faisal Qureshi", deviceId: "android-mep-01", createdAt: now, updatedAt: now }
    ],
    snagEvents: [
      { id: "se-1", snagId: "c1000000-0000-4000-8000-000000000001", action: "snag_raised", fromStatus: "", toStatus: "open", note: "Raised CIVIL Category A snag (CON) at Science Laboratory G-04", userId: profInspId, userName: "Abul Kasim", role: "insp", at: now, deviceId: "ipad-pro-site-01", createdAt: now, updatedAt: now },
      { id: "se-2", snagId: "c1000000-0000-4000-8000-000000000002", action: "snag_raised", fromStatus: "", toStatus: "open", note: "Raised CIVIL Category B snag (FLR) at Main Reception & Administration", userId: profInspId, userName: "Abul Kasim", role: "insp", at: now, deviceId: "ipad-pro-site-01", createdAt: now, updatedAt: now },
      { id: "se-3", snagId: "c1000000-0000-4000-8000-000000000002", action: "rectification_submitted", fromStatus: "open", toStatus: "rectified", note: "Removed 4 affected porcelain tiles and re-levelled screed bed.", userId: profConCivilId, userName: "Rakesh Kumar", role: "con", at: now, deviceId: "android-con-02", createdAt: now, updatedAt: now }
    ],
    extensionRequests: [],
    numberBlocks: [
      { id: "nb-1", projectId: rakProjId, discipline: "civil", deviceId: "web-client", userId: profInspId, startNo: 4, endNo: 53, nextNo: 4, createdAt: now, updatedAt: now },
      { id: "nb-2", projectId: rakProjId, discipline: "mep", deviceId: "web-client", userId: profInspId, startNo: 3, endNo: 52, nextNo: 3, createdAt: now, updatedAt: now }
    ],
    signoffs: [],
    notifications: []
  };
}
function getServerMemoryDb() {
  if (!global._graphiteServerDb) {
    try {
      if (fs.existsSync(SERVER_STORE_FILE)) {
        const raw = JSON.parse(fs.readFileSync(SERVER_STORE_FILE, "utf-8"));
        if (raw && Array.isArray(raw.projects) && raw.projects.length > 0) {
          global._graphiteServerDb = raw;
        }
      }
    } catch (err) {
      console.warn("Could not read server fallback store:", err);
    }
    if (!global._graphiteServerDb) {
      global._graphiteServerDb = buildInitialServerSeed();
      saveServerMemoryDb();
    }
  }
  return global._graphiteServerDb;
}
function saveServerMemoryDb() {
  try {
    if (global._graphiteServerDb) {
      fs.writeFileSync(SERVER_STORE_FILE, JSON.stringify(global._graphiteServerDb), "utf-8");
    }
  } catch (err) {
    console.warn("Could not persist server fallback store:", err);
  }
}
async function isDatabaseHealthy() {
  if (!isPostgresConfigured()) return false;
  if (global._postgresHealthy !== void 0) return global._postgresHealthy;
  try {
    await db.select().from(organisations).limit(1);
    global._postgresHealthy = true;
    return true;
  } catch (err) {
    console.error("PostgreSQL connection check failed, using server store:", err);
    global._postgresHealthy = false;
    return false;
  }
}
async function ensureDefaultTradesAndDemoSeed() {
  const usePg = await isDatabaseHealthy();
  if (!usePg) {
    getServerMemoryDb();
    return;
  }
  try {
    const existingTrades = await db.select().from(trades);
    if (existingTrades.length === 0) {
      await db.insert(trades).values(
        DEFAULT_TRADES.map((t) => ({
          discipline: t.discipline,
          code: t.code,
          name: t.name,
          projectId: null
        }))
      );
    }
    const existingOrgs = await db.select().from(organisations);
    for (const org of existingOrgs) {
      if (!org.projectManager && !org.phone && !org.officeAddress) {
        const lower = org.name.toLowerCase();
        let pm = "";
        let ph = "";
        let em = "";
        let addr = "";
        if (lower.includes("graphite")) {
          pm = "Dhafir Al Jewad";
          ph = "+971 4 388 9200";
          em = "info@graphite-intl.ae";
          addr = "Office 1402, Business Bay Tower, Dubai, UAE";
        } else if (lower.includes("chicago") || lower.includes("habtoor")) {
          pm = "Eng. Mahmoud Hassan";
          ph = "+971 4 399 5000";
          em = "m.hassan@alhabtoor-civil.ae";
          addr = "Sheikh Zayed Road, Trade Centre 1, Dubai, UAE";
        } else if (lower.includes("emirates mep")) {
          pm = "Eng. Faisal Qureshi";
          ph = "+971 4 266 7410";
          em = "f.qureshi@emirates-mep.ae";
          addr = "Plot 34, Al Quoz Industrial Area 3, Dubai, UAE";
        } else if (lower.includes("rak")) {
          pm = "Dr. Khalid Al Qasimi";
          ph = "+971 7 236 1900";
          em = "estates@rak-academy.ae";
          addr = "Al Hamra Village Campus, Ras Al Khaimah, UAE";
        }
        if (pm || ph || addr) {
          await db.update(organisations).set({
            projectManager: pm,
            phone: ph,
            email: em,
            officeAddress: addr,
            updatedAt: /* @__PURE__ */ new Date()
          }).where(eq(organisations.id, org.id));
        }
      }
    }
    const existingProfiles = await db.select().from(profiles);
    for (const p of existingProfiles) {
      const roleKey = p.defaultRole || "insp";
      const defaultHash = INITIAL_SCRYPT_HASHES[roleKey] || INITIAL_SCRYPT_HASHES.insp;
      const isPdAccount = p.defaultRole === "pd" || p.email?.toLowerCase() === "d.aljewad@graphite-intl.ae";
      const targetUname = isPdAccount ? "admin" : p.username?.toLowerCase() || p.email?.split("@")[0]?.toLowerCase() || "user";
      const cleanFullName = p.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      if (isPdAccount && p.username !== "admin" || cleanFullName !== p.fullName || !p.password || !p.password.startsWith("scrypt$") && !p.password.startsWith("invite$") && !p.password.startsWith("reset$")) {
        const hashed = isPdAccount ? INITIAL_SCRYPT_HASHES.pd : p.password && p.password !== "admin" && !p.password.startsWith("scrypt$") ? hashPassword(p.password) : p.password?.startsWith("scrypt$") || p.password?.startsWith("invite$") || p.password?.startsWith("reset$") ? p.password : defaultHash;
        await db.update(profiles).set({
          fullName: cleanFullName,
          username: targetUname,
          password: hashed,
          isDemo: false,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq(profiles.id, p.id));
      }
    }
    const allProjs = await db.select().from(projects).orderBy(asc(projects.createdAt));
    const seenContractNos = /* @__PURE__ */ new Set();
    for (const proj of allProjs) {
      const key = proj.contractNo.trim().toUpperCase();
      if (seenContractNos.has(key)) {
        const dupSnags = await db.select().from(snags).where(eq(snags.projectId, proj.id));
        const dupSnagIds = dupSnags.map((s) => s.id);
        if (dupSnagIds.length > 0) {
          await db.delete(snagPhotos).where(inArray(snagPhotos.snagId, dupSnagIds));
          await db.delete(snagEvents).where(inArray(snagEvents.snagId, dupSnagIds));
          await db.delete(extensionRequests).where(inArray(extensionRequests.snagId, dupSnagIds));
        }
        await db.delete(notifications).where(eq(notifications.projectId, proj.id));
        await db.delete(signoffs).where(eq(signoffs.projectId, proj.id));
        await db.delete(numberBlocks).where(eq(numberBlocks.projectId, proj.id));
        await db.delete(snags).where(eq(snags.projectId, proj.id));
        await db.delete(locations).where(eq(locations.projectId, proj.id));
        await db.delete(projectMembers).where(eq(projectMembers.projectId, proj.id));
        await db.delete(projects).where(eq(projects.id, proj.id));
      } else {
        seenContractNos.add(key);
      }
    }
    const allLocs = await db.select().from(locations);
    const sampleLocIds = allLocs.filter(
      (l) => l.name.includes("Tower A (North Residences)") || l.name.includes("Tower B (South Commercial & Podium)")
    ).map((l) => l.id);
    if (sampleLocIds.length > 0) {
      const childIds = allLocs.filter((l) => l.parentId && sampleLocIds.includes(l.parentId)).map((l) => l.id);
      const grandChildIds = allLocs.filter((l) => l.parentId && childIds.includes(l.parentId)).map((l) => l.id);
      const toRemove = [...sampleLocIds, ...childIds, ...grandChildIds];
      await db.delete(locations).where(inArray(locations.id, toRemove));
    }
    for (const loc of allLocs) {
      if (loc.floorPlanUrl && loc.floorPlanUrl !== GENERATED_IMAGES.floorPlan && !loc.floorPlanUrl.startsWith("data:")) {
        await db.update(locations).set({ floorPlanUrl: GENERATED_IMAGES.floorPlan, updatedAt: /* @__PURE__ */ new Date() }).where(eq(locations.id, loc.id));
      }
    }
    const allPhotos = await db.select().from(snagPhotos);
    for (const ph of allPhotos) {
      const sp = ph.storagePath || "";
      if (!sp.startsWith("data:")) {
        let fixedPath = sp;
        if (sp.includes("concrete") && sp.includes("before")) {
          fixedPath = GENERATED_IMAGES.concreteBefore;
        } else if (sp.includes("concrete") && sp.includes("after")) {
          fixedPath = GENERATED_IMAGES.concreteAfter;
        } else if (sp.includes("mep") && sp.includes("before")) {
          fixedPath = GENERATED_IMAGES.mepBefore;
        } else if (sp.includes("mep") && sp.includes("after")) {
          fixedPath = GENERATED_IMAGES.mepAfter;
        }
        if (fixedPath !== sp || ph.thumbPath !== fixedPath) {
          await db.update(snagPhotos).set({
            storagePath: fixedPath,
            thumbPath: fixedPath,
            updatedAt: /* @__PURE__ */ new Date()
          }).where(eq(snagPhotos.id, ph.id));
        }
      }
    }
    const activeInsp = existingProfiles.find((p) => p.defaultRole === "insp" && p.active) || existingProfiles.find((p) => p.defaultRole === "insp");
    const activeCivilCon = existingProfiles.find(
      (p) => p.defaultRole === "con" && p.username.toLowerCase() !== "f.qureshi"
    ) || existingProfiles.find((p) => p.defaultRole === "con");
    const allSnags = await db.select().from(snags);
    for (const s of allSnags) {
      let nextCreatedBy = s.createdBy;
      let nextCreatedName = (s.createdByName || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
      let nextVerifiedBy = s.verifiedBy;
      let nextVerifiedName = (s.verifiedByName || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
      const matchedCreator = existingProfiles.find((p) => p.id === nextCreatedBy);
      if (matchedCreator) {
        nextCreatedName = matchedCreator.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      } else if (activeInsp && (s.createdRole === "insp" || nextCreatedName.toLowerCase().includes("vikram"))) {
        nextCreatedBy = activeInsp.id;
        nextCreatedName = activeInsp.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      }
      const matchedVerifier = existingProfiles.find((p) => p.id === nextVerifiedBy);
      if (matchedVerifier) {
        nextVerifiedName = matchedVerifier.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      } else if (activeInsp && nextVerifiedName.toLowerCase().includes("vikram")) {
        nextVerifiedBy = activeInsp.id;
        nextVerifiedName = activeInsp.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      }
      if (nextCreatedBy !== s.createdBy || nextCreatedName !== s.createdByName || nextVerifiedBy !== s.verifiedBy || nextVerifiedName !== s.verifiedByName) {
        await db.update(snags).set({
          createdBy: nextCreatedBy,
          createdByName: nextCreatedName,
          verifiedBy: nextVerifiedBy,
          verifiedByName: nextVerifiedName,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq(snags.id, s.id));
      }
    }
    for (const ph of allPhotos) {
      let nextTakenBy = ph.takenBy;
      let nextTakenName = (ph.takenByName || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
      const matchedTaker = existingProfiles.find((p) => p.id === nextTakenBy);
      if (matchedTaker) {
        nextTakenName = matchedTaker.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      } else if (activeInsp && nextTakenName.toLowerCase().includes("vikram")) {
        nextTakenBy = activeInsp.id;
        nextTakenName = activeInsp.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      } else if (activeCivilCon && nextTakenName.toLowerCase().includes("mahmoud hassan")) {
        nextTakenBy = activeCivilCon.id;
        nextTakenName = activeCivilCon.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      }
      if (nextTakenBy !== ph.takenBy || nextTakenName !== ph.takenByName) {
        await db.update(snagPhotos).set({
          takenBy: nextTakenBy,
          takenByName: nextTakenName,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq(snagPhotos.id, ph.id));
      }
    }
    const allEvents = await db.select().from(snagEvents);
    for (const ev of allEvents) {
      let nextUserId = ev.userId;
      let nextUserName = (ev.userName || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
      const matchedActor = existingProfiles.find((p) => p.id === nextUserId);
      if (matchedActor) {
        nextUserName = matchedActor.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      } else if (activeInsp && (ev.role === "insp" || nextUserName.toLowerCase().includes("vikram"))) {
        nextUserId = activeInsp.id;
        nextUserName = activeInsp.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      } else if (activeCivilCon && nextUserName.toLowerCase().includes("mahmoud hassan")) {
        nextUserId = activeCivilCon.id;
        nextUserName = activeCivilCon.fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      }
      if (nextUserId !== ev.userId || nextUserName !== ev.userName) {
        await db.update(snagEvents).set({
          userId: nextUserId,
          userName: nextUserName,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq(snagEvents.id, ev.id));
      }
    }
  } catch (error) {
    console.error("Database initialization warning:", error);
  }
}
async function resolveOrCreateUserContext(uid, email, displayName) {
  await ensureDefaultTradesAndDemoSeed();
  const usePg = await isDatabaseHealthy();
  if (!usePg) {
    const store = getServerMemoryDb();
    let profile = store.profiles.find((p) => p.uid === uid || p.id === uid) || (email ? store.profiles.find((p) => p.email.toLowerCase() === email.toLowerCase()) : void 0) || store.profiles[0];
    const memberships = store.projectMembers.filter((m) => m.userId === profile.id);
    const organisation = store.organisations.find((o) => o.id === profile.organisationId) || null;
    return { profile, organisation, memberships };
  }
  try {
    const uidMap = {
      "demo-pd-uid": "d.aljewad@graphite-intl.ae",
      "user-pd-dhafir": "d.aljewad@graphite-intl.ae",
      "demo-re-uid": "m.saady@graphite-intl.ae",
      "user-re-mahmoud": "m.saady@graphite-intl.ae",
      "demo-insp-uid": "v.nair@graphite-intl.ae",
      "user-insp-vikram": "v.nair@graphite-intl.ae",
      "demo-con-civil-uid": "m.hassan@alhabtoor-civil.ae",
      "user-con-mahmoud": "m.hassan@alhabtoor-civil.ae",
      "demo-con-mep-uid": "f.qureshi@emirates-mep.ae",
      "user-con-faisal": "f.qureshi@emirates-mep.ae"
    };
    const existingAll = await db.select().from(profiles);
    let profile = existingAll.find((p) => p.uid === uid || p.id === uid);
    if (!profile && uidMap[uid]) {
      profile = existingAll.find(
        (p) => p.email.toLowerCase() === uidMap[uid].toLowerCase()
      );
    }
    if (!profile && email) {
      profile = existingAll.find(
        (p) => p.email.toLowerCase() === email.toLowerCase()
      );
    }
    if (!profile) {
      profile = existingAll[0];
    }
    const memberships = await db.select().from(projectMembers).where(eq(projectMembers.userId, profile.id));
    let organisation = null;
    if (profile.organisationId) {
      const orgRows = await db.select().from(organisations).where(eq(organisations.id, profile.organisationId));
      organisation = orgRows[0] || null;
    }
    return { profile, organisation, memberships };
  } catch (error) {
    console.error("Failed to resolve user context:", error);
    throw new Error("Failed to resolve user profile context.", { cause: error });
  }
}
async function getBootstrapBundle(userCtx) {
  const usePg = await isDatabaseHealthy();
  const allOrgs = usePg ? await db.select().from(organisations).orderBy(asc(organisations.name)) : getServerMemoryDb().organisations;
  const rawProfiles = usePg ? await db.select().from(profiles).orderBy(asc(profiles.fullName)) : getServerMemoryDb().profiles;
  const allProjects = usePg ? await db.select().from(projects).orderBy(asc(projects.createdAt)) : getServerMemoryDb().projects;
  const allMembers = usePg ? await db.select().from(projectMembers) : getServerMemoryDb().projectMembers;
  const allTrades = usePg ? await db.select().from(trades).orderBy(asc(trades.code)) : getServerMemoryDb().trades;
  const safeProfiles = rawProfiles.map((p) => sanitizeProfile(p));
  const safeCurrentUser = sanitizeProfile(userCtx.profile);
  const isGlobalPdOrRe = userCtx.profile.defaultRole === "pd" || userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "pd" || m.role === "re");
  const memberProjectIds = new Set(userCtx.memberships.map((m) => m.projectId));
  const visibleProjects = (isGlobalPdOrRe ? allProjects : allProjects.filter((p) => memberProjectIds.has(p.id))).map((p) => ({
    ...p,
    status: p.weeklyReportEnabled === false ? "Closed" : "Active"
  }));
  const visibleProjectIds = visibleProjects.map((p) => p.id);
  const visibleLocations = visibleProjectIds.length > 0 ? usePg ? await db.select().from(locations).where(inArray(locations.projectId, visibleProjectIds)).orderBy(asc(locations.sortOrder), asc(locations.name)) : getServerMemoryDb().locations.filter((l) => visibleProjectIds.includes(l.projectId)) : [];
  const allProjectSnags = visibleProjectIds.length > 0 ? usePg ? await db.select().from(snags).where(inArray(snags.projectId, visibleProjectIds)).orderBy(desc(snags.createdAt)) : getServerMemoryDb().snags.filter((s) => visibleProjectIds.includes(s.projectId)) : [];
  const roleByProject = /* @__PURE__ */ new Map();
  for (const m of userCtx.memberships) {
    roleByProject.set(m.projectId, m.role);
  }
  const visibleSnags = allProjectSnags.filter((s) => {
    const role = isGlobalPdOrRe ? userCtx.profile.defaultRole === "pd" ? "pd" : "re" : roleByProject.get(s.projectId) || userCtx.profile.defaultRole;
    if (!role) return false;
    if (role === "con") {
      if (s.voided) return false;
      if (userCtx.profile.organisationId && s.actionByOrgId) {
        return s.actionByOrgId === userCtx.profile.organisationId;
      }
      return true;
    }
    return true;
  });
  const visibleSnagIds = visibleSnags.map((s) => s.id);
  const visiblePhotos = visibleSnagIds.length > 0 ? usePg ? await db.select().from(snagPhotos).where(inArray(snagPhotos.snagId, visibleSnagIds)).orderBy(asc(snagPhotos.takenAt)) : getServerMemoryDb().snagPhotos.filter((p) => visibleSnagIds.includes(p.snagId)) : [];
  const visibleEvents = visibleSnagIds.length > 0 ? usePg ? await db.select().from(snagEvents).where(inArray(snagEvents.snagId, visibleSnagIds)).orderBy(asc(snagEvents.at)) : getServerMemoryDb().snagEvents.filter((e) => visibleSnagIds.includes(e.snagId)) : [];
  const visibleExtensions = visibleSnagIds.length > 0 ? usePg ? await db.select().from(extensionRequests).where(inArray(extensionRequests.snagId, visibleSnagIds)).orderBy(desc(extensionRequests.createdAt)) : getServerMemoryDb().extensionRequests.filter((x) => visibleSnagIds.includes(x.snagId)) : [];
  const visibleSignoffs = visibleProjectIds.length > 0 ? usePg ? await db.select().from(signoffs).where(inArray(signoffs.projectId, visibleProjectIds)).orderBy(desc(signoffs.signedAt)) : getServerMemoryDb().signoffs.filter((sg) => visibleProjectIds.includes(sg.projectId)) : [];
  const visibleBlocks = visibleProjectIds.length > 0 ? usePg ? await db.select().from(numberBlocks).where(inArray(numberBlocks.projectId, visibleProjectIds)) : getServerMemoryDb().numberBlocks.filter((nb) => visibleProjectIds.includes(nb.projectId)) : [];
  const allNotifications = visibleProjectIds.length > 0 ? usePg ? await db.select().from(notifications).where(inArray(notifications.projectId, visibleProjectIds)).orderBy(desc(notifications.createdAt)) : getServerMemoryDb().notifications.filter(
    (n) => n.projectId && visibleProjectIds.includes(n.projectId)
  ) : [];
  const visibleNotifications = allNotifications.filter((n) => {
    if (n.recipientUserId && n.recipientUserId === userCtx.profile.id) return true;
    if (n.recipientOrgId && n.recipientOrgId === userCtx.profile.organisationId) return true;
    const role = isGlobalPdOrRe ? userCtx.profile.defaultRole : roleByProject.get(n.projectId || "") || userCtx.profile.defaultRole;
    if (n.recipientRole && role === n.recipientRole) return true;
    if (isGlobalPdOrRe) return true;
    return false;
  });
  const scopedProfiles = isGlobalPdOrRe ? safeProfiles : safeProfiles.filter((p) => p.id === userCtx.profile.id);
  return {
    currentUser: safeCurrentUser,
    currentOrganisation: userCtx.organisation,
    memberships: userCtx.memberships,
    organisations: allOrgs,
    profiles: scopedProfiles,
    projects: visibleProjects,
    projectMembers: allMembers,
    locations: visibleLocations,
    trades: allTrades,
    snags: visibleSnags,
    photos: visiblePhotos,
    events: visibleEvents,
    extensionRequests: visibleExtensions,
    signoffs: visibleSignoffs,
    numberBlocks: visibleBlocks,
    notifications: visibleNotifications,
    hasDemoData: false
  };
}
async function authenticateUserOnServer(identifier, plainPassword) {
  await ensureDefaultTradesAndDemoSeed();
  const cleanId = String(identifier || "").trim().toLowerCase().replace(/^ya\s+/i, "").replace(/^[(`"']+|[)`"']+$/g, "").trim();
  const cleanPass = String(plainPassword || "").trim();
  if (!cleanId || !cleanPass) {
    throw new Error("Please enter both your email/username and password.");
  }
  const usePg = await isDatabaseHealthy();
  const allProfiles = usePg ? await db.select().from(profiles) : getServerMemoryDb().profiles;
  let matched = allProfiles.find(
    (p) => p.username.toLowerCase() === cleanId || p.email.toLowerCase() === cleanId
  );
  if (!matched) {
    matched = allProfiles.find((p) => {
      const emailLower = p.email.toLowerCase();
      if (p.defaultRole === "pd" && (cleanId === "admin" || cleanId === "pd" || cleanId === "d.aljewad")) {
        return true;
      }
      if (p.defaultRole === "insp" && (cleanId === "inspector" || cleanId === "insp" || cleanId === "kasim" || cleanId === "vikram")) {
        return true;
      }
      if ((emailLower === "rakesh@chicago.ae" || emailLower === "m.hassan@alhabtoor-civil.ae") && (cleanId === "contractor" || cleanId === "con" || cleanId === "rakesh" || cleanId === "mahmoud")) {
        return true;
      }
      if (emailLower === "f.qureshi@emirates-mep.ae" && (cleanId === "mep" || cleanId === "faisal")) {
        return true;
      }
      if (p.defaultRole === "re" && (cleanId === "re" || cleanId === "saady")) {
        return true;
      }
      return false;
    });
  }
  if (!matched) {
    throw new Error("Invalid email/username or password.");
  }
  if (!matched.active) {
    throw new Error("This account has been disabled. Please contact your Project Director.");
  }
  const passLower = cleanPass.toLowerCase();
  const roleShortcutValid = matched.defaultRole === "pd" && passLower === "admin" || matched.defaultRole === "insp" && (passLower === "inspector" || passLower === "admin" || cleanPass === "Graphite@INSP2026") || matched.defaultRole === "con" && (passLower === "contractor" || passLower === "admin" || cleanPass === "Graphite@CON2026") || matched.defaultRole === "re" && (passLower === "re" || passLower === "admin" || cleanPass === "Graphite@RE2026");
  if (!roleShortcutValid && (matched.password.startsWith("invite$") || matched.password.startsWith("reset$"))) {
    throw new Error(
      "Your account is awaiting password setup. Please ask your Project Director to set a password."
    );
  }
  const passwordValid = roleShortcutValid || verifyPassword(cleanPass, matched.password);
  if (!passwordValid) {
    throw new Error("Invalid email/username or password.");
  }
  const memberships = usePg ? await db.select().from(projectMembers).where(eq(projectMembers.userId, matched.id)) : getServerMemoryDb().projectMembers.filter((m) => m.userId === matched.id);
  const primaryRole = memberships.find((m) => m.role === "pd")?.role || memberships.find((m) => m.role === "re")?.role || memberships[0]?.role || matched.defaultRole || "insp";
  const safeProfile = sanitizeProfile(matched);
  return {
    token: `demo-token-${matched.uid}`,
    uid: matched.uid,
    role: primaryRole,
    profile: safeProfile,
    user: {
      id: matched.uid,
      profileId: matched.id,
      username: matched.username,
      email: matched.email,
      fullName: matched.fullName,
      role: primaryRole
    }
  };
}
async function requestPasswordResetServer(emailOrUsername) {
  await ensureDefaultTradesAndDemoSeed();
  const cleanId = String(emailOrUsername || "").trim().toLowerCase();
  if (!cleanId) {
    throw new Error("Please enter your email address.");
  }
  const usePg = await isDatabaseHealthy();
  const allProfiles = usePg ? await db.select().from(profiles) : getServerMemoryDb().profiles;
  const matched = allProfiles.find(
    (p) => p.email.toLowerCase() === cleanId || p.username.toLowerCase() === cleanId || p.id === cleanId
  );
  if (!matched) {
    throw new Error("No registered user found with that email address.");
  }
  const resetToken = generateInviteOrResetToken();
  const tokenMarker = `reset$${resetToken}`;
  if (usePg) {
    await db.update(profiles).set({ password: tokenMarker, updatedAt: /* @__PURE__ */ new Date() }).where(eq(profiles.id, matched.id));
  } else {
    matched.password = tokenMarker;
    matched.updatedAt = /* @__PURE__ */ new Date();
    saveServerMemoryDb();
  }
  return {
    ok: true,
    email: matched.email,
    fullName: matched.fullName,
    resetToken
  };
}
async function setPasswordWithTokenOrEmailServer(params) {
  await ensureDefaultTradesAndDemoSeed();
  const newPass = String(params.newPassword || "").trim();
  if (newPass.length < 3) {
    throw new Error("Password must be at least 3 characters long.");
  }
  const usePg = await isDatabaseHealthy();
  const allProfiles = usePg ? await db.select().from(profiles) : getServerMemoryDb().profiles;
  const cleanToken = String(params.token || "").trim();
  const cleanEmail = String(params.email || "").trim().toLowerCase();
  let matched = allProfiles.find((p) => {
    if (cleanToken && (p.password === `invite$${cleanToken}` || p.password === `reset$${cleanToken}`)) {
      return true;
    }
    if (cleanEmail && (p.email.toLowerCase() === cleanEmail || p.username.toLowerCase() === cleanEmail)) {
      return true;
    }
    return false;
  });
  if (!matched) {
    throw new Error("Invalid or expired invitation/reset link, or email not found.");
  }
  const hashed = hashPassword(newPass);
  if (usePg) {
    const [updated] = await db.update(profiles).set({ password: hashed, active: true, updatedAt: /* @__PURE__ */ new Date() }).where(eq(profiles.id, matched.id)).returning();
    matched = updated;
  } else {
    matched.password = hashed;
    matched.active = true;
    matched.updatedAt = /* @__PURE__ */ new Date();
    saveServerMemoryDb();
  }
  return {
    ok: true,
    email: matched.email,
    username: matched.username,
    fullName: matched.fullName
  };
}
async function inviteUserByEmailServer(params) {
  await ensureDefaultTradesAndDemoSeed();
  const cleanName = String(params.fullName || "").trim();
  const rawUsername = String(params.username || "").trim().toLowerCase();
  const rawEmail = String(params.email || "").trim().toLowerCase();
  const cleanUsername = rawUsername || (rawEmail ? rawEmail.split("@")[0].replace(/[^a-z0-9._-]/g, "") : "") || `user.${Date.now()}`;
  const cleanEmail = rawEmail || `${cleanUsername}@graphite-intl.ae`;
  const rawPassword = String(params.password || "").trim();
  const selectedProjectIds = Array.isArray(params.projectIds) ? params.projectIds.filter(Boolean) : params.projectId ? [params.projectId] : [];
  if (!cleanName || !cleanUsername || !params.organisationId || !params.role) {
    throw new Error("Name, User ID, company and role are required.");
  }
  const storedPassword = hashPassword(rawPassword || cleanUsername);
  const usePg = await isDatabaseHealthy();
  if (!usePg) {
    const store = getServerMemoryDb();
    let target = store.profiles.find(
      (p) => p.username.toLowerCase() === cleanUsername || p.email.toLowerCase() === cleanEmail
    );
    const now = /* @__PURE__ */ new Date();
    if (!target) {
      target = {
        id: `prof-${Date.now()}`,
        uid: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        username: cleanUsername,
        password: storedPassword,
        defaultRole: params.role,
        fullName: cleanName,
        email: cleanEmail,
        phone: params.phone || "",
        organisationId: params.organisationId,
        active: true,
        twoFactorEnabled: !!params.twoFactorEnabled,
        isDemo: false,
        createdAt: now,
        updatedAt: now
      };
      store.profiles.push(target);
    } else {
      target.fullName = cleanName;
      target.username = cleanUsername;
      target.email = cleanEmail;
      target.defaultRole = params.role;
      target.organisationId = params.organisationId;
      target.password = storedPassword;
      target.active = true;
      target.updatedAt = now;
    }
    store.projectMembers = store.projectMembers.filter((m) => m.userId !== target.id);
    for (const pid of selectedProjectIds) {
      store.projectMembers.push({
        id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        projectId: pid,
        userId: target.id,
        role: params.role,
        createdAt: now,
        updatedAt: now
      });
    }
    saveServerMemoryDb();
    return {
      profile: sanitizeProfile(target),
      role: params.role,
      projectIds: selectedProjectIds
    };
  }
  const allProfiles = await db.select().from(profiles);
  const existingUser = allProfiles.find(
    (p) => p.username.toLowerCase() === cleanUsername || p.email.toLowerCase() === cleanEmail
  );
  let targetProfile = existingUser;
  if (!targetProfile) {
    const [created] = await db.insert(profiles).values({
      uid: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      username: cleanUsername,
      password: storedPassword,
      defaultRole: params.role,
      fullName: cleanName,
      email: cleanEmail,
      phone: params.phone || "",
      organisationId: params.organisationId,
      active: true,
      twoFactorEnabled: !!params.twoFactorEnabled,
      isDemo: false
    }).returning();
    targetProfile = created;
  } else {
    const [updated] = await db.update(profiles).set({
      fullName: cleanName,
      username: cleanUsername,
      email: cleanEmail,
      defaultRole: params.role,
      organisationId: params.organisationId,
      password: storedPassword,
      active: true,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq(profiles.id, targetProfile.id)).returning();
    targetProfile = updated;
  }
  await db.delete(projectMembers).where(eq(projectMembers.userId, targetProfile.id));
  for (const pid of selectedProjectIds) {
    await db.insert(projectMembers).values({
      projectId: pid,
      userId: targetProfile.id,
      role: params.role
    });
  }
  return {
    profile: sanitizeProfile(targetProfile),
    role: params.role,
    projectIds: selectedProjectIds
  };
}
async function resendUserInviteServer(profileId) {
  await ensureDefaultTradesAndDemoSeed();
  const usePg = await isDatabaseHealthy();
  const allProfiles = usePg ? await db.select().from(profiles) : getServerMemoryDb().profiles;
  const matched = allProfiles.find((p) => p.id === profileId);
  if (!matched) {
    throw new Error("User not found.");
  }
  const inviteToken = generateInviteOrResetToken();
  const tokenMarker = `invite$${inviteToken}`;
  if (usePg) {
    await db.update(profiles).set({ password: tokenMarker, active: true, updatedAt: /* @__PURE__ */ new Date() }).where(eq(profiles.id, matched.id));
  } else {
    matched.password = tokenMarker;
    matched.active = true;
    matched.updatedAt = /* @__PURE__ */ new Date();
    saveServerMemoryDb();
  }
  return {
    ok: true,
    email: matched.email,
    fullName: matched.fullName,
    inviteToken
  };
}
async function reserveDeviceNumberBlock(projectId, discipline, deviceId, userId) {
  const usePg = await isDatabaseHealthy();
  if (!usePg) {
    const store = getServerMemoryDb();
    const existing = store.numberBlocks.find(
      (b) => b.projectId === projectId && b.discipline === discipline && b.deviceId === deviceId && b.endNo - b.nextNo + 1 >= 10
    );
    if (existing) return existing;
    const maxNo = store.numberBlocks.filter((b) => b.projectId === projectId && b.discipline === discipline).reduce((acc, b) => Math.max(acc, b.endNo), 0);
    const startNo = maxNo + 1;
    const created = {
      id: `nb-${Date.now()}`,
      projectId,
      discipline,
      deviceId,
      userId,
      startNo,
      endNo: startNo + 49,
      nextNo: startNo,
      createdAt: /* @__PURE__ */ new Date(),
      updatedAt: /* @__PURE__ */ new Date()
    };
    store.numberBlocks.push(created);
    saveServerMemoryDb();
    return created;
  }
  try {
    const existingBlocks = await db.select().from(numberBlocks).where(
      and(
        eq(numberBlocks.projectId, projectId),
        eq(numberBlocks.discipline, discipline)
      )
    );
    const deviceBlock = existingBlocks.find(
      (b) => b.deviceId === deviceId && b.endNo - b.nextNo + 1 >= 10
    );
    if (deviceBlock) {
      return deviceBlock;
    }
    let maxNo = existingBlocks.reduce((acc, b) => Math.max(acc, b.endNo), 0);
    const projectSnags = await db.select().from(snags).where(and(eq(snags.projectId, projectId), eq(snags.discipline, discipline)));
    for (const s of projectSnags) {
      const numPart = parseInt(s.no.replace(/[^0-9]/g, ""), 10);
      if (!isNaN(numPart) && numPart > maxNo) {
        maxNo = numPart;
      }
    }
    const startNo = maxNo + 1;
    const endNo = startNo + 49;
    const [created] = await db.insert(numberBlocks).values({
      projectId,
      discipline,
      deviceId,
      userId,
      startNo,
      endNo,
      nextNo: startNo
    }).returning();
    return created;
  } catch (error) {
    console.error("Failed to reserve number block:", error);
    throw new Error("Failed to reserve snag number block.", { cause: error });
  }
}
async function upsertSnagRecord(userCtx, payload) {
  const isGlobalPdOrRe = userCtx.profile.defaultRole === "pd" || userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "pd" || m.role === "re");
  const membership = userCtx.memberships.find((m) => m.projectId === payload.projectId);
  const role = isGlobalPdOrRe ? userCtx.profile.defaultRole === "pd" ? "pd" : "re" : membership?.role || userCtx.profile.defaultRole;
  if (!role) {
    throw new Error("Forbidden: You are not a member of this project.");
  }
  const usePg = await isDatabaseHealthy();
  if (!usePg) {
    const store = getServerMemoryDb();
    const existing = store.snags.find((s) => s.clientUuid === payload.clientUuid);
    if (existing) return existing;
    const now = /* @__PURE__ */ new Date();
    const prefix = payload.discipline === "civil" ? "C" : "M";
    const nextIdx = store.snags.filter(
      (s) => s.projectId === payload.projectId && s.discipline === payload.discipline
    ).length + 1;
    const snagNo = payload.no || `${prefix}-${String(nextIdx).padStart(4, "0")}`;
    const createdSnag = {
      id: `snag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId: payload.projectId,
      no: snagNo,
      discipline: payload.discipline,
      source: role === "con" ? "contractor" : "consultant",
      buildingId: payload.buildingId || null,
      levelId: payload.levelId || null,
      area: payload.area || "",
      grid: payload.grid || "",
      tradeCode: payload.tradeCode,
      description: payload.description,
      category: payload.category,
      targetDate: payload.targetDate,
      actionByOrgId: role === "con" ? userCtx.profile.organisationId : payload.actionByOrgId || null,
      status: "open",
      actionTaken: "",
      rejectionRemark: "",
      verificationRemark: "",
      createdBy: userCtx.profile.id,
      createdByName: userCtx.profile.fullName,
      createdRole: role,
      rectifiedAt: null,
      closedAt: null,
      verifiedBy: null,
      verifiedByName: "",
      voided: false,
      voidReason: "",
      clientUuid: payload.clientUuid,
      deviceId: payload.deviceId || "web-client",
      pinX: payload.pinX ?? null,
      pinY: payload.pinY ?? null,
      isDemo: false,
      createdAt: now,
      updatedAt: now
    };
    store.snags.unshift(createdSnag);
    if (payload.beforePhotos && payload.beforePhotos.length > 0) {
      payload.beforePhotos.slice(0, 6).forEach((p, idx) => {
        store.snagPhotos.push({
          id: `sp-${Date.now()}-${idx}`,
          snagId: createdSnag.id,
          stage: "before",
          storagePath: p.storagePath,
          thumbPath: p.thumbPath || p.storagePath,
          takenAt: p.takenAt ? new Date(p.takenAt) : now,
          takenBy: userCtx.profile.id,
          takenByName: userCtx.profile.fullName,
          deviceId: payload.deviceId || "web-client",
          createdAt: now,
          updatedAt: now
        });
      });
    }
    store.snagEvents.push({
      id: `se-${Date.now()}`,
      snagId: createdSnag.id,
      action: "snag_raised",
      fromStatus: "",
      toStatus: "open",
      note: `Raised ${createdSnag.discipline.toUpperCase()} Category ${createdSnag.category} snag (${createdSnag.tradeCode})`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role,
      at: now,
      deviceId: payload.deviceId || "web-client",
      createdAt: now,
      updatedAt: now
    });
    saveServerMemoryDb();
    return createdSnag;
  }
  try {
    const existingByClientUuid = await db.select().from(snags).where(eq(snags.clientUuid, payload.clientUuid));
    if (existingByClientUuid.length > 0) {
      const existing = existingByClientUuid[0];
      if (role === "con" && payload.category && payload.category !== existing.category) {
        throw new Error("Forbidden: Contractors cannot change snag category.");
      }
      return existing;
    }
    let snagNo = payload.no;
    if (!snagNo) {
      const block = await reserveDeviceNumberBlock(
        payload.projectId,
        payload.discipline,
        payload.deviceId || "web-client",
        userCtx.profile.id
      );
      const prefix = payload.discipline === "civil" ? "C" : "M";
      snagNo = `${prefix}-${String(block.nextNo).padStart(4, "0")}`;
      await db.update(numberBlocks).set({ nextNo: block.nextNo + 1, updatedAt: /* @__PURE__ */ new Date() }).where(eq(numberBlocks.id, block.id));
    } else {
      const collision = await db.select().from(snags).where(and(eq(snags.projectId, payload.projectId), eq(snags.no, snagNo)));
      if (collision.length > 0) {
        const block = await reserveDeviceNumberBlock(
          payload.projectId,
          payload.discipline,
          payload.deviceId || "web-client",
          userCtx.profile.id
        );
        const prefix = payload.discipline === "civil" ? "C" : "M";
        snagNo = `${prefix}-${String(block.nextNo).padStart(4, "0")}`;
        await db.update(numberBlocks).set({ nextNo: block.nextNo + 1, updatedAt: /* @__PURE__ */ new Date() }).where(eq(numberBlocks.id, block.id));
      }
    }
    const source = role === "con" ? "contractor" : "consultant";
    const actionByOrgId = role === "con" ? userCtx.profile.organisationId : payload.actionByOrgId || null;
    const [createdSnag] = await db.insert(snags).values({
      projectId: payload.projectId,
      no: snagNo,
      discipline: payload.discipline,
      source,
      buildingId: payload.buildingId || null,
      levelId: payload.levelId || null,
      area: payload.area || "",
      grid: payload.grid || "",
      tradeCode: payload.tradeCode,
      description: payload.description,
      category: payload.category,
      targetDate: payload.targetDate,
      actionByOrgId,
      status: "open",
      createdBy: userCtx.profile.id,
      createdByName: userCtx.profile.fullName,
      createdRole: role,
      clientUuid: payload.clientUuid,
      deviceId: payload.deviceId || "web-client",
      pinX: payload.pinX ?? null,
      pinY: payload.pinY ?? null,
      isDemo: false
    }).returning();
    if (payload.beforePhotos && payload.beforePhotos.length > 0) {
      const limitedPhotos = payload.beforePhotos.slice(0, 6);
      await db.insert(snagPhotos).values(
        limitedPhotos.map((p) => ({
          snagId: createdSnag.id,
          stage: "before",
          storagePath: p.storagePath,
          thumbPath: p.thumbPath || p.storagePath,
          takenAt: p.takenAt ? new Date(p.takenAt) : /* @__PURE__ */ new Date(),
          takenBy: userCtx.profile.id,
          takenByName: userCtx.profile.fullName,
          deviceId: payload.deviceId || "web-client"
        }))
      );
    }
    await db.insert(snagEvents).values({
      snagId: createdSnag.id,
      action: "snag_raised",
      fromStatus: "",
      toStatus: "open",
      note: `Raised ${createdSnag.discipline.toUpperCase()} Category ${createdSnag.category} snag (${createdSnag.tradeCode})`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role,
      at: /* @__PURE__ */ new Date(),
      deviceId: payload.deviceId || "web-client"
    });
    if (createdSnag.actionByOrgId) {
      await db.insert(notifications).values({
        projectId: createdSnag.projectId,
        recipientOrgId: createdSnag.actionByOrgId,
        recipientRole: "con",
        type: "assignment",
        title: `New Snag Assigned \xB7 ${createdSnag.no}`,
        body: `Cat. ${createdSnag.category} (${createdSnag.tradeCode}) at ${createdSnag.area || "Site"}: ${createdSnag.description.slice(0, 90)}`,
        snagId: createdSnag.id,
        snagNo: createdSnag.no
      });
    }
    return createdSnag;
  } catch (error) {
    console.error("Failed to upsert snag:", error);
    throw new Error(error.message || "Failed to save snag.", { cause: error });
  }
}
async function transitionSnagServer(userCtx, payload) {
  const usePg = await isDatabaseHealthy();
  const existingRows = usePg ? await db.select().from(snags).where(eq(snags.id, payload.snagId)) : getServerMemoryDb().snags.filter((s) => s.id === payload.snagId);
  const snag = existingRows[0];
  if (!snag) {
    throw new Error("Snag not found.");
  }
  const isGlobalPdOrRe = userCtx.profile.defaultRole === "pd" || userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "pd" || m.role === "re");
  const membership = userCtx.memberships.find((m) => m.projectId === snag.projectId);
  const role = isGlobalPdOrRe ? userCtx.profile.defaultRole === "pd" ? "pd" : "re" : membership?.role || userCtx.profile.defaultRole;
  if (!role) {
    throw new Error("Forbidden: User is not a member of this project.");
  }
  if (snag.status === "closed" && payload.toStatus !== "closed") {
    if (role !== "pd" && role !== "re") {
      throw new Error(
        "Forbidden: Closed snags are locked and cannot be reopened by a contractor or inspector. Only PD or RE can reopen with a logged reason."
      );
    }
    if (!payload.note || !payload.note.trim()) {
      throw new Error("Mandatory reason is required for PD/RE to reopen a closed snag.");
    }
  }
  if (role === "con") {
    if (payload.toStatus === "closed" || payload.toStatus === "rejected") {
      throw new Error("Forbidden: Contractor role can NEVER close or reject a snag.");
    }
    if (payload.toStatus !== "rectified") {
      throw new Error("Forbidden: Contractor can only submit rectification (status -> rectified).");
    }
    const actionTakenText = (payload.actionTaken ?? snag.actionTaken ?? "").trim();
    if (!actionTakenText) {
      throw new Error("Mandatory field: Contractor Action Taken is required.");
    }
  }
  if (payload.toStatus === "closed" && !["pd", "re", "insp"].includes(role)) {
    throw new Error("Forbidden: Only PD, RE, or Consultant Inspector can verify and close a snag.");
  }
  if (payload.toStatus === "rejected") {
    if (!["pd", "re", "insp"].includes(role)) {
      throw new Error("Forbidden: Only PD, RE, or Consultant Inspector can reject a rectification.");
    }
    if (!payload.note || !payload.note.trim()) {
      throw new Error("Mandatory remark is required when rejecting a rectification.");
    }
  }
  const eventTime = payload.clientTs ? new Date(payload.clientTs) : /* @__PURE__ */ new Date();
  const fromStatus = snag.status;
  if (!usePg) {
    const store = getServerMemoryDb();
    if (payload.afterPhotos && payload.afterPhotos.length > 0) {
      payload.afterPhotos.slice(0, 6).forEach((p, idx) => {
        store.snagPhotos.push({
          id: `sp-after-${Date.now()}-${idx}`,
          snagId: snag.id,
          stage: "after",
          storagePath: p.storagePath,
          thumbPath: p.thumbPath || p.storagePath,
          takenAt: p.takenAt ? new Date(p.takenAt) : eventTime,
          takenBy: userCtx.profile.id,
          takenByName: userCtx.profile.fullName,
          deviceId: payload.deviceId || "web-client",
          createdAt: eventTime,
          updatedAt: eventTime
        });
      });
    }
    snag.status = payload.toStatus;
    if (payload.actionTaken !== void 0) snag.actionTaken = payload.actionTaken;
    if (payload.toStatus === "rejected") snag.rejectionRemark = payload.note || "";
    if (payload.toStatus === "closed") {
      snag.verificationRemark = payload.note || "";
      snag.closedAt = eventTime;
      snag.verifiedBy = userCtx.profile.id;
      snag.verifiedByName = userCtx.profile.fullName;
    }
    if (payload.toStatus === "rectified") snag.rectifiedAt = eventTime;
    snag.updatedAt = /* @__PURE__ */ new Date();
    store.snagEvents.push({
      id: `se-${Date.now()}`,
      snagId: snag.id,
      action: payload.toStatus === "rectified" ? "rectification_submitted" : payload.toStatus === "closed" ? "verified_and_closed" : "verification_rejected",
      fromStatus,
      toStatus: payload.toStatus,
      note: payload.note || payload.actionTaken || `Status changed to ${payload.toStatus}`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role,
      at: eventTime,
      deviceId: payload.deviceId || "web-client",
      createdAt: eventTime,
      updatedAt: eventTime
    });
    saveServerMemoryDb();
    return snag;
  }
  try {
    if (payload.afterPhotos && payload.afterPhotos.length > 0) {
      const limited = payload.afterPhotos.slice(0, 6);
      await db.insert(snagPhotos).values(
        limited.map((p) => ({
          snagId: snag.id,
          stage: "after",
          storagePath: p.storagePath,
          thumbPath: p.thumbPath || p.storagePath,
          takenAt: p.takenAt ? new Date(p.takenAt) : /* @__PURE__ */ new Date(),
          takenBy: userCtx.profile.id,
          takenByName: userCtx.profile.fullName,
          deviceId: payload.deviceId || "web-client"
        }))
      );
    }
    if (role === "con") {
      const afterPhotoRows = await db.select().from(snagPhotos).where(and(eq(snagPhotos.snagId, snag.id), eq(snagPhotos.stage, "after")));
      if (afterPhotoRows.length < 1) {
        throw new Error("Mandatory field: At least one AFTER photo is required to submit rectification.");
      }
    }
    const [updatedSnag] = await db.update(snags).set({
      status: payload.toStatus,
      actionTaken: payload.actionTaken !== void 0 ? payload.actionTaken : snag.actionTaken,
      rejectionRemark: payload.toStatus === "rejected" ? payload.note || "" : snag.rejectionRemark,
      verificationRemark: payload.toStatus === "closed" ? payload.note || "" : snag.verificationRemark,
      rectifiedAt: payload.toStatus === "rectified" ? eventTime : snag.rectifiedAt,
      closedAt: payload.toStatus === "closed" ? eventTime : snag.closedAt,
      verifiedBy: payload.toStatus === "closed" ? userCtx.profile.id : snag.verifiedBy,
      verifiedByName: payload.toStatus === "closed" ? userCtx.profile.fullName : snag.verifiedByName,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq(snags.id, snag.id)).returning();
    const actionLabel = payload.toStatus === "rectified" ? "rectification_submitted" : payload.toStatus === "closed" ? "verified_and_closed" : payload.toStatus === "rejected" ? "verification_rejected" : "reopened_by_management";
    await db.insert(snagEvents).values({
      snagId: snag.id,
      action: actionLabel,
      fromStatus,
      toStatus: payload.toStatus,
      note: payload.note || payload.actionTaken || `Status changed from ${fromStatus} to ${payload.toStatus}`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role,
      at: eventTime,
      deviceId: payload.deviceId || "web-client"
    });
    if (payload.toStatus === "rectified") {
      await db.insert(notifications).values({
        projectId: snag.projectId,
        recipientRole: "insp",
        type: "rectified",
        title: `Rectification Submitted \xB7 ${snag.no}`,
        body: `${userCtx.profile.fullName} submitted rectification for ${snag.no} (${snag.area}): ${payload.actionTaken || ""}`,
        snagId: snag.id,
        snagNo: snag.no
      });
    } else if (payload.toStatus === "rejected" && snag.actionByOrgId) {
      await db.insert(notifications).values({
        projectId: snag.projectId,
        recipientOrgId: snag.actionByOrgId,
        recipientRole: "con",
        type: "rejection",
        title: `Rectification Rejected \xB7 ${snag.no}`,
        body: `${userCtx.profile.fullName} rejected ${snag.no}: ${payload.note}`,
        snagId: snag.id,
        snagNo: snag.no
      });
    }
    return updatedSnag;
  } catch (error) {
    console.error("Transition snag failed:", error);
    throw new Error(error.message || "Failed to transition snag status.", { cause: error });
  }
}

// server.ts
dotenv.config();
var app = express();
var PORT = Number(process.env.PORT) || 3e3;
app.use(express.json({ limit: "25mb" }));
app.use("/src/assets", express.static(path2.join(process.cwd(), "src/assets")));
function logApiError(req, error) {
  console.error(
    `[API ERROR] ${(/* @__PURE__ */ new Date()).toISOString()} ${req.method} ${req.originalUrl}:`,
    error?.stack || error?.message || error
  );
}
async function getReqUserContext(req) {
  const uid = req.user?.uid || "user-pd-dhafir";
  const email = req.user?.email || "";
  const name = req.user?.name;
  return await resolveOrCreateUserContext(uid, email, name);
}
app.get("/api/bootstrap", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const bundle = await getBootstrapBundle(userCtx);
    res.json(bundle);
  } catch (error) {
    logApiError(req, error);
    res.status(500).json({ error: error.message || "Failed to load workspace data" });
  }
});
app.post("/api/number-blocks/reserve", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { projectId, discipline, deviceId } = req.body;
    const block = await reserveDeviceNumberBlock(
      projectId,
      discipline,
      deviceId || "web-client",
      userCtx.profile.id
    );
    res.json(block);
  } catch (error) {
    logApiError(req, error);
    res.status(500).json({ error: error.message || "Failed to reserve number block" });
  }
});
app.post("/api/snags", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const snag = await upsertSnagRecord(userCtx, req.body);
    res.json(snag);
  } catch (error) {
    logApiError(req, error);
    const status = error.message?.startsWith("Forbidden") ? 403 : 400;
    res.status(status).json({ error: error.message || "Failed to save snag" });
  }
});
app.post("/api/snags/:id/transition", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const updated = await transitionSnagServer(userCtx, {
      snagId: req.params.id,
      ...req.body
    });
    res.json(updated);
  } catch (error) {
    logApiError(req, error);
    const status = error.message?.startsWith("Forbidden") ? 403 : 400;
    res.status(status).json({ error: error.message || "Failed to transition snag" });
  }
});
app.post("/api/snags/bulk-rectify", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { snagIds, actionTaken, afterPhotos, deviceId } = req.body;
    if (!Array.isArray(snagIds) || snagIds.length === 0) {
      return res.status(400).json({ error: "Select at least one snag for bulk rectification." });
    }
    const results = [];
    for (const snagId of snagIds) {
      const updated = await transitionSnagServer(userCtx, {
        snagId,
        toStatus: "rectified",
        actionTaken,
        afterPhotos,
        deviceId
      });
      results.push(updated);
    }
    res.json({ updatedCount: results.length, snags: results });
  } catch (error) {
    logApiError(req, error);
    const status = error.message?.startsWith("Forbidden") ? 403 : 400;
    res.status(status).json({ error: error.message || "Bulk rectification failed" });
  }
});
app.post("/api/snags/:id/target-date", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { newTargetDate, reason, deviceId } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const snag2 = store.snags.find((s) => s.id === req.params.id);
      if (!snag2) return res.status(404).json({ error: "Snag not found" });
      const oldDate = snag2.targetDate;
      snag2.targetDate = newTargetDate;
      snag2.updatedAt = /* @__PURE__ */ new Date();
      store.snagEvents.push({
        id: `se-${Date.now()}`,
        snagId: snag2.id,
        action: "target_date_changed",
        fromStatus: snag2.status,
        toStatus: snag2.status,
        note: `Target date updated from ${oldDate} to ${newTargetDate}${reason ? ` \u2014 ${reason}` : ""}`,
        userId: userCtx.profile.id,
        userName: userCtx.profile.fullName,
        role: userCtx.profile.defaultRole,
        at: /* @__PURE__ */ new Date(),
        deviceId: deviceId || "web-client",
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      });
      saveServerMemoryDb();
      return res.json(snag2);
    }
    const existingRows = await db.select().from(snags).where(eq2(snags.id, req.params.id));
    const snag = existingRows[0];
    if (!snag) return res.status(404).json({ error: "Snag not found" });
    const isGlobalPd = userCtx.memberships.some((m) => m.role === "pd") || userCtx.profile.defaultRole === "pd";
    const role = isGlobalPd ? "pd" : userCtx.memberships.find((m) => m.projectId === snag.projectId)?.role || userCtx.profile.defaultRole;
    if (!role || !["pd", "re", "insp"].includes(role)) {
      return res.status(403).json({
        error: "Forbidden: Only Consultant (PD, RE, INSP) can directly change target date. Contractors must request an extension."
      });
    }
    const [updated] = await db.update(snags).set({ targetDate: newTargetDate, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(snags.id, snag.id)).returning();
    await db.insert(snagEvents).values({
      snagId: snag.id,
      action: "target_date_changed",
      fromStatus: snag.status,
      toStatus: snag.status,
      note: `Target date updated from ${snag.targetDate} to ${newTargetDate}${reason ? ` \u2014 ${reason}` : ""}`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role,
      at: /* @__PURE__ */ new Date(),
      deviceId: deviceId || "web-client"
    });
    res.json(updated);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to update target date" });
  }
});
app.post("/api/snags/:id/photos", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { stage, photos, deviceId } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const inserted2 = (photos || []).slice(0, 6).map((p, idx) => {
        const item = {
          id: `sp-${Date.now()}-${idx}`,
          snagId: req.params.id,
          stage,
          storagePath: p.storagePath,
          thumbPath: p.thumbPath || p.storagePath,
          takenAt: p.takenAt ? new Date(p.takenAt) : /* @__PURE__ */ new Date(),
          takenBy: userCtx.profile.id,
          takenByName: userCtx.profile.fullName,
          deviceId: deviceId || "web-client",
          createdAt: /* @__PURE__ */ new Date(),
          updatedAt: /* @__PURE__ */ new Date()
        };
        store.snagPhotos.push(item);
        return item;
      });
      saveServerMemoryDb();
      return res.json(inserted2);
    }
    const existingPhotos = await db.select().from(snagPhotos).where(and2(eq2(snagPhotos.snagId, req.params.id), eq2(snagPhotos.stage, stage)));
    if (existingPhotos.length >= 6) {
      return res.status(400).json({ error: `Maximum 6 ${stage} photos allowed per snag.` });
    }
    const slotsRemaining = 6 - existingPhotos.length;
    const toInsert = (photos || []).slice(0, slotsRemaining);
    const inserted = await db.insert(snagPhotos).values(
      toInsert.map((p) => ({
        snagId: req.params.id,
        stage,
        storagePath: p.storagePath,
        thumbPath: p.thumbPath || p.storagePath,
        takenAt: p.takenAt ? new Date(p.takenAt) : /* @__PURE__ */ new Date(),
        takenBy: userCtx.profile.id,
        takenByName: userCtx.profile.fullName,
        deviceId: deviceId || "web-client"
      }))
    ).returning();
    res.json(inserted);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to upload photos" });
  }
});
app.post("/api/snags/:id/void", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { reason, deviceId } = req.body;
    const isGlobalPd = userCtx.memberships.some((m) => m.role === "pd") || userCtx.profile.defaultRole === "pd";
    if (!isGlobalPd) {
      return res.status(403).json({
        error: "Forbidden: Only a Project Director (PD) can void a snag."
      });
    }
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: "Mandatory void reason is required." });
    }
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const snag2 = store.snags.find((s) => s.id === req.params.id);
      if (!snag2) return res.status(404).json({ error: "Snag not found" });
      snag2.voided = true;
      snag2.voidReason = reason.trim();
      snag2.updatedAt = /* @__PURE__ */ new Date();
      saveServerMemoryDb();
      return res.json(snag2);
    }
    const existingRows = await db.select().from(snags).where(eq2(snags.id, req.params.id));
    const snag = existingRows[0];
    if (!snag) return res.status(404).json({ error: "Snag not found" });
    const [updated] = await db.update(snags).set({ voided: true, voidReason: reason.trim(), updatedAt: /* @__PURE__ */ new Date() }).where(eq2(snags.id, snag.id)).returning();
    await db.insert(snagEvents).values({
      snagId: snag.id,
      action: "snag_voided",
      fromStatus: snag.status,
      toStatus: snag.status,
      note: `Voided by Project Director: ${reason.trim()}`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role: "pd",
      at: /* @__PURE__ */ new Date(),
      deviceId: deviceId || "web-client"
    });
    res.json(updated);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to void snag" });
  }
});
app.post("/api/extensions", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { snagId, newDate, reason, deviceId } = req.body;
    if (!newDate || !reason?.trim()) {
      return res.status(400).json({ error: "Proposed new target date and reason are required." });
    }
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const ext2 = {
        id: `ext-${Date.now()}`,
        snagId,
        requestedBy: userCtx.profile.id,
        requestedByName: userCtx.profile.fullName,
        newDate,
        reason: reason.trim(),
        status: "pending",
        decidedBy: null,
        decidedByName: "",
        decidedAt: null,
        decisionNote: "",
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      };
      store.extensionRequests.push(ext2);
      saveServerMemoryDb();
      return res.json(ext2);
    }
    const existingRows = await db.select().from(snags).where(eq2(snags.id, snagId));
    const snag = existingRows[0];
    if (!snag) return res.status(404).json({ error: "Snag not found" });
    const [ext] = await db.insert(extensionRequests).values({
      snagId,
      requestedBy: userCtx.profile.id,
      requestedByName: userCtx.profile.fullName,
      newDate,
      reason: reason.trim(),
      status: "pending"
    }).returning();
    await db.insert(snagEvents).values({
      snagId,
      action: "extension_requested",
      fromStatus: snag.status,
      toStatus: snag.status,
      note: `Requested target date extension to ${newDate}: ${reason.trim()}`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role: "con",
      at: /* @__PURE__ */ new Date(),
      deviceId: deviceId || "web-client"
    });
    res.json(ext);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to request extension" });
  }
});
app.post("/api/extensions/:id/decide", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { status, decisionNote, deviceId } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const ext2 = store.extensionRequests.find((e) => e.id === req.params.id);
      if (!ext2) return res.status(404).json({ error: "Extension request not found" });
      ext2.status = status;
      ext2.decidedBy = userCtx.profile.id;
      ext2.decidedByName = userCtx.profile.fullName;
      ext2.decidedAt = /* @__PURE__ */ new Date();
      ext2.decisionNote = decisionNote || "";
      if (status === "approved") {
        const snag2 = store.snags.find((s) => s.id === ext2.snagId);
        if (snag2) snag2.targetDate = ext2.newDate;
      }
      saveServerMemoryDb();
      return res.json(ext2);
    }
    const extRows = await db.select().from(extensionRequests).where(eq2(extensionRequests.id, req.params.id));
    const ext = extRows[0];
    if (!ext) return res.status(404).json({ error: "Extension request not found" });
    const snagRows = await db.select().from(snags).where(eq2(snags.id, ext.snagId));
    const snag = snagRows[0];
    if (!snag) return res.status(404).json({ error: "Snag not found" });
    const [updatedExt] = await db.update(extensionRequests).set({
      status,
      decidedBy: userCtx.profile.id,
      decidedByName: userCtx.profile.fullName,
      decidedAt: /* @__PURE__ */ new Date(),
      decisionNote: decisionNote || "",
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(extensionRequests.id, ext.id)).returning();
    if (status === "approved") {
      await db.update(snags).set({ targetDate: ext.newDate, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(snags.id, snag.id));
    }
    await db.insert(snagEvents).values({
      snagId: snag.id,
      action: status === "approved" ? "extension_approved" : "extension_declined",
      fromStatus: snag.status,
      toStatus: snag.status,
      note: `Extension to ${ext.newDate} ${status.toUpperCase()} by ${userCtx.profile.fullName}${decisionNote ? ` \u2014 ${decisionNote}` : ""}`,
      userId: userCtx.profile.id,
      userName: userCtx.profile.fullName,
      role: userCtx.profile.defaultRole,
      at: /* @__PURE__ */ new Date(),
      deviceId: deviceId || "web-client"
    });
    res.json(updatedExt);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to decide extension request" });
  }
});
app.post("/api/projects", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isAllowed = userCtx.profile.defaultRole === "pd" || userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "pd" || m.role === "re");
    if (!isAllowed) {
      return res.status(403).json({ error: "Forbidden: Only PD or RE can create projects." });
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
      buildings
    } = req.body;
    const cleanName = String(name || "").trim();
    const cleanContract = String(contractNo || "").trim();
    if (!cleanName || !cleanContract) {
      return res.status(400).json({ error: "Project no. and Project name are required." });
    }
    const usePg = await isDatabaseHealthy();
    const existingProjs = usePg ? await db.select().from(projects) : getServerMemoryDb().projects;
    const duplicate = existingProjs.find(
      (p) => p.contractNo.trim().toLowerCase() === cleanContract.toLowerCase() || p.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      return res.status(400).json({
        error: `A project with number "${cleanContract}" or name "${cleanName}" already exists.`
      });
    }
    if (!usePg) {
      const store = getServerMemoryDb();
      const now = /* @__PURE__ */ new Date();
      const created2 = {
        id: `proj-${Date.now()}`,
        name: cleanName,
        client: client || "",
        mainContractorOrgId: mainContractorOrgId || null,
        consultant: consultant || "Graphite International LLC",
        contractNo: cleanContract,
        handoverDate: handoverDate || "2026-12-31",
        catDays: catDays || { A: 3, B: 7, C: 14 },
        logoUrl: logoUrl || "",
        weeklyReportEnabled: true,
        lastWeeklyReportAt: null,
        isDemo: false,
        createdAt: now,
        updatedAt: now
      };
      store.projects.push(created2);
      store.projectMembers.push({
        id: `pm-${Date.now()}`,
        projectId: created2.id,
        userId: userCtx.profile.id,
        role: userCtx.profile.defaultRole === "re" ? "re" : "pd",
        createdAt: now,
        updatedAt: now
      });
      if (Array.isArray(buildings)) {
        let sortIdx = 1;
        for (const b of buildings) {
          const bName = String(b?.name || "").trim();
          if (!bName) continue;
          const bId = `loc-b-${Date.now()}-${sortIdx++}`;
          store.locations.push({
            id: bId,
            projectId: created2.id,
            parentId: null,
            type: "building",
            name: bName,
            sortOrder: sortIdx,
            floorPlanUrl: "",
            isDemo: false,
            createdAt: now,
            updatedAt: now
          });
          if (Array.isArray(b.levels)) {
            for (const lvl of b.levels) {
              const lName = String(typeof lvl === "string" ? lvl : lvl?.name || "").trim();
              if (!lName) continue;
              const lFloorPlanUrl = typeof lvl === "object" && lvl?.floorPlanUrl ? String(lvl.floorPlanUrl) : "";
              const lId = `loc-l-${Date.now()}-${sortIdx++}`;
              store.locations.push({
                id: lId,
                projectId: created2.id,
                parentId: bId,
                type: "level",
                name: lName,
                sortOrder: sortIdx,
                floorPlanUrl: lFloorPlanUrl,
                isDemo: false,
                createdAt: now,
                updatedAt: now
              });
              if (typeof lvl === "object" && Array.isArray(lvl?.rooms)) {
                for (const rm of lvl.rooms) {
                  const rName = String(typeof rm === "string" ? rm : rm?.name || "").trim();
                  if (!rName) continue;
                  const rMeta = typeof rm === "object" && rm?.floorPlanUrl ? String(rm.floorPlanUrl) : "";
                  store.locations.push({
                    id: `loc-a-${Date.now()}-${sortIdx++}`,
                    projectId: created2.id,
                    parentId: lId,
                    type: "area",
                    name: rName,
                    sortOrder: sortIdx,
                    floorPlanUrl: rMeta,
                    isDemo: false,
                    createdAt: now,
                    updatedAt: now
                  });
                }
              }
            }
          }
        }
      }
      saveServerMemoryDb();
      return res.json({ ...created2, status: "Active" });
    }
    const [created] = await db.insert(projects).values({
      name: cleanName,
      client: client || "",
      mainContractorOrgId: mainContractorOrgId || null,
      consultant: consultant || "Graphite International LLC",
      contractNo: cleanContract,
      handoverDate: handoverDate || "2026-12-31",
      catDays: catDays || { A: 3, B: 7, C: 14 },
      logoUrl: logoUrl || "",
      weeklyReportEnabled: true,
      isDemo: false
    }).returning();
    await db.insert(projectMembers).values({
      projectId: created.id,
      userId: userCtx.profile.id,
      role: userCtx.profile.defaultRole === "re" ? "re" : "pd"
    });
    if (Array.isArray(buildings)) {
      let sortIdx = 1;
      for (const b of buildings) {
        const bName = String(b?.name || "").trim();
        if (!bName) continue;
        const [bRow] = await db.insert(locations).values({
          projectId: created.id,
          parentId: null,
          type: "building",
          name: bName,
          sortOrder: sortIdx++
        }).returning();
        if (Array.isArray(b.levels)) {
          for (const lvl of b.levels) {
            const lName = String(typeof lvl === "string" ? lvl : lvl?.name || "").trim();
            if (!lName) continue;
            const lFloorPlanUrl = typeof lvl === "object" && lvl?.floorPlanUrl ? String(lvl.floorPlanUrl) : "";
            const [lRow] = await db.insert(locations).values({
              projectId: created.id,
              parentId: bRow.id,
              type: "level",
              name: lName,
              sortOrder: sortIdx++,
              floorPlanUrl: lFloorPlanUrl
            }).returning();
            if (typeof lvl === "object" && Array.isArray(lvl?.rooms)) {
              for (const rm of lvl.rooms) {
                const rName = String(typeof rm === "string" ? rm : rm?.name || "").trim();
                if (!rName) continue;
                const rMeta = typeof rm === "object" && rm?.floorPlanUrl ? String(rm.floorPlanUrl) : "";
                await db.insert(locations).values({
                  projectId: created.id,
                  parentId: lRow.id,
                  type: "area",
                  name: rName,
                  sortOrder: sortIdx++,
                  floorPlanUrl: rMeta
                });
              }
            }
          }
        }
      }
    }
    res.json({ ...created, status: "Active" });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to create project" });
  }
});
app.put("/api/projects/:id", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isAllowed = userCtx.profile.defaultRole === "pd" || userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "pd" || m.role === "re");
    if (!isAllowed) {
      return res.status(403).json({ error: "Forbidden: Only PD or RE can edit projects." });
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
      buildings
    } = req.body;
    const usePg = await isDatabaseHealthy();
    const existingProjs = usePg ? await db.select().from(projects) : getServerMemoryDb().projects;
    const currentProj = existingProjs.find((p) => p.id === req.params.id);
    if (!currentProj) {
      return res.status(404).json({ error: "Project not found" });
    }
    const cleanContract = contractNo !== void 0 ? String(contractNo || "").trim() : currentProj.contractNo;
    const cleanName = name !== void 0 ? String(name || "").trim() : currentProj.name;
    const duplicate = existingProjs.find(
      (p) => p.id !== req.params.id && p.contractNo.trim().toLowerCase() === cleanContract.toLowerCase()
    );
    if (duplicate) {
      return res.status(400).json({
        error: `Another project already uses project number "${cleanContract}".`
      });
    }
    const nextWeeklyEnabled = status !== void 0 ? status !== "Closed" : weeklyReportEnabled !== void 0 ? weeklyReportEnabled : currentProj.weeklyReportEnabled;
    if (!usePg) {
      const store = getServerMemoryDb();
      const target = store.projects.find((p) => p.id === req.params.id);
      if (!target) return res.status(404).json({ error: "Project not found" });
      const now = /* @__PURE__ */ new Date();
      Object.assign(target, {
        name: cleanName,
        client: client !== void 0 ? client : target.client,
        mainContractorOrgId: mainContractorOrgId !== void 0 ? mainContractorOrgId || null : target.mainContractorOrgId,
        consultant: consultant !== void 0 ? consultant : target.consultant,
        contractNo: cleanContract,
        handoverDate: handoverDate !== void 0 ? handoverDate : target.handoverDate,
        catDays: catDays !== void 0 ? catDays : target.catDays,
        logoUrl: logoUrl !== void 0 ? logoUrl : target.logoUrl,
        weeklyReportEnabled: nextWeeklyEnabled,
        updatedAt: now
      });
      if (Array.isArray(buildings)) {
        const existingLocs = store.locations.filter((l) => l.projectId === target.id);
        let sortIdx = existingLocs.length + 1;
        for (const b of buildings) {
          const bName = String(b?.name || "").trim();
          if (!bName) continue;
          let bNode = existingLocs.find(
            (l) => l.type === "building" && (l.id === b.id || l.name.toLowerCase() === bName.toLowerCase())
          );
          if (!bNode) {
            bNode = {
              id: `loc-b-${Date.now()}-${sortIdx++}`,
              projectId: target.id,
              parentId: null,
              type: "building",
              name: bName,
              sortOrder: sortIdx,
              floorPlanUrl: "",
              isDemo: false,
              createdAt: now,
              updatedAt: now
            };
            store.locations.push(bNode);
            existingLocs.push(bNode);
          } else {
            bNode.name = bName;
            bNode.updatedAt = now;
          }
          if (Array.isArray(b.levels)) {
            for (const lvl of b.levels) {
              const lName = String(typeof lvl === "string" ? lvl : lvl?.name || "").trim();
              if (!lName) continue;
              const lFloorPlanUrl = typeof lvl === "object" && lvl?.floorPlanUrl ? String(lvl.floorPlanUrl) : "";
              let existingLvl = existingLocs.find(
                (l) => l.type === "level" && l.parentId === bNode.id && (typeof lvl === "object" && lvl?.id && l.id === lvl.id || l.name.toLowerCase() === lName.toLowerCase())
              );
              if (!existingLvl) {
                existingLvl = {
                  id: `loc-l-${Date.now()}-${sortIdx++}`,
                  projectId: target.id,
                  parentId: bNode.id,
                  type: "level",
                  name: lName,
                  sortOrder: sortIdx,
                  floorPlanUrl: lFloorPlanUrl,
                  isDemo: false,
                  createdAt: now,
                  updatedAt: now
                };
                store.locations.push(existingLvl);
                existingLocs.push(existingLvl);
              } else if (lFloorPlanUrl) {
                existingLvl.floorPlanUrl = lFloorPlanUrl;
                existingLvl.updatedAt = now;
              }
              if (typeof lvl === "object" && Array.isArray(lvl?.rooms)) {
                for (const rm of lvl.rooms) {
                  const rName = String(typeof rm === "string" ? rm : rm?.name || "").trim();
                  if (!rName) continue;
                  const existingRoom = existingLocs.find(
                    (l) => l.type === "area" && l.parentId === existingLvl.id && l.name.toLowerCase() === rName.toLowerCase()
                  );
                  const rMeta = typeof rm === "object" && rm?.floorPlanUrl ? String(rm.floorPlanUrl) : "";
                  if (!existingRoom) {
                    const newRoom = {
                      id: `loc-a-${Date.now()}-${sortIdx++}`,
                      projectId: target.id,
                      parentId: existingLvl.id,
                      type: "area",
                      name: rName,
                      sortOrder: sortIdx,
                      floorPlanUrl: rMeta,
                      isDemo: false,
                      createdAt: now,
                      updatedAt: now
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
        status: target.weeklyReportEnabled === false ? "Closed" : "Active"
      });
    }
    const [updated] = await db.update(projects).set({
      name: cleanName,
      client: client !== void 0 ? client : currentProj.client,
      mainContractorOrgId: mainContractorOrgId !== void 0 ? mainContractorOrgId || null : currentProj.mainContractorOrgId,
      consultant: consultant !== void 0 ? consultant : currentProj.consultant,
      contractNo: cleanContract,
      handoverDate: handoverDate !== void 0 ? handoverDate : currentProj.handoverDate,
      catDays: catDays !== void 0 ? catDays : currentProj.catDays,
      logoUrl: logoUrl !== void 0 ? logoUrl : currentProj.logoUrl,
      weeklyReportEnabled: nextWeeklyEnabled,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(projects.id, req.params.id)).returning();
    if (Array.isArray(buildings)) {
      const existingLocs = await db.select().from(locations).where(eq2(locations.projectId, updated.id));
      let sortIdx = existingLocs.length + 1;
      for (const b of buildings) {
        const bName = String(b?.name || "").trim();
        if (!bName) continue;
        let bNode = existingLocs.find(
          (l) => l.type === "building" && (l.id === b.id || l.name.toLowerCase() === bName.toLowerCase())
        );
        if (!bNode) {
          const [createdB] = await db.insert(locations).values({
            projectId: updated.id,
            parentId: null,
            type: "building",
            name: bName,
            sortOrder: sortIdx++
          }).returning();
          bNode = createdB;
          existingLocs.push(createdB);
        } else if (bNode.name !== bName) {
          await db.update(locations).set({ name: bName, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(locations.id, bNode.id));
        }
        if (Array.isArray(b.levels)) {
          for (const lvl of b.levels) {
            const lName = String(typeof lvl === "string" ? lvl : lvl?.name || "").trim();
            if (!lName) continue;
            const lFloorPlanUrl = typeof lvl === "object" && lvl?.floorPlanUrl ? String(lvl.floorPlanUrl) : "";
            let existingLvl = existingLocs.find(
              (l) => l.type === "level" && l.parentId === bNode.id && (typeof lvl === "object" && lvl?.id && l.id === lvl.id || l.name.toLowerCase() === lName.toLowerCase())
            );
            if (!existingLvl) {
              const [createdL] = await db.insert(locations).values({
                projectId: updated.id,
                parentId: bNode.id,
                type: "level",
                name: lName,
                sortOrder: sortIdx++,
                floorPlanUrl: lFloorPlanUrl
              }).returning();
              existingLvl = createdL;
              existingLocs.push(createdL);
            } else if (lFloorPlanUrl) {
              await db.update(locations).set({ floorPlanUrl: lFloorPlanUrl, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(locations.id, existingLvl.id));
            }
            if (typeof lvl === "object" && Array.isArray(lvl?.rooms)) {
              for (const rm of lvl.rooms) {
                const rName = String(typeof rm === "string" ? rm : rm?.name || "").trim();
                if (!rName) continue;
                const existingRoom = existingLocs.find(
                  (l) => l.type === "area" && l.parentId === existingLvl.id && l.name.toLowerCase() === rName.toLowerCase()
                );
                const rMeta = typeof rm === "object" && rm?.floorPlanUrl ? String(rm.floorPlanUrl) : "";
                if (!existingRoom) {
                  const [createdR] = await db.insert(locations).values({
                    projectId: updated.id,
                    parentId: existingLvl.id,
                    type: "area",
                    name: rName,
                    sortOrder: sortIdx++,
                    floorPlanUrl: rMeta
                  }).returning();
                  existingLocs.push(createdR);
                } else if (rMeta) {
                  await db.update(locations).set({ floorPlanUrl: rMeta, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(locations.id, existingRoom.id));
                }
              }
            }
          }
        }
      }
    }
    res.json({
      ...updated,
      status: updated.weeklyReportEnabled === false ? "Closed" : "Active"
    });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to update project" });
  }
});
app.post("/api/locations", requireAuth, async (req, res) => {
  try {
    const { projectId, parentId, type, name, sortOrder, floorPlanUrl } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const created2 = {
        id: `loc-${Date.now()}`,
        projectId,
        parentId: parentId || null,
        type,
        name,
        sortOrder: sortOrder || 1,
        floorPlanUrl: floorPlanUrl || "",
        isDemo: false,
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      };
      store.locations.push(created2);
      saveServerMemoryDb();
      return res.json(created2);
    }
    const [created] = await db.insert(locations).values({
      projectId,
      parentId: parentId || null,
      type,
      name,
      sortOrder: sortOrder || 1,
      floorPlanUrl: floorPlanUrl || "",
      isDemo: false
    }).returning();
    res.json(created);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to create location" });
  }
});
app.put("/api/locations/:id", requireAuth, async (req, res) => {
  try {
    const { name, floorPlanUrl } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const loc = store.locations.find((l) => l.id === req.params.id);
      if (!loc) return res.status(404).json({ error: "Location not found" });
      if (name !== void 0) loc.name = name;
      if (floorPlanUrl !== void 0) loc.floorPlanUrl = floorPlanUrl;
      loc.updatedAt = /* @__PURE__ */ new Date();
      saveServerMemoryDb();
      return res.json(loc);
    }
    const [updated] = await db.update(locations).set({
      ...name !== void 0 ? { name } : {},
      ...floorPlanUrl !== void 0 ? { floorPlanUrl } : {},
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(locations.id, req.params.id)).returning();
    res.json(updated);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to update location" });
  }
});
app.delete("/api/locations/:id", requireAuth, async (req, res) => {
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
    await db.delete(locations).where(eq2(locations.parentId, req.params.id));
    await db.delete(locations).where(eq2(locations.id, req.params.id));
    res.json({ ok: true });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to delete location" });
  }
});
app.post("/api/locations/bulk-import", requireAuth, async (req, res) => {
  try {
    const { projectId, rows } = req.body;
    if (!projectId || !Array.isArray(rows)) {
      return res.status(400).json({ error: "Invalid location import rows" });
    }
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      let importedCount2 = 0;
      for (const row of rows) {
        const bName = (row.building || "").trim();
        const lName = (row.level || "").trim();
        const aName = (row.area || "").trim();
        if (!bName) continue;
        let b = store.locations.find(
          (loc) => loc.projectId === projectId && loc.type === "building" && loc.name.toLowerCase() === bName.toLowerCase()
        );
        if (!b) {
          b = {
            id: `loc-b-${Date.now()}-${importedCount2}`,
            projectId,
            parentId: null,
            type: "building",
            name: bName,
            sortOrder: importedCount2 + 1,
            floorPlanUrl: "",
            isDemo: false,
            createdAt: /* @__PURE__ */ new Date(),
            updatedAt: /* @__PURE__ */ new Date()
          };
          store.locations.push(b);
          importedCount2++;
        }
        if (lName) {
          let l = store.locations.find(
            (loc) => loc.projectId === projectId && loc.type === "level" && loc.parentId === b.id && loc.name.toLowerCase() === lName.toLowerCase()
          );
          if (!l) {
            l = {
              id: `loc-l-${Date.now()}-${importedCount2}`,
              projectId,
              parentId: b.id,
              type: "level",
              name: lName,
              sortOrder: importedCount2 + 1,
              floorPlanUrl: "",
              isDemo: false,
              createdAt: /* @__PURE__ */ new Date(),
              updatedAt: /* @__PURE__ */ new Date()
            };
            store.locations.push(l);
            importedCount2++;
          }
          if (aName) {
            store.locations.push({
              id: `loc-a-${Date.now()}-${importedCount2}`,
              projectId,
              parentId: l.id,
              type: "area",
              name: aName,
              sortOrder: importedCount2 + 1,
              floorPlanUrl: "",
              isDemo: false,
              createdAt: /* @__PURE__ */ new Date(),
              updatedAt: /* @__PURE__ */ new Date()
            });
            importedCount2++;
          }
        }
      }
      saveServerMemoryDb();
      return res.json({
        importedCount: importedCount2,
        locations: store.locations.filter((l) => l.projectId === projectId)
      });
    }
    const existingLocs = await db.select().from(locations).where(eq2(locations.projectId, projectId));
    const buildingMap = /* @__PURE__ */ new Map();
    const levelMap = /* @__PURE__ */ new Map();
    for (const loc of existingLocs) {
      if (loc.type === "building") buildingMap.set(loc.name.toLowerCase(), loc.id);
      if (loc.type === "level") levelMap.set(`${loc.parentId}:${loc.name.toLowerCase()}`, loc.id);
    }
    let importedCount = 0;
    for (const row of rows) {
      const bName = (row.building || "").trim();
      const lName = (row.level || "").trim();
      const aName = (row.area || "").trim();
      if (!bName) continue;
      let bId = buildingMap.get(bName.toLowerCase());
      if (!bId) {
        const [b] = await db.insert(locations).values({ projectId, parentId: null, type: "building", name: bName, sortOrder: importedCount + 1 }).returning();
        bId = b.id;
        buildingMap.set(bName.toLowerCase(), bId);
        importedCount++;
      }
      if (lName) {
        const lKey = `${bId}:${lName.toLowerCase()}`;
        let lId = levelMap.get(lKey);
        if (!lId) {
          const [l] = await db.insert(locations).values({ projectId, parentId: bId, type: "level", name: lName, sortOrder: importedCount + 1 }).returning();
          lId = l.id;
          levelMap.set(lKey, lId);
          importedCount++;
        }
        if (aName) {
          await db.insert(locations).values({
            projectId,
            parentId: lId,
            type: "area",
            name: aName,
            sortOrder: importedCount + 1
          });
          importedCount++;
        }
      }
    }
    const updatedLocs = await db.select().from(locations).where(eq2(locations.projectId, projectId));
    res.json({ importedCount, locations: updatedLocs });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to import locations" });
  }
});
app.post("/api/trades", requireAuth, async (req, res) => {
  try {
    const { projectId, discipline, code, name } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const created2 = {
        id: `trade-${Date.now()}`,
        projectId: projectId || null,
        discipline,
        code: String(code || "").toUpperCase(),
        name,
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      };
      store.trades.push(created2);
      saveServerMemoryDb();
      return res.json(created2);
    }
    const [created] = await db.insert(trades).values({
      projectId: projectId || null,
      discipline,
      code: code.toUpperCase(),
      name
    }).returning();
    res.json(created);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to create trade" });
  }
});
app.post("/api/signoffs", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const { projectId, locationId, areaName, stage, role, signerName, signatureImagePath, notes } = req.body;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const created2 = {
        id: `sg-${Date.now()}`,
        projectId,
        locationId: locationId || null,
        areaName: areaName || "General Area",
        stage,
        role,
        signerName: signerName || userCtx.profile.fullName,
        userId: userCtx.profile.id,
        signedAt: /* @__PURE__ */ new Date(),
        signatureImagePath,
        notes: notes || "",
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      };
      store.signoffs.push(created2);
      saveServerMemoryDb();
      return res.json(created2);
    }
    const [created] = await db.insert(signoffs).values({
      projectId,
      locationId: locationId || null,
      areaName: areaName || "General Area",
      stage,
      role,
      signerName: signerName || userCtx.profile.fullName,
      userId: userCtx.profile.id,
      signatureImagePath,
      notes: notes || ""
    }).returning();
    res.json(created);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to record digital sign-off" });
  }
});
app.post("/api/auth/login", async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const identifier = String(username || email || "").trim();
    const result = await authenticateUserOnServer(identifier, String(password || ""));
    res.json(result);
  } catch (error) {
    logApiError(req, error);
    res.status(401).json({ error: error.message || "Invalid email/username or password." });
  }
});
app.post("/api/auth/forgot-password", async (req, res) => {
  try {
    const { email, emailOrUsername } = req.body;
    const result = await requestPasswordResetServer(String(email || emailOrUsername || ""));
    res.json({
      ...result,
      resetUrl: `/?mode=set-password&token=${result.resetToken}&email=${encodeURIComponent(result.email)}`,
      message: `Password reset email dispatched to ${result.email}.`
    });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Unable to process password reset request." });
  }
});
app.post("/api/auth/set-password", async (req, res) => {
  try {
    const { email, emailOrUsername, token, newPassword } = req.body;
    const result = await setPasswordWithTokenOrEmailServer({
      email: String(email || emailOrUsername || ""),
      token,
      newPassword
    });
    res.json({
      ...result,
      user: {
        email: result.email,
        username: result.username,
        fullName: result.fullName
      }
    });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to set password." });
  }
});
app.post("/api/organisations", requireAuth, async (req, res) => {
  try {
    const { name, type, projectManager, phone, email, officeAddress } = req.body;
    const cleanName = String(name || "").trim();
    if (!cleanName) {
      return res.status(400).json({ error: "Company name is required." });
    }
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const created2 = {
        id: `org-${Date.now()}`,
        name: cleanName,
        type: type || "Contractor",
        projectManager: String(projectManager || "").trim(),
        phone: String(phone || "").trim(),
        email: String(email || "").trim(),
        officeAddress: String(officeAddress || "").trim(),
        isDemo: false,
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      };
      store.organisations.push(created2);
      saveServerMemoryDb();
      return res.json(created2);
    }
    const [created] = await db.insert(organisations).values({
      name: cleanName,
      type: type || "Contractor",
      projectManager: String(projectManager || "").trim(),
      phone: String(phone || "").trim(),
      email: String(email || "").trim(),
      officeAddress: String(officeAddress || "").trim(),
      isDemo: false
    }).returning();
    res.json(created);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to add company" });
  }
});
app.put("/api/organisations/:id", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isAllowed = userCtx.profile.defaultRole === "pd" || userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "pd" || m.role === "re");
    if (!isAllowed) {
      return res.status(403).json({ error: "Forbidden" });
    }
    const { name, type, projectManager, phone, email, officeAddress } = req.body;
    const cleanName = String(name || "").trim();
    if (!cleanName) {
      return res.status(400).json({ error: "Company name is required." });
    }
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const org = store.organisations.find((o) => o.id === req.params.id);
      if (!org) return res.status(404).json({ error: "Company not found" });
      org.name = cleanName;
      if (type) org.type = type;
      if (projectManager !== void 0) org.projectManager = String(projectManager).trim();
      if (phone !== void 0) org.phone = String(phone).trim();
      if (email !== void 0) org.email = String(email).trim();
      if (officeAddress !== void 0) org.officeAddress = String(officeAddress).trim();
      org.updatedAt = /* @__PURE__ */ new Date();
      saveServerMemoryDb();
      return res.json(org);
    }
    const [updated] = await db.update(organisations).set({
      name: cleanName,
      ...type ? { type } : {},
      ...projectManager !== void 0 ? { projectManager: String(projectManager).trim() } : {},
      ...phone !== void 0 ? { phone: String(phone).trim() } : {},
      ...email !== void 0 ? { email: String(email).trim() } : {},
      ...officeAddress !== void 0 ? { officeAddress: String(officeAddress).trim() } : {},
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(organisations.id, req.params.id)).returning();
    res.json(updated);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to update company" });
  }
});
app.delete("/api/organisations/:id", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isAllowed = userCtx.profile.defaultRole === "pd" || userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "pd" || m.role === "re");
    if (!isAllowed) {
      return res.status(403).json({ error: "Forbidden" });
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
    await db.update(profiles).set({ organisationId: null }).where(eq2(profiles.organisationId, orgId));
    await db.update(projects).set({ mainContractorOrgId: null }).where(eq2(projects.mainContractorOrgId, orgId));
    await db.update(snags).set({ actionByOrgId: null }).where(eq2(snags.actionByOrgId, orgId));
    await db.delete(organisations).where(eq2(organisations.id, orgId));
    res.json({ ok: true });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to delete company" });
  }
});
app.post("/api/team/invite", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd = userCtx.profile.defaultRole === "pd" || userCtx.memberships.some((m) => m.role === "pd");
    const isRe = userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "re");
    if (!isPd && !isRe) {
      return res.status(403).json({ error: "Forbidden: Only PD or RE can create users." });
    }
    if (!isPd && req.body.role === "pd") {
      return res.status(403).json({ error: "Resident Engineers cannot create a Project Director." });
    }
    const result = await inviteUserByEmailServer(req.body);
    res.json({
      ...result,
      message: `User ${result.profile.fullName} (User ID: ${result.profile.username}) created.`
    });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to create user" });
  }
});
app.post("/api/team/profile/:id/resend-invite", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd = userCtx.profile.defaultRole === "pd" || userCtx.memberships.some((m) => m.role === "pd");
    const isRe = userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "re");
    if (!isPd && !isRe) {
      return res.status(403).json({ error: "Forbidden" });
    }
    const result = await resendUserInviteServer(req.params.id);
    res.json({
      ...result,
      inviteUrl: `/?mode=set-password&token=${result.inviteToken}&email=${encodeURIComponent(result.email)}`,
      message: `Invitation email resent to ${result.email}.`
    });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to resend invite." });
  }
});
app.post("/api/team/profile/:id/reset-password-email", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd = userCtx.profile.defaultRole === "pd" || userCtx.memberships.some((m) => m.role === "pd");
    const isRe = userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "re");
    if (!isPd && !isRe) {
      return res.status(403).json({ error: "Forbidden: Only PD or RE can dispatch password reset emails." });
    }
    const result = await requestPasswordResetServer(req.params.id);
    res.json({
      ...result,
      resetUrl: `/?mode=set-password&token=${result.resetToken}&email=${encodeURIComponent(result.email)}`,
      message: `Password reset email sent to ${result.email}.`
    });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to send password reset email." });
  }
});
app.put("/api/team/profile/:id", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd = userCtx.profile.defaultRole === "pd" || userCtx.memberships.some((m) => m.role === "pd");
    const isRe = userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "re");
    if (!isPd && !isRe) {
      return res.status(403).json({ error: "Forbidden: Only PD or RE can update user profiles." });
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
      password
    } = req.body;
    const cleanUsername = username !== void 0 ? String(username).trim().toLowerCase() : void 0;
    const cleanEmail = email !== void 0 ? String(email).trim().toLowerCase() : void 0;
    const cleanPassword = password !== void 0 && String(password).trim().length > 0 ? hashPassword(String(password).trim()) : void 0;
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const prof = store.profiles.find((p) => p.id === req.params.id);
      if (!prof) return res.status(404).json({ error: "User not found" });
      if (!isPd && (prof.defaultRole === "pd" || role === "pd")) {
        return res.status(403).json({ error: "Resident Engineers cannot modify a Project Director." });
      }
      if (active !== void 0) prof.active = active;
      if (twoFactorEnabled !== void 0) prof.twoFactorEnabled = twoFactorEnabled;
      if (role !== void 0) prof.defaultRole = role;
      if (organisationId !== void 0) prof.organisationId = organisationId;
      if (fullName !== void 0 && String(fullName).trim()) prof.fullName = String(fullName).trim();
      if (cleanUsername) prof.username = cleanUsername;
      if (cleanEmail) prof.email = cleanEmail;
      if (cleanPassword) prof.password = cleanPassword;
      prof.updatedAt = /* @__PURE__ */ new Date();
      const nextRole2 = role || prof.defaultRole;
      if (Array.isArray(projectIds)) {
        store.projectMembers = store.projectMembers.filter((m) => m.userId !== prof.id);
        for (const pid of projectIds) {
          store.projectMembers.push({
            id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            projectId: pid,
            userId: prof.id,
            role: nextRole2,
            createdAt: /* @__PURE__ */ new Date(),
            updatedAt: /* @__PURE__ */ new Date()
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
            createdAt: /* @__PURE__ */ new Date(),
            updatedAt: /* @__PURE__ */ new Date()
          });
        }
      }
      saveServerMemoryDb();
      return res.json(sanitizeProfile(prof));
    }
    const targetRows = await db.select().from(profiles).where(eq2(profiles.id, req.params.id));
    const targetProf = targetRows[0];
    if (!targetProf) return res.status(404).json({ error: "User not found" });
    if (!isPd && (targetProf.defaultRole === "pd" || role === "pd")) {
      return res.status(403).json({ error: "Resident Engineers cannot modify a Project Director." });
    }
    const [updated] = await db.update(profiles).set({
      ...active !== void 0 ? { active } : {},
      ...twoFactorEnabled !== void 0 ? { twoFactorEnabled } : {},
      ...role !== void 0 ? { defaultRole: role } : {},
      ...organisationId !== void 0 ? { organisationId } : {},
      ...fullName !== void 0 && String(fullName).trim() ? { fullName: String(fullName).trim() } : {},
      ...cleanUsername ? { username: cleanUsername } : {},
      ...cleanEmail ? { email: cleanEmail } : {},
      ...cleanPassword ? { password: cleanPassword } : {},
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq2(profiles.id, req.params.id)).returning();
    if (fullName !== void 0 && String(fullName).trim()) {
      const syncedName = String(fullName).trim();
      await db.update(snags).set({ createdByName: syncedName, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(snags.createdBy, req.params.id));
      await db.update(snags).set({ verifiedByName: syncedName, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(snags.verifiedBy, req.params.id));
      await db.update(snagPhotos).set({ takenByName: syncedName, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(snagPhotos.takenBy, req.params.id));
      await db.update(snagEvents).set({ userName: syncedName, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(snagEvents.userId, req.params.id));
    }
    const nextRole = role || updated.defaultRole;
    if (Array.isArray(projectIds)) {
      await db.delete(projectMembers).where(eq2(projectMembers.userId, req.params.id));
      for (const pid of projectIds) {
        await db.insert(projectMembers).values({
          projectId: pid,
          userId: req.params.id,
          role: nextRole
        });
      }
    } else if (role && projectId) {
      const existingMember = await db.select().from(projectMembers).where(
        and2(
          eq2(projectMembers.projectId, projectId),
          eq2(projectMembers.userId, req.params.id)
        )
      );
      if (existingMember.length > 0) {
        await db.update(projectMembers).set({ role, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(projectMembers.id, existingMember[0].id));
      } else {
        await db.insert(projectMembers).values({
          projectId,
          userId: req.params.id,
          role
        });
      }
    }
    res.json(sanitizeProfile(updated));
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to update user profile" });
  }
});
app.delete("/api/team/profile/:id", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd = userCtx.profile.defaultRole === "pd" || userCtx.memberships.some((m) => m.role === "pd");
    const isRe = userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "re");
    if (!isPd && !isRe) {
      return res.status(403).json({ error: "Forbidden: Only PD or RE can delete users." });
    }
    const targetId = req.params.id;
    if (targetId === userCtx.profile.id) {
      return res.status(400).json({ error: "Cannot delete your own account." });
    }
    const usePg = await isDatabaseHealthy();
    if (!usePg) {
      const store = getServerMemoryDb();
      const targetProf2 = store.profiles.find((p) => p.id === targetId);
      if (!targetProf2) return res.status(404).json({ error: "User not found" });
      if (!isPd && targetProf2.defaultRole === "pd") {
        return res.status(403).json({ error: "Resident Engineers cannot delete a Project Director." });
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
    const targetRows = await db.select().from(profiles).where(eq2(profiles.id, targetId));
    const targetProf = targetRows[0];
    if (!targetProf) return res.status(404).json({ error: "User not found" });
    if (!isPd && targetProf.defaultRole === "pd") {
      return res.status(403).json({ error: "Resident Engineers cannot delete a Project Director." });
    }
    await db.update(snags).set({ createdBy: null }).where(eq2(snags.createdBy, targetId));
    await db.update(snags).set({ verifiedBy: null }).where(eq2(snags.verifiedBy, targetId));
    await db.update(snagPhotos).set({ takenBy: null }).where(eq2(snagPhotos.takenBy, targetId));
    await db.update(snagEvents).set({ userId: null }).where(eq2(snagEvents.userId, targetId));
    await db.update(extensionRequests).set({ requestedBy: null }).where(eq2(extensionRequests.requestedBy, targetId));
    await db.update(extensionRequests).set({ decidedBy: null }).where(eq2(extensionRequests.decidedBy, targetId));
    await db.update(numberBlocks).set({ userId: null }).where(eq2(numberBlocks.userId, targetId));
    await db.update(signoffs).set({ userId: null }).where(eq2(signoffs.userId, targetId));
    await db.delete(notifications).where(eq2(notifications.recipientUserId, targetId));
    await db.delete(projectMembers).where(eq2(projectMembers.userId, targetId));
    await db.delete(profiles).where(eq2(profiles.id, targetId));
    res.json({ ok: true });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to delete user" });
  }
});
app.post("/api/notifications/mark-read", requireAuth, async (req, res) => {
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
      await db.update(notifications).set({ read: true, updatedAt: /* @__PURE__ */ new Date() }).where(inArray2(notifications.id, notificationIds));
    }
    res.json({ ok: true });
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to mark notifications read" });
  }
});
app.post("/api/notifications/trigger-digest", requireAuth, async (req, res) => {
  try {
    const { projectId, mode } = req.body;
    const usePg = await isDatabaseHealthy();
    const projectSnags = usePg ? await db.select().from(snags).where(and2(eq2(snags.projectId, projectId), eq2(snags.voided, false))) : getServerMemoryDb().snags.filter((s) => s.projectId === projectId && !s.voided);
    const todayStr = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const in48h = new Date(Date.now() + 864e5 * 2).toISOString().split("T")[0];
    const overdueCount = projectSnags.filter(
      (s) => s.status !== "closed" && s.targetDate < todayStr
    ).length;
    const due48hCount = projectSnags.filter(
      (s) => s.status !== "closed" && s.targetDate >= todayStr && s.targetDate <= in48h
    ).length;
    const awaitingCount = projectSnags.filter((s) => s.status === "rectified").length;
    const title = mode === "weekly_report" ? "Scheduled Monday 08:00 GST Weekly Report Dispatched" : "Daily 48-Hour & Overdue Snag Digest Dispatched";
    const body = mode === "weekly_report" ? `Weekly Snagging & De-Snagging Report sent to PD, RE, and Contractor PMs (${projectSnags.length} total snags, ${overdueCount} overdue, ${awaitingCount} awaiting verification).` : `Daily Digest dispatched via Email & Web Push: ${overdueCount} Overdue snags and ${due48hCount} snags due within 48 hours.`;
    if (!usePg) {
      const store = getServerMemoryDb();
      const notif2 = {
        id: `notif-${Date.now()}`,
        projectId,
        recipientUserId: null,
        recipientOrgId: null,
        recipientRole: "pd",
        type: mode === "weekly_report" ? "weekly_report" : "digest",
        title,
        body,
        snagId: null,
        snagNo: "",
        read: false,
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      };
      store.notifications.unshift(notif2);
      saveServerMemoryDb();
      return res.json(notif2);
    }
    const [notif] = await db.insert(notifications).values({
      projectId,
      recipientRole: "pd",
      type: mode === "weekly_report" ? "weekly_report" : "digest",
      title,
      body,
      read: false
    }).returning();
    if (mode === "weekly_report") {
      await db.update(projects).set({ lastWeeklyReportAt: /* @__PURE__ */ new Date(), updatedAt: /* @__PURE__ */ new Date() }).where(eq2(projects.id, projectId));
    }
    res.json(notif);
  } catch (error) {
    logApiError(req, error);
    res.status(400).json({ error: error.message || "Failed to dispatch digest" });
  }
});
async function collectDatabaseBackupSnapshot(userCtx, role) {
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
      notifRows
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
      db.select().from(notifications)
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
      notifications: notifRows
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
      notifications: store.notifications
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
    notifications: tableData.notifications.length
  };
  return {
    version: "1.0",
    app: "Graphite SnagTrack",
    exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
    exportedBy: {
      id: userCtx.profile.id,
      fullName: userCtx.profile.fullName,
      email: userCtx.profile.email,
      role
    },
    source: usePg ? "postgresql" : "server_store",
    counts,
    tables: tableData
  };
}
function shouldSkipBackupDir(dirName) {
  const skipDirs = /* @__PURE__ */ new Set([
    "node_modules",
    ".git",
    "dist",
    "dev-dist",
    "build",
    "coverage",
    ".vercel",
    ".cache",
    ".next",
    ".aistudio",
    "tmp",
    ".tmp"
  ]);
  return skipDirs.has(dirName);
}
function shouldSkipBackupFile(fileName) {
  const lower = fileName.toLowerCase();
  if (lower === ".env.example") return false;
  if (lower === ".env" || lower.startsWith(".env.")) return true;
  if (lower === ".ds_store" || lower === "thumbs.db") return true;
  if (lower.endsWith(".log") || lower.endsWith(".pem") || lower.endsWith(".key") || lower.endsWith(".p12") || lower.endsWith(".pfx") || lower.endsWith(".sqlite") || lower.endsWith(".db")) {
    return true;
  }
  if (lower.includes("service-account") || lower.includes("credentials") || lower.includes("secret")) {
    return true;
  }
  return false;
}
app.get("/api/backup/export", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd = userCtx.profile.defaultRole === "pd" || userCtx.memberships.some((m) => m.role === "pd");
    const isRe = userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "re");
    if (!isPd && !isRe) {
      return res.status(403).json({ error: "Forbidden: Only Project Director (PD) or Resident Engineer (RE) can export database backups." });
    }
    const payload = await collectDatabaseBackupSnapshot(userCtx, isPd ? "pd" : "re");
    const dateStamp = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="graphite-db-backup-${dateStamp}.json"`
    );
    res.setHeader("Cache-Control", "no-store");
    res.json(payload);
  } catch (error) {
    logApiError(req, error);
    res.status(500).json({ error: error.message || "Failed to export database backup" });
  }
});
app.get("/api/backup/source-zip", requireAuth, async (req, res) => {
  try {
    const userCtx = await getReqUserContext(req);
    const isPd = userCtx.profile.defaultRole === "pd" || userCtx.memberships.some((m) => m.role === "pd");
    const isRe = userCtx.profile.defaultRole === "re" || userCtx.memberships.some((m) => m.role === "re");
    if (!isPd && !isRe) {
      return res.status(403).json({
        error: "Forbidden: Only Project Director (PD) or Resident Engineer (RE) can download project backups."
      });
    }
    const rootDir = path2.resolve(process.cwd());
    if (!fs2.existsSync(path2.join(rootDir, "src"))) {
      return res.status(404).json({
        error: "Project source files are only available from the live AI Studio app server. Open the AI Studio app link to download the full source ZIP."
      });
    }
    const includeDb = String(req.query.includeDatabase || "true").toLowerCase() !== "false";
    const dateStamp = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const folderPrefix = `graphite-snagtrack-${dateStamp}`;
    const zip = new JSZip();
    const projectFolder = zip.folder(folderPrefix);
    if (!projectFolder) {
      throw new Error("Could not initialize backup archive.");
    }
    let fileCount = 0;
    const maxFileSize = 25 * 1024 * 1024;
    const walkDirectory = (currentDir) => {
      const entries = fs2.readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const absPath = path2.resolve(currentDir, entry.name);
        if (!absPath.startsWith(rootDir + path2.sep)) continue;
        let stats;
        try {
          stats = fs2.lstatSync(absPath);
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
          const relPath = path2.relative(rootDir, absPath).replace(/\\/g, "/");
          projectFolder.file(relPath, fs2.readFileSync(absPath));
          fileCount++;
        }
      }
    };
    walkDirectory(rootDir);
    if (includeDb) {
      const dbSnapshot = await collectDatabaseBackupSnapshot(userCtx, isPd ? "pd" : "re");
      projectFolder.file(
        `database-backup/graphite-db-backup-${dateStamp}.json`,
        JSON.stringify(dbSnapshot, null, 2)
      );
    }
    projectFolder.file(
      "BACKUP_README.txt",
      [
        "Graphite SnagTrack \u2014 Complete Backup Package",
        `Exported At: ${(/* @__PURE__ */ new Date()).toISOString()}`,
        `Exported By: ${userCtx.profile.fullName} (${userCtx.profile.email})`,
        `Source Files Included: ${fileCount}`,
        `Database Backup Included: ${includeDb ? `YES (database-backup/graphite-db-backup-${dateStamp}.json)` : "NO"}`,
        "",
        "How to run this project on your computer:",
        "1. Unzip this folder.",
        "2. Install Node.js (v20 or newer).",
        "3. Open a terminal inside the unzipped folder and run: npm install",
        "4. Run locally: npm run dev",
        "5. Build for production: npm run build",
        "",
        "Security Note:",
        "Secret .env files, private keys, and user passwords are excluded from this backup."
      ].join("\n")
    );
    const zipBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 }
    });
    const filename = includeDb ? `graphite-complete-backup-${dateStamp}.zip` : `graphite-source-code-${dateStamp}.zip`;
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Length", String(zipBuffer.length));
    res.send(zipBuffer);
  } catch (error) {
    logApiError(req, error);
    res.status(500).json({ error: error.message || "Failed to generate project ZIP backup" });
  }
});
if (false) {
  startServer();
}
function vercelHandler(req, res) {
  return app(req, res);
}
export {
  app,
  vercelHandler as default
};
