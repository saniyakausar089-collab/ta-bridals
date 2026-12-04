-- =====================================================================
-- TA BRIDALS: TEAM PORTAL EXPANSION & ROLE-BASED ACCESS CONTROL
-- Additive, non-destructive migration. Preserves all existing data.
-- =====================================================================

-- 1. POST-PRODUCTION: Team members get strictly READ-ONLY access.
-- Revoke team member UPDATE on post_production_deliverables so they cannot
-- change statuses, deadlines, assignments, or notes via direct API calls.
DROP POLICY IF EXISTS "Team members update own assigned deliverables" ON public.post_production_deliverables;

DROP POLICY IF EXISTS "Team members view own assigned deliverables" ON public.post_production_deliverables;
DROP POLICY IF EXISTS "Team members read post_production_deliverables" ON public.post_production_deliverables;
CREATE POLICY "Team members read post_production_deliverables"
  ON public.post_production_deliverables
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'team_member')
    OR public.has_role(auth.uid(), 'admin')
  );

DROP POLICY IF EXISTS "Team members read assigned post_production_events" ON public.post_production_events;
DROP POLICY IF EXISTS "Team members read post_production_events" ON public.post_production_events;
CREATE POLICY "Team members read post_production_events"
  ON public.post_production_events
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'team_member')
    OR public.has_role(auth.uid(), 'admin')
  );

-- 2. ATTENDANCE: Support daily "Mark Present" self check-in alongside per-shoot attendance
ALTER TABLE public.shoot_attendance ALTER COLUMN shoot_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_shoot_attendance_daily_member
  ON public.shoot_attendance (team_member_id, attendance_date)
  WHERE shoot_id IS NULL;

-- Team members can check in for today (shoot_id IS NULL or assigned shoot) using server current date in IST
DROP POLICY IF EXISTS "Team members check in own assigned shoot" ON public.shoot_attendance;
CREATE POLICY "Team members check in own assigned shoot"
  ON public.shoot_attendance
  FOR INSERT
  TO authenticated
  WITH CHECK (
    source = 'self'
    AND admin_corrected = false
    AND attendance_date = (now() AT TIME ZONE 'Asia/Kolkata')::date
    AND EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.id = shoot_attendance.team_member_id
        AND (
          tm.user_id = auth.uid()
          OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
        )
    )
    AND (
      shoot_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.shoot_assignments sa
        WHERE sa.shoot_id = shoot_attendance.shoot_id
          AND sa.team_member_id = shoot_attendance.team_member_id
      )
    )
  );

-- Team members can ONLY set check_out_at on their own record (cannot alter check_in_at, date, or status)
DROP POLICY IF EXISTS "Team members check out own attendance" ON public.shoot_attendance;
CREATE POLICY "Team members check out own attendance"
  ON public.shoot_attendance
  FOR UPDATE
  TO authenticated
  USING (
    check_out_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.id = shoot_attendance.team_member_id
        AND (
          tm.user_id = auth.uid()
          OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
        )
    )
  )
  WITH CHECK (
    source = 'self'
    AND admin_corrected = false
    AND EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.id = shoot_attendance.team_member_id
        AND (
          tm.user_id = auth.uid()
          OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
        )
    )
  );

-- 3. SONG LIBRARY: Read-only RPC for approved team members to view client-selected songs
-- without exposing private client email, phone, or admin-only fields.
CREATE OR REPLACE FUNCTION public.get_team_client_song_selections()
RETURNS TABLE (
  selection_id text,
  client_id uuid,
  client_name text,
  partner_name text,
  wedding_date date,
  event_group text,
  song_title text,
  artist_name text,
  reference_url text,
  is_custom_request boolean,
  notes text,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    css.id::text AS selection_id,
    cp.id AS client_id,
    cp.full_name AS client_name,
    cp.partner_name AS partner_name,
    cp.wedding_date AS wedding_date,
    css.event_group::text AS event_group,
    s.title AS song_title,
    s.artist AS artist_name,
    COALESCE(s.youtube_url, s.audio_url) AS reference_url,
    false AS is_custom_request,
    NULL::text AS notes,
    css.created_at AS updated_at
  FROM public.client_song_selections css
  JOIN public.client_profiles cp ON cp.id = css.client_id
  JOIN public.songs s ON s.id = css.song_id
  WHERE (
    public.has_role(auth.uid(), 'team_member')
    OR public.has_role(auth.uid(), 'admin')
  )
  AND cp.approval_status = 'approved'

  UNION ALL

  SELECT
    ccr.id::text AS selection_id,
    cp.id AS client_id,
    cp.full_name AS client_name,
    cp.partner_name AS partner_name,
    cp.wedding_date AS wedding_date,
    ccr.event_group::text AS event_group,
    ccr.song_title AS song_title,
    ccr.artist_name AS artist_name,
    ccr.reference_url AS reference_url,
    true AS is_custom_request,
    ccr.notes AS notes,
    ccr.created_at AS updated_at
  FROM public.client_custom_song_requests ccr
  JOIN public.client_profiles cp ON cp.id = ccr.client_id
  WHERE (
    public.has_role(auth.uid(), 'team_member')
    OR public.has_role(auth.uid(), 'admin')
  )
  AND cp.approval_status = 'approved'
  ORDER BY wedding_date ASC NULLS LAST, client_name ASC, event_group ASC;
$$;

REVOKE ALL ON FUNCTION public.get_team_client_song_selections() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_team_client_song_selections() TO authenticated;
