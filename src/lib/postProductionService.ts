import { supabase } from "@/integrations/supabase/client";
import { getEffectiveShootStatus } from "@/lib/shootStatus";
import {
  calculateDefaultDeadline,
  canTransitionDeliverableStatus,
  DEFAULT_POST_PRODUCTION_SETTINGS,
  normalizeDeliverableStatus,
  type DeliverableStatus,
  type PostProductionAssignment,
  type PostProductionDeliverable,
  type PostProductionEventMeta,
  type PostProductionSettings,
  type RevisionHistoryEntry,
  type Shoot,
} from "@/lib/postProduction";

const LOCAL_STORAGE_KEY = "ta_bridals_post_production_store_v1";

interface LocalPostProductionStore {
  settings: PostProductionSettings;
  events: PostProductionEventMeta[];
  deliverables: PostProductionDeliverable[];
  assignments: PostProductionAssignment[];
}

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `pp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function isMissingTableError(error: any): boolean {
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

function readLocalStore(): LocalPostProductionStore {
  if (typeof window === "undefined") {
    return {
      settings: DEFAULT_POST_PRODUCTION_SETTINGS,
      events: [],
      deliverables: [],
      assignments: [],
    };
  }
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      return {
        settings: DEFAULT_POST_PRODUCTION_SETTINGS,
        events: [],
        deliverables: [],
        assignments: [],
      };
    }
    const parsed = JSON.parse(raw);
    return {
      settings: parsed.settings ?? DEFAULT_POST_PRODUCTION_SETTINGS,
      events: Array.isArray(parsed.events) ? parsed.events : [],
      deliverables: Array.isArray(parsed.deliverables) ? parsed.deliverables : [],
      assignments: Array.isArray(parsed.assignments) ? parsed.assignments : [],
    };
  } catch {
    return {
      settings: DEFAULT_POST_PRODUCTION_SETTINGS,
      events: [],
      deliverables: [],
      assignments: [],
    };
  }
}

function writeLocalStore(store: LocalPostProductionStore) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

export interface PostProductionState {
  settings: PostProductionSettings;
  events: PostProductionEventMeta[];
  deliverables: PostProductionDeliverable[];
  assignments: PostProductionAssignment[];
  usingLocalFallback: boolean;
}

/**
 * Loads all post-production data and safely initializes tracking records for
 * completed events (including historical ones) without duplicating records or
 * falsely marking historical deliverables as completed.
 */
export async function loadAndSyncPostProduction(params: {
  shoots: Shoot[];
  isAdmin: boolean;
  currentMemberId: string | null;
  now?: Date;
}): Promise<PostProductionState> {
  const { shoots, isAdmin, currentMemberId, now = new Date() } = params;

  let settings = DEFAULT_POST_PRODUCTION_SETTINGS;
  let events: PostProductionEventMeta[] = [];
  let deliverables: PostProductionDeliverable[] = [];
  let assignments: PostProductionAssignment[] = [];
  let usingLocalFallback = false;

  try {
    const [settingsRes, eventsRes, delivRes, assignRes] = await Promise.all([
      (supabase.from("post_production_settings" as any) as any).select("*").eq("id", "default").maybeSingle(),
      (supabase.from("post_production_events" as any) as any).select("*"),
      (supabase.from("post_production_deliverables" as any) as any).select("*"),
      (supabase.from("post_production_assignments" as any) as any).select("*"),
    ]);

    if (
      isMissingTableError(settingsRes.error) ||
      isMissingTableError(eventsRes.error) ||
      isMissingTableError(delivRes.error) ||
      isMissingTableError(assignRes.error)
    ) {
      usingLocalFallback = true;
      const local = readLocalStore();
      settings = local.settings;
      events = local.events;
      deliverables = local.deliverables;
      assignments = local.assignments;
    } else {
      if (settingsRes.data) {
        settings = {
          ...DEFAULT_POST_PRODUCTION_SETTINGS,
          ...settingsRes.data,
          default_deliverables: Array.isArray(settingsRes.data.default_deliverables)
            ? settingsRes.data.default_deliverables
            : DEFAULT_POST_PRODUCTION_SETTINGS.default_deliverables,
        };
      }
      events = (eventsRes.data ?? []) as PostProductionEventMeta[];
      deliverables = ((delivRes.data ?? []) as any[]).map((d) => ({
        ...d,
        status: normalizeDeliverableStatus(d.status),
        revision_history: Array.isArray(d.revision_history) ? d.revision_history : [],
      }));
      assignments = (assignRes.data ?? []) as PostProductionAssignment[];
    }
  } catch {
    usingLocalFallback = true;
    const local = readLocalStore();
    settings = local.settings;
    events = local.events;
    deliverables = local.deliverables;
    assignments = local.assignments;
  }

  // Synchronize shoots -> post_production_events & default deliverables for completed events
  const validShootIds = new Set(shoots.map((s) => s.id));
  // Filter out orphaned records if a shoot was deleted from All Shoots
  events = events.filter((e) => validShootIds.has(e.shoot_id));
  deliverables = deliverables.filter((d) => validShootIds.has(d.shoot_id));

  const eventByShoot = new Map(events.map((e) => [e.shoot_id, e]));
  const delivKeysByShoot = new Map<string, Set<string>>();
  for (const d of deliverables) {
    if (!delivKeysByShoot.has(d.shoot_id)) delivKeysByShoot.set(d.shoot_id, new Set());
    delivKeysByShoot.get(d.shoot_id)!.add(d.deliverable_key);
  }

  const newEvents: PostProductionEventMeta[] = [];
  const updatedEvents: PostProductionEventMeta[] = [];
  const newDeliverables: PostProductionDeliverable[] = [];
  const updatedDeliverables: PostProductionDeliverable[] = [];

  if (isAdmin) {
    const nowIso = now.toISOString();

    for (const shoot of shoots) {
      const effectiveStatus = getEffectiveShootStatus(shoot, now);
      if (effectiveStatus === "Cancelled") continue;

      const defaultDeadline = calculateDefaultDeadline(
        shoot.event_date,
        settings.default_deadline_months,
      );

      let meta = eventByShoot.get(shoot.id);
      if (!meta) {
        meta = {
          id: createUuid(),
          shoot_id: shoot.id,
          custom_deadline: defaultDeadline,
          deadline_locked: false,
          last_synced_event_date: shoot.event_date,
          is_urgent: false,
          notes: null,
          created_at: nowIso,
          updated_at: nowIso,
        };
        newEvents.push(meta);
        events.push(meta);
        eventByShoot.set(shoot.id, meta);
      } else if (
        !meta.deadline_locked &&
        meta.last_synced_event_date !== shoot.event_date &&
        defaultDeadline
      ) {
        // Event date changed in All Shoots -> recalculate unlocked deadline
        meta = {
          ...meta,
          custom_deadline: defaultDeadline,
          last_synced_event_date: shoot.event_date,
          updated_at: nowIso,
        };
        updatedEvents.push(meta);
        events = events.map((e) => (e.id === meta!.id ? meta! : e));

        // Also update unlocked deliverables for this event
        deliverables = deliverables.map((d) => {
          if (d.shoot_id === shoot.id && !d.deadline_locked && d.status !== "Delivered") {
            const updated = { ...d, deadline: defaultDeadline, updated_at: nowIso };
            updatedDeliverables.push(updated);
            return updated;
          }
          return d;
        });
      }

      // Only initialize deliverables when event is Completed (never for upcoming events)
      if (effectiveStatus === "Completed") {
        const existingKeys = delivKeysByShoot.get(shoot.id) ?? new Set<string>();
        if (existingKeys.size === 0) {
          for (const tpl of settings.default_deliverables) {
            if (existingKeys.has(tpl.key)) continue;
            const created: PostProductionDeliverable = {
              id: createUuid(),
              shoot_id: shoot.id,
              deliverable_key: tpl.key,
              title: tpl.title,
              category: tpl.category,
              is_enabled: tpl.enabled,
              is_custom: false,
              status: "Assigned",
              progress: 0,
              owner_member_id: null,
              start_date: shoot.event_date,
              deadline: meta.custom_deadline || defaultDeadline,
              deadline_locked: false,
              is_urgent: false,
              delivery_link: null,
              notes: null,
              submitted_at: null,
              submitted_by: null,
              approved_at: null,
              approved_by: null,
              delivered_at: null,
              revision_history: [],
              created_at: nowIso,
              updated_at: nowIso,
            };
            newDeliverables.push(created);
            deliverables.push(created);
            existingKeys.add(tpl.key);
          }
          delivKeysByShoot.set(shoot.id, existingKeys);
        }
      }
    }

    if (usingLocalFallback) {
      if (
        newEvents.length > 0 ||
        updatedEvents.length > 0 ||
        newDeliverables.length > 0 ||
        updatedDeliverables.length > 0
      ) {
        writeLocalStore({ settings, events, deliverables, assignments });
      }
    } else {
      // Persist any newly initialized records idempotently
      if (newEvents.length > 0) {
        await (supabase.from("post_production_events" as any) as any).upsert(newEvents, {
          onConflict: "shoot_id",
          ignoreDuplicates: true,
        });
      }
      for (const ev of updatedEvents) {
        await (supabase.from("post_production_events" as any) as any)
          .update({
            custom_deadline: ev.custom_deadline,
            last_synced_event_date: ev.last_synced_event_date,
            updated_at: ev.updated_at,
          })
          .eq("id", ev.id);
      }
      if (newDeliverables.length > 0) {
        await (supabase.from("post_production_deliverables" as any) as any).upsert(
          newDeliverables,
          { onConflict: "shoot_id,deliverable_key", ignoreDuplicates: true },
        );
      }
      for (const deliv of updatedDeliverables) {
        await (supabase.from("post_production_deliverables" as any) as any)
          .update({ deadline: deliv.deadline, updated_at: deliv.updated_at })
          .eq("id", deliv.id);
      }
    }
  } else if (currentMemberId) {
    // Non-admin team member: enforce client-side filter to only their own assigned/owned deliverables
    const assignedDelivIds = new Set(
      assignments
        .filter((a) => a.team_member_id === currentMemberId && a.is_active)
        .map((a) => a.deliverable_id),
    );
    deliverables = deliverables.filter(
      (d) => d.owner_member_id === currentMemberId || assignedDelivIds.has(d.id),
    );
    const visibleShootIds = new Set(deliverables.map((d) => d.shoot_id));
    events = events.filter((e) => visibleShootIds.has(e.shoot_id));
    assignments = assignments.filter((a) => a.team_member_id === currentMemberId);
  } else {
    deliverables = [];
    events = [];
    assignments = [];
  }

  return {
    settings,
    events,
    deliverables,
    assignments,
    usingLocalFallback,
  };
}

export async function saveEventMeta(params: {
  meta: PostProductionEventMeta;
  usingLocalFallback: boolean;
}): Promise<PostProductionEventMeta> {
  const updated: PostProductionEventMeta = {
    ...params.meta,
    updated_at: new Date().toISOString(),
  };

  if (params.usingLocalFallback) {
    const store = readLocalStore();
    const exists = store.events.some((e) => e.shoot_id === updated.shoot_id);
    store.events = exists
      ? store.events.map((e) => (e.shoot_id === updated.shoot_id ? updated : e))
      : [...store.events, updated];
    writeLocalStore(store);
    return updated;
  }

  const { data, error } = await (supabase.from("post_production_events" as any) as any)
    .upsert(updated, { onConflict: "shoot_id" })
    .select()
    .single();
  if (error) throw error;
  return data as PostProductionEventMeta;
}

export async function saveDeliverable(params: {
  deliverable: PostProductionDeliverable;
  usingLocalFallback: boolean;
  isAdmin: boolean;
}): Promise<PostProductionDeliverable> {
  if (!canTransitionDeliverableStatus({ isAdmin: params.isAdmin, nextStatus: params.deliverable.status })) {
    throw new Error("Only authorized managers or reviewers can approve or mark deliverables as delivered.");
  }

  const updated: PostProductionDeliverable = {
    ...params.deliverable,
    updated_at: new Date().toISOString(),
  };

  if (params.usingLocalFallback) {
    const store = readLocalStore();
    const exists = store.deliverables.some((d) => d.id === updated.id);
    store.deliverables = exists
      ? store.deliverables.map((d) => (d.id === updated.id ? updated : d))
      : [...store.deliverables, updated];
    writeLocalStore(store);
    return updated;
  }

  const { data, error } = await (supabase.from("post_production_deliverables" as any) as any)
    .upsert(updated, { onConflict: "shoot_id,deliverable_key" })
    .select()
    .single();
  if (error) throw error;
  return {
    ...(data as any),
    revision_history: Array.isArray((data as any).revision_history)
      ? (data as any).revision_history
      : [],
  } as PostProductionDeliverable;
}

export async function saveDeliverableAssignments(params: {
  deliverableId: string;
  members: { team_member_id: string; role: string }[];
  assignedBy: string | null;
  usingLocalFallback: boolean;
}): Promise<PostProductionAssignment[]> {
  const nowIso = new Date().toISOString();
  const nextRows: PostProductionAssignment[] = params.members.map((m) => ({
    id: createUuid(),
    deliverable_id: params.deliverableId,
    team_member_id: m.team_member_id,
    role: m.role || "Editor",
    is_active: true,
    assigned_by: params.assignedBy,
    assigned_at: nowIso,
    unassigned_at: null,
  }));

  if (params.usingLocalFallback) {
    const store = readLocalStore();
    const otherAssignments = store.assignments.filter(
      (a) => a.deliverable_id !== params.deliverableId,
    );
    // Keep inactive history for removed members
    const previousForDeliverable = store.assignments.filter(
      (a) => a.deliverable_id === params.deliverableId && a.is_active,
    );
    const nextIds = new Set(nextRows.map((r) => r.team_member_id));
    const archived = previousForDeliverable
      .filter((p) => !nextIds.has(p.team_member_id))
      .map((p) => ({ ...p, is_active: false, unassigned_at: nowIso }));

    store.assignments = [...otherAssignments, ...archived, ...nextRows];
    writeLocalStore(store);
    return store.assignments;
  }

  // Mark removed assignments inactive (preserving assignment history)
  const { data: existing } = await (supabase.from("post_production_assignments" as any) as any)
    .select("*")
    .eq("deliverable_id", params.deliverableId);

  const existingList = (existing ?? []) as PostProductionAssignment[];
  const nextIds = new Set(params.members.map((m) => m.team_member_id));

  for (const row of existingList) {
    if (row.is_active && !nextIds.has(row.team_member_id)) {
      await (supabase.from("post_production_assignments" as any) as any)
        .update({ is_active: false, unassigned_at: nowIso })
        .eq("id", row.id);
    }
  }

  if (nextRows.length > 0) {
    await (supabase.from("post_production_assignments" as any) as any).upsert(
      nextRows.map((r) => ({
        deliverable_id: r.deliverable_id,
        team_member_id: r.team_member_id,
        role: r.role,
        is_active: true,
        assigned_by: r.assigned_by,
        assigned_at: r.assigned_at,
        unassigned_at: null,
      })),
      { onConflict: "deliverable_id,team_member_id" },
    );
  }

  const { data: refreshed } = await (supabase.from("post_production_assignments" as any) as any).select(
    "*",
  );
  return (refreshed ?? []) as PostProductionAssignment[];
}

export async function savePostProductionSettings(params: {
  settings: PostProductionSettings;
  updatedBy: string | null;
  usingLocalFallback: boolean;
}): Promise<PostProductionSettings> {
  const updated: PostProductionSettings = {
    ...params.settings,
    id: "default",
    updated_at: new Date().toISOString(),
  };

  if (params.usingLocalFallback) {
    const store = readLocalStore();
    store.settings = updated;
    writeLocalStore(store);
    return updated;
  }

  const { data, error } = await (supabase.from("post_production_settings" as any) as any)
    .upsert(
      {
        ...updated,
        updated_by: params.updatedBy,
      },
      { onConflict: "id" },
    )
    .select()
    .single();
  if (error) throw error;
  return data as PostProductionSettings;
}

export function createRevisionEntry(params: {
  actorName: string;
  actorRole: "admin" | "team_member";
  action: string;
  fromStatus?: DeliverableStatus;
  toStatus?: DeliverableStatus;
  note?: string;
}): RevisionHistoryEntry {
  return {
    id: createUuid(),
    timestamp: new Date().toISOString(),
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: params.action,
    from_status: params.fromStatus,
    to_status: params.toStatus,
    note: params.note,
  };
}

/**
 * Strictly READ-ONLY loader for Team Portal Post-Production & Post-Production Calendar.
 * - Does NOT mutate database or localStorage.
 * - Strips owner/assignee member IDs so other team members' assignments are never exposed.
 */
export async function loadTeamPostProductionReadOnly(params: {
  shoots: Shoot[];
}): Promise<{
  settings: PostProductionSettings;
  events: PostProductionEventMeta[];
  deliverables: PostProductionDeliverable[];
}> {
  let settings = DEFAULT_POST_PRODUCTION_SETTINGS;
  let events: PostProductionEventMeta[] = [];
  let deliverables: PostProductionDeliverable[] = [];

  try {
    const [settingsRes, eventsRes, delivRes] = await Promise.all([
      (supabase.from("post_production_settings" as any) as any)
        .select("*")
        .eq("id", "default")
        .maybeSingle(),
      (supabase.from("post_production_events" as any) as any).select("*"),
      (supabase.from("post_production_deliverables" as any) as any).select("*"),
    ]);

    if (
      isMissingTableError(settingsRes.error) ||
      isMissingTableError(eventsRes.error) ||
      isMissingTableError(delivRes.error)
    ) {
      const local = readLocalStore();
      settings = local.settings;
      events = local.events;
      deliverables = local.deliverables;
    } else {
      if (settingsRes.data) {
        settings = {
          ...DEFAULT_POST_PRODUCTION_SETTINGS,
          ...settingsRes.data,
          default_deliverables: Array.isArray(settingsRes.data.default_deliverables)
            ? settingsRes.data.default_deliverables
            : DEFAULT_POST_PRODUCTION_SETTINGS.default_deliverables,
        };
      }
      events = (eventsRes.data ?? []) as PostProductionEventMeta[];
      deliverables = ((delivRes.data ?? []) as any[]).map((d) => ({
        ...d,
        status: normalizeDeliverableStatus(d.status),
        revision_history: Array.isArray(d.revision_history) ? d.revision_history : [],
      }));
    }
  } catch {
    const local = readLocalStore();
    settings = local.settings;
    events = local.events;
    deliverables = local.deliverables;
  }

  const validShootIds = new Set(params.shoots.map((s) => s.id));
  return {
    settings,
    events: events.filter((e) => validShootIds.has(e.shoot_id)),
    deliverables: deliverables
      .filter((d) => validShootIds.has(d.shoot_id))
      .map((d) => ({
        ...d,
        owner_member_id: null,
        submitted_by: null,
        approved_by: null,
      })),
  };
}
