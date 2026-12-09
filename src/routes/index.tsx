import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from "date-fns";
import {
  AlertCircle,
  Calendar,
  CalendarDays,
  Clock,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  MapPin,
  Music2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
  Activity,
  BarChart3,
  CalendarClock,
  DollarSign,
  Wallet,
  AlertTriangle,
  Bell,
  Settings,
  MessageSquare,
  FileText,
  Film,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase, getSupabaseConfig } from "@/integrations/supabase/client";
import type { Tables, TablesInsert } from "@/integrations/supabase/types";
import { AnalyticsSection } from "@/components/AnalyticsSection";
import { AvailabilitySection } from "@/components/AvailabilitySection";
import { FinanceSection } from "@/components/FinanceSection";
import { SongLibraryAdminSection } from "@/components/SongLibraryAdminSection";
import { NotificationBadge, AdminNotificationCenter } from "@/components/AdminNotificationCenter";
import { ShootRemindersSection } from "@/components/ShootRemindersSection";
import { getEligibleShootReminders } from "@/lib/shootReminders";
import { AccountSettingsModal } from "@/components/AccountSettingsModal";
import { ShootsManagementView } from "@/components/ShootsManagementView";
import { PostProductionPortal } from "@/components/post-production/PostProductionPortal";
import { TeamAllShootsView } from "@/components/team-portal/TeamAllShootsView";
import { TeamPostProductionView } from "@/components/team-portal/TeamPostProductionView";
import { TeamPostProductionCalendarView } from "@/components/team-portal/TeamPostProductionCalendarView";
import { TeamSongLibraryView } from "@/components/team-portal/TeamSongLibraryView";
import { MessagingView } from "@/components/MessagingView";
import { EventWhatsAppModal } from "@/components/EventWhatsAppModal";
import { EventDetailsPdfModal } from "@/components/EventDetailsPdfModal";
import {
  formatCurrency,
  calculateStudioTotals,
  type ClientInvoiceRecord,
  type ClientPaymentRecord,
  type PayrollObligationRecord,
  type WorkerPaymentRecord,
  type OperatingExpenseRecord,
} from "@/lib/finance";
import type { AvailabilityRequest } from "@/lib/audit";
import {
  calculateStaffingMetrics,
  doEventsOverlap,
  findAllShootConflicts,
  findWorkerConflicts,
} from "@/lib/scheduling";
import {
  approveRegistration,
  checkUserAccess,
  isOwnerEmail,
  rejectRegistration,
  signUpTeamMember,
  validateIndianMobile,
  sanitizeMobileInput,
  signInWithMobileNumber,
  isMobileNumberAvailable,
  linkCurrentAccountMobileNumber,
  STUDIO_WORKER_ROLES,
  type WorkerCategory,
  type AccessStatus,
  type ApprovalStatus,
  type ProfileRecord,
} from "@/lib/auth";
import { DEFAULT_TEAM_ROLES, getCustomRoles, saveCustomRole, getAllRoles } from "@/lib/roles";
import {
  addDaysToKolkataDate,
  getEffectiveShootStatus,
  getKolkataDateString,
} from "@/lib/shootStatus";
import { StudioAttendanceSection } from "@/components/StudioAttendanceSection";
import {
  adminCorrectAttendance,
  adminDeleteAttendance,
  adminDeleteStudioWorker,
  adminMarkAttendance,
  adminMarkStudioWorkerAttendance,
  adminSaveStudioWorker,
  fetchAttendanceRecords,
  fetchStudioWorkers,
  recordDailyCheckOut,
  recordDailyPresentCheckIn,
  recordSelfCheckIn,
  recordSelfCheckOut,
  type AttendanceRecord,
  type AttendanceStatus,
  type StudioWorker,
} from "@/lib/attendance";

export const Route = createFileRoute("/")({
  component: Index,
});

type Shoot = Tables<"shoots">;
type TeamMember = Tables<"team_members">;
type Assignment = Tables<"shoot_assignments">;
type ShootInput = TablesInsert<"shoots">;
type TeamMemberInput = TablesInsert<"team_members">;
type AssignmentInput = Pick<Assignment, "team_member_id" | "assignment_type">;
type Section =
  | "overview"
  | "shoots"
  | "post-production"
  | "messaging"
  | "calendar"
  | "team"
  | "attendance"
  | "availability"
  | "finance"
  | "analytics"
  | "approvals"
  | "songs";

const TEAM_ALLOWED_SECTIONS: Section[] = [
  "overview",
  "post-production",
  "calendar",
  "attendance",
  "songs",
];

const baseNavigation: {
  id: Section;
  label: string;
  mobileLabel: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "overview", label: "Dashboard", mobileLabel: "Home", icon: LayoutDashboard },
  { id: "shoots", label: "All Shoots", mobileLabel: "Shoots", icon: Camera },
  {
    id: "post-production",
    label: "Post-Production",
    mobileLabel: "Post-Prod",
    icon: Film,
  },
  { id: "messaging", label: "Messaging", mobileLabel: "Messaging", icon: MessageSquare },
  { id: "calendar", label: "Calendar", mobileLabel: "Calendar", icon: CalendarDays },
  { id: "team", label: "Team Overview", mobileLabel: "Team", icon: Users },
  { id: "attendance", label: "Attendance", mobileLabel: "Attendance", icon: Clock3 },
  { id: "songs", label: "Song Libraries", mobileLabel: "Songs", icon: Music2 },
];

const teamNavigation: {
  id: Section;
  label: string;
  mobileLabel: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "overview", label: "Offline Overview", mobileLabel: "Home", icon: LayoutDashboard },
  {
    id: "post-production",
    label: "Post-Production",
    mobileLabel: "Post-Prod",
    icon: Film,
  },
  { id: "calendar", label: "Calendar", mobileLabel: "Calendar", icon: CalendarDays },
  { id: "attendance", label: "Attendance", mobileLabel: "Attendance", icon: Clock3 },
  { id: "songs", label: "Song Library", mobileLabel: "Songs", icon: Music2 },
];

const sectionCopy: Record<Section, { title: string; description: string }> = {
  overview: {
    title: "Your studio at a glance",
    description: "A clear view of what's happening across your team.",
  },
  messaging: {
    title: "Messaging",
    description: "Coordinate shoots with assigned crew members via personalized WhatsApp dispatch.",
  },
  shoots: {
    title: "All shoots",
    description: "Search and keep track of every upcoming celebration.",
  },
  "post-production": {
    title: "Post-Production Portal",
    description: "Track event deliverables, editing deadlines, team workload, and client deliveries.",
  },
  calendar: {
    title: "Studio calendar",
    description: "See what's coming up and plan your team's schedule.",
  },
  team: {
    title: "Your team",
    description: "The people who make every celebration unforgettable.",
  },
  attendance: {
    title: "Attendance & Timings",
    description: "Record check-in/check-out and compare scheduled vs actual reporting times (IST).",
  },
  availability: {
    title: "Availability & Leave",
    description: "Manage working windows, unavailable dates, and crew leave requests.",
  },
  finance: {
    title: "Finance & ERP Ledger",
    description: "Invoicing, crew compensation, operating expenses, and event-level profitability.",
  },
  analytics: {
    title: "Workload & Team Analytics",
    description: "Data-driven staffing coverage, role distribution, and workload volume.",
  },
  approvals: {
    title: "Team registrations",
    description: "Review pending signups and manage studio workspace permissions.",
  },
  songs: {
    title: "Song Libraries & Client Approvals",
    description: "Approve wedding clients, organize custom song libraries, and assign playlists.",
  },
};

