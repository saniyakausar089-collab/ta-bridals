-- =====================================================================
-- TA BRIDALS: DIRECT CLIENT PORTAL ACCESS, SONG METADATA & MULTI-PURPOSE SELECTIONS
-- Additive & idempotent migration. Preserves existing admin/team auth and data.
-- =====================================================================

-- 1. Remove admin-approval gate for client signups
UPDATE public.client_profiles
SET approval_status = 'approved'
WHERE approval_status = 'pending';

DROP POLICY IF EXISTS "client_insert_pending_profile" ON public.client_profiles;
DROP POLICY IF EXISTS "client_insert_own_profile" ON public.client_profiles;
CREATE POLICY "client_insert_own_profile" ON public.client_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid() AND approval_status IN ('approved', 'pending'));

DROP POLICY IF EXISTS "client_update_own_profile" ON public.client_profiles;
CREATE POLICY "client_update_own_profile" ON public.client_profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND approval_status != 'rejected');

-- Update handle_new_user() so client signups are immediately approved,
-- while staff/team_member signups in public.profiles remain admin-approved.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_owner boolean;
  user_display_name text;
  signup_type text;
  raw_phone text;
  phone_digits text;
BEGIN
  is_owner := (lower(coalesce(NEW.email, '')) = 'saniyakausar089@gmail.com');
  signup_type := coalesce(NEW.raw_user_meta_data->>'signup_type', '');

  raw_phone := coalesce(NEW.raw_user_meta_data->>'phone', NEW.raw_user_meta_data->>'phone_number', NEW.phone, '');
  phone_digits := regexp_replace(raw_phone, '\D', '', 'g');
  IF length(phone_digits) = 12 AND phone_digits LIKE '91%' THEN
    phone_digits := substring(phone_digits from 3);
  ELSIF length(phone_digits) = 11 AND phone_digits LIKE '0%' THEN
    phone_digits := substring(phone_digits from 2);
  ELSIF length(phone_digits) > 10 THEN
    phone_digits := substring(phone_digits from length(phone_digits) - 9);
  END IF;
  IF length(phone_digits) != 10 THEN
    phone_digits := NULL;
  END IF;

  IF is_owner AND phone_digits IS NULL THEN
    phone_digits := '9876543210';
  END IF;

  IF signup_type = 'client' THEN
    INSERT INTO public.client_profiles (id, email, full_name, partner_name, wedding_date, approval_status, phone)
    VALUES (
      NEW.id,
      lower(coalesce(NEW.email, '')),
      coalesce(NEW.raw_user_meta_data->>'full_name', ''),
      nullif(NEW.raw_user_meta_data->>'partner_name', ''),
      CASE
        WHEN (NEW.raw_user_meta_data->>'wedding_date') ~ '^\d{4}-\d{2}-\d{2}$'
        THEN (NEW.raw_user_meta_data->>'wedding_date')::date
        ELSE null
      END,
      'approved',
      phone_digits
    )
    ON CONFLICT (id) DO UPDATE
    SET phone = COALESCE(client_profiles.phone, EXCLUDED.phone),
        email = COALESCE(client_profiles.email, EXCLUDED.email),
        approval_status = CASE
          WHEN client_profiles.approval_status = 'rejected' THEN 'rejected'
          ELSE 'approved'
        END;
    RETURN NEW;
  END IF;

  user_display_name := coalesce(
    nullif(NEW.raw_user_meta_data->>'display_name', ''),
    nullif(NEW.raw_user_meta_data->>'full_name', ''),
    nullif(NEW.raw_user_meta_data->>'name', ''),
    split_part(coalesce(NEW.email, ''), '@', 1)
  );

  INSERT INTO public.profiles (user_id, display_name, email, approval_status, phone_number)
  VALUES (
    NEW.id,
    user_display_name,
    lower(coalesce(NEW.email, '')),
    CASE WHEN is_owner THEN 'approved' ELSE 'pending' END,
    phone_digits
  )
  ON CONFLICT (user_id) DO UPDATE
  SET email = EXCLUDED.email,
      phone_number = COALESCE(profiles.phone_number, EXCLUDED.phone_number),
      display_name = CASE WHEN profiles.display_name = '' THEN EXCLUDED.display_name ELSE profiles.display_name END;

  IF is_owner THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Allow all authenticated non-rejected clients to read shared libraries & active songs
DROP POLICY IF EXISTS "client_read_shared_libraries" ON public.song_libraries;
CREATE POLICY "client_read_shared_libraries" ON public.song_libraries
  FOR SELECT
  TO authenticated
  USING (
    NOT is_archived
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status != 'rejected'
    )
  );

