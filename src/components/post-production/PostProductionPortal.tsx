import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Film,
  Flame,
  FolderKanban,
  LayoutDashboard,
  ListTodo,
  LoaderCircle,
  Lock,
  PackageCheck,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Unlock,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getKolkataDateString } from "@/lib/shootStatus";
import {
  buildPostProductionProjects,
  calculateDefaultDeadline,
  compareDeliverablesByPriority,
  computeDeliverableStatusCounts,
  DEFAULT_POST_PRODUCTION_SETTINGS,
  getDaysRemaining,
  getDeliverablePriorityInfo,
  normalizeDeliverableStatus,
  type PostProductionAssignment,
  type PostProductionDeliverable,
  type PostProductionEventMeta,
  type PostProductionSettings,
  type Shoot,
  type TeamMember,
} from "@/lib/postProduction";
import {
  createRevisionEntry,
  loadAndSyncPostProduction,
  saveDeliverable,
  saveDeliverableAssignments,
  saveEventMeta,
  savePostProductionSettings,
} from "@/lib/postProductionService";
import {
  DaysRemainingLabel,
  DeliverableDetailModal,
  PriorityBadge,
  StatusBadge,
} from "@/components/post-production/PostProductionShared";

export type PostProductionTab =
  | "overview"
  | "projects"
  | "my-tasks"
  | "calendar"
  | "team"
  | "approvals"
  | "deliveries"
  | "analytics"
  | "settings";

export interface PostProductionPortalProps {
  shoots: Shoot[];
  team: TeamMember[];
  isAdmin: boolean;
  currentUserId: string | null;
  currentUserEmail: string | null;
  profileName: string;
  loadingStudioData: boolean;
  externalQuery?: string;
}

const PORTAL_TABS: {
  id: PostProductionTab;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, adminOnly: true },
  { id: "projects", label: "All Projects", icon: FolderKanban, adminOnly: true },
  { id: "my-tasks", label: "My Tasks", icon: ListTodo },
  { id: "calendar", label: "Production Calendar", icon: CalendarDays },
  { id: "team", label: "Team & Workload", icon: Users, adminOnly: true },
  { id: "approvals", label: "Review & Approvals", icon: ShieldCheck, adminOnly: true },
  { id: "deliveries", label: "Deliveries", icon: PackageCheck, adminOnly: true },
  { id: "analytics", label: "Analytics & Reports", icon: BarChart3, adminOnly: true },
  { id: "settings", label: "Settings", icon: Settings, adminOnly: true },
];

