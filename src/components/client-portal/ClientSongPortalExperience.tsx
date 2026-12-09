import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Disc3,
  ExternalLink,
  FileText,
  Film,
  FolderHeart,
  Heart,
  Home,
  Languages,
  Library,
  ListMusic,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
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
  SELECTION_PURPOSES,
  WEDDING_EVENT_GROUPS,
  type ClientCustomSongRequest,
  type ClientProfile,
  type ClientSongSelectionItem,
  type SelectionPurpose,
  type SongItem,
  type SongLibraryRecord,
  type WeddingEventGroup,
} from "@/types/songLibrary";

type PortalTab = "home" | "categories" | "youtube-search" | "add-song" | "selected";

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

const CATEGORY_GRADIENTS = [
  "from-[#4a1c2a] via-[#261219] to-[#100d10]",
  "from-[#3d2b18] via-[#221712] to-[#100d10]",
  "from-[#1f3329] via-[#131d19] to-[#100d10]",
  "from-[#331c3d] via-[#1c1222] to-[#100d10]",
  "from-[#3b2029] via-[#201319] to-[#100d10]",
  "from-[#262b3d] via-[#161822] to-[#100d10]",
] as const;

function getCategoryGradient(category: string): string {
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_GRADIENTS[hash % CATEGORY_GRADIENTS.length] ?? CATEGORY_GRADIENTS[0];
}