DROP POLICY IF EXISTS "client_read_shared_songs" ON public.songs;
CREATE POLICY "client_read_shared_songs" ON public.songs
  FOR SELECT
  TO authenticated
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status != 'rejected'
    )
  );

-- 3. Extend songs with language, mood, and tags
ALTER TABLE public.songs
  ADD COLUMN IF NOT EXISTS language text,
  ADD COLUMN IF NOT EXISTS mood text,
  ADD COLUMN IF NOT EXISTS tags text[];

-- 4. Support multi-purpose selections (Wedding Event, DVD, Edited Videos) without duplicates per project & purpose
ALTER TABLE public.client_song_selections
  ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'Wedding Event',
  ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.client_song_selections
  DROP CONSTRAINT IF EXISTS client_song_selections_client_id_song_id_event_group_key;

ALTER TABLE public.client_song_selections
  DROP CONSTRAINT IF EXISTS client_song_selections_unique_project_purpose;

ALTER TABLE public.client_song_selections
  ADD CONSTRAINT client_song_selections_unique_project_purpose
  UNIQUE (client_id, song_id, event_group, purpose);

DROP POLICY IF EXISTS "client_update_own_selections" ON public.client_song_selections;
CREATE POLICY "client_update_own_selections" ON public.client_song_selections
  FOR UPDATE
  TO authenticated
  USING (client_id = auth.uid())
  WITH CHECK (client_id = auth.uid());

-- 5. Ensure client_custom_song_requests exists with strict per-client RLS
CREATE TABLE IF NOT EXISTS public.client_custom_song_requests (
  id text PRIMARY KEY,
  client_id uuid NOT NULL REFERENCES public.client_profiles(id) ON DELETE CASCADE,
  song_title text NOT NULL,
  artist_or_details text,
  event_group text NOT NULL,
  purpose text NOT NULL DEFAULT 'Wedding Event',
  notes text,
  youtube_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.client_custom_song_requests
  ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'Wedding Event';

ALTER TABLE public.client_custom_song_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "portal_admin_all_custom_requests" ON public.client_custom_song_requests;
CREATE POLICY "portal_admin_all_custom_requests" ON public.client_custom_song_requests
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "client_read_own_custom_requests" ON public.client_custom_song_requests;
CREATE POLICY "client_read_own_custom_requests" ON public.client_custom_song_requests
  FOR SELECT TO authenticated USING (client_id = auth.uid());

DROP POLICY IF EXISTS "client_write_own_custom_requests" ON public.client_custom_song_requests;
CREATE POLICY "client_write_own_custom_requests" ON public.client_custom_song_requests
  FOR INSERT TO authenticated WITH CHECK (client_id = auth.uid());

DROP POLICY IF EXISTS "client_delete_own_custom_requests" ON public.client_custom_song_requests;
CREATE POLICY "client_delete_own_custom_requests" ON public.client_custom_song_requests
  FOR DELETE TO authenticated USING (client_id = auth.uid());

-- 6. Update Team Portal read-only RPC to include purpose, thumbnail_url, and all non-rejected clients
DROP FUNCTION IF EXISTS public.get_team_client_song_selections();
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
  updated_at timestamptz,
  purpose text,
  thumbnail_url text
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
    COALESCE(s.youtube_url, s.audio_path) AS reference_url,
    false AS is_custom_request,
    css.notes AS notes,
    css.created_at AS updated_at,
    COALESCE(css.purpose, 'Wedding Event') AS purpose,
    s.thumbnail_url AS thumbnail_url
  FROM public.client_song_selections css
  JOIN public.client_profiles cp ON cp.id = css.client_id
  JOIN public.songs s ON s.id = css.song_id
  WHERE (
    public.has_role(auth.uid(), 'team_member')
    OR public.has_role(auth.uid(), 'admin')
  )
  AND cp.approval_status != 'rejected'

  UNION ALL

  SELECT
    ccr.id::text AS selection_id,
    cp.id AS client_id,
    cp.full_name AS client_name,
    cp.partner_name AS partner_name,
    cp.wedding_date AS wedding_date,
    ccr.event_group::text AS event_group,
    ccr.song_title AS song_title,
    ccr.artist_or_details AS artist_name,
    ccr.youtube_url AS reference_url,
    true AS is_custom_request,
    ccr.notes AS notes,
    ccr.created_at AS updated_at,
    COALESCE(ccr.purpose, 'Wedding Event') AS purpose,
    NULL::text AS thumbnail_url
  FROM public.client_custom_song_requests ccr
  JOIN public.client_profiles cp ON cp.id = ccr.client_id
  WHERE (
    public.has_role(auth.uid(), 'team_member')
    OR public.has_role(auth.uid(), 'admin')
  )
  AND cp.approval_status != 'rejected'
  ORDER BY updated_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_team_client_song_selections() TO authenticated;
