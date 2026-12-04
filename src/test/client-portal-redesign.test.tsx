import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ClientSongPortalExperience } from "@/components/client-portal/ClientSongPortalExperience";
import type { ClientProfile, SongItem } from "@/types/songLibrary";

const sampleClient: ClientProfile = {
  id: "client-1",
  fullName: "Mushtaq",
  partnerName: "Ayesha",
  email: "mushtaq@example.com",
  weddingDate: "2026-12-20",
  approvalStatus: "approved",
  assignedLibraryId: "lib-1",
  assignedLibraryIds: ["lib-1"],
  assignedLibraryNames: ["Royal Heritage"],
  createdAt: "2026-12-01T00:00:00Z",
};

const sampleSongs: SongItem[] = [
  {
    id: "song-1",
    title: "Din Shagna Da",
    artist: "Jasleen Royal",
    eventGroup: "Bride Entry",
    durationSeconds: 210,
    durationFormatted: "3:30",
    libraryId: "lib-1",
    youtubeVideoId: "abc12345678",
    youtubeUrl: "https://www.youtube.com/watch?v=abc12345678",
    createdAt: "2026-12-03T00:00:00Z",
  },
  {
    id: "song-2",
    title: "Gallan Goodiyaan",
    artist: "Yashita Sharma",
    eventGroup: "Haldi",
    durationSeconds: 240,
    durationFormatted: "4:00",
    libraryId: "lib-1",
    createdAt: "2026-12-02T00:00:00Z",
  },
];

describe("ClientSongPortalExperience", () => {
  it("renders Client Home with couple name, Top Songs, Categories, and Search", () => {
    render(
      <ClientSongPortalExperience
        session={sampleClient}
        songs={sampleSongs}
        loadingSongs={false}
        selectedSongIds={new Set(["song-1"])}
        onToggleSongSelect={() => {}}
        selectedLibraryFilter="all"
        onSelectLibraryFilter={() => {}}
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

    expect(screen.getByText(/Welcome, Mushtaq & Ayesha/i)).toBeInTheDocument();
    expect(screen.getByText("Din Shagna Da")).toBeInTheDocument();
    expect(screen.getByText("Gallan Goodiyaan")).toBeInTheDocument();

    // Search filters songs
    fireEvent.change(screen.getByPlaceholderText(/Search songs, artists/i), {
      target: { value: "Haldi" },
    });
    expect(screen.getByText("Gallan Goodiyaan")).toBeInTheDocument();
    expect(screen.queryByText("Din Shagna Da")).not.toBeInTheDocument();
  });

  it("validates YouTube URL and supports Manual song submission without YouTube link", async () => {
    const onAddCustomSong = vi.fn(async () => ({ success: true }));

    render(
      <ClientSongPortalExperience
        session={sampleClient}
        songs={sampleSongs}
        loadingSongs={false}
        selectedSongIds={new Set()}
        onToggleSongSelect={() => {}}
        selectedLibraryFilter="all"
        onSelectLibraryFilter={() => {}}
        playingSongId={null}
        onTogglePlay={() => {}}
        activeYouTubeVideoId={null}
        onOpenYouTube={() => {}}
        customSongRequests={[]}
        onAddCustomSong={onAddCustomSong}
        clientSelectionNotes=""
        onChangeNotes={() => {}}
        onSaveAllSelections={async () => {}}
        savingSelections={false}
        selectionNotice=""
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: /Add Your Own Song/i }));

    // Invalid YouTube URL rejected
    fireEvent.change(screen.getByPlaceholderText("https://www.youtube.com/watch?v=..."), {
      target: { value: "not-a-youtube-link" },
    });
    fireEvent.change(screen.getByPlaceholderText("e.g. Din Shagna Da"), {
      target: { value: "Test Song" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: /Add Song from YouTube/i })[1]);
    expect(
      screen.getByText(/Please enter a valid YouTube video or YouTube Music URL/i),
    ).toBeInTheDocument();

    // Valid YouTube URL accepted
    fireEvent.change(screen.getByPlaceholderText("https://www.youtube.com/watch?v=..."), {
      target: { value: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: /Add Song from YouTube/i })[1]);
    await waitFor(() => {
      expect(onAddCustomSong).toHaveBeenCalledTimes(1);
    });

    // Switch to Manual entry (no YouTube link required)
    fireEvent.click(screen.getByRole("button", { name: /Add Song Details Manually/i }));
    fireEvent.change(screen.getByPlaceholderText("e.g. Kudmayi"), {
      target: { value: "Kudmayi" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Submit Song Details/i }));
    await waitFor(() => {
      expect(onAddCustomSong).toHaveBeenCalledTimes(2);
    });
  });

  it("displays My Selected Songs organized by wedding event", () => {
    render(
      <ClientSongPortalExperience
        session={sampleClient}
        songs={sampleSongs}
        loadingSongs={false}
        selectedSongIds={new Set(["song-1", "song-2"])}
        onToggleSongSelect={() => {}}
        selectedLibraryFilter="all"
        onSelectLibraryFilter={() => {}}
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

    fireEvent.click(screen.getByRole("tab", { name: /My Selected Songs/i }));
    expect(screen.getByText("Bride Entry")).toBeInTheDocument();
    expect(screen.getByText("Haldi")).toBeInTheDocument();
    expect(screen.getByText("Din Shagna Da")).toBeInTheDocument();
    expect(screen.getByText("Gallan Goodiyaan")).toBeInTheDocument();
  });
});
