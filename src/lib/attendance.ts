import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { formatTime12Hour } from "@/lib/scheduling";
import { calculateEventStartTimestamp } from "@/lib/shootReminders";
import { getKolkataDateString } from "@/lib/shootStatus";

type Shoot = Tables<"shoots">;
type TeamMember = Tables<"team_members">;
type Assignment = Tables<"shoot_assignments">;

export type AttendanceStatus = "Present" | "Late" | "Absent" | "Not Marked";
export type AttendanceSource = "self" | "admin";

export const LATE_GRACE_MINUTES = 15;

export interface StudioWorker {
  id: string;
  user_id: string | null;
  full_name: string;
  role: string;
  email: string | null;
  phone: string | null;
  status: "active" | "inactive";
  created_at: string;
  updated_at: string;
}

export interface AttendanceRecord {
  id: string;
  shoot_id: string | null;
  team_member_id: string | null;
  studio_worker_id?: string | null;
  attendance_date: string;
  scheduled_reporting_time: string;
  check_in_at: string | null;
  check_out_at: string | null;
  status: AttendanceStatus;
  source: AttendanceSource;
  admin_corrected: boolean;
  admin_note: string | null;
  corrected_by: string | null;
  corrected_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReportingDifference {
  diffMinutes: number | null;
  label: string;
  isLate: boolean;
}

const KOLKATA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Formats an ISO timestamp into 12-hour AM/PM time in Asia/Kolkata (+05:30).
 */
export function formatKolkataTime(isoString: string | null | undefined): string {
  if (!isoString) return "—";
  const ms = Date.parse(isoString);
  if (isNaN(ms)) return "—";
  const kolkataDate = new Date(ms + KOLKATA_OFFSET_MS);
  const hours24 = kolkataDate.getUTCHours();
  const minutes = String(kolkataDate.getUTCMinutes()).padStart(2, "0");
  const ampm = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${minutes} ${ampm}`;
}

/**
 * Computes the difference between Scheduled Reporting Time (Asia/Kolkata)
 * and Actual Check-in Time.
 */
export function computeReportingDifference(
  eventDate: string | null | undefined,
  scheduledTime: string | null | undefined,
  checkInIso: string | null | undefined,
): ReportingDifference {
  if (!checkInIso) {
    return { diffMinutes: null, label: "—", isLate: false };
  }
  const scheduledMs = calculateEventStartTimestamp(eventDate, scheduledTime);
  const checkInMs = Date.parse(checkInIso);
  if (scheduledMs === null || isNaN(checkInMs)) {
    return { diffMinutes: null, label: "—", isLate: false };
  }

  const diffMinutes = Math.round((checkInMs - scheduledMs) / 60000);
  const isLate = diffMinutes > LATE_GRACE_MINUTES;

  if (diffMinutes === 0) {
    return { diffMinutes: 0, label: "On time", isLate: false };
  }

  const absMin = Math.abs(diffMinutes);
  const hrs = Math.floor(absMin / 60);
  const mins = absMin % 60;
  const durationText =
    hrs > 0 ? (mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`) : `${mins} min`;

  if (diffMinutes > 0) {
    return {
      diffMinutes,
      label: `+${durationText} late`,
      isLate,
    };
  }

  return {
    diffMinutes,
    label: `${durationText} early`,
    isLate: false,
  };
}

/**
 * Determines self-check-in attendance status ("Present" vs "Late")
 * based on scheduled reporting time in Asia/Kolkata.
 */
export function determineCheckInStatus(
  eventDate: string,
  scheduledTime: string,
  checkInIso: string,
): "Present" | "Late" {
  const diff = computeReportingDifference(eventDate, scheduledTime, checkInIso);
  return diff.isLate ? "Late" : "Present";
}

