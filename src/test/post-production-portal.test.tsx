import { describe, expect, it, beforeEach, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PostProductionPortal } from "@/components/post-production/PostProductionPortal";
import type { Shoot, TeamMember } from "@/lib/postProduction";

// Force localStorage fallback in unit/UI tests by mocking supabase missing table response
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: null,
            error: { code: "PGRST205", message: "Could not find the table in schema cache" },
          }),
        }),
        then: (resolve: any) =>
          resolve({
            data: null,
            error: { code: "PGRST205", message: "Could not find the table in schema cache" },
          }),
      }),
    }),
  },
}));

const sampleShoots: Shoot[] = [
  {
    id: "shoot-hist-1",
    couple_name: "Sana &Tariq",
    event_date: "2025-11-10",
    event_type: "Haldi",
    location: "Hyderabad",
    venue: "Golconda Resorts",
    start_time: "10:00",
    end_time: "14:00",
    planned_team_size: 4,
    status: "Completed",
    notes: null,
    created_at: "2025-10-01T00:00:00Z",
    updated_at: "2025-11-10T00:00:00Z",
    created_by: null,
  },
  {
    id: "shoot-upcoming-1",
    couple_name: "Hina & Farhan",
    event_date: "2099-02-15",
    event_type: "Nikah",
    location: "Hyderabad",
    venue: "Taj Krishna",
    start_time: "18:00",
    end_time: "22:00",
    planned_team_size: 6,
    status: "Upcoming",
    notes: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    created_by: null,
  },
];

const sampleTeam: TeamMember[] = [
  {
    id: "member-1",
    full_name: "Aarav Sharma",
    role: "Video Editor",
    email: "aarav@tabridals.com",
    phone: "9999999991",
    available: true,
    notes: null,
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2025-01-01T00:00:00Z",
    user_id: "user-aarav",
  },
  {
    id: "member-2",
    full_name: "Meera Nair",
    role: "Album Designer",
    email: "meera@tabridals.com",
    phone: "9999999992",
    available: true,
    notes: null,
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2025-01-01T00:00:00Z",
    user_id: "user-meera",
  },
];

describe("PostProductionPortal Integration", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders all 9 portal tabs for Admin and syncs historical & upcoming projects without duplicates", async () => {
    const { unmount } = render(
      <PostProductionPortal
        shoots={sampleShoots}
        team={sampleTeam}
        isAdmin={true}
        currentUserId="admin-1"
        currentUserEmail="saniyakausar089@gmail.com"
        profileName="Saniya"
        loadingStudioData={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Total Projects")).toBeInTheDocument();
    });

    // Check all 9 tabs exist
    for (const label of [
      "Overview",
      "All Projects",
      "My Tasks",
      "Production Calendar",
      "Team & Workload",
      "Review & Approvals",
      "Deliveries",
      "Analytics & Reports",
      "Settings",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    // Switch to All Projects and verify both historical and upcoming projects appear
    fireEvent.click(screen.getByText("All Projects"));
    expect(screen.getByText("Sana &Tariq")).toBeInTheDocument();
    expect(screen.getByText("Hina & Farhan")).toBeInTheDocument();

    // Expand upcoming project -> must show Upcoming Event, NOT active deliverables
    fireEvent.click(screen.getByText("Hina & Farhan"));
    expect(
      screen.getByText(/Production tasks activate automatically once this event is completed/i),
    ).toBeInTheDocument();

    // Expand historical completed project -> must show deliverables initialized safely
    fireEvent.click(screen.getByText("Sana &Tariq"));
    expect(screen.getByText("Album")).toBeInTheDocument();
    expect(screen.getByText("Cinematic Video")).toBeInTheDocument();

    // Re-mount (simulating page reload) and verify no duplicate deliverables are created
    unmount();
    render(
      <PostProductionPortal
        shoots={sampleShoots}
        team={sampleTeam}
        isAdmin={true}
        currentUserId="admin-1"
        currentUserEmail="saniyakausar089@gmail.com"
        profileName="Saniya"
        loadingStudioData={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Total Projects")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("All Projects"));
    fireEvent.click(screen.getByText("Sana &Tariq"));
    expect(screen.getAllByText("Album")).toHaveLength(1);
  }, 45000);

  it("restricts team members to My Tasks and Production Calendar only", async () => {
    render(
      <PostProductionPortal
        shoots={sampleShoots}
        team={[sampleTeam[0]]}
        isAdmin={false}
        currentUserId="user-aarav"
        currentUserEmail="aarav@tabridals.com"
        profileName="Aarav Sharma"
        loadingStudioData={false}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("My Post-Production Tasks")).toBeInTheDocument();
    });

    expect(screen.queryByText("Review & Approvals")).not.toBeInTheDocument();
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();
    expect(screen.getByText("My Tasks")).toBeInTheDocument();
    expect(screen.getByText("Production Calendar")).toBeInTheDocument();
  }, 30000);
});
