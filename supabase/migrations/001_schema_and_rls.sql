-- =============================================================================
-- GRAPHITE SNAGTRACK - POSTGRESQL SCHEMA, RLS POLICIES & ATOMIC FUNCTIONS
-- Graphite International LLC (Dubai, UAE)
-- Replaces Paper Forms GI-QA-F-SNG-01 (Civil) & GI-QA-F-SNG-02 (MEP)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE org_type AS ENUM ('Consultant', 'Contractor', 'Subcontractor', 'Client');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE project_role AS ENUM ('pd', 're', 'insp', 'con');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE location_type AS ENUM ('building', 'level', 'area', 'grid');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE discipline_type AS ENUM ('civil', 'mep');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE snag_source AS ENUM ('consultant', 'contractor');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE snag_category AS ENUM ('A', 'B', 'C');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE snag_status AS ENUM ('open', 'rectified', 'closed', 'rejected');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE photo_stage AS ENUM ('before', 'after');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE signoff_stage AS ENUM ('joint_snagging', 'de_snagging');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 2. Enable Row Level Security (RLS) on all tables
ALTER TABLE organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE snags ENABLE ROW LEVEL SECURITY;
ALTER TABLE snag_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE snag_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE extension_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE number_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE signoffs ENABLE ROW LEVEL SECURITY;

-- 3. Helper Function: Check user role on project
CREATE OR REPLACE FUNCTION public.user_project_role(p_project_id uuid, p_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT role FROM public.project_members
  WHERE project_id = p_project_id AND user_id = p_user_id
  LIMIT 1;
$$;

-- 4. Helper Function: Check user organisation
CREATE OR REPLACE FUNCTION public.user_organisation_id(p_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT organisation_id FROM public.profiles
  WHERE id = p_user_id
  LIMIT 1;
$$;

-- 5. RLS Policies
-- Projects: Users read only projects they are members of (or PD reads all)
CREATE POLICY projects_select_policy ON projects
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM project_members pm
      WHERE pm.project_id = projects.id
        AND (pm.user_id = auth.uid() OR pm.role = 'pd')
    )
  );

-- Snags:
-- PD, RE, INSP read all snags on assigned projects.
-- Contractor (CON) reads ONLY snags where action_by_org_id = their organisation.
CREATE POLICY snags_select_policy ON snags
  FOR SELECT USING (
    CASE
      WHEN public.user_project_role(project_id, auth.uid()) IN ('pd', 're', 'insp') THEN true
      WHEN public.user_project_role(project_id, auth.uid()) = 'con' THEN
        action_by_org_id = public.user_organisation_id(auth.uid())
      ELSE false
    END
  );

-- Contractor cannot close snags or change category
CREATE POLICY snags_contractor_update_guard ON snags
  FOR UPDATE USING (
    CASE
      WHEN public.user_project_role(project_id, auth.uid()) = 'con' THEN
        action_by_org_id = public.user_organisation_id(auth.uid())
        AND status IN ('open', 'rejected')
      WHEN public.user_project_role(project_id, auth.uid()) IN ('pd', 're', 'insp') THEN true
      ELSE false
    END
  );

-- snag_events: Append-only via database function; never UPDATE or DELETE
CREATE POLICY snag_events_select_policy ON snag_events
  FOR SELECT USING (true);

-- 6. Atomic Status Transition Function: transition_snag
CREATE OR REPLACE FUNCTION public.transition_snag(
  p_snag_id uuid,
  p_to_status text,
  p_note text,
  p_client_ts timestamp,
  p_device_id text,
  p_user_id uuid,
  p_action_taken text DEFAULT NULL
)
RETURNS public.snags
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_snag public.snags;
  v_role text;
  v_org_id uuid;
  v_user_name text;
  v_after_photo_count int;