export function validateCheckIn(params: {
  shoot: Shoot;
  teamMemberId: string;
  assignments: Assignment[];
  existingRecords: AttendanceRecord[];
}): { valid: true } | { valid: false; reason: string } {
  const { shoot, teamMemberId, assignments, existingRecords } = params;

  if (shoot.status === "Cancelled") {
    return { valid: false, reason: "Cannot check in to a cancelled event." };
  }

  const isAssigned = assignments.some(
    (a) => a.shoot_id === shoot.id && a.team_member_id === teamMemberId,
  );
  if (!isAssigned) {
    return { valid: false, reason: "You are not assigned to this event." };
  }

  const existing = existingRecords.find(
    (r) => r.shoot_id === shoot.id && r.team_member_id === teamMemberId,
  );
  if (existing?.check_in_at) {
    return { valid: false, reason: "Duplicate check-in is not allowed for this event." };
  }

  return { valid: true };
}

export function validateCheckOut(params: {
  shootId: string;
  teamMemberId: string;
  existingRecords: AttendanceRecord[];
}): { valid: true; existing: AttendanceRecord } | { valid: false; reason: string } {
  const { shootId, teamMemberId, existingRecords } = params;

  const existing = existingRecords.find(
    (r) => r.shoot_id === shootId && r.team_member_id === teamMemberId,
  );
  if (!existing || !existing.check_in_at) {
    return { valid: false, reason: "You must check in before checking out." };
  }
  if (existing.check_out_at) {
    return { valid: false, reason: "Check-out has already been recorded for this event." };
  }

  return { valid: true, existing };
}

export function formatScheduledTime(timeStr: string | null | undefined): string {
  if (!timeStr) return "—";
  return formatTime12Hour(timeStr) || timeStr;
}

const ATTENDANCE_LOCAL_KEY = "ta_bridals_attendance_store_v1";

function isMissingAttendanceTableError(error: any): boolean {
  if (!error) return false;
  const msg = String(error.message || error.details || "").toLowerCase();
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache") ||
    msg.includes("could not find the table")
  );
}

function readLocalAttendance(): AttendanceRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ATTENDANCE_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalAttendance(records: AttendanceRecord[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ATTENDANCE_LOCAL_KEY, JSON.stringify(records));
  } catch {
    // ignore
  }
}

export async function fetchAttendanceRecords(params: {
  isAdmin: boolean;
  teamMemberId?: string | null;
  studioWorkerId?: string | null;
}): Promise<{ data: AttendanceRecord[]; error: string | null }> {
  if (!params.isAdmin && !params.teamMemberId && !params.studioWorkerId) {
    return { data: [], error: null };
  }

  try {
    let query = (supabase.from("shoot_attendance" as any) as any)
      .select("*")
      .order("attendance_date", { ascending: false });

    if (!params.isAdmin) {
      if (params.studioWorkerId && params.teamMemberId) {
        query = query.or(
          `studio_worker_id.eq.${params.studioWorkerId},team_member_id.eq.${params.teamMemberId}`,
        );
      } else if (params.studioWorkerId) {
        query = query.eq("studio_worker_id", params.studioWorkerId);
      } else if (params.teamMemberId) {
        query = query.eq("team_member_id", params.teamMemberId);
      }
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingAttendanceTableError(error)) {
        const local = readLocalAttendance();
        const filtered = !params.isAdmin
          ? local.filter(
              (r) =>
                (params.studioWorkerId && r.studio_worker_id === params.studioWorkerId) ||
                (params.teamMemberId && r.team_member_id === params.teamMemberId),
            )
          : local;
        return { data: filtered, error: null };
      }
      return { data: [], error: error.message || "Unable to load attendance records." };
    }
    return { data: (data ?? []) as AttendanceRecord[], error: null };
  } catch {
    const local = readLocalAttendance();
    const filtered = !params.isAdmin
      ? local.filter(
          (r) =>
            (params.studioWorkerId && r.studio_worker_id === params.studioWorkerId) ||
            (params.teamMemberId && r.team_member_id === params.teamMemberId),
        )
      : local;
    return { data: filtered, error: null };
  }
}

