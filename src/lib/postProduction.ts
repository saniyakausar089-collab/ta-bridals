import type { Tables } from "@/integrations/supabase/types";
import { getEffectiveShootStatus, getKolkataDateString } from "@/lib/shootStatus";

export type Shoot = Tables<"shoots">;
export type TeamMember = Tables<"team_members">;

export type DeliverableStatus =
  | "Assigned"
  | "In Progress"
  | "Submitted for Review"
  | "Approved"
  | "Delivered"
  | "Changes Requested"
  | "On Hold"
  | "Blocked";

export const DELIVERABLE_STATUSES: DeliverableStatus[] = [
  "Assigned",
  "In Progress",
  "Submitted for Review",
  "Approved",
  "Delivered",
  "Changes Requested",
  "On Hold",
  "Blocked",
];

export const TEAM_MEMBER_ALLOWED_STATUSES: DeliverableStatus[] = [
  "Assigned",
  "In Progress",
  "Submitted for Review",
  "On Hold",
  "Blocked",
];

const STATUS_LOOKUP: Record<string, DeliverableStatus> = {
  assigned: "Assigned",
  not_started: "Assigned",
  "not started": "Assigned",
  pending: "Assigned",
  in_progress: "In Progress",
  "in progress": "In Progress",
  inprogress: "In Progress",
  working: "In Progress",
  submitted_for_review: "Submitted for Review",
  "submitted for review": "Submitted for Review",
  in_review: "Submitted for Review",
  "in review": "Submitted for Review",
  approved: "Approved",
  delivered: "Delivered",
  completed: "Delivered",
  changes_requested: "Changes Requested",
  "changes requested": "Changes Requested",
  on_hold: "On Hold",
  "on hold": "On Hold",
  blocked: "Blocked",
};

/**
 * Normalizes deliverable status strings (handling casing, underscores, and legacy variants)
 * into a canonical DeliverableStatus so dashboard counts never miss records.
 */
