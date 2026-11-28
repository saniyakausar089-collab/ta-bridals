import type { Tables } from "@/integrations/supabase/types";
import { formatTime12Hour } from "@/lib/scheduling";
import { getEffectiveShootStatus } from "@/lib/shootStatus";

type Shoot = Tables<"shoots">;
type TeamMember = Tables<"team_members">;
type Assignment = Tables<"shoot_assignments">;

export interface MemberAssignmentHistoryEntry {
  assignmentId: string;
  shootId: string;
  teamMemberId: string;
  teamMemberName: string;
  projectName: string;
  eventName: string;
  eventDate: string;
  reportingTime: string;
  reportingTimeRaw: string;
  assignedRole: string;
  assignmentCategory: string;
  assignmentStatus: string;
}

export interface MemberAssignmentStats {
  totalAssignments: number;
  totalProjects: number;
  totalEvents: number;
  completedAssignments: number;
  upcomingAssignments: number;
  roleBreakdown: Array<{ role: string; category: string; count: number }>;
}

export interface MemberAssignmentHistoryResult {
  member: TeamMember | null;
  history: MemberAssignmentHistoryEntry[];
  stats: MemberAssignmentStats;
}

/**
 * Builds the chronological assignment history and statistics for a single team member
 * directly from live shoots, team_members, and shoot_assignments records.
 */
export function buildMemberAssignmentHistory(
  memberId: string,
  team: TeamMember[],
  shoots: Shoot[],
  assignments: Assignment[],
  now: Date = new Date(),
): MemberAssignmentHistoryResult {
  const emptyStats: MemberAssignmentStats = {
    totalAssignments: 0,
    totalProjects: 0,
    totalEvents: 0,
    completedAssignments: 0,
    upcomingAssignments: 0,
    roleBreakdown: [],
  };

  if (!memberId) {
    return { member: null, history: [], stats: emptyStats };
  }

  const member = team.find((m) => m.id === memberId) ?? null;
  if (!member) {
    return { member: null, history: [], stats: emptyStats };
  }

  const shootById = new Map<string, Shoot>();
  for (const shoot of shoots) {
    shootById.set(shoot.id, shoot);
  }

  // Deduplicate by (shoot_id, team_member_id, assignment_type) so duplicate rows are never counted twice.
  const seenKeys = new Set<string>();
  const history: MemberAssignmentHistoryEntry[] = [];

  for (const assignment of assignments) {
    if (assignment.team_member_id !== memberId) continue;

    const shoot = shootById.get(assignment.shoot_id);
    if (!shoot) continue;

    const dedupeKey = `${assignment.shoot_id}::${assignment.team_member_id}::${assignment.assignment_type}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const projectName =
      (shoot.couple_name || (shoot as { "shoot name"?: string | null })["shoot name"] || "Untitled Shoot").trim();
    const reportingTime = shoot.start_time ? formatTime12Hour(shoot.start_time) : "—";
    const assignmentStatus = getEffectiveShootStatus(shoot, now);

    history.push({
      assignmentId: assignment.id,
      shootId: shoot.id,
      teamMemberId: member.id,
      teamMemberName: member.full_name,
      projectName,
      eventName: shoot.event_type,
      eventDate: shoot.event_date,
      reportingTime,
      reportingTimeRaw: shoot.start_time || "",
      assignedRole: member.role,
      assignmentCategory: assignment.assignment_type,
      assignmentStatus,
    });
  }

  // Chronological order: earliest date first, then earliest reporting time.
  history.sort((a, b) => {
    const dateCompare = (a.eventDate || "").localeCompare(b.eventDate || "");
    if (dateCompare !== 0) return dateCompare;
    return (a.reportingTimeRaw || "").localeCompare(b.reportingTimeRaw || "");
  });

  // Compute statistics excluding Cancelled assignments so cancelled work is never counted as completed/active work.
  const activeHistory = history.filter((entry) => entry.assignmentStatus !== "Cancelled");
  const projectKeys = new Set<string>();
  const eventIds = new Set<string>();
  const roleMap = new Map<string, { role: string; category: string; count: number }>();

  let completedAssignments = 0;
  let upcomingAssignments = 0;

  for (const entry of activeHistory) {
    projectKeys.add(entry.projectName.toLowerCase());
    eventIds.add(entry.shootId);

    if (entry.assignmentStatus === "Completed") {
      completedAssignments += 1;
    } else if (entry.assignmentStatus === "Upcoming") {
      upcomingAssignments += 1;
    }

    const categoryLabel =
      entry.assignmentCategory === "post_production" ? "Post-Production" : "On-Site";
    const breakdownKey = `${entry.assignedRole}::${categoryLabel}`;
    const existing = roleMap.get(breakdownKey);
    if (existing) {
      existing.count += 1;
    } else {
      roleMap.set(breakdownKey, {
        role: entry.assignedRole,
        category: categoryLabel,
        count: 1,
      });
    }
  }

  return {
    member,
    history,
    stats: {
      totalAssignments: activeHistory.length,
      totalProjects: projectKeys.size,
      totalEvents: eventIds.size,
      completedAssignments,
      upcomingAssignments,
      roleBreakdown: Array.from(roleMap.values()),
    },
  };
}