export async function recordSelfCheckIn(params: {
  shoot: Shoot;
  teamMemberId: string;
  assignments: Assignment[];
  existingRecords: AttendanceRecord[];
  now?: Date;
}): Promise<{ record?: AttendanceRecord; error?: string }> {
  const validation = validateCheckIn(params);
  if (!validation.valid) {
    return { error: validation.reason };
  }

  const checkInIso = (params.now ?? new Date()).toISOString();
  const status = determineCheckInStatus(
    params.shoot.event_date,
    params.shoot.start_time,
    checkInIso,
  );

  const payload = {
    shoot_id: params.shoot.id,
    team_member_id: params.teamMemberId,
    attendance_date: params.shoot.event_date,
    scheduled_reporting_time: params.shoot.start_time,
    check_in_at: checkInIso,
    status,
    source: "self" as const,
    admin_corrected: false,
    updated_at: checkInIso,
  };

  const { data, error } = await (supabase.from("shoot_attendance" as any) as any)
    .upsert(payload, { onConflict: "shoot_id,team_member_id" })
    .select()
    .single();

  if (error) {
    return { error: error.message || "Failed to record check-in." };
  }
  return { record: data as AttendanceRecord };
}

export async function recordSelfCheckOut(params: {
  shootId: string;
  teamMemberId: string;
  existingRecords: AttendanceRecord[];
  now?: Date;
}): Promise<{ record?: AttendanceRecord; error?: string }> {
  const validation = validateCheckOut(params);
  if (!validation.valid) {
    return { error: validation.reason };
  }

  const checkOutIso = (params.now ?? new Date()).toISOString();
  const { data, error } = await (supabase.from("shoot_attendance" as any) as any)
    .update({
      check_out_at: checkOutIso,
      updated_at: checkOutIso,
    })
    .eq("id", validation.existing.id)
    .eq("team_member_id", params.teamMemberId)
    .select()
    .single();

  if (error) {
    return { error: error.message || "Failed to record check-out." };
  }
  return { record: data as AttendanceRecord };
}

export async function adminCorrectAttendance(params: {
  shoot: Shoot;
  teamMemberId: string;
  status: AttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  adminNote: string | null;
  adminUserId: string;
  isAdmin?: boolean;
}): Promise<{ record?: AttendanceRecord; error?: string }> {
  if (params.isAdmin === false) {
    return { error: "Only administrators can correct attendance records." };
  }
  const nowIso = new Date().toISOString();
  const payload = {
    shoot_id: params.shoot.id,
    team_member_id: params.teamMemberId,
    attendance_date: params.shoot.event_date,
    scheduled_reporting_time: params.shoot.start_time,
    check_in_at: params.checkInAt,
    check_out_at: params.checkOutAt,
    status: params.status,
    source: "admin" as const,
    admin_corrected: true,
    admin_note: params.adminNote || null,
    corrected_by: params.adminUserId,
    corrected_at: nowIso,
    updated_at: nowIso,
  };

  const { data, error } = await (supabase.from("shoot_attendance" as any) as any)
    .upsert(payload, { onConflict: "shoot_id,team_member_id" })
    .select()
    .single();

  if (error) {
    if (isMissingAttendanceTableError(error)) {
      const local = readLocalAttendance();
      const existing = local.find(
        (r) => r.shoot_id === params.shoot.id && r.team_member_id === params.teamMemberId,
      );
      const record: AttendanceRecord = {
        id: existing?.id ?? `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ...payload,
        created_at: existing?.created_at ?? nowIso,
      };
      const next = existing
        ? local.map((r) => (r.id === existing.id ? record : r))
        : [record, ...local];
      writeLocalAttendance(next);
      return { record };
    }
    return { error: error.message || "Failed to update attendance record." };
  }
  return { record: data as AttendanceRecord };
}

export async function adminMarkAttendance(params: {
  isAdmin: boolean;
  teamMemberId: string;
  attendanceDate: string;
  shoot: Shoot | null;
  status: AttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  adminNote: string | null;
  adminUserId: string;
  recordId?: string;
}): Promise<{ record?: AttendanceRecord; error?: string }> {
  if (!params.isAdmin) {
    return { error: "Only administrators can manage attendance records." };
  }
  const nowIso = new Date().toISOString();
  const payload = {
    shoot_id: params.shoot ? params.shoot.id : null,
    team_member_id: params.teamMemberId,
    attendance_date: params.shoot ? params.shoot.event_date : params.attendanceDate,
    scheduled_reporting_time: params.shoot ? params.shoot.start_time : "09:00",
    check_in_at: params.checkInAt,
    check_out_at: params.checkOutAt,
    status: params.status,
    source: "admin" as const,
    admin_corrected: true,
    admin_note: params.adminNote || null,
    corrected_by: params.adminUserId,
    corrected_at: nowIso,
    updated_at: nowIso,
  };

  try {
    const query = params.recordId
      ? (supabase.from("shoot_attendance" as any) as any)
          .update(payload)
          .eq("id", params.recordId)
          .select()
          .single()
      : params.shoot
        ? (supabase.from("shoot_attendance" as any) as any)
            .upsert(payload, { onConflict: "shoot_id,team_member_id" })
            .select()
            .single()
        : (supabase.from("shoot_attendance" as any) as any)
            .insert(payload)
            .select()
            .single();

    const { data, error } = await query;
    if (error) {
      if (isMissingAttendanceTableError(error)) {
        const local = readLocalAttendance();
        const existingIdx = params.recordId
          ? local.findIndex((r) => r.id === params.recordId)
          : local.findIndex(
              (r) =>
                r.team_member_id === payload.team_member_id &&
                r.shoot_id === payload.shoot_id &&
                r.attendance_date === payload.attendance_date,
            );
        const existing = existingIdx >= 0 ? local[existingIdx] : null;
        const record: AttendanceRecord = {
          id: existing?.id ?? `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          ...payload,
          created_at: existing?.created_at ?? nowIso,
        };
        const next = existing
          ? local.map((r) => (r.id === existing.id ? record : r))
          : [record, ...local];
        writeLocalAttendance(next);
        return { record };
      }
      return { error: error.message || "Failed to save attendance record." };
    }
    return { record: data as AttendanceRecord };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to save attendance record." };
  }
}