function Index() {
  const [session, setSession] = useState<Session | null>(null);
  const [access, setAccess] = useState<AccessStatus>("checking");
  const [isAdmin, setIsAdmin] = useState(false);
  const [profileName, setProfileName] = useState("Studio owner");
  const [authError, setAuthError] = useState("");
  const [checkingPending, setCheckingPending] = useState(false);

  const [section, setSection] = useState<Section>("overview");
  const [globalQuery, setGlobalQuery] = useState("");
  const [shoots, setShoots] = useState<Shoot[]>([]);
  const [allShootsForTeamPortal, setAllShootsForTeamPortal] = useState<Shoot[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [registrations, setRegistrations] = useState<ProfileRecord[]>([]);
  const [availabilityRequests, setAvailabilityRequests] = useState<AvailabilityRequest[]>([]);
  const [invoices, setInvoices] = useState<ClientInvoiceRecord[]>([]);
  const [clientPayments, setClientPayments] = useState<ClientPaymentRecord[]>([]);
  const [payroll, setPayroll] = useState<PayrollObligationRecord[]>([]);
  const [workerPayments, setWorkerPayments] = useState<WorkerPaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<OperatingExpenseRecord[]>([]);
  const [studioWorkers, setStudioWorkers] = useState<StudioWorker[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [pendingSongClientsCount, setPendingSongClientsCount] = useState(0);
  const [dataError, setDataError] = useState("");
  const [loadingData, setLoadingData] = useState(false);

  useEffect(() => {
    let mounted = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (!nextSession) {
        setAccess("signed-out");
        setIsAdmin(false);
      } else {
        setAccess("checking");
      }
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setAuthError(error.message);
          setAccess("signed-out");
          return;
        }
        setSession(data.session);
        if (!data.session) setAccess("signed-out");
      })
      .catch((error: unknown) => {
        if (!mounted) return;
        setAuthError(error instanceof Error ? error.message : "Could not restore your session.");
        setAccess("signed-out");
      });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const evaluateAccess = useCallback(async (currentSession: Session) => {
    try {
      const result = await checkUserAccess(currentSession);
      // Route guard: Clients can ONLY open the song library route and are blocked from all admin/team pages
      if (result.role === "client") {
        if (typeof window !== "undefined") {
          window.location.href = "/client";
        }
        return;
      }
      setAccess(result.status);
      setIsAdmin(result.isAdmin);
      setProfileName(result.displayName);
      if (result.errorMessage && result.status === "allowed") {
        setDataError(result.errorMessage);
      }
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : "We couldn't verify your studio access.",
      );
      setAccess("signed-out");
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    void evaluateAccess(session);
  }, [session, evaluateAccess]);

  const handleCheckPendingStatus = useCallback(async () => {
    if (!session) return;
    setCheckingPending(true);
    await evaluateAccess(session);
    setCheckingPending(false);
  }, [session, evaluateAccess]);

  const loadWorkspace = useCallback(async () => {
    setLoadingData(true);
    setDataError("");
    try {
      const [
        shootResult,
        teamResult,
        assignmentResult,
        regResult,
        availResult,
        invResult,
        cpResult,
        prResult,
        wpResult,
        expResult,
        songClientsResult,
      ] = await Promise.all([
        supabase.from("shoots").select("*").order("event_date", { ascending: true }),
        supabase.from("team_members").select("*").order("full_name", { ascending: true }),
        supabase.from("shoot_assignments").select("*"),
        isAdmin
          ? supabase.from("profiles").select("*").order("created_at", { ascending: false })
          : Promise.resolve({ data: null, error: null }),
        supabase.from("availability_requests").select("*").order("start_date", { ascending: true }),
        isAdmin
          ? (supabase
              .from("client_invoices" as any)
              .select("*")
              .order("issue_date", { ascending: false }) as any)
          : Promise.resolve({ data: null, error: null }),
        isAdmin
          ? (supabase
              .from("client_payments" as any)
              .select("*")
              .order("payment_date", { ascending: false }) as any)
          : Promise.resolve({ data: null, error: null }),
        isAdmin
          ? (supabase
              .from("payroll_obligations" as any)
              .select("*")
              .order("created_at", { ascending: false }) as any)
          : Promise.resolve({ data: null, error: null }),
        isAdmin
          ? (supabase
              .from("worker_payments" as any)
              .select("*")
              .order("disbursement_date", { ascending: false }) as any)
          : Promise.resolve({ data: null, error: null }),
        isAdmin
          ? (supabase
              .from("operating_expenses" as any)
              .select("*")
              .order("expense_date", { ascending: false }) as any)
          : Promise.resolve({ data: null, error: null }),
        isAdmin
          ? (supabase
              .from("client_profiles" as any)
              .select("*", { count: "exact", head: true })
              .eq("approval_status", "pending") as any)
          : Promise.resolve({ count: 0, data: null, error: null }),
      ]);

      if (shootResult.error) throw shootResult.error;
      if (teamResult.error) throw teamResult.error;
      if (assignmentResult.error) throw assignmentResult.error;

      // Normalize shoots so both couple_name and "shoot name" are populated
      const normalizedShoots = (shootResult.data ?? []).map((s: any) => {
        let coupleName = s.couple_name || s["shoot name"];
        if (!coupleName && s.notes) {
          const match = s.notes.match(/^\[Couple:\s*([^\]]+)\]/);
          if (match) coupleName = match[1];
        }
        let eventType = s.event_type;
        if (eventType === "Other" && s.notes) {
          const match = s.notes.match(/\[Event Type:\s*([^\]]+)\]/);
          if (match && match[1]) eventType = match[1].trim();
        }
        let plannedCrew = s.planned_team_size;
        if (s.notes) {
          const matchCrew = s.notes.match(/\[Planned Crew:\s*(\d+)\]/);
          if (matchCrew && matchCrew[1]) plannedCrew = parseInt(matchCrew[1], 10);
        }
        let endTime = s.end_time;
        if (!endTime && s.notes) {
          const matchTime = s.notes.match(/\[End Time:\s*([^\]]+)\]/);
          if (matchTime && matchTime[1]) endTime = matchTime[1].trim();
        }
        const title = coupleName || "Untitled Shoot";
        return {
          ...s,
          couple_name: title,
          "shoot name": title,
          event_type: eventType || "Wedding",
          planned_team_size: plannedCrew,
          end_time: endTime,
        };
      });

      const rawTeam = teamResult.data ?? [];
      const rawAssignments = assignmentResult.data ?? [];
      let resolvedWorker: TeamMember | null = null;

      if (isAdmin) {
        setShoots(normalizedShoots);
        setAllShootsForTeamPortal(normalizedShoots);
        setTeam(rawTeam);
        setAssignments(rawAssignments);
      } else {
        const userId = session?.user?.id;
        const userEmail = session?.user?.email?.toLowerCase() ?? "";
        resolvedWorker =
          rawTeam.find((m) => m.user_id && userId && m.user_id === userId) ||
          rawTeam.find((m) => m.email && userEmail && m.email.toLowerCase() === userEmail) ||
          null;
        const workerAssignments = resolvedWorker
          ? rawAssignments.filter((a) => a.team_member_id === resolvedWorker!.id)
          : [];
        const workerShootIds = new Set(workerAssignments.map((a) => a.shoot_id));
        setShoots(normalizedShoots.filter((s: any) => workerShootIds.has(s.id)));
        // Team Portal All Shoots, Post-Production, and Production Calendar use shoots without crew/admin secrets
        setAllShootsForTeamPortal(
          normalizedShoots.map((s: any) => ({
            ...s,
            package_amount: null,
          })),
        );
        setTeam(resolvedWorker ? [resolvedWorker] : []);
        setAssignments(workerAssignments);
      }

      const studioWorkersRes = await fetchStudioWorkers({
        isAdmin,
        userId: session?.user?.id ?? null,
        email: session?.user?.email ?? null,
      });
      setStudioWorkers(studioWorkersRes.data);
      const resolvedStudioWorker = isAdmin ? null : (studioWorkersRes.data[0] ?? null);

      const attendanceRes = await fetchAttendanceRecords({
        isAdmin,
        studioWorkerId: resolvedStudioWorker?.id ?? null,
        teamMemberId: resolvedWorker?.id ?? null,
      });
      setAttendanceRecords(attendanceRes.data);

      if (regResult?.data) {
        setRegistrations(regResult.data as unknown as ProfileRecord[]);
      }
      if (availResult?.data) {
        const allAvail = availResult.data as unknown as AvailabilityRequest[];
        setAvailabilityRequests(
          isAdmin ? allAvail : allAvail.filter((r) => r.user_id === session?.user?.id),
        );
      }

      setInvoices(invResult?.data ? (invResult.data as unknown as ClientInvoiceRecord[]) : []);
      setClientPayments(cpResult?.data ? (cpResult.data as unknown as ClientPaymentRecord[]) : []);
      setPayroll(prResult?.data ? (prResult.data as unknown as PayrollObligationRecord[]) : []);
      setWorkerPayments(wpResult?.data ? (wpResult.data as unknown as WorkerPaymentRecord[]) : []);
      setExpenses(expResult?.data ? (expResult.data as unknown as OperatingExpenseRecord[]) : []);
      setPendingSongClientsCount(songClientsResult?.count ?? 0);
    } catch (error) {
      setDataError(error instanceof Error ? error.message : "We couldn't load your studio data.");
    } finally {
      setLoadingData(false);
    }
  }, [isAdmin, session?.user?.id, session?.user?.email]);

  async function renameClientProject(oldName: string, newName: string) {
    if (!isAdmin) throw new Error("Only the studio owner can rename client projects.");
    if (!session) throw new Error("Sign in as the studio owner to rename client projects.");
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim();
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

    const matchedShoots = shoots.filter(
      (s) =>
        s.couple_name?.toLowerCase() === cleanOld.toLowerCase() ||
        (s as any)["shoot name"]?.toLowerCase() === cleanOld.toLowerCase(),
    );

    for (const s of matchedShoots) {
      const { error } = await supabase
        .from("shoots")
        .update({ couple_name: cleanNew, "shoot name": cleanNew })
        .eq("id", s.id);
      if (error) throw error;
    }

    await loadWorkspace();
  }

  async function saveShoot(
    values: ShootInput,
    crewAssignments?: AssignmentInput[],
    shootId?: string,
  ) {
    if (!isAdmin) throw new Error("Only the studio owner can save shoots.");
    if (!session) throw new Error("Sign in as the studio owner to save shoots.");

    if (!values.event_date || !values.start_time) {
      throw new Error("Event date and start time are required.");
    }

    // Backend validation: Verify no assigned on-site crew member has an overlapping shoot
    const targetAssignments =
      crewAssignments !== undefined
        ? crewAssignments
        : shootId
          ? assignments.filter((a) => a.shoot_id === shootId && a.assignment_type === "on_site")
          : [];

    for (const assign of targetAssignments) {
      if (assign.assignment_type !== "on_site") continue;
      const workerConflicts = findWorkerConflicts({
        shoot: {
          id: shootId,
          event_date: values.event_date,
          start_time: values.start_time,
          end_time: values.end_time || null,
        },
        workerId: assign.team_member_id,
        team,
        shoots,
        assignments,
        availabilityRequests,
      });

      const overlap = workerConflicts.find((c) => c.type === "shoot_overlap");
      if (overlap) {
        throw new Error(overlap.message);
      }
    }

    const shootTitle = values.couple_name || (values as any)["shoot name"] || "Untitled Shoot";
    const payload = {
      ...values,
      couple_name: shootTitle,
      "shoot name": shootTitle,
      ...(shootId ? {} : { created_by: session.user.id }),
    };

    let result = shootId
      ? await supabase.from("shoots").update(payload).eq("id", shootId).select().single()
      : await supabase.from("shoots").insert(payload).select().single();

    if (result.error) {
      if (
        result.error.message?.includes("shoots_event_type_check") ||
        (result.error as any).details?.includes("shoots_event_type_check")
      ) {
        // Fallback: if database has legacy check constraint, save as "Other" and store tag in notes
        const fallbackNotes = payload.notes
          ? `${payload.notes} [Event Type: ${values.event_type}]`
          : `[Event Type: ${values.event_type}]`;
        const fallbackPayload = {
          ...payload,
          event_type: "Other",
          notes: fallbackNotes,
        };
        const fallbackResult = shootId
          ? await supabase
              .from("shoots")
              .update(fallbackPayload)
              .eq("id", shootId)
              .select()
              .single()
          : await supabase.from("shoots").insert(fallbackPayload).select().single();

        if (!fallbackResult.error && fallbackResult.data) {
          result = fallbackResult;
        } else {
          throw new Error(
            `Failed to save shoot: ${result.error.message || result.error.details || "Database error"}`,
          );
        }
      } else if (
        result.error.message?.includes("shoots_check") ||
        (result.error as any).details?.includes("shoots_check") ||
        result.error.message?.includes("shoots_planned_team_size_check") ||
        (result.error as any).details?.includes("shoots_planned_team_size_check")
      ) {
        // Fallback: if database has legacy check constraints (e.g. planned_team_size BETWEEN 7 AND 20,
        // or table-level CHECK (end_time IS NULL OR end_time > start_time) which rejects overnight shoots):
        const tags: string[] = [];
        const fallbackPayload: any = { ...payload };

        if (payload.planned_team_size !== undefined && payload.planned_team_size < 7) {
          fallbackPayload.planned_team_size = 7;
          tags.push(`[Planned Crew: ${payload.planned_team_size}]`);
        }

        if (payload.end_time && payload.start_time && payload.end_time <= payload.start_time) {
          fallbackPayload.end_time = null;
          tags.push(`[End Time: ${payload.end_time}]`);
        }

        if (tags.length === 0) {
          // If neither matched specifically, try resetting end_time to null and bumping planned_team_size to 7
          if (payload.end_time) {
            tags.push(`[End Time: ${payload.end_time}]`);
            fallbackPayload.end_time = null;
          }
          if (payload.planned_team_size && payload.planned_team_size < 7) {
            tags.push(`[Planned Crew: ${payload.planned_team_size}]`);
            fallbackPayload.planned_team_size = 7;
          }
        }

        const currentNotes = (payload.notes || "").trim();
        const fallbackNotes = [currentNotes, ...tags].filter(Boolean).join(" ");
        fallbackPayload.notes = fallbackNotes || null;

        const fallbackResult = shootId
          ? await supabase
              .from("shoots")
              .update(fallbackPayload)
              .eq("id", shootId)
              .select()
              .single()
          : await supabase.from("shoots").insert(fallbackPayload).select().single();

        if (!fallbackResult.error && fallbackResult.data) {
          result = fallbackResult;
        } else {
          throw new Error(
            `Failed to save shoot: ${result.error.message || result.error.details || "Database error"}`,
          );
        }
      } else {
        throw new Error(
          `Failed to save shoot: ${result.error.message || result.error.details || "Database error"}`,
        );
      }
    }

    const savedTitle =
      (result.data as any).couple_name || (result.data as any)["shoot name"] || shootTitle;
    const normalizedSavedShoot = {
      ...result.data,
      couple_name: savedTitle,
      "shoot name": savedTitle,
      event_type: values.event_type || result.data.event_type,
      planned_team_size: values.planned_team_size || result.data.planned_team_size,
      end_time: values.end_time !== undefined ? values.end_time : result.data.end_time,
    };

    if (crewAssignments !== undefined) {
      try {
        const { error: assignError } = await supabase.rpc("replace_shoot_assignments", {
          p_shoot_id: result.data.id,
          p_assignments: crewAssignments,
        });

        if (assignError) {
          if (
            assignError.message?.includes("CREW MEMBER UNAVAILABLE") ||
            assignError.code === "23P01" ||
            assignError.message?.includes("maximum of 20")
          ) {
            throw new Error(assignError.message);
          }
          console.warn(
            "replace_shoot_assignments RPC error, applying direct table fallback:",
            assignError,
          );
          // Direct fallback if RPC is missing in remote database
          await supabase.from("shoot_assignments").delete().eq("shoot_id", result.data.id);
          if (crewAssignments.length > 0) {
            const rows = crewAssignments.map((c) => ({
              shoot_id: result.data.id,
              team_member_id: c.team_member_id,
              assignment_type: c.assignment_type || "on_site",
            }));
            await supabase.from("shoot_assignments").insert(rows);
          }
        }
      } catch (rpcErr) {
        if (rpcErr instanceof Error && rpcErr.message.includes("CREW MEMBER UNAVAILABLE")) {
          throw rpcErr;
        }
        console.warn("RPC invocation exception, fallback directly to table:", rpcErr);
        await supabase.from("shoot_assignments").delete().eq("shoot_id", result.data.id);
        if (crewAssignments.length > 0) {
          const rows = crewAssignments.map((c) => ({
            shoot_id: result.data.id,
            team_member_id: c.team_member_id,
            assignment_type: c.assignment_type || "on_site",
          }));
          await supabase.from("shoot_assignments").insert(rows);
        }
      }

      const { data: updatedAssignments, error: loadError } = await supabase
        .from("shoot_assignments")
        .select("*");
      if (!loadError && updatedAssignments) {
        setAssignments(updatedAssignments);
      }
    }

    setShoots((current) =>
      [
        ...current.filter((shoot) => shoot.id !== normalizedSavedShoot.id),
        normalizedSavedShoot,
      ].sort((a, b) => a.event_date.localeCompare(b.event_date)),
    );
  }

  async function deleteShoot(shootId: string) {
    if (!isAdmin) throw new Error("Only the studio owner can delete shoots.");
    if (!session) throw new Error("Sign in as the studio owner to delete shoots.");

    const { error } = await supabase.from("shoots").delete().eq("id", shootId);
    if (error) throw error;

    setShoots((current) => current.filter((shoot) => shoot.id !== shootId));
    setAssignments((current) => current.filter((assignment) => assignment.shoot_id !== shootId));
  }

  async function saveShootAssignments(shootId: string, values: AssignmentInput[]) {
    if (!isAdmin) throw new Error("Only the studio owner can manage shoot assignments.");
    if (!session) throw new Error("Sign in as the studio owner to manage shoot assignments.");

    const targetShoot = shoots.find((s) => s.id === shootId);
    if (!targetShoot) throw new Error("Shoot not found.");

    // Global crew availability check across all shoots
    for (const assign of values) {
      if (assign.assignment_type !== "on_site") continue;
      const workerConflicts = findWorkerConflicts({
        shoot: {
          id: shootId,
          event_date: targetShoot.event_date,
          start_time: targetShoot.start_time,
          end_time: targetShoot.end_time,
        },
        workerId: assign.team_member_id,
        team,
        shoots,
        assignments,
        availabilityRequests,
      });

      const overlap = workerConflicts.find((c) => c.type === "shoot_overlap");
      if (overlap) {
        throw new Error(overlap.message);
      }
    }

    try {
      const { error } = await supabase.rpc("replace_shoot_assignments", {
        p_shoot_id: shootId,
        p_assignments: values,
      });
      if (error) {
        if (
          error.message?.includes("CREW MEMBER UNAVAILABLE") ||
          error.code === "23P01" ||
          error.message?.includes("maximum of 20")
        ) {
          throw new Error(error.message);
        }
        console.warn("replace_shoot_assignments RPC error, applying direct table fallback:", error);
        await supabase.from("shoot_assignments").delete().eq("shoot_id", shootId);
        if (values.length > 0) {
          const rows = values.map((c) => ({
            shoot_id: shootId,
            team_member_id: c.team_member_id,
            assignment_type: c.assignment_type || "on_site",
          }));
          await supabase.from("shoot_assignments").insert(rows);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("CREW MEMBER UNAVAILABLE")) {
        throw err;
      }
      await supabase.from("shoot_assignments").delete().eq("shoot_id", shootId);
      if (values.length > 0) {
        const rows = values.map((c) => ({
          shoot_id: shootId,
          team_member_id: c.team_member_id,
          assignment_type: c.assignment_type || "on_site",
        }));
        await supabase.from("shoot_assignments").insert(rows);
      }
    }

    const { data, error: loadError } = await supabase.from("shoot_assignments").select("*");
    if (loadError) throw loadError;
    setAssignments(data ?? []);
  }

  async function saveTeamMember(values: TeamMemberInput, memberId?: string) {
    if (!isAdmin) throw new Error("Only the studio owner can save team members.");
    if (!session) throw new Error("Sign in as the studio owner to save team members.");

    const result = memberId
      ? await supabase.from("team_members").update(values).eq("id", memberId).select().single()
      : await supabase.from("team_members").insert(values).select().single();
    if (result.error) throw result.error;

    setTeam((current) =>
      [...current.filter((member) => member.id !== result.data.id), result.data].sort((a, b) =>
        a.full_name.localeCompare(b.full_name),
      ),
    );
  }

  async function deleteTeamMember(memberId: string) {
    if (!isAdmin) throw new Error("Only the studio owner can remove team members.");
    if (!session) throw new Error("Sign in as the studio owner to remove team members.");

    const { error } = await supabase.from("team_members").delete().eq("id", memberId);
    if (error) throw error;

    setTeam((current) => current.filter((member) => member.id !== memberId));
    setAssignments((current) =>
      current.filter((assignment) => assignment.team_member_id !== memberId),
    );
  }

  async function submitAvailabilityRequest(input: any) {
    if (!session) throw new Error("You must be signed in to submit availability requests.");
    const { error } = await supabase.from("availability_requests").insert({
      ...input,
      user_id: session.user.id,
      status: "pending",
    });
    if (error) throw error;
    await loadWorkspace();
  }

  async function reviewAvailabilityRequest(requestId: string, status: "approved" | "rejected") {
    if (!isAdmin) throw new Error("Only administrators can review availability requests.");
    if (!session) throw new Error("Sign in as an administrator to review requests.");

    const { error } = await supabase
      .from("availability_requests")
      .update({
        status,
        reviewed_by: session.user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", requestId);
    if (error) throw error;

    await loadWorkspace();
  }

  // ERP & Finance Ledger Handlers
  async function handleCreateInvoice(input: any) {
    if (!session) throw new Error("Sign in required.");
    const { data, error } = await supabase
      .from("client_invoices" as any)
      .insert(input)
      .select()
      .single();
    if (error) throw error;

    await loadWorkspace();
  }

  async function handleRecordClientPayment(input: any) {
    if (!session) throw new Error("Sign in required.");
    const { data, error } = await supabase
      .from("client_payments" as any)
      .insert(input)
      .select()
      .single();
    if (error) throw error;

    await loadWorkspace();
  }

  async function handleCreatePayrollObligation(input: any) {
    if (!session) throw new Error("Sign in required.");
    const net = Math.max(
      0,
      Number(input.base_amount || 0) +
        Number(input.allowance_amount || 0) -
        Number(input.deduction_amount || 0),
    );

    const { data, error } = await supabase
      .from("payroll_obligations" as any)
      .insert({ ...input, net_payable: net, balance_due: net, status: "approved" })
      .select()
      .single();
    if (error) throw error;

    await loadWorkspace();
  }

  async function handleDisburseWorkerPayment(input: any) {
    if (!session) throw new Error("Sign in required.");
    const { data, error } = await supabase
      .from("worker_payments" as any)
      .insert(input)
      .select()
      .single();
    if (error) throw error;

    await loadWorkspace();
  }

  async function handleRecordExpense(input: any) {
    if (!session) throw new Error("Sign in required.");
    const amount = Number(input.amount);
    const isPaid = input.payment_status === "paid";

    const { data, error } = await supabase
      .from("operating_expenses" as any)
      .insert({
        ...input,
        amount,
        amount_paid: isPaid ? amount : 0,
        status: "approved",
      })
      .select()
      .single();
    if (error) throw error;

    await loadWorkspace();
  }

  async function handleApprovePayroll(obligationId: string) {
    if (!isAdmin || !session) return;
    const { error } = await supabase
      .from("payroll_obligations" as any)
      .update({ status: "approved", approved_at: new Date().toISOString() })
      .eq("id", obligationId);
    if (error) throw error;

    await loadWorkspace();
  }

  async function handleApproveExpense(expenseId: string) {
    if (!isAdmin || !session) return;
    const { error } = await supabase
      .from("operating_expenses" as any)
      .update({ status: "approved" })
      .eq("id", expenseId);
    if (error) throw error;

    await loadWorkspace();
  }

  useEffect(() => {
    if (access !== "allowed" || !session) return;
    void loadWorkspace();

    const channel = supabase
      .channel("studio-workspace-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "shoots" }, () => {
        void loadWorkspace();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "shoot_assignments" }, () => {
        void loadWorkspace();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "team_members" }, () => {
        void loadWorkspace();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
        void loadWorkspace();
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "availability_requests" },
        () => {
          void loadWorkspace();
        },
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "operating_expenses" }, () => {
        void loadWorkspace();
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "payroll_obligations" },
        () => {
          void loadWorkspace();
        },
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "client_profiles" }, () => {
        void loadWorkspace();
      })
      .subscribe();

    const handleFocus = () => {
      void loadWorkspace();
    };
    window.addEventListener("focus", handleFocus);

    const pollInterval = window.setInterval(() => {
      void loadWorkspace();
    }, 60000);

    return () => {
      void supabase.removeChannel(channel);
      window.removeEventListener("focus", handleFocus);
      window.clearInterval(pollInterval);
    };
  }, [access, session, loadWorkspace]);

  async function handleSignOut() {
    const { error } = await supabase.auth.signOut();
    if (error) {
      setAuthError(`Could not sign out: ${error.message}`);
      return;
    }
    setSession(null);
    setAccess("signed-out");
    setIsAdmin(false);
    setShoots([]);
    setTeam([]);
    setAssignments([]);
    setRegistrations([]);
    setInvoices([]);
    setClientPayments([]);
    setPayroll([]);
    setWorkerPayments([]);
    setExpenses([]);
    setAttendanceRecords([]);
  }

  async function handleCheckIn(shoot: Shoot): Promise<{ error?: string }> {
    const userId = session?.user?.id;
    const userEmail = session?.user?.email?.toLowerCase() ?? "";
    const worker =
      team.find((m) => m.user_id && userId && m.user_id === userId) ||
      team.find((m) => m.email && userEmail && m.email.toLowerCase() === userEmail) ||
      null;
    if (!worker) {
      return { error: "Your team member profile could not be matched." };
    }
    const res = await recordSelfCheckIn({
      shoot,
      teamMemberId: worker.id,
      assignments,
      existingRecords: attendanceRecords,
    });
    if (res.record) {
      setAttendanceRecords((prev) => {
        const idx = prev.findIndex((r) => r.id === res.record!.id);
        return idx >= 0
          ? prev.map((r, i) => (i === idx ? res.record! : r))
          : [res.record!, ...prev];
      });
    }
    return { error: res.error };
  }

  async function handleCheckOut(shootId: string): Promise<{ error?: string }> {
    const userId = session?.user?.id;
    const userEmail = session?.user?.email?.toLowerCase() ?? "";
    const worker =
      team.find((m) => m.user_id && userId && m.user_id === userId) ||
      team.find((m) => m.email && userEmail && m.email.toLowerCase() === userEmail) ||
      null;
    if (!worker) {
      return { error: "Your team member profile could not be matched." };
    }
    const res = await recordSelfCheckOut({
      shootId,
      teamMemberId: worker.id,
      existingRecords: attendanceRecords,
    });
    return { error: res.error };
  }

  async function handleMarkDailyPresent(): Promise<{ error?: string }> {
    const userId = session?.user?.id;
    const userEmail = session?.user?.email?.toLowerCase() ?? "";
    const worker =
      team.find((m) => m.user_id && userId && m.user_id === userId) ||
      team.find((m) => m.email && userEmail && m.email.toLowerCase() === userEmail) ||
      null;
    if (!worker) {
      return { error: "Your team member profile could not be matched." };
    }
    const res = await recordDailyPresentCheckIn({
      teamMemberId: worker.id,
      existingRecords: attendanceRecords,
    });
    if (res.record) {
      setAttendanceRecords((prev) => [res.record!, ...prev]);
    }
    return { error: res.error };
  }

  async function handleDailyCheckOut(): Promise<{ error?: string }> {
    const userId = session?.user?.id;
    const userEmail = session?.user?.email?.toLowerCase() ?? "";
    const worker =
      team.find((m) => m.user_id && userId && m.user_id === userId) ||
      team.find((m) => m.email && userEmail && m.email.toLowerCase() === userEmail) ||
      null;
    if (!worker) {
      return { error: "Your team member profile could not be matched." };
    }
    const res = await recordDailyCheckOut({
      teamMemberId: worker.id,
      existingRecords: attendanceRecords,
    });
    if (res.record) {
      setAttendanceRecords((prev) =>
        prev.map((r) => (r.id === res.record!.id ? res.record! : r)),
      );
    }
    return { error: res.error };
  }

  async function handleAdminCorrectAttendance(params: {
    shoot: Shoot;
    teamMemberId: string;
    status: AttendanceStatus;
    checkInAt: string | null;
    checkOutAt: string | null;
    adminNote: string | null;
  }): Promise<{ error?: string }> {
    if (!isAdmin || !session?.user?.id) {
      return { error: "Only administrators can correct attendance records." };
    }
    const res = await adminCorrectAttendance({
      ...params,
      adminUserId: session.user.id,
      isAdmin,
    });
    if (res.record) {
      setAttendanceRecords((prev) => {
        const idx = prev.findIndex(
          (r) =>
            r.shoot_id === res.record!.shoot_id && r.team_member_id === res.record!.team_member_id,
        );
        return idx >= 0
          ? prev.map((r, i) => (i === idx ? res.record! : r))
          : [res.record!, ...prev];
      });
    }
    return { error: res.error };
  }

  async function handleAdminMarkAttendance(params: {
    teamMemberId: string;
    attendanceDate: string;
    shoot: Shoot | null;
    status: AttendanceStatus;
    checkInAt: string | null;
    checkOutAt: string | null;
    adminNote: string | null;
    recordId?: string;
  }): Promise<{ error?: string }> {
    if (!isAdmin || !session?.user?.id) {
      return { error: "Only administrators can manage attendance records." };
    }
    const res = await adminMarkAttendance({
      ...params,
      isAdmin,
      adminUserId: session.user.id,
    });
    if (res.record) {
      setAttendanceRecords((prev) => {
        const idx = prev.findIndex((r) => r.id === res.record!.id);
        return idx >= 0
          ? prev.map((r, i) => (i === idx ? res.record! : r))
          : [res.record!, ...prev];
      });
    }
    return { error: res.error };
  }

  async function handleAdminDeleteAttendance(recordId: string): Promise<{ error?: string }> {
    if (!isAdmin || !session?.user?.id) {
      return { error: "Only administrators can delete attendance records." };
    }
    const res = await adminDeleteAttendance({ isAdmin, recordId });
    if (!res.error) {
      setAttendanceRecords((prev) => prev.filter((r) => r.id !== recordId));
    }
    return { error: res.error };
  }

  async function handleAdminMarkStudioAttendance(params: {
    studioWorkerId: string;
    attendanceDate: string;
    status: AttendanceStatus;
    checkInAt: string | null;
    checkOutAt: string | null;
    adminNote: string | null;
    recordId?: string;
  }): Promise<{ error?: string }> {
    if (!isAdmin || !session?.user?.id) {
      return { error: "Only administrators can manage studio attendance." };
    }
    const res = await adminMarkStudioWorkerAttendance({
      ...params,
      isAdmin,
      adminUserId: session.user.id,
    });
    if (res.record) {
      setAttendanceRecords((prev) => {
        const idx = prev.findIndex((r) => r.id === res.record!.id);
        return idx >= 0
          ? prev.map((r, i) => (i === idx ? res.record! : r))
          : [res.record!, ...prev];
      });
    }
    return { error: res.error };
  }

  async function handleAdminSaveStudioWorker(worker: {
    id?: string;
    full_name: string;
    role: string;
    email?: string | null;
    phone?: string | null;
    status?: "active" | "inactive";
  }): Promise<{ error?: string }> {
    if (!isAdmin) return { error: "Only administrators can manage studio workers." };
    const res = await adminSaveStudioWorker({ isAdmin, worker });
    if (res.worker) {
      setStudioWorkers((prev) => {
        const idx = prev.findIndex((w) => w.id === res.worker!.id);
        return idx >= 0
          ? prev.map((w, i) => (i === idx ? res.worker! : w))
          : [...prev, res.worker!].sort((a, b) => a.full_name.localeCompare(b.full_name));
      });
    }
    return { error: res.error };
  }

  async function handleAdminDeleteStudioWorker(workerId: string): Promise<{ error?: string }> {
    if (!isAdmin) return { error: "Only administrators can remove studio workers." };
    const res = await adminDeleteStudioWorker({ isAdmin, workerId });
    if (!res.error) {
      setStudioWorkers((prev) => prev.filter((w) => w.id !== workerId));
      setAttendanceRecords((prev) => prev.filter((r) => r.studio_worker_id !== workerId));
    }
    return { error: res.error };
  }

  if (session && access === "pending") {
    return (
      <PendingApprovalScreen
        displayName={profileName}
        email={session.user.email || ""}
        checkingStatus={checkingPending}
        onCheckStatus={() => void handleCheckPendingStatus()}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  if (session && access === "rejected") {
    return (
      <RejectedScreen
        displayName={profileName}
        email={session.user.email || ""}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  if (!session || access === "signed-out") {
    return <AuthScreen error={authError} onDismissError={() => setAuthError("")} />;
  }

  if (access === "checking") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0b0a0c] text-[#f7f0ee]">
        <div className="flex items-center gap-3 text-sm">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Checking your studio access…
        </div>
      </main>
    );
  }

  return (
    <Workspace
      section={section}
      onSectionChange={setSection}
      globalQuery={globalQuery}
      onGlobalQueryChange={setGlobalQuery}
      profileName={profileName}
      isAdmin={isAdmin}
      shoots={shoots}
      allShootsForTeamPortal={allShootsForTeamPortal}
      team={team}
      assignments={assignments}
      registrations={registrations}
      onRegistrationsChange={setRegistrations}
      loading={loadingData}
      error={dataError}
      onRefresh={() => void loadWorkspace()}
      onSignOut={() => void handleSignOut()}
      onSaveShoot={saveShoot}
      onDeleteShoot={deleteShoot}
      onSaveAssignments={saveShootAssignments}
      onRenameProject={renameClientProject}
      onSaveTeamMember={saveTeamMember}
      onDeleteTeamMember={deleteTeamMember}
      availabilityRequests={availabilityRequests}
      currentUserId={session?.user?.id}
      currentUserEmail={session?.user?.email}
      pendingSongClientsCount={pendingSongClientsCount}
      onSubmitAvailabilityRequest={submitAvailabilityRequest}
      onReviewAvailabilityRequest={reviewAvailabilityRequest}
      invoices={invoices}
      clientPayments={clientPayments}
      payroll={payroll}
      workerPayments={workerPayments}
      expenses={expenses}
      onCreateInvoice={handleCreateInvoice}
      onRecordClientPayment={handleRecordClientPayment}
      onCreatePayrollObligation={handleCreatePayrollObligation}
      onDisburseWorkerPayment={handleDisburseWorkerPayment}
      onRecordExpense={handleRecordExpense}
      onApprovePayroll={handleApprovePayroll}
      onApproveExpense={handleApproveExpense}
      studioWorkers={studioWorkers}
      attendanceRecords={attendanceRecords}
      onAdminCorrectAttendance={handleAdminCorrectAttendance}
      onAdminMarkAttendance={handleAdminMarkStudioAttendance}
      onAdminDeleteAttendance={handleAdminDeleteAttendance}
      onAdminSaveStudioWorker={handleAdminSaveStudioWorker}
      onAdminDeleteStudioWorker={handleAdminDeleteStudioWorker}
    />
  );
}

function AuthScreen({
  error: externalError,
  onDismissError,
}: {
  error: string;
  onDismissError: () => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [loading, setLoading] = useState(false);
  const [internalError, setInternalError] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");

  const [signInMobile, setSignInMobile] = useState("");
  const [signInPassword, setSignInPassword] = useState("");

  const [fullName, setFullName] = useState("");
  const [signUpMobile, setSignUpMobile] = useState("");
  const [workerCategory, setWorkerCategory] = useState<WorkerCategory>("studio_worker");
  const [studioRole, setStudioRole] = useState<string>(STUDIO_WORKER_ROLES[0]);
  const [signUpEmail, setSignUpEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Account linking modal state for existing email users
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkEmail, setLinkEmail] = useState("");
  const [linkPassword, setLinkPassword] = useState("");
  const [linkMobile, setLinkMobile] = useState("");
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [linkSuccess, setLinkSuccess] = useState("");

  const config = getSupabaseConfig();
  const activeError = internalError || externalError;

  function handleModeSwitch(nextMode: "signin" | "signup") {
    setMode(nextMode);
    setInternalError("");
    setNoticeMessage("");
    onDismissError();
  }

  async function handleSignInSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setInternalError("");
    setNoticeMessage("");
    onDismissError();

    // Validate 10-digit mobile number
    const phoneVal = validateIndianMobile(signInMobile);
    if (!phoneVal.isValid) {
      setInternalError(phoneVal.error || "Enter a valid 10-digit mobile number");
      setLoading(false);
      return;
    }

    try {
      const res = await signInWithMobileNumber({
        mobileNumber: phoneVal.digits,
        password: signInPassword,
      });

      if (!res.success) {
        setInternalError(res.error || "Invalid mobile number or password.");
      }
    } catch (err) {
      setInternalError(err instanceof Error ? err.message : "We couldn't sign you in.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSignUpSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setInternalError("");
    setNoticeMessage("");
    onDismissError();

    const phoneVal = validateIndianMobile(signUpMobile);
    if (!phoneVal.isValid) {
      setInternalError(phoneVal.error || "Enter a valid 10-digit mobile number");
      setLoading(false);
      return;
    }

    try {
      const res = await signUpTeamMember({
        fullName,
        mobileNumber: phoneVal.digits,
        email: signUpEmail,
        password,
        confirmPassword,
        workerCategory,
        studioRole: workerCategory === "studio_worker" ? studioRole : undefined,
      });

      if (!res.success) {
        setInternalError(res.error || "Unable to complete registration.");
        return;
      }

      if (res.requiresEmailConfirmation) {
        setNoticeMessage(
          res.message ||
            "Account created! Please check your email to confirm your address before your registration can be approved.",
        );
        setPassword("");
        setConfirmPassword("");
      } else {
        setNoticeMessage(
          "Registration submitted! Your account has been received and is waiting for studio owner approval.",
        );
      }
    } catch (err) {
      setInternalError(err instanceof Error ? err.message : "Unable to complete registration.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLinkAccountSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLinkLoading(true);
    setLinkError("");
    setLinkSuccess("");

    const phoneVal = validateIndianMobile(linkMobile);
    if (!phoneVal.isValid) {
      setLinkError(phoneVal.error || "Enter a valid 10-digit mobile number");
      setLinkLoading(false);
      return;
    }

    try {
      // 1. Verify credentials by signing in with email + password
      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: linkEmail.trim().toLowerCase(),
        password: linkPassword,
      });

      if (authErr || !authData.user) {
        setLinkError("Incorrect email or password. Please verify your credentials.");
        setLinkLoading(false);
        return;
      }

      // 2. Link mobile number to account
      const linkRes = await linkCurrentAccountMobileNumber(phoneVal.digits);
      if (!linkRes.success) {
        setLinkError(linkRes.error || "Failed to link mobile number.");
        setLinkLoading(false);
        return;
      }

      setLinkSuccess(
        "Mobile number linked successfully! You can now log in using your mobile number.",
      );
      setSignInMobile(phoneVal.digits);
      setTimeout(() => {
        setShowLinkModal(false);
        setLinkSuccess("");
      }, 1500);
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "Failed to link mobile number.");
    } finally {
      setLinkLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-[#0b0a0c] text-[#f7f0ee] lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden min-h-screen overflow-hidden bg-[#30382f] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_78%_20%,rgba(205,174,126,0.24),transparent_38%),linear-gradient(145deg,transparent_35%,rgba(12,18,12,0.65))]" />
        <div className="relative flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full border border-white/30">
            <Camera className="size-5" strokeWidth={1.5} />
          </span>
          <span className="font-serif text-xl tracking-wide">TA BRIDALS</span>
        </div>
        <div className="relative max-w-xl pb-6">
          <p className="mb-5 text-xs font-semibold uppercase tracking-[0.28em] text-[#d7c4a5]">
            The studio workspace
          </p>
          <h1 className="font-serif text-5xl leading-[1.13] xl:text-6xl">
            Thoughtfully planned.
            <br />
            <span className="italic text-[#d7c4a5]">Beautifully captured.</span>
          </h1>
          <p className="mt-6 max-w-md text-sm leading-7 text-white/70">
            A quieter way to manage your shoots, your schedule, and the people behind every
            unforgettable moment.
          </p>
        </div>
        <p className="relative text-xs text-white/45">A little more room for the work you love.</p>
      </section>

      <section className="flex min-h-screen items-center justify-center px-6 py-12">
        <div className="w-full max-w-[410px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid size-10 place-items-center rounded-full bg-[#30382f] text-white">
              <Camera className="size-5" strokeWidth={1.5} />
            </span>
            <span className="font-serif text-lg tracking-wide text-[#f7f0ee]">TA BRIDALS</span>
          </div>

          <div className="mb-6">
            <Link
              to="/client"
              className="group flex w-full items-center justify-between gap-3 rounded-xl border-2 border-[#c56c7d]/60 bg-gradient-to-r from-[#762d40]/35 via-[#25171c] to-[#151317] px-4 py-3.5 text-left shadow-[0_0_20px_rgba(197,108,125,0.2)] transition-all hover:border-[#e7a0ad] hover:from-[#762d40]/55 hover:shadow-[0_0_26px_rgba(197,108,125,0.35)]"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#762d40] text-white shadow-xs">
                  <Music2 className="size-5" />
                </span>
                <div>
                  <span className="block text-sm font-bold tracking-wide text-[#f7f0ee]">
                    Client Login
                  </span>
                  <span className="block text-xs text-[#d9b98c]">
                    Wedding couple song portal
                  </span>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#762d40] px-3 py-1.5 text-xs font-bold text-white transition-colors group-hover:bg-[#c56c7d]">
                Sign In &rarr;
              </span>
            </Link>
          </div>

          <div className="mb-6 grid grid-cols-2 rounded-xl bg-[#151317] border border-[#30282e] p-1 text-xs font-medium text-[#b8adb2]">
            <button
              type="button"
              onClick={() => handleModeSwitch("signin")}
              className={`rounded-lg py-2.5 transition-all ${
                mode === "signin"
                  ? "bg-[#762d40] text-white font-semibold shadow-xs border border-[#c56c7d]/40"
                  : "text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch("signup")}
              className={`rounded-lg py-2.5 transition-all ${
                mode === "signup"
                  ? "bg-[#762d40] text-white font-semibold shadow-xs border border-[#c56c7d]/40"
                  : "text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              Create Account
            </button>
          </div>

          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#d9b98c]">
            {mode === "signin" ? "Welcome back" : "New team member"}
          </p>
          <h2 className="mt-2 font-serif text-3xl text-[#f7f0ee] sm:text-4xl">
            {mode === "signin" ? "Your studio, in sync." : "Join the studio team."}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#b8adb2]">
            {mode === "signin"
              ? "Sign in with your mobile number to access your studio workspace."
              : "Register below. New accounts require owner approval before accessing studio data."}
          </p>

          {!config.isConfigured && (
            <div
              className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900"
              role="alert"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="size-4 text-amber-700" />
                <span>Supabase Configuration Required</span>
              </div>
              <p className="mt-1 leading-5 text-amber-800">
                Studio environment variables <code className="font-mono">VITE_SUPABASE_URL</code>{" "}
                and <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> must be
                configured in your environment before signing in.
              </p>
            </div>
          )}

          {activeError && (
            <div
              className="mt-6 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              role="alert"
            >
              <span>{activeError}</span>
              <button
                type="button"
                onClick={() => {
                  setInternalError("");
                  onDismissError();
                }}
                className="shrink-0 font-medium underline underline-offset-2"
              >
                Dismiss
              </button>
            </div>
          )}

          {noticeMessage && (
            <div
              className="mt-6 flex items-start justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300"
              role="status"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#4c7345]" />
                <span>{noticeMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setNoticeMessage("")}
                className="shrink-0 font-medium underline underline-offset-2"
              >
                Dismiss
              </button>
            </div>
          )}

          {mode === "signin" ? (
            <form className="mt-7 space-y-4" onSubmit={handleSignInSubmit}>
              <label className="block space-y-1.5 text-sm font-medium text-[#b8adb2]">
                Mobile Number
                <Input
                  className="h-12 rounded-lg border-[#30282e] bg-[#1b181d] px-4 text-sm text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                  type="tel"
                  inputMode="numeric"
                  name="mobileNumber"
                  value={signInMobile}
                  onChange={(e) => {
                    setSignInMobile(sanitizeMobileInput(e.target.value));
                    if (internalError) setInternalError("");
                  }}
                  autoComplete="tel"
                  placeholder="Enter your 10-digit mobile number"
                  maxLength={10}
                  required
                />
                <span className="block text-[11px] text-[#7d7c73]">
                  Enter your 10-digit Indian mobile number (e.g. 98765 43210)
                </span>
              </label>

              <label className="block space-y-1.5 text-sm font-medium text-[#b8adb2]">
                Password
                <Input
                  className="h-12 rounded-lg border-[#30282e] bg-[#1b181d] px-4 text-sm text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                  type="password"
                  name="password"
                  value={signInPassword}
                  onChange={(e) => setSignInPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                />
              </label>

              <Button
                className="mt-2 h-12 w-full rounded-lg studio-glow-button bg-[#762d40] text-sm text-white hover:bg-[#c56c7d] border border-[#c56c7d]/40 shadow-[0_0_12px_rgba(197,108,125,0.25)]"
                type="submit"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Signing in…
                  </>
                ) : (
                  "Sign in to your studio"
                )}
              </Button>

              <div className="pt-2 text-center text-xs text-[#7d7c73] space-y-2">
                <div>
                  Need an account?{" "}
                  <button
                    type="button"
                    onClick={() => handleModeSwitch("signup")}
                    className="font-medium text-[#e7a0ad] underline underline-offset-2 hover:text-[#f7f0ee]"
                  >
                    Create account & request access
                  </button>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowLinkModal(true)}
                    className="text-[#b8adb2] underline underline-offset-2 hover:text-[#e7a0ad]"
                  >
                    Existing user with email? Link your mobile number
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <form className="mt-7 space-y-4" onSubmit={handleSignUpSubmit}>
              <label className="block space-y-1.5 text-sm font-medium text-[#b8adb2]">
                Full name
                <Input
                  className="h-12 rounded-lg border-[#30282e] bg-[#1b181d] px-4 text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                  type="text"
                  name="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  autoComplete="name"
                  placeholder="e.g. Maya Sharma"
                  required
                />
              </label>

              <label className="block space-y-1.5 text-sm font-medium text-[#b8adb2]">
                Mobile Number
                <Input
                  className="h-12 rounded-lg border-[#30282e] bg-[#1b181d] px-4 text-sm text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                  type="tel"
                  inputMode="numeric"
                  name="signUpMobile"
                  value={signUpMobile}
                  onChange={(e) => setSignUpMobile(sanitizeMobileInput(e.target.value))}
                  autoComplete="tel"
                  placeholder="Enter your 10-digit mobile number"
                  maxLength={10}
                  required
                />
                <span className="block text-[11px] text-[#7d7c73]">
                  Must be exactly 10 numeric digits
                </span>
              </label>

              <label className="block space-y-1.5 text-sm font-medium text-[#b8adb2]">
                Recovery Email Address
                <Input
                  className="h-12 rounded-lg border-[#30282e] bg-[#1b181d] px-4 text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                  type="email"
                  name="email"
                  value={signUpEmail}
                  onChange={(e) => setSignUpEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="you@example.com (used for account recovery)"
                  required
                />
              </label>

              <div className="space-y-1.5 text-sm font-medium text-[#b8adb2]">
                <span>Account division</span>
                <select
                  aria-label="Account category"
                  value={workerCategory}
                  onChange={(e) => setWorkerCategory(e.target.value as WorkerCategory)}
                  className="h-12 w-full rounded-lg border border-[#30282e] bg-[#1b181d] px-4 text-sm text-[#f7f0ee]"
                >
                  <option value="studio_worker">Offline Post-Production Team (Editor / Designer)</option>
                </select>
                <span className="block text-[11px] text-[#7d7c73]">
                  Online Event Crew are managed by Admin without login accounts.
                </span>
              </div>

              {workerCategory === "studio_worker" && (
                <div className="space-y-1.5 text-sm font-medium text-[#b8adb2]">
                  <span>Studio Role</span>
                  <select
                    aria-label="Studio Role"
                    value={studioRole}
                    onChange={(e) => setStudioRole(e.target.value)}
                    className="h-12 w-full rounded-lg border border-[#30282e] bg-[#1b181d] px-4 text-sm text-[#f7f0ee]"
                  >
                    {STUDIO_WORKER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <label className="block space-y-1.5 text-sm font-medium text-[#b8adb2]">
                Password
                <Input
                  className="h-12 rounded-lg border-[#30282e] bg-[#1b181d] px-4 text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                  type="password"
                  name="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  minLength={6}
                  required
                />
              </label>

              <label className="block space-y-1.5 text-sm font-medium text-[#b8adb2]">
                Confirm password
                <Input
                  className="h-12 rounded-lg border-[#30282e] bg-[#1b181d] px-4 text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                  type="password"
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Confirm your password"
                  minLength={6}
                  required
                />
              </label>

              <div className="rounded-lg bg-[#f5f3ec] p-3 text-xs leading-5 text-[#737267]">
                <div className="flex items-center gap-1.5 font-medium text-[#494c44]">
                  <Clock3 className="size-3.5 text-[#887858]" /> Admin Approval Required
                </div>
                Your account will be created with pending approval status. Studio shoots and client
                data are restricted until approved.
              </div>

              <Button
                className="mt-2 h-12 w-full rounded-lg studio-glow-button bg-[#762d40] text-sm text-white hover:bg-[#c56c7d] border border-[#c56c7d]/40 shadow-[0_0_12px_rgba(197,108,125,0.25)]"
                type="submit"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Registering…
                  </>
                ) : (
                  "Create account & request access"
                )}
              </Button>
            </form>
          )}

          {/* Account Linking Modal for Existing Users */}
          {showLinkModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="w-full max-w-md rounded-2xl bg-[#151317] p-6 shadow-2xl border border-[#30282e] text-[#f7f0ee]">
                <h3 className="font-serif text-xl text-[#f7f0ee]">Link Mobile Number to Account</h3>
                <p className="mt-1 text-xs text-stone-600 leading-relaxed">
                  If you created your account with an email address previously, enter your
                  credentials below along with your 10-digit mobile number to enable mobile login.
                </p>

                {linkError && (
                  <div className="mt-4 rounded-lg bg-red-50 p-3 text-xs text-red-700 border border-red-200">
                    {linkError}
                  </div>
                )}
                {linkSuccess && (
                  <div className="mt-4 rounded-lg bg-green-50 p-3 text-xs text-green-700 border border-green-200">
                    {linkSuccess}
                  </div>
                )}

                <form onSubmit={handleLinkAccountSubmit} className="mt-4 space-y-3">
                  <label className="block text-xs font-medium text-[#b8adb2]">
                    Registered Email
                    <Input
                      type="email"
                      value={linkEmail}
                      onChange={(e) => setLinkEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                      className="mt-1 text-xs"
                    />
                  </label>

                  <label className="block text-xs font-medium text-[#b8adb2]">
                    Account Password
                    <Input
                      type="password"
                      value={linkPassword}
                      onChange={(e) => setLinkPassword(e.target.value)}
                      placeholder="Enter your current password"
                      required
                      className="mt-1 text-xs"
                    />
                  </label>

                  <label className="block text-xs font-medium text-[#b8adb2]">
                    10-Digit Mobile Number
                    <Input
                      type="tel"
                      inputMode="numeric"
                      value={linkMobile}
                      onChange={(e) => setLinkMobile(sanitizeMobileInput(e.target.value))}
                      placeholder="Enter your 10-digit mobile number"
                      maxLength={10}
                      required
                      className="mt-1 text-xs"
                    />
                  </label>

                  <div className="mt-5 flex justify-end gap-2 pt-2 border-t border-[#30282e]">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowLinkModal(false)}
                      disabled={linkLoading}
                      className="text-xs"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={linkLoading}
                      className="studio-glow-button bg-[#762d40] text-white hover:bg-[#c56c7d] border border-[#c56c7d]/40 text-xs"
                    >
                      {linkLoading ? "Linking..." : "Verify & Link Number"}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function PendingApprovalScreen({
  displayName,
  email,
  checkingStatus,
  onCheckStatus,
  onSignOut,
}: {
  displayName: string;
  email: string;
  checkingStatus: boolean;
  onCheckStatus: () => void;
  onSignOut: () => void;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#0b0a0c] text-[#f7f0ee] px-6 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-[#30282e] bg-[#151317] p-8 shadow-xl sm:p-10 text-[#f7f0ee]">
        <div className="flex items-center justify-between border-b border-[#f1eee6] pb-6">
          <Brand />
          <span className="flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 border border-amber-200">
            <Clock3 className="size-3.5" />
            Pending Approval
          </span>
        </div>

        <div className="mt-8 text-center sm:text-left">
          <h1 className="font-serif text-3xl text-[#f7f0ee]">Registration Submitted</h1>
          <p className="mt-3 text-sm leading-6 text-[#696c64]">
            Hello <span className="font-semibold text-[#f7f0ee]">{displayName}</span>. Your account
            has been created and is waiting for review by the studio owner.
          </p>
        </div>

        <div className="mt-6 space-y-3 rounded-xl bg-[#f8f7f3] p-5 text-xs leading-5 text-[#6c6e66]">
          <div className="flex items-center justify-between border-b border-[#ece8de] pb-2">
            <span className="font-medium text-[#494c44]">Registered account:</span>
            <span className="font-mono text-[#e7a0ad]">{email}</span>
          </div>
          <div className="flex items-center justify-between border-b border-[#ece8de] pb-2">
            <span className="font-medium text-[#494c44]">Access level:</span>
            <span className="text-amber-800 font-medium">Restricted (Pending Review)</span>
          </div>
          <p className="pt-1 text-[#838276]">
            To protect bridal couple details and schedule confidentiality, pending users cannot read
            or write studio shoot records. Once the studio owner approves your registration, your
            team workspace will activate automatically.
          </p>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button
            onClick={onCheckStatus}
            disabled={checkingStatus}
            className="flex-1 h-11 studio-glow-button bg-[#762d40] text-white hover:bg-[#c56c7d] border border-[#c56c7d]/40"
          >
            {checkingStatus ? (
              <>
                <LoaderCircle className="size-4 animate-spin" />
                Checking status…
              </>
            ) : (
              <>
                <RefreshCw className="size-4 mr-1.5" />
                Check approval status
              </>
            )}
          </Button>
          <Button
            variant="outline"
            onClick={onSignOut}
            className="h-11 border-[#30282e] bg-[#1b181d] text-[#b8adb2]"
          >
            <LogOut className="size-4 mr-1.5" />
            Sign out
          </Button>
        </div>
      </div>
    </main>
  );
}

function RejectedScreen({
  email,
  onSignOut,
}: {
  displayName?: string;
  email: string;
  onSignOut: () => void;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#0b0a0c] text-[#f7f0ee] px-6 py-12">
      <div className="w-full max-w-md rounded-2xl border border-red-500/30 bg-[#151317] p-8 text-center shadow-xl text-[#f7f0ee]">
        <div className="mx-auto grid size-12 place-items-center rounded-full bg-red-50 text-red-700">
          <ShieldAlert className="size-6" />
        </div>
        <h1 className="mt-4 font-serif text-2xl text-[#f7f0ee]">Registration Not Approved</h1>
        <p className="mt-2 text-sm leading-6 text-[#72756d]">
          The registration for <span className="font-medium text-[#e7a0ad]">{email}</span> was not
          approved by the studio administrator. If you believe this is in error, please contact
          studio management directly.
        </p>
        <div className="mt-6">
          <Button
            onClick={onSignOut}
            className="w-full h-11 studio-glow-button bg-[#762d40] text-white hover:bg-[#c56c7d] border border-[#c56c7d]/40"
          >
            <LogOut className="size-4 mr-1.5" />
            Sign out
          </Button>
        </div>
      </div>
    </main>
  );
}

function Workspace({
  section,
  onSectionChange,
  globalQuery,
  onGlobalQueryChange,
  profileName,
  isAdmin,
  shoots,
  allShootsForTeamPortal,
  team,
  studioWorkers = [],
  assignments,
  registrations,
  onRegistrationsChange,
  loading,
  error,
  onRefresh,
  onSignOut,
  onSaveShoot,
  onDeleteShoot,
  onSaveAssignments,
  onRenameProject,
  onSaveTeamMember,
  onDeleteTeamMember,
  availabilityRequests,
  currentUserId,
  currentUserEmail,
  pendingSongClientsCount = 0,
  onSubmitAvailabilityRequest,
  onReviewAvailabilityRequest,
  invoices,
  clientPayments,
  payroll,
  workerPayments,
  expenses,
  onCreateInvoice,
  onRecordClientPayment,
  onCreatePayrollObligation,
  onDisburseWorkerPayment,
  onRecordExpense,
  onApprovePayroll,
  onApproveExpense,
  attendanceRecords = [],
  onCheckIn,
  onCheckOut,
  onAdminCorrectAttendance,
  onAdminMarkAttendance,
  onAdminDeleteAttendance,
  onAdminSaveStudioWorker,
  onAdminDeleteStudioWorker,
}: {
  section: Section;
  onSectionChange: (section: Section) => void;
  globalQuery: string;
  onGlobalQueryChange: (query: string) => void;
  profileName: string;
  isAdmin: boolean;
  shoots: Shoot[];
  allShootsForTeamPortal?: Shoot[];
  team: TeamMember[];
  studioWorkers?: StudioWorker[];
  assignments: Assignment[];
  registrations: ProfileRecord[];
  onRegistrationsChange: (registrations: ProfileRecord[]) => void;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onSignOut: () => void;
  onSaveShoot: (
    values: ShootInput,
    crewAssignments?: AssignmentInput[],
    shootId?: string,
  ) => Promise<void>;
  onDeleteShoot: (shootId: string) => Promise<void>;
  onSaveAssignments: (shootId: string, values: AssignmentInput[]) => Promise<void>;
  onRenameProject?: (oldName: string, newName: string) => Promise<void>;
  onSaveTeamMember: (values: TeamMemberInput, memberId?: string) => Promise<void>;
  onDeleteTeamMember: (memberId: string) => Promise<void>;
  availabilityRequests: AvailabilityRequest[];
  currentUserId?: string | undefined;
  currentUserEmail?: string | undefined;
  pendingSongClientsCount?: number | undefined;
  onSubmitAvailabilityRequest: (input: any) => Promise<void>;
  onReviewAvailabilityRequest: (
    requestId: string,
    status: "approved" | "rejected",
  ) => Promise<void>;
  invoices: ClientInvoiceRecord[];
  clientPayments: ClientPaymentRecord[];
  payroll: PayrollObligationRecord[];
  workerPayments: WorkerPaymentRecord[];
  expenses: OperatingExpenseRecord[];
  onCreateInvoice?: (data: any) => Promise<void>;
  onRecordClientPayment?: (data: any) => Promise<void>;
  onCreatePayrollObligation?: (data: any) => Promise<void>;
  onDisburseWorkerPayment?: (data: any) => Promise<void>;
  onRecordExpense?: (data: any) => Promise<void>;
  onApprovePayroll?: (obligationId: string) => Promise<void>;
  onApproveExpense?: (expenseId: string) => Promise<void>;
  attendanceRecords?: AttendanceRecord[];
  onCheckIn?: (shoot: Shoot) => Promise<{ error?: string }>;
  onCheckOut?: (shootId: string) => Promise<{ error?: string }>;
  onMarkDailyPresent?: () => Promise<{ error?: string }>;
  onDailyCheckOut?: () => Promise<{ error?: string }>;
  onAdminCorrectAttendance?: (params: {
    shoot: Shoot;
    teamMemberId: string;
    status: AttendanceStatus;
    checkInAt: string | null;
    checkOutAt: string | null;
    adminNote: string | null;
  }) => Promise<{ error?: string }>;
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
}) {
  const offlinePostProductionTeam = useMemo<TeamMember[]>(() => {
    return studioWorkers.map((w) => ({
      id: w.id,
      full_name: w.full_name,
      role: w.role,
      email: w.email,
      phone: w.phone,
      available: w.status !== "inactive",
      notes: null,
      created_at: w.created_at,
      updated_at: w.updated_at,
      user_id: w.user_id,
    }));
  }, [studioWorkers]);

  const currentStudioWorker = useMemo(() => {
    if (isAdmin || (!currentUserId && !currentUserEmail)) return null;
    return (
      studioWorkers.find((w) => w.user_id && w.user_id === currentUserId) ||
      studioWorkers.find(
        (w) =>
          w.email && currentUserEmail && w.email.toLowerCase() === currentUserEmail.toLowerCase(),
      ) ||
      null
    );
  }, [isAdmin, currentUserId, currentUserEmail, studioWorkers]);
  const currentWorker = useMemo(() => {
    if (isAdmin || (!currentUserId && !currentUserEmail)) return null;
    return (
      team.find((m) => m.user_id && m.user_id === currentUserId) ||
      team.find(
        (m) =>
          m.email && currentUserEmail && m.email.toLowerCase() === currentUserEmail.toLowerCase(),
      ) ||
      null
    );
  }, [isAdmin, currentUserId, currentUserEmail, team]);

  const displayedShoots = useMemo(() => {
    if (isAdmin || !currentWorker) return shoots;
    const workerShootIds = new Set(
      assignments.filter((a) => a.team_member_id === currentWorker.id).map((a) => a.shoot_id),
    );
    return shoots.filter((s) => workerShootIds.has(s.id));
  }, [isAdmin, currentWorker, shoots, assignments]);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [displayedName, setDisplayedName] = useState(profileName);

  const pendingRegistrationsCount = useMemo(
    () => registrations.filter((r) => r.approval_status === "pending").length,
    [registrations],
  );

  const pendingLeaveCount = useMemo(
    () => availabilityRequests.filter((r) => r.status === "pending").length,
    [availabilityRequests],
  );

  const understaffedShoots = useMemo(() => {
    return shoots
      .filter((s) => {
        const status = getEffectiveShootStatus(s);
        return status === "Upcoming" || status === "In Progress";
      })
      .map((shoot) => {
        const shootAssignments = assignments.filter((a) => a.shoot_id === shoot.id);
        const metrics = calculateStaffingMetrics(shoot.planned_team_size, shootAssignments);
        return { shoot, metrics };
      })
      .filter(({ metrics }) => metrics.additionalCrewRequired > 0);
  }, [shoots, assignments]);

  const understaffedShootsCount = understaffedShoots.length;

  const shootReminders = useMemo(
    () => getEligibleShootReminders(shoots, assignments, team),
    [shoots, assignments, team],
  );
  const pendingRemindersCount = shootReminders.filter((r) => r.isPending).length;

  const pendingExpenses = useMemo(
    () => expenses.filter((e) => e.status === "submitted"),
    [expenses],
  );

  const pendingPayroll = useMemo(
    () =>
      payroll.filter(
        (p) => p.status === "submitted" || (p.status === "approved" && p.balance_due > 0),
      ),
    [payroll],
  );

  const pendingFinanceCount = pendingExpenses.length;

  const navigationItems = useMemo(() => {
    if (!isAdmin) return teamNavigation;
    return [
      ...baseNavigation,
      {
        id: "analytics" as Section,
        label: "Analytics",
        mobileLabel: "Analytics",
        icon: BarChart3,
      },
      {
        id: "approvals" as Section,
        label: "Registrations",
        mobileLabel: "Registrations",
        icon: UserCheck,
      },
    ];
  }, [isAdmin]);

  useEffect(() => {
    if (section === "finance" || section === "availability") {
      onSectionChange("overview");
      return;
    }
    if (!isAdmin && !TEAM_ALLOWED_SECTIONS.includes(section)) {
      onSectionChange("overview");
    }
  }, [isAdmin, section, onSectionChange]);

  const copy = sectionCopy[section];
  const firstName = profileName.trim().split(/\s+/)[0] || "there";

  return (
    <div className="studio-app min-h-screen bg-[#0b0a0c] text-[#f7f0ee]">
      <aside className="fixed inset-y-0 left-0 z-10 hidden w-[196px] flex-col overflow-y-auto border-r border-[#30282e] bg-[#100d10] px-4 py-6 lg:flex">
        <Brand />
        <p className="mb-3 mt-12 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
          Workspace
        </p>
        <nav className="space-y-1" aria-label="Main navigation">
          {navigationItems.map(({ id, label, icon: Icon }) => {
            const badgeCount =
              id === "approvals"
                ? pendingRegistrationsCount
                : id === "availability"
                  ? pendingLeaveCount
                  : id === "shoots"
                    ? understaffedShootsCount
                    : id === "overview"
                      ? pendingRemindersCount
                    : id === "finance"
                      ? pendingFinanceCount
                      : id === "songs"
                        ? (pendingSongClientsCount ?? 0)
                        : 0;

            const badgeVariant =
              id === "approvals" ? "danger" : id === "songs" ? "info" : "warning";

            return (
              <button
                key={id}
                type="button"
                onClick={() => onSectionChange(id)}
                aria-current={section === id ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                  section === id
                    ? "studio-glow-card bg-[#762d40]/40 font-medium text-[#e7a0ad] border border-[#c56c7d]/40 shadow-[0_0_12px_rgba(197,108,125,0.2)]"
                    : "text-[#b8adb2] hover:bg-[#1b181d] hover:text-[#f7f0ee]"
                }`}
              >
                <Icon className="size-[17px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span className="truncate">{label}</span>
                {isAdmin && badgeCount > 0 && (
                  <span className="ml-auto shrink-0">
                    <NotificationBadge count={badgeCount} variant={badgeVariant} />
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="mt-auto rounded-xl bg-[#151317] border border-[#30282e] p-4">
          <p className="font-serif text-sm italic text-[#d9b98c]">
            {isAdmin ? "Weddings are better with the right team." : "Welcome to the studio team."}
          </p>
        </div>
        <Link
          to="/client"
          className="studio-glow-button mt-4 flex items-center gap-2.5 rounded-xl border border-[#30282e] bg-[#151317] px-3 py-2 text-xs font-medium text-[#e7a0ad] hover:bg-[#1b181d] transition-colors"
        >
          <Music2 className="size-4 text-[#e7a0ad]" />
          <span>Client Song Portal &rarr;</span>
        </Link>
        <button
          type="button"
          onClick={onSignOut}
          className="mt-3 flex items-center gap-3 px-3 py-2 text-sm text-[#82767d] hover:text-[#f7f0ee] transition-colors"
        >
          <LogOut className="size-4" aria-hidden="true" />
          Sign out
        </button>
      </aside>

      <div className="min-w-0 lg:pl-[196px]">
        <header className="sticky top-0 z-[5] border-b border-[#30282e] bg-[#100d10]/95 backdrop-blur">
          <div className="mx-auto flex h-[62px] max-w-[1440px] items-center justify-between px-5 sm:px-7">
            <div className="flex items-center gap-3 lg:hidden">
              <Brand compact />
            </div>
            <nav
              className="flex items-center gap-1 overflow-x-auto lg:hidden"
              aria-label="Mobile navigation"
            >
              {navigationItems.map(({ id, mobileLabel }) => {
                const badgeCount =
                  id === "approvals"
                    ? pendingRegistrationsCount
                    : id === "availability"
                      ? pendingLeaveCount
                      : id === "shoots"
                        ? understaffedShootsCount
                        : id === "overview"
                          ? pendingRemindersCount
                        : id === "finance"
                          ? pendingFinanceCount
                          : id === "songs"
                            ? (pendingSongClientsCount ?? 0)
                            : 0;

                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSectionChange(id)}
                    aria-current={section === id ? "page" : undefined}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-2 text-xs ${
                      section === id
                        ? "bg-[#762d40] font-medium text-white shadow-[0_0_10px_rgba(197,108,125,0.3)] border border-[#c56c7d]/40"
                        : "text-[#b8adb2] hover:text-[#f7f0ee]"
                    }`}
                  >
                    <span>{mobileLabel}</span>
                    {isAdmin && badgeCount > 0 && (
                      <NotificationBadge count={badgeCount} variant="danger" />
                    )}
                  </button>
                );
              })}
            </nav>
            <label className="relative hidden max-w-sm flex-1 md:block lg:ml-5">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#a09d93]"
                aria-hidden="true"
              />
              <Input
                className="h-9 border-[#30282e] bg-[#151317] text-[#f7f0ee] placeholder:text-[#82767d] pl-9 text-xs focus:border-[#c56c7d]"
                placeholder="Search your studio"
                aria-label="Search your studio"
                value={globalQuery}
                onChange={(event) => {
                  const value = event.target.value;
                  onGlobalQueryChange(value);
                  const query = value.trim().toLocaleLowerCase();
                  if (!query) return;
                  const shootMatch = shoots.some((shoot) =>
                    [shoot.couple_name, shoot.event_type, shoot.location, shoot.venue ?? ""]
                      .join(" ")
                      .toLocaleLowerCase()
                      .includes(query),
                  );
                  const teamMatch = team.some((member) =>
                    [member.full_name, member.role, member.email ?? "", member.phone ?? ""]
                      .join(" ")
                      .toLocaleLowerCase()
                      .includes(query),
                  );
                  onSectionChange(shootMatch || !teamMatch ? "shoots" : "team");
                }}
              />
            </label>
            <div className="ml-auto flex items-center gap-3">
              {isAdmin && (
                <AdminNotificationCenter
                  pendingRegistrations={registrations}
                  pendingAvailability={availabilityRequests}
                  understaffedShoots={understaffedShoots}
                  pendingExpenses={pendingExpenses}
                  pendingPayroll={pendingPayroll}
                  pendingSongClientsCount={pendingSongClientsCount ?? 0}
                  shootReminders={shootReminders}
                  onNavigate={onSectionChange}
                />
              )}
              <Link
                to="/client"
                className="studio-glow-button hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#30282e] bg-[#151317] px-3 py-1.5 text-xs font-medium text-[#e7a0ad] hover:bg-[#1b181d] transition-colors shadow-2xs"
              >
                <Music2 className="size-3.5 text-[#e7a0ad]" />
                Client Song Portal &rarr;
              </Link>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                title="Account Settings (Change Name / Password)"
                className="flex items-center gap-2 rounded-xl p-1.5 hover:bg-[#1b181d] text-left transition-colors cursor-pointer group"
              >
                <div className="hidden text-right sm:block">
                  <p className="text-xs font-medium text-[#f7f0ee] group-hover:text-[#e7a0ad] transition-colors">
                    {displayedName}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#82767d]">
                    {isAdmin ? "Studio owner" : "Team member"}
                  </p>
                </div>
                <div
                  className="grid size-9 place-items-center rounded-full bg-[#762d40]/40 text-xs font-semibold text-[#e7a0ad] border border-[#c56c7d]/30 group-hover:border-[#c56c7d] transition-all"
                  aria-hidden="true"
                >
                  {displayedName.slice(0, 1).toUpperCase() || firstName.slice(0, 1).toUpperCase()}
                </div>
                <Settings className="size-3.5 text-[#82767d] group-hover:text-[#e7a0ad] transition-colors" />
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="rounded-md p-2 text-[#b8adb2] hover:bg-[#1b181d] lg:hidden"
                aria-label="Sign out"
              >
                <LogOut className="size-4" />
              </button>
            </div>
          </div>
        </header>

        <AccountSettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          currentName={displayedName}
          userEmail={currentUserEmail || ""}
          role={isAdmin ? "admin" : "worker"}
          onNameUpdated={(newName) => setDisplayedName(newName)}
        />

        <main className="studio-main mx-auto min-w-0 max-w-[1440px] px-5 py-6 pb-12 sm:px-7">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-[#d9b98c]">
                {section === "overview" ? "WEDDING STUDIO · " : ""}
                {format(new Date(), "EEEE, MMMM d, yyyy")}
              </p>
              <h1 className="font-serif text-[30px] leading-tight text-[#f7f0ee] sm:text-[34px]">
                {section === "overview" ? `Welcome back, ${firstName}.` : copy.title}
              </h1>
              <p className="mt-2 text-sm text-[#b8adb2]">
                {section === "overview"
                  ? "Manage your shoots, team assignments and upcoming events — all in one place."
                  : copy.description}
              </p>
            </div>
            {loading && (
              <span className="flex items-center gap-2 pb-1 text-xs text-[#82767d]">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                Updating
              </span>
            )}
          </div>

          {error ? (
            <div
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-[#151317] p-5"
              role="alert"
            >
              <div>
                <p className="text-sm font-medium text-red-900">Your studio data couldn't load.</p>
                <p className="mt-1 text-xs text-red-800">{error}</p>
              </div>
              <Button variant="outline" onClick={onRefresh}>
                Try again
              </Button>
            </div>
          ) : section === "overview" ? (
            <Overview
              shoots={displayedShoots}
              team={team}
              assignments={assignments}
              loading={loading}
              onNavigate={onSectionChange}
              isAdmin={isAdmin}
              pendingRegistrationsCount={pendingRegistrationsCount}
              invoices={invoices}
              clientPayments={clientPayments}
              payroll={payroll}
              workerPayments={workerPayments}
              expenses={expenses}
            />
          ) : section === "shoots" && isAdmin ? (
            <ShootsView
              shoots={displayedShoots}
              assignments={assignments}
              loading={loading}
              externalQuery={globalQuery}
              editable={isAdmin}
              onSaveShoot={onSaveShoot}
              onDeleteShoot={onDeleteShoot}
              team={team}
              allShoots={shoots}
              availabilityRequests={availabilityRequests}
              onSaveAssignments={onSaveAssignments}
              onRenameProject={onRenameProject}
            />
          ) : section === "messaging" && isAdmin ? (
            <MessagingView
              shoots={displayedShoots}
              allShoots={shoots}
              team={team}
              assignments={assignments}
              loading={loading}
            />
          ) : section === "calendar" && isAdmin ? (
            <CalendarView
              shoots={displayedShoots}
              loading={loading}
              team={isAdmin ? team : []}
              assignments={isAdmin ? assignments : []}
              isAdmin={isAdmin}
            />
          ) : section === "calendar" && !isAdmin ? (
            <TeamPostProductionCalendarView
              shoots={allShootsForTeamPortal ?? displayedShoots}
              loadingStudioData={loading}
            />
          ) : section === "team" && isAdmin ? (
            <TeamView
              team={team}
              studioWorkers={studioWorkers}
              loading={loading}
              externalQuery={globalQuery}
              editable={isAdmin}
              onSaveTeamMember={onSaveTeamMember}
              onDeleteTeamMember={onDeleteTeamMember}
              onNavigate={onSectionChange}
            />
          ) : section === "attendance" ? (
            <StudioAttendanceSection
              isAdmin={isAdmin}
              studioWorkers={studioWorkers}
              currentStudioWorker={currentStudioWorker}
              records={attendanceRecords}
              loading={loading}
              onAdminMarkAttendance={isAdmin ? onAdminMarkAttendance : undefined}
              onAdminDeleteAttendance={isAdmin ? onAdminDeleteAttendance : undefined}
              onAdminSaveStudioWorker={isAdmin ? onAdminSaveStudioWorker : undefined}
              onAdminDeleteStudioWorker={isAdmin ? onAdminDeleteStudioWorker : undefined}
            />
          ) : section === "analytics" && isAdmin ? (
            <AnalyticsSection shoots={shoots} team={team} assignments={assignments} />
          ) : section === "approvals" && isAdmin ? (
            <RegistrationsView
              registrations={registrations}
              onRegistrationsChange={onRegistrationsChange}
            />
          ) : section === "songs" && isAdmin ? (
            <SongLibraryAdminSection />
          ) : section === "songs" && !isAdmin ? (
            <TeamSongLibraryView />
          ) : section === "post-production" && isAdmin ? (
            <PostProductionPortal
              shoots={shoots}
              team={offlinePostProductionTeam}
              isAdmin={isAdmin}
              currentUserId={currentUserId ?? null}
              currentUserEmail={currentUserEmail ?? null}
              profileName={profileName}
              loadingStudioData={loading}
              externalQuery={globalQuery}
            />
          ) : section === "post-production" && !isAdmin ? (
            <TeamPostProductionView
              shoots={allShootsForTeamPortal ?? displayedShoots}
              loadingStudioData={loading}
              externalQuery={globalQuery}
            />
          ) : (
            <Overview
              shoots={shoots}
              team={team}
              assignments={assignments}
              loading={loading}
              onNavigate={onSectionChange}
              isAdmin={isAdmin}
              pendingRegistrationsCount={pendingRegistrationsCount}
              invoices={invoices}
              clientPayments={clientPayments}
              payroll={payroll}
              workerPayments={workerPayments}
              expenses={expenses}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function RegistrationsView({
  registrations,
  onRegistrationsChange,
}: {
  registrations: ProfileRecord[];
  onRegistrationsChange: (registrations: ProfileRecord[]) => void;
}) {
  const [filter, setFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const pendingCount = registrations.filter((r) => r.approval_status === "pending").length;
  const approvedCount = registrations.filter((r) => r.approval_status === "approved").length;
  const rejectedCount = registrations.filter((r) => r.approval_status === "rejected").length;

  const reload = useCallback(async () => {
    setRefreshing(true);
    setActionError("");
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      onRegistrationsChange((data ?? []) as unknown as ProfileRecord[]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to refresh registrations.");
    } finally {
      setRefreshing(false);
    }
  }, [onRegistrationsChange]);

  const filteredRegistrations = useMemo(() => {
    return registrations.filter((r) => {
      if (filter !== "all" && r.approval_status !== filter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return r.display_name.toLowerCase().includes(q) || (r.email ?? "").toLowerCase().includes(q);
    });
  }, [registrations, filter, searchQuery]);

  async function handleApprove(
    userId: string,
    name: string,
    workerCategory?: WorkerCategory,
    studioRole?: string | null,
  ) {
    setProcessingId(userId);
    setActionError("");
    setActionNotice("");

    const { error } = await approveRegistration(userId, "team_member", {
      workerCategory,
      studioRole,
    });
    if (error) {
      setActionError(error);
    } else {
      setActionNotice(`Approved ${name}! They can now sign in and access the studio workspace.`);
      await reload();
    }
    setProcessingId(null);
  }

  async function handleReject(userId: string, name: string) {
    setProcessingId(userId);
    setActionError("");
    setActionNotice("");

    const { error } = await rejectRegistration(userId);
    if (error) {
      setActionError(error);
    } else {
      setActionNotice(`Registration for ${name} was rejected.`);
      await reload();
    }
    setProcessingId(null);
  }

  async function handleDelete(userId: string, name: string) {
    if (
      !window.confirm(`Permanently delete the registration record for ${name || "this applicant"}?`)
    ) {
      return;
    }
    setProcessingId(userId);
    setActionError("");
    setActionNotice("");

    try {
      const { error: rpcErr } = await (supabase.rpc as any)("delete_registration_profile", {
        p_user_id: userId,
      });
      if (rpcErr) {
        const { error: directErr } = await supabase.from("profiles").delete().eq("user_id", userId);
        if (directErr) throw directErr;
      }
      onRegistrationsChange(registrations.filter((r) => r.user_id !== userId));
      setActionNotice(`Registration for ${name || "applicant"} was deleted.`);
      await reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete registration record.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleClearRejected() {
    if (!window.confirm(`Permanently delete all ${rejectedCount} rejected registration records?`)) {
      return;
    }
    setRefreshing(true);
    setActionError("");
    setActionNotice("");

    try {
      const { error: rpcErr } = await (supabase.rpc as any)("clear_rejected_registrations");
      if (rpcErr) {
        const { error: directErr } = await supabase
          .from("profiles")
          .delete()
          .eq("approval_status", "rejected");
        if (directErr) throw directErr;
      }
      onRegistrationsChange(registrations.filter((r) => r.approval_status !== "rejected"));
      setActionNotice("All rejected registration history has been permanently deleted.");
      await reload();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to clear rejected registrations.",
      );
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="studio-glow-card rounded-xl border border-[#30282e] bg-[#151317] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-[#8b877a]">
              Pending Approval
            </span>
            <span className="grid size-7 place-items-center rounded-full bg-amber-50 text-amber-700">
              <Clock3 className="size-4" />
            </span>
          </div>
          <p className="mt-3 font-serif text-3xl text-[#e7a0ad]">{pendingCount}</p>
          <p className="mt-1 text-xs text-[#89867b]">Awaiting owner verification</p>
        </div>

        <div className="studio-glow-card rounded-xl border border-[#30282e] bg-[#151317] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-[#8b877a]">
              Approved Team
            </span>
            <span className="grid size-7 place-items-center rounded-full bg-emerald-50 text-emerald-700">
              <ShieldCheck className="size-4" />
            </span>
          </div>
          <p className="mt-3 font-serif text-3xl text-[#71d8aa]">{approvedCount}</p>
          <p className="mt-1 text-xs text-[#89867b]">Full team member access</p>
        </div>

        <div className="studio-glow-card rounded-xl border border-[#30282e] bg-[#151317] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-[#8b877a]">
              Total Registrations
            </span>
            <span className="grid size-7 place-items-center rounded-full bg-[#f0eee6] text-[#555a50]">
              <Users className="size-4" />
            </span>
          </div>
          <p className="mt-3 font-serif text-3xl text-[#f7f0ee]">{registrations.length}</p>
          <p className="mt-1 text-xs text-[#89867b]">All time account requests</p>
        </div>
      </div>

      {actionNotice && (
        <div
          className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300"
          role="status"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-[#4c7345]" />
            <span>{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice("")}
            className="font-medium underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div
          className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError("")}
            className="font-medium underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#30282e] px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setFilter("pending")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === "pending"
                  ? "bg-[#762d40] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)]"
                  : "bg-[#1b181d] text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              Pending ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter("approved")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === "approved"
                  ? "bg-[#762d40] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)]"
                  : "bg-[#1b181d] text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              Approved ({approvedCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter("rejected")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === "rejected"
                  ? "bg-[#762d40] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)]"
                  : "bg-[#1b181d] text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              Rejected ({rejectedCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === "all"
                  ? "bg-[#762d40] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)]"
                  : "bg-[#1b181d] text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              All ({registrations.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {rejectedCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleClearRejected()}
                disabled={refreshing}
                className="h-9 border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 hover:text-red-800"
                title="Permanently remove all rejected registrations"
              >
                <Trash2 className="size-3.5 mr-1" />
                Clear Rejected ({rejectedCount})
              </Button>
            )}
            <label className="relative block w-full sm:w-[220px]">
              <Search
                className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#a09d93]"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search requests…"
                className="h-9 border-[#30282e] bg-[#1b181d] text-[#f7f0ee] placeholder:text-[#82767d] pl-8 text-xs focus:border-[#c56c7d]"
              />
            </label>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void reload()}
              disabled={refreshing}
              className="h-9 text-xs"
              title="Refresh list"
            >
              <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        {filteredRegistrations.length === 0 ? (
          <EmptyState
            title={
              filter === "pending"
                ? "No pending registrations"
                : searchQuery
                  ? "No matching registrations found"
                  : "No registrations in this category"
            }
            detail={
              filter === "pending"
                ? "When new team members register, their requests will appear here for your review."
                : "Try adjusting your search or tab filters."
            }
          />
        ) : (
          <div className="divide-y divide-[#30282e]">
            {filteredRegistrations.map((reg) => {
              const isOwner = isOwnerEmail(reg.email);
              const isProcessing = processingId === reg.user_id;

              return (
                <article
                  key={reg.user_id}
                  className="studio-glow-card flex flex-col gap-4 p-5 transition-all duration-200 hover:bg-[#1b181d] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Avatar name={reg.display_name || "Team Member"} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-[#f7f0ee]">
                          {reg.display_name || "Unnamed applicant"}
                        </p>
                        {isOwner && (
                          <span className="rounded-full bg-[#e8eee4] px-2 py-0.5 text-[10px] font-medium text-[#465c40]">
                            Owner
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#7e8076]">{reg.email}</p>
                      <p className="mt-1 text-[11px] text-[#a4a297]">
                        Registered on {format(parseISO(reg.created_at), "MMM d, yyyy · h:mm a")}
                        {reg.reviewed_at && (
                          <span className="ml-2 italic text-[#8a887d]">
                            · Reviewed {format(parseISO(reg.reviewed_at), "MMM d")}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 self-end sm:self-center">
                    <ApprovalBadge status={reg.approval_status} />

                    {reg.approval_status === "pending" && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          onClick={() =>
                            handleApprove(
                              reg.user_id,
                              reg.display_name,
                              reg.worker_category,
                              reg.studio_role,
                            )
                          }
                          disabled={isProcessing}
                          className="h-8 studio-glow-button bg-[#762d40] text-white hover:bg-[#c56c7d] border border-[#c56c7d]/40 text-xs font-medium"
                        >
                          {isProcessing ? (
                            <LoaderCircle className="size-3.5 animate-spin" />
                          ) : (
                            <>
                              <Check className="size-3 mr-1" />
                              Approve
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleReject(reg.user_id, reg.display_name)}
                          disabled={isProcessing}
                          className="h-8 border-red-500/30 text-rose-400 hover:bg-red-500/10 text-xs font-medium"
                        >
                          <X className="size-3 mr-1" />
                          Reject
                        </Button>
                      </div>
                    )}

                    {reg.approval_status === "approved" && !isOwner && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleReject(reg.user_id, reg.display_name)}
                        disabled={isProcessing}
                        className="h-8 text-xs text-[#8d8c82] hover:text-red-700"
                        title="Revoke access"
                      >
                        <UserX className="size-3 mr-1" />
                        Revoke
                      </Button>
                    )}

                    {reg.approval_status === "rejected" && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleApprove(
                              reg.user_id,
                              reg.display_name,
                              reg.worker_category,
                              reg.studio_role,
                            )
                          }
                          disabled={isProcessing}
                          className="h-8 text-xs text-[#40543c] hover:bg-[#f1f4ee]"
                        >
                          <UserCheck className="size-3 mr-1" />
                          Re-approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDelete(reg.user_id, reg.display_name)}
                          disabled={isProcessing}
                          className="h-8 border-red-500/30 text-rose-400 hover:bg-red-500/10 text-xs font-medium"
                          title="Permanently delete registration record"
                        >
                          <Trash2 className="size-3 mr-1" />
                          Delete
                        </Button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  if (status === "approved") {
    return (
      <span className="flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
        <Check className="size-3 text-emerald-600" />
        Approved
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 text-[11px] font-medium text-red-800">
        <X className="size-3 text-red-600" />
        Rejected
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
      <Clock3 className="size-3 text-amber-600" />
      Pending
    </span>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#344234] text-white">
        <Camera className="size-[17px]" strokeWidth={1.6} aria-hidden="true" />
      </span>
      {!compact && (
        <span>
          <span className="block font-serif text-base tracking-[0.08em] text-[#f7f0ee]">
            TA BRIDALS
          </span>
          <span className="mt-0.5 block text-[9px] uppercase tracking-[0.18em] text-[#969287]">
            Capturing your forever
          </span>
        </span>
      )}
    </div>
  );
}

function Overview({
  shoots,
  team,
  studioWorkers = [],
  assignments,
  loading,
  onNavigate,
  isAdmin,
  pendingRegistrationsCount,
  invoices,
  clientPayments,
  payroll,
  workerPayments,
  expenses,
}: {
  shoots: Shoot[];
  team: TeamMember[];
  studioWorkers?: StudioWorker[];
  assignments: Assignment[];
  loading: boolean;
  onNavigate: (section: Section) => void;
  isAdmin: boolean;
  pendingRegistrationsCount: number;
  invoices?: ClientInvoiceRecord[];
  clientPayments?: ClientPaymentRecord[];
  payroll?: PayrollObligationRecord[];
  workerPayments?: WorkerPaymentRecord[];
  expenses?: OperatingExpenseRecord[];
}) {
  const shootReminders = useMemo(
    () => getEligibleShootReminders(shoots, assignments, team),
    [shoots, assignments, team],
  );
  const today = new Date();
  const todayKolkata = getKolkataDateString(today);
  const sevenDaysLaterKolkata = addDaysToKolkataDate(todayKolkata, 7);
  const upcoming = shoots.filter(
    (shoot) => getEffectiveShootStatus(shoot, today) === "Upcoming",
  );
  const inProgress = shoots.filter(
    (shoot) => getEffectiveShootStatus(shoot, today) === "In Progress",
  );
  const completed = shoots.filter(
    (shoot) => getEffectiveShootStatus(shoot, today) === "Completed",
  );
  const receptions = upcoming.filter((shoot) => shoot.event_type === "Reception");
  const upcomingIds = new Set(upcoming.map((shoot) => shoot.id));
  const onSiteAssignments = assignments.filter(
    (assignment) =>
      assignment.assignment_type === "on_site" && upcomingIds.has(assignment.shoot_id),
  );
  const assignedMemberIds = new Set(
    onSiteAssignments.map((assignment) => assignment.team_member_id),
  );
  const teamRequired = upcoming.reduce((total, shoot) => total + shoot.planned_team_size, 0);
  const shootsNeedingTeam = upcoming.filter((shoot) => {
    const assignedCount = new Set(
      assignments
        .filter(
          (assignment) =>
            assignment.shoot_id === shoot.id && assignment.assignment_type === "on_site",
        )
        .map((a) => a.team_member_id),
    ).size;
    return assignedCount < shoot.planned_team_size;
  });
  const totalStaffingGap = upcoming.reduce((total, shoot) => {
    const assignedCount = new Set(
      assignments
        .filter(
          (assignment) =>
            assignment.shoot_id === shoot.id && assignment.assignment_type === "on_site",
        )
        .map((a) => a.team_member_id),
    ).size;
    return total + Math.max(0, shoot.planned_team_size - assignedCount);
  }, 0);
  const nextSevenDays = upcoming.filter(
    (shoot) => shoot.event_date >= todayKolkata && shoot.event_date < sevenDaysLaterKolkata,
  );
  const availableCount = team.filter((member) => member.available).length;

  const studioTotals = useMemo(() => {
    if (!isAdmin) return null;
    return calculateStudioTotals(
      invoices || [],
      clientPayments || [],
      payroll || [],
      workerPayments || [],
      expenses || [],
    );
  }, [isAdmin, invoices, clientPayments, payroll, workerPayments, expenses]);

  if (!isAdmin) {
    return (
      <div className="space-y-5">
        <section className="studio-hero relative flex min-h-[168px] items-end overflow-hidden rounded-2xl border border-[#30282e] p-6 sm:p-8">
          <div className="relative z-[1] max-w-xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#d9b98c]">
              OFFLINE POST-PRODUCTION WORKSPACE
            </p>
            <h2 className="mt-2 font-serif text-3xl text-[#f7f0ee] sm:text-4xl">
              Post-production &amp; studio attendance.
            </h2>
            <p className="mt-2 max-w-lg text-xs leading-5 text-[#c7bbc0]">
              Access your assigned editing deliverables, production calendar, client song selections,
              and daily studio check-in.
            </p>
          </div>
          <Sparkles
            className="absolute bottom-8 right-8 hidden size-7 text-[#d9b98c]/75 xl:block"
            strokeWidth={1}
            aria-hidden="true"
          />
        </section>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate("post-production")}
            className="rounded-2xl border border-[#30282e] bg-[#151317] p-5 text-left transition-all hover:border-[#c56c7d]/60 hover:bg-[#1b181d]"
          >
            <Film className="size-5 text-[#e7a0ad]" />
            <h3 className="mt-3 font-serif text-lg text-[#f7f0ee]">Post-Production</h3>
            <p className="mt-1 text-xs text-[#b8adb2]">
              View editing queues, deliverables, and deadlines.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("attendance")}
            className="rounded-2xl border border-[#30282e] bg-[#151317] p-5 text-left transition-all hover:border-[#c56c7d]/60 hover:bg-[#1b181d]"
          >
            <Clock3 className="size-5 text-[#d9b98c]" />
            <h3 className="mt-3 font-serif text-lg text-[#f7f0ee]">Studio Attendance</h3>
            <p className="mt-1 text-xs text-[#b8adb2]">
              Record your daily check-in and check-out (IST).
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("calendar")}
            className="rounded-2xl border border-[#30282e] bg-[#151317] p-5 text-left transition-all hover:border-[#c56c7d]/60 hover:bg-[#1b181d]"
          >
            <CalendarDays className="size-5 text-[#e7a0ad]" />
            <h3 className="mt-3 font-serif text-lg text-[#f7f0ee]">Production Calendar</h3>
            <p className="mt-1 text-xs text-[#b8adb2]">
              Check upcoming post-production milestones.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("songs")}
            className="rounded-2xl border border-[#30282e] bg-[#151317] p-5 text-left transition-all hover:border-[#c56c7d]/60 hover:bg-[#1b181d]"
          >
            <Music2 className="size-5 text-[#d9b98c]" />
            <h3 className="mt-3 font-serif text-lg text-[#f7f0ee]">Client Song Library</h3>
            <p className="mt-1 text-xs text-[#b8adb2]">
              Reference client-selected wedding tracks for edits.
            </p>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {isAdmin && pendingRegistrationsCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid size-8 place-items-center rounded-full bg-amber-100 text-amber-800">
              <Clock3 className="size-4" />
            </span>
            <div>
              <p className="text-xs font-semibold text-amber-950">
                {pendingRegistrationsCount} team{" "}
                {pendingRegistrationsCount === 1 ? "registration is" : "registrations are"} awaiting
                approval
              </p>
              <p className="text-[11px] text-amber-800">
                Review applicant details and grant workspace access to your team members.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => onNavigate("approvals")}
            className="h-8 studio-glow-button bg-[#762d40] text-white hover:bg-[#c56c7d] border border-[#c56c7d]/40 text-xs font-medium"
          >
            Review registrations
          </Button>
        </div>
      )}

      <section className="studio-hero relative flex min-h-[176px] items-end overflow-hidden rounded-2xl border border-[#30282e] p-6 sm:min-h-[194px] sm:p-8">
        <div className="relative z-[1] max-w-xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#e7a0ad]">
            CAPTURING YOUR FOREVER
          </p>
          <h2 className="mt-2 font-serif text-3xl text-[#f7f0ee] sm:text-4xl">
            Every love story deserves a perfect team.
          </h2>
          <p className="mt-2 max-w-lg text-xs leading-5 text-[#c7bbc0]">
            Your upcoming celebrations, people and plans — thoughtfully together.
          </p>
        </div>
        <Sparkles
          className="absolute bottom-8 right-8 hidden size-7 text-[#d9b98c]/75 xl:block"
          strokeWidth={1}
          aria-hidden="true"
        />
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-8">
        <MetricCard label="Upcoming shoots" value={upcoming.length} caption="On the calendar">
          <CalendarDays className="size-4" />
        </MetricCard>
        <MetricCard label="In progress" value={inProgress.length} caption="Happening now">
          <Camera className="size-4" />
        </MetricCard>
        <MetricCard label="Completed" value={completed.length} caption="Stories captured">
          <Check className="size-4" />
        </MetricCard>
        {isAdmin && (
          <>
            <MetricCard
              label="Upcoming receptions"
              value={receptions.length}
              caption="Celebrations ahead"
            >
              <Sparkles className="size-4" />
            </MetricCard>
            <MetricCard label="Crew required" value={teamRequired} caption="Upcoming shoots">
              <Users className="size-4" />
            </MetricCard>
            <MetricCard
              label="Crew assigned"
              value={assignedMemberIds.size}
              caption="Unique on-site people"
            >
              <Check className="size-4" />
            </MetricCard>
            <MetricCard
              label="Need a team"
              value={shootsNeedingTeam.length}
              caption="Under planned size"
            >
              <Users className="size-4" />
            </MetricCard>
          </>
        )}
        <MetricCard
          label="Next 7 days"
          value={nextSevenDays.length}
          caption="Upcoming celebrations"
        >
          <Clock3 className="size-4" />
        </MetricCard>
      </div>

      {isAdmin && (
        <ShootRemindersSection
          reminders={shootReminders}
          onNavigateToShoots={() => onNavigate("shoots")}
        />
      )}

      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.4fr)_minmax(350px,0.9fr)]">
        <section className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#30282e] px-5 py-5 sm:px-6">
            <div>
              <h2 className="font-serif text-xl text-[#f7f0ee]">Upcoming shoots</h2>
              <p className="mt-1 text-xs text-[#b8adb2]">
                Your next celebrations, all in one place.
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate("shoots")}
                className="text-xs font-medium text-[#e7a0ad] hover:text-[#f7f0ee] transition-colors"
              >
                View all <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
          {loading && shoots.length === 0 ? (
            <LoadingRows />
          ) : upcoming.length === 0 ? (
            <EmptyState
              title="Your calendar is clear."
              detail="When you add an upcoming shoot, it'll show up here."
            />
          ) : (
            <div className="divide-y divide-[#30282e]">
              {upcoming.slice(0, 5).map((shoot) => {
                const shootAssignments = assignments.filter((a) => a.shoot_id === shoot.id);
                const assignedMembers = isAdmin
                  ? shootAssignments.map((a) => {
                      const member = team.find((t) => t.id === a.team_member_id);
                      return {
                        id: a.team_member_id,
                        name: member?.full_name ?? "Unknown Worker",
                        role: member?.role ?? "Crew",
                        type: a.assignment_type,
                      };
                    })
                  : [];
                const metrics = isAdmin
                  ? calculateStaffingMetrics(shoot.planned_team_size, shootAssignments)
                  : undefined;

                return (
                  <ShootRow
                    key={shoot.id}
                    shoot={shoot}
                    assignedMembers={assignedMembers}
                    staffingMetrics={metrics}
                    assignedCount={metrics?.assignedCrew}
                  />
                );
              })}
            </div>
          )}
        </section>

        <CalendarView
          shoots={shoots}
          loading={loading}
          compact
          team={isAdmin ? team : []}
          assignments={isAdmin ? assignments : []}
          isAdmin={isAdmin}
        />
      </div>

      {isAdmin && (
        <section className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl text-[#f7f0ee]">Team overview</h2>
              <p className="mt-1 text-xs text-[#b8adb2]">
                {team.length} registered · {availableCount} available
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("team")}
              className="text-xs font-medium text-[#e7a0ad] hover:text-[#f7f0ee] transition-colors"
            >
              Meet the team <span aria-hidden="true">→</span>
            </button>
          </div>
          {loading && team.length === 0 ? (
            <LoadingRows />
          ) : team.length === 0 ? (
            <EmptyState
              title="Your team starts here."
              detail="Once your team is added, you'll see them here."
            />
          ) : (
            <>
              <div className="mb-4 mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <TeamSummary
                  label="Photographers"
                  value={team.filter((member) => member.role.includes("Photographer")).length}
                />
                <TeamSummary
                  label="Videographers"
                  value={team.filter((member) => member.role.includes("Videographer")).length}
                />
                <TeamSummary
                  label="Editors & design"
                  value={
                    team.filter(
                      (member) =>
                        member.role.includes("Editor") || member.role.includes("Designer"),
                    ).length
                  }
                />
                <TeamSummary label="Available" value={availableCount} />
              </div>
              <div className="space-y-3">
                {team.slice(0, 4).map((member) => (
                  <div key={member.id} className="flex items-center gap-3">
                    <Avatar name={member.full_name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#f7f0ee]">
                        {member.full_name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[#b8adb2]">{member.role}</p>
                    </div>
                    <Availability available={member.available} />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="studio-feature-panel flex flex-col justify-between rounded-2xl bg-[#151317] border border-[#30282e] p-6 text-[#f7f0ee] sm:p-7">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d5c7ad]">
              A NOTE FOR THE STUDIO
            </p>
            <h2 className="mt-3 max-w-sm font-serif text-2xl leading-snug">
              Make room for the moments that matter.
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-6 text-white/65">
              Keep your schedule close, your team in the loop, and the beautiful details in view.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("calendar")}
            className="mt-7 flex w-fit items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-xs font-medium transition-colors hover:bg-white/10"
          >
            Open your calendar <ChevronRight className="size-3.5" />
          </button>
        </div>
      </section>
      )}
    </div>
  );
}

function TeamSummary({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-[#30282e] bg-[#1b181d] px-3 py-2.5">
      <p className="text-lg font-medium text-[#f7f0ee]">{value}</p>
      <p className="mt-1 text-[10px] text-[#b8adb2]">{label}</p>
    </div>
  );
}

function MetricCard({
  label,
  value,
  caption,
  children,
}: {
  label: string;
  value: string | number;
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <div className="studio-glow-card rounded-xl border border-[#30282e] bg-[#151317] p-5">
      <div className="flex items-center justify-between text-[#8d927f]">
        <span className="text-xs font-medium text-[#b8adb2]">{label}</span>
        {children}
      </div>
      <p className="mt-5 font-serif text-3xl text-[#f7f0ee]">{value}</p>
      <p className="mt-1 text-[11px] text-[#82767d]">{caption}</p>
    </div>
  );
}

const DEFAULT_EVENT_TYPES = [
  "Wedding",
  "Reception",
  "Engagement",
  "Pre-wedding",
  "Haldi",
  "Mehendi",
  "Sangeet",
  "Birthday",
  "Baby Shower",
  "Maternity",
  "Anniversary",
  "Housewarming",
  "Corporate",
  "Other",
];

function getCustomEventTypes(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("ta_custom_event_types");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

function saveCustomEventType(type: string): void {
  if (typeof window === "undefined" || !type) return;
  const cleaned = type.trim();
  if (!cleaned || DEFAULT_EVENT_TYPES.includes(cleaned)) return;
  try {
    const existing = getCustomEventTypes();
    if (!existing.includes(cleaned)) {
      localStorage.setItem("ta_custom_event_types", JSON.stringify([...existing, cleaned]));
    }
  } catch {
    // Ignore storage errors
  }
}

function ShootsView(props: React.ComponentProps<typeof ShootsManagementView>) {
  return <ShootsManagementView {...props} />;
}

export function CalendarView({
  shoots,
  loading,
  compact = false,
  team = [],
  assignments = [],
  onEditShoot,
  isAdmin = true,
}: {
  shoots: Shoot[];
  loading: boolean;
  compact?: boolean;
  team?: TeamMember[];
  assignments?: Assignment[];
  onEditShoot?: (shoot: Shoot) => void;
  isAdmin?: boolean;
}) {
  const [anchor, setAnchor] = useState(() => new Date());
  const [view, setView] = useState<"month" | "week">("month");
  const [selectedShoot, setSelectedShoot] = useState<Shoot | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [whatsAppShoot, setWhatsAppShoot] = useState<Shoot | null>(null);
  const [pdfShoot, setPdfShoot] = useState<Shoot | null>(null);

  const monthStart = startOfMonth(anchor);
  const monthEnd = endOfMonth(anchor);
  const weekStart = startOfWeek(anchor);
  const weekEnd = endOfWeek(anchor);
  const periodStart = view === "month" ? startOfWeek(monthStart) : weekStart;
  const periodEnd = view === "month" ? endOfWeek(monthEnd) : weekEnd;

  const days = useMemo(() => {
    const list: Date[] = [];
    let day = periodStart;
    while (day <= periodEnd) {
      list.push(day);
      day = addDays(day, 1);
    }
    return list;
  }, [periodStart, periodEnd]);

  function eventsFor(date: Date) {
    return shoots.filter(
      (shoot) => shoot.status !== "Cancelled" && isSameDay(parseISO(shoot.event_date), date),
    );
  }

  return (
    <>
      <section className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#30282e] px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-serif text-xl text-[#f7f0ee]">
              {format(anchor, view === "month" ? "MMMM yyyy" : "'Week of' MMM d, yyyy")}
            </h2>
            <p className="mt-1 text-xs text-[#b8adb2]">Studio shoot schedule</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!compact && (
              <div className="flex rounded-lg border border-[#30282e] bg-[#1b181d] p-0.5 text-xs">
                <button
                  type="button"
                  className={`rounded px-2.5 py-1 ${
                    view === "month"
                      ? "bg-[#762d40] font-medium text-white shadow-[0_0_10px_rgba(197,108,125,0.3)] border border-[#c56c7d]/40"
                      : "text-[#b8adb2] hover:text-[#f7f0ee]"
                  }`}
                  onClick={() => setView("month")}
                >
                  Month
                </button>
                <button
                  type="button"
                  className={`rounded px-2.5 py-1 ${
                    view === "week"
                      ? "bg-[#762d40] font-medium text-white shadow-[0_0_10px_rgba(197,108,125,0.3)] border border-[#c56c7d]/40"
                      : "text-[#b8adb2] hover:text-[#f7f0ee]"
                  }`}
                  onClick={() => setView("week")}
                >
                  Week
                </button>
              </div>
            )}
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() =>
                  setAnchor((current) =>
                    view === "month" ? subMonths(current, 1) : subWeeks(current, 1),
                  )
                }
                aria-label="Previous period"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-3 text-xs"
                onClick={() => setAnchor(new Date())}
              >
                Today
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() =>
                  setAnchor((current) =>
                    view === "month" ? addMonths(current, 1) : addWeeks(current, 1),
                  )
                }
                aria-label="Next period"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>
        {loading && shoots.length === 0 ? (
          <LoadingRows />
        ) : (
          <div className="overflow-x-auto">
            <div className={compact ? "min-w-0" : "min-w-[760px]"}>
              <div className="grid grid-cols-7 border-b border-[#30282e]">
                {Array.from({ length: 7 }, (_, i) => (
                  <div
                    key={i}
                    className="py-3 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-[#82767d]"
                  >
                    {format(addDays(startOfWeek(new Date()), i), "EEE")}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {days.map((day) => {
                  const events = eventsFor(day);
                  const isCurrentMonth = isSameMonth(day, anchor);
                  return (
                    <div
                      key={day.toISOString()}
                      data-testid={`calendar-day-${format(day, "yyyy-MM-dd")}`}
                      onClick={() => setSelectedDate(day)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedDate(day);
                        }
                      }}
                      className={`${compact ? "min-h-[78px]" : "min-h-[112px]"} border-b border-r border-[#30282e] p-2.5 transition-colors cursor-pointer hover:bg-white/[0.04] focus:outline-none focus:ring-1 focus:ring-[#c56c7d]/50 ${
                        view === "month" && !isCurrentMonth
                          ? "bg-[#100d10]/60"
                          : "bg-[#151317]"
                      }`}
                      aria-label={`Date ${format(day, "MMMM d, yyyy")}, ${events.length} events. Click to view all events.`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`grid size-7 place-items-center rounded-full text-xs transition-transform hover:scale-105 ${
                            isToday(day)
                              ? "bg-[#762d40] font-medium text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.3)]"
                              : isCurrentMonth
                                ? "text-[#565b52]"
                                : "text-[#bbb8ae]"
                          }`}
                        >
                          {format(day, "d")}
                        </span>
                        {events.length > 0 && (
                          <span className="text-[10px] text-[#82767d] font-mono">
                            {events.length} {events.length === 1 ? "event" : "events"}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 space-y-1">
                        {events.slice(0, compact ? 1 : 2).map((shoot) => (
                          <button
                            key={shoot.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedShoot(shoot);
                            }}
                            className="studio-glow-button w-full truncate rounded-lg bg-[#762d40]/40 border border-[#c56c7d]/40 px-1.5 py-1 text-left text-[10px] text-[#f7f0ee] hover:bg-[#762d40]/80 hover:border-[#c56c7d] hover:shadow-[0_0_14px_rgba(197,108,125,0.4)] transition-all"
                            title={`${shoot.couple_name} · ${shoot.event_type}`}
                            aria-label={`View ${shoot.event_type} for ${shoot.couple_name}`}
                          >
                            {shoot.couple_name}
                          </button>
                        ))}
                        {events.length > (compact ? 1 : 2) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDate(day);
                            }}
                            className="w-full text-left px-1 py-0.5 text-[9px] font-medium text-[#d9b98c] hover:text-[#f7f0ee] hover:underline cursor-pointer transition-colors block"
                          >
                            +{events.length - (compact ? 1 : 2)} more
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        {!loading && shoots.length === 0 && (
          <p className="px-5 py-3 text-center text-xs text-[#b8adb2]">
            No shoots yet — your calendar is ready when you are.
          </p>
        )}
        {!loading && shoots.length > 0 && (
          <div className="border-t border-[#30282e] p-4 md:hidden">
            <h3 className="mb-3 font-serif text-lg">This period</h3>
            <div className="space-y-2">
              {shoots
                .filter(
                  (shoot) =>
                    shoot.status !== "Cancelled" &&
                    parseISO(shoot.event_date) >= periodStart &&
                    parseISO(shoot.event_date) <= periodEnd,
                )
                .sort((a, b) => a.event_date.localeCompare(b.event_date))
                .map((shoot) => (
                  <button
                    key={shoot.id}
                    type="button"
                    onClick={() => setSelectedDate(parseISO(shoot.event_date))}
                    className="flex w-full items-center gap-3 rounded-lg border border-[#30282e] bg-[#151317] p-3 text-left hover:border-[#d9b98c]/40 transition-colors"
                  >
                    <span className="font-serif text-lg text-[#e7a0ad]">
                      {format(parseISO(shoot.event_date), "d")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-[#f7f0ee]">
                        {shoot.couple_name}
                      </span>
                      <span className="mt-1 block truncate text-[10px] text-[#82767d]">
                        {shoot.event_type} · {formatTime(shoot.start_time)}
                      </span>
                    </span>
                    <StatusBadge status={getEffectiveShootStatus(shoot)} />
                  </button>
                ))}
            </div>
          </div>
        )}
      </section>
      {selectedShoot && (
        <div
          className="studio-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedShoot(null);
          }}
        >
          <section
            className="studio-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-shoot-title"
          >
            <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#9a8c77]">
              {selectedShoot.event_type}
            </p>
            <h2 id="calendar-shoot-title" className="mt-2 font-serif text-3xl">
              {selectedShoot.couple_name}
            </h2>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <StatusBadge status={getEffectiveShootStatus(selectedShoot)} />
              <span className="text-xs text-[#b8adb2]">
                {format(parseISO(selectedShoot.event_date), "EEEE, MMMM d, yyyy")}
              </span>
            </div>
            <dl className="mt-6 grid gap-4 border-y border-[#30282e] py-5 sm:grid-cols-2">
              <div>
                <dt className="text-[10px] uppercase tracking-[0.12em] text-[#82767d]">Time</dt>
                <dd className="mt-1 text-sm text-[#f7f0ee]">
                  {formatTime(selectedShoot.start_time)}
                  {selectedShoot.end_time ? ` – ${formatTime(selectedShoot.end_time)}` : ""}
                </dd>
              </div>
              {isAdmin && (
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.12em] text-[#82767d]">
                    Team plan
                  </dt>
                  <dd className="mt-1 text-sm text-[#f7f0ee]">
                    {selectedShoot.planned_team_size} people
                  </dd>
                </div>
              )}
              <div className="sm:col-span-2">
                <dt className="text-[10px] uppercase tracking-[0.12em] text-[#82767d]">Location</dt>
                <dd className="mt-1 text-sm text-[#f7f0ee]">
                  {selectedShoot.venue ? `${selectedShoot.venue} · ` : ""}
                  {selectedShoot.location}
                </dd>
              </div>
              {selectedShoot.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-[10px] uppercase tracking-[0.12em] text-[#82767d]">Notes</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-sm text-[#b8adb2]">
                    {selectedShoot.notes}
                  </dd>
                </div>
              )}
            </dl>
            {/* Assigned Crew Section (Admin only) */}
            {isAdmin &&
              selectedShoot &&
              (() => {
                const shootAssignments = assignments.filter((a) => a.shoot_id === selectedShoot.id);
                const assignedDetails = shootAssignments
                  .map((a) => ({
                    ...a,
                    member: team.find((m) => m.id === a.team_member_id),
                  }))
                  .filter((a): a is typeof a & { member: TeamMember } => Boolean(a.member));
                const metrics = calculateStaffingMetrics(
                  selectedShoot.planned_team_size,
                  shootAssignments,
                );

                return (
                  <div className="mt-4 border-t border-[#30282e] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#d9b98c]">
                        Assigned Crew ({assignedDetails.length})
                      </p>
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                          metrics.staffingStatus === "Fully Staffed"
                            ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                            : metrics.staffingStatus === "Overstaffed"
                              ? "bg-amber-500/10 text-amber-300 border border-amber-500/20"
                              : "bg-red-500/10 text-red-300 border border-red-500/20"
                        }`}
                      >
                        {metrics.staffingStatus} ({metrics.assignedCrew}/
                        {selectedShoot.planned_team_size} on-site)
                      </span>
                    </div>

                    {assignedDetails.length === 0 ? (
                      <p className="text-xs text-[#82767d] italic">
                        No crew assigned to this celebration yet.
                      </p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2 max-h-[160px] overflow-y-auto pr-1">
                        {assignedDetails.map(({ member, assignment_type }) => (
                          <div
                            key={member.id}
                            className="flex items-center gap-2.5 rounded-xl border border-[#30282e] bg-[#1a161c] p-2 text-xs"
                          >
                            <Avatar name={member.full_name} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium text-[#f7f0ee]">
                                {member.full_name}
                              </p>
                              <p className="truncate text-[11px] text-[#82767d]">
                                {member.role} ·{" "}
                                <span className="capitalize">
                                  {assignment_type.replace("_", " ")}
                                </span>
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[#30282e] pt-4">
              <Button
                type="button"
                className="gap-1.5 bg-[#d11a2a] text-white hover:bg-[#b01422] font-medium text-xs"
                onClick={() => {
                  const target = selectedShoot;
                  setSelectedShoot(null);
                  setPdfShoot(target);
                }}
              >
                <FileText className="size-3.5" /> Event PDF
              </Button>
              <Button
                type="button"
                className="gap-1.5 bg-[#25D366] text-black hover:bg-[#20ba59] font-medium text-xs"
                onClick={() => {
                  const target = selectedShoot;
                  setSelectedShoot(null);
                  setWhatsAppShoot(target);
                }}
              >
                <MessageSquare className="size-3.5" /> Send WhatsApp Details
              </Button>
              {onEditShoot && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const target = selectedShoot;
                    setSelectedShoot(null);
                    onEditShoot(target);
                  }}
                >
                  Edit shoot & crew
                </Button>
              )}
              <Button type="button" onClick={() => setSelectedShoot(null)}>
                Close
              </Button>
            </div>
          </section>
        </div>
      )}
      {selectedDate && (
        <div
          className="studio-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedDate(null);
          }}
        >
          <section
            className="studio-modal w-full max-w-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-date-events-title"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-[#30282e] pb-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#d9b98c]">
                  Detailed Schedule · {eventsFor(selectedDate).length}{" "}
                  {eventsFor(selectedDate).length === 1 ? "Event" : "Events"}
                </p>
                <h2 id="calendar-date-events-title" className="mt-1 font-serif text-2xl text-[#f7f0ee]">
                  {format(selectedDate, "EEEE, MMMM d, yyyy")}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                className="rounded-lg p-1.5 text-[#82767d] hover:bg-white/5 hover:text-[#f7f0ee] transition-colors"
                aria-label="Close date schedule view"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Event List */}
            <div className="mt-4 max-h-[70vh] overflow-y-auto pr-1 space-y-4">
              {eventsFor(selectedDate).length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#30282e] bg-[#100d10] p-8 text-center">
                  <Calendar className="mx-auto size-8 text-[#82767d]" />
                  <p className="mt-2 text-sm font-medium text-[#f7f0ee]">
                    No events scheduled for this date
                  </p>
                  <p className="mt-1 text-xs text-[#82767d]">
                    There are no shoots or ceremonies scheduled for{" "}
                    {format(selectedDate, "MMMM d, yyyy")}.
                  </p>
                </div>
              ) : (
                eventsFor(selectedDate).map((event) => {
                  const shootAssignments = assignments.filter((a) => a.shoot_id === event.id);
                  const assignedCrew = shootAssignments
                    .map((a) => ({
                      ...a,
                      member: team.find((m) => m.id === a.team_member_id),
                    }))
                    .filter((a): a is typeof a & { member: TeamMember } => Boolean(a.member));

                  const photographers = assignedCrew.filter((c) => {
                    const role = (c.member.role || "").toLowerCase();
                    const type = (c.assignment_type || "").toLowerCase();
                    return role.includes("photo") || type.includes("photo");
                  });

                  const videographers = assignedCrew.filter((c) => {
                    const role = (c.member.role || "").toLowerCase();
                    const type = (c.assignment_type || "").toLowerCase();
                    return (
                      role.includes("video") ||
                      type.includes("video") ||
                      role.includes("cinema") ||
                      type.includes("cinema")
                    );
                  });

                  const otherCrew = assignedCrew.filter((c) => {
                    const isPhoto = photographers.some((p) => p.id === c.id);
                    const isVideo = videographers.some((v) => v.id === c.id);
                    return !isPhoto && !isVideo;
                  });

                  const locationStr = event.venue
                    ? event.location
                      ? `${event.venue} · ${event.location}`
                      : event.venue
                    : event.location || "";

                  return (
                    <div
                      key={event.id}
                      className="rounded-xl border border-[#30282e] bg-[#100d10] p-4 sm:p-5 transition-all hover:border-[#d9b98c]/30"
                    >
                      {/* Event Header */}
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#30282e]/60 pb-3">
                        <div>
                          <span className="inline-block rounded-md border border-[#c56c7d]/30 bg-[#762d40]/20 px-2 py-0.5 text-[11px] font-semibold text-[#f7f0ee]">
                            {event.event_type || "Shoot"}
                          </span>
                          <h3 className="mt-1.5 font-serif text-xl font-medium text-[#f7f0ee]">
                            {event.couple_name}
                          </h3>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={getEffectiveShootStatus(event)} />
                          {onEditShoot && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedDate(null);
                                onEditShoot(event);
                              }}
                              className="h-7 text-[11px] border-[#30282e] text-[#d9b98c] hover:bg-[#d9b98c]/10"
                            >
                              Edit shoot & crew
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Event Details: Date, Time, Location */}
                      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#82767d]">
                        <div className="flex items-center gap-2">
                          <Calendar className="size-3.5 text-[#d9b98c] shrink-0" />
                          <span className="text-[#f7f0ee]">
                            {format(parseISO(event.event_date), "EEEE, MMMM d, yyyy")}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Clock className="size-3.5 text-[#d9b98c] shrink-0" />
                          <span className="text-[#f7f0ee]">
                            {formatTime(event.start_time)}
                            {event.end_time ? ` – ${formatTime(event.end_time)}` : ""}
                          </span>
                        </div>
                        <div className="sm:col-span-2 flex items-start gap-2">
                          <MapPin className="size-3.5 text-[#d9b98c] shrink-0 mt-0.5" />
                          <span className="text-[#f7f0ee]">
                            {locationStr || "Location not specified"}
                          </span>
                        </div>
                        {event.notes && (
                          <div className="sm:col-span-2 rounded-lg border border-[#30282e]/60 bg-[#151317] p-2.5 text-[11px] text-[#b8adb2]">
                            <span className="font-semibold text-[#82767d] block mb-0.5">Notes:</span>
                            {event.notes}
                          </div>
                        )}
                      </div>

                      {/* Assigned Crew Breakdown (Admin only) */}
                      {isAdmin && (
                        <div className="mt-4 border-t border-[#30282e]/60 pt-3">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#d9b98c]">
                            Assigned Crew ({assignedCrew.length} of {event.planned_team_size} planned)
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          {/* Photographers */}
                          <div className="rounded-lg border border-[#30282e]/60 bg-[#151317] p-2.5">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-[#82767d] mb-1.5 flex items-center gap-1">
                              <Camera className="size-3 text-[#d9b98c]" /> Photographers ({photographers.length})
                            </span>
                            {photographers.length === 0 ? (
                              <p className="text-[11px] text-[#82767d] italic">None assigned</p>
                            ) : (
                              <div className="space-y-1">
                                {photographers.map((p) => (
                                  <div key={p.id} className="text-[#f7f0ee] text-[11px] font-medium">
                                    • {p.member.full_name}
                                    <span className="text-[10px] text-[#82767d] block pl-2 font-normal">
                                      {p.assignment_type.replace("_", " ")}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Videographers */}
                          <div className="rounded-lg border border-[#30282e]/60 bg-[#151317] p-2.5">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-[#82767d] mb-1.5 flex items-center gap-1">
                              <Users className="size-3 text-[#d9b98c]" /> Videographers ({videographers.length})
                            </span>
                            {videographers.length === 0 ? (
                              <p className="text-[11px] text-[#82767d] italic">None assigned</p>
                            ) : (
                              <div className="space-y-1">
                                {videographers.map((v) => (
                                  <div key={v.id} className="text-[#f7f0ee] text-[11px] font-medium">
                                    • {v.member.full_name}
                                    <span className="text-[10px] text-[#82767d] block pl-2 font-normal">
                                      {v.assignment_type.replace("_", " ")}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Other Crew Members */}
                          <div className="rounded-lg border border-[#30282e]/60 bg-[#151317] p-2.5">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-[#82767d] block mb-1.5">
                              Other Crew ({otherCrew.length})
                            </span>
                            {otherCrew.length === 0 ? (
                              <p className="text-[11px] text-[#82767d] italic">None assigned</p>
                            ) : (
                              <div className="space-y-1">
                                {otherCrew.map((o) => (
                                  <div key={o.id} className="text-[#f7f0ee] text-[11px] font-medium">
                                    • {o.member.full_name}
                                    <span className="text-[10px] text-[#82767d] block pl-2 font-normal">
                                      {o.assignment_type.replace("_", " ")}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="mt-5 flex justify-end gap-2 border-t border-[#30282e] pt-4">
              <Button type="button" onClick={() => setSelectedDate(null)}>
                Close
              </Button>
            </div>
          </section>
        </div>
      )}

      {/* EVENT-WISE WHATSAPP EVENT DETAILS DISPATCH MODAL */}
      {whatsAppShoot && (
        <EventWhatsAppModal
          shoot={whatsAppShoot}
          projectName={whatsAppShoot.couple_name}
          assignments={assignments}
          team={team}
          onClose={() => setWhatsAppShoot(null)}
        />
      )}

      {/* EVENT DETAILS PDF / PRINT FLYER MODAL */}
      {pdfShoot && (
        <EventDetailsPdfModal
          shoot={pdfShoot}
          projectName={pdfShoot.couple_name}
          assignments={assignments}
          team={team}
          onClose={() => setPdfShoot(null)}
          onOpenWhatsApp={() => {
            const target = pdfShoot;
            setPdfShoot(null);
            setWhatsAppShoot(target);
          }}
        />
      )}
    </>
  );
}

function TeamView({
  team,
  studioWorkers = [],
  loading,
  externalQuery = "",
  editable,
  onSaveTeamMember,
  onDeleteTeamMember,
  onNavigate,
}: {
  team: TeamMember[];
  studioWorkers?: StudioWorker[];
  loading: boolean;
  externalQuery?: string;
  editable: boolean;
  onSaveTeamMember: (values: TeamMemberInput, memberId?: string) => Promise<void>;
  onDeleteTeamMember: (memberId: string) => Promise<void>;
  onNavigate?: (section: Section) => void;
}) {
  const [query, setQuery] = useState(externalQuery);
  const [roleFilter, setRoleFilter] = useState("All roles");
  const [availability, setAvailability] = useState("All availability");
  const [editingMember, setEditingMember] = useState<TeamMember | null | undefined>(undefined);
  const [actionError, setActionError] = useState("");
  useEffect(() => setQuery(externalQuery), [externalQuery]);
  const filteredTeam = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return team.filter((member) => {
      const matchesQuery = [member.full_name, member.role, member.email ?? "", member.phone ?? ""]
        .join(" ")
        .toLocaleLowerCase()
        .includes(normalizedQuery);
      const matchesRole = roleFilter === "All roles" || member.role === roleFilter;
      const matchesAvailability =
        availability === "All availability" ||
        (availability === "Available" ? member.available : !member.available);
      return matchesQuery && matchesRole && matchesAvailability;
    });
  }, [availability, query, roleFilter, team]);

  async function confirmDelete(member: TeamMember) {
    if (!window.confirm(`Remove ${member.full_name} from the studio team?`)) return;
    setActionError("");
    try {
      await onDeleteTeamMember(member.id);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not remove this team member.");
    }
  }

  return (
    <>
      <section className="mb-5 overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#30282e] px-5 py-4 sm:px-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
              Offline Division · Post-Production &amp; Attendance
            </p>
            <h2 className="mt-0.5 font-serif text-lg text-[#f7f0ee]">
              Offline Post-Production Team ({studioWorkers.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#b8adb2]">
              Authenticated Editors &amp; Designers with Post-Production and Studio Attendance access.
            </p>
          </div>
          {onNavigate && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onNavigate("post-production")}
                className="border-[#30282e] bg-[#1b181d] text-xs !text-[#e7a0ad] hover:bg-[#242026]"
              >
                Post-Production
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onNavigate("attendance")}
                className="border-[#30282e] bg-[#1b181d] text-xs !text-[#d9b98c] hover:bg-[#242026]"
              >
                Manage Offline Team &amp; Attendance
              </Button>
            </div>
          )}
        </div>
        {studioWorkers.length > 0 && (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {studioWorkers.map((worker) => (
              <div
                key={worker.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#30282e] bg-[#100d10] px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#f7f0ee]">{worker.full_name}</p>
                  <p className="truncate text-xs text-[#d9b98c]">{worker.role}</p>
                  {worker.email && (
                    <p className="truncate text-[11px] text-[#82767d]">{worker.email}</p>
                  )}
                </div>
                <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  {worker.status === "inactive" ? "Inactive" : "Authenticated"}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#30282e] px-5 py-5 sm:px-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e7a0ad]">
              Online Division · Events &amp; Assignments Only (No Login / No Attendance)
            </p>
            <h2 className="mt-0.5 font-serif text-xl text-[#f7f0ee]">Online Event Crew</h2>
            <p className="mt-1 text-xs text-[#b8adb2]">
              {team.length} {team.length === 1 ? "person" : "people"} assignable to wedding shoots
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label className="relative block min-w-[180px] flex-1 sm:max-w-[240px]">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#a09d93]"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search your team…"
                aria-label="Search team"
                className="h-10 border-[#30282e] bg-[#1b181d] text-[#f7f0ee] placeholder:text-[#82767d] pl-9 text-sm focus:border-[#c56c7d]"
              />
            </label>
            <select
              className="h-10 rounded-md border border-[#30282e] bg-[#1b181d] text-[#f7f0ee] px-3 text-xs focus:border-[#c56c7d]"
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
            >
              <option>All roles</option>
              <option>Photographer</option>
              <option>Videographer</option>
              <option>Photo Editor</option>
              <option>Video Editor</option>
              <option>Album Designer</option>
              <option>Cinematographer / Creative Director</option>
              <option>Drone Operator</option>
              <option>Assistant Photographer</option>
              <option>Assistant Videographer</option>
              <option>Lighting Assistant</option>
              <option>Data Manager / Footage Backup Assistant</option>
            </select>
            <select
              className="h-10 rounded-md border border-[#30282e] bg-[#1b181d] text-[#f7f0ee] px-3 text-xs focus:border-[#c56c7d]"
              aria-label="Filter by availability"
              value={availability}
              onChange={(event) => setAvailability(event.target.value)}
            >
              <option>All availability</option>
              <option>Available</option>
              <option>Unavailable</option>
            </select>
            {editable && (
              <Button
                className="studio-glow-button h-10 gap-2 rounded-lg bg-[#762d40] hover:bg-[#c56c7d] text-xs text-white border border-[#c56c7d]/40 shadow-[0_0_12px_rgba(197,108,125,0.25)] transition-all"
                onClick={() => setEditingMember(null)}
              >
                <Plus className="size-4" /> Add member
              </Button>
            )}
          </div>
        </div>
        {actionError && (
          <p className="border-b border-red-200 px-5 py-3 text-xs text-red-700" role="alert">
            {actionError}
          </p>
        )}
        {loading && team.length === 0 ? (
          <LoadingRows />
        ) : filteredTeam.length === 0 ? (
          <EmptyState
            title={query ? "No team members found." : "Your team is ready to meet."}
            detail={
              query
                ? "Try another name, role, or contact detail."
                : "Team members will appear here once added."
            }
          />
        ) : (
          <div className="grid gap-px bg-[#30282e] sm:grid-cols-2 xl:grid-cols-3">
            {filteredTeam.map((member) => (
              <article
                key={member.id}
                className="studio-glow-card flex min-w-0 items-start gap-3 rounded-xl border border-[#30282e]/80 bg-[#151317] p-5 hover:border-[#c56c7d]/60"
              >
                <Avatar name={member.full_name} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium text-[#f7f0ee]">
                      {member.full_name}
                    </p>
                    <Availability available={member.available} />
                  </div>
                  <p className="mt-1 text-xs text-[#b8adb2]">{member.role}</p>
                  {member.status && member.status !== "active" && (
                    <span className="mt-1 inline-block rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300 border border-amber-500/20 capitalize">
                      {member.status.replace("_", " ")}
                    </span>
                  )}
                  {member.additional_skills && member.additional_skills.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {member.additional_skills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-sm bg-[#1b181d] px-1.5 py-0.5 text-[10px] text-[#b8adb2] border border-[#30282e]"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}
                  {member.email && (
                    <a
                      className="mt-3 block truncate text-xs text-[#e7a0ad] hover:underline"
                      href={`mailto:${member.email}`}
                    >
                      {member.email}
                    </a>
                  )}
                  {member.phone && (
                    <a
                      className="mt-1 block text-xs text-[#e7a0ad] hover:underline"
                      href={`tel:${member.phone}`}
                    >
                      {member.phone}
                    </a>
                  )}
                  {editable && member.admin_notes && (
                    <p className="mt-2 rounded bg-[#1b181d] p-1.5 text-[10px] text-[#d9b98c] italic border border-[#30282e]">
                      Note: {member.admin_notes}
                    </p>
                  )}
                  {editable && (
                    <div className="mt-4 flex gap-3 border-t border-[#30282e] pt-3 text-xs">
                      <button
                        type="button"
                        className="text-[#e7a0ad] hover:underline"
                        onClick={() => setEditingMember(member)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="text-rose-400 hover:underline"
                        onClick={() => void confirmDelete(member)}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {editingMember !== undefined && (
        <TeamMemberEditor
          key={editingMember?.id ?? "new-member"}
          member={editingMember}
          onClose={() => setEditingMember(undefined)}
          onSave={onSaveTeamMember}
        />
      )}
    </>
  );
}

function TeamMemberEditor({
  member,
  existingRoles = [],
  onClose,
  onSave,
}: {
  member: TeamMember | null;
  existingRoles?: string[];
  onClose: () => void;
  onSave: (values: TeamMemberInput, memberId?: string) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [selectedRole, setSelectedRole] = useState(member?.role ?? "Photographer");
  const [isAddingCustomRole, setIsAddingCustomRole] = useState(false);
  const [newRoleInput, setNewRoleInput] = useState("");
  const [roleError, setRoleError] = useState("");
  const [availableRoles, setAvailableRoles] = useState<string[]>(() =>
    getAllRoles([...existingRoles, member?.role]),
  );

  function handleSaveNewRole() {
    setRoleError("");
    const res = saveCustomRole(newRoleInput);
    if (!res.success) {
      setRoleError(res.error || "Could not save role");
      if (res.savedRole) {
        setSelectedRole(res.savedRole);
      }
      return;
    }
    const saved = res.savedRole || newRoleInput.trim();
    setAvailableRoles(getAllRoles([...existingRoles, saved]));
    setSelectedRole(saved);
    setIsAddingCustomRole(false);
    setNewRoleInput("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const notes = String(form.get("notes") ?? "").trim();
    const status = String(form.get("status") ?? "active") as "active" | "inactive" | "on_leave";
    const emergencyContact = String(form.get("emergency_contact") ?? "").trim();
    const adminNotes = String(form.get("admin_notes") ?? "").trim();
    const skillsRaw = String(form.get("additional_skills") ?? "").trim();
    const additionalSkills = skillsRaw
      ? skillsRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    let finalRole = selectedRole;
    if (isAddingCustomRole && newRoleInput.trim()) {
      const res = saveCustomRole(newRoleInput.trim());
      finalRole = res.savedRole || newRoleInput.trim();
    }

    const values: TeamMemberInput = {
      full_name: String(form.get("full_name") ?? "").trim(),
      role: finalRole || "Photographer",
      email: email || null,
      phone: phone || null,
      available: form.get("available") === "on",
      notes: notes || null,
      status,
      emergency_contact: emergencyContact || null,
      admin_notes: adminNotes || null,
      additional_skills: additionalSkills,
    };
    try {
      await onSave(values, member?.id);
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save team member.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="studio-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="studio-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="member-editor-title"
      >
        <div className="mb-5">
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#9a8c77]">
            STUDIO ROSTER
          </p>
          <h2 id="member-editor-title" className="mt-2 font-serif text-2xl">
            {member ? "Edit team member" : "Add team member"}
          </h2>
        </div>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="studio-field sm:col-span-2">
              Full name
              <Input
                name="full_name"
                defaultValue={member?.full_name}
                maxLength={100}
                required
                autoFocus
              />
            </label>
            <div className="studio-field">
              <div className="flex items-center justify-between">
                <span>Primary Role</span>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingCustomRole((prev) => !prev);
                    setRoleError("");
                    if (!isAddingCustomRole) {
                      setNewRoleInput("");
                    }
                  }}
                  className="flex items-center gap-1 text-[11px] font-medium text-[#d9b98c] hover:text-[#e7a0ad] transition-colors"
                >
                  {isAddingCustomRole ? (
                    "← Choose from list"
                  ) : (
                    <>
                      <Plus className="size-3" /> Add custom role
                    </>
                  )}
                </button>
              </div>

              {isAddingCustomRole ? (
                <div className="space-y-1.5">
                  <div className="flex gap-2">
                    <Input
                      value={newRoleInput}
                      onChange={(e) => {
                        setNewRoleInput(e.target.value);
                        setRoleError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSaveNewRole();
                        }
                      }}
                      placeholder="Type custom role name…"
                      className="text-xs bg-[#1b181d] border-[#30282e] text-[#f7f0ee]"
                      autoFocus
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveNewRole}
                      className="studio-glow-button shrink-0 text-xs bg-[#762d40] text-white hover:bg-[#c56c7d] border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.2)]"
                    >
                      Add & Save Role
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setIsAddingCustomRole(false);
                        setRoleError("");
                      }}
                      className="shrink-0 text-xs border-[#30282e] bg-[#1b181d] text-[#b8adb2]"
                    >
                      Cancel
                    </Button>
                  </div>
                  {roleError && <p className="text-[11px] text-amber-300">{roleError}</p>}
                </div>
              ) : (
                <select
                  name="role"
                  value={selectedRole}
                  onChange={(e) => {
                    if (e.target.value === "__custom__") {
                      setIsAddingCustomRole(true);
                      setNewRoleInput("");
                      setRoleError("");
                    } else {
                      setSelectedRole(e.target.value);
                    }
                  }}
                  required
                  className="border-[#30282e] bg-[#1b181d] text-[#f7f0ee]"
                >
                  {availableRoles.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                  <option value="__custom__">+ Add new custom role…</option>
                </select>
              )}
            </div>
            <label className="studio-field">
              Membership Status
              <select name="status" defaultValue={member?.status ?? "active"} required>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="on_leave">On Leave</option>
              </select>
            </label>
            <label className="studio-field">
              Email address <span className="font-normal text-[#82767d]">· optional</span>
              <Input name="email" type="email" defaultValue={member?.email ?? ""} maxLength={255} />
            </label>
            <label className="studio-field">
              Phone number <span className="font-normal text-[#82767d]">· optional</span>
              <Input name="phone" defaultValue={member?.phone ?? ""} maxLength={32} />
            </label>
            <label className="studio-field sm:col-span-2">
              Additional Skills{" "}
              <span className="font-normal text-[#82767d]">· comma separated</span>
              <Input
                name="additional_skills"
                placeholder="e.g. Drone Piloting, Gimbal Operator, Color Grading"
                defaultValue={member?.additional_skills?.join(", ") ?? ""}
              />
            </label>
            <label className="studio-field sm:col-span-2">
              Emergency Contact <span className="font-normal text-[#82767d]">· optional</span>
              <Input
                name="emergency_contact"
                placeholder="Name and phone"
                defaultValue={member?.emergency_contact ?? ""}
              />
            </label>
            <label className="flex items-center gap-2 pt-1 text-xs text-[#f7f0ee] sm:col-span-2">
              <input name="available" type="checkbox" defaultChecked={member?.available ?? true} />
              Available for new shoot assignments
            </label>
            <label className="studio-field sm:col-span-2">
              Worker Notes <span className="font-normal text-[#82767d]">· optional</span>
              <textarea name="notes" maxLength={1000} defaultValue={member?.notes ?? ""} rows={2} />
            </label>
            <label className="studio-field sm:col-span-2">
              Administrative Notes{" "}
              <span className="font-normal text-[#e7a0ad]">· confidential</span>
              <textarea
                name="admin_notes"
                placeholder="Internal notes visible to administrators only"
                maxLength={1000}
                defaultValue={member?.admin_notes ?? ""}
                rows={2}
              />
            </label>
          </div>
          {error && (
            <p
              className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              role="alert"
            >
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-[#30282e] pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : member ? "Save changes" : "Add member"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}

function ShootRow({
  shoot,
  assignedCount,
  assignedMembers = [],
  staffingMetrics,
  onEdit,
  onDelete,
  onAssign,
}: {
  shoot: Shoot;
  assignedCount?: number | undefined;
  assignedMembers?: Array<{ id: string; name: string; role: string; type: string }> | undefined;
  staffingMetrics?: ReturnType<typeof calculateStaffingMetrics> | undefined;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  onAssign?: (() => void) | undefined;
}) {
  return (
    <article className="flex flex-wrap items-center gap-4 px-5 py-4 sm:px-6">
      <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#762d40]/40 text-center text-[#e7a0ad] border border-[#c56c7d]/30">
        <span className="text-[9px] font-semibold uppercase leading-none">
          {format(parseISO(shoot.event_date), "MMM")}
        </span>
        <span className="font-serif text-lg leading-none">
          {format(parseISO(shoot.event_date), "d")}
        </span>
      </div>
      <div className="min-w-[155px] flex-1">
        <p className="text-sm font-medium text-[#f7f0ee]">{shoot.couple_name}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#82767d]">
          <span>{shoot.event_type}</span>
          {staffingMetrics ? (
            <>
              <span>·</span>
              <span className="font-medium text-[#f7f0ee]">
                {staffingMetrics.assignedCrew}/{shoot.planned_team_size} crew
              </span>
              {staffingMetrics.additionalCrewRequired > 0 && (
                <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  Needs {staffingMetrics.additionalCrewRequired} more
                </span>
              )}
              {staffingMetrics.remainingCapacity === 0 && (
                <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                  Max capacity (20)
                </span>
              )}
            </>
          ) : assignedCount !== undefined ? (
            <span>
              {" "}
              · {assignedCount}/{shoot.planned_team_size} assigned
            </span>
          ) : null}
        </div>
      </div>
      <div className="hidden min-w-[150px] items-center gap-2 text-xs text-[#b8adb2] md:flex">
        <MapPin className="size-3.5 shrink-0 text-[#a19e93]" aria-hidden="true" />
        <span className="truncate">{shoot.venue || shoot.location}</span>
      </div>
      <div className="flex items-center gap-2 text-xs text-[#b8adb2]">
        <Clock3 className="size-3.5 text-[#a19e93]" aria-hidden="true" />
        {formatTime(shoot.start_time)}
      </div>
      <StatusBadge status={getEffectiveShootStatus(shoot)} />
      {(onAssign || onEdit || onDelete) && (
        <div className="flex items-center gap-1 sm:ml-auto">
          {onAssign && (
            <Button
              variant="outline"
              size="sm"
              className="studio-glow-button h-8 gap-1 border-[#30282e] bg-[#1b181d] text-xs text-[#e7a0ad] hover:bg-[#252026]"
              onClick={onAssign}
            >
              <Users className="size-3.5" /> Assign
            </Button>
          )}
          {onEdit && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs border-[#30282e] bg-[#1b181d] text-[#e7a0ad] hover:bg-[#252026]"
              onClick={onEdit}
              aria-label={`Edit ${shoot.couple_name}`}
            >
              <Pencil className="size-3.5" />
            </Button>
          )}
          {onDelete && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs border-red-500/30 bg-[#1b181d] text-rose-400 hover:bg-red-500/10"
              onClick={onDelete}
              aria-label={`Delete ${shoot.couple_name}`}
            >
              <Trash2 className="size-3.5" />
            </Button>
          )}
        </div>
      )}
      {assignedMembers.length > 0 && (
        <div className="mt-1 flex w-full flex-wrap items-center gap-1.5 border-t border-[#30282e] pt-2 text-xs">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#82767d]">
            Crew ({assignedMembers.length}):
          </span>
          {assignedMembers.map((m) => (
            <span
              key={m.id + m.type}
              className="inline-flex items-center gap-1 rounded-md border border-[#30282e] bg-[#1b181d] px-2 py-0.5 text-[11px] text-[#b8adb2]"
            >
              <span className="font-medium">{m.name}</span>
              <span className="text-[#82767d]">({m.role})</span>
              {m.type === "post_production" && (
                <span className="rounded bg-[#30282e] px-1 text-[9px] text-[#d9b98c]">Post</span>
              )}
            </span>
          ))}
        </div>
      )}
    </article>
  );
}

function StatusBadge({ status }: { status: string }) {
  const palette: Record<string, string> = {
    Upcoming: "bg-[#762d40]/30 text-[#e7a0ad] border border-[#c56c7d]/30",
    "In Progress": "bg-amber-500/15 text-amber-300 border border-amber-500/25",
    Completed: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25",
    Cancelled: "bg-rose-500/15 text-rose-300 border border-rose-500/25",
  };
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${palette[status] ?? "bg-[#f1f0eb] text-[#b8adb2]"}`}
    >
      {status}
    </span>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.slice(0, 1))
    .join("")
    .toUpperCase();
  return (
    <span
      className="grid size-10 shrink-0 place-items-center rounded-full bg-[#762d40]/40 text-xs font-semibold text-[#e7a0ad] border border-[#c56c7d]/30"
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

function Availability({ available }: { available: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center gap-1.5 text-[10px] ${
        available ? "text-[#71d8aa]" : "text-[#82767d]"
      }`}
    >
      <span className={`size-1.5 rounded-full ${available ? "bg-[#71d8aa]" : "bg-[#82767d]"}`} />
      {available ? "Available" : "Unavailable"}
    </span>
  );
}

function LoadingRows() {
  return (
    <div className="space-y-3 px-5 py-5" aria-label="Loading studio data">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex animate-pulse items-center gap-3">
          <span className="size-10 rounded-xl bg-[#1b181d]" />
          <span className="h-3 w-36 rounded bg-[#1b181d]" />
          <span className="ml-auto h-3 w-20 rounded bg-[#1b181d]" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="px-5 py-10 text-center sm:py-12">
      <p className="font-serif text-lg text-[#f7f0ee]">{title}</p>
      <p className="mt-2 text-xs text-[#b8adb2]">{detail}</p>
    </div>
  );
}

function formatTime(time: string) {
  const [hours = "0", minutes = "00"] = time.split(":");
  return format(new Date(2000, 0, 1, Number(hours), Number(minutes)), "h:mm a");
}

function timeInMinutes(time: string) {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
