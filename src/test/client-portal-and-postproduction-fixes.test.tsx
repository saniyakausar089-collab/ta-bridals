import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { formatClientAuthError } from "@/lib/songLibraryService";
import { searchYouTubeServer } from "@/lib/youtubeService.server";
import {
  computeDeliverableStatusCounts,
  normalizeDeliverableStatus,
  type PostProductionDeliverable,
} from "@/lib/postProduction";
import { ClientSongPortalExperience } from "@/components/client-portal/ClientSongPortalExperience";
import type { ClientProfile } from "@/types/songLibrary";

describe("TA Bridals - Client Portal & Post-Production Fixes", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe("Task 2: Compromised-password & auth error handling", () => {
    it("maps Supabase data breach / weak_password errors clearly on signup and login", () => {
      const signupErr = formatClientAuthError(
        { code: "weak_password", message: "Password has been found in a data breach" },
        "signup",
      );
      expect(signupErr.message).toMatch(/known data breach/i);
      expect(signupErr.requiresPasswordReset).toBeUndefined();

      const loginErr = formatClientAuthError(
        { code: "weak_password", message: "Password has been found in a data breach" },
        "login",
      );
      expect(loginErr.message).toMatch(/leaked-password protection/i);
      expect(loginErr.requiresPasswordReset).toBe(true);
    });
  });

  describe("Task 3: Official YouTube Search API integration", () => {
    it("reports missing YOUTUBE_API_KEY safely outside test fallback when requested", async () => {
      const prevVitest = process.env.VITEST;
      const prevNodeEnv = process.env.NODE_ENV;
      const prevKey = process.env.YOUTUBE_API_KEY;
      try {
        delete process.env.VITEST;
        process.env.NODE_ENV = "production";
        delete process.env.YOUTUBE_API_KEY;

        const res = await searchYouTubeServer("din shagna da unique query 999", 5);
        expect(res.success).toBe(false);
        expect(res.missingApiKey).toBe(true);
        expect(res.error).toMatch(/YOUTUBE_API_KEY/i);
      } finally {
        if (prevVitest !== undefined) process.env.VITEST = prevVitest;
        if (prevNodeEnv !== undefined) process.env.NODE_ENV = prevNodeEnv;
        if (prevKey !== undefined) process.env.YOUTUBE_API_KEY = prevKey;
      }
    });

    it("allows client to search YouTube and add a track to their private project without altering studio library", async () => {
      const client: ClientProfile = {
        id: "client-yt-1",
        fullName: "Nadia",
        partnerName: "Zain",
        email: "nadia@example.com",
        approvalStatus: "approved",
        assignedLibraryId: null,
        createdAt: "2026-12-05T00:00:00Z",
      };

      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          results: [
            {
              videoId: "vid12345678",
              title: "Afreen Afreen Acoustic",
              channelName: "Coke Studio",
              thumbnailUrl: "https://img.youtube.com/vi/vid12345678/hqdefault.jpg",
              youtubeUrl: "https://www.youtube.com/watch?v=vid12345678",
            },
          ],
        }),
      });
      vi.stubGlobal("fetch", fetchMock);

      const onAddCustomSong = vi.fn(async () => ({ success: true }));

      try {
        render(
          <ClientSongPortalExperience
            session={client}
            songs={[]}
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
        fireEvent.click(screen.getByRole("button", { name: "Search YouTube" }));

        fireEvent.change(screen.getByPlaceholderText(/Search song title, artist, or movie/i), {
          target: { value: "Afreen Afreen" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Search" }));

        await waitFor(() => {
          expect(screen.getByText("Afreen Afreen Acoustic")).toBeInTheDocument();
        });

        fireEvent.change(screen.getByLabelText("Searched YouTube Wedding Event"), {
          target: { value: "Nikah" },
        });
        fireEvent.change(screen.getByLabelText("Searched YouTube Purpose"), {
          target: { value: "Edited Videos" },
        });

        fireEvent.click(screen.getByRole("button", { name: /Select Song/i }));
        await waitFor(() => {
          expect(onAddCustomSong).toHaveBeenCalledWith({
            songTitle: "Afreen Afreen Acoustic",
            artistOrDetails: "Coke Studio",
            eventGroup: "Nikah",
            purpose: "Edited Videos",
            youtubeUrl: "https://www.youtube.com/watch?v=vid12345678",
          });
        });
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe("Task 5: Real Post-Production status normalization & counts", () => {
    it("normalizes status variants and tracks Assigned -> In Progress -> Completed accurately", () => {
      expect(normalizeDeliverableStatus("in_progress")).toBe("In Progress");
      expect(normalizeDeliverableStatus("in progress")).toBe("In Progress");
      expect(normalizeDeliverableStatus("submitted_for_review")).toBe("Submitted for Review");
      expect(normalizeDeliverableStatus("not_started")).toBe("Assigned");

      const base: Pick<PostProductionDeliverable, "status">[] = [
        { status: "Assigned" },
        { status: "in_progress" as any },
        { status: "In Progress" },
        { status: "Submitted for Review" },
        { status: "Approved" },
        { status: "Delivered" },
      ];

      const counts1 = computeDeliverableStatusCounts(base);
      expect(counts1.total).toBe(6);
      expect(counts1.assigned).toBe(1);
      expect(counts1.inProgress).toBe(2);
      expect(counts1.submittedForReview).toBe(1);
      expect(counts1.completed).toBe(2);

      // Transition one Assigned -> In Progress
      base[0].status = "In Progress";
      const counts2 = computeDeliverableStatusCounts(base);
      expect(counts2.assigned).toBe(0);
      expect(counts2.inProgress).toBe(3);

      // Transition one In Progress -> Delivered (Completed)
      base[0].status = "Delivered";
      const counts3 = computeDeliverableStatusCounts(base);
      expect(counts3.inProgress).toBe(2);
      expect(counts3.completed).toBe(3);
    });
  });
});
