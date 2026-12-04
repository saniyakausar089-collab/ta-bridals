-- =====================================================================
-- TA BRIDALS: ATTENDANCE ACCESS CORRECTION
-- Admin is the ONLY attendance manager (SELECT, INSERT, UPDATE, DELETE).
-- Team members have strictly READ-ONLY access to their OWN records.
-- =====================================================================

-- Remove all team member INSERT / UPDATE policies on shoot_attendance
DROP POLICY IF EXISTS "Team members check in own assigned shoot" ON public.shoot_attendance;
DROP POLICY IF EXISTS "Team members check out own attendance" ON public.shoot_attendance;

-- Ensure team members can ONLY SELECT their own attendance records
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

-- Ensure Admin has full SELECT, INSERT, UPDATE, DELETE access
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
