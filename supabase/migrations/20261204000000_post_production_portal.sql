-- =====================================================================
-- TA BRIDALS: POST-PRODUCTION MANAGEMENT PORTAL (ADDITIVE, NON-DESTRUCTIVE)
-- =====================================================================
-- Integrates directly with existing public.shoots and public.team_members.
-- Does NOT duplicate project or event records.

-- 1. Studio-wide Post-Production Settings (singleton row)
CREATE TABLE IF NOT EXISTS public.post_production_settings (
  id text PRIMARY KEY DEFAULT 'default',
  default_deadline_months integer NOT NULL DEFAULT 2 CHECK (default_deadline_months >= 1 AND default_deadline_months <= 24),
  approaching_warning_days integer NOT NULL DEFAULT 7 CHECK (approaching_warning_days >= 1 AND approaching_warning_days <= 60),
  default_deliverables jsonb NOT NULL DEFAULT '[
    {"key": "album", "title": "Album", "category": "Album", "enabled": true},
    {"key": "cinematic_video", "title": "Cinematic Video", "category": "Cinematic Video", "enabled": true},
    {"key": "teaser", "title": "Teaser", "category": "Teaser", "enabled": true},
    {"key": "casid", "title": "Casid", "category": "Casid", "enabled": true},
    {"key": "reels_short_videos", "title": "Reels / Short Videos", "category": "Reels / Short Videos", "enabled": true},
    {"key": "custom_work", "title": "Custom Work", "category": "Custom Work", "enabled": false}
  ]'::jsonb,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Per-Event Post-Production Metadata (1-to-1 with public.shoots)
CREATE TABLE IF NOT EXISTS public.post_production_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shoot_id uuid NOT NULL UNIQUE REFERENCES public.shoots(id) ON DELETE CASCADE,
  custom_deadline date,
  deadline_locked boolean NOT NULL DEFAULT false,
  last_synced_event_date date,
  is_urgent boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Event-Wise Deliverables
CREATE TABLE IF NOT EXISTS public.post_production_deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shoot_id uuid NOT NULL REFERENCES public.shoots(id) ON DELETE CASCADE,
  deliverable_key text NOT NULL,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Custom Work',
  is_enabled boolean NOT NULL DEFAULT true,
  is_custom boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'Assigned' CHECK (
    status IN (
      'Assigned',
      'In Progress',
      'Submitted for Review',
      'Approved',
      'Delivered',
      'Changes Requested',
      'On Hold',
      'Blocked'
    )
  ),
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  owner_member_id uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  start_date date,
  deadline date,
  deadline_locked boolean NOT NULL DEFAULT false,
  is_urgent boolean NOT NULL DEFAULT false,
  delivery_link text,
  notes text,
  submitted_at timestamptz,
  submitted_by uuid,
  approved_at timestamptz,
  approved_by uuid,
  delivered_at timestamptz,
  revision_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_post_prod_deliverable_shoot_key UNIQUE (shoot_id, deliverable_key)
);

