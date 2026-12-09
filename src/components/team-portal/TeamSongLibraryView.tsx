import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, LoaderCircle, Music2, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchTeamClientSongSelections,
  type TeamClientSongSelectionItem,
} from "@/lib/teamSongLibrary";
import { SELECTION_PURPOSES } from "@/types/songLibrary";

export function TeamSongLibraryView() {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<TeamClientSongSelectionItem[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [purposeFilter, setPurposeFilter] = useState<string>("all");

  const [refreshing, setRefreshing] = useState(false);

  const loadSelections = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    const res = await fetchTeamClientSongSelections();
    setItems(res.items);
    setError(res.error || "");
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadSelections(false);
  }, [loadSelections]);

  const groupedByClient = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (purposeFilter !== "all" && item.purpose !== purposeFilter) return false;
      if (!q) return true;
      return `${item.clientName} ${item.partnerName || ""} ${item.eventGroup} ${item.purpose} ${item.songTitle} ${item.artistName || ""}`
        .toLowerCase()
        .includes(q);
    });

    const map = new Map<
      string,
      {
        clientId: string;
        clientName: string;
        partnerName: string | null;
        weddingDate: string | null;
        events: Map<string, TeamClientSongSelectionItem[]>;
      }
    >();

    for (const item of filtered) {
      if (!map.has(item.clientId)) {
        map.set(item.clientId, {
          clientId: item.clientId,
          clientName: item.clientName,
          partnerName: item.partnerName,
          weddingDate: item.weddingDate,
          events: new Map(),
        });
      }
      const group = map.get(item.clientId)!;
      if (!group.events.has(item.eventGroup)) {
        group.events.set(item.eventGroup, []);
      }
      group.events.get(item.eventGroup)!.push(item);
    }

    return Array.from(map.values());
  }, [items, query, purposeFilter]);

  if (loading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-[#30282e] bg-[#151317] p-8">
        <div className="flex items-center gap-3 text-sm text-[#b8adb2]">
          <LoaderCircle className="size-5 animate-spin text-[#e7a0ad]" />
          <span>Loading client song selections...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4">
        <div className="flex items-center gap-2 text-xs text-[#b8adb2]">
          <Music2 className="size-4 text-[#e7a0ad]" />
          <span>Client-Selected Wedding Songs (Read-Only)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={refreshing}
            onClick={() => void loadSelections(true)}
            className="h-9 border-[#30282e] bg-[#0b0a0c] text-xs !text-[#e7a0ad] hover:bg-[#1b181d]"
          >
            <RefreshCw className={`mr-1.5 size-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <select
            aria-label="Filter by purpose"
            value={purposeFilter}
            onChange={(e) => setPurposeFilter(e.target.value)}
            className="h-9 rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#d9b98c]"
          >
            <option value="all">All Purposes</option>
            {SELECTION_PURPOSES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search client, event, or song..."
              className="border-[#30282e] bg-[#0b0a0c] pl-9 text-xs text-[#f7f0ee]"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {error}
        </div>
      )}

      {groupedByClient.length === 0 ? (
        <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-10 text-center">
          <Music2 className="mx-auto size-8 text-[#82767d]" />
          <p className="mt-3 text-sm font-medium text-[#f7f0ee]">
            No songs selected by the client yet.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByClient.map((client) => (
            <div
              key={client.clientId}
              className="rounded-2xl border border-[#30282e] bg-[#151317] p-5"
            >
              <div className="border-b border-[#30282e] pb-3">
                <h3 className="font-serif text-xl text-[#f7f0ee]">
                  {client.clientName}
                  {client.partnerName ? ` & ${client.partnerName}` : ""}
                </h3>
                {client.weddingDate && (
                  <p className="mt-0.5 text-xs text-[#82767d]">
                    Wedding Date: {client.weddingDate}
                  </p>
                )}
              </div>

              <div className="mt-4 space-y-4">
                {Array.from(client.events.entries()).map(([eventName, songs]) => (
                  <div key={eventName} className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#d9b98c]">
                      {eventName} ({songs.length})
                    </p>
                    <div className="grid gap-2 md:grid-cols-2">
                      {songs.map((song) => (
                        <div
                          key={song.selectionId}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[#30282e] bg-[#100d10] p-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate font-medium text-[#f7f0ee]">{song.songTitle}</p>
                              <span className="rounded-full border border-[#c56c7d]/40 bg-[#762d40]/30 px-2 py-0.5 text-[10px] text-[#e7a0ad]">
                                {song.purpose}
                              </span>
                            </div>
                            {song.artistName && (
                              <p className="mt-0.5 truncate text-[#b8adb2]">{song.artistName}</p>
                            )}
                            {song.notes && (
                              <p className="mt-1 text-[11px] text-[#82767d]">{song.notes}</p>
                            )}
                          </div>
                          {song.referenceUrl && (
                            <a
                              href={song.referenceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#30282e] bg-[#1b181d] px-2.5 py-1 text-[11px] text-[#e7a0ad] hover:bg-[#242026]"
                            >
                              <ExternalLink className="size-3" />
                              Listen
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
