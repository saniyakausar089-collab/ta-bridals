import { useEffect, useMemo, useState } from "react";
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from "date-fns";
import { ChevronLeft, ChevronRight, ExternalLink, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_POST_PRODUCTION_SETTINGS,
  getDeliverablePriorityInfo,
  type PostProductionDeliverable,
  type PostProductionSettings,
  type Shoot,
} from "@/lib/postProduction";
import { loadTeamPostProductionReadOnly } from "@/lib/postProductionService";
import { getKolkataDateString } from "@/lib/shootStatus";
import {
  DaysRemainingLabel,
  PriorityBadge,
  StatusBadge,
} from "@/components/post-production/PostProductionShared";

interface TeamPostProductionCalendarViewProps {
  shoots: Shoot[];
  loadingStudioData?: boolean;
}

type CalendarMode = "month" | "week" | "day";

export function TeamPostProductionCalendarView({
  shoots,
  loadingStudioData = false,
}: TeamPostProductionCalendarViewProps) {
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<CalendarMode>("month");
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [settings, setSettings] = useState<PostProductionSettings>(DEFAULT_POST_PRODUCTION_SETTINGS);
  const [deliverables, setDeliverables] = useState<PostProductionDeliverable[]>([]);
  const [selectedEntry, setSelectedEntry] = useState<PostProductionDeliverable | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (loadingStudioData) return;
      setLoading(true);
      const data = await loadTeamPostProductionReadOnly({ shoots });
      if (!active) return;
      setSettings(data.settings);
      setDeliverables(data.deliverables.filter((d) => d.is_enabled && Boolean(d.deadline)));
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [shoots, loadingStudioData]);

  const todayStr = getKolkataDateString();
  const shootById = useMemo(() => new Map(shoots.map((s) => [s.id, s])), [shoots]);

  const navigatePrev = () => {
    if (mode === "month") setCursorDate((d) => subMonths(d, 1));
    else if (mode === "week") setCursorDate((d) => subWeeks(d, 1));
    else setCursorDate((d) => addDays(d, -1));
  };

  const navigateNext = () => {
    if (mode === "month") setCursorDate((d) => addMonths(d, 1));
    else if (mode === "week") setCursorDate((d) => addWeeks(d, 1));
    else setCursorDate((d) => addDays(d, 1));
  };

  const daysToRender = useMemo(() => {
    if (mode === "day") return [cursorDate];
    if (mode === "week") {
      const start = startOfWeek(cursorDate);
      return Array.from({ length: 7 }, (_, i) => addDays(start, i));
    }
    const monthStart = startOfMonth(cursorDate);
    const monthEnd = endOfMonth(monthStart);
    const gridStart = startOfWeek(monthStart);
    const gridEnd = endOfWeek(monthEnd);
    const cells: Date[] = [];
    let c = gridStart;
    while (c <= gridEnd) {
      cells.push(c);
      c = addDays(c, 1);
    }
    return cells;
  }, [mode, cursorDate]);

  if (loading || loadingStudioData) {
    return (
      <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-[#30282e] bg-[#151317] p-8">
        <div className="flex items-center gap-3 text-sm text-[#b8adb2]">
          <LoaderCircle className="size-5 animate-spin text-[#e7a0ad]" />
          <span>Loading Post-Production Calendar...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
              Post-Production Deadlines Only
            </p>
            <h3 className="font-serif text-xl text-[#f7f0ee]">
              {mode === "day"
                ? format(cursorDate, "EEEE, d MMMM yyyy")
                : format(cursorDate, "MMMM yyyy")}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-[#30282e] bg-[#0b0a0c] p-0.5">
              {(["month", "week", "day"] as CalendarMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-md px-2.5 py-1 text-xs capitalize transition-colors ${
                    mode === m
                      ? "bg-[#c56c7d] font-medium text-[#0b0a0c]"
                      : "text-[#b8adb2] hover:text-[#f7f0ee]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="outline"
                onClick={navigatePrev}
                aria-label="Previous period"
                className="border-[#30282e] bg-[#1b181d] text-[#f7f0ee]"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCursorDate(new Date())}
                className="border-[#30282e] bg-[#1b181d] text-xs text-[#e7a0ad]"
              >
                Today
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={navigateNext}
                aria-label="Next period"
                className="border-[#30282e] bg-[#1b181d] text-[#f7f0ee]"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>

        {mode === "day" ? (
          <div className="space-y-2.5">
            {(() => {
              const dayStr = format(cursorDate, "yyyy-MM-dd");
              const dayTasks = deliverables.filter((d) => d.deadline === dayStr);
              if (dayTasks.length === 0) {
                return (
                  <p className="py-8 text-center text-xs text-[#82767d]">
                    No post-production deliverable deadlines on this day.
                  </p>
                );
              }
              return dayTasks.map((t) => {
                const shoot = shootById.get(t.shoot_id);
                const pInfo = getDeliverablePriorityInfo(
                  t,
                  settings.approaching_warning_days,
                  todayStr,
                );
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedEntry(t)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#30282e] bg-[#1b181d] px-4 py-3 text-left hover:border-[#c56c7d]/40"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#f7f0ee]">
                        {shoot?.couple_name} · {shoot?.event_type} — {t.title}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <StatusBadge status={t.status} />
                        <PriorityBadge level={pInfo.level} isUrgent={t.is_urgent} />
                      </div>
                    </div>
                    <DaysRemainingLabel
                      daysRemaining={pInfo.daysRemaining}
                      isDelivered={t.status === "Delivered"}
                    />
                  </button>
                );
              });
            })()}
          </div>
        ) : (
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-[#30282e] bg-[#30282e]">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div
                key={d}
                className="bg-[#100d10] py-2 text-center text-[10px] font-semibold uppercase tracking-wider text-[#82767d]"
              >
                {d}
              </div>
            ))}
            {daysToRender.map((day) => {
              const dayStr = format(day, "yyyy-MM-dd");
              const inMonth = mode === "week" || isSameMonth(day, cursorDate);
              const dayTasks = deliverables.filter((d) => d.deadline === dayStr);
              return (
                <div
                  key={dayStr}
                  className={`min-h-[96px] bg-[#151317] p-1.5 ${inMonth ? "" : "opacity-40"}`}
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
                      const pInfo = getDeliverablePriorityInfo(
                        t,
                        settings.approaching_warning_days,
                        todayStr,
                      );
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedEntry(t)}
                          className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] ${
                            t.status === "Delivered"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : pInfo.isOverdue
                                ? "bg-rose-500/20 text-rose-200"
                                : pInfo.isApproaching
                                  ? "bg-amber-500/20 text-amber-200"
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
            })}
          </div>
        )}
      </div>

      {/* Read-Only Calendar Entry Detail Modal */}
      {selectedEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Deliverable details"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#30282e] bg-[#151317] p-6 text-[#f7f0ee]">
            <div className="flex items-start justify-between gap-3 border-b border-[#30282e] pb-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                  {shootById.get(selectedEntry.shoot_id)?.couple_name} ·{" "}
                  {shootById.get(selectedEntry.shoot_id)?.event_type}
                </p>
                <h3 className="mt-1 font-serif text-xl">{selectedEntry.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="rounded-lg p-1 text-[#b8adb2] hover:bg-[#242026]"
                aria-label="Close"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={selectedEntry.status} />
                <PriorityBadge
                  level={
                    getDeliverablePriorityInfo(
                      selectedEntry,
                      settings.approaching_warning_days,
                      todayStr,
                    ).level
                  }
                  isUrgent={selectedEntry.is_urgent}
                />
              </div>
              <p className="text-[#b8adb2]">
                Deadline: <span className="text-[#f7f0ee]">{selectedEntry.deadline}</span> · Progress:{" "}
                <span className="text-[#f7f0ee]">{selectedEntry.progress}%</span>
              </p>
              {selectedEntry.notes && (
                <p className="rounded-lg border border-[#30282e] bg-[#100d10] p-3 text-[#b8adb2]">
                  {selectedEntry.notes}
                </p>
              )}
              {selectedEntry.delivery_link && (
                <a
                  href={selectedEntry.delivery_link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-[#e7a0ad] hover:underline"
                >
                  <ExternalLink className="size-3.5" />
                  Open File / Drive Link
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