export async function adminDeleteAttendance(params: {
  isAdmin: boolean;
  recordId: string;
}): Promise<{ error?: string }> {
  if (!params.isAdmin) {
    return { error: "Only administrators can delete attendance records." };
  }
  try {
    const { error } = await (supabase.from("shoot_attendance" as any) as any)
      .delete()
      .eq("id", params.recordId);
    if (error) {
      if (isMissingAttendanceTableError(error)) {
        const local = readLocalAttendance();
        writeLocalAttendance(local.filter((r) => r.id !== params.recordId));
        return {};
      }
      return { error: error.message || "Failed to delete attendance record." };
    }
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to delete attendance record." };
  }
}

export interface AttendanceSummaryRow {
  shoot: Shoot;
  member: TeamMember;
  record: AttendanceRecord | null;
  effectiveStatus: AttendanceStatus;
  scheduledTimeFormatted: string;
  checkInFormatted: string;
  checkOutFormatted: string;
  reportingDiff: ReportingDifference;
}

/**
 * Builds attendance rows for assigned (shoot, member) pairs without generating fake records.
 * Unmarked events remain "Not Marked" until checked in or corrected by Admin.
 */
export function buildAttendanceViewRows(params: {
  shoots: Shoot[];
  team: TeamMember[];
  assignments: Assignment[];
  records: AttendanceRecord[];
  filterMemberId?: string;
  filterShootId?: string;
}): AttendanceSummaryRow[] {
  const { shoots, team, assignments, records, filterMemberId, filterShootId } = params;
  const shootMap = new Map(shoots.map((s) => [s.id, s]));
  const memberMap = new Map(team.map((m) => [m.id, m]));
  const recordMap = new Map(records.map((r) => [`${r.shoot_id}::${r.team_member_id}`, r]));

  const seenPairs = new Set<string>();
  const rows: AttendanceSummaryRow[] = [];

  for (const assign of assignments) {
    if (filterMemberId && assign.team_member_id !== filterMemberId) continue;
    if (filterShootId && assign.shoot_id !== filterShootId) continue;

    const pairKey = `${assign.shoot_id}::${assign.team_member_id}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const shoot = shootMap.get(assign.shoot_id);
    const member = memberMap.get(assign.team_member_id);
    if (!shoot || !member) continue;
    if (shoot.status === "Cancelled") continue;

    const record = recordMap.get(pairKey) ?? null;
    const effectiveStatus: AttendanceStatus = record?.status ?? "Not Marked";
    const scheduledTime = record?.scheduled_reporting_time || shoot.start_time;

    rows.push({
      shoot,
      member,
      record,
      effectiveStatus,
      scheduledTimeFormatted: formatScheduledTime(scheduledTime),
      checkInFormatted: formatKolkataTime(record?.check_in_at),
      checkOutFormatted: formatKolkataTime(record?.check_out_at),
      reportingDiff: computeReportingDifference(
        shoot.event_date,
        scheduledTime,
        record?.check_in_at,
      ),
    });
  }

  // Sort most recent events first for attendance log
  rows.sort((a, b) => (b.shoot.event_date || "").localeCompare(a.shoot.event_date || ""));
  return rows;
}

/**
 * Validates daily "Mark Present" check-in (one per team member per Asia/Kolkata calendar day).
 */
export function validateDailyPresentCheckIn(params: {
  teamMemberId: string;
  existingRecords: AttendanceRecord[];
  now?: Date;
}): { valid: true; todayDate: string } | { valid: false; reason: string } {
  const todayDate = getKolkataDateString(params.now ?? new Date());
  const alreadyMarked = params.existingRecords.some(
    (r) =>
      r.team_member_id === params.teamMemberId &&
      r.shoot_id === null &&
      r.attendance_date === todayDate &&
      Boolean(r.check_in_at),
  );
  if (alreadyMarked) {
    return {
      valid: false,
      reason: `Attendance is already marked present for ${todayDate}.`,
    };
  }
  return { valid: true, todayDate };
}

/**
 * Records a daily "Mark Present" check-in using the current server/system timestamp.
 * Team members cannot pass an arbitrary time or mark another member's attendance.
 */
export async function recordDailyPresentCheckIn(params: {
  teamMemberId: string;
  existingRecords: AttendanceRecord[];
  now?: Date;
}): Promise<{ record?: AttendanceRecord; error?: string }> {
  const now = params.now ?? new Date();
  const validation = validateDailyPresentCheckIn({
    teamMemberId: params.teamMemberId,
    existingRecords: params.existingRecords,
    now,
  });
  if (!validation.valid) {
    return { error: validation.reason };
  }

  const checkInIso = now.toISOString();
  const payload = {
    shoot_id: null,
    team_member_id: params.teamMemberId,
    attendance_date: validation.todayDate,
    scheduled_reporting_time: "09:00",
    check_in_at: checkInIso,
    status: "Present" as const,
    source: "self" as const,
    admin_corrected: false,
    updated_at: checkInIso,
  };

  const { data, error } = await (supabase.from("shoot_attendance" as any) as any)
    .insert(payload)
    .select()
    .single();

  if (error) {
    return { error: error.message || "Failed to mark attendance present." };
  }
  return { record: data as AttendanceRecord };
}

/**
 * Records daily check-out for today's "Mark Present" attendance record.
 */
export async function recordDailyCheckOut(params: {
  teamMemberId: string;
  existingRecords: AttendanceRecord[];
  now?: Date;
}): Promise<{ record?: AttendanceRecord; error?: string }> {
  const now = params.now ?? new Date();
  const todayDate = getKolkataDateString(now);
  const existing = params.existingRecords.find(
    (r) =>
      r.team_member_id === params.teamMemberId &&
      r.shoot_id === null &&
      r.attendance_date === todayDate &&
      Boolean(r.check_in_at),
  );
  if (!existing) {
    return { error: "You must mark present before checking out." };
  }
  if (existing.check_out_at) {
    return { error: "Check-out has already been recorded for today." };
  }

  const checkOutIso = now.toISOString();
  const { data, error } = await (supabase.from("shoot_attendance" as any) as any)
    .update({
      check_out_at: checkOutIso,
      updated_at: checkOutIso,
    })
    .eq("id", existing.id)
    .eq("team_member_id", params.teamMemberId)
    .select()
    .single();

  if (error) {
    return { error: error.message || "Failed to record check-out." };
  }
  return { record: data as AttendanceRecord };
}

const STUDIO_WORKERS_LOCAL_KEY = "ta_bridals_studio_workers_v1";

/**
 * Baseline restored Offline Studio Workers (Editors & Designers).
 * Reuses existing authenticated profile IDs where available (e.g. Saniya's admin user_id)
 * without creating duplicate auth accounts or importing Online Event Crew.
 */
export const RESTORED_OFFLINE_STUDIO_WORKERS: StudioWorker[] = [
  {
    id: "sw-restored-asaduddin",
    user_id: null,
    full_name: "Asaduddin Mohd",
    role: "Album Designer",
    email: "mohdasaduddin51@gmail.com",
    phone: null,
    status: "active",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "sw-restored-ashfaq",
    user_id: null,
    full_name: "Ashfaq Osmani",
    role: "Video Editor",
    email: "mohdashfaqosmani@gmail.com",
    phone: null,
    status: "active",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "sw-restored-amaan",
    user_id: null,
    full_name: "Mohd Amaan",
    role: "Video Editor",
    email: "amaanmohammedamaan734@gmail.com",
    phone: null,
    status: "active",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "sw-restored-ghouse",
    user_id: null,
    full_name: "Mohd Ghouse",
    role: "Video Editor",
    email: "mdghouse73050@gmail.com",
    phone: null,
    status: "active",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "sw-restored-moula",
    user_id: null,
    full_name: "Mohd Moula",
    role: "Video Editor",
    email: "mdmoula2018@gmail.com",
    phone: null,
    status: "active",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "3b708451-0308-4297-a270-49c9e5d073ad",
    user_id: "3b708451-0308-4297-a270-49c9e5d073ad",
    full_name: "Saniya",
    role: "Other Studio Worker",
    email: "saniyakausar089@gmail.com",
    phone: "9948026203",
    status: "active",
    created_at: "2026-10-16T16:14:02.167Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "sw-restored-shiva",
    user_id: null,
    full_name: "Shiva Kumar",
    role: "Album Designer",
    email: "shivakumar143@gmail.com",
    phone: null,
    status: "active",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
  },
];

function readLocalStudioWorkers(): StudioWorker[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STUDIO_WORKERS_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalStudioWorkers(workers: StudioWorker[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STUDIO_WORKERS_LOCAL_KEY, JSON.stringify(workers));
  } catch {
    // ignore
  }
}

async function fetchRegisteredOfflineProfiles(params: {
  isAdmin: boolean;
  userId?: string | null;
  email?: string | null;
}): Promise<StudioWorker[]> {
  try {
    const profilesQuery = params.isAdmin
      ? supabase.from("profiles").select("*").eq("approval_status", "approved")
      : params.userId
        ? supabase
            .from("profiles")
            .select("*")
            .eq("user_id", params.userId)
            .eq("approval_status", "approved")
        : null;

    if (!profilesQuery) return [];

    const rolesQuery = params.isAdmin
      ? supabase.from("user_roles").select("user_id, role")
      : params.userId
        ? supabase.from("user_roles").select("user_id, role").eq("user_id", params.userId)
        : null;

    const [profilesRes, rolesRes] = await Promise.all([
      profilesQuery,
      rolesQuery ?? Promise.resolve({ data: [], error: null }),
    ]);

    if (profilesRes.error || !Array.isArray(profilesRes.data)) return [];

    const rolesByUser = new Map<string, string[]>();
    for (const r of rolesRes.data ?? []) {
      const uid = (r as any).user_id as string | undefined;
      const role = (r as any).role as string | undefined;
      if (!uid || !role) continue;
      const list = rolesByUser.get(uid) ?? [];
      list.push(role);
      rolesByUser.set(uid, list);
    }

    const workers: StudioWorker[] = [];
    for (const p of profilesRes.data as any[]) {
      const uid = p.user_id as string | undefined;
      if (!uid) continue;
      const userRoles = rolesByUser.get(uid) ?? [];
      if (userRoles.includes("admin") || userRoles.includes("client")) continue;
      if (rolesByUser.size > 0 && !userRoles.includes("team_member")) continue;

      const emailLower = (params.email ?? "").toLowerCase();
      if (
        !params.isAdmin &&
        uid !== params.userId &&
        (!emailLower || String(p.email ?? "").toLowerCase() !== emailLower)
      ) {
        continue;
      }

      workers.push({
        id: uid,
        user_id: uid,
        full_name: p.display_name || String(p.email ?? "").split("@")[0] || "Offline Team Member",
        role: p.studio_role || "Editor / Designer",
        email: p.email ?? null,
        phone: p.phone_number ?? null,
        status: "active",
        created_at: p.created_at || new Date().toISOString(),
        updated_at: p.updated_at || new Date().toISOString(),
      });
    }

    return workers;
  } catch {
    return [];
  }
}

function mergeStudioWorkers(primary: StudioWorker[], registered: StudioWorker[]): StudioWorker[] {
  const merged = [...primary];
  for (const reg of registered) {
    const regEmail = (reg.email ?? "").trim().toLowerCase();
    const exists = merged.some(
      (w) =>
        w.id === reg.id ||
        (w.user_id && w.user_id === reg.user_id) ||
        (regEmail && w.email && w.email.trim().toLowerCase() === regEmail),
    );
    if (!exists) {
      merged.push(reg);
    }
  }
  return merged.sort((a, b) => a.full_name.localeCompare(b.full_name));
}

/**
 * Fetches registered Studio / Offline Workers (separate from Team Overview shoot crew).
 * Never auto-imports shoot crew from `team_members`.
 */
export async function fetchStudioWorkers(params: {
  isAdmin: boolean;
  userId?: string | null;
  email?: string | null;
}): Promise<{ data: StudioWorker[]; error: string | null }> {
  try {
    const [workersRes, registeredProfiles] = await Promise.all([
      (supabase.from("studio_workers" as any) as any)
        .select("*")
        .order("full_name", { ascending: true }),
      fetchRegisteredOfflineProfiles(params),
    ]);

    const local = readLocalStudioWorkers();
    const { data, error } = workersRes;

    if (error) {
      const combined = mergeStudioWorkers(
        mergeStudioWorkers(local, registeredProfiles),
        RESTORED_OFFLINE_STUDIO_WORKERS,
      );
      if (params.isAdmin) {
        return {
          data: combined,
          error: isMissingAttendanceTableError(error) || combined.length > 0 ? null : error.message || "Unable to load studio workers.",
        };
      }
      const emailLower = (params.email ?? "").toLowerCase();
      return {
        data: combined.filter(
          (w) =>
            (params.userId && w.user_id === params.userId) ||
            (emailLower && w.email?.toLowerCase() === emailLower),
        ),
        error: null,
      };
    }

    const remoteAndLocal = mergeStudioWorkers((data ?? []) as StudioWorker[], local);
    const list = mergeStudioWorkers(
      mergeStudioWorkers(remoteAndLocal, registeredProfiles),
      RESTORED_OFFLINE_STUDIO_WORKERS,
    );
    if (params.isAdmin) return { data: list, error: null };
    const emailLower = (params.email ?? "").toLowerCase();
    return {
      data: list.filter(
        (w) =>
          (params.userId && w.user_id === params.userId) ||
          (emailLower && w.email?.toLowerCase() === emailLower),
      ),
      error: null,
    };
  } catch {
    const local = readLocalStudioWorkers();
    if (params.isAdmin) return { data: local, error: null };
    const emailLower = (params.email ?? "").toLowerCase();
    return {
      data: local.filter(
        (w) =>
          (params.userId && w.user_id === params.userId) ||
          (emailLower && w.email?.toLowerCase() === emailLower),
      ),
      error: null,
    };
  }
}

export async function adminSaveStudioWorker(params: {
  isAdmin: boolean;
  worker: {
    id?: string;
    user_id?: string | null;
    full_name: string;
    role: string;
    email?: string | null;
    phone?: string | null;
    status?: "active" | "inactive";
  };
}): Promise<{ worker?: StudioWorker; error?: string }> {
  if (!params.isAdmin) {
    return { error: "Only administrators can manage studio workers." };
  }
  const nowIso = new Date().toISOString();
  const payload = {
    user_id: params.worker.user_id ?? null,
    full_name: params.worker.full_name.trim(),
    role: params.worker.role.trim() || "Photo Editor",
    email: params.worker.email?.trim().toLowerCase() || null,
    phone: params.worker.phone?.trim() || null,
    status: params.worker.status ?? "active",
    updated_at: nowIso,
  };

  try {
    const query = params.worker.id
      ? (supabase.from("studio_workers" as any) as any)
          .update(payload)
          .eq("id", params.worker.id)
          .select()
          .single()
      : (supabase.from("studio_workers" as any) as any)
          .insert(payload)
          .select()
          .single();

    const { data, error } = await query;
    if (error) {
      if (isMissingAttendanceTableError(error)) {
        const local = readLocalStudioWorkers();
        // Prevent duplicate email/user_id
        if (
          !params.worker.id &&
          ((payload.email && local.some((w) => w.email?.toLowerCase() === payload.email)) ||
            (payload.user_id && local.some((w) => w.user_id === payload.user_id)))
        ) {
          return { error: "A studio worker with this email or account already exists." };
        }
        const saved: StudioWorker = {
          id: params.worker.id ?? `sw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          ...payload,
          created_at: nowIso,
        };
        const next = params.worker.id
          ? local.map((w) => (w.id === saved.id ? saved : w))
          : [...local, saved];
        writeLocalStudioWorkers(next);
        return { worker: saved };
      }
      return { error: error.message || "Failed to save studio worker." };
    }
    return { worker: data as StudioWorker };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to save studio worker." };
  }
}

