import { describe, expect, it } from "vitest";
import {
  buildPostProductionProjects,
  calculateDefaultDeadline,
  canTransitionDeliverableStatus,
  compareDeliverablesByPriority,
  getDaysRemaining,
  getDeliverablePriorityInfo,
  type PostProductionDeliverable,
  type PostProductionEventMeta,
  type Shoot,
} from "@/lib/postProduction";

function makeShoot(overrides: Partial<Shoot> = {}): Shoot {
  return {
    id: overrides.id ?? "shoot-1",
    couple_name: overrides.couple_name ?? "Ayesha & Ahmed",
    event_date: overrides.event_date ?? "2026-10-01",
    event_type: overrides.event_type ?? "Haldi",
    location: overrides.location ?? "Hyderabad",
    venue: overrides.venue ?? "Taj Falaknuma",
    start_time: overrides.start_time ?? "10:00",
    end_time: overrides.end_time ?? "14:00",
    planned_team_size: overrides.planned_team_size ?? 4,
    status: overrides.status ?? "Upcoming",
    notes: overrides.notes ?? null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    created_by: null,
  };
}

function makeDeliverable(
  overrides: Partial<PostProductionDeliverable> = {},
): PostProductionDeliverable {
  return {
    id: overrides.id ?? "deliv-1",
    shoot_id: overrides.shoot_id ?? "shoot-1",
    deliverable_key: overrides.deliverable_key ?? "album",
    title: overrides.title ?? "Album",
    category: overrides.category ?? "Album",
    is_enabled: overrides.is_enabled ?? true,
    is_custom: overrides.is_custom ?? false,
    status: overrides.status ?? "Assigned",
    progress: overrides.progress ?? 0,
    owner_member_id: overrides.owner_member_id ?? null,
    start_date: overrides.start_date ?? "2026-10-01",
    deadline: overrides.deadline ?? "2026-12-01",
    deadline_locked: overrides.deadline_locked ?? false,
    is_urgent: overrides.is_urgent ?? false,
    delivery_link: overrides.delivery_link ?? null,
    notes: overrides.notes ?? null,
    submitted_at: overrides.submitted_at ?? null,
    submitted_by: overrides.submitted_by ?? null,
    approved_at: overrides.approved_at ?? null,
    approved_by: overrides.approved_by ?? null,
    delivered_at: overrides.delivered_at ?? null,
    revision_history: overrides.revision_history ?? [],
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
  };
}

