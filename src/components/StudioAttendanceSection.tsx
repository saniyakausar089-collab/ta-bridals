import { useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { STUDIO_WORKER_ROLES } from "@/lib/auth";
import type { AttendanceRecord, AttendanceStatus, StudioWorker } from "@/lib/attendance";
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

const STARTING_ATTENDANCE_MONTH = "2026-12";
const CUSTOM_MONTHS_STORAGE_KEY = "ta_bridals_attendance_custom_months";

export function buildForwardAttendanceMonths(params: {
  currentMonth: string;
  customMonths?: string[];
  recordMonths?: string[];
}): string[] {
  const monthSet = new Set<string>();
  const endMonth =
    params.currentMonth >= STARTING_ATTENDANCE_MONTH
      ? params.currentMonth
      : STARTING_ATTENDANCE_MONTH;

  let cursor = STARTING_ATTENDANCE_MONTH;
  while (cursor <= endMonth) {
    monthSet.add(cursor);
    const next = shiftMonth(cursor, 1);
    if (next === cursor) break;
    cursor = next;
  }

  for (const ym of params.customMonths ?? []) {
    if (/^\d{4}-\d{2}$/.test(ym) && ym >= STARTING_ATTENDANCE_MONTH) {
      monthSet.add(ym);
    }
  }

  for (const ym of params.recordMonths ?? []) {
    if (/^\d{4}-\d{2}$/.test(ym) && ym >= STARTING_ATTENDANCE_MONTH) {
      monthSet.add(ym);
    }
  }

  return Array.from(monthSet).sort((a, b) => b.localeCompare(a));
}

function readStoredCustomMonths(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CUSTOM_MONTHS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((m): m is string => typeof m === "string" && /^\d{4}-\d{2}$/.test(m))
      : [];
  } catch {
    return [];
  }
}

function writeStoredCustomMonths(months: string[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CUSTOM_MONTHS_STORAGE_KEY, JSON.stringify(months));
  } catch {
    // ignore storage quota errors
  }
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const STATUS_BADGE_STYLES: Record<AttendanceStatus, string> = {
  Present: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  Late: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  Absent: "border-rose-500/30 bg-rose-500/15 text-rose-300",
  "Not Marked": "border-[#30282e] bg-[#1b181d] text-[#82767d]",
};

