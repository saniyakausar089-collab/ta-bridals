import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { StudioAttendanceSection } from "@/components/StudioAttendanceSection";
import {
  adminMarkStudioWorkerAttendance,
  adminSaveStudioWorker,
  fetchStudioWorkers,
  type AttendanceRecord,
  type StudioWorker,
} from "@/lib/attendance";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: async () => ({
          data: null,
          error: { code: "PGRST205", message: "Could not find the table in schema cache" },
        }),
      }),
      insert: () => ({
        select: () => ({
          single: async () => ({
            data: null,
            error: { code: "PGRST205", message: "Could not find the table in schema cache" },
          }),
        }),
      }),
    }),
  },
}));

const sampleStudioWorkers: StudioWorker[] = [
  {
    id: "sw-1",
    user_id: "user-editor-1",
    full_name: "Kiran Verma",
    role: "Video Editor",
    email: "kiran@tabridals.com",
    phone: "9876500001",
    status: "active",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  {
    id: "sw-2",
    user_id: "user-designer-2",
    full_name: "Nisha Patel",
    role: "Album Designer",
    email: "nisha@tabridals.com",
    phone: "9876500002",
    status: "active",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const sampleRecords: AttendanceRecord[] = [
  {
    id: "att-sw-1",
    shoot_id: null,
    team_member_id: null,
    studio_worker_id: "sw-1",
    attendance_date: "2026-12-04",
    scheduled_reporting_time: "09:00",
    check_in_at: "2026-12-04T04:00:00.000Z",
    check_out_at: "2026-12-04T13:00:00.000Z",
    status: "Present",
    source: "admin",
    admin_corrected: true,
    admin_note: "On time",
    corrected_by: "admin-1",
    corrected_at: "2026-12-04T04:00:00.000Z",
    created_at: "2026-12-04T04:00:00.000Z",
    updated_at: "2026-12-04T04:00:00.000Z",
  },
  {
    id: "att-sw-2",
    shoot_id: null,
    team_member_id: null,
    studio_worker_id: "sw-2",
    attendance_date: "2026-12-04",
    scheduled_reporting_time: "09:00",
    check_in_at: "2026-12-04T04:45:00.000Z",
    check_out_at: null,
    status: "Late",
    source: "admin",
    admin_corrected: true,
    admin_note: null,
    corrected_by: "admin-1",
    corrected_at: "2026-12-04T04:45:00.000Z",
    created_at: "2026-12-04T04:45:00.000Z",
    updated_at: "2026-12-04T04:45:00.000Z",
  },
];

describe("Studio Attendance Separation & Permissions", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("keeps Studio Workers empty by default without auto-importing Team Overview shoot crew", async () => {
    const res = await fetchStudioWorkers({ isAdmin: true });
    expect(res.data).toEqual([]);
  });

  it("prevents duplicate studio workers and rejects non-admin mutations", async () => {
    const deniedWorker = await adminSaveStudioWorker({
      isAdmin: false,
      worker: { full_name: "Unauthorized", role: "Photo Editor" },
    });
    expect(deniedWorker.error).toMatch(/Only administrators/i);

    const deniedMark = await adminMarkStudioWorkerAttendance({
      isAdmin: false,
      studioWorkerId: "sw-1",
      attendanceDate: "2026-12-04",
      status: "Present",
      checkInAt: null,
      checkOutAt: null,
      adminNote: null,
      adminUserId: "user-1",
    });
    expect(deniedMark.error).toMatch(/Only administrators/i);

    const first = await adminSaveStudioWorker({
      isAdmin: true,
      worker: { full_name: "Kiran Verma", role: "Video Editor", email: "kiran@tabridals.com" },
    });
    expect(first.worker?.full_name).toBe("Kiran Verma");

    const dup = await adminSaveStudioWorker({
      isAdmin: true,
      worker: { full_name: "Kiran Duplicate", role: "Video Editor", email: "kiran@tabridals.com" },
    });
    expect(dup.error).toMatch(/already exists/i);
  });

  it("renders Admin Studio Attendance with full management controls", () => {
    render(
      <StudioAttendanceSection
        isAdmin={true}
        studioWorkers={sampleStudioWorkers}
        currentStudioWorker={null}
        records={sampleRecords}
        onAdminMarkAttendance={async () => ({})}
        onAdminDeleteAttendance={async () => ({})}
        onAdminSaveStudioWorker={async () => ({})}
        onAdminDeleteStudioWorker={async () => ({})}
      />,
    );

    expect(screen.getByText("Kiran Verma")).toBeInTheDocument();
    expect(screen.getByText("Nisha Patel")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mark Attendance/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Manage Studio Workers/i })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Edit/i })).toHaveLength(2);
  });

  it("renders Registered Studio Worker Attendance strictly read-only with only their own records", () => {
    render(
      <StudioAttendanceSection
        isAdmin={false}
        studioWorkers={[sampleStudioWorkers[0]]}
        currentStudioWorker={sampleStudioWorkers[0]}
        records={sampleRecords}
      />,
    );

    // Only Kiran's record (Present, On time) is visible, NOT Nisha's (Late)
    expect(screen.getByText("On time")).toBeInTheDocument();
    expect(screen.queryByText("Nisha Patel")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Mark Attendance|Edit|Delete|Manage Studio Workers/i }),
    ).not.toBeInTheDocument();
  });

  it("blocks non-studio-worker shoot crew from seeing any studio attendance records", () => {
    render(
      <StudioAttendanceSection
        isAdmin={false}
        studioWorkers={[]}
        currentStudioWorker={null}
        records={sampleRecords}
      />,
    );

    expect(
      screen.getByText(/Studio Attendance is exclusively for registered offline studio workers/i),
    ).toBeInTheDocument();
    expect(screen.queryByText("Kiran Verma")).not.toBeInTheDocument();
  });
});