describe("Post-Production Domain Logic", () => {
  it("calculates default 2-month deadline accurately including month-end dates", () => {
    expect(calculateDefaultDeadline("2026-12-04", 2)).toBe("2027-02-04");
    expect(calculateDefaultDeadline("2026-12-31", 2)).toBe("2027-02-28");
    expect(calculateDefaultDeadline("2023-12-31", 2)).toBe("2024-02-29"); // leap year
    expect(calculateDefaultDeadline("2026-01-31", 1)).toBe("2026-02-28");
    expect(calculateDefaultDeadline("2026-08-31", 1)).toBe("2026-09-30");
  });

  it("computes days remaining and priority tiers accurately", () => {
    const today = "2026-12-04";
    expect(getDaysRemaining("2026-12-01", today)).toBe(-3);
    expect(getDaysRemaining("2026-12-04", today)).toBe(0);
    expect(getDaysRemaining("2026-12-10", today)).toBe(6);

    const overdue = makeDeliverable({ id: "d1", deadline: "2026-12-01", status: "In Progress" });
    const dueSoon = makeDeliverable({ id: "d2", deadline: "2026-12-08", status: "In Progress", progress: 60 });
    const atRisk = makeDeliverable({ id: "d3", deadline: "2026-12-15", status: "Assigned", progress: 10 });
    const blocked = makeDeliverable({ id: "d4", deadline: "2027-01-15", status: "Blocked", progress: 20 });
    const normal = makeDeliverable({ id: "d5", deadline: "2027-02-04", status: "In Progress", progress: 70 });
    const delivered = makeDeliverable({ id: "d6", deadline: "2026-11-01", status: "Delivered", progress: 100 });

    expect(getDeliverablePriorityInfo(overdue, 7, today).level).toBe("Overdue");
    expect(getDeliverablePriorityInfo(dueSoon, 7, today).level).toBe("Due Soon");
    expect(getDeliverablePriorityInfo(atRisk, 7, today).level).toBe("At Risk");
    expect(getDeliverablePriorityInfo(blocked, 7, today).level).toBe("Blocked");
    expect(getDeliverablePriorityInfo(normal, 7, today).level).toBe("Normal");
    expect(getDeliverablePriorityInfo(delivered, 7, today).level).toBe("Completed");

    const sorted = [delivered, normal, blocked, atRisk, dueSoon, overdue].sort((a, b) =>
      compareDeliverablesByPriority(a, b, 7, today),
    );
    expect(sorted.map((d) => d.id)).toEqual(["d1", "d2", "d3", "d4", "d5", "d6"]);
  });

  it("preserves automatic deadline ordering even when later task is manually marked urgent", () => {
    const today = "2026-12-04";
    const overdue = makeDeliverable({ id: "overdue", deadline: "2026-12-01", is_urgent: false });
    const laterUrgent = makeDeliverable({ id: "later-urgent", deadline: "2027-02-01", is_urgent: true });

    const sorted = [laterUrgent, overdue].sort((a, b) =>
      compareDeliverablesByPriority(a, b, 7, today),
    );
    expect(sorted[0].id).toBe("overdue");
  });

  it("enforces role permissions for task approval and delivery", () => {
    expect(canTransitionDeliverableStatus({ isAdmin: false, nextStatus: "In Progress" })).toBe(true);
    expect(canTransitionDeliverableStatus({ isAdmin: false, nextStatus: "Submitted for Review" })).toBe(true);
    expect(canTransitionDeliverableStatus({ isAdmin: false, nextStatus: "Approved" })).toBe(false);
    expect(canTransitionDeliverableStatus({ isAdmin: false, nextStatus: "Delivered" })).toBe(false);
    expect(canTransitionDeliverableStatus({ isAdmin: true, nextStatus: "Approved" })).toBe(true);
    expect(canTransitionDeliverableStatus({ isAdmin: true, nextStatus: "Delivered" })).toBe(true);
  });

  it("handles upcoming vs completed events, locked deadlines, and project completion rule", () => {
    const now = new Date("2026-12-04T10:00:00+05:30");

    const pastHaldi = makeShoot({
      id: "s-haldi",
      couple_name: "Zoya & Bilal",
      event_type: "Haldi",
      event_date: "2026-11-15", // before 2026-12-04 -> effective Completed
      status: "Upcoming",
    });
    const futureNikah = makeShoot({
      id: "s-nikah",
      couple_name: "Zoya & Bilal",
      event_type: "Nikah",
      event_date: "2026-12-20", // future -> effective Upcoming
      status: "Upcoming",
    });

    const metas: PostProductionEventMeta[] = [
      {
        id: "m-haldi",
        shoot_id: "s-haldi",
        custom_deadline: "2027-01-05",
        deadline_locked: true,
        last_synced_event_date: "2026-11-10",
        is_urgent: false,
        notes: null,
        created_at: "2026-11-15T00:00:00Z",
        updated_at: "2026-11-15T00:00:00Z",
      },
    ];

    const deliverables: PostProductionDeliverable[] = [
      makeDeliverable({
        id: "d-haldi-1",
        shoot_id: "s-haldi",
        status: "Delivered",
        progress: 100,
        deadline: "2027-01-05",
      }),
    ];

    const projects = buildPostProductionProjects({
      shoots: [pastHaldi, futureNikah],
      eventMetaList: metas,
      deliverables,
      now,
    });

    expect(projects).toHaveLength(1);
    const proj = projects[0];

    // Locked custom deadline preserved even though shoot date changed
    const haldiEv = proj.events.find((e) => e.shoot.id === "s-haldi")!;
    expect(haldiEv.productionActive).toBe(true);
    expect(haldiEv.deadline).toBe("2027-01-05");
    expect(haldiEv.completionPct).toBe(100);

    // Upcoming event is NOT active production work
    const nikahEv = proj.events.find((e) => e.shoot.id === "s-nikah")!;
    expect(nikahEv.productionActive).toBe(false);
    expect(nikahEv.eventProductionStatus).toBe("Upcoming Event");

    // Current production progress is 100% (not penalized by future event),
    // but project is NOT marked Completed while an upcoming event remains!
    expect(proj.productionProgressPct).toBe(100);
    expect(proj.status).toBe("Active Production");
  });
});
