import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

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
  approveClient,
  archiveSongLibrary,
  clientLogin,
  clientSignOut,
  clientSignUp,
  createSongLibrary,
  getAllSharedSongs,
  getClientCompleteSelections,
  getClientSelections,
  getSharedSongLibraries,
  saveClientSelections,
} from "@/lib/songLibraryService";
import { fetchTeamClientSongSelections } from "@/lib/teamSongLibrary";
import { ClientSongPortalExperience } from "@/components/client-portal/ClientSongPortalExperience";
import { TeamSongLibraryView } from "@/components/team-portal/TeamSongLibraryView";
import type { ClientProfile, ClientSongSelectionItem, SelectionPurpose, SongItem, WeddingEventGroup } from "@/types/songLibrary";

describe("TA Bridals - Complete Client Song Selection Portal Workflow", () => {
  beforeEach(async () => {
    localStorage.clear();
    await clientSignOut();
  });

  it("1. Creates pending client on signup, requires admin approval, and isolates projects", async () => {
    const signupA = await clientSignUp({
      fullName: "Zoya",
      partnerName: "Ayaan",
      email: "zoya.ayaan@example.com",
      phone: "9876500001",
      weddingDate: "2026-12-22",
      password: "Password123!",
      confirmPassword: "Password123!",
    });
    expect(signupA.success).toBe(true);
    expect(signupA.client?.approvalStatus).toBe("pending");

    const signupB = await clientSignUp({
      fullName: "Hina",
      partnerName: "Bilal",
      email: "hina.bilal@example.com",
      phone: "9876500002",
      weddingDate: "2026-12-25",
      password: "Password123!",
      confirmPassword: "Password123!",
    });
    expect(signupB.success).toBe(true);
    expect(signupB.client?.approvalStatus).toBe("pending");

    await approveClient(signupA.client!.id);
    await approveClient(signupB.client!.id);

    // Save distinct selections for Client A and Client B
    await saveClientSelections(
      [
        { songId: "song-1", eventGroup: "Haldi", purpose: "Wedding Event" },
        { songId: "song-1", eventGroup: "Wedding Highlights", purpose: "DVD" },
        { songId: "song-1", eventGroup: "Wedding Highlights", purpose: "DVD" }, // duplicate should be deduped
      ],
      signupA.client!.id,
      "Play during grand entry",
    );

    await saveClientSelections(
      [{ songId: "song-2", eventGroup: "Nikah", purpose: "Edited Videos" }],
      signupB.client!.id,
    );

    // Logout & re-login Client A
    await clientSignOut();
    const loginA = await clientLogin("9876500001", "Password123!");
    expect(loginA.success).toBe(true);
    expect(loginA.client?.approvalStatus).toBe("approved");

    const selectionsA = await getClientSelections(signupA.client!.id);
    expect(selectionsA).toHaveLength(2);
    expect(selectionsA.map((s) => s.purpose)).toEqual(["Wedding Event", "DVD"]);

    const selectionsB = await getClientSelections(signupB.client!.id);
    expect(selectionsB).toHaveLength(1);
    expect(selectionsB[0].eventGroup).toBe("Nikah");
    expect(selectionsB[0].purpose).toBe("Edited Videos");
  });

  it("2. Supports language, mood, category filters, audio preview, and multi-purpose selections", () => {
    const client: ClientProfile = {
      id: "client-ui-1",
      fullName: "Amina",
      partnerName: "Farhan",
      email: "amina@example.com",
      approvalStatus: "approved",
      assignedLibraryId: "lib-1",
      createdAt: "2026-12-01T00:00:00Z",
    };

    const songs: SongItem[] = [
      {
        id: "s-nikah",
        title: "Kun Faya Kun",
        artist: "A.R. Rahman",
        eventGroup: "Nikah",
        language: "Urdu",
        mood: "Soulful",
        durationSeconds: 300,
        durationFormatted: "5:00",
        libraryId: "lib-1",
        thumbnailUrl: "https://example.com/kun.jpg",
        createdAt: "2026-12-02T00:00:00Z",
      },
      {
        id: "s-haldi",
        title: "Navrai Majhi",
        artist: "Sunidhi Chauhan",
        eventGroup: "Haldi",
        language: "Marathi",
        mood: "Upbeat",
        durationSeconds: 210,
        durationFormatted: "3:30",
        libraryId: "lib-1",
        thumbnailUrl: "https://example.com/haldi.jpg",
        createdAt: "2026-12-03T00:00:00Z",
      },
    ];

    const selections: ClientSongSelectionItem[] = [
      { songId: "s-nikah", eventGroup: "Nikah", purpose: "Wedding Event" },
      { songId: "s-nikah", eventGroup: "Wedding Highlights", purpose: "DVD" },
    ];
    const onAddSelection = vi.fn(() => ({ added: true }));
    const onRemoveSelection = vi.fn();

    render(
      <ClientSongPortalExperience
        session={client}
        songs={songs}
        loadingSongs={false}
        selections={selections}
        onAddSelection={onAddSelection}
        onRemoveSelection={onRemoveSelection}
        selectedSongIds={new Set(["s-nikah"])}
        onToggleSongSelect={() => {}}
        selectedLibraryFilter="all"
        onSelectLibraryFilter={() => {}}
        playingSongId="s-nikah"
        isAudioPlaying={true}
        audioCurrentTime={45}
        audioDuration={300}
        onTogglePlay={() => {}}
        activeYouTubeVideoId={null}
        onOpenYouTube={() => {}}
        customSongRequests={[]}
        onAddCustomSong={async () => ({ success: true })}
        clientSelectionNotes=""
        onChangeNotes={() => {}}
        onSaveAllSelections={async () => {}}
        savingSelections={false}
        selectionNotice=""
      />,
    );

    // Persistent audio player visible for playing song
    expect(screen.getByRole("region", { name: "Audio Player" })).toBeInTheDocument();

    // Filter by language "Urdu"
    fireEvent.change(screen.getByLabelText("Filter by language"), {
      target: { value: "Urdu" },
    });
    expect(screen.getAllByText("Kun Faya Kun").length).toBeGreaterThan(0);
    expect(screen.queryByText("Navrai Majhi")).not.toBeInTheDocument();

    // Reset language and filter by mood "Upbeat"
    fireEvent.change(screen.getByLabelText("Filter by language"), {
      target: { value: "all" },
    });
    fireEvent.change(screen.getByLabelText("Filter by mood"), {
      target: { value: "Upbeat" },
    });
    expect(screen.getByText("Navrai Majhi")).toBeInTheDocument();
    // Only the persistent audio player bar still shows Kun Faya Kun, not the filtered song grid
    expect(screen.getAllByText("Kun Faya Kun")).toHaveLength(1);

    // Reset mood and select Navrai Majhi for Edited Videos
    fireEvent.change(screen.getByLabelText("Filter by mood"), {
      target: { value: "all" },
    });
    fireEvent.change(screen.getByLabelText("Purpose for Navrai Majhi"), {
      target: { value: "Edited Videos" },
    });
    const addButtons = screen.getAllByRole("button", { name: /Add to My Selection/i });
    fireEvent.click(addButtons[addButtons.length - 1]);
    expect(onAddSelection).toHaveBeenCalledWith("s-haldi", "Haldi", "Edited Videos");

    // Check My Selected Songs tab groups by Purpose and allows removing
    fireEvent.click(screen.getByRole("tab", { name: /My Selected Songs/i }));
    expect(screen.getAllByText("DVD").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Wedding Event").length).toBeGreaterThan(0);

    const removeButtons = screen.getAllByRole("button", { name: /Remove Kun Faya Kun/i });
    fireEvent.click(removeButtons[0]);
    expect(onRemoveSelection).toHaveBeenCalledWith("s-nikah", "Nikah", "Wedding Event");
  });

  it("3. Syncs Admin-added songs and client selections to Admin & Team Portal", async () => {
    const libRes = await createSongLibrary(
      "Nikah & Ruksati Classics",
      "Curated melodies",
    );
    expect(libRes.success).toBe(true);

    const songRes = await addSongToLibrary({
      libraryId: libRes.library!.id,
      title: "Afreen Afreen",
      artist: "Rahat Fateh Ali Khan",
      eventGroup: "Ruksati",
      language: "Urdu",
      mood: "Emotional",
    });
    expect(songRes.success).toBe(true);

    const clientRes = await clientSignUp({
      fullName: "Sana",
      partnerName: "Tariq",
      email: "sana.tariq@example.com",
      phone: "9876500009",
      weddingDate: "2026-12-30",
      password: "Password123!",
      confirmPassword: "Password123!",
    });
    expect(clientRes.success).toBe(true);

    await saveClientSelections(
      [
        { songId: songRes.song!.id, eventGroup: "Ruksati", purpose: "Wedding Event" },
        { songId: songRes.song!.id, eventGroup: "Cinematic Videos", purpose: "Edited Videos" },
      ],
      clientRes.client!.id,
    );

    // Admin view sees both selections with purposes
    const adminSummary = await getClientCompleteSelections(clientRes.client!.id);
    expect(adminSummary.selections).toHaveLength(2);
    expect(adminSummary.selections.map((s) => s.purpose)).toEqual([
      "Wedding Event",
      "Edited Videos",
    ]);

    // Team Portal fetcher & view sees selections and filters by purpose
    const teamData = await fetchTeamClientSongSelections();
    expect(teamData.items.some((i) => i.songTitle === "Afreen Afreen" && i.purpose === "Edited Videos")).toBe(true);

    render(<TeamSongLibraryView />);
    await waitFor(() => {
      expect(screen.getAllByText("Afreen Afreen").length).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByLabelText("Filter by purpose"), {
      target: { value: "Edited Videos" },
    });
    expect(screen.getAllByText("Afreen Afreen")).toHaveLength(1);
    expect(screen.getByText("Cinematic Videos (1)")).toBeInTheDocument();
  });

  it("4. Syncs multiple active Admin libraries as categories, hides archived libraries, and isolates songs per library", async () => {
    const lib1 = await createSongLibrary("01 Manja Ceremony", "Yellow ceremony tracks");
    const lib2 = await createSongLibrary("02 Nikah Classics", "Soulful nikah tracks");
    const lib3 = await createSongLibrary("03 Archived Collection", "Hidden");
    expect(lib1.success && lib2.success && lib3.success).toBe(true);

    await archiveSongLibrary(lib3.library!.id, true);

    await addSongToLibrary({
      libraryId: lib1.library!.id,
      title: "Manja Dhol",
      artist: "Studio Artist 1",
      eventGroup: "Haldi",
    });
    await addSongToLibrary({
      libraryId: lib2.library!.id,
      title: "Nikah Qawwali",
      artist: "Studio Artist 2",
      eventGroup: "Nikah",
    });

    const sharedLibs = await getSharedSongLibraries();
    const sharedSongs = await getAllSharedSongs();
    expect(sharedLibs.libraries.some((l) => l.name === "01 Manja Ceremony")).toBe(true);
    expect(sharedLibs.libraries.some((l) => l.name === "02 Nikah Classics")).toBe(true);
    expect(sharedLibs.libraries.some((l) => l.name === "03 Archived Collection")).toBe(false);

    let selectedLib = "all";
    const client: ClientProfile = {
      id: "client-libs-1",
      fullName: "Zara",
      email: "zara@example.com",
      approvalStatus: "approved",
      assignedLibraryId: null,
      createdAt: "2026-12-05T00:00:00Z",
    };

    const { rerender } = render(
      <ClientSongPortalExperience
        session={client}
        songs={sharedSongs}
        libraries={sharedLibs.libraries}
        loadingSongs={false}
        selectedSongIds={new Set()}
        onToggleSongSelect={() => {}}
        selectedLibraryFilter={selectedLib}
        onSelectLibraryFilter={(id) => {
          selectedLib = id;
        }}
        playingSongId={null}
        onTogglePlay={() => {}}
        activeYouTubeVideoId={null}
        onOpenYouTube={() => {}}
        customSongRequests={[]}
        onAddCustomSong={async () => ({ success: true })}
        clientSelectionNotes=""
        onChangeNotes={() => {}}
        onSaveAllSelections={async () => {}}
        savingSelections={false}
        selectionNotice=""
      />,
    );

    expect(screen.getByText("01 Manja Ceremony")).toBeInTheDocument();
    expect(screen.getByText("02 Nikah Classics")).toBeInTheDocument();
    expect(screen.queryByText("03 Archived Collection")).not.toBeInTheDocument();

    // Click "01 Manja Ceremony" category card -> switches to categories & filters to lib1 only
    fireEvent.click(screen.getByText("01 Manja Ceremony"));
    rerender(
      <ClientSongPortalExperience
        session={client}
        songs={sharedSongs}
        libraries={sharedLibs.libraries}
        loadingSongs={false}
        selectedSongIds={new Set()}
        onToggleSongSelect={() => {}}
        selectedLibraryFilter={selectedLib}
        onSelectLibraryFilter={(id) => {
          selectedLib = id;
        }}
        playingSongId={null}
        onTogglePlay={() => {}}
        activeYouTubeVideoId={null}
        onOpenYouTube={() => {}}
        customSongRequests={[]}
        onAddCustomSong={async () => ({ success: true })}
        clientSelectionNotes=""
        onChangeNotes={() => {}}
        onSaveAllSelections={async () => {}}
        savingSelections={false}
        selectionNotice=""
      />,
    );

    expect(screen.getByText("Manja Dhol")).toBeInTheDocument();
    expect(screen.queryByText("Nikah Qawwali")).not.toBeInTheDocument();
  });
});
