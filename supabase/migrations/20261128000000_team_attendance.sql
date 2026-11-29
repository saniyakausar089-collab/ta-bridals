-- =====================================================================
-- TA BRIDALS: TEAM ATTENDANCE & TIMINGS (ADDITIVE, NON-DESTRUCTIVE)
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.shoot_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shoot_id uuid NOT NULL REFERENCES public.shoots(id) ON DELETE CASCADE,
  team_member_id uuid NOT NULL REFERENCES public.team_members(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  scheduled_reporting_time text NOT NULL,
  check_in_at timestamptz,
  check_out_at timestamptz,
  status text NOT NULL DEFAULT 'Not Marked' CHECK (status IN ('Present', 'Late', 'Absent', 'Not Marked')),
  source text NOT NULL DEFAULT 'self' CHECK (source IN ('self', 'admin')),
  admin_corrected boolean NOT NULL DEFAULT false,
  admin_note text,
  corrected_by uuid,
  corrected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_shoot_attendance_shoot_member UNIQUE (shoot_id, team_member_id)
);

ALTER TABLE public.shoot_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shoot_attendance FORCE ROW LEVEL SECURITY;

-- Admin has full visibility and correction capabilities
DROP POLICY IF EXISTS "Admins manage all attendance" ON public.shoot_attendance;
CREATE POLICY "Admins manage all attendance"
  ON public.shoot_attendance
  FOR ALL
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin') OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE user_id = auth.uid() AND lower(COALESCE(email, '')) = 'saniyakausar089@gmail.com'
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin') OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE user_id = auth.uid() AND lower(COALESCE(email, '')) = 'saniyakausar089@gmail.com'
    )
  );

-- Team members can view ONLY their own attendance records
DROP POLICY IF EXISTS "Team members view own attendance" ON public.shoot_attendance;
CREATE POLICY "Team members view own attendance"
  ON public.shoot_attendance
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.id = shoot_attendance.team_member_id
        AND (
          tm.user_id = auth.uid()
          OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
        )
    )
  );

-- Team members can insert ONLY their own self-recorded attendance for assigned shoots
DROP POLICY IF EXISTS "Team members check in own assigned shoot" ON public.shoot_attendance;
CREATE POLICY "Team members check in own assigned shoot"
  ON public.shoot_attendance
  FOR INSERT
  TO authenticated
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
    AND EXISTS (
      SELECT 1 FROM public.shoot_assignments sa
      WHERE sa.shoot_id = shoot_attendance.shoot_id
        AND sa.team_member_id = shoot_attendance.team_member_id
    )
  );

-- Team members can update ONLY their own self-recorded attendance (e.g. check-out)
DROP POLICY IF EXISTS "Team members check out own attendance" ON public.shoot_attendance;
CREATE POLICY "Team members check out own attendance"
  ON public.shoot_attendance
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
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