BEGIN
  SELECT * INTO v_snag FROM public.snags WHERE id = p_snag_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Snag % not found', p_snag_id;
  END IF;

  SELECT full_name, organisation_id INTO v_user_name, v_org_id
  FROM public.profiles WHERE id = p_user_id;

  SELECT role INTO v_role
  FROM public.project_members
  WHERE project_id = v_snag.project_id AND user_id = p_user_id
  LIMIT 1;

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Forbidden: User is not a member of this project';
  END IF;

  -- Closed snags cannot be reopened by a late contractor sync; only PD/RE can reopen with reason
  IF v_snag.status = 'closed' AND p_to_status != 'closed' THEN
    IF v_role NOT IN ('pd', 're') THEN
      RAISE EXCEPTION 'Forbidden: Closed snags are locked. Only PD or RE can reopen a closed snag.';
    END IF;
    IF COALESCE(TRIM(p_note), '') = '' THEN
      RAISE EXCEPTION 'Mandatory reason required to reopen a closed snag.';
    END IF;
  END IF;

  -- Contractor rules
  IF v_role = 'con' THEN
    IF v_snag.action_by_org_id != v_org_id THEN
      RAISE EXCEPTION 'Forbidden: Contractor may only update snags assigned to their organisation.';
    END IF;
    IF p_to_status != 'rectified' THEN
      RAISE EXCEPTION 'Forbidden: Contractor can only transition snags to rectified (Awaiting Verification).';
    END IF;
    IF v_snag.status NOT IN ('open', 'rejected') THEN
      RAISE EXCEPTION 'Invalid transition: Contractor can only submit rectification for open or rejected snags.';
    END IF;
    IF COALESCE(TRIM(COALESCE(p_action_taken, v_snag.action_taken)), '') = '' THEN
      RAISE EXCEPTION 'Mandatory field: Action taken is required when submitting rectification.';
    END IF;
    SELECT COUNT(*) INTO v_after_photo_count FROM public.snag_photos
    WHERE snag_id = p_snag_id AND stage = 'after';
    IF v_after_photo_count < 1 THEN
      RAISE EXCEPTION 'Mandatory field: At least one AFTER photo is required to submit rectification.';
    END IF;
  END IF;

  -- Consultant verification / rejection rules
  IF p_to_status = 'closed' THEN
    IF v_role NOT IN ('pd', 're', 'insp') THEN
      RAISE EXCEPTION 'Forbidden: Only PD, RE, or Consultant Inspector can verify and close a snag.';
    END IF;
    IF v_snag.status != 'rectified' THEN
      RAISE EXCEPTION 'Invalid transition: Snag must be in Awaiting Verification (rectified) before closing.';
    END IF;
  END IF;

  IF p_to_status = 'rejected' THEN
    IF v_role NOT IN ('pd', 're', 'insp') THEN
      RAISE EXCEPTION 'Forbidden: Only PD, RE, or Consultant Inspector can reject a rectification.';
    END IF;
    IF COALESCE(TRIM(p_note), '') = '' THEN
      RAISE EXCEPTION 'Mandatory remark is required when rejecting rectification.';
    END IF;
  END IF;

  -- Perform status update
  UPDATE public.snags
  SET
    status = p_to_status,
    action_taken = COALESCE(p_action_taken, action_taken),
    rejection_remark = CASE WHEN p_to_status = 'rejected' THEN p_note ELSE rejection_remark END,
    verification_remark = CASE WHEN p_to_status = 'closed' THEN p_note ELSE verification_remark END,
    rectified_at = CASE WHEN p_to_status = 'rectified' THEN COALESCE(p_client_ts, now()) ELSE rectified_at END,
    closed_at = CASE WHEN p_to_status = 'closed' THEN COALESCE(p_client_ts, now()) ELSE closed_at END,
    verified_by = CASE WHEN p_to_status = 'closed' THEN p_user_id ELSE verified_by END,
    verified_by_name = CASE WHEN p_to_status = 'closed' THEN v_user_name ELSE verified_by_name END,
    updated_at = now()
  WHERE id = p_snag_id
  RETURNING * INTO v_snag;

  -- Write append-only audit event
  INSERT INTO public.snag_events (
    snag_id, action, from_status, to_status, note, user_id, user_name, role, at, device_id
  ) VALUES (
    p_snag_id,
    'status_transition',
    v_snag.status,
    p_to_status,
    COALESCE(p_note, ''),
    p_user_id,
    COALESCE(v_user_name, ''),
    v_role,
    COALESCE(p_client_ts, now()),
    COALESCE(p_device_id, 'server')
  );

  RETURN v_snag;
END;
$$;
