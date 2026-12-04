import { useMemo, useState } from "react";
import { Clock3, Pencil, Plus, ShieldCheck, Trash2, UserPlus, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { STUDIO_WORKER_ROLES } from "@/lib/auth";
import {
  formatKolkataTime,
  type AttendanceRecord,
  type AttendanceStatus,
  type StudioWorker,
} from "@/lib/attendance";
import { getKolkataDateString } from "@/lib/shootStatus";

interface StudioAttendanceSectionProps {
  isAdmin: boolean;
  studioWorkers: StudioWorker[];
  currentStudioWorker: StudioWorker | null;
  records: AttendanceRecord[];
  loading?: boolean;
  onAdminMarkAttendance?: (params: {
    studioWorkerId: string;
    attendanceDate: string;
    status: AttendanceStatus;
    checkInAt: string | null;
    checkOutAt: string | null;
    adminNote: string | null;
    recordId?: string;
  }) => Promise<{ error?: string }>;
  onAdminDeleteAttendance?: (recordId: string) => Promise<{ error?: string }>;
  onAdminSaveStudioWorker?: (worker: {
    id?: string;
    full_name: string;
    role: string;
    email?: string | null;
    phone?: string | null;
    status?: "active" | "inactive";
  }) => Promise<{ error?: string }>;
  onAdminDeleteStudioWorker?: (workerId: string) => Promise<{ error?: string }>;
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

export function StudioAttendanceSection({
  isAdmin,
  studioWorkers,
  currentStudioWorker,
  records,
  loading = false,
  onAdminMarkAttendance,
  onAdminDeleteAttendance,
  onAdminSaveStudioWorker,
  onAdminDeleteStudioWorker,
}: StudioAttendanceSectionProps) {
  const [workerFilter, setWorkerFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  // Admin mark/edit attendance modal
  const [markModalOpen, setMarkModalOpen] = useState(false);
  const [markRecordId, setMarkRecordId] = useState<string | undefined>(undefined);
  const [markWorkerId, setMarkWorkerId] = useState<string>("");
  const [markDate, setMarkDate] = useState<string>(getKolkataDateString());
  const [markStatus, setMarkStatus] = useState<AttendanceStatus>("Present");
  const [markCheckIn, setMarkCheckIn] = useState<string>("09:30");
  const [markCheckOut, setMarkCheckOut] = useState<string>("");
  const [markNote, setMarkNote] = useState<string>("");
  const [savingMark, setSavingMark] = useState(false);

  // Admin manage studio workers modal
  const [workersModalOpen, setWorkersModalOpen] = useState(false);
  const [newWorkerName, setNewWorkerName] = useState("");
  const [newWorkerRole, setNewWorkerRole] = useState<string>(STUDIO_WORKER_ROLES[0]);
  const [newWorkerEmail, setNewWorkerEmail] = useState("");
  const [newWorkerPhone, setNewWorkerPhone] = useState("");
  const [savingWorker, setSavingWorker] = useState(false);

  const workerById = useMemo(
    () => new Map(studioWorkers.map((w) => [w.id, w])),
    [studioWorkers],
  );

  // Separate studio-worker records from any unlinked legacy shoot-attendance records
  const studioRecords = useMemo(() => {
    const base = records.filter((r) => Boolean(r.studio_worker_id));
    if (!isAdmin) {
      if (!currentStudioWorker) return [];
      return base
        .filter((r) => r.studio_worker_id === currentStudioWorker.id)
        .filter((r) => statusFilter === "all" || r.status === statusFilter);
    }
    return base
      .filter((r) => workerFilter === "all" || r.studio_worker_id === workerFilter)
      .filter((r) => statusFilter === "all" || r.status === statusFilter);
  }, [records, isAdmin, currentStudioWorker, workerFilter, statusFilter]);

  const legacyPreservedRecords = useMemo(() => {
    if (!isAdmin) return [];
    return records.filter((r) => !r.studio_worker_id);
  }, [records, isAdmin]);

  const counts = useMemo(() => {
    const scope = !isAdmin
      ? currentStudioWorker
        ? records.filter((r) => r.studio_worker_id === currentStudioWorker.id)
        : []
      : records.filter((r) => Boolean(r.studio_worker_id));
    return {
      present: scope.filter((r) => r.status === "Present").length,
      late: scope.filter((r) => r.status === "Late").length,
      absent: scope.filter((r) => r.status === "Absent").length,
      notMarked: scope.filter((r) => r.status === "Not Marked").length,
    };
  }, [records, isAdmin, currentStudioWorker]);

  function openMarkNew() {
    if (!isAdmin) return;
    setMarkRecordId(undefined);
    setMarkWorkerId(studioWorkers[0]?.id || "");
    setMarkDate(getKolkataDateString());
    setMarkStatus("Present");
    setMarkCheckIn("09:30");
    setMarkCheckOut("");
    setMarkNote("");
    setMarkModalOpen(true);
  }

  function openEditRecord(rec: AttendanceRecord) {
    if (!isAdmin) return;
    setMarkRecordId(rec.id);
    setMarkWorkerId(rec.studio_worker_id || "");
    setMarkDate(rec.attendance_date);
    setMarkStatus(rec.status);
    setMarkCheckIn(toKolkataInputTime(rec.check_in_at));
    setMarkCheckOut(toKolkataInputTime(rec.check_out_at));
    setMarkNote(rec.admin_note || "");
    setMarkModalOpen(true);
  }

  async function handleSaveMark(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !onAdminMarkAttendance || !markWorkerId) return;
    setSavingMark(true);
    setActionMessage(null);
    const res = await onAdminMarkAttendance({
      studioWorkerId: markWorkerId,
      attendanceDate: markDate,
      status: markStatus,
      checkInAt: fromKolkataInputTime(markDate, markCheckIn),
      checkOutAt: fromKolkataInputTime(markDate, markCheckOut),
      adminNote: markNote.trim() || null,
      recordId: markRecordId,
    });
    setSavingMark(false);
    if (res.error) {
      setActionMessage({ type: "error", text: res.error });
    } else {
      setActionMessage({ type: "success", text: "Studio attendance record saved." });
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
      setActionMessage({ type: "success", text: "Attendance record deleted." });
    }
  }

  async function handleAddStudioWorker(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !onAdminSaveStudioWorker || !newWorkerName.trim()) return;
    setSavingWorker(true);
    setActionMessage(null);
    const res = await onAdminSaveStudioWorker({
      full_name: newWorkerName.trim(),
      role: newWorkerRole,
      email: newWorkerEmail.trim() || null,
      phone: newWorkerPhone.trim() || null,
      status: "active",
    });
    setSavingWorker(false);
    if (res.error) {
      setActionMessage({ type: "error", text: res.error });
    } else {
      setNewWorkerName("");
      setNewWorkerEmail("");
      setNewWorkerPhone("");
      setActionMessage({ type: "success", text: "Registered studio worker added." });
    }
  }

  if (!isAdmin && !currentStudioWorker) {
    return (
      <section className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center">
        <Clock3 className="mx-auto size-8 text-[#d9b98c]" />
        <h3 className="mt-3 font-serif text-xl text-[#f7f0ee]">
          Studio Attendance (Offline Studio Staff)
        </h3>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#b8adb2]">
          Studio Attendance is exclusively for registered offline studio workers (Photo Editors,
          Video Editors, Album Designers). Shoot crew accounts are managed separately in Team
          Overview.
        </p>
      </section>
    );
  }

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
            {isAdmin ? "Studio Workers" : "Not Marked"}
          </p>
          <p className="mt-1.5 font-serif text-2xl text-[#b8adb2]">
            {isAdmin ? studioWorkers.length : counts.notMarked}
          </p>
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

      {/* Filter & Admin Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#30282e] bg-[#151317] p-4">
        <div className="flex items-center gap-2 text-xs text-[#b8adb2]">
          <Clock3 className="size-4 text-[#e7a0ad]" />
          <span>
            {isAdmin
              ? "Registered Studio Workers Attendance (IST · Asia/Kolkata)"
              : `${currentStudioWorker?.full_name} · ${currentStudioWorker?.role} (Read-Only Attendance)`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <select
              aria-label="Filter by studio worker"
              value={workerFilter}
              onChange={(e) => setWorkerFilter(e.target.value)}
              className="rounded-lg border border-[#30282e] bg-[#1d171d] px-3 py-1.5 text-xs text-[#f7f0ee]"
            >
              <option value="all">All Studio Workers</option>
              {studioWorkers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.full_name} ({w.role})
                </option>
              ))}
            </select>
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

          {isAdmin && onAdminSaveStudioWorker && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setWorkersModalOpen(true)}
              className="border-[#30282e] bg-[#1b181d] text-xs text-[#e7a0ad]"
            >
              <Users className="mr-1.5 size-3.5" />
              Manage Studio Workers ({studioWorkers.length})
            </Button>
          )}

          {isAdmin && onAdminMarkAttendance && (
            <Button
              type="button"
              size="sm"
              disabled={studioWorkers.length === 0}
              onClick={openMarkNew}
              className="bg-[#c56c7d] text-xs font-medium text-[#0b0a0c] hover:bg-[#e7a0ad]"
            >
              <Plus className="mr-1 size-3.5" />
              Mark Attendance
            </Button>
          )}
        </div>
      </div>

      {/* Studio Attendance Records Table */}
      <section className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317] p-6">
        {loading && studioRecords.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#82767d]">Loading studio attendance...</p>
        ) : isAdmin && studioWorkers.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-medium text-[#f7f0ee]">
              No registered studio workers yet.
            </p>
            <p className="mt-1 text-xs text-[#82767d]">
              Studio workers register via the Studio Worker signup category or can be added using
              "Manage Studio Workers". Team Overview shoot crew are kept separate.
            </p>
          </div>
        ) : studioRecords.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#82767d]">
            No studio attendance records match your filters yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#30282e] text-[#82767d]">
                  <th className="py-2.5 font-medium">Date</th>
                  {isAdmin && <th className="py-2.5 font-medium">Studio Worker</th>}
                  <th className="py-2.5 font-medium">Check-In (IST)</th>
                  <th className="py-2.5 font-medium">Check-Out (IST)</th>
                  <th className="py-2.5 font-medium">Status</th>
                  <th className="py-2.5 font-medium">Note</th>
                  {isAdmin && <th className="py-2.5 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242026]">
                {studioRecords.map((rec) => {
                  const worker = rec.studio_worker_id
                    ? workerById.get(rec.studio_worker_id)
                    : undefined;
                  return (
                    <tr key={rec.id} className="hover:bg-[#1b181d]">
                      <td className="py-3 font-medium text-[#f7f0ee] whitespace-nowrap">
                        {rec.attendance_date}
                      </td>
                      {isAdmin && (
                        <td className="py-3 text-[#f7f0ee]">
                          <div className="font-medium">
                            {worker?.full_name || "Unknown Studio Worker"}
                          </div>
                          <div className="text-[10px] text-[#82767d]">
                            {worker?.role || "Studio Staff"}
                          </div>
                        </td>
                      )}
                      <td className="py-3 text-[#f7f0ee] whitespace-nowrap">
                        {formatKolkataTime(rec.check_in_at)}
                      </td>
                      <td className="py-3 text-[#b8adb2] whitespace-nowrap">
                        {formatKolkataTime(rec.check_out_at)}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE_STYLES[rec.status]}`}
                          >
                            {rec.status}
                          </span>
                          {rec.admin_corrected && (
                            <span className="inline-flex items-center gap-0.5 rounded border border-[#d9b98c]/30 bg-[#d9b98c]/10 px-1.5 py-0.5 text-[9px] text-[#d9b98c]">
                              <ShieldCheck className="size-2.5" /> Admin
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 text-[#82767d]">{rec.admin_note || "—"}</td>
                      {isAdmin && (
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditRecord(rec)}
                              className="h-7 gap-1 border-[#30282e] bg-[#1b181d] px-2.5 text-[11px] text-[#e7a0ad]"
                            >
                              <Pencil className="size-3" /> Edit
                            </Button>
                            {onAdminDeleteAttendance && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busyKey === `del-${rec.id}`}
                                onClick={() => void handleDeleteRecord(rec.id)}
                                className="h-7 gap-1 border-rose-500/30 bg-[#1b181d] px-2 text-[11px] text-rose-300"
                                aria-label="Delete attendance record"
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

      {/* Preserved Legacy Historical Records (Admin only, read-only archive without guessing) */}
      {isAdmin && legacyPreservedRecords.length > 0 && (
        <section className="rounded-2xl border border-[#30282e] bg-[#151317] p-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
            Preserved Historical Records
          </p>
          <p className="mt-1 text-xs text-[#82767d]">
            {legacyPreservedRecords.length} historical attendance record(s) from before Studio
            Worker separation are safely preserved below without auto-reassigning shoot crew.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#30282e] text-[#82767d]">
                  <th className="py-2 font-medium">Date</th>
                  <th className="py-2 font-medium">Check-In</th>
                  <th className="py-2 font-medium">Check-Out</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242026]">
                {legacyPreservedRecords.slice(0, 20).map((rec) => (
                  <tr key={rec.id} className="text-[#b8adb2]">
                    <td className="py-2">{rec.attendance_date}</td>
                    <td className="py-2">{formatKolkataTime(rec.check_in_at)}</td>
                    <td className="py-2">{formatKolkataTime(rec.check_out_at)}</td>
                    <td className="py-2">{rec.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Admin Mark / Edit Studio Attendance Modal */}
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
            aria-labelledby="studio-att-modal-title"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                  ADMIN STUDIO ATTENDANCE
                </p>
                <h2 id="studio-att-modal-title" className="mt-1 font-serif text-2xl text-[#f7f0ee]">
                  {markRecordId ? "Edit Attendance" : "Mark Studio Attendance"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMarkModalOpen(false)}
                className="rounded p-1 text-[#82767d] hover:text-[#f7f0ee]"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveMark(e)} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs text-[#b8adb2]">Studio Worker</label>
                <select
                  aria-label="Select studio worker"
                  value={markWorkerId}
                  onChange={(e) => setMarkWorkerId(e.target.value)}
                  className="w-full rounded-lg border border-[#30282e] bg-[#1b181d] px-3 py-2 text-xs text-[#f7f0ee]"
                >
                  {studioWorkers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.full_name} ({w.role})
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
                    aria-label="Select attendance status"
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
                <label className="mb-1 block text-xs text-[#b8adb2]">Note</label>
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
                  disabled={savingMark || !markWorkerId}
                  className="bg-[#c56c7d] text-xs text-[#0b0a0c] hover:bg-[#e7a0ad]"
                >
                  {savingMark ? "Saving..." : "Save Attendance"}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Admin Manage Studio Workers Modal */}
      {isAdmin && workersModalOpen && (
        <div
          className="studio-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setWorkersModalOpen(false);
          }}
        >
          <section
            className="studio-modal max-w-lg"
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-workers-modal-title"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                  OFFLINE STUDIO STAFF
                </p>
                <h2
                  id="studio-workers-modal-title"
                  className="mt-1 font-serif text-2xl text-[#f7f0ee]"
                >
                  Manage Studio Workers
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setWorkersModalOpen(false)}
                className="rounded p-1 text-[#82767d] hover:text-[#f7f0ee]"
                aria-label="Close workers modal"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleAddStudioWorker(e)} className="mt-4 space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  placeholder="Full name"
                  value={newWorkerName}
                  onChange={(e) => setNewWorkerName(e.target.value)}
                  required
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                />
                <select
                  aria-label="Studio worker role"
                  value={newWorkerRole}
                  onChange={(e) => setNewWorkerRole(e.target.value)}
                  className="rounded-lg border border-[#30282e] bg-[#1b181d] px-3 py-2 text-xs text-[#f7f0ee]"
                >
                  {STUDIO_WORKER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  type="email"
                  placeholder="Email (matches registered account)"
                  value={newWorkerEmail}
                  onChange={(e) => setNewWorkerEmail(e.target.value)}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                />
                <Input
                  placeholder="Phone (optional)"
                  value={newWorkerPhone}
                  onChange={(e) => setNewWorkerPhone(e.target.value)}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                />
              </div>
              <Button
                type="submit"
                disabled={savingWorker || !newWorkerName.trim()}
                className="w-full bg-[#c56c7d] text-xs text-[#0b0a0c] hover:bg-[#e7a0ad]"
              >
                <UserPlus className="mr-1.5 size-3.5" />
                {savingWorker ? "Adding..." : "Register Studio Worker"}
              </Button>
            </form>

            <div className="mt-5 max-h-60 space-y-2 overflow-y-auto">
              {studioWorkers.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#30282e] bg-[#1b181d] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#f7f0ee]">{w.full_name}</p>
                    <p className="text-[11px] text-[#82767d]">
                      {w.role}
                      {w.email ? ` · ${w.email}` : ""}
                    </p>
                  </div>
                  {onAdminDeleteStudioWorker && (
                    <button
                      type="button"
                      onClick={() => void onAdminDeleteStudioWorker(w.id)}
                      className="rounded p-1 text-[#82767d] hover:text-rose-300"
                      aria-label={`Remove ${w.full_name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {studioWorkers.length === 0 && (
                <p className="py-4 text-center text-xs text-[#82767d]">
                  No studio workers registered yet.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
