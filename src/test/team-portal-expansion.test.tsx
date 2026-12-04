import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TeamAllShootsView } from "@/components/team-portal/TeamAllShootsView";
import { TeamPostProductionView } from "@/components/team-portal/TeamPostProductionView";
import { TeamPostProductionCalendarView } from "@/components/team-portal/TeamPostProductionCalendarView";
import { TeamSongLibraryView } from "@/components/team-portal/TeamSongLibraryView";
import { AttendanceSection } from "@/components/AttendanceSection";
import { AdminNotificationCenter } from "@/components/AdminNotificationCenter";
import { validateDailyPresentCheckIn, type AttendanceRecord } from "@/lib/attendance";
import type { Shoot, TeamMember } from "@/lib/postProduction";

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
    rpc: async () => ({ data: [], error: null }),
  },
}));

const sampleShoots: Shoot[] = [
  {
    id: "shoot-1",
    couple_name: "Amina & Zaid",
    event_date: "2026-10-15",
    event_type: "Haldi",
    location: "Hyderabad",
    venue: "Falaknuma Palace",
    start_time: "10:00",
    end_time: "14:00",
    planned_team_size: 5,
    status: "Completed",
    notes: "Floral decor [Planned Crew: 5]",
    created_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-10-15T00:00:00Z",
    created_by: null,
  },
  {
    id: "shoot-2",
    couple_name: "Amina & Zaid",
    event_date: "2099-12-20",
    event_type: "Nikah",
    location: "Hyderabad",
    venue: "Taj Krishna",
    start_time: "18:00",
    end_time: "22:00",
    planned_team_size: 6,
    status: "Upcoming",
    notes: null,
    created_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-01T00:00:00Z",
    created_by: null,
  },
];

const sampleWorker: TeamMember = {
  id: "worker-1",
  full_name: "Aarav Sharma",
  role: "Video Editor",
  email: "aarav@tabridals.com",
  phone: "9999999991",
  available: true,
  notes: null,
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
  user_id: "user-aarav",
};

