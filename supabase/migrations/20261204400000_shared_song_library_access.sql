-- =====================================================================
-- TA BRIDALS: SHARED SONG LIBRARY ACCESS FOR APPROVED CLIENTS
-- Additive, non-destructive migration. Preserves all existing records.
-- =====================================================================

-- Allow all approved clients to read non-archived song libraries
DROP POLICY IF EXISTS "client_read_assigned_library" ON public.song_libraries;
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

-- Allow all approved clients to read all active songs in shared libraries
DROP POLICY IF EXISTS "client_read_assigned_songs" ON public.songs;
DROP POLICY IF EXISTS "client_read_shared_songs" ON public.songs;
CREATE POLICY "client_read_shared_songs" ON public.songs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.client_profiles cp
      WHERE cp.id = auth.uid()
        AND cp.approval_status = 'approved'
    )
  );
