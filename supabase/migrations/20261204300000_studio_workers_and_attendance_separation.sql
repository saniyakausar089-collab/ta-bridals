-- =====================================================================
-- TA BRIDALS: SEPARATE STUDIO ATTENDANCE FROM TEAM OVERVIEW (SHOOT CREW)
-- Additive, non-destructive migration. Preserves all existing data.
-- =====================================================================

-- 1. Track worker_category on profiles so signup/approval distinguishes
--    shoot_crew vs studio_worker (offline studio staff).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS worker_category text NOT NULL DEFAULT 'shoot_crew'
    CHECK (worker_category IN ('shoot_crew', 'studio_worker'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS studio_role text;

-- 2. Dedicated table for registered Studio / Offline Workers
--    (Photo Editors, Video Editors, Album Designers, Other Studio Workers).
--    Shoot crew in public.team_members are NEVER auto-imported here.
CREATE TABLE IF NOT EXISTS public.studio_workers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE,
  full_name text NOT NULL,
  role text NOT NULL DEFAULT 'Photo Editor',
  email text,
  phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_studio_workers_email_lower
  ON public.studio_workers (lower(email))
  WHERE email IS NOT NULL AND email <> '';

ALTER TABLE public.studio_workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_workers FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage studio_workers" ON public.studio_workers;
CREATE POLICY "Admins manage studio_workers"
  ON public.studio_workers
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

DROP POLICY IF EXISTS "Studio workers view own profile" ON public.studio_workers;
CREATE POLICY "Studio workers view own profile"
  ON public.studio_workers
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (email IS NOT NULL AND lower(email) = lower(COALESCE(auth.jwt() ->> 'email', '')))
  );

-- 3. Link shoot_attendance to studio_workers (nullable, preserving all historical rows)
ALTER TABLE public.shoot_attendance
  ADD COLUMN IF NOT EXISTS studio_worker_id uuid REFERENCES public.studio_workers(id) ON DELETE CASCADE;

ALTER TABLE public.shoot_attendance
  ALTER COLUMN team_member_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_shoot_attendance_studio_worker_date
  ON public.shoot_attendance (studio_worker_id, attendance_date)
  WHERE studio_worker_id IS NOT NULL AND shoot_id IS NULL;

-- Update SELECT policy on shoot_attendance so registered studio workers see ONLY their own records
DROP POLICY IF EXISTS "Team members view own attendance" ON public.shoot_attendance;
CREATE POLICY "Team members view own attendance"
  ON public.shoot_attendance
  FOR SELECT
  TO authenticated
  USING (
    (
      studio_worker_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.studio_workers sw
        WHERE sw.id = shoot_attendance.studio_worker_id
          AND (
            sw.user_id = auth.uid()
            OR lower(COALESCE(sw.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
          )
      )
    )
    OR (
      team_member_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.team_members tm
        WHERE tm.id = shoot_attendance.team_member_id
          AND (
            tm.user_id = auth.uid()
            OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
          )
      )
    )
  );