export interface ClientSongPortalExperienceProps {
  session: ClientProfile;
  songs: SongItem[];
  libraries?: SongLibraryRecord[];
  librariesError?: string;
  loadingSongs: boolean;
  onRefreshSongs?: () => void;
  selections?: ClientSongSelectionItem[];
  onAddSelection?: (
    songId: string,
    eventGroup: WeddingEventGroup,
    purpose: SelectionPurpose,
  ) => { added: boolean; duplicate?: boolean };
  onUpdateSelection?: (
    oldItem: { songId: string; eventGroup: WeddingEventGroup; purpose: SelectionPurpose },
    nextEventGroup: WeddingEventGroup,
    nextPurpose: SelectionPurpose,
  ) => { updated: boolean; duplicate?: boolean };
  onRemoveSelection?: (
    songId: string,
    eventGroup: WeddingEventGroup,
    purpose: SelectionPurpose,
  ) => void;
  selectedSongIds: Set<string>;
  onToggleSongSelect: (songId: string) => void;
  selectedLibraryFilter: string;
  onSelectLibraryFilter: (libId: string) => void;
  playingSongId: string | null;
  isAudioPlaying?: boolean;
  audioCurrentTime?: number;
  audioDuration?: number;
  onSeekAudio?: (seconds: number) => void;
  onCloseAudioPlayer?: () => void;
  onTogglePlay: (song: SongItem) => void;
  activeYouTubeVideoId: string | null;
  onOpenYouTube: (videoId: string | null) => void;
  customSongRequests: ClientCustomSongRequest[];
  onAddCustomSong: (params: {
    songTitle: string;
    artistOrDetails?: string;
    eventGroup: WeddingEventGroup;
    purpose?: SelectionPurpose;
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
  libraries,
  librariesError,
  loadingSongs,
  onRefreshSongs,
  selections,
  onAddSelection,
  onUpdateSelection,
  onRemoveSelection,
  selectedSongIds,
  onToggleSongSelect,
  selectedLibraryFilter,
  onSelectLibraryFilter,
  playingSongId,
  isAudioPlaying = false,
  audioCurrentTime = 0,
  audioDuration = 0,
  onSeekAudio,
  onCloseAudioPlayer,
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
  const [subcategoryChip, setSubcategoryChip] = useState<string>("all");
  const [languageFilter, setLanguageFilter] = useState<string>("all");
  const [moodFilter, setMoodFilter] = useState<string>("all");
  const [selectedPurposeFilter, setSelectedPurposeFilter] = useState<string>("all");

  // Per-card quick assignment state (songId -> { eventGroup, purpose })
  const [cardTargets, setCardTargets] = useState<
    Record<string, { eventGroup?: WeddingEventGroup; purpose?: SelectionPurpose }>
  >({});

  // Add Song state (Method A: YouTube URL, Method B: Manual, Method C: Search YouTube)
  const [addMethod, setAddMethod] = useState<"search" | "youtube" | "manual">("youtube");
  const [ytSearchQuery, setYtSearchQuery] = useState("");
  const [ytSearching, setYtSearching] = useState(false);
  const [ytSearchResults, setYtSearchResults] = useState<
    Array<{
      videoId: string;
      title: string;
      channelName: string;
      thumbnailUrl: string;
      youtubeUrl: string;
      description?: string;
    }>
  >([]);
  const [ytSearchEventGroup, setYtSearchEventGroup] = useState<WeddingEventGroup>("Haldi");
  const [ytSearchPurpose, setYtSearchPurpose] = useState<SelectionPurpose>("Wedding Event");
  const [addingYtVideoId, setAddingYtVideoId] = useState<string | null>(null);
  const [ytUrl, setYtUrl] = useState("");
  const [ytTitle, setYtTitle] = useState("");
  const [ytArtist, setYtArtist] = useState("");
  const [ytLanguage, setYtLanguage] = useState("");
  const [ytEventGroup, setYtEventGroup] = useState<WeddingEventGroup>("Haldi");
  const [ytPurpose, setYtPurpose] = useState<SelectionPurpose>("Wedding Event");
  const [ytNotes, setYtNotes] = useState("");

  const [manTitle, setManTitle] = useState("");
  const [manArtist, setManArtist] = useState("");
  const [manLanguage, setManLanguage] = useState("");
  const [manAlbum, setManAlbum] = useState("");
  const [manUrl, setManUrl] = useState("");
  const [manEventGroup, setManEventGroup] = useState<WeddingEventGroup>("Haldi");
  const [manPurpose, setManPurpose] = useState<SelectionPurpose>("Wedding Event");
  const [manNotes, setManNotes] = useState("");

  const [submittingCustom, setSubmittingCustom] = useState(false);
  const [addMessage, setAddMessage] = useState<{ type: "error" | "success"; text: string } | null>(
    null,
  );

  // Derive unified selections list (supports both full multi-purpose selections and legacy Set prop)
  const effectiveSelections: ClientSongSelectionItem[] = useMemo(() => {
    if (selections) return selections;
    return songs
      .filter((s) => selectedSongIds.has(s.id))
      .map((s) => ({
        songId: s.id,
        eventGroup: s.eventGroup,
        purpose: "Wedding Event" as SelectionPurpose,
      }));
  }, [selections, songs, selectedSongIds]);

  const songById = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);

  const activeLibraries = useMemo(() => {
    if (!libraries) return [];
    return libraries
      .filter((l) => !l.isArchived)
      .map((l) => ({
        ...l,
        songCount: songs.filter((s) => s.libraryId === l.id).length,
      }));
  }, [libraries, songs]);

  const activeLibraryObj = useMemo(
    () => activeLibraries.find((l) => l.id === selectedLibraryFilter) || null,
    [activeLibraries, selectedLibraryFilter],
  );

  const libraryFilteredSongs = useMemo(() => {
    if (selectedLibraryFilter === "all") return songs;
    return songs.filter((s) => s.libraryId === selectedLibraryFilter);
  }, [songs, selectedLibraryFilter]);

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    for (const s of libraryFilteredSongs) {
      if (s.language && s.language.trim()) set.add(s.language.trim());
    }
    return Array.from(set).sort();
  }, [libraryFilteredSongs]);

  const availableMoods = useMemo(() => {
    const set = new Set<string>();
    for (const s of libraryFilteredSongs) {
      if (s.mood && s.mood.trim()) set.add(s.mood.trim());
      for (const t of s.tags || []) {
        if (t && t.trim()) set.add(t.trim());
      }
    }
    return Array.from(set).sort();
  }, [libraryFilteredSongs]);

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return libraryFilteredSongs.filter((s) => {
      if (activeCategory !== "all" && s.eventGroup !== activeCategory) return false;
      if (
        languageFilter !== "all" &&
        (s.language || "").trim().toLowerCase() !== languageFilter.toLowerCase()
      ) {
        return false;
      }
      if (moodFilter !== "all") {
        const moodMatch =
          (s.mood || "").trim().toLowerCase() === moodFilter.toLowerCase() ||
          (s.tags || []).some((t) => t.trim().toLowerCase() === moodFilter.toLowerCase());
        if (!moodMatch) return false;
      }
      if (!q) return true;
      return `${s.title} ${s.artist} ${s.eventGroup} ${s.language || ""} ${s.mood || ""} ${(s.tags || []).join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [libraryFilteredSongs, searchQuery, activeCategory, languageFilter, moodFilter]);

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

  const categoryThumbnails = useMemo(() => {
    const thumbs = new Map<string, string>();
    for (const s of libraryFilteredSongs) {
      if (s.thumbnailUrl && !thumbs.has(s.eventGroup)) {
        thumbs.set(s.eventGroup, s.thumbnailUrl);
      }
    }
    return thumbs;
  }, [libraryFilteredSongs]);

  const orderedCategoriesWithSongs = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ name: string; count: number; thumbnailUrl?: string }> = [];

    for (const grp of WEDDING_EVENT_GROUPS) {
      const count = categoryCounts.get(grp) ?? 0;
      if (count > 0) {
        seen.add(grp);
        const thumb = categoryThumbnails.get(grp);
        list.push(thumb ? { name: grp, count, thumbnailUrl: thumb } : { name: grp, count });
      }
    }
    for (const [grp, count] of categoryCounts.entries()) {
      if (!seen.has(grp) && count > 0) {
        const thumb = categoryThumbnails.get(grp);
        list.push(thumb ? { name: grp, count, thumbnailUrl: thumb } : { name: grp, count });
      }
    }
    return list;
  }, [categoryCounts, categoryThumbnails]);

  const categoryBaseSongs = useMemo(() => {
    if (activeCategory === "all") return libraryFilteredSongs;
    return libraryFilteredSongs.filter((s) => s.eventGroup === activeCategory);
  }, [libraryFilteredSongs, activeCategory]);

  const categorySubcategoryChips = useMemo(() => {
    if (activeCategory === "all") return [];
    const chipCounts = new Map<string, number>();
    for (const s of categoryBaseSongs) {
      const tokens = new Set<string>();
      if (s.mood && s.mood.trim()) tokens.add(s.mood.trim());
      if (s.language && s.language.trim()) tokens.add(s.language.trim());
      for (const t of s.tags || []) {
        if (t && t.trim()) tokens.add(t.trim());
      }
      for (const token of tokens) {
        chipCounts.set(token, (chipCounts.get(token) ?? 0) + 1);
      }
    }
    return Array.from(chipCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([label, count]) => ({ label, count }));
  }, [activeCategory, categoryBaseSongs]);

  const categoryDetailSongs = useMemo(() => {
    if (subcategoryChip === "all") return filteredSongs;
    const chipLower = subcategoryChip.toLowerCase();
    return filteredSongs.filter((s) => {
      const moodMatch = (s.mood || "").trim().toLowerCase() === chipLower;
      const langMatch = (s.language || "").trim().toLowerCase() === chipLower;
      const tagMatch = (s.tags || []).some((t) => t.trim().toLowerCase() === chipLower);
      return moodMatch || langMatch || tagMatch;
    });
  }, [filteredSongs, subcategoryChip]);

  const totalSelectedCount = effectiveSelections.length + customSongRequests.length;

  const groupedByPurpose = useMemo(() => {
    const map = new Map<
      string,
      {
        items: Array<{ selection: ClientSongSelectionItem; song: SongItem | undefined }>;
        customSongs: ClientCustomSongRequest[];
      }
    >();

    for (const sel of effectiveSelections) {
      const purposeKey = sel.purpose || "Wedding Event";
      if (selectedPurposeFilter !== "all" && purposeKey !== selectedPurposeFilter) continue;
      if (!map.has(purposeKey)) {
        map.set(purposeKey, { items: [], customSongs: [] });
      }
      map.get(purposeKey)!.items.push({ selection: sel, song: songById.get(sel.songId) });
    }

    for (const req of customSongRequests) {
      const purposeKey = req.purpose || "Wedding Event";
      if (selectedPurposeFilter !== "all" && purposeKey !== selectedPurposeFilter) continue;
      if (!map.has(purposeKey)) {
        map.set(purposeKey, { items: [], customSongs: [] });
      }
      map.get(purposeKey)!.customSongs.push(req);
    }

    return Array.from(map.entries());
  }, [effectiveSelections, customSongRequests, songById, selectedPurposeFilter]);

  const playingSong = playingSongId ? songById.get(playingSongId) : undefined;

  async function handleClientYouTubeSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = ytSearchQuery.trim();
    if (!q) return;
    setYtSearching(true);
    setAddMessage(null);
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}&limit=12`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setYtSearchResults([]);
        setAddMessage({
          type: "error",
          text:
            data.error ||
            "YouTube search is currently unavailable. You can paste a YouTube URL manually.",
        });
        return;
      }
      const list = Array.isArray(data.results) ? data.results : [];
      setYtSearchResults(list);
      if (list.length === 0) {
        setAddMessage({
          type: "error",
          text: "No matching YouTube music videos found. Try different keywords or paste a YouTube URL.",
        });
      }
    } catch (err) {
      setAddMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to search YouTube.",
      });
    } finally {
      setYtSearching(false);
    }
  }

  async function handleAddSearchedYouTubeSong(video: {
    videoId: string;
    title: string;
    channelName: string;
    youtubeUrl: string;
  }) {
    setAddMessage(null);
    const dup = customSongRequests.some(
      (r) =>
        r.eventGroup === ytSearchEventGroup &&
        (r.purpose || "Wedding Event") === ytSearchPurpose &&
        (r.songTitle.toLowerCase() === video.title.toLowerCase() ||
          (r.youtubeUrl && r.youtubeUrl.trim() === video.youtubeUrl.trim())),
    );
    if (dup) {
      setAddMessage({
        type: "error",
        text: `"${video.title}" is already selected for ${ytSearchEventGroup} (${ytSearchPurpose}).`,
      });
      return;
    }

    setAddingYtVideoId(video.videoId);
    const res = await onAddCustomSong({
      songTitle: video.title,
      artistOrDetails: video.channelName,
      eventGroup: ytSearchEventGroup,
      purpose: ytSearchPurpose,
      youtubeUrl: video.youtubeUrl,
    });
    setAddingYtVideoId(null);

    if (!res.success) {
      setAddMessage({ type: "error", text: res.error || "Could not add this song." });
    } else {
      setAddMessage({
        type: "success",
        text: `Added "${video.title}" to your project for ${ytSearchEventGroup} (${ytSearchPurpose})!`,
      });
    }
  }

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
        (r.purpose || "Wedding Event") === ytPurpose &&
        (r.songTitle.toLowerCase() === ytTitle.trim().toLowerCase() ||
          (r.youtubeUrl && r.youtubeUrl.trim() === trimmedUrl)),
    );
    if (dup) {
      setAddMessage({
        type: "error",
        text: `This song is already in your requests for ${ytEventGroup} (${ytPurpose}).`,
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
      purpose: ytPurpose,
      youtubeUrl: trimmedUrl,
      notes: ytNotes.trim() || undefined,
    });
    setSubmittingCustom(false);

    if (!res.success) {
      setAddMessage({ type: "error", text: res.error || "Failed to add song from YouTube." });
    } else {
      setAddMessage({
        type: "success",
        text: `Added "${ytTitle.trim()}" to ${ytEventGroup} (${ytPurpose})!`,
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
        (r.purpose || "Wedding Event") === manPurpose &&
        r.songTitle.toLowerCase() === manTitle.trim().toLowerCase(),
    );
    if (dup) {
      setAddMessage({
        type: "error",
        text: `This song is already in your requests for ${manEventGroup} (${manPurpose}).`,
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
      purpose: manPurpose,
      youtubeUrl: manUrl.trim() || undefined,
      notes: manNotes.trim() || undefined,
    });
    setSubmittingCustom(false);

    if (!res.success) {
      setAddMessage({ type: "error", text: res.error || "Failed to add song." });
    } else {
      setAddMessage({
        type: "success",
        text: `Added "${manTitle.trim()}" to ${manEventGroup} (${manPurpose})!`,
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
    const songSelections = effectiveSelections.filter((s) => s.songId === song.id);
    const isSelectedAnywhere = songSelections.length > 0;
    const isPlayingThis = playingSongId === song.id && isAudioPlaying;
    const target = cardTargets[song.id] || {};
    const chosenEvent =
      target.eventGroup ||
      (activeCategory !== "all" ? (activeCategory as WeddingEventGroup) : song.eventGroup);
    const chosenPurpose: SelectionPurpose = target.purpose || "Wedding Event";
    const isExactSelected = songSelections.some(
      (s) => s.eventGroup === chosenEvent && s.purpose === chosenPurpose,
    );

    const handleAddClick = () => {
      if (onAddSelection) {
        onAddSelection(song.id, chosenEvent, chosenPurpose);
      } else {
        onToggleSongSelect(song.id);
      }
    };

    return (
      <div
        key={song.id}
        className={`group flex flex-col justify-between overflow-hidden rounded-2xl border transition-all duration-300 hover:-translate-y-0.5 ${
          isSelectedAnywhere
            ? "border-[#c56c7d]/70 bg-gradient-to-b from-[#23141a] to-[#151317] shadow-[0_8px_30px_rgba(197,108,125,0.2)]"
            : "border-[#30282e] bg-[#151317] hover:border-[#c56c7d]/55 hover:bg-[#1b171d] hover:shadow-[0_0_24px_rgba(197,108,125,0.16)]"
        }`}
      >
        {/* Artwork Header */}
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#100d10]">
          {song.thumbnailUrl ? (
            <img
              src={song.thumbnailUrl}
              alt={song.title}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2a1720] via-[#171319] to-[#100d10]">
              <Disc3
                className={`size-12 text-[#e7a0ad]/60 ${isPlayingThis ? "animate-spin" : ""}`}
              />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0a0c] via-black/25 to-transparent" />

          {/* Top Badges */}
          <div className="absolute left-3 right-3 top-3 flex items-start justify-between gap-2">
            <span className="rounded-full border border-white/15 bg-black/60 px-2.5 py-0.5 text-[10px] font-medium text-[#d9b98c] backdrop-blur-md">
              {song.eventGroup}
            </span>
            {song.durationFormatted && song.durationFormatted !== "0:00" && (
              <span className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-[#f7f0ee]/80 backdrop-blur-md">
                {song.durationFormatted}
              </span>
            )}
          </div>

          {/* Play / Preview Overlay Button */}
          <button
            type="button"
            onClick={() => {
              if (song.youtubeVideoId && !song.audioFileName) {
                onOpenYouTube(song.youtubeVideoId);
              } else {
                onTogglePlay(song);
              }
            }}
            aria-label={isPlayingThis ? `Pause ${song.title}` : `Play ${song.title}`}
            className="absolute bottom-3 right-3 flex size-10 items-center justify-center rounded-full bg-[#c56c7d] text-[#0b0a0c] shadow-lg transition-transform hover:scale-105 hover:bg-[#e7a0ad]"
          >
            {isPlayingThis ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
          </button>

          {/* Song Title & Artist on Artwork Bottom */}
          <div className="absolute bottom-3 left-3 right-16 min-w-0">
            <p className="truncate font-serif text-base font-medium text-[#f7f0ee] drop-shadow">
              {song.title}
            </p>
            <p className="truncate text-xs text-[#d6c9cf]">{song.artist || "Studio Curated"}</p>
          </div>
        </div>

        {/* Metadata & Multi-Purpose Selection Controls */}
        <div className="flex flex-1 flex-col justify-between p-4 pt-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {song.language && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#30282e] bg-[#100d10] px-2 py-0.5 text-[10px] text-[#b8adb2]">
                  <Languages className="size-2.5 text-[#d9b98c]" />
                  {song.language}
                </span>
              )}
              {song.mood && (
                <span className="rounded-full border border-[#30282e] bg-[#100d10] px-2 py-0.5 text-[10px] text-[#e7a0ad]">
                  {song.mood}
                </span>
              )}
              {song.youtubeUrl && (
                <a
                  href={song.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-[#30282e] bg-[#100d10] px-2 py-0.5 text-[10px] text-[#e7a0ad] hover:underline"
                >
                  <Youtube className="size-2.5 text-red-400" /> Watch
                </a>
              )}
            </div>

            {isSelectedAnywhere && (
              <div className="flex flex-wrap gap-1">
                {songSelections.map((sel) => (
                  <span
                    key={`${sel.songId}-${sel.eventGroup}-${sel.purpose}`}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200"
                  >
                    <CheckCircle2 className="size-2.5" />
                    {sel.eventGroup} · {sel.purpose}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Target Event + Purpose + Add Button */}
          <div className="mt-3 space-y-2 border-t border-[#30282e]/60 pt-3">
            {onAddSelection && (
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label={`Event for ${song.title}`}
                  value={chosenEvent}
                  onChange={(e) =>
                    setCardTargets((prev) => ({
                      ...prev,
                      [song.id]: {
                        ...prev[song.id],
                        eventGroup: e.target.value as WeddingEventGroup,
                      },
                    }))
                  }
                  className="h-7 rounded-md border border-[#30282e] bg-[#0b0a0c] px-2 text-[11px] text-[#f7f0ee]"
                >
                  {WEDDING_EVENT_GROUPS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={`Purpose for ${song.title}`}
                  value={chosenPurpose}
                  onChange={(e) =>
                    setCardTargets((prev) => ({
                      ...prev,
                      [song.id]: {
                        ...prev[song.id],
                        purpose: e.target.value as SelectionPurpose,
                      },
                    }))
                  }
                  className="h-7 rounded-md border border-[#30282e] bg-[#0b0a0c] px-2 text-[11px] text-[#d9b98c]"
                >
                  {SELECTION_PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Button
              type="button"
              size="sm"
              onClick={handleAddClick}
              className={
                isExactSelected
                  ? "h-8 w-full border border-emerald-500/40 bg-emerald-600/20 text-xs !text-emerald-200 hover:bg-emerald-600/30"
                  : "h-8 w-full bg-[#c56c7d] text-xs font-semibold !text-[#0b0a0c] hover:bg-[#e7a0ad]"
              }
            >
              {isExactSelected ? (
                <>
                  <CheckCircle2 className="mr-1.5 size-3.5" />
                  Selected for {chosenPurpose}
                </>
              ) : (
                <>
                  <Plus className="mr-1.5 size-3.5" />
                  Add to My Selection
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  function openCategoryDetail(cat: string) {
    setActiveCategory(cat);
    setSubcategoryChip("all");
    setActiveTab("categories");
  }

  function renderCategoryCard(cat: { name: string; count: number; thumbnailUrl?: string }) {
    return (
      <button
        key={cat.name}
        type="button"
        onClick={() => openCategoryDetail(cat.name)}
        className="group flex flex-col overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317] p-2.5 text-left transition-all duration-300 hover:-translate-y-1 hover:border-[#c56c7d]/70 hover:bg-[#1b171d] hover:shadow-[0_14px_34px_rgba(197,108,125,0.2)]"
      >
        <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#100d10]">
          {cat.thumbnailUrl ? (
            <img
              src={cat.thumbnailUrl}
              alt={cat.name}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div
              className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${getCategoryGradient(cat.name)}`}
            >
              <div className="flex size-16 items-center justify-center rounded-2xl border border-white/10 bg-black/25 backdrop-blur-xs transition-transform duration-300 group-hover:scale-110">
                <Music2 className="size-8 text-[#e7a0ad]/80" />
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent opacity-70 transition-opacity group-hover:opacity-90" />
        </div>

        <div className="mt-3 flex items-end justify-between gap-2 px-1 pb-1">
          <div className="min-w-0">
            <p className="truncate font-serif text-base font-medium text-[#f7f0ee] group-hover:text-white">
              {cat.name}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-[#82767d]">
              {cat.count} {cat.count === 1 ? "Song" : "Songs"}
            </p>
          </div>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-[#30282e] bg-[#100d10] text-[#b8adb2] transition-all duration-200 group-hover:border-[#c56c7d]/60 group-hover:bg-[#762d40] group-hover:text-white">
            <ArrowUpRight className="size-3.5" />
          </span>
        </div>
      </button>
    );
  }

  function renderCategoryDetailRow(song: SongItem, index: number) {
    const songSelections = effectiveSelections.filter((s) => s.songId === song.id);
    const isSelectedAnywhere = songSelections.length > 0;
    const isPlayingThis = playingSongId === song.id && isAudioPlaying;
    const target = cardTargets[song.id] || {};
    const chosenEvent =
      target.eventGroup ||
      (activeCategory !== "all" ? (activeCategory as WeddingEventGroup) : song.eventGroup);
    const chosenPurpose: SelectionPurpose = target.purpose || "Wedding Event";
    const isExactSelected = songSelections.some(
      (s) => s.eventGroup === chosenEvent && s.purpose === chosenPurpose,
    );

    const handleAddClick = () => {
      if (onAddSelection) {
        onAddSelection(song.id, chosenEvent, chosenPurpose);
      } else {
        onToggleSongSelect(song.id);
      }
    };

    return (
      <div
        key={song.id}
        className={`grid grid-cols-1 items-center gap-3 px-4 py-3.5 transition-colors md:grid-cols-[36px_minmax(220px,1.5fr)_minmax(110px,0.8fr)_70px_44px_minmax(130px,0.85fr)_minmax(140px,0.9fr)_148px] ${
          isSelectedAnywhere
            ? "bg-[#23141a]/55 hover:bg-[#2a171f]/70"
            : "hover:bg-[#1b171d]/80"
        }`}
      >
        {/* Serial Number */}
        <div className="hidden text-xs font-medium text-[#82767d] md:block">{index + 1}</div>

        {/* Song Thumbnail + Title + Artist */}
        <div className="flex min-w-0 items-center gap-3">
          <span className="w-5 shrink-0 text-xs font-medium text-[#82767d] md:hidden">
            {index + 1}.
          </span>
          {song.thumbnailUrl ? (
            <img
              src={song.thumbnailUrl}
              alt={song.title}
              className="size-11 shrink-0 rounded-xl object-cover"
            />
          ) : (
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2a1720] to-[#100d10] text-[#e7a0ad]">
              <Disc3 className={`size-5 ${isPlayingThis ? "animate-spin" : ""}`} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-serif text-sm font-medium text-[#f7f0ee]">{song.title}</p>
            <p className="truncate text-xs text-[#b8adb2]">{song.artist || "Studio Curated"}</p>
            {isSelectedAnywhere && (
              <div className="mt-1 flex flex-wrap gap-1">
                {songSelections.map((sel) => (
                  <span
                    key={`${sel.songId}-${sel.eventGroup}-${sel.purpose}`}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200"
                  >
                    <CheckCircle2 className="size-2.5" />
                    {sel.eventGroup} · {sel.purpose}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Existing Category / Subcategory */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="rounded-full border border-[#30282e] bg-[#100d10] px-2 py-0.5 text-[10px] text-[#d9b98c]">
            {song.mood || song.eventGroup}
          </span>
          {song.language && (
            <span className="rounded-full border border-[#30282e] bg-[#100d10] px-2 py-0.5 text-[10px] text-[#b8adb2]">
              {song.language}
            </span>
          )}
        </div>

        {/* Duration */}
        <div className="text-xs text-[#82767d]">
          {song.durationFormatted && song.durationFormatted !== "0:00"
            ? song.durationFormatted
            : "—"}
        </div>

        {/* Play Button */}
        <div>
          <button
            type="button"
            onClick={() => {
              if (song.youtubeVideoId && !song.audioFileName) {
                onOpenYouTube(song.youtubeVideoId);
              } else {
                onTogglePlay(song);
              }
            }}
            aria-label={isPlayingThis ? `Pause ${song.title}` : `Play ${song.title}`}
            className="flex size-9 items-center justify-center rounded-full bg-[#c56c7d] text-[#0b0a0c] shadow-sm transition-transform hover:scale-105 hover:bg-[#e7a0ad]"
          >
            {isPlayingThis ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
          </button>
        </div>

        {/* Dropdown A — Video / Output Type */}
        <div>
          {onAddSelection ? (
            <select
              aria-label={`Purpose for ${song.title}`}
              value={chosenPurpose}
              onChange={(e) =>
                setCardTargets((prev) => ({
                  ...prev,
                  [song.id]: {
                    ...prev[song.id],
                    purpose: e.target.value as SelectionPurpose,
                  },
                }))
              }
              className="h-8 w-full rounded-md border border-[#30282e] bg-[#0b0a0c] px-2 text-[11px] text-[#d9b98c]"
            >
              {SELECTION_PURPOSES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-[11px] text-[#82767d]">Wedding Event</span>
          )}
        </div>

        {/* Dropdown B — Wedding Event / Event Category */}
        <div>
          {onAddSelection ? (
            <select
              aria-label={`Event for ${song.title}`}
              value={chosenEvent}
              onChange={(e) =>
                setCardTargets((prev) => ({
                  ...prev,
                  [song.id]: {
                    ...prev[song.id],
                    eventGroup: e.target.value as WeddingEventGroup,
                  },
                }))
              }
              className="h-8 w-full rounded-md border border-[#30282e] bg-[#0b0a0c] px-2 text-[11px] text-[#f7f0ee]"
            >
              {WEDDING_EVENT_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-[11px] text-[#b8adb2]">{song.eventGroup}</span>
          )}
        </div>

        {/* Save / Add to My Selection */}
        <div>
          <Button
            type="button"
            size="sm"
            onClick={handleAddClick}
            className={
              isExactSelected
                ? "h-8 w-full border border-emerald-500/40 bg-emerald-600/20 text-[11px] !text-emerald-200 hover:bg-emerald-600/30"
                : "h-8 w-full bg-[#c56c7d] text-[11px] font-semibold !text-[#0b0a0c] hover:bg-[#e7a0ad]"
            }
          >
            {isExactSelected ? (
              <>
                <CheckCircle2 className="mr-1 size-3.5" />
                Saved
              </>
            ) : (
              <>
                <Heart className="mr-1 size-3.5" />
                Add to My Selection
              </>
            )}
          </Button>
        </div>
      </div>
    );
  }

  function renderFilterBar() {
    return (
      <div className="space-y-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search songs, artists, or wedding events..."
              className="border-[#30282e] bg-[#0b0a0c] pl-9 text-xs text-[#f7f0ee]"
            />
          </div>

          {availableLanguages.length > 0 && (
            <select
              aria-label="Filter by language"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="h-9 rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#f7f0ee]"
            >
              <option value="all">All Languages</option>
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          )}

          {availableMoods.length > 0 && (
            <select
              aria-label="Filter by mood"
              value={moodFilter}
              onChange={(e) => setMoodFilter(e.target.value)}
              className="h-9 rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#f7f0ee]"
            >
              <option value="all">All Moods</option>
              {availableMoods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCategory("all")}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              activeCategory === "all"
                ? "bg-[#c56c7d] text-[#0b0a0c]"
                : "border border-[#30282e] bg-[#100d10] text-[#b8adb2] hover:text-[#f7f0ee]"
            }`}
          >
            All ({libraryFilteredSongs.length})
          </button>
          {WEDDING_EVENT_GROUPS.map((grp) => {
            const count = categoryCounts.get(grp) ?? 0;
            if (count === 0) return null;
            return (
              <button
                key={grp}
                type="button"
                onClick={() => setActiveCategory(grp)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  activeCategory === grp
                    ? "bg-[#c56c7d] text-[#0b0a0c]"
                    : "border border-[#30282e] bg-[#100d10] text-[#b8adb2] hover:text-[#f7f0ee]"
                }`}
              >
                {grp} ({count})
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Portal Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-2.5">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Client Song Portal Navigation"
        >
          {[
            { id: "home" as PortalTab, label: "Home", icon: Home },
            { id: "categories" as PortalTab, label: "Song Categories", icon: ListMusic },
            { id: "youtube-search" as PortalTab, label: "YouTube Search", icon: Youtube },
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
              onClick={() => {
                setActiveTab(id);
                if (id === "youtube-search") {
                  setAddMethod("search");
                  setAddMessage(null);
                }
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-all duration-200 ${
                activeTab === id
                  ? "border border-[#c56c7d]/50 bg-[#762d40]/70 !text-[#f7f0ee] shadow-[0_0_16px_rgba(197,108,125,0.22)]"
                  : "border border-transparent text-[#b8adb2] hover:border-[#30282e] hover:bg-[#1b181d] hover:text-[#f7f0ee]"
              }`}
            >
              <Icon className="size-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {onRefreshSongs && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loadingSongs}
              onClick={onRefreshSongs}
              className="border-[#30282e] bg-[#1b181d] text-xs !text-[#e7a0ad] hover:bg-[#242026]"
            >
              <RefreshCw className={`mr-1.5 size-3.5 ${loadingSongs ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={savingSelections}
            onClick={() => void onSaveAllSelections()}
            className="bg-[#c56c7d] text-xs font-semibold !text-[#0b0a0c] hover:bg-[#e7a0ad]"
          >
            <Heart className="mr-1.5 size-3.5" />
            {savingSelections ? "Saving..." : `Save Soundtrack (${totalSelectedCount})`}
          </Button>
        </div>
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
          <section className="relative overflow-hidden rounded-2xl border border-[#30282e] bg-gradient-to-br from-[#23141a] via-[#151317] to-[#100d10] p-6 sm:p-8">
            <div className="max-w-2xl">
              <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#d9b98c]">
                TA BRIDALS · WEDDING MUSIC CURATION
              </p>
              <h2 className="mt-2 font-serif text-3xl text-[#f7f0ee] sm:text-4xl">
                Welcome, {session.fullName}
                {session.partnerName ? ` & ${session.partnerName}` : ""}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#b8adb2]">
                Explore the complete TA Bridals soundtrack library, preview tracks, and select songs
                for each wedding ceremony, your DVD, and edited wedding films.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  onClick={() => {
                    setActiveTab("youtube-search");
                    setAddMethod("search");
                    setAddMessage(null);
                  }}
                  className="bg-[#c56c7d] text-xs font-semibold !text-[#0b0a0c] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#e7a0ad] hover:shadow-[0_0_20px_rgba(197,108,125,0.3)]"
                >
                  <Youtube className="mr-1.5 size-3.5" />
                  Search YouTube Songs
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveTab("selected")}
                  className="border-[#c56c7d]/40 bg-[#762d40]/30 text-xs !text-[#e7a0ad] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#c56c7d]/70 hover:bg-[#762d40]/50 hover:shadow-[0_0_18px_rgba(197,108,125,0.2)]"
                >
                  <FolderHeart className="mr-1.5 size-3.5" />
                  Selected Songs ({totalSelectedCount})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveTab("add-song")}
                  className="border-[#30282e] bg-[#1b181d] text-xs !text-[#d9b98c] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#d9b98c]/50 hover:bg-[#241e26]"
                >
                  <Plus className="mr-1.5 size-3.5" />
                  Paste URL / Manual
                </Button>
              </div>
            </div>
            <Sparkles className="pointer-events-none absolute bottom-6 right-6 hidden size-8 text-[#d9b98c]/50 sm:block" />
          </section>

          {renderFilterBar()}

          {searchQuery.trim() ||
          activeCategory !== "all" ||
          languageFilter !== "all" ||
          moodFilter !== "all" ? (
            <section className="space-y-3">
              <h3 className="font-serif text-xl text-[#f7f0ee]">
                Matching Songs ({filteredSongs.length})
              </h3>
              {filteredSongs.length === 0 ? (
                <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                  No matching songs found. Try clearing filters or add a song via &quot;Add Your Own
                  Song&quot;.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredSongs.map(renderSongCard)}
                </div>
              )}
            </section>
          ) : (
            <>
              {/* Admin-Created Shared Libraries */}
              {(libraries !== undefined || librariesError) && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                        Studio Collections
                      </p>
                      <h3 className="font-serif text-xl text-[#f7f0ee]">
                        Music Libraries ({activeLibraries.length})
                      </h3>
                    </div>
                    {selectedLibraryFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => onSelectLibraryFilter("all")}
                        className="text-xs text-[#e7a0ad] hover:underline"
                      >
                        Show all libraries
                      </button>
                    )}
                  </div>

                  {librariesError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-xs text-rose-100"
                    >
                      {librariesError}
                    </div>
                  )}

                  {loadingSongs && activeLibraries.length === 0 ? (
                    <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-6 text-center text-xs text-[#82767d]">
                      Loading studio music libraries...
                    </div>
                  ) : activeLibraries.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#30282e] bg-[#151317] p-6 text-center text-xs text-[#82767d]">
                      No active music libraries available yet.
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {activeLibraries.map((lib) => {
                        const isSelectedLib = selectedLibraryFilter === lib.id;
                        return (
                          <button
                            key={lib.id}
                            type="button"
                            onClick={() => {
                              onSelectLibraryFilter(lib.id);
                              setActiveCategory("all");
                              setActiveTab("categories");
                            }}
                            className={`group rounded-2xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                              isSelectedLib
                                ? "border-[#c56c7d]/70 bg-[#762d40]/30 shadow-[0_0_22px_rgba(197,108,125,0.2)]"
                                : "border-[#30282e] bg-[#151317] hover:border-[#c56c7d]/60 hover:bg-[#1c181e] hover:shadow-[0_0_20px_rgba(197,108,125,0.16)]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#762d40]/40 text-[#e7a0ad]">
                                  <Library className="size-4" />
                                </span>
                                <p className="truncate font-serif text-base text-[#f7f0ee]">
                                  {lib.name}
                                </p>
                              </div>
                              <span className="shrink-0 rounded-full border border-[#30282e] bg-[#100d10] px-2.5 py-0.5 text-[10px] font-medium text-[#d9b98c]">
                                {lib.songCount} {lib.songCount === 1 ? "song" : "songs"}
                              </span>
                            </div>
                            {lib.description && (
                              <p className="mt-2 line-clamp-2 text-xs text-[#b8adb2]">
                                {lib.description}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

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

                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                  {orderedCategoriesWithSongs.slice(0, 6).map(renderCategoryCard)}
                </div>
              </section>

              <section className="space-y-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                    Curated For Your Wedding
                  </p>
                  <h3 className="font-serif text-xl text-[#f7f0ee]">
                    Complete Song Library ({libraryFilteredSongs.length})
                  </h3>
                </div>

                {loadingSongs ? (
                  <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                    Loading your curated soundtrack library...
                  </div>
                ) : topSongs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                    No songs have been added to the library yet. You can add your own favorites from
                    YouTube or manually!
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {libraryFilteredSongs.map(renderSongCard)}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* 2. SONG CATEGORIES & CATEGORY DETAIL PAGE */}
      {activeTab === "categories" && (
        <div className="space-y-5">
          {librariesError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-xs text-rose-100"
            >
              {librariesError}
            </div>
          )}

          {activeCategory !== "all" ? (
            /* CATEGORY DETAIL PAGE */
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#30282e] bg-gradient-to-br from-[#23141a] via-[#151317] to-[#100d10] p-5 sm:p-6">
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory("all");
                    setSubcategoryChip("all");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#30282e] bg-[#100d10] px-3 py-1 text-xs font-medium text-[#b8adb2] transition-colors hover:border-[#c56c7d]/60 hover:text-[#f7f0ee]"
                >
                  <ArrowLeft className="size-3.5" />
                  Back to Categories
                </button>

                <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#d9b98c]">
                      Category Song Collection
                    </p>
                    <h2 className="mt-1 font-serif text-2xl font-normal uppercase tracking-wide text-[#f7f0ee] sm:text-3xl">
                      {activeCategory}
                    </h2>
                  </div>
                  <span className="rounded-full border border-[#c56c7d]/40 bg-[#762d40]/30 px-3.5 py-1 text-xs font-medium text-[#e7a0ad]">
                    {categoryBaseSongs.length}{" "}
                    {categoryBaseSongs.length === 1 ? "Song" : "Songs"}
                  </span>
                </div>

                {/* Horizontal Scrollable Subcategory / Metadata Filter Chips */}
                <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setSubcategoryChip("all")}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      subcategoryChip === "all"
                        ? "bg-[#c56c7d] text-[#0b0a0c]"
                        : "border border-[#30282e] bg-[#100d10] text-[#b8adb2] hover:text-[#f7f0ee]"
                    }`}
                  >
                    {activeCategory} {categoryBaseSongs.length}
                  </button>
                  {categorySubcategoryChips.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setSubcategoryChip(chip.label)}
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        subcategoryChip === chip.label
                          ? "bg-[#c56c7d] text-[#0b0a0c]"
                          : "border border-[#30282e] bg-[#100d10] text-[#b8adb2] hover:text-[#f7f0ee]"
                      }`}
                    >
                      {chip.label} {chip.count}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search & Filter Controls */}
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-4">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search in ${activeCategory}...`}
                    className="border-[#30282e] bg-[#0b0a0c] pl-9 text-xs text-[#f7f0ee]"
                  />
                </div>
                {availableLanguages.length > 0 && (
                  <select
                    aria-label="Filter by language"
                    value={languageFilter}
                    onChange={(e) => setLanguageFilter(e.target.value)}
                    className="h-9 rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#f7f0ee]"
                  >
                    <option value="all">All Languages</option>
                    {availableLanguages.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                )}
                {availableMoods.length > 0 && (
                  <select
                    aria-label="Filter by mood"
                    value={moodFilter}
                    onChange={(e) => setMoodFilter(e.target.value)}
                    className="h-9 rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#f7f0ee]"
                  >
                    <option value="all">All Moods</option>
                    {availableMoods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Professional Song List Table */}
              {loadingSongs ? (
                <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                  Loading songs...
                </div>
              ) : categoryDetailSongs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                  No songs found in {activeCategory} matching your filters.
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]">
                  <div className="hidden grid-cols-[36px_minmax(220px,1.5fr)_minmax(110px,0.8fr)_70px_44px_minmax(130px,0.85fr)_minmax(140px,0.9fr)_148px] items-center gap-3 border-b border-[#30282e] bg-[#100d10] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#82767d] md:grid">
                    <span>#</span>
                    <span>Song</span>
                    <span>Category / Vibe</span>
                    <span>Duration</span>
                    <span>Play</span>
                    <span>Video / Output</span>
                    <span>Wedding Event</span>
                    <span>Save</span>
                  </div>
                  <div className="divide-y divide-[#242026]">
                    {categoryDetailSongs.map((song, idx) => renderCategoryDetailRow(song, idx))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* CATEGORY HOMEPAGE GRID + LIBRARIES */
            <div className="space-y-5">
              {activeLibraries.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-[#30282e] bg-[#151317] p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
                    Admin Music Libraries
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectLibraryFilter("all")}
                      className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-all duration-200 ${
                        selectedLibraryFilter === "all"
                          ? "border border-[#c56c7d]/50 bg-[#762d40] !text-[#f7f0ee] shadow-[0_0_16px_rgba(197,108,125,0.22)]"
                          : "border border-[#30282e] bg-[#100d10] text-[#b8adb2] hover:border-[#c56c7d]/50 hover:bg-[#1b181d] hover:text-[#f7f0ee]"
                      }`}
                    >
                      All Libraries ({songs.length})
                    </button>
                    {activeLibraries.map((lib) => (
                      <button
                        key={lib.id}
                        type="button"
                        onClick={() => onSelectLibraryFilter(lib.id)}
                        className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-all duration-200 ${
                          selectedLibraryFilter === lib.id
                            ? "border border-[#c56c7d]/50 bg-[#762d40] !text-[#f7f0ee] shadow-[0_0_16px_rgba(197,108,125,0.22)]"
                            : "border border-[#30282e] bg-[#100d10] text-[#b8adb2] hover:border-[#c56c7d]/50 hover:bg-[#1b181d] hover:text-[#f7f0ee]"
                        }`}
                      >
                        {lib.name} ({lib.songCount})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {renderFilterBar()}

              <section className="space-y-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
                    Curated Collections
                  </p>
                  <h3 className="font-serif text-xl text-[#f7f0ee]">
                    Browse All Categories ({orderedCategoriesWithSongs.length})
                  </h3>
                </div>

                {loadingSongs ? (
                  <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                    Loading categories...
                  </div>
                ) : orderedCategoriesWithSongs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                    No categories with songs found yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {orderedCategoriesWithSongs.map(renderCategoryCard)}
                  </div>
                )}
              </section>

              {(selectedLibraryFilter !== "all" ||
                searchQuery.trim() ||
                languageFilter !== "all" ||
                moodFilter !== "all") && (
                <section className="space-y-3">
                  <h3 className="font-serif text-xl text-[#f7f0ee]">
                    {activeLibraryObj
                      ? `${activeLibraryObj.name} Songs (${filteredSongs.length})`
                      : `Matching Songs (${filteredSongs.length})`}
                  </h3>
                  {loadingSongs ? (
                    <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                      Loading songs...
                    </div>
                  ) : filteredSongs.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#30282e] bg-[#151317] p-8 text-center text-xs text-[#82767d]">
                      {activeLibraryObj
                        ? `No songs found in "${activeLibraryObj.name}" matching your filters.`
                        : "No songs found matching your filters."}
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredSongs.map(renderSongCard)}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. YOUTUBE SEARCH & ADD YOUR OWN SONG */}
      {(activeTab === "youtube-search" || activeTab === "add-song") && (
        <div className="mx-auto max-w-3xl space-y-5 rounded-2xl border border-[#30282e] bg-[#151317] p-5 sm:p-6 shadow-[0_10px_34px_rgba(0,0,0,0.35)]">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
              Personalize Your Soundtrack
            </p>
            <h3 className="mt-1 font-serif text-2xl text-[#f7f0ee]">Add Your Own Song</h3>
            <p className="mt-1 text-xs text-[#b8adb2]">
              Submit songs not yet in the library using a YouTube link or manual song details.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#30282e] bg-[#0b0a0c] p-1">
            <button
              type="button"
              onClick={() => {
                setAddMethod("search");
                setAddMessage(null);
              }}
              className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                addMethod === "search"
                  ? "bg-[#762d40] !text-[#f7f0ee]"
                  : "!text-[#b8adb2] hover:!text-[#f7f0ee]"
              }`}
            >
              Search YouTube
            </button>
            <button
              type="button"
              onClick={() => {
                setAddMethod("youtube");
                setAddMessage(null);
              }}
              className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                addMethod === "youtube"
                  ? "bg-[#762d40] !text-[#f7f0ee]"
                  : "!text-[#b8adb2] hover:!text-[#f7f0ee]"
              }`}
            >
              Paste YouTube URL
            </button>
            <button
              type="button"
              onClick={() => {
                setAddMethod("manual");
                setAddMessage(null);
              }}
              className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                addMethod === "manual"
                  ? "bg-[#762d40] !text-[#f7f0ee]"
                  : "!text-[#b8adb2] hover:!text-[#f7f0ee]"
              }`}
            >
              Manual Details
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

          {addMethod === "search" ? (
            <div className="space-y-4">
              <form onSubmit={(e) => void handleClientYouTubeSearch(e)} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#82767d]" />
                  <Input
                    value={ytSearchQuery}
                    onChange={(e) => setYtSearchQuery(e.target.value)}
                    placeholder="Search song title, artist, or movie..."
                    className="border-[#30282e] bg-[#0b0a0c] pl-9 text-xs text-[#f7f0ee]"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={ytSearching || !ytSearchQuery.trim()}
                  className="bg-[#c56c7d] text-xs font-semibold !text-[#0b0a0c] hover:bg-[#e7a0ad]"
                >
                  {ytSearching ? "Searching..." : "Search"}
                </Button>
              </form>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#b8adb2]">
                    Assign to Wedding Event
                  </label>
                  <select
                    aria-label="Searched YouTube Wedding Event"
                    value={ytSearchEventGroup}
                    onChange={(e) => setYtSearchEventGroup(e.target.value as WeddingEventGroup)}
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
                  <label className="mb-1 block text-[11px] font-medium text-[#b8adb2]">
                    Usage Purpose
                  </label>
                  <select
                    aria-label="Searched YouTube Purpose"
                    value={ytSearchPurpose}
                    onChange={(e) => setYtSearchPurpose(e.target.value as SelectionPurpose)}
                    className="h-9 w-full rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#d9b98c]"
                  >
                    {SELECTION_PURPOSES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {ytSearchResults.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {ytSearchResults.map((video) => {
                    const alreadyAdded = customSongRequests.some(
                      (r) =>
                        r.eventGroup === ytSearchEventGroup &&
                        (r.purpose || "Wedding Event") === ytSearchPurpose &&
                        (r.songTitle.toLowerCase() === video.title.toLowerCase() ||
                          (r.youtubeUrl && r.youtubeUrl.trim() === video.youtubeUrl.trim())),
                    );
                    return (
                      <div
                        key={video.videoId}
                        className={`group flex flex-col justify-between overflow-hidden rounded-2xl border transition-all duration-300 hover:-translate-y-0.5 ${
                          alreadyAdded
                            ? "border-emerald-500/40 bg-emerald-950/20 shadow-[0_0_18px_rgba(16,185,129,0.14)]"
                            : "border-[#30282e] bg-[#100d10] hover:border-[#c56c7d]/60 hover:bg-[#18141a] hover:shadow-[0_0_22px_rgba(197,108,125,0.18)]"
                        }`}
                      >
                        <div className="relative aspect-video w-full overflow-hidden bg-[#0b0a0c]">
                          <img
                            src={video.thumbnailUrl}
                            alt={video.title}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                          <button
                            type="button"
                            onClick={() => onOpenYouTube(video.videoId)}
                            aria-label={`Preview ${video.title}`}
                            className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-85 transition-opacity group-hover:opacity-100"
                          >
                            <span className="flex size-10 items-center justify-center rounded-full bg-[#c56c7d] text-[#0b0a0c] shadow-lg transition-transform duration-200 hover:scale-110">
                              <Play className="ml-0.5 size-4" />
                            </span>
                          </button>
                        </div>
                        <div className="flex flex-1 flex-col justify-between p-3.5">
                          <div>
                            <p className="line-clamp-2 text-xs font-semibold text-[#f7f0ee]">
                              {video.title}
                            </p>
                            <p className="mt-1 truncate text-[11px] text-[#b8adb2]">
                              {video.channelName}
                            </p>
                          </div>
                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#30282e]/70 pt-2.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => onOpenYouTube(video.videoId)}
                              className="h-8 border-[#30282e] bg-[#1b181d] text-[11px] !text-[#e7a0ad] hover:border-[#c56c7d]/50 hover:bg-[#241d24]"
                            >
                              <Play className="mr-1 size-3" />
                              Preview
                            </Button>
                            {alreadyAdded ? (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                                <CheckCircle2 className="size-3" />
                                Selected
                              </span>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                disabled={addingYtVideoId === video.videoId}
                                onClick={() => void handleAddSearchedYouTubeSong(video)}
                                className="h-8 bg-[#c56c7d] text-[11px] font-semibold !text-[#0b0a0c] transition-all hover:bg-[#e7a0ad] hover:shadow-[0_0_16px_rgba(197,108,125,0.28)]"
                              >
                                <Plus className="mr-1 size-3" />
                                {addingYtVideoId === video.videoId ? "Adding..." : "Select Song"}
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <p className="text-[11px] text-[#82767d]">
                Direct YouTube selections are saved privately to your wedding project and do not
                alter the central TA Bridals studio library.
              </p>
            </div>
          ) : addMethod === "youtube" ? (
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
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Language (Optional)
                  </label>
                  <Input
                    value={ytLanguage}
                    onChange={(e) => setYtLanguage(e.target.value)}
                    placeholder="e.g. Hindi / Punjabi"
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
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                    Purpose *
                  </label>
                  <select
                    aria-label="YouTube Song Purpose"
                    value={ytPurpose}
                    onChange={(e) => setYtPurpose(e.target.value as SelectionPurpose)}
                    className="h-9 w-full rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#d9b98c]"
                  >
                    {SELECTION_PURPOSES.map((p) => (
                      <option key={p} value={p}>
                        {p}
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
              <div className="grid gap-3 sm:grid-cols-3">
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
                    Purpose *
                  </label>
                  <select
                    aria-label="Manual Song Purpose"
                    value={manPurpose}
                    onChange={(e) => setManPurpose(e.target.value as SelectionPurpose)}
                    className="h-9 w-full rounded-md border border-[#30282e] bg-[#0b0a0c] px-3 text-xs text-[#d9b98c]"
                  >
                    {SELECTION_PURPOSES.map((p) => (
                      <option key={p} value={p}>
                        {p}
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

          {/* Purpose Filter Chips */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedPurposeFilter("all")}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                selectedPurposeFilter === "all"
                  ? "bg-[#c56c7d] text-[#0b0a0c]"
                  : "border border-[#30282e] bg-[#151317] text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              All Selections ({totalSelectedCount})
            </button>
            {SELECTION_PURPOSES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setSelectedPurposeFilter(p)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  selectedPurposeFilter === p
                    ? "bg-[#c56c7d] text-[#0b0a0c]"
                    : "border border-[#30282e] bg-[#151317] text-[#b8adb2] hover:text-[#f7f0ee]"
                }`}
              >
                <Film className="size-3" />
                {p}
              </button>
            ))}
          </div>

          {groupedByPurpose.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#30282e] bg-[#151317] p-10 text-center">
              <Music2 className="mx-auto size-8 text-[#82767d]" />
              <p className="mt-3 text-sm font-medium text-[#f7f0ee]">
                You haven&apos;t selected any songs yet.
              </p>
              <p className="mt-1 text-xs text-[#82767d]">
                Browse categories or add your own songs from YouTube to build your playlist for
                wedding events, DVD, and edited videos.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedByPurpose.map(([purposeName, group]) => (
                <section
                  key={purposeName}
                  className="overflow-hidden rounded-2xl border border-[#30282e] bg-[#151317]"
                >
                  <div className="flex items-center justify-between border-b border-[#30282e] bg-[#100d10] px-5 py-3">
                    <h4 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#d9b98c]">
                      {purposeName}
                    </h4>
                    <span className="text-[11px] text-[#82767d]">
                      {group.items.length + group.customSongs.length} song(s)
                    </span>
                  </div>
                  <div className="divide-y divide-[#242026]">
                    {group.items.map(({ selection, song }) => {
                      const title = song?.title || "Selected Track";
                      const artist = song?.artist || "Studio Library";
                      return (
                        <div
                          key={`${selection.songId}-${selection.eventGroup}-${selection.purpose}`}
                          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            {song?.thumbnailUrl ? (
                              <img
                                src={song.thumbnailUrl}
                                alt={title}
                                className="size-10 shrink-0 rounded-lg object-cover"
                              />
                            ) : (
                              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#1b181d] text-[#e7a0ad]">
                                <Music2 className="size-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[#f7f0ee]">{title}</p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[#b8adb2]">
                                <span className="truncate">{artist}</span>
                                <span className="rounded-full border border-[#30282e] bg-[#100d10] px-2 py-0.5 text-[10px] text-[#d9b98c]">
                                  {selection.eventGroup}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {onUpdateSelection && (
                              <>
                                <select
                                  aria-label={`Change event for ${title}`}
                                  value={selection.eventGroup}
                                  onChange={(e) =>
                                    onUpdateSelection(
                                      {
                                        songId: selection.songId,
                                        eventGroup: selection.eventGroup,
                                        purpose: selection.purpose,
                                      },
                                      e.target.value as WeddingEventGroup,
                                      selection.purpose,
                                    )
                                  }
                                  className="h-7 rounded-md border border-[#30282e] bg-[#0b0a0c] px-2 text-[11px] text-[#f7f0ee]"
                                >
                                  {WEDDING_EVENT_GROUPS.map((g) => (
                                    <option key={g} value={g}>
                                      {g}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  aria-label={`Change purpose for ${title}`}
                                  value={selection.purpose}
                                  onChange={(e) =>
                                    onUpdateSelection(
                                      {
                                        songId: selection.songId,
                                        eventGroup: selection.eventGroup,
                                        purpose: selection.purpose,
                                      },
                                      selection.eventGroup,
                                      e.target.value as SelectionPurpose,
                                    )
                                  }
                                  className="h-7 rounded-md border border-[#30282e] bg-[#0b0a0c] px-2 text-[11px] text-[#d9b98c]"
                                >
                                  {SELECTION_PURPOSES.map((p) => (
                                    <option key={p} value={p}>
                                      {p}
                                    </option>
                                  ))}
                                </select>
                              </>
                            )}
                            {song?.youtubeUrl && (
                              <a
                                href={song.youtubeUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-[#30282e] bg-[#1b181d] px-2.5 py-1 text-[11px] text-[#e7a0ad]"
                              >
                                <ExternalLink className="size-3" /> Link
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                if (onRemoveSelection) {
                                  onRemoveSelection(
                                    selection.songId,
                                    selection.eventGroup,
                                    selection.purpose,
                                  );
                                } else {
                                  onToggleSongSelect(selection.songId);
                                }
                              }}
                              className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                              aria-label={`Remove ${title}`}
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {group.customSongs.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-[#f7f0ee]">{req.songTitle}</p>
                            <span className="rounded-full border border-[#c56c7d]/40 bg-[#762d40]/40 px-2 py-0.5 text-[10px] text-[#e7a0ad]">
                              Client Added · {req.eventGroup}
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

      {/* Persistent Smooth Audio Mini-Player */}
      {playingSong && (
        <div
          role="region"
          aria-label="Audio Player"
          className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 rounded-2xl border border-[#c56c7d]/40 bg-[#151317]/95 px-4 py-3 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center gap-3">
            {playingSong.thumbnailUrl ? (
              <img
                src={playingSong.thumbnailUrl}
                alt={playingSong.title}
                className="size-11 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#762d40]/50 text-[#e7a0ad]">
                <Disc3 className={`size-5 ${isAudioPlaying ? "animate-spin" : ""}`} />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#f7f0ee]">
                    {playingSong.title}
                  </p>
                  <p className="truncate text-[11px] text-[#b8adb2]">
                    {playingSong.artist} · {playingSong.eventGroup}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[#82767d]">
                  <span>{formatSeconds(audioCurrentTime)}</span>
                  <span>/</span>
                  <span>{formatSeconds(audioDuration || playingSong.durationSeconds)}</span>
                </div>
              </div>
              <input
                type="range"
                aria-label="Audio progress"
                min={0}
                max={Math.max(1, audioDuration || playingSong.durationSeconds || 1)}
                value={audioCurrentTime}
                onChange={(e) => onSeekAudio?.(Number(e.target.value))}
                className="mt-1.5 h-1.5 w-full cursor-pointer accent-[#c56c7d]"
              />
            </div>

            <button
              type="button"
              onClick={() => onTogglePlay(playingSong)}
              aria-label={isAudioPlaying ? "Pause audio" : "Play audio"}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#c56c7d] text-[#0b0a0c] hover:bg-[#e7a0ad]"
            >
              {isAudioPlaying ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
            </button>

            {onCloseAudioPlayer && (
              <button
                type="button"
                onClick={onCloseAudioPlayer}
                aria-label="Close audio player"
                className="rounded-lg p-1.5 text-[#82767d] hover:bg-[#1b181d] hover:text-[#f7f0ee]"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
