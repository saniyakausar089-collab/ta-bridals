-- =====================================================================
-- TA BRIDALS: RESTORE ADMIN APPROVAL FOR NEW CLIENT PORTAL ACCESS
-- Additive, non-destructive, idempotent migration.
-- Preserves all existing client accounts, profiles, approval statuses,
-- songs, selections, custom requests, library assignments, and staff roles.
-- =====================================================================

-- 1. Restore pending-only self-insert policy on client_profiles
DROP POLICY IF EXISTS "client_insert_own_profile" ON public.client_profiles;
DROP POLICY IF EXISTS "client_insert_pending_profile" ON public.client_profiles;
CREATE POLICY "client_insert_own_profile" ON public.client_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    id = auth.uid()
    AND approval_status = 'pending'
    AND public.is_client_signup_user(auth.uid())
  );

-- Restrict client self-updates to approved clients only (field-level trigger
-- trg_guard_client_profile_update still blocks approval_status/rejection_reason changes)
DROP POLICY IF EXISTS "client_update_own_profile" ON public.client_profiles;
CREATE POLICY "client_update_own_profile" ON public.client_profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() AND approval_status = 'approved')
  WITH CHECK (id = auth.uid() AND approval_status = 'approved');

-- 2. Update handle_new_user() so newly registered client signups start as 'pending'
--    Existing client_profiles rows are NOT modified (ON CONFLICT preserves existing approval_status).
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
      'pending',
      phone_digits
    )
    ON CONFLICT (id) DO UPDATE
    SET phone = COALESCE(client_profiles.phone, EXCLUDED.phone),
        email = COALESCE(client_profiles.email, EXCLUDED.email);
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

-- 3. Enforce approval_status = 'approved' across all Client Song Portal RLS policies
--    so pending or rejected clients cannot access libraries, songs, selections,
--    custom song requests, or song audio even via direct API calls.

DROP POLICY IF EXISTS "client_read_shared_libraries" ON public.song_libraries;
CREATE POLICY "client_read_shared_libraries" ON public.song_libraries
  FOR SELECT
  TO authenticated
  USING (
    NOT is_archived
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_read_shared_songs" ON public.songs;
CREATE POLICY "client_read_shared_songs" ON public.songs
  FOR SELECT
  TO authenticated
  USING (
    COALESCE(is_active, true) = true
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_read_own_assignment" ON public.client_library_assignments;
CREATE POLICY "client_read_own_assignment" ON public.client_library_assignments
  FOR SELECT
  TO authenticated
  USING (
    client_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_read_own_selections" ON public.client_song_selections;
CREATE POLICY "client_read_own_selections" ON public.client_song_selections
  FOR SELECT
  TO authenticated
  USING (
    client_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_write_own_selections" ON public.client_song_selections;
CREATE POLICY "client_write_own_selections" ON public.client_song_selections
  FOR INSERT
  TO authenticated
  WITH CHECK (
    client_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_update_own_selections" ON public.client_song_selections;
CREATE POLICY "client_update_own_selections" ON public.client_song_selections
  FOR UPDATE
  TO authenticated
  USING (
    client_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  )
  WITH CHECK (
    client_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_delete_own_selections" ON public.client_song_selections;
CREATE POLICY "client_delete_own_selections" ON public.client_song_selections
  FOR DELETE
  TO authenticated
  USING (
    client_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_read_own_custom_requests" ON public.client_custom_song_requests;
CREATE POLICY "client_read_own_custom_requests" ON public.client_custom_song_requests
  FOR SELECT
  TO authenticated
  USING (
    client_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_write_own_custom_requests" ON public.client_custom_song_requests;
CREATE POLICY "client_write_own_custom_requests" ON public.client_custom_song_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    client_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_delete_own_custom_requests" ON public.client_custom_song_requests;
CREATE POLICY "client_delete_own_custom_requests" ON public.client_custom_song_requests
  FOR DELETE
  TO authenticated
  USING (
    client_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "client_audio_read" ON storage.objects;
CREATE POLICY "client_audio_read" ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'songs-audio'
    AND (
      public.is_admin()
      OR public.is_approved_user(auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.client_profiles cp
        WHERE cp.id = auth.uid()
          AND cp.approval_status = 'approved'
      )
    )
  );