export async function adminDeleteStudioWorker(params: {
  isAdmin: boolean;
  workerId: string;
}): Promise<{ error?: string }> {
  if (!params.isAdmin) {
    return { error: "Only administrators can remove studio workers." };
  }
  try {
    const { error } = await (supabase.from("studio_workers" as any) as any)
      .delete()
      .eq("id", params.workerId);
    if (error) {
      if (isMissingAttendanceTableError(error)) {
        const local = readLocalStudioWorkers();
        writeLocalStudioWorkers(local.filter((w) => w.id !== params.workerId));
        return {};
      }
      return { error: error.message || "Failed to remove studio worker." };
    }
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to remove studio worker." };
  }
}

/**
 * Admin-only: Mark or update attendance for a registered Studio Worker.
 */
export async function adminMarkStudioWorkerAttendance(params: {
  isAdmin: boolean;
  studioWorkerId: string;
  attendanceDate: string;
  status: AttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  adminNote: string | null;
  adminUserId: string;
  recordId?: string;
}): Promise<{ record?: AttendanceRecord; error?: string }> {
  if (!params.isAdmin) {
    return { error: "Only administrators can manage studio attendance." };
  }
  const nowIso = new Date().toISOString();
  const payload = {
    shoot_id: null,
    team_member_id: null,
    studio_worker_id: params.studioWorkerId,
    attendance_date: params.attendanceDate,
    scheduled_reporting_time: "09:00",
    check_in_at: params.checkInAt,
    check_out_at: params.checkOutAt,
    status: params.status,
    source: "admin" as const,
    admin_corrected: true,
    admin_note: params.adminNote || null,
    corrected_by: params.adminUserId,
    corrected_at: nowIso,
    updated_at: nowIso,
  };

  try {
    const query = params.recordId
      ? (supabase.from("shoot_attendance" as any) as any)
          .update(payload)
          .eq("id", params.recordId)
          .select()
          .single()
      : (supabase.from("shoot_attendance" as any) as any)
          .insert(payload)
          .select()
          .single();

    const { data, error } = await query;
    if (error) {
      if (isMissingAttendanceTableError(error)) {
        const local = readLocalAttendance();
        const existingIdx = params.recordId
          ? local.findIndex((r) => r.id === params.recordId)
          : local.findIndex(
              (r) =>
                r.studio_worker_id === params.studioWorkerId &&
                r.attendance_date === params.attendanceDate &&
                r.shoot_id === null,
            );
        const existing = existingIdx >= 0 ? local[existingIdx] : null;
        const record: AttendanceRecord = {
          id: existing?.id ?? `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          ...payload,
          created_at: existing?.created_at ?? nowIso,
        };
        const next = existing
          ? local.map((r) => (r.id === existing.id ? record : r))
          : [record, ...local];
        writeLocalAttendance(next);
        return { record };
      }
      return { error: error.message || "Failed to save studio attendance." };
    }
    return { record: data as AttendanceRecord };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to save studio attendance." };
  }
}