export function normalizeDeliverableStatus(rawStatus: unknown): DeliverableStatus {
  const cleaned = String(rawStatus ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  return STATUS_LOOKUP[cleaned] ?? "Assigned";
}

export interface DeliverableStatusCounts {
  total: number;
  assigned: number;
  inProgress: number;
  submittedForReview: number;
  approved: number;
  delivered: number;
  completed: number;
  changesRequested: number;
  onHold: number;
  blocked: number;
  pending: number;
}

/**
 * Computes mutually exclusive workflow status counts across deliverables.
 * Each deliverable is counted in exactly one canonical status bucket.
 */
export function computeDeliverableStatusCounts(
  deliverables: Pick<PostProductionDeliverable, "status">[],
): DeliverableStatusCounts {
  const counts: DeliverableStatusCounts = {
    total: deliverables.length,
    assigned: 0,
    inProgress: 0,
    submittedForReview: 0,
    approved: 0,
    delivered: 0,
    completed: 0,
    changesRequested: 0,
    onHold: 0,
    blocked: 0,
    pending: 0,
  };

  for (const d of deliverables) {
    const status = normalizeDeliverableStatus(d.status);
    switch (status) {
      case "Assigned":
        counts.assigned += 1;
        break;
      case "In Progress":
        counts.inProgress += 1;
        break;
      case "Submitted for Review":
        counts.submittedForReview += 1;
        break;
      case "Approved":
        counts.approved += 1;
        break;
      case "Delivered":
        counts.delivered += 1;
        break;
      case "Changes Requested":
        counts.changesRequested += 1;
        break;
      case "On Hold":
        counts.onHold += 1;
        break;
      case "Blocked":
        counts.blocked += 1;
        break;
    }
  }

  counts.completed = counts.approved + counts.delivered;
  counts.pending = counts.assigned + counts.changesRequested + counts.onHold + counts.blocked;
  return counts;
}

export interface DeliverableTemplate {
  key: string;
  title: string;
  category: string;
  enabled: boolean;
}

export const DEFAULT_DELIVERABLE_TEMPLATES: DeliverableTemplate[] = [
  { key: "album", title: "Album", category: "Album", enabled: true },
  { key: "cinematic_video", title: "Cinematic Video", category: "Cinematic Video", enabled: true },
  { key: "teaser", title: "Teaser", category: "Teaser", enabled: true },
  { key: "casid", title: "Casid", category: "Casid", enabled: true },
  {
    key: "reels_short_videos",
    title: "Reels / Short Videos",
    category: "Reels / Short Videos",
    enabled: true,
  },
  { key: "custom_work", title: "Custom Work", category: "Custom Work", enabled: false },
];

export interface PostProductionSettings {
  id: string;
  default_deadline_months: number;
  approaching_warning_days: number;
  default_deliverables: DeliverableTemplate[];
  updated_at: string;
}

export const DEFAULT_POST_PRODUCTION_SETTINGS: PostProductionSettings = {
  id: "default",
  default_deadline_months: 2,
  approaching_warning_days: 7,
  default_deliverables: DEFAULT_DELIVERABLE_TEMPLATES,
  updated_at: new Date().toISOString(),
};

export interface RevisionHistoryEntry {
  id: string;
  timestamp: string;
  actor_name: string;
  actor_role: "admin" | "team_member";
  action: string;
  from_status?: DeliverableStatus;
  to_status?: DeliverableStatus;
  note?: string;
}

export interface PostProductionEventMeta {
  id: string;
  shoot_id: string;
  custom_deadline: string | null;
  deadline_locked: boolean;
  last_synced_event_date: string | null;
  is_urgent: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PostProductionDeliverable {
  id: string;
  shoot_id: string;
  deliverable_key: string;
  title: string;
  category: string;
  is_enabled: boolean;
  is_custom: boolean;
  status: DeliverableStatus;
  progress: number;
  owner_member_id: string | null;
  start_date: string | null;
  deadline: string | null;
  deadline_locked: boolean;
  is_urgent: boolean;
  delivery_link: string | null;
  notes: string | null;
  submitted_at: string | null;
  submitted_by: string | null;
  approved_at: string | null;
  approved_by: string | null;
  delivered_at: string | null;
  revision_history: RevisionHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface PostProductionAssignment {
  id: string;
  deliverable_id: string;
  team_member_id: string;
  role: string;
  is_active: boolean;
  assigned_by: string | null;
  assigned_at: string;
  unassigned_at: string | null;
}

export type PriorityLevel = "Overdue" | "At Risk" | "Due Soon" | "Blocked" | "Normal" | "Completed";

export interface DeliverablePriorityInfo {
  level: PriorityLevel;
  tier: number;
  daysRemaining: number | null;
  isOverdue: boolean;
  isApproaching: boolean;
  isAtRisk: boolean;
}

export type ProjectProductionStatus =
  | "Upcoming"
  | "Active Production"
  | "Overdue"
  | "Completed"
  | "Cancelled";

export interface PostProductionEventSummary {
  shoot: Shoot;
  projectName: string;
  effectiveShootStatus: string;
  isEventCompleted: boolean;
  isUpcoming: boolean;
  isCancelled: boolean;
  productionActive: boolean;
  eventMeta: PostProductionEventMeta | null;
  deadline: string | null;
  deadlineLocked: boolean;
  daysRemaining: number | null;
  isOverdue: boolean;
  isApproaching: boolean;
  isUrgent: boolean;
  deliverables: PostProductionDeliverable[];
  enabledDeliverables: PostProductionDeliverable[];
  deliveredCount: number;
  completionPct: number;
  eventProductionStatus: "Upcoming Event" | "In Shoot" | "Cancelled" | "Not Started" | "In Progress" | "Overdue" | "Completed";
}

export interface PostProductionProjectSummary {
  id: string;
  name: string;
  events: PostProductionEventSummary[];
  activeEventsCount: number;
  upcomingEventsCount: number;
  completedEventsCount: number;
  totalEnabledDeliverables: number;
  deliveredCount: number;
  overdueCount: number;
  awaitingReviewCount: number;
  productionProgressPct: number;
  overallProgressPct: number;
  nearestDeadline: string | null;
  isUrgent: boolean;
  status: ProjectProductionStatus;
}

export const POST_PRODUCTION_ROLES = [
  "Lead Editor",
  "Video Editor",
  "Photo Editor",
  "Colorist",
  "Album Designer",
  "Teaser Editor",
  "Reels Editor",
  "Sound Designer",
  "QC Reviewer",
  "Assistant Editor",
];

/**
 * Adds `months` calendar months to a YYYY-MM-DD date string, clamping to month-end.
 * Example: 2026-12-04 + 2 months -> 2027-02-04
 * Example: 2026-12-31 + 2 months -> 2027-02-28
 */
export function calculateDefaultDeadline(eventDateStr: string | null | undefined, months = 2): string | null {
  if (!eventDateStr) return null;
  const clean = eventDateStr.trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const totalMonths = (month - 1) + Math.max(1, months);
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(day, daysInTargetMonth);

  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
}

/**
 * Computes signed integer days from `todayStr` (YYYY-MM-DD) to `deadlineStr` (YYYY-MM-DD).
 * Negative values indicate overdue days.
 */
export function getDaysRemaining(
  deadlineStr: string | null | undefined,
  todayStr: string = getKolkataDateString(),
): number | null {
  if (!deadlineStr || !/^\d{4}-\d{2}-\d{2}$/.test(deadlineStr)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayStr)) return null;

  const [dy, dm, dd] = deadlineStr.split("-").map(Number);
  const [ty, tm, td] = todayStr.split("-").map(Number);

  const deadlineUtc = Date.UTC(dy, dm - 1, dd);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((deadlineUtc - todayUtc) / 86400000);
}

/**
 * Computes automatic priority classification for a deliverable.
 * Order:
 * 1. Overdue
 * 2. Nearest deadline (Due Soon)
 * 3. At Risk of missing deadline
 * 4. Blocked / On Hold
 * 5. Later deadlines (Normal)
 * 6. Delivered (Completed)
 */
export function getDeliverablePriorityInfo(
  deliverable: Pick<PostProductionDeliverable, "status" | "deadline" | "progress">,
  warningDays = 7,
  todayStr: string = getKolkataDateString(),
): DeliverablePriorityInfo {
  const daysRemaining = getDaysRemaining(deliverable.deadline, todayStr);

  if (deliverable.status === "Delivered") {
    return {
      level: "Completed",
      tier: 6,
      daysRemaining,
      isOverdue: false,
      isApproaching: false,
      isAtRisk: false,
    };
  }

  const isOverdue = daysRemaining !== null && daysRemaining < 0;
  if (isOverdue) {
    return {
      level: "Overdue",
      tier: 1,
      daysRemaining,
      isOverdue: true,
      isApproaching: false,
      isAtRisk: true,
    };
  }

  const isApproaching = daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= warningDays;
  const isAtRisk =
    daysRemaining !== null &&
    daysRemaining >= 0 &&
    daysRemaining <= Math.max(warningDays * 2, 14) &&
    deliverable.progress < 50 &&
    deliverable.status !== "Submitted for Review" &&
    deliverable.status !== "Approved";

  if (isApproaching) {
    return {
      level: "Due Soon",
      tier: 2,
      daysRemaining,
      isOverdue: false,
      isApproaching: true,
      isAtRisk,
    };
  }

  if (isAtRisk) {
    return {
      level: "At Risk",
      tier: 3,
      daysRemaining,
      isOverdue: false,
      isApproaching: false,
      isAtRisk: true,
    };
  }

  if (deliverable.status === "Blocked" || deliverable.status === "On Hold") {
    return {
      level: "Blocked",
      tier: 4,
      daysRemaining,
      isOverdue: false,
      isApproaching: false,
      isAtRisk: false,
    };
  }

  return {
    level: "Normal",
    tier: 5,
    daysRemaining,
    isOverdue: false,
    isApproaching: false,
    isAtRisk: false,
  };
}

/**
 * Comparator preserving automatic deadline priority ordering.
 * Manual `is_urgent` acts as a tie-breaker within the same priority tier & deadline window
 * without destroying automatic deadline ordering.
 */
export function compareDeliverablesByPriority(
  a: PostProductionDeliverable,
  b: PostProductionDeliverable,
  warningDays = 7,
  todayStr: string = getKolkataDateString(),
): number {
  const pa = getDeliverablePriorityInfo(a, warningDays, todayStr);
  const pb = getDeliverablePriorityInfo(b, warningDays, todayStr);

  if (pa.tier !== pb.tier) return pa.tier - pb.tier;

  const da = a.deadline || "9999-12-31";
  const db = b.deadline || "9999-12-31";
  if (da !== db) return da.localeCompare(db);

  if (a.is_urgent !== b.is_urgent) return a.is_urgent ? -1 : 1;

  return a.title.localeCompare(b.title);
}

/**
 * Checks whether a status transition is permitted for the current user role.
 * Team members cannot approve or mark deliverables as Delivered.
 */
export function canTransitionDeliverableStatus(params: {
  isAdmin: boolean;
  nextStatus: DeliverableStatus;
}): boolean {
  if (params.isAdmin) return true;
  return TEAM_MEMBER_ALLOWED_STATUSES.includes(params.nextStatus);
}

/**
 * Groups shoots into projects and computes event-wise and overall project completion
 * without duplicating records from All Shoots.
 */
export function buildPostProductionProjects(params: {
  shoots: Shoot[];
  eventMetaList: PostProductionEventMeta[];
  deliverables: PostProductionDeliverable[];
  settings?: PostProductionSettings;
  now?: Date;
}): PostProductionProjectSummary[] {
  const {
    shoots,
    eventMetaList,
    deliverables,
    settings = DEFAULT_POST_PRODUCTION_SETTINGS,
    now = new Date(),
  } = params;

  const todayStr = getKolkataDateString(now);
  const metaByShootId = new Map(eventMetaList.map((m) => [m.shoot_id, m]));
  const deliverablesByShootId = new Map<string, PostProductionDeliverable[]>();

  for (const d of deliverables) {
    if (!deliverablesByShootId.has(d.shoot_id)) {
      deliverablesByShootId.set(d.shoot_id, []);
    }
    deliverablesByShootId.get(d.shoot_id)!.push(d);
  }

  const projectMap = new Map<string, Shoot[]>();
  for (const shoot of shoots) {
    const name = (shoot.couple_name || (shoot as any)["shoot name"] || "Untitled Shoot").trim();
    const key = name.toLowerCase();
    if (!projectMap.has(key)) projectMap.set(key, []);
    projectMap.get(key)!.push(shoot);
  }

  const projects: PostProductionProjectSummary[] = [];

  projectMap.forEach((projectShoots, projectKey) => {
    const sortedShoots = [...projectShoots].sort((a, b) =>
      (a.event_date || "").localeCompare(b.event_date || ""),
    );
    const firstShoot = sortedShoots[0];
    if (!firstShoot) return;
    const projectName = (
      firstShoot.couple_name ||
      (firstShoot as any)["shoot name"] ||
      "Untitled Shoot"
    ).trim();

    const eventSummaries: PostProductionEventSummary[] = sortedShoots.map((shoot) => {
      const effectiveShootStatus = getEffectiveShootStatus(shoot, now);
      const isCancelled = effectiveShootStatus === "Cancelled";
      const isEventCompleted = effectiveShootStatus === "Completed";
      const isUpcoming = !isCancelled && !isEventCompleted;
      const productionActive = isEventCompleted;

      const eventMeta = metaByShootId.get(shoot.id) ?? null;
      const deadlineLocked = eventMeta?.deadline_locked ?? false;
      const computedDeadline =
        deadlineLocked && eventMeta?.custom_deadline
          ? eventMeta.custom_deadline
          : eventMeta?.custom_deadline && eventMeta.last_synced_event_date === shoot.event_date
            ? eventMeta.custom_deadline
            : calculateDefaultDeadline(shoot.event_date, settings.default_deadline_months);

      const shootDeliverables = deliverablesByShootId.get(shoot.id) ?? [];
      const enabledDeliverables = shootDeliverables.filter((d) => d.is_enabled);
      const deliveredCount = enabledDeliverables.filter((d) => d.status === "Delivered").length;

      const completionPct =
        enabledDeliverables.length > 0
          ? Math.round((deliveredCount / enabledDeliverables.length) * 100)
          : 0;

      const daysRemaining = productionActive ? getDaysRemaining(computedDeadline, todayStr) : null;
      const hasIncomplete = enabledDeliverables.some((d) => d.status !== "Delivered");
      const hasOverdueDeliverable =
        productionActive &&
        enabledDeliverables.some(
          (d) =>
            getDeliverablePriorityInfo(d, settings.approaching_warning_days, todayStr).isOverdue,
        );
      const isOverdue =
        hasOverdueDeliverable ||
        (productionActive && hasIncomplete && daysRemaining !== null && daysRemaining < 0);
      const isApproaching =
        productionActive &&
        hasIncomplete &&
        daysRemaining !== null &&
        daysRemaining >= 0 &&
        daysRemaining <= settings.approaching_warning_days;

      let eventProductionStatus: PostProductionEventSummary["eventProductionStatus"] =
        "Not Started";
      if (isCancelled) {
        eventProductionStatus = "Cancelled";
      } else if (!productionActive) {
        eventProductionStatus =
          effectiveShootStatus === "In Progress" ? "In Shoot" : "Upcoming Event";
      } else if (enabledDeliverables.length === 0) {
        eventProductionStatus = "Not Started";
      } else if (deliveredCount === enabledDeliverables.length) {
        eventProductionStatus = "Completed";
      } else if (isOverdue) {
        eventProductionStatus = "Overdue";
      } else {
        eventProductionStatus = "In Progress";
      }

      return {
        shoot,
        projectName,
        effectiveShootStatus,
        isEventCompleted,
        isUpcoming,
        isCancelled,
        productionActive,
        eventMeta,
        deadline: computedDeadline,
        deadlineLocked,
        daysRemaining,
        isOverdue,
        isApproaching,
        isUrgent: Boolean(eventMeta?.is_urgent) || enabledDeliverables.some((d) => d.is_urgent),
        deliverables: shootDeliverables,
        enabledDeliverables,
        deliveredCount,
        completionPct,
        eventProductionStatus,
      };
    });

    const nonCancelledEvents = eventSummaries.filter((e) => !e.isCancelled);
    const activeEvents = nonCancelledEvents.filter((e) => e.productionActive);
    const upcomingEvents = nonCancelledEvents.filter((e) => e.isUpcoming);
    const completedProductionEvents = activeEvents.filter(
      (e) => e.eventProductionStatus === "Completed",
    );

    const activeDeliverables = activeEvents.flatMap((e) => e.enabledDeliverables);
    const deliveredCount = activeDeliverables.filter((d) => d.status === "Delivered").length;
    const overdueCount = activeDeliverables.filter(
      (d) => getDeliverablePriorityInfo(d, settings.approaching_warning_days, todayStr).isOverdue,
    ).length;
    const awaitingReviewCount = activeDeliverables.filter(
      (d) => d.status === "Submitted for Review",
    ).length;

    // Upcoming events must NOT negatively affect current production progress
    const productionProgressPct =
      activeDeliverables.length > 0
        ? Math.round((deliveredCount / activeDeliverables.length) * 100)
        : 0;

    // Overall project progress includes event readiness (delivered events / total non-cancelled events)
    const overallProgressPct =
      nonCancelledEvents.length > 0
        ? Math.round(
            nonCancelledEvents.reduce((sum, ev) => {
              if (!ev.productionActive) return sum;
              return sum + ev.completionPct;
            }, 0) / nonCancelledEvents.length,
          )
        : 0;

    const pendingDeadlines = activeEvents
      .flatMap((e) => {
        const delivDeadlines = e.enabledDeliverables
          .filter((d) => d.status !== "Delivered" && d.deadline)
          .map((d) => d.deadline!);
        if (delivDeadlines.length > 0) return delivDeadlines;
        return e.deadline && e.eventProductionStatus !== "Completed" ? [e.deadline] : [];
      })
      .sort();

    let status: ProjectProductionStatus = "Upcoming";
    if (nonCancelledEvents.length === 0) {
      status = "Cancelled";
    } else if (activeEvents.length === 0) {
      status = "Upcoming";
    } else if (
      upcomingEvents.length === 0 &&
      activeDeliverables.length > 0 &&
      deliveredCount === activeDeliverables.length
    ) {
      status = "Completed";
    } else if (overdueCount > 0 || activeEvents.some((e) => e.isOverdue)) {
      status = "Overdue";
    } else {
      status = "Active Production";
    }

    projects.push({
      id: projectKey,
      name: projectName,
      events: eventSummaries,
      activeEventsCount: activeEvents.length,
      upcomingEventsCount: upcomingEvents.length,
      completedEventsCount: completedProductionEvents.length,
      totalEnabledDeliverables: activeDeliverables.length,
      deliveredCount,
      overdueCount,
      awaitingReviewCount,
      productionProgressPct,
      overallProgressPct,
      nearestDeadline: pendingDeadlines[0] ?? null,
      isUrgent: eventSummaries.some((e) => e.isUrgent),
      status,
    });
  });

  return projects.sort((a, b) => {
    const order: Record<ProjectProductionStatus, number> = {
      Overdue: 0,
      "Active Production": 1,
      Upcoming: 2,
      Completed: 3,
      Cancelled: 4,
    };
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    if (a.nearestDeadline && b.nearestDeadline && a.nearestDeadline !== b.nearestDeadline) {
      return a.nearestDeadline.localeCompare(b.nearestDeadline);
    }
    return a.name.localeCompare(b.name);
  });
}
