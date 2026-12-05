-- =====================================================================
-- TA BRIDALS: FIX CLIENT 10-DIGIT MOBILE NUMBER LOGIN RESOLUTION
-- Non-destructive, idempotent migration. Does not modify any existing
-- user records, passwords, or approval statuses.
-- =====================================================================

-- Restore client-first mobile resolution in get_client_auth_email(p_phone)
-- so client_profiles and client auth.users are checked BEFORE studio profiles,
-- and formatted phone numbers (+91 / spaces / dashes) or empty email strings
-- never break 10-digit mobile login.
CREATE OR REPLACE FUNCTION public.get_client_auth_email(p_phone text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_digits text;
  v_email text;
BEGIN
  IF p_phone IS NULL THEN
    RETURN NULL;
  END IF;

  v_digits := regexp_replace(p_phone, '\D', '', 'g');
  IF length(v_digits) = 12 AND v_digits LIKE '91%' THEN
    v_digits := substring(v_digits from 3);
  ELSIF length(v_digits) = 11 AND v_digits LIKE '0%' THEN
    v_digits := substring(v_digits from 2);
  ELSIF length(v_digits) > 10 THEN
    v_digits := substring(v_digits from length(v_digits) - 9);
  END IF;

  IF length(v_digits) != 10 THEN
    RETURN NULL;
  END IF;

  -- 1. Check client_profiles first (normalized last-10-digit comparison, non-empty email)
  SELECT lower(trim(email)) INTO v_email
  FROM public.client_profiles
  WHERE nullif(trim(email), '') IS NOT NULL
    AND phone IS NOT NULL
    AND right(regexp_replace(phone, '\D', '', 'g'), 10) = v_digits
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_email IS NOT NULL THEN
    RETURN v_email;
  END IF;

  -- 2. Check auth.users for client accounts (any phone/metadata field)
  SELECT lower(trim(u.email)) INTO v_email
  FROM auth.users u
  WHERE nullif(trim(u.email), '') IS NOT NULL
    AND (
      coalesce(u.raw_user_meta_data->>'signup_type', '') = 'client'
      OR EXISTS (SELECT 1 FROM public.client_profiles cp WHERE cp.id = u.id)
    )
    AND (
      (u.phone IS NOT NULL AND right(regexp_replace(u.phone, '\D', '', 'g'), 10) = v_digits)
      OR (u.raw_user_meta_data->>'phone' IS NOT NULL AND right(regexp_replace(u.raw_user_meta_data->>'phone', '\D', '', 'g'), 10) = v_digits)
      OR (u.raw_user_meta_data->>'phone_number' IS NOT NULL AND right(regexp_replace(u.raw_user_meta_data->>'phone_number', '\D', '', 'g'), 10) = v_digits)
      OR (u.raw_user_meta_data->>'mobile' IS NOT NULL AND right(regexp_replace(u.raw_user_meta_data->>'mobile', '\D', '', 'g'), 10) = v_digits)
    )
  ORDER BY u.created_at DESC
  LIMIT 1;

  IF v_email IS NOT NULL THEN
    RETURN v_email;
  END IF;

  -- 3. Fallback to general phone resolution
  RETURN public.resolve_auth_email_by_phone(v_digits);
END;
$$;

REVOKE ALL ON FUNCTION public.get_client_auth_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_client_auth_email(text) TO anon, authenticated, service_role;