function formatMonthLabel(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

function shiftMonth(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return ym;
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  const nextY = d.getUTCFullYear();
  const nextM = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${nextY}-${nextM}`;
}

function getDaysInMonth(ym: string): Array<{ dateStr: string; dayNum: number; weekday: string }> {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return [];
  const totalDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const list: Array<{ dateStr: string; dayNum: number; weekday: string }> = [];
  for (let day = 1; day <= totalDays; day++) {
    const d = new Date(Date.UTC(y, m - 1, day));
    const dateStr = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    list.push({
      dateStr,
      dayNum: day,
      weekday: WEEKDAY_NAMES[d.getUTCDay()] ?? "",
    });
  }
  return list;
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
  const currentMonth = getKolkataDateString().slice(0, 7);

  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(
    !isAdmin && currentStudioWorker ? currentStudioWorker.id : null,
  );
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [customMonths, setCustomMonths] = useState<string[]>(() => readStoredCustomMonths());
  const [showAddMonth, setShowAddMonth] = useState(false);
  const [newMonthInput, setNewMonthInput] = useState(() => shiftMonth(currentMonth, 1));
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  // Admin manage studio workers modal
  const [workersModalOpen, setWorkersModalOpen] = useState(false);
  const [newWorkerName, setNewWorkerName] = useState("");
  const [newWorkerRole, setNewWorkerRole] = useState<string>(STUDIO_WORKER_ROLES[0]);
  const [newWorkerEmail, setNewWorkerEmail] = useState("");
  const [newWorkerPhone, setNewWorkerPhone] = useState("");
  const [savingWorker, setSavingWorker] = useState(false);

  const activeWorker = useMemo(() => {
    if (!isAdmin) return currentStudioWorker;
    if (!selectedWorkerId) return null;
    return studioWorkers.find((w) => w.id === selectedWorkerId) ?? null;
  }, [isAdmin, currentStudioWorker, selectedWorkerId, studioWorkers]);

  const workerRecords = useMemo(() => {
    if (!activeWorker) return [];
    return records.filter((r) => r.studio_worker_id === activeWorker.id);
  }, [records, activeWorker]);

  // Forward-only available months starting December 2026 up to current Asia/Kolkata month (+ added future months)
  const availableMonths = useMemo(() => {
    const recordMonths = workerRecords
      .map((r) => (r.attendance_date && r.attendance_date.length >= 7 ? r.attendance_date.slice(0, 7) : ""))
      .filter(Boolean);
    return buildForwardAttendanceMonths({
      currentMonth,
      customMonths,
      recordMonths,
    });
  }, [currentMonth, customMonths, workerRecords]);

  function handleAddNewMonth(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    const ym = newMonthInput.trim();
    if (!/^\d{4}-\d{2}$/.test(ym)) {
      setActionMessage({ type: "error", text: "Please select a valid month (YYYY-MM)." });
      return;
    }
    if (ym < STARTING_ATTENDANCE_MONTH) {
      setActionMessage({
        type: "error",
        text: "Months before December 2026 cannot be added.",
      });
      return;
    }
    if (availableMonths.includes(ym)) {
      setActionMessage({
        type: "error",
        text: `${formatMonthLabel(ym)} is already available.`,
      });
      return;
    }
    const next = Array.from(new Set([...customMonths, ym]));
    setCustomMonths(next);
    writeStoredCustomMonths(next);
    setShowAddMonth(false);
    setActionMessage({ type: "success", text: `Added ${formatMonthLabel(ym)}.` });
  }

  // Map dateStr -> AttendanceRecord for the active worker & selected month
  const recordByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    if (!selectedMonth) return map;
    for (const r of workerRecords) {
      if (r.attendance_date.startsWith(selectedMonth)) {
        map.set(r.attendance_date, r);
      }
    }
    return map;
  }, [workerRecords, selectedMonth]);

  const monthDays = useMemo(() => {
    if (!selectedMonth) return [];
    return getDaysInMonth(selectedMonth);
  }, [selectedMonth]);

  const monthlySummary = useMemo(() => {
    if (!selectedMonth) {
      return { present: 0, absent: 0, unmarked: 0, percentage: 0 };
    }
    let present = 0;
    let absent = 0;
    let unmarked = 0;
    for (const day of monthDays) {
      const rec = recordByDate.get(day.dateStr);
      if (!rec || rec.status === "Not Marked") {
        unmarked += 1;
      } else if (rec.status === "Present" || rec.status === "Late") {
        present += 1;
      } else if (rec.status === "Absent") {
        absent += 1;
      }
    }
    const markedTotal = present + absent;
    const percentage = markedTotal > 0 ? Math.round((present / markedTotal) * 100) : 0;
    return { present, absent, unmarked, percentage };
  }, [selectedMonth, monthDays, recordByDate]);

  const legacyPreservedRecords = useMemo(() => {
    if (!isAdmin) return [];
    return records.filter((r) => !r.studio_worker_id);
  }, [records, isAdmin]);

  async function handleSetDayStatus(dateStr: string, status: "Present" | "Absent") {
    if (!isAdmin || !onAdminMarkAttendance || !activeWorker) return;
    const existing = recordByDate.get(dateStr);
    setBusyKey(`${dateStr}-${status}`);
    setActionMessage(null);
    const res = await onAdminMarkAttendance({
      studioWorkerId: activeWorker.id,
      attendanceDate: dateStr,
      status,
      checkInAt: null,
      checkOutAt: null,
      adminNote: existing?.admin_note ?? null,
      recordId: existing?.id,
    });
    setBusyKey(null);
    if (res.error) {
      setActionMessage({ type: "error", text: res.error });
    }
  }

  async function handleClearDayMark(dateStr: string) {
    if (!isAdmin || !activeWorker) return;
    const existing = recordByDate.get(dateStr);
    if (!existing) return;
    setBusyKey(`${dateStr}-clear`);
    setActionMessage(null);

    if (onAdminDeleteAttendance) {
      const res = await onAdminDeleteAttendance(existing.id);
      setBusyKey(null);
      if (res.error) {
        setActionMessage({ type: "error", text: res.error });
      }
      return;
    }

    if (onAdminMarkAttendance) {
      const res = await onAdminMarkAttendance({
        studioWorkerId: activeWorker.id,
        attendanceDate: dateStr,
        status: "Not Marked",
        checkInAt: null,
        checkOutAt: null,
        adminNote: null,
        recordId: existing.id,
      });
      setBusyKey(null);
      if (res.error) {
        setActionMessage({ type: "error", text: res.error });
      }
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
        <CalendarDays className="mx-auto size-8 text-[#d9b98c]" />
        <h3 className="mt-3 font-serif text-xl text-[#f7f0ee]">
          Studio Attendance (Offline Post-Production Staff)
        </h3>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#b8adb2]">
          Studio Attendance is exclusively for registered offline studio workers (Photo Editors,
          Video Editors, Album Designers). Online event crew are managed separately in Team Overview.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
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

      {/* STEP 1: Select Team Member (Admin) */}
      {isAdmin && !activeWorker && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                Step 1 · Select Team Member
              </p>
              <h2 className="mt-1 font-serif text-xl text-[#f7f0ee]">
                Offline Editors &amp; Designers ({studioWorkers.length})
              </h2>
              <p className="mt-0.5 text-xs text-[#b8adb2]">
                Choose a registered person to view months and mark their monthly attendance sheet.
              </p>
            </div>
            {onAdminSaveStudioWorker && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setWorkersModalOpen(true)}
                className="border-[#30282e] bg-[#1b181d] text-xs !text-[#e7a0ad]"
              >
                <Users className="mr-1.5 size-3.5" />
                Manage Studio Workers ({studioWorkers.length})
              </Button>
            )}
          </div>

          {loading && studioWorkers.length === 0 ? (
            <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
              Loading registered studio staff...
            </div>
          ) : studioWorkers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#30282e] bg-[#151317] p-8 text-center">
              <p className="text-sm font-medium text-[#f7f0ee]">
                No registered offline editors or designers yet.
              </p>
              <p className="mt-1 text-xs text-[#82767d]">
                Registered Editors and Designers appear here automatically. Online Event Crew are
                excluded.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {studioWorkers.map((worker) => {
                const count = records.filter((r) => r.studio_worker_id === worker.id).length;
                return (
                  <button
                    key={worker.id}
                    type="button"
                    onClick={() => {
                      setSelectedWorkerId(worker.id);
                      setSelectedMonth(null);
                    }}
                    className="group flex items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-5 text-left transition-all hover:-translate-y-0.5 hover:border-[#c56c7d]/60 hover:bg-[#1b181d]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-serif text-lg text-[#f7f0ee]">
                        {worker.full_name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[#d9b98c]">{worker.role}</p>
                      {worker.email && (
                        <p className="mt-0.5 truncate text-[11px] text-[#82767d]">{worker.email}</p>
                      )}
                      <p className="mt-2 text-[11px] text-[#b8adb2]">
                        {count} recorded {count === 1 ? "day" : "days"}
                      </p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-[#82767d] transition-transform group-hover:translate-x-0.5 group-hover:text-[#e7a0ad]" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* STEP 2: Select Month */}
      {activeWorker && !selectedMonth && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-5">
            <div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedWorkerId(null);
                    setSelectedMonth(null);
                  }}
                  className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[#30282e] bg-[#100d10] px-3 py-1 text-xs font-medium text-[#b8adb2] hover:text-[#f7f0ee]"
                >
                  <ArrowLeft className="size-3.5" />
                  Back to Team Members
                </button>
              )}
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                Step 2 · Select Month
              </p>
              <h2 className="mt-1 font-serif text-xl text-[#f7f0ee]">
                {activeWorker.full_name} · {activeWorker.role}
              </h2>
            </div>

            {isAdmin && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setActionMessage(null);
                  setShowAddMonth((prev) => !prev);
                }}
                className="border-[#30282e] bg-[#1b181d] text-xs !text-[#e7a0ad]"
              >
                + Add New Month
              </Button>
            )}
          </div>

          {isAdmin && showAddMonth && (
            <form
              noValidate
              onSubmit={handleAddNewMonth}
              className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4"
            >
              <div>
                <label
                  htmlFor="add-attendance-month"
                  className="mb-1 block text-xs text-[#b8adb2]"
                >
                  Select Month (December 2026 or later)
                </label>
                <Input
                  id="add-attendance-month"
                  type="month"
                  min={STARTING_ATTENDANCE_MONTH}
                  value={newMonthInput}
                  onChange={(e) => setNewMonthInput(e.target.value)}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#f7f0ee]"
                  required
                />
              </div>
              <Button
                type="submit"
                size="sm"
                className="bg-[#c56c7d] text-xs font-medium text-[#0b0a0c] hover:bg-[#e7a0ad]"
              >
                Add Month
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowAddMonth(false)}
                className="border-[#30282e] bg-[#1b181d] text-xs !text-[#b8adb2]"
              >
                Cancel
              </Button>
            </form>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {availableMonths.map((ym) => {
              const monthRecs = workerRecords.filter((r) => r.attendance_date.startsWith(ym));
              const presentCount = monthRecs.filter(
                (r) => r.status === "Present" || r.status === "Late",
              ).length;
              const absentCount = monthRecs.filter((r) => r.status === "Absent").length;
              return (
                <button
                  key={ym}
                  type="button"
                  onClick={() => setSelectedMonth(ym)}
                  className="group flex items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4 text-left transition-all hover:-translate-y-0.5 hover:border-[#c56c7d]/60 hover:bg-[#1b181d]"
                >
                  <div>
                    <p className="font-serif text-base text-[#f7f0ee]">{formatMonthLabel(ym)}</p>
                    <p className="mt-1 text-xs text-[#b8adb2]">
                      <span className="text-emerald-300">{presentCount} Present</span>
                      {" · "}
                      <span className="text-rose-300">{absentCount} Absent</span>
                    </p>
                  </div>
                  <ChevronRight className="size-4 text-[#82767d] group-hover:text-[#e7a0ad]" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* STEP 3: Monthly Attendance Sheet */}
      {activeWorker && selectedMonth && (
        <section className="space-y-4">
          {/* Header & Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-5">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWorkerId(null);
                      setSelectedMonth(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#30282e] bg-[#100d10] px-2.5 py-1 text-[11px] text-[#b8adb2] hover:text-[#f7f0ee]"
                  >
                    <ArrowLeft className="size-3" />
                    Team Members
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedMonth(null)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#30282e] bg-[#100d10] px-2.5 py-1 text-[11px] text-[#b8adb2] hover:text-[#f7f0ee]"
                >
                  <ArrowLeft className="size-3" />
                  Select Month
                </button>
              </div>
              <h2 className="font-serif text-2xl text-[#f7f0ee]">{activeWorker.full_name}</h2>
              <p className="mt-0.5 text-xs text-[#d9b98c]">
                {activeWorker.role} · {formatMonthLabel(selectedMonth)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={selectedMonth <= STARTING_ATTENDANCE_MONTH}
                onClick={() =>
                  setSelectedMonth((prev) => {
                    if (!prev) return prev;
                    const next = shiftMonth(prev, -1);
                    return next < STARTING_ATTENDANCE_MONTH ? STARTING_ATTENDANCE_MONTH : next;
                  })
                }
                aria-label="Previous month"
                className="border-[#30282e] bg-[#1b181d] text-xs !text-[#b8adb2]"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="min-w-[120px] text-center text-xs font-medium text-[#f7f0ee]">
                {formatMonthLabel(selectedMonth)}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
                aria-label="Next month"
                className="border-[#30282e] bg-[#1b181d] text-xs !text-[#b8adb2]"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>

          {/* Monthly Summary Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[#30282e] bg-[#151317] p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#82767d]">
                Present Days
              </p>
              <p className="mt-1.5 font-serif text-2xl text-emerald-300">
                {monthlySummary.present}
              </p>
            </div>
            <div className="rounded-xl border border-[#30282e] bg-[#151317] p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#82767d]">
                Absent Days
              </p>
              <p className="mt-1.5 font-serif text-2xl text-rose-300">{monthlySummary.absent}</p>
            </div>
            <div className="rounded-xl border border-[#30282e] bg-[#151317] p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#82767d]">
                Unmarked Days
              </p>
              <p className="mt-1.5 font-serif text-2xl text-[#b8adb2]">
                {monthlySummary.unmarked}
              </p>
            </div>
            <div className="rounded-xl border border-[#30282e] bg-[#151317] p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#82767d]">
                Attendance %
              </p>
              <p className="mt-1.5 font-serif text-2xl text-[#d9b98c]">
                {monthlySummary.percentage}%
              </p>
            </div>
          </div>

          {/* Date-Wise Monthly Sheet */}
          <div className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#30282e] bg-[#100d10] text-[#82767d]">
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Day</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {isAdmin && <th className="px-4 py-3 text-right font-medium">Mark / Edit</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#242026]">
                  {monthDays.map((day) => {
                    const rec = recordByDate.get(day.dateStr);
                    const status: AttendanceStatus = rec ? rec.status : "Not Marked";
                    const isPresent = status === "Present" || status === "Late";
                    const isAbsent = status === "Absent";
                    return (
                      <tr key={day.dateStr} className="hover:bg-[#1b181d]/70">
                        <td className="px-4 py-2.5 font-medium text-[#f7f0ee] whitespace-nowrap">
                          {day.dateStr}
                        </td>
                        <td className="px-4 py-2.5 text-[#b8adb2]">{day.weekday}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_BADGE_STYLES[status]}`}
                            >
                              {isPresent && <Check className="size-3" />}
                              {isPresent ? "Present" : status}
                            </span>
                            {rec?.admin_corrected && (
                              <span className="inline-flex items-center gap-0.5 rounded border border-[#d9b98c]/30 bg-[#d9b98c]/10 px-1.5 py-0.5 text-[9px] text-[#d9b98c]">
                                <ShieldCheck className="size-2.5" /> Admin
                              </span>
                            )}
                          </div>
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyKey === `${day.dateStr}-Present`}
                                onClick={() => void handleSetDayStatus(day.dateStr, "Present")}
                                aria-label={`Mark ${day.dateStr} Present`}
                                className={
                                  isPresent
                                    ? "h-7 bg-emerald-600/30 border border-emerald-500/40 px-2.5 text-[11px] !text-emerald-200"
                                    : "h-7 bg-[#1b181d] border border-[#30282e] px-2.5 text-[11px] !text-emerald-300 hover:bg-emerald-600/20"
                                }
                              >
                                <Check className="mr-1 size-3" />
                                ✓ Present
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyKey === `${day.dateStr}-Absent`}
                                onClick={() => void handleSetDayStatus(day.dateStr, "Absent")}
                                aria-label={`Mark ${day.dateStr} Absent`}
                                className={
                                  isAbsent
                                    ? "h-7 bg-rose-600/30 border border-rose-500/40 px-2.5 text-[11px] !text-rose-200"
                                    : "h-7 bg-[#1b181d] border border-[#30282e] px-2.5 text-[11px] !text-rose-300 hover:bg-rose-600/20"
                                }
                              >
                                Absent
                              </Button>
                              {rec && status !== "Not Marked" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={busyKey === `${day.dateStr}-clear`}
                                  onClick={() => void handleClearDayMark(day.dateStr)}
                                  aria-label={`Clear ${day.dateStr} mark`}
                                  className="h-7 border-[#30282e] bg-[#1b181d] px-2 text-[11px] !text-[#b8adb2]"
                                >
                                  <RotateCcw className="size-3" />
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
          </div>
        </section>
      )}

      {/* Preserved Legacy Historical Records (Admin only, read-only archive) */}
      {isAdmin && legacyPreservedRecords.length > 0 && (
        <section className="rounded-2xl border border-[#30282e] bg-[#151317] p-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
            Preserved Historical Records
          </p>
          <p className="mt-1 text-xs text-[#82767d]">
            {legacyPreservedRecords.length} historical attendance record(s) preserved below without
            auto-reassigning event crew.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#30282e] text-[#82767d]">
                  <th className="py-2 font-medium">Date</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242026]">
                {legacyPreservedRecords.slice(0, 20).map((rec) => (
                  <tr key={rec.id} className="text-[#b8adb2]">
                    <td className="py-2">{rec.attendance_date}</td>
                    <td className="py-2">{rec.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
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
