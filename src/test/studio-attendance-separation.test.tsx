import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  buildForwardAttendanceMonths,
  StudioAttendanceSection,
} from "@/components/StudioAttendanceSection";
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

  it("restores the 7 Offline Studio Workers without auto-importing Team Overview shoot crew", async () => {
    const res = await fetchStudioWorkers({ isAdmin: true });
    expect(res.data.map((w) => w.full_name)).toEqual([
      "Asaduddin Mohd",
      "Ashfaq Osmani",
      "Mohd Amaan",
      "Mohd Ghouse",
      "Mohd Moula",
      "Saniya",
      "Shiva Kumar",
    ]);
    expect(res.data.some((w) => /Photographer|Videographer|Drone Operator/i.test(w.role))).toBe(
      false,
    );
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

  it("renders Admin person-wise, month-wise Attendance sheet with single-tick Present marking and no timing controls", () => {
    const onAdminMarkAttendance = vi.fn(async () => ({}));
    const onAdminDeleteAttendance = vi.fn(async () => ({}));

    const decemberRecords: AttendanceRecord[] = [
      { ...sampleRecords[0], attendance_date: "2026-12-01", status: "Present" },
      { ...sampleRecords[0], id: "att-sw-3", attendance_date: "2026-12-02", status: "Absent" },
      { ...sampleRecords[1], attendance_date: "2026-12-01", status: "Present" },
    ];

    render(
      <StudioAttendanceSection
        isAdmin={true}
        studioWorkers={sampleStudioWorkers}
        currentStudioWorker={null}
        records={decemberRecords}
        onAdminMarkAttendance={onAdminMarkAttendance}
        onAdminDeleteAttendance={onAdminDeleteAttendance}
        onAdminSaveStudioWorker={async () => ({})}
        onAdminDeleteStudioWorker={async () => ({})}
      />,
    );

    // Step 1: Select Team Member
    expect(screen.getByText("Kiran Verma")).toBeInTheDocument();
    expect(screen.getByText("Nisha Patel")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Manage Studio Workers/i })).toBeInTheDocument();
    fireEvent.click(screen.getByText("Kiran Verma"));

    // Step 2: Select Month
    expect(screen.getByText(/Step 2 · Select Month/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText("December 2026"));

    // Step 3: Monthly Attendance Sheet with summary & no timing controls
    expect(screen.getByText("Present Days")).toBeInTheDocument();
    expect(screen.getByText("Absent Days")).toBeInTheDocument();
    expect(screen.getByText("Unmarked Days")).toBeInTheDocument();
    expect(screen.getByText("Attendance %")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument(); // 1 Present / (1 Present + 1 Absent)
    expect(screen.queryByText(/Check-In/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Check-Out/i)).not.toBeInTheDocument();

    // Mark Present with a single tick
    fireEvent.click(screen.getByRole("button", { name: "Mark 2026-12-03 Present" }));
    expect(onAdminMarkAttendance).toHaveBeenCalledWith(
      expect.objectContaining({
        studioWorkerId: "sw-1",
        attendanceDate: "2026-12-03",
        status: "Present",
        checkInAt: null,
        checkOutAt: null,
      }),
    );

    // Clear an existing mark
    fireEvent.click(screen.getByRole("button", { name: "Clear 2026-12-02 mark" }));
    expect(onAdminDeleteAttendance).toHaveBeenCalledWith("att-sw-3");
  });

  it("renders Registered Studio Worker Attendance strictly read-only with only their own months & sheet", () => {
    render(
      <StudioAttendanceSection
        isAdmin={false}
        studioWorkers={[sampleStudioWorkers[0]!]}
        currentStudioWorker={sampleStudioWorkers[0]!}
        records={sampleRecords}
      />,
    );

    // Step 2: Only Kiran's months are shown, NOT Nisha's, and no Admin controls
    expect(screen.getByText(/Kiran Verma · Video Editor/i)).toBeInTheDocument();
    expect(screen.queryByText("Nisha Patel")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Manage Studio Workers|Mark .* Present/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("December 2026"));
    expect(screen.getByText("2026-12-04")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Mark .* Present|Clear .* mark/i }),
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

  it("enforces forward-only months starting December 2026, auto-detects future months, and supports + Add New Month without duplicates", () => {
    // 1 & 2. Dec 2026 only initially; Jan-Nov 2026 hidden even if historical records exist
    expect(
      buildForwardAttendanceMonths({
        currentMonth: "2026-12",
        recordMonths: ["2026-01", "2026-11", "2026-12"],
        customMonths: ["2026-10"],
      }),
    ).toEqual(["2026-12"]);

    // 3 & 4. Jan 2027 and Feb 2027 appear automatically as calendar advances
    expect(buildForwardAttendanceMonths({ currentMonth: "2027-01" })).toEqual([
      "2027-01",
      "2026-12",
    ]);
    expect(buildForwardAttendanceMonths({ currentMonth: "2027-02" })).toEqual([
      "2027-02",
      "2027-01",
      "2026-12",
    ]);

    // 5 & 6. UI shows December 2026 initially, hides Jan-Nov 2026, allows + Add New Month, blocks duplicates & pre-Dec 2026
    render(
      <StudioAttendanceSection
        isAdmin={true}
        studioWorkers={sampleStudioWorkers}
        currentStudioWorker={null}
        records={[
          ...sampleRecords,
          { ...sampleRecords[0]!, id: "att-nov", attendance_date: "2026-11-15", status: "Present" },
        ]}
        onAdminMarkAttendance={async () => ({})}
      />,
    );

    fireEvent.click(screen.getByText("Kiran Verma"));
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    expect(screen.queryByText("November 2026")).not.toBeInTheDocument();
    expect(screen.queryByText("January 2026")).not.toBeInTheDocument();

    // Open + Add New Month
    fireEvent.click(screen.getByRole("button", { name: /\+ Add New Month/i }));

    // Rejects duplicate December 2026
    fireEvent.change(screen.getByLabelText(/Select Month/i), { target: { value: "2026-12" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add Month$/i }));
    expect(screen.getByText(/December 2026 is already available/i)).toBeInTheDocument();

    // Rejects pre-December 2026
    fireEvent.change(screen.getByLabelText(/Select Month/i), { target: { value: "2026-11" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add Month$/i }));
    expect(screen.getByText(/Months before December 2026 cannot be added/i)).toBeInTheDocument();

    // Adds January 2027
    fireEvent.change(screen.getByLabelText(/Select Month/i), { target: { value: "2027-01" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add Month$/i }));
    expect(screen.getByText("January 2027")).toBeInTheDocument();
  });

  it("preserves locally saved studio workers in ta_bridals_studio_workers_v1 across query errors", async () => {
    await adminSaveStudioWorker({
      isAdmin: true,
      worker: { full_name: "Afra Editor", role: "Video Editor", email: "afra@example.com" },
    });

    const res = await fetchStudioWorkers({ isAdmin: true });
    expect(res.error).toBeNull();
    expect(res.data.some((w) => w.full_name === "Afra Editor" && w.role === "Video Editor")).toBe(
      true,
    );
  });
});