export function PostProductionPortal({
  shoots,
  team,
  isAdmin,
  currentUserId,
  currentUserEmail,
  profileName,
  loadingStudioData,
  externalQuery = "",
}: PostProductionPortalProps) {
  const [activeTab, setActiveTab] = useState<PostProductionTab>(isAdmin ? "overview" : "my-tasks");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [usingLocalFallback, setUsingLocalFallback] = useState(false);

  const [settings, setSettings] = useState<PostProductionSettings>(DEFAULT_POST_PRODUCTION_SETTINGS);
  const [eventMetas, setEventMetas] = useState<PostProductionEventMeta[]>([]);
  const [deliverables, setDeliverables] = useState<PostProductionDeliverable[]>([]);
  const [assignments, setAssignments] = useState<PostProductionAssignment[]>([]);

  const [searchQuery, setSearchQuery] = useState(externalQuery);
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [taskStatusFilter, setTaskStatusFilter] = useState<string>("all");
  const [expandedProjectIds, setExpandedProjectIds] = useState<Record<string, boolean>>({});
  const [selectedDeliverable, setSelectedDeliverable] = useState<PostProductionDeliverable | null>(
    null,
  );
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());

  // Custom deliverable inline form state per shoot
  const [addingCustomForShootId, setAddingCustomForShootId] = useState<string | null>(null);
  const [customDeliverableTitle, setCustomDeliverableTitle] = useState("");

  // Review feedback state
  const [reviewFeedbackById, setReviewFeedbackById] = useState<Record<string, string>>({});

  // Settings local draft
  const [newDefaultDeliverableTitle, setNewDefaultDeliverableTitle] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setSearchQuery(externalQuery);
  }, [externalQuery]);

  useEffect(() => {
    if (!isAdmin && activeTab !== "my-tasks" && activeTab !== "calendar") {
      setActiveTab("my-tasks");
    }
  }, [isAdmin, activeTab]);

  const currentMember = useMemo(() => {
    const emailLower = (currentUserEmail ?? "").toLowerCase();
    return (
      team.find((m) => m.user_id && currentUserId && m.user_id === currentUserId) ||
      team.find((m) => m.email && emailLower && m.email.toLowerCase() === emailLower) ||
      null
    );
  }, [team, currentUserId, currentUserEmail]);

  const syncData = useCallback(async () => {
    if (loadingStudioData) return;
    setLoading(true);
    setError("");
    try {
      const state = await loadAndSyncPostProduction({
        shoots,
        isAdmin,
        currentMemberId: currentMember?.id ?? null,
      });
      setSettings(state.settings);
      setEventMetas(state.events);
      setDeliverables(state.deliverables);
      setAssignments(state.assignments);
      setUsingLocalFallback(state.usingLocalFallback);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load post-production data.");
    } finally {
      setLoading(false);
    }
  }, [shoots, isAdmin, currentMember?.id, loadingStudioData]);

  useEffect(() => {
    void syncData();
  }, [syncData]);

  const todayStr = getKolkataDateString();

  const projects = useMemo(
    () =>
      buildPostProductionProjects({
        shoots,
        eventMetaList: eventMetas,
        deliverables,
        settings,
      }),
    [shoots, eventMetas, deliverables, settings],
  );

  const shootById = useMemo(() => new Map(shoots.map((s) => [s.id, s])), [shoots]);
  const memberById = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  const activeDeliverables = useMemo(
    () =>
      deliverables.filter((d) => {
        if (!d.is_enabled) return false;
        const shoot = shootById.get(d.shoot_id);
        return Boolean(shoot);
      }),
    [deliverables, shootById],
  );

  const prioritySortedDeliverables = useMemo(
    () =>
      [...activeDeliverables].sort((a, b) =>
        compareDeliverablesByPriority(a, b, settings.approaching_warning_days, todayStr),
      ),
    [activeDeliverables, settings.approaching_warning_days, todayStr],
  );

  // Overview KPIs (all derived from real data)
  const kpis = useMemo(() => {
    const totalProjects = projects.length;
    const upcomingProjects = projects.filter((p) => p.status === "Upcoming").length;
    const activeProjects = projects.filter(
      (p) => p.status === "Active Production" || p.status === "Overdue",
    ).length;
    const completedProjects = projects.filter((p) => p.status === "Completed").length;

    const statusCounts = computeDeliverableStatusCounts(activeDeliverables);
    const pendingDeliverables = activeDeliverables.filter(
      (d) => normalizeDeliverableStatus(d.status) !== "Delivered",
    );
    const tasksDueThisWeek = pendingDeliverables.filter((d) => {
      const days = getDaysRemaining(d.deadline, todayStr);
      return days !== null && days >= 0 && days <= 7;
    }).length;
    const overdueTasks = pendingDeliverables.filter((d) => {
      const days = getDaysRemaining(d.deadline, todayStr);
      return days !== null && days < 0;
    }).length;
    const awaitingApproval = statusCounts.submittedForReview;

    return {
      totalProjects,
      upcomingProjects,
      activeProjects,
      completedProjects,
      pendingDeliverablesCount: pendingDeliverables.length,
      tasksDueThisWeek,
      overdueTasks,
      awaitingApproval,
      statusCounts,
    };
  }, [projects, activeDeliverables, todayStr]);

  const myTasks = useMemo(() => {
    if (!isAdmin && currentMember) {
      const assignedIds = new Set(
        assignments
          .filter((a) => a.team_member_id === currentMember.id && a.is_active)
          .map((a) => a.deliverable_id),
      );
      return prioritySortedDeliverables.filter(
        (d) => d.owner_member_id === currentMember.id || assignedIds.has(d.id),
      );
    }
    return prioritySortedDeliverables;
  }, [isAdmin, currentMember, assignments, prioritySortedDeliverables]);

  const visibleTabs = useMemo(
    () => PORTAL_TABS.filter((t) => (t.adminOnly ? isAdmin : true)),
    [isAdmin],
  );

  // Handlers
  async function handleSaveDeliverable(
    next: PostProductionDeliverable,
    nextAssignments?: { team_member_id: string; role: string }[],
  ) {
    const saved = await saveDeliverable({
      deliverable: next,
      usingLocalFallback,
      isAdmin,
    });
    setDeliverables((prev) =>
      prev.some((d) => d.id === saved.id)
        ? prev.map((d) => (d.id === saved.id ? saved : d))
        : [...prev, saved],
    );

    if (nextAssignments !== undefined && isAdmin) {
      const updatedAll = await saveDeliverableAssignments({
        deliverableId: saved.id,
        members: nextAssignments,
        assignedBy: currentUserId,
        usingLocalFallback,
      });
      setAssignments(updatedAll);
    }
  }

  async function handleToggleDeliverableEnabled(deliv: PostProductionDeliverable) {
    if (!isAdmin) return;
    await handleSaveDeliverable({ ...deliv, is_enabled: !deliv.is_enabled });
  }

  async function handleAddCustomDeliverable(shoot: Shoot, eventDeadline: string | null) {
    if (!isAdmin) return;
    const title = customDeliverableTitle.trim();
    if (!title) return;

    const key = `custom_${title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")}_${Date.now().toString().slice(-4)}`;

    const nowIso = new Date().toISOString();
    const newDeliv: PostProductionDeliverable = {
      id: `pp_deliv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      shoot_id: shoot.id,
      deliverable_key: key,
      title,
      category: "Custom Work",
      is_enabled: true,
      is_custom: true,
      status: "Assigned",
      progress: 0,
      owner_member_id: null,
      start_date: shoot.event_date,
      deadline: eventDeadline || calculateDefaultDeadline(shoot.event_date, settings.default_deadline_months),
      deadline_locked: false,
      is_urgent: false,
      delivery_link: null,
      notes: null,
      submitted_at: null,
      submitted_by: null,
      approved_at: null,
      approved_by: null,
      delivered_at: null,
      revision_history: [
        createRevisionEntry({
          actorName: profileName || "Studio Manager",
          actorRole: "admin",
          action: `Added custom deliverable "${title}"`,
          toStatus: "Assigned",
        }),
      ],
      created_at: nowIso,
      updated_at: nowIso,
    };

    await handleSaveDeliverable(newDeliv);
    setCustomDeliverableTitle("");
    setAddingCustomForShootId(null);
  }

  async function handleUpdateEventDeadline(
    shoot: Shoot,
    currentMeta: PostProductionEventMeta | null,
    nextDeadline: string,
    lock: boolean,
  ) {
    if (!isAdmin) return;
    const nowIso = new Date().toISOString();
    const baseMeta: PostProductionEventMeta = currentMeta ?? {
      id: `pp_ev_${shoot.id}`,
      shoot_id: shoot.id,
      custom_deadline: nextDeadline,
      deadline_locked: lock,
      last_synced_event_date: shoot.event_date,
      is_urgent: false,
      notes: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const saved = await saveEventMeta({
      meta: {
        ...baseMeta,
        custom_deadline: nextDeadline,
        deadline_locked: lock,
        last_synced_event_date: shoot.event_date,
      },
      usingLocalFallback,
    });
    setEventMetas((prev) =>
      prev.some((m) => m.shoot_id === saved.shoot_id)
        ? prev.map((m) => (m.shoot_id === saved.shoot_id ? saved : m))
        : [...prev, saved],
    );

    // Sync unlocked deliverables for this shoot
    const toUpdate = deliverables.filter(
      (d) => d.shoot_id === shoot.id && !d.deadline_locked && d.status !== "Delivered",
    );
    for (const d of toUpdate) {
      await handleSaveDeliverable({ ...d, deadline: nextDeadline });
    }
  }

  async function handleQuickReviewAction(
    deliv: PostProductionDeliverable,
    action: "Approved" | "Changes Requested" | "Delivered",
  ) {
    if (!isAdmin) return;
    const note = (reviewFeedbackById[deliv.id] || "").trim();
    if (action === "Changes Requested" && !note) {
      setError("Please enter feedback before requesting changes.");
      return;
    }
    setError("");
    const nowIso = new Date().toISOString();
    const entry = createRevisionEntry({
      actorName: profileName || "Studio Manager",
      actorRole: "admin",
      action:
        action === "Approved"
          ? "Approved deliverable"
          : action === "Delivered"
            ? "Marked as Delivered"
            : "Requested changes",
      fromStatus: deliv.status,
      toStatus: action,
      note: note || undefined,
    });

    await handleSaveDeliverable({
      ...deliv,
      status: action,
      progress: action === "Delivered" ? 100 : deliv.progress,
      approved_at: action === "Approved" ? nowIso : deliv.approved_at,
      approved_by: action === "Approved" ? currentUserId : deliv.approved_by,
      delivered_at: action === "Delivered" ? nowIso : deliv.delivered_at,
      revision_history: [entry, ...(deliv.revision_history || [])],
    });
    setReviewFeedbackById((prev) => ({ ...prev, [deliv.id]: "" }));
  }

  async function handleSaveSettings(nextSettings: PostProductionSettings) {
    setSavingSettings(true);
    try {
      const saved = await savePostProductionSettings({
        settings: nextSettings,
        updatedBy: currentUserId,
        usingLocalFallback,
      });
      setSettings(saved);
    } finally {
      setSavingSettings(false);
    }
  }

  function getAssignedMembersForDeliverable(deliv: PostProductionDeliverable) {
    const active = assignments.filter((a) => a.deliverable_id === deliv.id && a.is_active);
    return active.map((a) => ({
      assignment: a,
      member: memberById.get(a.team_member_id) ?? null,
    }));
  }

  if (loading || loadingStudioData) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-[#30282e] bg-[#151317] p-8">
        <div className="flex items-center gap-3 text-sm text-[#b8adb2]">
          <LoaderCircle className="size-5 animate-spin text-[#e7a0ad]" />
          <span>Synchronizing Post-Production projects & deliverables...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Studio Command Banner (Admin) */}
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#30282e] bg-gradient-to-r from-[#1b1216] via-[#151317] to-[#100d10] px-5 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#d9b98c]">
              Post-Production Studio Command
            </p>
            <p className="mt-1 text-xs text-[#b8adb2]">
              {kpis.activeProjects} active project(s) · {kpis.pendingDeliverablesCount} pending
              deliverable(s)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {kpis.overdueTasks > 0 && (
              <button
                type="button"
                onClick={() => {
                  setProjectFilter("Overdue");
                  setActiveTab("projects");
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1 font-medium text-rose-200 hover:bg-rose-500/25"
              >
                <AlertTriangle className="size-3.5" />
                {kpis.overdueTasks} Overdue
              </button>
            )}
            {kpis.awaitingApproval > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("approvals")}
                className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 font-medium text-sky-200 hover:bg-sky-500/25"
              >
                <ShieldCheck className="size-3.5" />
                {kpis.awaitingApproval} Awaiting Review
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-medium text-emerald-300">
              <CheckCircle2 className="size-3.5" />
              {kpis.completedProjects} Completed
            </span>
          </div>
        </div>
      )}

      {/* Portal Sub-Navigation */}
      <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-2">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Post-Production navigation">
          {visibleTabs.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            const badge =
              id === "approvals"
                ? kpis.awaitingApproval
                : id === "overview"
                  ? kpis.overdueTasks
                  : 0;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#762d40]/50 text-[#e7a0ad] border border-[#c56c7d]/40"
                    : "text-[#b8adb2] hover:bg-[#1b181d] hover:text-[#f7f0ee]"
                }`}
              >
                <Icon className="size-3.5 shrink-0" />
                <span>{label}</span>
                {badge > 0 && (
                  <span className="rounded-full bg-[#c56c7d]/30 px-1.5 py-0.5 text-[10px] font-semibold text-[#f7f0ee]">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 1. OVERVIEW */}
      {activeTab === "overview" && isAdmin && (
        <div className="space-y-6">
          {/* Deliverable Workflow Status Cards (Real DB counts + interactive hover glow) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                Deliverable Workflow Status ({kpis.statusCounts.total} Total)
              </p>
              <span className="text-[11px] text-[#82767d]">Click any card to inspect tasks</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: "Assigned",
                  value: kpis.statusCounts.assigned,
                  sub: "Queued / Not started",
                  filterKey: "Assigned",
                  borderHover: "hover:border-[#e7a0ad]/60 hover:shadow-[0_0_24px_rgba(231,160,173,0.16)]",
                  accent: "text-[#e7a0ad]",
                  dot: "bg-[#e7a0ad]",
                },
                {
                  label: "In Progress",
                  value: kpis.statusCounts.inProgress,
                  sub: "Currently in editing",
                  filterKey: "In Progress",
                  borderHover: "hover:border-amber-400/60 hover:shadow-[0_0_24px_rgba(245,158,11,0.18)]",
                  accent: "text-amber-300",
                  dot: "bg-amber-400",
                },
                {
                  label: "Pending / Review",
                  value:
                    kpis.statusCounts.submittedForReview +
                    kpis.statusCounts.changesRequested +
                    kpis.statusCounts.onHold +
                    kpis.statusCounts.blocked,
                  sub: `${kpis.statusCounts.submittedForReview} In Review · ${kpis.statusCounts.onHold + kpis.statusCounts.blocked + kpis.statusCounts.changesRequested} Hold/Changes`,
                  filterKey: "Submitted for Review",
                  borderHover: "hover:border-sky-400/60 hover:shadow-[0_0_24px_rgba(56,189,248,0.18)]",
                  accent: "text-sky-300",
                  dot: "bg-sky-400",
                },
                {
                  label: "Completed",
                  value: kpis.statusCounts.completed,
                  sub: `${kpis.statusCounts.delivered} Delivered · ${kpis.statusCounts.approved} Approved`,
                  filterKey: "Completed",
                  borderHover: "hover:border-emerald-400/60 hover:shadow-[0_0_24px_rgba(52,211,153,0.18)]",
                  accent: "text-emerald-300",
                  dot: "bg-emerald-400",
                },
              ].map((card) => (
                <button
                  key={card.label}
                  type="button"
                  onClick={() => {
                    setTaskStatusFilter(card.filterKey);
                    setActiveTab("my-tasks");
                  }}
                  className={`group rounded-2xl border border-[#30282e] bg-gradient-to-br from-[#19151a] to-[#131115] p-4 text-left transition-all duration-300 hover:-translate-y-0.5 hover:bg-[#1d181f] ${card.borderHover}`}
                >
                  <div className="flex items-center justify-between">
                    <p className={`text-[10px] font-semibold uppercase tracking-[0.18em] ${card.accent}`}>
                      {card.label}
                    </p>
                    <span className={`size-2 rounded-full ${card.dot} transition-transform duration-300 group-hover:scale-125`} />
                  </div>
                  <p className="mt-2 font-serif text-3xl text-[#f7f0ee]">{card.value}</p>
                  <p className="mt-1 text-xs text-[#82767d] group-hover:text-[#b8adb2] transition-colors">
                    {card.sub}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Project & Deadline KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Total Projects", value: kpis.totalProjects, sub: "Synced from All Shoots", targetTab: "projects" as PostProductionTab },
              { label: "Upcoming Projects", value: kpis.upcomingProjects, sub: "Awaiting shoot date", targetTab: "projects" as PostProductionTab },
              { label: "Active Production", value: kpis.activeProjects, sub: "Completed events in edit", targetTab: "projects" as PostProductionTab },
              { label: "Overdue Tasks", value: kpis.overdueTasks, sub: `${kpis.tasksDueThisWeek} due this week`, danger: kpis.overdueTasks > 0, targetTab: "my-tasks" as PostProductionTab },
            ].map((card) => (
              <button
                key={card.label}
                type="button"
                onClick={() => setActiveTab(card.targetTab)}
                className={`group rounded-2xl border p-4 text-left transition-all duration-300 hover:-translate-y-0.5 ${
                  card.danger
                    ? "border-rose-500/40 bg-rose-500/10 hover:border-rose-400/70 hover:shadow-[0_0_24px_rgba(244,63,94,0.2)]"
                    : "border-[#30282e] bg-[#151317] hover:border-[#c56c7d]/50 hover:bg-[#1a161c] hover:shadow-[0_0_22px_rgba(197,108,125,0.14)]"
                }`}
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
                  {card.label}
                </p>
                <p className="mt-2 font-serif text-3xl text-[#f7f0ee]">{card.value}</p>
                <p className="mt-1 text-xs text-[#82767d] group-hover:text-[#b8adb2] transition-colors">
                  {card.sub}
                </p>
              </button>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Today's Priority Queue */}
            <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
                    Automatic Priority Queue
                  </p>
                  <h3 className="mt-0.5 font-serif text-lg text-[#f7f0ee]">
                    Today's Priority Tasks
                  </h3>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveTab("projects")}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#e7a0ad]"
                >
                  View All
                </Button>
              </div>

              <div className="space-y-2.5">
                {prioritySortedDeliverables
                  .filter((d) => d.status !== "Delivered")
                  .slice(0, 6)
                  .map((deliv) => {
                    const shoot = shootById.get(deliv.shoot_id);
                    if (!shoot) return null;
                    const pInfo = getDeliverablePriorityInfo(
                      deliv,
                      settings.approaching_warning_days,
                      todayStr,
                    );
                    const owner = deliv.owner_member_id
                      ? memberById.get(deliv.owner_member_id)
                      : null;
                    return (
                      <button
                        key={deliv.id}
                        type="button"
                        onClick={() => setSelectedDeliverable(deliv)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#30282e] bg-[#1b181d] px-3.5 py-3 text-left transition-colors hover:border-[#c56c7d]/40 hover:bg-[#242026]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium text-[#f7f0ee]">
                              {deliv.title}
                            </span>
                            <PriorityBadge level={pInfo.level} isUrgent={deliv.is_urgent} />
                          </div>
                          <p className="mt-1 truncate text-xs text-[#b8adb2]">
                            {shoot.couple_name} · {shoot.event_type}
                            {owner ? ` · Owner: ${owner.full_name}` : " · Unassigned"}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <StatusBadge status={deliv.status} />
                          <div className="mt-1">
                            <DaysRemainingLabel daysRemaining={pInfo.daysRemaining} />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                {prioritySortedDeliverables.filter((d) => d.status !== "Delivered").length === 0 && (
                  <p className="py-6 text-center text-xs text-[#82767d]">
                    No pending deliverables across completed events yet.
                  </p>
                )}
              </div>
            </div>

            {/* Upcoming Deadlines & Recently Completed */}
            <div className="space-y-6">
              <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
                  Schedule Watch
                </p>
                <h3 className="mt-0.5 font-serif text-lg text-[#f7f0ee]">Upcoming Deadlines</h3>
                <div className="mt-3 space-y-2">
                  {activeDeliverables
                    .filter((d) => d.status !== "Delivered" && d.deadline)
                    .sort((a, b) => (a.deadline || "").localeCompare(b.deadline || ""))
                    .slice(0, 4)
                    .map((d) => {
                      const shoot = shootById.get(d.shoot_id);
                      const days = getDaysRemaining(d.deadline, todayStr);
                      return (
                        <div
                          key={d.id}
                          className="flex items-center justify-between rounded-xl border border-[#30282e] bg-[#100d10] px-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[#f7f0ee]">
                              {shoot?.couple_name} — {d.title}
                            </p>
                            <p className="text-[#82767d]">Due {d.deadline}</p>
                          </div>
                          <DaysRemainingLabel daysRemaining={days} />
                        </div>
                      );
                    })}
                  {activeDeliverables.filter((d) => d.status !== "Delivered" && d.deadline).length ===
                    0 && (
                    <p className="py-4 text-center text-xs text-[#82767d]">
                      No upcoming production deadlines.
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
                  Completed Work
                </p>
                <h3 className="mt-0.5 font-serif text-lg text-[#f7f0ee]">
                  Recently Completed Deliveries
                </h3>
                <div className="mt-3 space-y-2">
                  {activeDeliverables
                    .filter((d) => d.status === "Delivered")
                    .sort((a, b) => (b.delivered_at || b.updated_at).localeCompare(a.delivered_at || a.updated_at))
                    .slice(0, 4)
                    .map((d) => {
                      const shoot = shootById.get(d.shoot_id);
                      return (
                        <div
                          key={d.id}
                          className="flex items-center justify-between rounded-xl border border-[#30282e] bg-[#100d10] px-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[#f7f0ee]">
                              {shoot?.couple_name} — {d.title}
                            </p>
                            <p className="text-[#82767d]">
                              Delivered {(d.delivered_at || d.updated_at).slice(0, 10)}
                            </p>
                          </div>
                          <StatusBadge status={d.status} />
                        </div>
                      );
                    })}
                  {activeDeliverables.filter((d) => d.status === "Delivered").length === 0 && (
                    <p className="py-4 text-center text-xs text-[#82767d]">
                      No completed deliveries recorded yet.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. ALL PROJECTS */}
      {activeTab === "projects" && isAdmin && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search project, couple, or event..."
                className="border-[#30282e] bg-[#0b0a0c] pl-9 text-sm text-[#f7f0ee]"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["all", "Active Production", "Overdue", "Upcoming", "Completed"].map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setProjectFilter(statusKey)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    projectFilter === statusKey
                      ? "bg-[#c56c7d] text-[#0b0a0c]"
                      : "border border-[#30282e] bg-[#1b181d] text-[#b8adb2] hover:text-[#f7f0ee]"
                  }`}
                >
                  {statusKey === "all" ? "All Projects" : statusKey}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {projects
              .filter((p) => {
                if (projectFilter !== "all" && p.status !== projectFilter) return false;
                if (searchQuery.trim()) {
                  const q = searchQuery.toLowerCase();
                  const matchesName = p.name.toLowerCase().includes(q);
                  const matchesEvent = p.events.some((e) =>
                    `${e.shoot.event_type} ${e.shoot.location} ${e.shoot.venue || ""}`
                      .toLowerCase()
                      .includes(q),
                  );
                  return matchesName || matchesEvent;
                }
                return true;
              })
              .map((project) => {
                const isExpanded = Boolean(expandedProjectIds[project.id]);
                return (
                  <div
                    key={project.id}
                    className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedProjectIds((prev) => ({
                          ...prev,
                          [project.id]: !prev[project.id],
                        }))
                      }
                      className="flex w-full flex-wrap items-center justify-between gap-4 p-5 text-left transition-colors hover:bg-[#1b181d]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-serif text-xl text-[#f7f0ee]">{project.name}</h3>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                              project.status === "Completed"
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                : project.status === "Overdue"
                                  ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                                  : project.status === "Upcoming"
                                    ? "border-[#30282e] bg-[#100d10] text-[#b8adb2]"
                                    : "border-[#d9b98c]/40 bg-[#d9b98c]/10 text-[#d9b98c]"
                            }`}
                          >
                            {project.status}
                          </span>
                          {project.isUrgent && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#762d40]/60 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#e7a0ad]">
                              <Flame className="size-3" /> Urgent
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#82767d]">
                          {project.events.length} event(s) · {project.activeEventsCount} active in
                          production · {project.upcomingEventsCount} upcoming
                          {project.nearestDeadline ? ` · Nearest deadline: ${project.nearestDeadline}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-5">
                        <div className="w-28 text-right">
                          <p className="text-[10px] uppercase tracking-wider text-[#82767d]">
                            Active Production
                          </p>
                          <p className="text-sm font-semibold text-[#e7a0ad]">
                            {project.productionProgressPct}% ({project.deliveredCount}/
                            {project.totalEnabledDeliverables})
                          </p>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#0b0a0c]">
                            <div
                              className="h-full bg-[#c56c7d]"
                              style={{ width: `${project.productionProgressPct}%` }}
                            />
                          </div>
                        </div>
                        <div className="w-24 text-right">
                          <p className="text-[10px] uppercase tracking-wider text-[#82767d]">
                            Overall Project
                          </p>
                          <p className="text-sm font-semibold text-[#f7f0ee]">
                            {project.overallProgressPct}%
                          </p>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#0b0a0c]">
                            <div
                              className="h-full bg-[#d9b98c]"
                              style={{ width: `${project.overallProgressPct}%` }}
                            />
                          </div>
                        </div>
                        <ChevronDown
                          className={`size-5 text-[#b8adb2] transition-transform ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="space-y-4 border-t border-[#30282e] bg-[#100d10] p-5">
                        {project.events.map((ev) => (
                          <div
                            key={ev.shoot.id}
                            className="rounded-xl border border-[#30282e] bg-[#151317] p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#30282e] pb-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-serif text-base text-[#f7f0ee]">
                                    {ev.shoot.event_type}
                                  </span>
                                  <span className="text-xs text-[#82767d]">
                                    {ev.shoot.event_date} · {ev.shoot.venue || ev.shoot.location}
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                      ev.productionActive
                                        ? "bg-[#762d40]/40 text-[#e7a0ad]"
                                        : "bg-[#1b181d] text-[#82767d]"
                                    }`}
                                  >
                                    {ev.eventProductionStatus}
                                  </span>
                                </div>
                                {ev.productionActive ? (
                                  <p className="mt-1 text-xs text-[#b8adb2]">
                                    Event Completion: {ev.completionPct}% ({ev.deliveredCount}/
                                    {ev.enabledDeliverables.length} deliverables)
                                  </p>
                                ) : (
                                  <p className="mt-1 text-xs text-[#82767d]">
                                    Production tasks activate automatically once this event is completed.
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <div className="flex items-center gap-1.5 rounded-lg border border-[#30282e] bg-[#0b0a0c] px-2.5 py-1">
                                  <Clock className="size-3.5 text-[#d9b98c]" />
                                  <span className="text-[11px] text-[#82767d]">Deadline:</span>
                                  <input
                                    type="date"
                                    value={ev.deadline || ""}
                                    onChange={(e) =>
                                      handleUpdateEventDeadline(
                                        ev.shoot,
                                        ev.eventMeta,
                                        e.target.value,
                                        true,
                                      )
                                    }
                                    className="bg-transparent text-xs text-[#f7f0ee] focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateEventDeadline(
                                        ev.shoot,
                                        ev.eventMeta,
                                        ev.deadline ||
                                          calculateDefaultDeadline(
                                            ev.shoot.event_date,
                                            settings.default_deadline_months,
                                          ) ||
                                          "",
                                        !ev.deadlineLocked,
                                      )
                                    }
                                    title={
                                      ev.deadlineLocked
                                        ? "Deadline locked (click to auto-sync)"
                                        : "Auto-synced (click to lock)"
                                    }
                                    className="text-[#b8adb2] hover:text-[#e7a0ad]"
                                  >
                                    {ev.deadlineLocked ? (
                                      <Lock className="size-3.5 text-[#e7a0ad]" />
                                    ) : (
                                      <Unlock className="size-3.5" />
                                    )}
                                  </button>
                                </div>
                                {ev.productionActive && (
                                  <DaysRemainingLabel
                                    daysRemaining={ev.daysRemaining}
                                    isDelivered={ev.eventProductionStatus === "Completed"}
                                  />
                                )}
                              </div>
                            </div>

                            {ev.productionActive && (
                              <div className="mt-3 space-y-2">
                                <div className="grid gap-2 md:grid-cols-2">
                                  {ev.deliverables.map((deliv) => {
                                    const pInfo = getDeliverablePriorityInfo(
                                      deliv,
                                      settings.approaching_warning_days,
                                      todayStr,
                                    );
                                    const assigned = getAssignedMembersForDeliverable(deliv);
                                    return (
                                      <div
                                        key={deliv.id}
                                        className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
                                          deliv.is_enabled
                                            ? "border-[#30282e] bg-[#1b181d]"
                                            : "border-[#30282e]/40 bg-[#100d10] opacity-60"
                                        }`}
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-2">
                                            <input
                                              type="checkbox"
                                              checked={deliv.is_enabled}
                                              onChange={() => handleToggleDeliverableEnabled(deliv)}
                                              aria-label={`Enable ${deliv.title}`}
                                              className="accent-[#c56c7d]"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => setSelectedDeliverable(deliv)}
                                              className="truncate text-left text-sm font-medium text-[#f7f0ee] hover:text-[#e7a0ad]"
                                            >
                                              {deliv.title}
                                            </button>
                                          </div>
                                          {deliv.is_enabled && (
                                            <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-5">
                                              <StatusBadge status={deliv.status} />
                                              <PriorityBadge
                                                level={pInfo.level}
                                                isUrgent={deliv.is_urgent}
                                              />
                                              <span className="text-[11px] text-[#82767d]">
                                                {deliv.progress}%
                                              </span>
                                              {assigned.length > 0 && (
                                                <span className="text-[11px] text-[#b8adb2]">
                                                  · {assigned.length} assigned
                                                </span>
                                              )}
                                            </div>
                                          )}
                                        </div>

                                        {deliv.is_enabled && (
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => setSelectedDeliverable(deliv)}
                                            className="shrink-0 border-[#30282e] bg-[#151317] text-xs text-[#e7a0ad]"
                                          >
                                            Manage
                                          </Button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>

                                {addingCustomForShootId === ev.shoot.id ? (
                                  <div className="flex items-center gap-2 pt-1">
                                    <Input
                                      value={customDeliverableTitle}
                                      onChange={(e) => setCustomDeliverableTitle(e.target.value)}
                                      placeholder="Custom deliverable name (e.g., Drone Highlights)"
                                      className="h-8 border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                                    />
                                    <Button
                                      size="sm"
                                      onClick={() => handleAddCustomDeliverable(ev.shoot, ev.deadline)}
                                      className="h-8 bg-[#c56c7d] text-xs text-[#0b0a0c]"
                                    >
                                      Add
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setAddingCustomForShootId(null)}
                                      className="h-8 border-[#30282e] text-xs text-[#b8adb2]"
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setAddingCustomForShootId(ev.shoot.id)}
                                    className="inline-flex items-center gap-1.5 pt-1 text-xs text-[#e7a0ad] hover:underline"
                                  >
                                    <Plus className="size-3.5" />
                                    Add Custom Deliverable
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

            {projects.length === 0 && (
              <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-sm text-[#82767d]">
                No shoots found in All Shoots yet. Create a shoot in All Shoots to track it here.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. MY TASKS */}
      {activeTab === "my-tasks" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
                {isAdmin ? "Studio Task Queue" : "Assigned To You"}
              </p>
              <h3 className="font-serif text-xl text-[#f7f0ee]">
                {isAdmin ? "All Active Production Tasks" : "My Post-Production Tasks"}
              </h3>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter tasks..."
                className="border-[#30282e] bg-[#0b0a0c] pl-9 text-xs text-[#f7f0ee]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {["all", "Assigned", "In Progress", "Submitted for Review", "Completed", "On Hold", "Blocked"].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setTaskStatusFilter(st)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  taskStatusFilter === st
                    ? "bg-[#c56c7d] !text-[#0b0a0c]"
                    : "border border-[#30282e] bg-[#151317] text-[#b8adb2] hover:text-[#f7f0ee]"
                }`}
              >
                {st === "all" ? "All Statuses" : st}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {myTasks
              .filter((t) => {
                const norm = normalizeDeliverableStatus(t.status);
                if (taskStatusFilter !== "all") {
                  if (taskStatusFilter === "Completed") {
                    if (norm !== "Approved" && norm !== "Delivered") return false;
                  } else if (norm !== taskStatusFilter) {
                    return false;
                  }
                }
                if (!searchQuery.trim()) return true;
                const shoot = shootById.get(t.shoot_id);
                const text = `${t.title} ${shoot?.couple_name || ""} ${shoot?.event_type || ""} ${norm}`.toLowerCase();
                return text.includes(searchQuery.toLowerCase());
              })
              .map((deliv) => {
                const shoot = shootById.get(deliv.shoot_id);
                if (!shoot) return null;
                const pInfo = getDeliverablePriorityInfo(
                  deliv,
                  settings.approaching_warning_days,
                  todayStr,
                );
                return (
                  <div
                    key={deliv.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#30282e] bg-[#151317] p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[#f7f0ee]">{deliv.title}</span>
                        <StatusBadge status={deliv.status} />
                        <PriorityBadge level={pInfo.level} isUrgent={deliv.is_urgent} />
                      </div>
                      <p className="mt-1 text-xs text-[#b8adb2]">
                        {shoot.couple_name} · {shoot.event_type} · Deadline: {deliv.deadline || "TBA"}
                      </p>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="h-1.5 w-36 overflow-hidden rounded-full bg-[#0b0a0c]">
                          <div
                            className="h-full bg-[#c56c7d]"
                            style={{ width: `${deliv.progress}%` }}
                          />
                        </div>
                        <span className="text-[11px] text-[#82767d]">{deliv.progress}%</span>
                        <DaysRemainingLabel
                          daysRemaining={pInfo.daysRemaining}
                          isDelivered={deliv.status === "Delivered"}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {deliv.delivery_link && (
                        <a
                          href={deliv.delivery_link}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#30282e] bg-[#1b181d] px-2.5 py-1.5 text-xs text-[#e7a0ad]"
                        >
                          <ExternalLink className="size-3.5" />
                          Link
                        </a>
                      )}
                      <Button
                        size="sm"
                        onClick={() => setSelectedDeliverable(deliv)}
                        className="bg-[#c56c7d] text-xs text-[#0b0a0c] hover:bg-[#e7a0ad]"
                      >
                        Update / Submit
                      </Button>
                    </div>
                  </div>
                );
              })}

            {myTasks.length === 0 && (
              <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-sm text-[#82767d]">
                No post-production tasks assigned to you right now.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. PRODUCTION CALENDAR */}
      {activeTab === "calendar" && (
        <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
                Deadlines Schedule
              </p>
              <h3 className="font-serif text-xl text-[#f7f0ee]">
                {format(calendarMonth, "MMMM yyyy")}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCalendarMonth((m) => subMonths(m, 1))}
                className="border-[#30282e] bg-[#1b181d] text-[#f7f0ee]"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCalendarMonth(new Date())}
                className="border-[#30282e] bg-[#1b181d] text-xs text-[#e7a0ad]"
              >
                Today
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCalendarMonth((m) => addMonths(m, 1))}
                className="border-[#30282e] bg-[#1b181d] text-[#f7f0ee]"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-[#30282e] bg-[#30282e]">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div
                key={d}
                className="bg-[#100d10] py-2 text-center text-[10px] font-semibold uppercase tracking-wider text-[#82767d]"
              >
                {d}
              </div>
            ))}
            {(() => {
              const monthStart = startOfMonth(calendarMonth);
              const monthEnd = endOfMonth(monthStart);
              const gridStart = startOfWeek(monthStart);
              const gridEnd = endOfWeek(monthEnd);
              const cells: Date[] = [];
              let cursor = gridStart;
              while (cursor <= gridEnd) {
                cells.push(cursor);
                cursor = new Date(cursor.getTime() + 86400000);
              }
              const sourceList = isAdmin ? activeDeliverables : myTasks;
              return cells.map((day) => {
                const dayStr = format(day, "yyyy-MM-dd");
                const inMonth = isSameMonth(day, monthStart);
                const dayTasks = sourceList.filter((d) => d.deadline === dayStr);
                return (
                  <div
                    key={dayStr}
                    className={`min-h-[92px] bg-[#151317] p-1.5 ${
                      inMonth ? "" : "opacity-40"
                    }`}
                  >
                    <p
                      className={`text-[11px] font-medium ${
                        dayStr === todayStr ? "text-[#e7a0ad]" : "text-[#b8adb2]"
                      }`}
                    >
                      {format(day, "d")}
                    </p>
                    <div className="mt-1 space-y-1">
                      {dayTasks.slice(0, 3).map((t) => {
                        const shoot = shootById.get(t.shoot_id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setSelectedDeliverable(t)}
                            className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] ${
                              t.status === "Delivered"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : dayStr < todayStr
                                  ? "bg-rose-500/20 text-rose-200"
                                  : "bg-[#762d40]/50 text-[#e7a0ad]"
                            }`}
                          >
                            {shoot?.couple_name}: {t.title}
                          </button>
                        );
                      })}
                      {dayTasks.length > 3 && (
                        <span className="block px-1 text-[10px] text-[#82767d]">
                          +{dayTasks.length - 3} more
                        </span>
                      )}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* 5. TEAM & WORKLOAD */}
      {activeTab === "team" && isAdmin && (
        <div className="grid gap-4 md:grid-cols-2">
          {team.map((member) => {
            const memberAssigns = assignments.filter((a) => a.team_member_id === member.id);
            const activeIds = new Set(
              memberAssigns.filter((a) => a.is_active).map((a) => a.deliverable_id),
            );
            const memberTasks = activeDeliverables.filter(
              (d) => d.owner_member_id === member.id || activeIds.has(d.id),
            );
            const pending = memberTasks.filter((d) => d.status !== "Delivered");
            const completed = memberTasks.filter((d) => d.status === "Delivered");
            const overdue = pending.filter(
              (d) => getDeliverablePriorityInfo(d, settings.approaching_warning_days, todayStr).isOverdue,
            );

            return (
              <div
                key={member.id}
                className="rounded-2xl border border-[#30282e] bg-[#151317] p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-lg text-[#f7f0ee]">{member.full_name}</h3>
                    <p className="text-xs text-[#82767d]">{member.role}</p>
                  </div>
                  <div className="flex gap-2 text-xs">
                    <span className="rounded-lg bg-[#1b181d] px-2.5 py-1 text-[#d9b98c]">
                      {pending.length} Active
                    </span>
                    <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-emerald-300">
                      {completed.length} Done
                    </span>
                    {overdue.length > 0 && (
                      <span className="rounded-lg bg-rose-500/20 px-2.5 py-1 text-rose-200">
                        {overdue.length} Overdue
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {pending.slice(0, 4).map((t) => {
                    const shoot = shootById.get(t.shoot_id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedDeliverable(t)}
                        className="flex w-full items-center justify-between rounded-xl border border-[#30282e] bg-[#100d10] px-3 py-2 text-left text-xs hover:border-[#c56c7d]/40"
                      >
                        <span className="truncate text-[#f7f0ee]">
                          {shoot?.couple_name} · {t.title}
                        </span>
                        <StatusBadge status={t.status} />
                      </button>
                    );
                  })}
                  {pending.length === 0 && (
                    <p className="text-xs text-[#82767d]">No active post-production tasks.</p>
                  )}
                </div>

                <p className="mt-3 text-[11px] text-[#82767d]">
                  Assignment history: {memberAssigns.length} total assignment record(s)
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* 6. REVIEW & APPROVALS */}
      {activeTab === "approvals" && isAdmin && (
        <div className="space-y-4">
          {activeDeliverables
            .filter((d) => d.status === "Submitted for Review" || d.status === "Approved")
            .map((deliv) => {
              const shoot = shootById.get(deliv.shoot_id);
              const owner = deliv.owner_member_id ? memberById.get(deliv.owner_member_id) : null;
              return (
                <div
                  key={deliv.id}
                  className="rounded-2xl border border-[#30282e] bg-[#151317] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-lg text-[#f7f0ee]">{deliv.title}</h3>
                        <StatusBadge status={deliv.status} />
                      </div>
                      <p className="mt-1 text-xs text-[#b8adb2]">
                        {shoot?.couple_name} · {shoot?.event_type} · Owner:{" "}
                        {owner?.full_name || "Unassigned"} · Deadline: {deliv.deadline || "TBA"}
                      </p>
                      {deliv.delivery_link && (
                        <a
                          href={deliv.delivery_link}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#e7a0ad] hover:underline"
                        >
                          <ExternalLink className="size-3.5" />
                          Open Submitted File / Google Drive Link
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {deliv.status === "Submitted for Review" && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => handleQuickReviewAction(deliv, "Approved")}
                            className="bg-emerald-600 text-xs text-white hover:bg-emerald-500"
                          >
                            <ShieldCheck className="mr-1.5 size-3.5" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleQuickReviewAction(deliv, "Changes Requested")}
                            className="border-amber-500/40 bg-amber-500/10 text-xs text-amber-200"
                          >
                            <AlertTriangle className="mr-1.5 size-3.5" />
                            Request Changes
                          </Button>
                        </>
                      )}
                      {deliv.status === "Approved" && (
                        <Button
                          size="sm"
                          onClick={() => handleQuickReviewAction(deliv, "Delivered")}
                          className="bg-emerald-600 text-xs text-white hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="mr-1.5 size-3.5" />
                          Mark Delivered
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedDeliverable(deliv)}
                        className="border-[#30282e] bg-[#1b181d] text-xs text-[#b8adb2]"
                      >
                        Details
                      </Button>
                    </div>
                  </div>

                  {deliv.status === "Submitted for Review" && (
                    <div className="mt-3">
                      <Input
                        value={reviewFeedbackById[deliv.id] || ""}
                        onChange={(e) =>
                          setReviewFeedbackById((prev) => ({
                            ...prev,
                            [deliv.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional approval note or required feedback for requested changes..."
                        className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                      />
                    </div>
                  )}
                </div>
              );
            })}

          {activeDeliverables.filter(
            (d) => d.status === "Submitted for Review" || d.status === "Approved",
          ).length === 0 && (
            <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-sm text-[#82767d]">
              No deliverables currently awaiting review or delivery sign-off.
            </div>
          )}
        </div>
      )}

      {/* 7. DELIVERIES */}
      {activeTab === "deliveries" && isAdmin && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5">
            <h3 className="font-serif text-xl text-[#f7f0ee]">Completed Deliveries</h3>
            <div className="mt-4 space-y-2.5">
              {activeDeliverables
                .filter((d) => d.status === "Delivered")
                .map((deliv) => {
                  const shoot = shootById.get(deliv.shoot_id);
                  return (
                    <div
                      key={deliv.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#30282e] bg-[#100d10] px-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-medium text-[#f7f0ee]">
                          {shoot?.couple_name} — {shoot?.event_type} · {deliv.title}
                        </p>
                        <p className="mt-0.5 text-[#82767d]">
                          Delivered {(deliv.delivered_at || deliv.updated_at).slice(0, 10)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {deliv.delivery_link && (
                          <a
                            href={deliv.delivery_link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#30282e] bg-[#1b181d] px-2.5 py-1 text-[#e7a0ad]"
                          >
                            <ExternalLink className="size-3" />
                            Drive Link
                          </a>
                        )}
                        <StatusBadge status={deliv.status} />
                      </div>
                    </div>
                  );
                })}
              {activeDeliverables.filter((d) => d.status === "Delivered").length === 0 && (
                <p className="py-6 text-center text-xs text-[#82767d]">
                  No deliverables have been marked Delivered yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 8. ANALYTICS & REPORTS */}
      {activeTab === "analytics" && isAdmin && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
              Pipeline Health
            </p>
            <h3 className="mt-0.5 font-serif text-lg text-[#f7f0ee]">
              Deliverables by Workflow Status
            </h3>
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    "Assigned",
                    "In Progress",
                    "Submitted for Review",
                    "Approved",
                    "Delivered",
                    "Changes Requested",
                    "Blocked",
                  ].map((st) => ({
                    status: st.replace("Submitted for Review", "In Review"),
                    count: activeDeliverables.filter((d) => normalizeDeliverableStatus(d.status) === st).length,
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#30282e" />
                  <XAxis dataKey="status" stroke="#82767d" fontSize={11} />
                  <YAxis stroke="#82767d" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#151317",
                      borderColor: "#30282e",
                      color: "#f7f0ee",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" fill="#c56c7d" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
              Team Distribution
            </p>
            <h3 className="mt-0.5 font-serif text-lg text-[#f7f0ee]">
              Active Workload per Team Member
            </h3>
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={team.map((m) => {
                    const activeIds = new Set(
                      assignments
                        .filter((a) => a.team_member_id === m.id && a.is_active)
                        .map((a) => a.deliverable_id),
                    );
                    const activeCount = activeDeliverables.filter(
                      (d) =>
                        d.status !== "Delivered" &&
                        (d.owner_member_id === m.id || activeIds.has(d.id)),
                    ).length;
                    return { name: m.full_name.split(" ")[0], active: activeCount };
                  })}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#30282e" />
                  <XAxis dataKey="name" stroke="#82767d" fontSize={11} />
                  <YAxis stroke="#82767d" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#151317",
                      borderColor: "#30282e",
                      color: "#f7f0ee",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="active" fill="#d9b98c" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* 9. SETTINGS */}
      {activeTab === "settings" && isAdmin && (
        <div className="max-w-2xl space-y-6 rounded-2xl border border-[#30282e] bg-[#151317] p-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
              Studio Configuration
            </p>
            <h3 className="mt-0.5 font-serif text-xl text-[#f7f0ee]">Post-Production Settings</h3>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                Default Delivery Window (Months after event)
              </label>
              <Input
                type="number"
                min={1}
                max={24}
                value={settings.default_deadline_months}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    default_deadline_months: Math.max(1, Number(e.target.value) || 2),
                  }))
                }
                className="border-[#30282e] bg-[#0b0a0c] text-[#f7f0ee]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                Approaching Deadline Warning (Days)
              </label>
              <Input
                type="number"
                min={1}
                max={60}
                value={settings.approaching_warning_days}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    approaching_warning_days: Math.max(1, Number(e.target.value) || 7),
                  }))
                }
                className="border-[#30282e] bg-[#0b0a0c] text-[#f7f0ee]"
              />
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[#b8adb2]">
              Default Deliverables for Newly Completed Events
            </p>
            <div className="space-y-2">
              {settings.default_deliverables.map((tpl) => (
                <label
                  key={tpl.key}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-[#30282e] bg-[#100d10] px-3.5 py-2.5 text-xs"
                >
                  <span className="text-[#f7f0ee]">{tpl.title}</span>
                  <input
                    type="checkbox"
                    checked={tpl.enabled}
                    onChange={() =>
                      setSettings((s) => ({
                        ...s,
                        default_deliverables: s.default_deliverables.map((d) =>
                          d.key === tpl.key ? { ...d, enabled: !d.enabled } : d,
                        ),
                      }))
                    }
                    className="accent-[#c56c7d]"
                  />
                </label>
              ))}
            </div>

            <div className="mt-3 flex gap-2">
              <Input
                value={newDefaultDeliverableTitle}
                onChange={(e) => setNewDefaultDeliverableTitle(e.target.value)}
                placeholder="Add new default deliverable template..."
                className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const title = newDefaultDeliverableTitle.trim();
                  if (!title) return;
                  const key = title.toLowerCase().replace(/[^a-z0-9]+/g, "_");
                  if (settings.default_deliverables.some((d) => d.key === key)) return;
                  setSettings((s) => ({
                    ...s,
                    default_deliverables: [
                      ...s.default_deliverables,
                      { key, title, category: "Custom Work", enabled: true },
                    ],
                  }));
                  setNewDefaultDeliverableTitle("");
                }}
                className="border-[#30282e] bg-[#1b181d] text-xs text-[#e7a0ad]"
              >
                <Plus className="mr-1 size-3.5" />
                Add
              </Button>
            </div>
          </div>

          <Button
            disabled={savingSettings}
            onClick={() => handleSaveSettings(settings)}
            className="bg-[#c56c7d] text-[#0b0a0c] hover:bg-[#e7a0ad]"
          >
            <Sparkles className="mr-1.5 size-4" />
            {savingSettings ? "Saving Settings..." : "Save Post-Production Settings"}
          </Button>
        </div>
      )}

      {/* Deliverable Detail / Edit / Assignment / Review Modal */}
      <DeliverableDetailModal
        open={Boolean(selectedDeliverable)}
        deliverable={selectedDeliverable}
        shoot={selectedDeliverable ? shootById.get(selectedDeliverable.shoot_id) ?? null : null}
        team={team}
        assignments={assignments}
        isAdmin={isAdmin}
        actorName={profileName}
        warningDays={settings.approaching_warning_days}
        onClose={() => setSelectedDeliverable(null)}
        onSaveDeliverable={handleSaveDeliverable}
      />
    </div>
  );
}
