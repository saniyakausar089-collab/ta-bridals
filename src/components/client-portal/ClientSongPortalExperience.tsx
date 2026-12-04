import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Disc3,
  ExternalLink,
  FileText,
  FolderHeart,
  Heart,
  Home,
  ListMusic,
  Music2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  Youtube,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractYouTubeVideoId } from "@/lib/songLibraryService";
import {
  WEDDING_EVENT_GROUPS,
  type ClientCustomSongRequest,
  type ClientProfile,
  type SongItem,
  type WeddingEventGroup,
} from "@/types/songLibrary";

type PortalTab = "home" | "categories" | "add-song" | "selected";

export interface ClientSongPortalExperienceProps {
  session: ClientProfile;
  songs: SongItem[];
  loadingSongs: boolean;
  selectedSongIds: Set<string>;
  onToggleSongSelect: (songId: string) => void;
  selectedLibraryFilter: string;
  onSelectLibraryFilter: (libId: string) => void;
  playingSongId: string | null;
  onTogglePlay: (song: SongItem) => void;
  activeYouTubeVideoId: string | null;
  onOpenYouTube: (videoId: string | null) => void;
  customSongRequests: ClientCustomSongRequest[];
  onAddCustomSong: (params: {
    songTitle: string;
    artistOrDetails?: string;
    eventGroup: WeddingEventGroup;
    youtubeUrl?: string;
    notes?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  clientSelectionNotes: string;
  onChangeNotes: (notes: string) => void;
  onSaveAllSelections: () => Promise<void>;
  savingSelections: boolean;
  selectionNotice: string;
}

export function ClientSongPortalExperience({
  session,
  songs,
  loadingSongs,
  selectedSongIds,
  onToggleSongSelect,
  selectedLibraryFilter,
  onSelectLibraryFilter,
  playingSongId,
  onTogglePlay,
  activeYouTubeVideoId,
  onOpenYouTube,
  customSongRequests,
  onAddCustomSong,
  clientSelectionNotes,
  onChangeNotes,
  onSaveAllSelections,
  savingSelections,
  selectionNotice,
}: ClientSongPortalExperienceProps) {
  const [activeTab, setActiveTab] = useState<PortalTab>("home");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");

  // Add Song state (Method A: YouTube, Method B: Manual)
  const [addMethod, setAddMethod] = useState<"youtube" | "manual">("youtube");
  const [ytUrl, setYtUrl] = useState("");
  const [ytTitle, setYtTitle] = useState("");
  const [ytArtist, setYtArtist] = useState("");
  const [ytLanguage, setYtLanguage] = useState("");
  const [ytEventGroup, setYtEventGroup] = useState<WeddingEventGroup>("Haldi");
  const [ytNotes, setYtNotes] = useState("");

  const [manTitle, setManTitle] = useState("");
  const [manArtist, setManArtist] = useState("");
  const [manLanguage, setManLanguage] = useState("");
  const [manAlbum, setManAlbum] = useState("");
  const [manUrl, setManUrl] = useState("");
  const [manEventGroup, setManEventGroup] = useState<WeddingEventGroup>("Haldi");
  const [manNotes, setManNotes] = useState("");

  const [submittingCustom, setSubmittingCustom] = useState(false);
  const [addMessage, setAddMessage] = useState<{ type: "error" | "success"; text: string } | null>(
    null,
  );

  const libraryFilteredSongs = useMemo(() => {
    if (selectedLibraryFilter === "all") return songs;
    return songs.filter((s) => s.libraryId === selectedLibraryFilter);
  }, [songs, selectedLibraryFilter]);

  const searchedSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return libraryFilteredSongs;
    return libraryFilteredSongs.filter((s) =>
      `${s.title} ${s.artist} ${s.eventGroup} ${(s.tags || []).join(" ")}`.toLowerCase().includes(q),
    );
  }, [libraryFilteredSongs, searchQuery]);

