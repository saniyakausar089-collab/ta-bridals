import { useEffect, useMemo, useState } from "react";
import { ExternalLink, LoaderCircle, Music2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  fetchTeamClientSongSelections,
  type TeamClientSongSelectionItem,
} from "@/lib/teamSongLibrary";

export function TeamSongLibraryView() {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<TeamClientSongSelectionItem[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const res = await fetchTeamClientSongSelections();
      if (!active) return;
      setItems(res.items);
      setError(res.error || "");
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const groupedByClient = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (!q) return true;
      return `${item.clientName} ${item.partnerName || ""} ${item.eventGroup} ${item.songTitle} ${item.artistName || ""}`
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
  }, [items, query]);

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
                            <p className="truncate font-medium text-[#f7f0ee]">{song.songTitle}</p>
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
