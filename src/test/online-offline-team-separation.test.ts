import { describe, expect, it, vi } from "vitest";
import { STUDIO_WORKER_ROLES, signUpTeamMember } from "@/lib/auth";
import {
  fetchStudioWorkers,
  validateDailyPresentCheckIn,
  type AttendanceRecord,
} from "@/lib/attendance";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      signUp: vi.fn(async () => ({
        data: { user: { id: "offline-user-1", identities: [{ id: "id-1" }] }, session: null },
        error: null,
      })),
    },
    rpc: vi.fn(async () => ({ data: true, error: null })),
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    })),
  },
}));

describe("Online Event Crew & Offline Post-Production Team Separation", () => {
  it("blocks Online Event Crew (shoot_crew) from creating login accounts", async () => {
    const res = await signUpTeamMember({
      fullName: "Riyaz Photographer",
      email: "riyaz@example.com",
      password: "Password123!",
      confirmPassword: "Password123!",
      mobileNumber: "9182447040",
      workerCategory: "shoot_crew",
    });

    expect(res.success).toBe(false);
    expect(res.user).toBeNull();
    expect(res.error).toMatch(/Online Event Crew/i);
  });

  it("allows Offline Post-Production Team (Editors & Designers) to register for authentication", async () => {
    expect(STUDIO_WORKER_ROLES).toContain("Photo Editor");
    expect(STUDIO_WORKER_ROLES).toContain("Video Editor");
    expect(STUDIO_WORKER_ROLES).toContain("Album Designer");

    const res = await signUpTeamMember({
      fullName: "Kiran Editor",
      email: "kiran.editor@example.com",
      password: "Password123!",
      confirmPassword: "Password123!",
      mobileNumber: "9876500099",
      workerCategory: "studio_worker",
      studioRole: "Video Editor",
    });

    expect(res.success).toBe(true);
    expect(res.user?.id).toBe("offline-user-1");
  });

  it("prevents duplicate daily attendance records", () => {
    const existing: AttendanceRecord[] = [
      {
        id: "att-1",
        shoot_id: null,
        team_member_id: "sw-editor-1",
        studio_worker_id: "sw-editor-1",
        attendance_date: "2026-12-09",
        scheduled_reporting_time: "09:00",
        check_in_at: "2026-12-09T03:45:00.000Z",
        check_out_at: null,
        status: "Present",
        source: "self",
        admin_corrected: false,
        admin_note: null,
        corrected_by: null,
        corrected_at: null,
        created_at: "2026-12-09T03:45:00.000Z",
        updated_at: "2026-12-09T03:45:00.000Z",
      },
    ];

    const now = new Date("2026-12-09T04:00:00.000Z");
    const dupCheck = validateDailyPresentCheckIn({
      teamMemberId: "sw-editor-1",
      existingRecords: existing,
      now,
    });
    expect(dupCheck.valid).toBe(false);
    if (!dupCheck.valid) {
      expect(dupCheck.reason).toMatch(/already/i);
    }

    const newCheck = validateDailyPresentCheckIn({
      teamMemberId: "sw-designer-2",
      existingRecords: existing,
      now,
    });
    expect(newCheck.valid).toBe(true);
  });

  it("retrieves registered approved Editors/Designers for Attendance without importing Online Event Crew", async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === "studio_workers") {
        return {
          select: () => ({
            order: async () => ({
              data: null,
              error: { code: "PGRST205", message: "Table not found" },
            }),
          }),
        } as any;
      }
      if (table === "profiles") {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                {
                  user_id: "admin-1",
                  display_name: "TA bridals",
                  email: "saniyakausar089@gmail.com",
                  phone_number: "9948026203",
                  approval_status: "approved",
                  created_at: "2026-10-16T00:00:00Z",
                  updated_at: "2026-10-16T00:00:00Z",
                },
                {
                  user_id: "editor-1",
                  display_name: "Afra Begum",
                  email: "afrabegum@gmail.com",
                  phone_number: "7989313034",
                  approval_status: "approved",
                  studio_role: "Video Editor",
                  created_at: "2026-12-06T00:00:00Z",
                  updated_at: "2026-12-06T00:00:00Z",
                },
              ],
              error: null,
            }),
          }),
        } as any;
      }
      if (table === "user_roles") {
        return {
          select: async () => ({
            data: [
              { user_id: "admin-1", role: "admin" },
              { user_id: "editor-1", role: "team_member" },
            ],
            error: null,
          }),
        } as any;
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      } as any;
    });

    const res = await fetchStudioWorkers({ isAdmin: true });
    expect(res.error).toBeNull();
    expect(res.data.map((w) => w.full_name)).toEqual([
      "Afra Begum",
      "Asaduddin Mohd",
      "Ashfaq Osmani",
      "Mohd Amaan",
      "Mohd Ghouse",
      "Mohd Moula",
      "Saniya",
      "Shiva Kumar",
    ]);
    expect(res.data).toHaveLength(8);
    expect(res.data.find((w) => w.full_name === "Afra Begum")?.role).toBe("Video Editor");
    expect(res.data.find((w) => w.full_name === "Saniya")?.user_id).toBe(
      "3b708451-0308-4297-a270-49c9e5d073ad",
    );
  });
});
