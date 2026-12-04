import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ExternalLink, LoaderCircle, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  buildPostProductionProjects,
  DEFAULT_POST_PRODUCTION_SETTINGS,
  getDeliverablePriorityInfo,
  type PostProductionDeliverable,
  type PostProductionEventMeta,
  type PostProductionSettings,
  type Shoot,
} from "@/lib/postProduction";
import { loadTeamPostProductionReadOnly } from "@/lib/postProductionService";
import { getKolkataDateString } from "@/lib/shootStatus";
import {
  DaysRemainingLabel,
  StatusBadge,
} from "@/components/post-production/PostProductionShared";

interface TeamPostProductionViewProps {
  shoots: Shoot[];
  loadingStudioData?: boolean;
  externalQuery?: string;
}

export function TeamPostProductionView({
  shoots,
  loadingStudioData = false,
  externalQuery = "",
}: TeamPostProductionViewProps) {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<PostProductionSettings>(DEFAULT_POST_PRODUCTION_SETTINGS);
  const [eventMetas, setEventMetas] = useState<PostProductionEventMeta[]>([]);
  const [deliverables, setDeliverables] = useState<PostProductionDeliverable[]>([]);
  const [query, setQuery] = useState(externalQuery);
  const [statusFilter, setStatusFilter] = useState("all");
  const [expandedProjectIds, setExpandedProjectIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setQuery(externalQuery);
  }, [externalQuery]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (loadingStudioData) return;
      setLoading(true);
      const data = await loadTeamPostProductionReadOnly({ shoots });
      if (!active) return;
      setSettings(data.settings);
      setEventMetas(data.events);
      setDeliverables(data.deliverables);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [shoots, loadingStudioData]);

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

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      if (p.name.toLowerCase().includes(q)) return true;
      return p.events.some((ev) =>
        `${ev.shoot.event_type} ${ev.shoot.event_date} ${ev.enabledDeliverables.map((d) => d.title).join(" ")}`
          .toLowerCase()
          .includes(q),
      );
    });
  }, [projects, statusFilter, query]);

  if (loading || loadingStudioData) {
    return (
      <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-[#30282e] bg-[#151317] p-8">
        <div className="flex items-center gap-3 text-sm text-[#b8adb2]">
          <LoaderCircle className="size-5 animate-spin text-[#e7a0ad]" />
          <span>Loading Post-Production status...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, events, or deliverables..."
            className="border-[#30282e] bg-[#0b0a0c] pl-9 text-sm text-[#f7f0ee]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["all", "Active Production", "Overdue", "Upcoming", "Completed"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === st
                  ? "bg-[#c56c7d] text-[#0b0a0c]"
                  : "border border-[#30282e] bg-[#1b181d] text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              {st === "all" ? "All Projects" : st}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {filteredProjects.map((project) => {
          const isExpanded = Boolean(expandedProjectIds[project.id]);
          return (
            <div
              key={project.id}
              className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]"
            >
              <button
                type="button"
                onClick={() =>
                  setExpandedProjectIds((prev) => ({ ...prev, [project.id]: !prev[project.id] }))
                }
                className="flex w-full flex-wrap items-center justify-between gap-4 p-5 text-left transition-colors hover:bg-[#1b181d]"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="font-serif text-xl text-[#f7f0ee]">{project.name}</h3>
                    <span className="rounded-full border border-[#30282e] bg-[#100d10] px-2.5 py-0.5 text-[11px] font-medium text-[#d9b98c]">
                      {project.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#82767d]">
                    {project.events.length} event(s) · {project.activeEventsCount} active ·{" "}
                    {project.upcomingEventsCount} upcoming
                    {project.nearestDeadline ? ` · Nearest deadline: ${project.nearestDeadline}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-5">
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-wider text-[#82767d]">
                      Overall Progress
                    </p>
                    <p className="text-sm font-semibold text-[#e7a0ad]">
                      {project.productionProgressPct}% ({project.deliveredCount}/
                      {project.totalEnabledDeliverables})
                    </p>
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
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#30282e] pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-serif text-base text-[#f7f0ee]">
                              {ev.shoot.event_type}
                            </span>
                            <span className="text-xs text-[#82767d]">
                              {ev.shoot.event_date} · {ev.shoot.venue || ev.shoot.location}
                            </span>
                            <span className="rounded-full bg-[#1b181d] px-2 py-0.5 text-[10px] font-medium text-[#e7a0ad]">
                              {ev.eventProductionStatus}
                            </span>
                          </div>
                          {ev.productionActive ? (
                            <p className="mt-1 text-xs text-[#b8adb2]">
                              Event Progress: {ev.completionPct}% · Deadline:{" "}
                              {ev.deadline || "TBA"}
                            </p>
                          ) : (
                            <p className="mt-1 text-xs text-[#82767d]">
                              Upcoming event — production deliverables activate after event completion.
                            </p>
                          )}
                        </div>
                        {ev.productionActive && (
                          <DaysRemainingLabel
                            daysRemaining={ev.daysRemaining}
                            isDelivered={ev.eventProductionStatus === "Completed"}
                          />
                        )}
                      </div>

                      {ev.productionActive && (
                        <div className="mt-3 grid gap-2.5 md:grid-cols-2">
                          {ev.enabledDeliverables.map((deliv) => {
                            const pInfo = getDeliverablePriorityInfo(
                              deliv,
                              settings.approaching_warning_days,
                              todayStr,
                            );
                            const approvalLabel =
                              deliv.status === "Delivered"
                                ? "Approved & Delivered"
                                : deliv.status === "Approved"
                                  ? "Approved"
                                  : deliv.status === "Submitted for Review"
                                    ? "Pending Approval"
                                    : deliv.status === "Changes Requested"
                                      ? "Changes Requested"
                                      : "Not Submitted";
                            return (
                              <div
                                key={deliv.id}
                                className="rounded-xl border border-[#30282e] bg-[#1b181d] p-3.5 text-xs"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-medium text-[#f7f0ee]">{deliv.title}</span>
                                  <StatusBadge status={deliv.status} />
                                </div>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#b8adb2]">
                                  <span>Deadline: {deliv.deadline || "TBA"}</span>
                                  <DaysRemainingLabel
                                    daysRemaining={pInfo.daysRemaining}
                                    isDelivered={deliv.status === "Delivered"}
                                  />
                                </div>
                                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#82767d]">
                                  <span>Approval: {approvalLabel}</span>
                                  <span>Progress: {deliv.progress}%</span>
                                </div>
                                {deliv.notes && (
                                  <p className="mt-2 text-[11px] text-[#b8adb2]">
                                    Notes: {deliv.notes}
                                  </p>
                                )}
                                {deliv.delivery_link && (
                                  <a
                                    href={deliv.delivery_link}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="mt-2 inline-flex items-center gap-1 text-[11px] text-[#e7a0ad] hover:underline"
                                  >
                                    <ExternalLink className="size-3" />
                                    Open File / Drive Link
                                  </a>
                                )}
                              </div>
                            );
                          })}
                          {ev.enabledDeliverables.length === 0 && (
                            <p className="text-xs text-[#82767d]">
                              No deliverables initialized for this event yet.
                            </p>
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

        {filteredProjects.length === 0 && (
          <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-sm text-[#82767d]">
            No post-production projects match your search.
          </div>
        )}
      </div>
    </div>
  );
}
