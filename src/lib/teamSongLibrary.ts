import { supabase } from "@/integrations/supabase/client";
import { songLibraryConfig } from "@/config/songLibraryConfig";

export interface TeamClientSongSelectionItem {
  selectionId: string;
  clientId: string;
  clientName: string;
  partnerName: string | null;
  weddingDate: string | null;
  eventGroup: string;
  songTitle: string;
  artistName: string | null;
  referenceUrl: string | null;
  isCustomRequest: boolean;
  notes: string | null;
  updatedAt: string | null;
  purpose: string;
  thumbnailUrl: string | null;
}

/**
 * Strictly READ-ONLY fetcher for client-selected wedding songs in the Team Portal.
 * - Uses the `get_team_client_song_selections` RPC in Supabase mode.
 * - Never generates fake/demo song selections when none exist.
 * - Never exposes private client contact info (email, phone).
 */
export async function fetchTeamClientSongSelections(): Promise<{
  items: TeamClientSongSelectionItem[];
  error?: string;
}> {
  if (!songLibraryConfig.isMockMode) {
    try {
      const { data, error } = await (supabase.rpc as any)("get_team_client_song_selections");
      if (!error && Array.isArray(data)) {
        return {
          items: data.map((row: any) => ({
            selectionId: String(row.selection_id),
            clientId: String(row.client_id),
            clientName: row.client_name || "Client Project",
            partnerName: row.partner_name || null,
            weddingDate: row.wedding_date || null,
            eventGroup: row.event_group || "General",
            songTitle: row.song_title || "Untitled Song",
            artistName: row.artist_name || null,
            referenceUrl: row.reference_url || null,
            isCustomRequest: Boolean(row.is_custom_request),
            notes: row.notes || null,
            updatedAt: row.updated_at || null,
            purpose: row.purpose || "Wedding Event",
            thumbnailUrl: row.thumbnail_url || null,
          })),
        };
      }
      if (error) {
        return { items: [], error: error.message };
      }
    } catch (err) {
      return {
        items: [],
        error: err instanceof Error ? err.message : "Failed to load client song selections.",
      };
    }
  }

  // In mock mode / offline cache, read ONLY real saved selections from localStorage (never fake data)
  if (typeof window !== "undefined") {
    try {
      const selRaw = localStorage.getItem("ta_bridals_mock_client_selections");
      const customRaw = localStorage.getItem("ta_bridals_mock_client_custom_songs");
      const profilesRaw = localStorage.getItem("ta_bridals_mock_client_profiles");
      const songsRaw = localStorage.getItem("ta_bridals_mock_songs");

      const profiles: any[] = profilesRaw ? JSON.parse(profilesRaw) : [];
      const songs: any[] = songsRaw ? JSON.parse(songsRaw) : [];
      const songMap = new Map(songs.map((s) => [s.id, s]));
      const profileMap = new Map(profiles.map((p) => [p.id, p]));

      const items: TeamClientSongSelectionItem[] = [];

      if (selRaw) {
        const selMap = JSON.parse(selRaw) as Record<string, any>;
        for (const [clientId, entry] of Object.entries(selMap)) {
          const profile = profileMap.get(clientId);
          const list = Array.isArray(entry) ? entry : entry?.selections || [];
          for (let i = 0; i < list.length; i++) {
            const s = list[i];
            const song = songMap.get(s.songId);
            if (!song) continue;
            items.push({
              selectionId: `${clientId}-${s.songId}-${i}`,
              clientId,
              clientName: profile?.fullName || "Wedding Client",
              partnerName: profile?.partnerName || null,
              weddingDate: profile?.weddingDate || null,
              eventGroup: s.eventGroup || "General",
              songTitle: song.title || "Untitled Song",
              artistName: song.artist || null,
              referenceUrl: song.youtubeUrl || song.audioUrl || null,
              isCustomRequest: false,
              notes: entry?.notes || null,
              updatedAt: null,
              purpose: s.purpose || "Wedding Event",
              thumbnailUrl: song.thumbnailUrl || null,
            });
          }
        }
      }

      if (customRaw) {
        const customMap = JSON.parse(customRaw) as Record<string, any[]>;
        for (const [clientId, list] of Object.entries(customMap)) {
          const profile = profileMap.get(clientId);
          for (const req of Array.isArray(list) ? list : []) {
            items.push({
              selectionId: req.id || `${clientId}-custom-${req.songTitle}`,
              clientId,
              clientName: profile?.fullName || "Wedding Client",
              partnerName: profile?.partnerName || null,
              weddingDate: profile?.weddingDate || null,
              eventGroup: req.eventGroup || "General",
              songTitle: req.songTitle || "Custom Request",
              artistName: req.artistName || null,
              referenceUrl: req.referenceUrl || null,
              isCustomRequest: true,
              notes: req.notes || null,
              updatedAt: req.createdAt || null,
              purpose: req.purpose || "Wedding Event",
              thumbnailUrl: null,
            });
          }
        }
      }

      return { items };
    } catch {
      return { items: [] };
    }
  }

  return { items: [] };
}
