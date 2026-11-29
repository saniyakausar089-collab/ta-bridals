import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("@/components/AccountSettingsModal", () => ({
  AccountSettingsModal: () => null,
}));
import {
  buildAttendanceViewRows,
  computeReportingDifference,
  determineCheckInStatus,
  formatKolkataTime,
  validateCheckIn,
  validateCheckOut,
  type AttendanceRecord,
} from "@/lib/attendance";
import { AttendanceSection } from "@/components/AttendanceSection";
import { CalendarView } from "@/routes/index";
import type { Tables } from "@/integrations/supabase/types";

type Shoot = Tables<"shoots">;
type TeamMember = Tables<"team_members">;
type Assignment = Tables<"shoot_assignments">;

const makeMember = (overrides: Partial<TeamMember> = {}): TeamMember => ({
  id: "m-1",
  full_name: "Qamar",
  role: "Photographer",
  available: true,
  email: "qamar@example.com",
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
  event_date: "2026-11-28",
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

const makeAttendance = (overrides: Partial<AttendanceRecord> = {}): AttendanceRecord => ({
  id: "att-1",
  shoot_id: "s-1",
  team_member_id: "m-1",
  attendance_date: "2026-11-28",
  scheduled_reporting_time: "09:00:00",
  check_in_at: "2026-11-28T09:00:00+05:30",
  check_out_at: null,
  status: "Present",
  source: "self",
  admin_corrected: false,
  admin_note: null,
  corrected_by: null,
  corrected_at: null,
  created_at: "2026-11-28T03:30:00Z",
  updated_at: "2026-11-28T03:30:00Z",
  ...overrides,
});

describe("Update 1: Team Portal Privacy in CalendarView", () => {
  it("hides other crew members and team plan when isAdmin is false", () => {
    const team = [
      makeMember({ id: "m-1", full_name: "Qamar", role: "Photographer" }),
      makeMember({ id: "m-2", full_name: "Secret Crew Member", role: "Videographer" }),
    ];
    const shoots = [makeShoot({ id: "s-1", couple_name: "Mushtaq", event_date: "2026-11-28" })];
    const assignments = [
      makeAssignment({ id: "a-1", shoot_id: "s-1", team_member_id: "m-1" }),
      makeAssignment({ id: "a-2", shoot_id: "s-1", team_member_id: "m-2" }),
    ];

    render(
      <CalendarView
        shoots={shoots}
        loading={false}
        team={team}
        assignments={assignments}
        isAdmin={false}
      />,
    );

    // Click the shoot button on the calendar to open the shoot modal
    const shootButtons = screen.getAllByText(/Mushtaq/i);
    fireEvent.click(shootButtons[0]);

    expect(screen.queryByText(/Secret Crew Member/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Assigned Crew/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Team plan/i)).not.toBeInTheDocument();
  });

  it("retains full crew breakdown and team plan when isAdmin is true", () => {
    const team = [
      makeMember({ id: "m-1", full_name: "Qamar", role: "Photographer" }),
      makeMember({ id: "m-2", full_name: "Zaid", role: "Videographer" }),
    ];
    const shoots = [makeShoot({ id: "s-1", couple_name: "Mushtaq", event_date: "2026-11-28" })];
    const assignments = [
      makeAssignment({ id: "a-1", shoot_id: "s-1", team_member_id: "m-1" }),
      makeAssignment({ id: "a-2", shoot_id: "s-1", team_member_id: "m-2" }),
    ];

    render(
      <CalendarView
        shoots={shoots}
        loading={false}
        team={team}
        assignments={assignments}
        isAdmin={true}
      />,
    );

    const shootButtons = screen.getAllByText(/Mushtaq/i);
    fireEvent.click(shootButtons[0]);

    expect(screen.getByText(/Team plan/i)).toBeInTheDocument();
  });
});

describe("Update 2: Team Attendance & Timings Logic", () => {
  it("computes scheduled vs actual reporting time difference in Asia/Kolkata", () => {
    expect(formatKolkataTime("2026-11-28T09:05:00+05:30")).toBe("9:05 AM");

    const onTime = computeReportingDifference("2026-11-28", "09:00:00", "2026-11-28T09:00:00+05:30");
    expect(onTime).toEqual({ diffMinutes: 0, label: "On time", isLate: false });

    const early = computeReportingDifference("2026-11-28", "09:00:00", "2026-11-28T08:50:00+05:30");
    expect(early).toEqual({ diffMinutes: -10, label: "10 min early", isLate: false });

    const late = computeReportingDifference("2026-11-28", "09:00:00", "2026-11-28T09:25:00+05:30");
    expect(late).toEqual({ diffMinutes: 25, label: "+25 min late", isLate: true });

    expect(determineCheckInStatus("2026-11-28", "09:00:00", "2026-11-28T09:10:00+05:30")).toBe("Present");
    expect(determineCheckInStatus("2026-11-28", "09:00:00", "2026-11-28T09:25:00+05:30")).toBe("Late");
  });

  it("prevents duplicate check-ins, unassigned check-ins, and check-outs before check-in", () => {
    const shoot = makeShoot({ id: "s-1" });
    const assignments = [makeAssignment({ shoot_id: "s-1", team_member_id: "m-1" })];

    // Unassigned member cannot check in
    expect(
      validateCheckIn({ shoot, teamMemberId: "m-99", assignments, existingRecords: [] }).valid,
    ).toBe(false);

    // Assigned member without record can check in
    expect(
      validateCheckIn({ shoot, teamMemberId: "m-1", assignments, existingRecords: [] }).valid,
    ).toBe(true);

    // Duplicate check-in prevented
    const checkedInRecord = makeAttendance({ shoot_id: "s-1", team_member_id: "m-1" });
    expect(
      validateCheckIn({
        shoot,
        teamMemberId: "m-1",
        assignments,
        existingRecords: [checkedInRecord],
      }).valid,
    ).toBe(false);

    // Check-out before check-in prevented
    expect(
      validateCheckOut({ shootId: "s-1", teamMemberId: "m-1", existingRecords: [] }).valid,
    ).toBe(false);

    // Check-out after check-in allowed
    expect(
      validateCheckOut({
        shootId: "s-1",
        teamMemberId: "m-1",
        existingRecords: [checkedInRecord],
      }).valid,
    ).toBe(true);

    // Duplicate check-out prevented
    const checkedOutRecord = makeAttendance({
      shoot_id: "s-1",
      team_member_id: "m-1",
      check_out_at: "2026-11-28T13:00:00+05:30",
    });
    expect(
      validateCheckOut({
        shootId: "s-1",
        teamMemberId: "m-1",
        existingRecords: [checkedOutRecord],
      }).valid,
    ).toBe(false);
  });

  it("keeps unmarked assigned events as Not Marked without generating fake attendance", () => {
    const team = [makeMember({ id: "m-1", full_name: "Qamar" })];
    const shoots = [makeShoot({ id: "s-1" })];
    const assignments = [makeAssignment({ shoot_id: "s-1", team_member_id: "m-1" })];

    const rows = buildAttendanceViewRows({ shoots, team, assignments, records: [] });
    expect(rows).toHaveLength(1);
    expect(rows[0].effectiveStatus).toBe("Not Marked");
    expect(rows[0].checkInFormatted).toBe("—");
  });

  it("renders Team Member Attendance view with only their own records and Check In / Check Out", () => {
    const qamar = makeMember({ id: "m-1", full_name: "Qamar" });
    const other = makeMember({ id: "m-2", full_name: "Other Crew" });
    const shoots = [makeShoot({ id: "s-1", couple_name: "Mushtaq", event_type: "Haldi" })];
    const assignments = [
      makeAssignment({ id: "a-1", shoot_id: "s-1", team_member_id: "m-1" }),
      makeAssignment({ id: "a-2", shoot_id: "s-1", team_member_id: "m-2" }),
    ];
    const onCheckIn = vi.fn().mockResolvedValue({});
    const onCheckOut = vi.fn().mockResolvedValue({});

    render(
      <AttendanceSection
        isAdmin={false}
        shoots={shoots}
        team={[qamar, other]}
        assignments={assignments}
        records={[]}
        currentWorker={qamar}
        onCheckIn={onCheckIn}
        onCheckOut={onCheckOut}
      />,
    );

    expect(screen.getByText("Mushtaq")).toBeInTheDocument();
    expect(screen.queryByText("Other Crew")).not.toBeInTheDocument();
    expect(screen.queryByText("Edit")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Check In/i }));
    expect(onCheckIn).toHaveBeenCalledWith(shoots[0]);
  });

  it("renders Admin Attendance view with all members and correction modal", () => {
    const qamar = makeMember({ id: "m-1", full_name: "Qamar" });
    const zaid = makeMember({ id: "m-2", full_name: "Zaid", role: "Videographer" });
    const shoots = [makeShoot({ id: "s-1", couple_name: "Mushtaq", event_type: "Haldi" })];
    const assignments = [
      makeAssignment({ id: "a-1", shoot_id: "s-1", team_member_id: "m-1" }),
      makeAssignment({ id: "a-2", shoot_id: "s-1", team_member_id: "m-2" }),
    ];
    const records = [
      makeAttendance({
        id: "att-1",
        shoot_id: "s-1",
        team_member_id: "m-1",
        status: "Late",
        check_in_at: "2026-11-28T09:25:00+05:30",
        admin_corrected: true,
        admin_note: "Traffic delay",
      }),
    ];

    render(
      <AttendanceSection
        isAdmin={true}
        shoots={shoots}
        team={[qamar, zaid]}
        assignments={assignments}
        records={records}
        currentWorker={null}
        onCheckIn={async () => ({})}
        onCheckOut={async () => ({})}
        onAdminCorrect={async () => ({})}
      />,
    );

    expect(screen.getAllByText("Qamar").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Zaid").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("+25 min late")).toBeInTheDocument();
    expect(screen.getByText("Admin")).toBeInTheDocument();

    const editButtons = screen.getAllByRole("button", { name: /Edit/i });
    fireEvent.click(editButtons[0]);
    expect(screen.getByText(/ADMIN ATTENDANCE CORRECTION/i)).toBeInTheDocument();
  });
});
