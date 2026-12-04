import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { Clock3, Pencil, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Tables } from "@/integrations/supabase/types";
import {
  buildAttendanceViewRows,
  formatKolkataTime,
  type AttendanceRecord,
  type AttendanceStatus,
  type AttendanceSummaryRow,
} from "@/lib/attendance";
import { getKolkataDateString } from "@/lib/shootStatus";

type Shoot = Tables<"shoots">;
type TeamMember = Tables<"team_members">;
type Assignment = Tables<"shoot_assignments">;

interface AttendanceSectionProps {
  isAdmin: boolean;
  shoots: Shoot[];
  team: TeamMember[];
  assignments: Assignment[];
  records: AttendanceRecord[];
  currentWorker: TeamMember | null;
  loading?: boolean;
  onCheckIn?: (shoot: Shoot) => Promise<{ error?: string }>;
  onCheckOut?: (shootId: string) => Promise<{ error?: string }>;
  onMarkDailyPresent?: () => Promise<{ error?: string }>;
  onDailyCheckOut?: () => Promise<{ error?: string }>;
  onAdminMarkAttendance?: (params: {
    teamMemberId: string;
    attendanceDate: string;
    shoot: Shoot | null;
    status: AttendanceStatus;
    checkInAt: string | null;
    checkOutAt: string | null;
    adminNote: string | null;
    recordId?: string;
  }) => Promise<{ error?: string }>;
  onAdminDeleteAttendance?: (recordId: string) => Promise<{ error?: string }>;
  onAdminCorrect?: (params: {
    shoot: Shoot;
    teamMemberId: string;
    status: AttendanceStatus;
    checkInAt: string | null;
    checkOutAt: string | null;
    adminNote: string | null;
  }) => Promise<{ error?: string }>;
}

const STATUS_BADGE_STYLES: Record<AttendanceStatus, string> = {
  Present: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  Late: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  Absent: "border-rose-500/30 bg-rose-500/15 text-rose-300",
  "Not Marked": "border-[#30282e] bg-[#1b181d] text-[#b8adb2]",
};

function toKolkataInputTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (isNaN(ms)) return "";
  const kolkata = new Date(ms + 5.5 * 60 * 60 * 1000);
  const hh = String(kolkata.getUTCHours()).padStart(2, "0");
  const mm = String(kolkata.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function fromKolkataInputTime(dateStr: string, timeStr: string): string | null {
  if (!dateStr || !timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  const iso = `${dateStr}T${timeStr}:00+05:30`;
  const ms = Date.parse(iso);
  return isNaN(ms) ? null : new Date(ms).toISOString();
}

export function AttendanceSection({
  isAdmin,
  shoots,
  team,
  assignments,
  records,
  currentWorker,
  loading = false,
  onAdminMarkAttendance,
  onAdminDeleteAttendance,
  onAdminCorrect,
}: AttendanceSectionProps) {
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [shootFilter, setShootFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: "error" | "success"; text: string } | null>(
    null,
  );

  // Admin correction modal state
  const [editingRow, setEditingRow] = useState<AttendanceSummaryRow | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>("Present");
  const [editCheckIn, setEditCheckIn] = useState<string>("");
  const [editCheckOut, setEditCheckOut] = useState<string>("");
  const [editNote, setEditNote] = useState<string>("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Admin mark/edit daily attendance modal state
  const [markModalOpen, setMarkModalOpen] = useState(false);
  const [markRecordId, setMarkRecordId] = useState<string | undefined>(undefined);
  const [markMemberId, setMarkMemberId] = useState<string>("");
  const [markDate, setMarkDate] = useState<string>(getKolkataDateString());
  const [markShootId, setMarkShootId] = useState<string>("");
  const [markStatus, setMarkStatus] = useState<AttendanceStatus>("Present");
  const [markCheckIn, setMarkCheckIn] = useState<string>("09:00");
  const [markCheckOut, setMarkCheckOut] = useState<string>("");
  const [markNote, setMarkNote] = useState<string>("");
  const [savingMark, setSavingMark] = useState(false);

  const rows = useMemo(() => {
    return buildAttendanceViewRows({
      shoots,
      team,
      assignments,
      records,
      filterMemberId: isAdmin
        ? memberFilter === "all"
          ? undefined
          : memberFilter
        : currentWorker?.id || "__none__",
      filterShootId: isAdmin && shootFilter !== "all" ? shootFilter : undefined,
    }).filter((row) => statusFilter === "all" || row.effectiveStatus === statusFilter);
  }, [shoots, team, assignments, records, isAdmin, memberFilter, shootFilter, statusFilter, currentWorker]);

  const counts = useMemo(() => {
    const base = buildAttendanceViewRows({
      shoots,
      team,
      assignments,
      records,
      filterMemberId: isAdmin ? undefined : currentWorker?.id || "__none__",
    });
    return {
      present: base.filter((r) => r.effectiveStatus === "Present").length,
      late: base.filter((r) => r.effectiveStatus === "Late").length,
      absent: base.filter((r) => r.effectiveStatus === "Absent").length,
      notMarked: base.filter((r) => r.effectiveStatus === "Not Marked").length,
    };
  }, [shoots, team, assignments, records, isAdmin, currentWorker]);

  function openAdminEdit(row: AttendanceSummaryRow) {
    setEditingRow(row);
    setEditStatus(row.effectiveStatus);
    setEditCheckIn(toKolkataInputTime(row.record?.check_in_at));
    setEditCheckOut(toKolkataInputTime(row.record?.check_out_at));
    setEditNote(row.record?.admin_note || "");
  }

  function openAdminMarkNew() {
    if (!isAdmin) return;
    setMarkRecordId(undefined);
    setMarkMemberId(team[0]?.id || "");
    setMarkDate(getKolkataDateString());
    setMarkShootId("");
    setMarkStatus("Present");
    setMarkCheckIn("09:00");
    setMarkCheckOut("");
    setMarkNote("");
    setMarkModalOpen(true);
  }

  function openAdminEditDaily(rec: AttendanceRecord) {
    if (!isAdmin) return;
    setMarkRecordId(rec.id);
    setMarkMemberId(rec.team_member_id);
    setMarkDate(rec.attendance_date);
    setMarkShootId(rec.shoot_id || "");
    setMarkStatus(rec.status);
    setMarkCheckIn(toKolkataInputTime(rec.check_in_at));
    setMarkCheckOut(toKolkataInputTime(rec.check_out_at));
    setMarkNote(rec.admin_note || "");
    setMarkModalOpen(true);
  }

  async function handleSaveMark(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !onAdminMarkAttendance || !markMemberId) return;
    setSavingMark(true);
    setActionMessage(null);
    const selectedShoot = markShootId ? shoots.find((s) => s.id === markShootId) ?? null : null;
    const effectiveDate = selectedShoot ? selectedShoot.event_date : markDate;
    const res = await onAdminMarkAttendance({
      teamMemberId: markMemberId,
      attendanceDate: effectiveDate,
      shoot: selectedShoot,
      status: markStatus,
      checkInAt: fromKolkataInputTime(effectiveDate, markCheckIn),
      checkOutAt: fromKolkataInputTime(effectiveDate, markCheckOut),
      adminNote: markNote.trim() || null,
      recordId: markRecordId,
    });
    setSavingMark(false);
    if (res.error) {
      setActionMessage({ type: "error", text: res.error });
    } else {
      setActionMessage({
        type: "success",
        text: "Attendance record saved.",
      });
      setMarkModalOpen(false);
    }
  }

  async function handleDeleteRecord(recordId: string) {
    if (!isAdmin || !onAdminDeleteAttendance) return;
    setBusyKey(`del-${recordId}`);
    setActionMessage(null);
    const res = await onAdminDeleteAttendance(recordId);
    setBusyKey(null);
    if (res.error) {
      setActionMessage({ type: "error", text: res.error });
    } else {
      setActionMessage({
        type: "success",
        text: "Attendance record deleted.",
      });
    }
  }

  async function handleSaveCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRow || !onAdminCorrect) return;
    setSavingEdit(true);
    setActionMessage(null);
    const res = await onAdminCorrect({
      shoot: editingRow.shoot,
      teamMemberId: editingRow.member.id,
      status: editStatus,
      checkInAt: fromKolkataInputTime(editingRow.shoot.event_date, editCheckIn),
      checkOutAt: fromKolkataInputTime(editingRow.shoot.event_date, editCheckOut),
      adminNote: editNote.trim() || null,
    });
    setSavingEdit(false);
    if (res.error) {
      setActionMessage({ type: "error", text: res.error });
    } else {
      setActionMessage({
        type: "success",
        text: `Updated attendance for ${editingRow.member.full_name} on ${editingRow.shoot.couple_name}.`,
      });
      setEditingRow(null);
    }
  }

  const dailyRecords = useMemo(() => {
    const filtered = records.filter((r) => r.shoot_id === null);
    if (!isAdmin && currentWorker) {
      return filtered.filter((r) => r.team_member_id === currentWorker.id);
    }
    if (isAdmin && memberFilter !== "all") {
      return filtered.filter((r) => r.team_member_id === memberFilter);
    }
    return filtered;
  }, [records, isAdmin, currentWorker, memberFilter]);

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#30282e] bg-[#151317] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#82767d]">Present</p>
          <p className="mt-1.5 font-serif text-2xl text-emerald-300">{counts.present}</p>
        </div>
        <div className="rounded-xl border border-[#30282e] bg-[#151317] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#82767d]">Late</p>
          <p className="mt-1.5 font-serif text-2xl text-amber-300">{counts.late}</p>
        </div>
        <div className="rounded-xl border border-[#30282e] bg-[#151317] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#82767d]">Absent</p>
          <p className="mt-1.5 font-serif text-2xl text-rose-300">{counts.absent}</p>
        </div>
        <div className="rounded-xl border border-[#30282e] bg-[#151317] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#82767d]">
            Not Marked
          </p>
          <p className="mt-1.5 font-serif text-2xl text-[#b8adb2]">{counts.notMarked}</p>
        </div>
      </div>

      {actionMessage && (
        <div
          role="alert"
          className={`rounded-xl border px-4 py-3 text-xs ${
            actionMessage.type === "error"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          {actionMessage.text}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#30282e] bg-[#151317] p-4">
        <div className="flex items-center gap-2 text-xs text-[#b8adb2]">
          <Clock3 className="size-4 text-[#e7a0ad]" />
          <span>
            {isAdmin
              ? "Studio Attendance & Reporting Timings (IST · Asia/Kolkata)"
              : "Your Assigned Events & Attendance (IST · Asia/Kolkata)"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <select
                aria-label="Filter by team member"
                value={memberFilter}
                onChange={(e) => setMemberFilter(e.target.value)}
                className="rounded-lg border border-[#30282e] bg-[#1d171d] px-3 py-1.5 text-xs text-[#f7f0ee]"
              >
                <option value="all">All Team Members</option>
                {team.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by event"
                value={shootFilter}
                onChange={(e) => setShootFilter(e.target.value)}
                className="rounded-lg border border-[#30282e] bg-[#1d171d] px-3 py-1.5 text-xs text-[#f7f0ee]"
              >
                <option value="all">All Events</option>
                {shoots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.couple_name} · {s.event_type} ({s.event_date})
                  </option>
                ))}
              </select>
            </>
          )}
          <select
            aria-label="Filter by attendance status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#30282e] bg-[#1d171d] px-3 py-1.5 text-xs text-[#f7f0ee]"
          >
            <option value="all">All Statuses</option>
            <option value="Present">Present</option>
            <option value="Late">Late</option>
            <option value="Absent">Absent</option>
            <option value="Not Marked">Not Marked</option>
          </select>
          {isAdmin && onAdminMarkAttendance && (
            <Button
              type="button"
              size="sm"
              onClick={openAdminMarkNew}
              className="bg-[#c56c7d] text-xs font-medium text-[#0b0a0c] hover:bg-[#e7a0ad]"
            >
              <Plus className="mr-1 size-3.5" />
              Mark Attendance
            </Button>
          )}
        </div>
      </div>

      {/* Attendance Table */}
      <section className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317] p-6">
        {loading && rows.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#82767d]">Loading attendance...</p>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#82767d]">
            {isAdmin
              ? "No assigned events match the selected filters."
              : "You have no assigned events for attendance yet."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#30282e] text-[#82767d]">
                  <th className="py-2.5 font-medium">Date</th>
                  {isAdmin && <th className="py-2.5 font-medium">Team Member</th>}
                  <th className="py-2.5 font-medium">Project / Event</th>
                  <th className="py-2.5 font-medium">Scheduled</th>
                  <th className="py-2.5 font-medium">Actual Check-In</th>
                  <th className="py-2.5 font-medium">Difference</th>
                  <th className="py-2.5 font-medium">Check-Out</th>
                  <th className="py-2.5 font-medium">Status</th>
                  {isAdmin && <th className="py-2.5 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242026]">
                {rows.map((row) => {
                  const key = `${row.shoot.id}::${row.member.id}`;
                  let formattedDate = row.shoot.event_date;
                  try {
                    formattedDate = format(parseISO(row.shoot.event_date), "d MMM yyyy");
                  } catch {
                    formattedDate = row.shoot.event_date;
                  }

                  return (
                    <tr key={key} className="hover:bg-[#1b181d]">
                      <td className="py-3 font-medium text-[#f7f0ee] whitespace-nowrap">
                        {formattedDate}
                      </td>
                      {isAdmin && (
                        <td className="py-3 text-[#f7f0ee]">
                          <div className="font-medium">{row.member.full_name}</div>
                          <div className="text-[10px] text-[#82767d]">{row.member.role}</div>
                        </td>
                      )}
                      <td className="py-3">
                        <div className="font-medium text-[#f7f0ee]">{row.shoot.couple_name}</div>
                        <div className="text-[10px] text-[#82767d]">{row.shoot.event_type}</div>
                      </td>
                      <td className="py-3 text-[#b8adb2] whitespace-nowrap">
                        {row.scheduledTimeFormatted}
                      </td>
                      <td className="py-3 text-[#f7f0ee] whitespace-nowrap">
                        {row.checkInFormatted}
                      </td>
                      <td className="py-3 whitespace-nowrap">
                        <span
                          className={
                            row.reportingDiff.isLate
                              ? "text-amber-300"
                              : row.reportingDiff.diffMinutes !== null
                                ? "text-emerald-300"
                                : "text-[#82767d]"
                          }
                        >
                          {row.reportingDiff.label}
                        </span>
                      </td>
                      <td className="py-3 text-[#b8adb2] whitespace-nowrap">
                        {row.checkOutFormatted}
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE_STYLES[row.effectiveStatus]}`}
                          >
                            {row.effectiveStatus}
                          </span>
                          {row.record?.admin_corrected && (
                            <span
                              title={row.record.admin_note || "Corrected by Admin"}
                              className="inline-flex items-center gap-0.5 rounded border border-[#d9b98c]/30 bg-[#d9b98c]/10 px-1.5 py-0.5 text-[9px] text-[#d9b98c]"
                            >
                              <ShieldCheck className="size-2.5" /> Admin
                            </span>
                          )}
                        </div>
                      </td>
                      {isAdmin && (
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openAdminEdit(row)}
                              className="h-7 gap-1 border-[#30282e] bg-[#1b181d] px-2.5 text-[11px] text-[#e7a0ad] hover:bg-[#252026]"
                            >
                              <Pencil className="size-3" /> Edit
                            </Button>
                            {row.record && onAdminDeleteAttendance && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busyKey === `del-${row.record.id}`}
                                onClick={() => void handleDeleteRecord(row.record!.id)}
                                className="h-7 gap-1 border-rose-500/30 bg-[#1b181d] px-2 text-[11px] text-rose-300 hover:bg-rose-500/10"
                                aria-label="Delete record"
                              >
                                <Trash2 className="size-3" />
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Daily Studio Attendance History */}
      {dailyRecords.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317] p-6">
          <h3 className="mb-3 font-serif text-lg text-[#f7f0ee]">
            Daily Presence History (IST)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#30282e] text-[#82767d]">
                  <th className="py-2.5 font-medium">Date</th>
                  {isAdmin && <th className="py-2.5 font-medium">Team Member</th>}
                  <th className="py-2.5 font-medium">Check-In</th>
                  <th className="py-2.5 font-medium">Check-Out</th>
                  <th className="py-2.5 font-medium">Status</th>
                  {isAdmin && <th className="py-2.5 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242026]">
                {dailyRecords.map((rec) => {
                  const member = team.find((m) => m.id === rec.team_member_id);
                  return (
                    <tr key={rec.id} className="text-[#f7f0ee]">
                      <td className="py-2.5 text-[#b8adb2]">{rec.attendance_date}</td>
                      {isAdmin && (
                        <td className="py-2.5 font-medium">
                          {member?.full_name || "Team Member"}
                        </td>
                      )}
                      <td className="py-2.5">{formatKolkataTime(rec.check_in_at)}</td>
                      <td className="py-2.5">{formatKolkataTime(rec.check_out_at)}</td>
                      <td className="py-2.5">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE_STYLES[rec.status]}`}
                        >
                          {rec.status}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {onAdminMarkAttendance && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openAdminEditDaily(rec)}
                                className="h-7 gap-1 border-[#30282e] bg-[#1b181d] px-2.5 text-[11px] text-[#e7a0ad]"
                              >
                                <Pencil className="size-3" /> Edit
                              </Button>
                            )}
                            {onAdminDeleteAttendance && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busyKey === `del-${rec.id}`}
                                onClick={() => void handleDeleteRecord(rec.id)}
                                className="h-7 gap-1 border-rose-500/30 bg-[#1b181d] px-2 text-[11px] text-rose-300"
                                aria-label="Delete daily record"
                              >
                                <Trash2 className="size-3" />
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Admin Mark / Edit Attendance Modal */}
      {isAdmin && markModalOpen && (
        <div
          className="studio-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMarkModalOpen(false);
          }}
        >
          <section
            className="studio-modal max-w-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="attendance-mark-title"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                  ADMIN ATTENDANCE MANAGEMENT
                </p>
                <h2 id="attendance-mark-title" className="mt-1 font-serif text-2xl text-[#f7f0ee]">
                  {markRecordId ? "Edit Attendance Record" : "Mark Team Attendance"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMarkModalOpen(false)}
                className="rounded p-1 text-[#82767d] hover:text-[#f7f0ee]"
                aria-label="Close mark modal"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveMark(e)} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs text-[#b8adb2]">Team Member</label>
                <select
                  aria-label="Mark team member"
                  value={markMemberId}
                  onChange={(e) => setMarkMemberId(e.target.value)}
                  className="w-full rounded-lg border border-[#30282e] bg-[#1b181d] px-3 py-2 text-xs text-[#f7f0ee]"
                >
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[#b8adb2]">Date</label>
                  <Input
                    type="date"
                    value={markDate}
                    onChange={(e) => setMarkDate(e.target.value)}
                    className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#b8adb2]">Status</label>
                  <select
                    aria-label="Mark status"
                    value={markStatus}
                    onChange={(e) => setMarkStatus(e.target.value as AttendanceStatus)}
                    className="w-full rounded-lg border border-[#30282e] bg-[#1b181d] px-3 py-2 text-xs text-[#f7f0ee]"
                  >
                    <option value="Present">Present</option>
                    <option value="Late">Late</option>
                    <option value="Absent">Absent</option>
                    <option value="Not Marked">Not Marked</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#b8adb2]">Event (Optional)</label>
                <select
                  aria-label="Mark event"
                  value={markShootId}
                  onChange={(e) => setMarkShootId(e.target.value)}
                  className="w-full rounded-lg border border-[#30282e] bg-[#1b181d] px-3 py-2 text-xs text-[#f7f0ee]"
                >
                  <option value="">Daily Studio Attendance</option>
                  {shoots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.couple_name} · {s.event_type} ({s.event_date})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[#b8adb2]">Check-In (IST)</label>
                  <Input
                    type="time"
                    value={markCheckIn}
                    onChange={(e) => setMarkCheckIn(e.target.value)}
                    className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#b8adb2]">Check-Out (IST)</label>
                  <Input
                    type="time"
                    value={markCheckOut}
                    onChange={(e) => setMarkCheckOut(e.target.value)}
                    className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#b8adb2]">Admin Note</label>
                <Input
                  type="text"
                  placeholder="Optional note..."
                  value={markNote}
                  onChange={(e) => setMarkNote(e.target.value)}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMarkModalOpen(false)}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#b8adb2]"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingMark || !markMemberId}
                  className="bg-[#c56c7d] text-xs text-[#0b0a0c] hover:bg-[#e7a0ad]"
                >
                  {savingMark ? "Saving..." : "Save Attendance"}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Admin Correction Modal */}
      {isAdmin && editingRow && (
        <div
          className="studio-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditingRow(null);
          }}
        >
          <section
            className="studio-modal max-w-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="attendance-edit-title"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                  ADMIN ATTENDANCE CORRECTION
                </p>
                <h2 id="attendance-edit-title" className="mt-1 font-serif text-2xl text-[#f7f0ee]">
                  {editingRow.member.full_name}
                </h2>
                <p className="text-xs text-[#82767d]">
                  {editingRow.shoot.couple_name} · {editingRow.shoot.event_type} (
                  {editingRow.shoot.event_date})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="rounded p-1 text-[#82767d] hover:text-[#f7f0ee]"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveCorrection(e)} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs text-[#b8adb2]">Attendance Status</label>
                <select
                  aria-label="Correction status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                  className="w-full rounded-lg border border-[#30282e] bg-[#1b181d] px-3 py-2 text-xs text-[#f7f0ee]"
                >
                  <option value="Present">Present</option>
                  <option value="Late">Late</option>
                  <option value="Absent">Absent</option>
                  <option value="Not Marked">Not Marked</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[#b8adb2]">
                    Check-In Time (IST)
                  </label>
                  <Input
                    type="time"
                    value={editCheckIn}
                    onChange={(e) => setEditCheckIn(e.target.value)}
                    className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#b8adb2]">
                    Check-Out Time (IST)
                  </label>
                  <Input
                    type="time"
                    value={editCheckOut}
                    onChange={(e) => setEditCheckOut(e.target.value)}
                    className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#b8adb2]">Correction Note</label>
                <Input
                  type="text"
                  placeholder="Optional reason for correction..."
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingRow(null)}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#b8adb2]"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingEdit}
                  className="bg-[#762d40] text-xs text-white hover:bg-[#c56c7d]"
                >
                  {savingEdit ? "Saving..." : "Save Correction"}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