  // Top / Featured songs from actual library data (ordered by newest created_at, no fake stats)
  const topSongs = useMemo(() => {
    return [...libraryFilteredSongs]
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, 6);
  }, [libraryFilteredSongs]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of libraryFilteredSongs) {
      counts.set(s.eventGroup, (counts.get(s.eventGroup) ?? 0) + 1);
    }
    return counts;
  }, [libraryFilteredSongs]);

  const totalSelectedCount = selectedSongIds.size + customSongRequests.length;

  // Group selected library songs + custom requests by Wedding Event for "My Selected Songs"
  const groupedSelections = useMemo(() => {
    const map = new Map<
      string,
      {
        librarySongs: SongItem[];
        customSongs: ClientCustomSongRequest[];
      }
    >();

    for (const s of songs) {
      if (!selectedSongIds.has(s.id)) continue;
      if (!map.has(s.eventGroup)) {
        map.set(s.eventGroup, { librarySongs: [], customSongs: [] });
      }
      map.get(s.eventGroup)!.librarySongs.push(s);
    }

    for (const req of customSongRequests) {
      if (!map.has(req.eventGroup)) {
        map.set(req.eventGroup, { librarySongs: [], customSongs: [] });
      }
      map.get(req.eventGroup)!.customSongs.push(req);
    }

    return Array.from(map.entries());
  }, [songs, selectedSongIds, customSongRequests]);

  async function handleSubmitYouTube(e: React.FormEvent) {
    e.preventDefault();
    setAddMessage(null);
    const trimmedUrl = ytUrl.trim();
    const videoId = extractYouTubeVideoId(trimmedUrl);
    if (!videoId) {
      setAddMessage({
        type: "error",
        text: "Please enter a valid YouTube video or YouTube Music URL.",
      });
      return;
    }
    if (!ytTitle.trim()) {
      setAddMessage({
        type: "error",
        text: "Please enter the Song Name for this YouTube link.",
      });
      return;
    }

    const dup = customSongRequests.some(
      (r) =>
        r.eventGroup === ytEventGroup &&
        (r.songTitle.toLowerCase() === ytTitle.trim().toLowerCase() ||
          (r.youtubeUrl && r.youtubeUrl.trim() === trimmedUrl)),
    );
    if (dup) {
      setAddMessage({
        type: "error",
        text: "This song is already in your requests for this wedding event.",
      });
      return;
    }

    setSubmittingCustom(true);
    const artistDetails = [ytArtist.trim(), ytLanguage.trim() ? `Language: ${ytLanguage.trim()}` : ""]
      .filter(Boolean)
      .join(" · ");

    const res = await onAddCustomSong({
      songTitle: ytTitle.trim(),
      artistOrDetails: artistDetails || undefined,
      eventGroup: ytEventGroup,
      youtubeUrl: trimmedUrl,
      notes: ytNotes.trim() || undefined,
    });
    setSubmittingCustom(false);

    if (!res.success) {
      setAddMessage({ type: "error", text: res.error || "Failed to add song from YouTube." });
    } else {
      setAddMessage({
        type: "success",
        text: `Added "${ytTitle.trim()}" to ${ytEventGroup}!`,
      });
      setYtUrl("");
      setYtTitle("");
      setYtArtist("");
      setYtLanguage("");
      setYtNotes("");
    }
  }

  async function handleSubmitManual(e: React.FormEvent) {
    e.preventDefault();
    setAddMessage(null);
    if (!manTitle.trim()) {
      setAddMessage({ type: "error", text: "Please enter the Song Name." });
      return;
    }

    const dup = customSongRequests.some(
      (r) =>
        r.eventGroup === manEventGroup &&
        r.songTitle.toLowerCase() === manTitle.trim().toLowerCase(),
    );
    if (dup) {
      setAddMessage({
        type: "error",
        text: "This song is already in your requests for this wedding event.",
      });
      return;
    }

    setSubmittingCustom(true);
    const details = [
      manArtist.trim(),
      manLanguage.trim() ? `Language: ${manLanguage.trim()}` : "",
      manAlbum.trim() ? `Album: ${manAlbum.trim()}` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    const res = await onAddCustomSong({
      songTitle: manTitle.trim(),
      artistOrDetails: details || undefined,
      eventGroup: manEventGroup,
      youtubeUrl: manUrl.trim() || undefined,
      notes: manNotes.trim() || undefined,
    });
    setSubmittingCustom(false);

    if (!res.success) {
      setAddMessage({ type: "error", text: res.error || "Failed to add song." });
    } else {
      setAddMessage({
        type: "success",
        text: `Added "${manTitle.trim()}" to ${manEventGroup}!`,
      });
      setManTitle("");
      setManArtist("");
      setManLanguage("");
      setManAlbum("");
      setManUrl("");
      setManNotes("");
    }
  }

  function renderSongCard(song: SongItem) {
    const isSelected = selectedSongIds.has(song.id);
    return (
      <div
        key={song.id}
        className={`group flex flex-col justify-between rounded-2xl border p-4 transition-all ${
          isSelected
            ? "border-[#c56c7d]/70 bg-[#762d40]/20 shadow-[0_0_24px_rgba(197,108,125,0.18)]"
            : "border-[#30282e] bg-[#151317] hover:border-[#c56c7d]/40 hover:bg-[#1b181d]"
        }`}
      >
        <div>
          <div className="flex items-start gap-3">
            {song.youtubeVideoId ? (
              <button
                type="button"
                onClick={() => onOpenYouTube(song.youtubeVideoId!)}
                className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-[#30282e]"
                title="Play YouTube video"
              >
                {song.thumbnailUrl ? (
                  <img
                    src={song.thumbnailUrl}
                    alt={song.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-red-600 text-white">
                    <Youtube className="size-5" />
                  </div>
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-85 transition-opacity group-hover:opacity-100">
                  <Play className="size-4 text-white" />
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onTogglePlay(song)}
                className={`flex size-14 shrink-0 items-center justify-center rounded-xl border border-[#30282e] transition-colors ${
                  playingSongId === song.id
                    ? "bg-[#c56c7d] text-[#0b0a0c]"
                    : "bg-[#100d10] text-[#e7a0ad] hover:bg-[#242026]"
                }`}
                title="Play audio preview"
              >
                <Disc3 className={`size-6 ${playingSongId === song.id ? "animate-spin" : ""}`} />
              </button>
            )}

            <div className="min-w-0 flex-1">
              <p className="truncate font-serif text-base text-[#f7f0ee]">{song.title}</p>
              <p className="mt-0.5 truncate text-xs text-[#b8adb2]">
                {song.artist || "Studio Curated"}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-[#30282e] bg-[#100d10] px-2 py-0.5 text-[10px] text-[#d9b98c]">
                  {song.eventGroup}
                </span>
                {song.youtubeUrl && (
                  <a
                    href={song.youtubeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] text-[#e7a0ad] hover:underline"
                  >
                    <Youtube className="size-3" /> YouTube
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#30282e]/60 pt-3">
          <span className="text-[11px] text-[#82767d]">
            {song.durationFormatted && song.durationFormatted !== "0:00"
              ? song.durationFormatted
              : "Audio / Reference"}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => onToggleSongSelect(song.id)}
            className={
              isSelected
                ? "h-8 bg-emerald-600/20 text-xs text-emerald-200 border border-emerald-500/40 hover:bg-emerald-600/30"
                : "h-8 bg-[#c56c7d] text-xs text-[#0b0a0c] hover:bg-[#e7a0ad]"
            }
          >
            {isSelected ? (
              <>
                <CheckCircle2 className="mr-1 size-3.5" />
                Selected
              </>
            ) : (
              <>
                <Plus className="mr-1 size-3.5" />
                Add to My Selection
              </>
            )}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Portal Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Client Song Portal Navigation">
          {[
            { id: "home" as PortalTab, label: "Home", icon: Home },
            { id: "categories" as PortalTab, label: "Song Categories", icon: ListMusic },
            { id: "add-song" as PortalTab, label: "Add Your Own Song", icon: Plus },
            {
              id: "selected" as PortalTab,
              label: `My Selected Songs (${totalSelectedCount})`,
              icon: FolderHeart,
            },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                activeTab === id
                  ? "bg-[#762d40]/60 text-[#e7a0ad] border border-[#c56c7d]/40"
                  : "text-[#b8adb2] hover:bg-[#1b181d] hover:text-[#f7f0ee]"
              }`}
            >
              <Icon className="size-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <Button
          type="button"
          size="sm"
          disabled={savingSelections}
          onClick={() => void onSaveAllSelections()}
          className="bg-[#c56c7d] text-xs font-medium text-[#0b0a0c] hover:bg-[#e7a0ad]"
        >
          <Heart className="mr-1.5 size-3.5" />
          {savingSelections ? "Saving..." : `Save Soundtrack (${totalSelectedCount})`}
        </Button>
      </div>

      {selectionNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{selectionNotice}</span>
        </div>
      )}

      {/* Embedded YouTube Preview Player */}
      {activeYouTubeVideoId && (
        <div className="rounded-2xl border border-[#30282e] bg-[#0b0a0c] p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#d9b98c]">
              <Youtube className="size-4 text-red-500" />
              Song Preview Player
            </span>
            <button
              type="button"
              onClick={() => onOpenYouTube(null)}
              className="rounded-lg p-1 text-[#b8adb2] hover:bg-[#1b181d] hover:text-[#f7f0ee]"
              aria-label="Close player"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="mx-auto aspect-video w-full max-w-2xl overflow-hidden rounded-xl border border-[#30282e]">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${activeYouTubeVideoId}?autoplay=1`}
              title="Wedding Song Video"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
        </div>
      )}

      {/* 1. CLIENT PORTAL HOME */}
      {activeTab === "home" && (
        <div className="space-y-6">
          {/* Welcome Banner */}
          <section className="relative overflow-hidden rounded-2xl border border-[#30282e] bg-gradient-to-br from-[#1b1216] via-[#151317] to-[#100d10] p-6 sm:p-8">
            <div className="max-w-2xl">
              <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#d9b98c]">
                TA BRIDALS · WEDDING MUSIC CURATION
              </p>
              <h2 className="mt-2 font-serif text-3xl text-[#f7f0ee] sm:text-4xl">
                Welcome, {session.fullName}
                {session.partnerName ? ` & ${session.partnerName}` : ""}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#b8adb2]">
                Discover curated soundtracks for every celebration, add your favorite YouTube or
                custom tracks, and organize your wedding playlist event by event.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search songs, artists, or wedding events..."
                    className="border-[#30282e] bg-[#0b0a0c] pl-9 text-xs text-[#f7f0ee]"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveTab("selected")}
                  className="border-[#c56c7d]/40 bg-[#762d40]/30 text-xs text-[#e7a0ad]"
                >
                  <FolderHeart className="mr-1.5 size-3.5" />
                  Selected Songs ({totalSelectedCount})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveTab("add-song")}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#d9b98c]"
                >
                  <Plus className="mr-1.5 size-3.5" />
                  Add From YouTube / Manual
                </Button>
              </div>
            </div>
            <Sparkles className="pointer-events-none absolute bottom-6 right-6 hidden size-8 text-[#d9b98c]/50 sm:block" />
          </section>

          {/* Search Results when typing on Home */}
          {searchQuery.trim() ? (
            <section className="space-y-3">
              <h3 className="font-serif text-xl text-[#f7f0ee]">
                Search Results ({searchedSongs.length})
              </h3>
              {searchedSongs.length === 0 ? (
                <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                  No matching songs found in your assigned libraries. Try adding it via &quot;Add
                  Your Own Song&quot;.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {searchedSongs.map(renderSongCard)}
                </div>
              )}
            </section>
          ) : (
            <>
              {/* Quick Event Categories */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                      Browse By Celebration
                    </p>
                    <h3 className="font-serif text-xl text-[#f7f0ee]">Wedding Song Categories</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("categories")}
                    className="text-xs text-[#e7a0ad] hover:underline"
                  >
                    Explore all &rarr;
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
                  {WEDDING_EVENT_GROUPS.filter((g) => (categoryCounts.get(g) ?? 0) > 0)
                    .slice(0, 6)
                    .map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setActiveCategory(cat);
                          setActiveTab("categories");
                        }}
                        className="rounded-xl border border-[#30282e] bg-[#151317] p-3.5 text-left transition-colors hover:border-[#c56c7d]/40 hover:bg-[#1b181d]"
                      >
                        <p className="truncate font-serif text-sm text-[#f7f0ee]">{cat}</p>
                        <p className="mt-1 text-[11px] text-[#82767d]">
                          {categoryCounts.get(cat) ?? 0} song(s)
                        </p>
                      </button>
                    ))}
                </div>
              </section>

              {/* Top / Recently Added Songs */}
              <section className="space-y-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                    Curated For Your Wedding
                  </p>
                  <h3 className="font-serif text-xl text-[#f7f0ee]">
                    Top &amp; Recently Added Songs
                  </h3>
                </div>

                {loadingSongs ? (
                  <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                    Loading your curated soundtrack library...
                  </div>
                ) : topSongs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                    No songs have been added to your assigned library yet. You can add your own
                    favorites from YouTube or manually!
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {topSongs.map(renderSongCard)}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* 2. SONG CATEGORIES */}
      {activeTab === "categories" && (
        <div className="space-y-4">
          {session.assignedLibraryIds && session.assignedLibraryIds.length > 1 && (
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#30282e] bg-[#151317] p-2">
              <button
                type="button"
                onClick={() => onSelectLibraryFilter("all")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                  selectedLibraryFilter === "all"
                    ? "bg-[#762d40] text-[#f7f0ee]"
                    : "text-[#b8adb2] hover:bg-[#1b181d]"
                }`}
              >
                All Libraries ({songs.length})
              </button>
              {session.assignedLibraryIds.map((libId, idx) => (
                <button
                  key={libId}
                  type="button"
                  onClick={() => onSelectLibraryFilter(libId)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                    selectedLibraryFilter === libId
                      ? "bg-[#762d40] text-[#f7f0ee]"
                      : "text-[#b8adb2] hover:bg-[#1b181d]"
                  }`}
                >
                  {session.assignedLibraryNames?.[idx] || `Library ${idx + 1}`}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search within categories..."
                className="border-[#30282e] bg-[#0b0a0c] pl-9 text-xs text-[#f7f0ee]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveCategory("all")}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                activeCategory === "all"
                  ? "bg-[#c56c7d] text-[#0b0a0c]"
                  : "border border-[#30282e] bg-[#151317] text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              All Events
            </button>
            {WEDDING_EVENT_GROUPS.map((grp) => {
              const count = categoryCounts.get(grp) ?? 0;
              if (count === 0) return null;
              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setActiveCategory(grp)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeCategory === grp
                      ? "bg-[#c56c7d] text-[#0b0a0c]"
                      : "border border-[#30282e] bg-[#151317] text-[#b8adb2] hover:text-[#f7f0ee]"
                  }`}
                >
                  {grp} ({count})
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {searchedSongs
              .filter((s) => activeCategory === "all" || s.eventGroup === activeCategory)
              .map(renderSongCard)}
          </div>
        </div>
      )}

      {/* 3. ADD YOUR OWN SONG (YouTube + Manual) */}
      {activeTab === "add-song" && (
        <div className="mx-auto max-w-2xl space-y-5 rounded-2xl border border-[#30282e] bg-[#151317] p-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
              Personalize Your Soundtrack
            </p>
            <h3 className="mt-1 font-serif text-2xl text-[#f7f0ee]">Add Your Own Song</h3>
            <p className="mt-1 text-xs text-[#b8adb2]">
              Submit songs not yet in the library using a YouTube link or manual song details.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#30282e] bg-[#0b0a0c] p-1">
            <button
              type="button"
              onClick={() => {
                setAddMethod("youtube");
                setAddMessage(null);
              }}
              className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                addMethod === "youtube"
                  ? "bg-[#762d40] text-[#f7f0ee]"
                  : "text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              Add Song from YouTube
            </button>
            <button
              type="button"
              onClick={() => {
                setAddMethod("manual");
                setAddMessage(null);
              }}
              className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                addMethod === "manual"
                  ? "bg-[#762d40] text-[#f7f0ee]"
                  : "text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              Add Song Details Manually
            </button>
          </div>

          {addMessage && (
            <div
              role="alert"
              className={`rounded-xl border px-4 py-3 text-xs ${
                addMessage.type === "error"
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                  : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              }`}
            >
              {addMessage.text}
            </div>
          )}

          {addMethod === "youtube" ? (
            <form onSubmit={(e) => void handleSubmitYouTube(e)} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                  YouTube or YouTube Music URL *
                </label>
                <Input
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  required
                  className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Song Name *
                  </label>
                  <Input
                    value={ytTitle}
                    onChange={(e) => setYtTitle(e.target.value)}
                    placeholder="e.g. Din Shagna Da"
                    required
                    className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Artist Name
                  </label>
                  <Input
                    value={ytArtist}
                    onChange={(e) => setYtArtist(e.target.value)}
                    placeholder="e.g. Jasleen Royal"
                    className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Language (Optional)
                  </label>
                  <Input
                    value={ytLanguage}
                    onChange={(e) => setYtLanguage(e.target.value)}
                    placeholder="e.g. Hindi / Punjabi / English"
                    className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Wedding Event / Category *
                  </label>
                  <select
                    aria-label="YouTube Wedding Event"
                    value={ytEventGroup}
                    onChange={(e) => setYtEventGroup(e.target.value as WeddingEventGroup)}
                    className="h-9 w-full rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#f7f0ee]"
                  >
                    {WEDDING_EVENT_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                  Special Timing / Notes (Optional)
                </label>
                <Input
                  value={ytNotes}
                  onChange={(e) => setYtNotes(e.target.value)}
                  placeholder="e.g. Play from 0:45 for bridal entry"
                  className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                />
              </div>
              <Button
                type="submit"
                disabled={submittingCustom}
                className="w-full bg-[#c56c7d] text-xs font-medium text-[#0b0a0c] hover:bg-[#e7a0ad]"
              >
                <Youtube className="mr-1.5 size-4" />
                {submittingCustom ? "Submitting..." : "Add Song from YouTube"}
              </Button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleSubmitManual(e)} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Song Name *
                  </label>
                  <Input
                    value={manTitle}
                    onChange={(e) => setManTitle(e.target.value)}
                    placeholder="e.g. Kudmayi"
                    required
                    className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Artist Name
                  </label>
                  <Input
                    value={manArtist}
                    onChange={(e) => setManArtist(e.target.value)}
                    placeholder="e.g. Shahid Mallya"
                    className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Language
                  </label>
                  <Input
                    value={manLanguage}
                    onChange={(e) => setManLanguage(e.target.value)}
                    placeholder="e.g. Hindi / Urdu"
                    className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Album (Optional)
                  </label>
                  <Input
                    value={manAlbum}
                    onChange={(e) => setManAlbum(e.target.value)}
                    placeholder="Album or movie name"
                    className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Wedding Event / Category *
                  </label>
                  <select
                    aria-label="Manual Wedding Event"
                    value={manEventGroup}
                    onChange={(e) => setManEventGroup(e.target.value as WeddingEventGroup)}
                    className="h-9 w-full rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#f7f0ee]"
                  >
                    {WEDDING_EVENT_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    YouTube Link (Optional)
                  </label>
                  <Input
                    value={manUrl}
                    onChange={(e) => setManUrl(e.target.value)}
                    placeholder="https://youtube.com/..."
                    className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                  Additional Notes (Optional)
                </label>
                <Input
                  value={manNotes}
                  onChange={(e) => setManNotes(e.target.value)}
                  placeholder="Special instructions for the editor..."
                  className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
                />
              </div>
              <Button
                type="submit"
                disabled={submittingCustom}
                className="w-full bg-[#c56c7d] text-xs font-medium text-[#0b0a0c] hover:bg-[#e7a0ad]"
              >
                <Plus className="mr-1.5 size-4" />
                {submittingCustom ? "Submitting..." : "Submit Song Details"}
              </Button>
            </form>
          )}
        </div>
      )}

      {/* 4. MY SELECTED SONGS */}
      {activeTab === "selected" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                {session.fullName}
                {session.partnerName ? ` & ${session.partnerName}` : ""} · Wedding Soundtrack
              </p>
              <h3 className="mt-1 font-serif text-2xl text-[#f7f0ee]">
                My Selected Songs ({totalSelectedCount})
              </h3>
            </div>
            <Button
              type="button"
              disabled={savingSelections}
              onClick={() => void onSaveAllSelections()}
              className="bg-[#c56c7d] text-xs font-medium text-[#0b0a0c] hover:bg-[#e7a0ad]"
            >
              {savingSelections ? "Saving..." : "Save Selections to Studio"}
            </Button>
          </div>

          {groupedSelections.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#30282e] bg-[#151317] p-10 text-center">
              <Music2 className="mx-auto size-8 text-[#82767d]" />
              <p className="mt-3 text-sm font-medium text-[#f7f0ee]">
                You haven&apos;t selected any songs yet.
              </p>
              <p className="mt-1 text-xs text-[#82767d]">
                Browse categories or add your own songs from YouTube to build your event-wise
                playlist.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedSelections.map(([eventName, group]) => (
                <section
                  key={eventName}
                  className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]"
                >
                  <div className="border-b border-[#30282e] bg-[#100d10] px-5 py-3 flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
                      {eventName}
                    </h4>
                    <span className="text-[11px] text-[#82767d]">
                      {group.librarySongs.length + group.customSongs.length} song(s)
                    </span>
                  </div>
                  <div className="divide-y divide-[#242026]">
                    {group.librarySongs.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                      >
                        <div>
                          <p className="font-medium text-[#f7f0ee]">{s.title}</p>
                          <p className="text-[#b8adb2]">
                            {s.artist || "Studio Library"} · {s.eventGroup}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {s.youtubeUrl && (
                            <a
                              href={s.youtubeUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-[#30282e] bg-[#1b181d] px-2.5 py-1 text-[11px] text-[#e7a0ad]"
                            >
                              <ExternalLink className="size-3" /> Link
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onToggleSongSelect(s.id)}
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                            aria-label={`Remove ${s.title}`}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {group.customSongs.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-[#f7f0ee]">{req.songTitle}</p>
                            <span className="rounded-full border border-[#c56c7d]/40 bg-[#762d40]/40 px-2 py-0.5 text-[10px] text-[#e7a0ad]">
                              Client Added
                            </span>
                          </div>
                          {req.artistOrDetails && (
                            <p className="text-[#b8adb2]">{req.artistOrDetails}</p>
                          )}
                          {req.notes && <p className="text-[11px] text-[#82767d]">{req.notes}</p>}
                        </div>
                        {req.youtubeUrl && (
                          <a
                            href={req.youtubeUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#30282e] bg-[#1b181d] px-2.5 py-1 text-[11px] text-[#e7a0ad]"
                          >
                            <Youtube className="size-3" /> Reference
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-5">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#f7f0ee]">
              <FileText className="size-3.5 text-[#d9b98c]" />
              <span>Special Instructions / Music Notes for the Studio (Optional)</span>
            </label>
            <Input
              value={clientSelectionNotes}
              onChange={(e) => onChangeNotes(e.target.value)}
              placeholder="e.g. Soft acoustic for dinner, high energy for Sangeet..."
              className="border-[#30282e] bg-[#0b0a0c] text-xs text-[#f7f0ee]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
