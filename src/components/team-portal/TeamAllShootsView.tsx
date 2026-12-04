import { useMemo, useState } from "react";
import { CalendarDays, ChevronDown, Clock3, MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { Tables } from "@/integrations/supabase/types";
import { getEffectiveShootStatus } from "@/lib/shootStatus";
import { formatScheduleDate, formatTimingInterval } from "@/lib/scheduling";

type Shoot = Tables<"shoots">;

interface TeamAllShootsViewProps {
  shoots: Shoot[];
  loading?: boolean;
  externalQuery?: string;
}

function sanitizeNotesForTeam(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const cleaned = notes
    .replace(/\[Planned Crew:\s*\d+\]/gi, "")
    .replace(/\[Couple:\s*[^\]]+\]/gi, "")
    .replace(/\[Event Type:\s*[^\]]+\]/gi, "")
    .replace(/\[End Time:\s*[^\]]+\]/gi, "")
    .trim();
  return cleaned || null;
}

export function TeamAllShootsView({
  shoots,
  loading = false,
  externalQuery = "",
}: TeamAllShootsViewProps) {
  const [query, setQuery] = useState(externalQuery);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});

  const projects = useMemo(() => {
    const map = new Map<string, Shoot[]>();
    for (const shoot of shoots) {
      const name = (shoot.couple_name || (shoot as any)["shoot name"] || "Untitled Shoot").trim();
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(shoot);
    }

    const list: {
      id: string;
      name: string;
      events: Shoot[];
      earliestDate: string;
      latestDate: string;
      status: string;
      primaryLocation: string;
    }[] = [];

    map.forEach((events, key) => {
      const sorted = [...events].sort((a, b) => {
        const d = (a.event_date || "").localeCompare(b.event_date || "");
        if (d !== 0) return d;
        return (a.start_time || "").localeCompare(b.start_time || "");
      });
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      if (!first || !last) return;

      let status = "Upcoming";
      if (sorted.some((e) => getEffectiveShootStatus(e) === "In Progress")) {
        status = "In Progress";
      } else if (sorted.every((e) => getEffectiveShootStatus(e) === "Completed")) {
        status = "Completed";
      } else if (sorted.every((e) => getEffectiveShootStatus(e) === "Cancelled")) {
        status = "Cancelled";
      }

      list.push({
        id: key,
        name: (first.couple_name || (first as any)["shoot name"] || "Untitled Shoot").trim(),
        events: sorted,
        earliestDate: first.event_date || "",
        latestDate: last.event_date || "",
        status,
        primaryLocation: first.venue || first.location || "Location TBA",
      });
    });

    return list.sort((a, b) => a.earliestDate.localeCompare(b.earliestDate));
  }, [shoots]);

  const filteredProjects = useMemo(() => {
    const q = (query || externalQuery).trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      if (p.name.toLowerCase().includes(q)) return true;
      return p.events.some((e) =>
        `${e.event_type} ${e.location} ${e.venue || ""} ${e.event_date}`.toLowerCase().includes(q),
      );
    });
  }, [projects, statusFilter, query, externalQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, events, venues, or dates..."
            className="border-[#30282e] bg-[#0b0a0c] pl-9 text-sm text-[#f7f0ee]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["all", "Upcoming", "In Progress", "Completed"].map((st) => (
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

      {loading && shoots.length === 0 ? (
        <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
          Loading studio shoots...
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
          No projects or shoots match your current filters.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredProjects.map((project) => {
            const expanded = Boolean(expandedProjects[project.id]);
            return (
              <div
                key={project.id}
                className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedProjects((prev) => ({ ...prev, [project.id]: !prev[project.id] }))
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
                      {project.events.length} event(s) · {formatScheduleDate(project.earliestDate)}
                      {project.latestDate !== project.earliestDate
                        ? ` – ${formatScheduleDate(project.latestDate)}`
                        : ""}
                      {" · "}
                      {project.primaryLocation}
                    </p>
                  </div>
                  <ChevronDown
                    className={`size-5 text-[#b8adb2] transition-transform ${
                      expanded ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {expanded && (
                  <div className="space-y-3 border-t border-[#30282e] bg-[#100d10] p-5">
                    {project.events.map((ev) => {
                      const effectiveStatus = getEffectiveShootStatus(ev);
                      const cleanNotes = sanitizeNotesForTeam(ev.notes);
                      return (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-[#30282e] bg-[#151317] p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-serif text-base text-[#f7f0ee]">
                                  {ev.event_type}
                                </span>
                                <span className="rounded-full bg-[#1b181d] px-2.5 py-0.5 text-[10px] font-medium text-[#e7a0ad]">
                                  {effectiveStatus}
                                </span>
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-[#b8adb2]">
                                <span className="inline-flex items-center gap-1.5">
                                  <CalendarDays className="size-3.5 text-[#d9b98c]" />
                                  {formatScheduleDate(ev.event_date)}
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                  <Clock3 className="size-3.5 text-[#d9b98c]" />
                                  {formatTimingInterval(ev.start_time, ev.end_time)}
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                  <MapPin className="size-3.5 text-[#d9b98c]" />
                                  {ev.venue ? `${ev.venue} (${ev.location})` : ev.location}
                                </span>
                              </div>
                              {cleanNotes && (
                                <p className="mt-2 text-xs text-[#82767d]">{cleanNotes}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
