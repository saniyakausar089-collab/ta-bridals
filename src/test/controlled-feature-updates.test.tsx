import { describe, it, expect, beforeAll } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});
import { buildMemberAssignmentHistory } from "@/lib/assignmentHistory";
import { getEffectiveShootStatus, getKolkataDateString } from "@/lib/shootStatus";
import { AnalyticsSection } from "@/components/AnalyticsSection";
import { ShootsManagementView } from "@/components/ShootsManagementView";
import type { Tables } from "@/integrations/supabase/types";

type Shoot = Tables<"shoots">;
type TeamMember = Tables<"team_members">;
type Assignment = Tables<"shoot_assignments">;

const makeMember = (overrides: Partial<TeamMember> = {}): TeamMember => ({
  id: "m-1",
  full_name: "Qamar",
  role: "Photographer",
  available: true,
  email: null,
  phone: null,
  notes: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  status: "active",
  ...overrides,
});

const makeShoot = (overrides: Partial<Shoot> = {}): Shoot => ({
  id: "s-1",
  couple_name: "Mushtaq",
  event_type: "Haldi",
  event_date: "2026-11-10",
  start_time: "09:00:00",
  end_time: "13:00:00",
  location: "Hyderabad",
  venue: "Taj Falaknuma",
  planned_team_size: 4,
  status: "Upcoming",
  notes: null,
  created_by: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

const makeAssignment = (overrides: Partial<Assignment> = {}): Assignment => ({
  id: "a-1",
  shoot_id: "s-1",
  team_member_id: "m-1",
  assignment_type: "on_site",
  created_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

describe("Update 1: Individual Team Member Assignment History", () => {
  const fixedNow = new Date("2026-11-15T10:00:00+05:30");

  it("builds chronological history across multiple projects and events", () => {
    const qamar = makeMember({ id: "m-1", full_name: "Qamar", role: "Photographer" });
    const shoots = [
      makeShoot({ id: "s-3", couple_name: "Mushtaq", event_type: "Ruksati", event_date: "2026-11-14", start_time: "18:00:00" }),
      makeShoot({ id: "s-1", couple_name: "Mushtaq", event_type: "Haldi", event_date: "2026-11-10", start_time: "09:00:00" }),
      makeShoot({ id: "s-2", couple_name: "Ahmed", event_type: "Nikah", event_date: "2026-11-12", start_time: "11:00:00" }),
    ];
    const assignments = [
      makeAssignment({ id: "a-3", shoot_id: "s-3", team_member_id: "m-1" }),
      makeAssignment({ id: "a-1", shoot_id: "s-1", team_member_id: "m-1" }),
      makeAssignment({ id: "a-2", shoot_id: "s-2", team_member_id: "m-1" }),
    ];

    const result = buildMemberAssignmentHistory("m-1", [qamar], shoots, assignments, fixedNow);
    expect(result.history.map((h) => h.eventDate)).toEqual([
      "2026-11-10",
      "2026-11-12",
      "2026-11-14",
    ]);
    expect(result.history.map((h) => h.eventName)).toEqual(["Haldi", "Nikah", "Ruksati"]);
    expect(result.stats.totalAssignments).toBe(3);
    expect(result.stats.totalProjects).toBe(2);
    expect(result.stats.totalEvents).toBe(3);
    expect(result.stats.roleBreakdown).toEqual([
      { role: "Photographer", category: "On-Site", count: 3 },
    ]);
  });

  it("automatically reflects new assignments and updated event dates", () => {
    const qamar = makeMember({ id: "m-1", full_name: "Qamar" });
    const initialShoots = [
      makeShoot({ id: "s-1", couple_name: "Mushtaq", event_type: "Haldi", event_date: "2026-11-10" }),
    ];
    const initialAssignments = [makeAssignment({ id: "a-1", shoot_id: "s-1", team_member_id: "m-1" })];

    const updatedShoots = [
      makeShoot({ id: "s-1", couple_name: "Mushtaq", event_type: "Haldi", event_date: "2026-11-20" }),
      makeShoot({ id: "s-2", couple_name: "Ahmed", event_type: "Nikah", event_date: "2026-11-12" }),
    ];
    const updatedAssignments = [
      ...initialAssignments,
      makeAssignment({ id: "a-2", shoot_id: "s-2", team_member_id: "m-1" }),
    ];

    const before = buildMemberAssignmentHistory("m-1", [qamar], initialShoots, initialAssignments, fixedNow);
    expect(before.history).toHaveLength(1);
    expect(before.history[0].eventDate).toBe("2026-11-10");

    const after = buildMemberAssignmentHistory("m-1", [qamar], updatedShoots, updatedAssignments, fixedNow);
    expect(after.history).toHaveLength(2);
    expect(after.history.map((h) => h.eventDate)).toEqual(["2026-11-12", "2026-11-20"]);
  });

  it("excludes removed assignments, deduplicates duplicates, and never marks cancelled shoots as completed", () => {
    const qamar = makeMember({ id: "m-1", full_name: "Qamar" });
    const ali = makeMember({ id: "m-2", full_name: "Ali", role: "Videographer" });
    const shoots = [
      makeShoot({ id: "s-1", couple_name: "Mushtaq", event_date: "2026-11-10", status: "Upcoming" }),
      makeShoot({ id: "s-2", couple_name: "Ahmed", event_date: "2026-11-05", status: "Cancelled" }),
    ];
    const assignments = [
      makeAssignment({ id: "a-1", shoot_id: "s-1", team_member_id: "m-1", assignment_type: "on_site" }),
      makeAssignment({ id: "a-1-dup", shoot_id: "s-1", team_member_id: "m-1", assignment_type: "on_site" }),
      makeAssignment({ id: "a-2", shoot_id: "s-2", team_member_id: "m-1", assignment_type: "on_site" }),
      makeAssignment({ id: "a-3", shoot_id: "s-1", team_member_id: "m-2", assignment_type: "on_site" }),
    ];

    const qamarRes = buildMemberAssignmentHistory("m-1", [qamar, ali], shoots, assignments, fixedNow);
    expect(qamarRes.stats.totalAssignments).toBe(1);
    expect(qamarRes.stats.completedAssignments).toBe(1);
    const cancelledEntry = qamarRes.history.find((h) => h.shootId === "s-2");
    expect(cancelledEntry?.assignmentStatus).toBe("Cancelled");

    const aliRes = buildMemberAssignmentHistory("m-2", [qamar, ali], shoots, assignments, fixedNow);
    expect(aliRes.history).toHaveLength(1);
    expect(aliRes.history[0].teamMemberName).toBe("Ali");
  });

  it("renders team member selector and chronological history in AnalyticsSection", () => {
    const team = [
      makeMember({ id: "m-1", full_name: "Qamar", role: "Photographer" }),
      makeMember({ id: "m-2", full_name: "Zaid", role: "Videographer" }),
    ];
    const shoots = [
      makeShoot({ id: "s-1", couple_name: "Mushtaq", event_type: "Haldi", event_date: "2026-11-10" }),
      makeShoot({ id: "s-2", couple_name: "Ahmed", event_type: "Nikah", event_date: "2026-11-12" }),
    ];
    const assignments = [
      makeAssignment({ id: "a-1", shoot_id: "s-1", team_member_id: "m-1" }),
      makeAssignment({ id: "a-2", shoot_id: "s-2", team_member_id: "m-1" }),
      makeAssignment({ id: "a-3", shoot_id: "s-2", team_member_id: "m-2" }),
    ];

    render(<AnalyticsSection shoots={shoots} team={team} assignments={assignments} />);
    const select = screen.getByLabelText("Select team member");
    fireEvent.change(select, { target: { value: "m-1" } });

    expect(screen.getByText(/TEAM MEMBER:/i)).toBeInTheDocument();
    expect(screen.getByText("10 Nov 2026")).toBeInTheDocument();
    expect(screen.getByText("12 Nov 2026")).toBeInTheDocument();
    expect(screen.getByText("Haldi")).toBeInTheDocument();
    expect(screen.getByText("Nikah")).toBeInTheDocument();
  });
});

describe("Update 2: Dashboard Event Completion Status", () => {
  it("marks past Upcoming events as Completed while preserving future, In Progress, manually Completed, and Cancelled statuses", () => {
    // 2026-11-28T20:00:00Z is 2026-11-29 01:30:00 in Asia/Kolkata (+05:30)
    const nowUtcNight = new Date("2026-11-28T20:00:00Z");
    expect(getKolkataDateString(nowUtcNight)).toBe("2026-11-29");

    expect(
      getEffectiveShootStatus({ status: "Upcoming", event_date: "2026-11-28" }, nowUtcNight),
    ).toBe("Completed");
    expect(
      getEffectiveShootStatus({ status: "Upcoming", event_date: "2026-11-29" }, nowUtcNight),
    ).toBe("Upcoming");
    expect(
      getEffectiveShootStatus({ status: "Upcoming", event_date: "2026-12-05" }, nowUtcNight),
    ).toBe("Upcoming");
    expect(
      getEffectiveShootStatus({ status: "Completed", event_date: "2026-12-05" }, nowUtcNight),
    ).toBe("Completed");
    expect(
      getEffectiveShootStatus({ status: "Cancelled", event_date: "2026-11-20" }, nowUtcNight),
    ).toBe("Cancelled");
    expect(
      getEffectiveShootStatus({ status: "In Progress", event_date: "2026-11-28" }, nowUtcNight),
    ).toBe("In Progress");
  });

  it("displays consistent Completed status in ShootsManagementView for past events", () => {
    const shoots = [
      makeShoot({
        id: "s-past",
        couple_name: "Past Wedding",
        event_type: "Nikah",
        event_date: "2020-01-10",
        status: "Upcoming",
      }),
    ];

    render(
      <ShootsManagementView
        shoots={shoots}
        team={[]}
        assignments={[]}
        loading={false}
        editable={false}
        onAddShoot={() => {}}
        onEditShoot={() => {}}
        onDeleteShoot={() => {}}
        onAssignShoot={() => {}}
        onSendWhatsApp={() => {}}
      />,
    );

    expect(screen.getByText("Past Wedding")).toBeInTheDocument();
    const completedBadges = screen.getAllByText("Completed");
    expect(completedBadges.some((el) => el.tagName === "SPAN")).toBe(true);
  });
});
