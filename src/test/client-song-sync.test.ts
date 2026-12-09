import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/config/songLibraryConfig", () => ({
  songLibraryConfig: {
    isMockMode: true,
    apiBaseUrl: "https://api.tabridals.internal",
    audioStorageBaseUrl: "https://media.tabridals.internal/songs",
    playbackTokenExpirySeconds: 3600,
    maxUploadSizeMb: 50,
    supportedAudioTypes: ["audio/mpeg", "audio/mp3", "audio/wav", "audio/aac", "audio/m4a"],
  },
}));

import {
  addSongToLibrary,
  clientSignOut,
  clientSignUp,
  createSongLibrary,
  getClientCompleteSelections,
  getClientSelections,
  saveClientSelections,
} from "@/lib/songLibraryService";
import { fetchTeamClientSongSelections } from "@/lib/teamSongLibrary";

describe("Client Song Selections Sync (Client -> DB -> Admin & Editor)", () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await clientSignOut();
  });

  it("syncs Haldi/Wedding Event, Reception/DVD, and Sangeet/Edited Videos selections to Admin and Team/Editor views with strict client isolation", async () => {
    const libRes = await createSongLibrary("Sync Test Library", "Curated tracks");
    expect(libRes.success).toBe(true);
    const libId = libRes.library!.id;

    const song1 = await addSongToLibrary({
      libraryId: libId,
      title: "Haldi Song One",
      artist: "Artist A",
      eventGroup: "Haldi",
      durationSeconds: 180,
      durationFormatted: "3:00",
    });
    const song2 = await addSongToLibrary({
      libraryId: libId,
      title: "Reception Song Two",
      artist: "Artist B",
      eventGroup: "Reception",
      durationSeconds: 210,
      durationFormatted: "3:30",
    });
    const song3 = await addSongToLibrary({
      libraryId: libId,
      title: "Sangeet Song Three",
      artist: "Artist C",
      eventGroup: "Sangeet",
      durationSeconds: 200,
      durationFormatted: "3:20",
    });

    // Register Client A and Client B
    const clientA = await clientSignUp({
      email: "client.a@example.com",
      password: "Password123",
    });
    expect(clientA.success).toBe(true);
    const clientAId = clientA.client!.id;

    await clientSignOut();
    const clientB = await clientSignUp({
      email: "client.b@example.com",
      password: "Password123",
    });
    expect(clientB.success).toBe(true);
    const clientBId = clientB.client!.id;

    // TEST 1, 2, 3, 4: Client A saves 3 selections with distinct events & purposes
    const saveA = await saveClientSelections(
      [
        { songId: song1.song!.id, eventGroup: "Haldi", purpose: "Wedding Event" },
        { songId: song2.song!.id, eventGroup: "Reception", purpose: "DVD" },
        { songId: song3.song!.id, eventGroup: "Sangeet", purpose: "Edited Videos" },
      ],
      clientAId,
      "Keep Haldi upbeat",
    );
    expect(saveA.success).toBe(true);

    // Client B saves a separate selection
    const saveB = await saveClientSelections(
      [{ songId: song2.song!.id, eventGroup: "Reception", purpose: "Reels" }],
      clientBId,
    );
    expect(saveB.success).toBe(true);

    // TEST 5: Admin retrieves Client A's complete selections
    const adminA = await getClientCompleteSelections(clientAId);
    expect(adminA.selections).toHaveLength(3);
    expect(adminA.notes).toBe("Keep Haldi upbeat");
    expect(adminA.selections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventGroup: "Haldi",
          purpose: "Wedding Event",
          song: expect.objectContaining({ title: "Haldi Song One" }),
        }),
        expect.objectContaining({
          eventGroup: "Reception",
          purpose: "DVD",
          song: expect.objectContaining({ title: "Reception Song Two" }),
        }),
        expect.objectContaining({
          eventGroup: "Sangeet",
          purpose: "Edited Videos",
          song: expect.objectContaining({ title: "Sangeet Song Three" }),
        }),
      ]),
    );

    // TEST 8: Client B's Reels selection does not leak into Client A's Admin view
    expect(adminA.selections.some((s) => s.purpose === "Reels")).toBe(false);
    const adminB = await getClientCompleteSelections(clientBId);
    expect(adminB.selections).toHaveLength(1);
    expect(adminB.selections[0]?.purpose).toBe("Reels");

    // TEST 6 & 7: Editor/Team Portal retrieves project selections and persists across refresh
    const teamRes = await fetchTeamClientSongSelections();
    const teamAItems = teamRes.items.filter((item) => item.clientId === clientAId);
    expect(teamAItems).toHaveLength(3);
    expect(teamAItems.map((i) => `${i.songTitle}:${i.eventGroup}:${i.purpose}`)).toEqual(
      expect.arrayContaining([
        "Haldi Song One:Haldi:Wedding Event",
        "Reception Song Two:Reception:DVD",
        "Sangeet Song Three:Sangeet:Edited Videos",
      ]),
    );

    const refreshedClientA = await getClientSelections(clientAId);
    expect(refreshedClientA).toHaveLength(3);
  });
});
