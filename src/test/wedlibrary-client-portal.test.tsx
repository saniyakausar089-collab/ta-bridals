import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ClientSongPortalExperience } from "@/components/client-portal/ClientSongPortalExperience";
import {
  SELECTION_PURPOSES,
  WEDDING_EVENT_GROUPS,
  type ClientProfile,
  type ClientSongSelectionItem,
  type SongItem,
} from "@/types/songLibrary";

const sampleClient: ClientProfile = {
  id: "client-wed-1",
  fullName: "Aanya",
  partnerName: "Kabir",
  email: "aanya.kabir@example.com",
  approvalStatus: "approved",
  assignedLibraryId: "lib-1",
  createdAt: "2026-12-01T00:00:00Z",
};

const sampleSongs: SongItem[] = [
  {
    id: "s-1",
    title: "London Thumakda",
    artist: "Labh Janjua",
    eventGroup: "Sangeet",
    language: "Hindi",
    mood: "Party",
    durationSeconds: 230,
    durationFormatted: "3:50",
    libraryId: "lib-1",
    thumbnailUrl: "https://example.com/sangeet.jpg",
    tags: ["Dance", "Reels"],
    createdAt: "2026-12-05T00:00:00Z",
  },
  {
    id: "s-2",
    title: "Kala Chashma",
    artist: "Amar Arshi",
    eventGroup: "Sangeet",
    language: "Punjabi",
    mood: "Upbeat",
    durationSeconds: 185,
    durationFormatted: "3:05",
    libraryId: "lib-1",
    tags: ["Party"],
    createdAt: "2026-12-04T00:00:00Z",
  },
  {
    id: "s-3",
    title: "Din Shagna Da",
    artist: "Jasleen Royal",
    eventGroup: "Bride Entry",
    language: "Punjabi",
    mood: "Emotional",
    durationSeconds: 210,
    durationFormatted: "3:30",
    libraryId: "lib-1",
    createdAt: "2026-12-03T00:00:00Z",
  },
];

describe("Wedlibrary-Style Client Portal Redesign", () => {
  it("displays image-based category cards with song counts and opens Category Detail Page on click", () => {
    const onTogglePlay = vi.fn();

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
        onTogglePlay={onTogglePlay}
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

    // Category cards on Home show exact counts
    expect(screen.getByText("2 Songs")).toBeInTheDocument();
    expect(screen.getByText("1 Song")).toBeInTheDocument();

    // Click Sangeet category card to open Category Detail Page
    fireEvent.click(screen.getByRole("button", { name: /Sangeet\s+2 Songs/i }));

    // Category Detail Page header, back navigation, and dynamic filter chips
    expect(screen.getByRole("button", { name: /Back to Categories/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sangeet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sangeet 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Party 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reels 1" })).toBeInTheDocument();

    // Both Sangeet songs appear in the list, Bride Entry song does not
    expect(screen.getByText("London Thumakda")).toBeInTheDocument();
    expect(screen.getByText("Kala Chashma")).toBeInTheDocument();
    expect(screen.queryByText("Din Shagna Da")).not.toBeInTheDocument();

    // Clicking a subcategory chip filters dynamically
    fireEvent.click(screen.getByRole("button", { name: "Reels 1" }));
    expect(screen.getByText("London Thumakda")).toBeInTheDocument();
    expect(screen.queryByText("Kala Chashma")).not.toBeInTheDocument();

    // Playback works from Category Detail row
    fireEvent.click(screen.getByRole("button", { name: /Play London Thumakda/i }));
    expect(onTogglePlay).toHaveBeenCalledWith(expect.objectContaining({ id: "s-1" }));

    // Back to Categories returns to full category grid
    fireEvent.click(screen.getByRole("button", { name: /Back to Categories/i }));
    expect(screen.getByText(/Browse All Categories/i)).toBeInTheDocument();
  });

  it("supports all 6 Video/Output Type options and preserves all existing Wedding Event options independently", () => {
    const onAddSelection = vi.fn(() => ({ added: true }));
    const selections: ClientSongSelectionItem[] = [
      { songId: "s-1", eventGroup: "Sangeet", purpose: "Reels" },
      { songId: "s-3", eventGroup: "Bride Entry", purpose: "Highlight" },
    ];

    render(
      <ClientSongPortalExperience
        session={sampleClient}
        songs={sampleSongs}
        loadingSongs={false}
        selections={selections}
        onAddSelection={onAddSelection}
        selectedSongIds={new Set(["s-1", "s-3"])}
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

    // Verify all 6 Video / Output Type options exist
    expect(SELECTION_PURPOSES).toEqual([
      "Wedding Event",
      "DVD",
      "Edited Videos",
      "Reels",
      "Highlight",
      "Teaser",
    ]);

    // Verify Dropdown A and Dropdown B on a song card work independently
    const purposeSelect = screen.getByLabelText("Purpose for Kala Chashma") as HTMLSelectElement;
    const eventSelect = screen.getByLabelText("Event for Kala Chashma") as HTMLSelectElement;

    for (const purpose of SELECTION_PURPOSES) {
      expect(Array.from(purposeSelect.options).some((o) => o.value === purpose)).toBe(true);
    }
    for (const evt of WEDDING_EVENT_GROUPS) {
      expect(Array.from(eventSelect.options).some((o) => o.value === evt)).toBe(true);
    }
    expect(Array.from(eventSelect.options).some((o) => o.value === "Custom Event")).toBe(true);

    fireEvent.change(purposeSelect, { target: { value: "Teaser" } });
    fireEvent.change(eventSelect, { target: { value: "Custom Event" } });

    const addButtons = screen.getAllByRole("button", { name: /Add to My Selection/i });
    fireEvent.click(addButtons[1]); // Kala Chashma
    expect(onAddSelection).toHaveBeenCalledWith("s-2", "Custom Event", "Teaser");

    // Verify My Selected Songs tab displays Reels & Highlight filter chips and groups
    fireEvent.click(screen.getByRole("tab", { name: /My Selected Songs/i }));
    expect(screen.getAllByText("Reels").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Highlight").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Teaser").length).toBeGreaterThan(0);
  });
});
