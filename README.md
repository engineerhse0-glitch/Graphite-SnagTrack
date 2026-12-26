# Graphite SnagTrack — Construction Snagging & De-Snagging Platform

**Graphite International LLC (Dubai, UAE)**  
Digitises site QA/QC snagging and de-snagging inspections for **Civil (`GI-QA-F-SNG-01`)** and **MEP (`GI-QA-F-SNG-02`)** construction projects.

---

## 1. Architecture & Tech Stack

- **Frontend & PWA**: React 19 + TypeScript + Tailwind CSS + `vite-plugin-pwa` (Service Worker + Web App Manifest for standalone offline field operation).
- **Offline Storage & Outbox Engine**: IndexedDB via **Dexie.js** (`src/lib/dexieDb.ts`) storing cached projects, locations, trades, non-closed snags, 30-day closed snags, compressed/watermarked photos (`<250KB`), reserved 50-number blocks (`C-0001` / `M-0001`), and an idempotent background sync outbox (`client_uuid`).
- **Database & Backend**: PostgreSQL (provisioned via Cloud SQL / compatible with Supabase PostgreSQL) managed with **Drizzle ORM** (`src/db/schema.ts`, `src/db/repository.ts`) + SQL migrations and Row Level Security policies in `supabase/migrations/001_schema_and_rls.sql`.
- **Reports**:
  - **Graphite A4 Landscape PDF** (`jsPDF` + `jspdf-autotable`) with orange `#CF641F` header accent, project details, category summary table, coloured category cells, 2-snags-per-page side-by-side `BEFORE` / `AFTER` photos, 4-role digital sign-offs, and `"GRAPHITE INTERNATIONAL LLC | project | generated date | Page x of y"` footer.
  - **Handover Certificate PDF** per area once all Category A and Category B snags in that area are closed.
  - **Excel Export & Import** via SheetJS (`xlsx`) matching the exact 14 form columns.

> **UAE Data Residency Note**: When provisioning PostgreSQL / Supabase for production UAE projects, select the closest Middle East / Mumbai / Europe region permitted by client contract governance (e.g., `me-central1` / `me-west1` or `ap-south-1`).

---

## 2. Database Setup & Creating the First Project Director (PD) User

1. Copy `.env.example` to `.env` and configure the PostgreSQL connection variables (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`).
2. Apply the schema and RLS policies:
   - Via Drizzle Kit: `npx drizzle-kit push --config=src/db/drizzle.config.ts`
   - Or run `supabase/migrations/001_schema_and_rls.sql` in the Supabase SQL Editor.
3. **First PD User**:
   - The first user who authenticates via Google OAuth or Email/Password is automatically linked to `Graphite International LLC (Consultant)` and granted the `pd` (Project Director) role on initial bootstrap in `resolveOrCreateUserContext()` (`src/db/repository.ts`).
   - From the **Projects & Team** tab, the PD can invite Resident Engineers (`re`), Consultant Inspectors (`insp`), and external Contractor users (`con`) by email, or load/remove the 12-snag sample dataset with one click.

---

## 3. Daily Backups & Data Retention

- **No Hard Deletes**: Snags are never deleted; Project Directors can void duplicate/invalid snags with a mandatory audit reason (`voided = true`, `void_reason`).
- **Append-Only Audit Trail**: Every lifecycle transition (`transition_snag`) writes an immutable record to `snag_events` with user, role, timestamp (`DD MMM YYYY, HH:mm`), and `device_id`.
- **Daily Automated Backups**: Enable daily Point-in-Time Recovery (PITR) and automated daily snapshots (30-day retention) in Cloud SQL / Supabase Database Settings.