-- 4. Multi-Member Deliverable Assignments with Roles
CREATE TABLE IF NOT EXISTS public.post_production_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deliverable_id uuid NOT NULL REFERENCES public.post_production_deliverables(id) ON DELETE CASCADE,
  team_member_id uuid NOT NULL REFERENCES public.team_members(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'Editor',
  is_active boolean NOT NULL DEFAULT true,
  assigned_by uuid,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  unassigned_at timestamptz,
  CONSTRAINT uq_post_prod_assignment_deliv_member UNIQUE (deliverable_id, team_member_id)
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_pp_deliverables_shoot_id ON public.post_production_deliverables(shoot_id);
CREATE INDEX IF NOT EXISTS idx_pp_deliverables_status ON public.post_production_deliverables(status);
CREATE INDEX IF NOT EXISTS idx_pp_deliverables_deadline ON public.post_production_deliverables(deadline);
CREATE INDEX IF NOT EXISTS idx_pp_assignments_member_id ON public.post_production_assignments(team_member_id);
CREATE INDEX IF NOT EXISTS idx_pp_assignments_deliverable_id ON public.post_production_assignments(deliverable_id);

-- Enable RLS
ALTER TABLE public.post_production_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_production_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.post_production_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_production_events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.post_production_deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_production_deliverables FORCE ROW LEVEL SECURITY;

ALTER TABLE public.post_production_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_production_assignments FORCE ROW LEVEL SECURITY;

-- Helper expression for admin check (matches existing TA Bridals policies)
-- Settings policies
DROP POLICY IF EXISTS "Admins manage post_production_settings" ON public.post_production_settings;
CREATE POLICY "Admins manage post_production_settings"
  ON public.post_production_settings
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

DROP POLICY IF EXISTS "Authenticated users read post_production_settings" ON public.post_production_settings;
CREATE POLICY "Authenticated users read post_production_settings"
  ON public.post_production_settings
  FOR SELECT
  TO authenticated
  USING (true);

-- Events policies
DROP POLICY IF EXISTS "Admins manage post_production_events" ON public.post_production_events;
CREATE POLICY "Admins manage post_production_events"
  ON public.post_production_events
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

DROP POLICY IF EXISTS "Team members read assigned post_production_events" ON public.post_production_events;
CREATE POLICY "Team members read assigned post_production_events"
  ON public.post_production_events
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.post_production_deliverables d
      JOIN public.team_members tm ON (
        tm.user_id = auth.uid()
        OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
      )
      LEFT JOIN public.post_production_assignments a ON a.deliverable_id = d.id AND a.team_member_id = tm.id AND a.is_active = true
      WHERE d.shoot_id = post_production_events.shoot_id
        AND (d.owner_member_id = tm.id OR a.id IS NOT NULL)
    )
  );

-- Deliverables policies
DROP POLICY IF EXISTS "Admins manage post_production_deliverables" ON public.post_production_deliverables;
CREATE POLICY "Admins manage post_production_deliverables"
  ON public.post_production_deliverables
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

DROP POLICY IF EXISTS "Team members view own assigned deliverables" ON public.post_production_deliverables;
CREATE POLICY "Team members view own assigned deliverables"
  ON public.post_production_deliverables
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.team_members tm
      LEFT JOIN public.post_production_assignments a
        ON a.deliverable_id = post_production_deliverables.id
        AND a.team_member_id = tm.id
        AND a.is_active = true
      WHERE (
        tm.user_id = auth.uid()
        OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
      )
      AND (post_production_deliverables.owner_member_id = tm.id OR a.id IS NOT NULL)
    )
  );

-- Team members can update progress, notes, delivery_link, and submit for review on their own assigned deliverables,
-- but CANNOT set status to Approved or Delivered.
DROP POLICY IF EXISTS "Team members update own assigned deliverables" ON public.post_production_deliverables;
CREATE POLICY "Team members update own assigned deliverables"
  ON public.post_production_deliverables
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.team_members tm
      LEFT JOIN public.post_production_assignments a
        ON a.deliverable_id = post_production_deliverables.id
        AND a.team_member_id = tm.id
        AND a.is_active = true
      WHERE (
        tm.user_id = auth.uid()
        OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
      )
      AND (post_production_deliverables.owner_member_id = tm.id OR a.id IS NOT NULL)
    )
  )
  WITH CHECK (
    status NOT IN ('Approved', 'Delivered')
    AND EXISTS (
      SELECT 1 FROM public.team_members tm
      LEFT JOIN public.post_production_assignments a
        ON a.deliverable_id = post_production_deliverables.id
        AND a.team_member_id = tm.id
        AND a.is_active = true
      WHERE (
        tm.user_id = auth.uid()
        OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
      )
      AND (post_production_deliverables.owner_member_id = tm.id OR a.id IS NOT NULL)
    )
  );

-- Assignments policies
DROP POLICY IF EXISTS "Admins manage post_production_assignments" ON public.post_production_assignments;
CREATE POLICY "Admins manage post_production_assignments"
  ON public.post_production_assignments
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

DROP POLICY IF EXISTS "Team members view own post_production_assignments" ON public.post_production_assignments;
CREATE POLICY "Team members view own post_production_assignments"
  ON public.post_production_assignments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.id = post_production_assignments.team_member_id
        AND (
          tm.user_id = auth.uid()
          OR lower(COALESCE(tm.email, '')) = lower(COALESCE(auth.jwt() ->> 'email', ''))
        )
    )
  );