describe("Team Portal Expansion & Admin Access Update", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders TeamAllShootsView in read-only mode without crew assignments or edit controls", () => {
    render(<TeamAllShootsView shoots={sampleShoots} />);

    expect(screen.getByText("Amina & Zaid")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Amina & Zaid"));

    expect(screen.getByText("Haldi")).toBeInTheDocument();
    expect(screen.getByText("Nikah")).toBeInTheDocument();
    expect(screen.getAllByText(/Falaknuma Palace/i).length).toBeGreaterThan(0);
    // Internal [Planned Crew: 5] tag must be stripped and no edit/delete/add buttons present
    expect(screen.queryByText(/Planned Crew/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit|Delete|Add Shoot/i })).not.toBeInTheDocument();
  });

  it("renders TeamPostProductionView strictly read-only", async () => {
    localStorage.setItem(
      "ta_bridals_post_production_store_v1",
      JSON.stringify({
        events: [],
        deliverables: [
          {
            id: "deliv-1",
            shoot_id: "shoot-1",
            deliverable_key: "album",
            title: "Album",
            category: "Album",
            is_enabled: true,
            is_custom: false,
            status: "In Progress",
            progress: 50,
            owner_member_id: "worker-other",
            start_date: "2026-10-15",
            deadline: "2026-12-15",
            deadline_locked: false,
            is_urgent: false,
            delivery_link: "https://drive.google.com/example",
            notes: "Select 120 photos",
            submitted_at: null,
            submitted_by: null,
            approved_at: null,
            approved_by: null,
            delivered_at: null,
            revision_history: [],
            created_at: "2026-10-15T00:00:00Z",
            updated_at: "2026-10-15T00:00:00Z",
          },
        ],
      }),
    );

    render(<TeamPostProductionView shoots={sampleShoots} />);
    await waitFor(() => {
      expect(screen.getByText("Amina & Zaid")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Amina & Zaid"));
    expect(screen.getByText("Album")).toBeInTheDocument();
    expect(screen.getAllByText("In Progress").length).toBeGreaterThan(0);
    expect(screen.getByText(/Open File \/ Drive Link/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Manage|Approve|Settings/i })).not.toBeInTheDocument();
  });

  it("renders TeamPostProductionCalendarView with Month/Week/Day modes and post-production deadlines only", async () => {
    localStorage.setItem(
      "ta_bridals_post_production_store_v1",
      JSON.stringify({
        events: [],
        deliverables: [
          {
            id: "deliv-cal-1",
            shoot_id: "shoot-1",
            deliverable_key: "teaser",
            title: "Teaser",
            category: "Teaser",
            is_enabled: true,
            is_custom: false,
            status: "In Progress",
            progress: 40,
            owner_member_id: null,
            start_date: "2026-10-15",
            deadline: "2026-12-04",
            deadline_locked: false,
            is_urgent: false,
            delivery_link: null,
            notes: null,
            submitted_at: null,
            submitted_by: null,
            approved_at: null,
            approved_by: null,
            delivered_at: null,
            revision_history: [],
            created_at: "2026-10-15T00:00:00Z",
            updated_at: "2026-10-15T00:00:00Z",
          },
        ],
      }),
    );

    render(<TeamPostProductionCalendarView shoots={sampleShoots} />);
    await waitFor(() => {
      expect(screen.getByText("Post-Production Deadlines Only")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "month" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "week" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "day" })).toBeInTheDocument();
  });

  it("validates daily Mark Present check-in and prevents duplicate check-ins on the same day", () => {
    const now = new Date("2026-12-04T10:00:00+05:30");
    const first = validateDailyPresentCheckIn({
      teamMemberId: "worker-1",
      existingRecords: [],
      now,
    });
    expect(first).toEqual({ valid: true, todayDate: "2026-12-04" });

    const existing: AttendanceRecord[] = [
      {
        id: "att-1",
        shoot_id: null,
        team_member_id: "worker-1",
        attendance_date: "2026-12-04",
        scheduled_reporting_time: "09:00",
        check_in_at: now.toISOString(),
        check_out_at: null,
        status: "Present",
        source: "self",
        admin_corrected: false,
        admin_note: null,
        corrected_by: null,
        corrected_at: null,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
    ];

    const duplicate = validateDailyPresentCheckIn({
      teamMemberId: "worker-1",
      existingRecords: existing,
      now,
    });
    expect(duplicate.valid).toBe(false);
  });

  it("renders Mark Present button in AttendanceSection for team members", () => {
    const onMarkDailyPresent = vi.fn(async () => ({}));
    render(
      <AttendanceSection
        isAdmin={false}
        shoots={[]}
        team={[sampleWorker]}
        assignments={[]}
        records={[]}
        currentWorker={sampleWorker}
        onCheckIn={async () => ({})}
        onCheckOut={async () => ({})}
        onMarkDailyPresent={onMarkDailyPresent}
      />,
    );

    const btn = screen.getByRole("button", { name: /Mark Present/i });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onMarkDailyPresent).toHaveBeenCalledTimes(1);
  });

  it("renders TeamSongLibraryView with empty state message when no songs are selected", async () => {
    render(<TeamSongLibraryView />);
    await waitFor(() => {
      expect(screen.getByText("No songs selected by the client yet.")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Add|Upload|Delete/i })).not.toBeInTheDocument();
  });

  it("hides Finance and Availability notifications in AdminNotificationCenter", () => {
    render(
      <AdminNotificationCenter
        pendingRegistrations={[]}
        pendingAvailability={[
          {
            id: "av-1",
            worker_id: "w-1",
            user_id: "u-1",
            worker_name: "Test Worker",
            request_type: "leave",
            start_date: "2026-12-10",
            end_date: "2026-12-12",
            start_time: null,
            end_time: null,
            reason: "Family",
            status: "pending",
            reviewed_by: null,
            reviewed_at: null,
            created_at: "2026-12-04T00:00:00Z",
            updated_at: "2026-12-04T00:00:00Z",
          },
        ]}
        understaffedShoots={[]}
        pendingExpenses={[
          {
            id: "exp-1",
            expense_number: "EXP-1",
            payee_supplier: "Vendor",
            category: "Travel",
            amount: 5000,
            expense_date: "2026-12-04",
            status: "submitted",
          } as any,
        ]}
        pendingPayroll={[]}
        pendingSongClientsCount={0}
        onNavigate={() => {}}
      />,
    );

    // Total badge should not render because leave/expense notifications are filtered out
    expect(screen.queryByLabelText(/pending requests/i)).not.toBeInTheDocument();
  });
});
