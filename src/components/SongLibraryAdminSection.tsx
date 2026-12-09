import { useState, useEffect, useCallback } from "react";
import {
  Music2,
  Users,
  CheckCircle2,
  XCircle,
  Clock3,
  Plus,
  Trash2,
  Library,
  Search,
  RefreshCw,
  AlertCircle,
  FolderPlus,
  Calendar,
  ExternalLink,
  Edit2,
  Archive,
  ArchiveRestore,
  Play,
  Pause,
  ChevronRight,
  ArrowLeft,
  FileAudio,
  Tag,
  Check,
  Youtube,
  Video,
  X,
  ListMusic,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { songLibraryConfig } from "@/config/songLibraryConfig";
import {
  getClients,
  getSongLibraries,
  approveClient,
  rejectClient,
  createSongLibrary,
  updateSongLibrary,
  archiveSongLibrary,
  assignClientToLibrary,
  addLibraryToClient,
  removeLibraryFromClient,
  assignClientToLibraries,
  deleteSongLibrary,
  getSongsByLibrary,
  addSongToLibrary,
  updateSong,
  deleteSong,
  getSongPlaybackUrl,
  uploadSongAudio,
  getClientCompleteSelections,
  deleteClientProfile,
  extractYouTubeVideoId,
} from "@/lib/songLibraryService";
import {
  WEDDING_EVENT_GROUPS,
  type ClientProfile,
  type SongLibraryRecord,
  type ClientApprovalStatus,
  type SongItem,
  type WeddingEventGroup,
  type SelectionPurpose,
  type ClientSongSelectionItem,
  type ClientCustomSongRequest,
} from "@/types/songLibrary";

export function SongLibraryAdminSection() {
  const [activeTab, setActiveTab] = useState<"clients" | "libraries">("clients");
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [libraries, setLibraries] = useState<SongLibraryRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [successMessage, setSuccessMessage] = useState<string>("");

  // Search & Filter state
  const [clientSearchQuery, setClientSearchQuery] = useState<string>("");
  const [clientStatusFilter, setClientStatusFilter] = useState<"all" | ClientApprovalStatus>("all");
  const [showArchivedLibraries, setShowArchivedLibraries] = useState<boolean>(false);

  // Rejection modal / state
  const [rejectingClientId, setRejectingClientId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");

  // Library Creation / Editing State
  const [isCreatingLibrary, setIsCreatingLibrary] = useState<boolean>(false);
  const [editingLibraryId, setEditingLibraryId] = useState<string | null>(null);
  const [libFormName, setLibFormName] = useState<string>("");
  const [libFormDesc, setLibFormDesc] = useState<string>("");
  const [submittingLibrary, setSubmittingLibrary] = useState<boolean>(false);

  // Selected library for browsing & managing songs
  const [selectedLibraryForSongs, setSelectedLibraryForSongs] = useState<SongLibraryRecord | null>(
    null,
  );
  const [librarySongs, setLibrarySongs] = useState<SongItem[]>([]);
  const [loadingSongs, setLoadingSongs] = useState<boolean>(false);

  // Song Creation / Editing State
  const [isAddingSong, setIsAddingSong] = useState<boolean>(false);
  const [editingSongId, setEditingSongId] = useState<string | null>(null);
  const [songTitle, setSongTitle] = useState<string>("");
  const [songArtist, setSongArtist] = useState<string>("");
  const [songEventGroup, setSongEventGroup] = useState<WeddingEventGroup>("Haldi");
  const [songLanguage, setSongLanguage] = useState<string>("");
  const [songMood, setSongMood] = useState<string>("");
  const [songThumbnailUrl, setSongThumbnailUrl] = useState<string>("");
  const [songAudioRef, setSongAudioRef] = useState<string>("");
  const [songYoutubeUrl, setSongYoutubeUrl] = useState<string>("");
  const [songFile, setSongFile] = useState<File | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState<boolean>(false);
  const [submittingSong, setSubmittingSong] = useState<boolean>(false);

  // YouTube Music Search & Direct URL State
  const [isSearchingYouTube, setIsSearchingYouTube] = useState<boolean>(false);
  const [ytActiveTab, setYtActiveTab] = useState<"search" | "direct">("search");
  const [directYtUrl, setDirectYtUrl] = useState<string>("");
  const [directYtTitle, setDirectYtTitle] = useState<string>("");
  const [directYtArtist, setDirectYtArtist] = useState<string>("");
  const [directYtSubmitting, setDirectYtSubmitting] = useState<boolean>(false);
  const [ytSearchQuery, setYtSearchQuery] = useState<string>("");
  const [ytSearching, setYtSearching] = useState<boolean>(false);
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
  const [ytSelectedCategory, setYtSelectedCategory] = useState<WeddingEventGroup>("Bride Entry");
  const [ytPreviewVideoId, setYtPreviewVideoId] = useState<string | null>(null);
  const [ytAddingVideoId, setYtAddingVideoId] = useState<string | null>(null);

  // Audio preview player state
  const [playingSongId, setPlayingSongId] = useState<string | null>(null);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);

  // Map for pending client library selection dropdown
  const [selectedLibraryMap, setSelectedLibraryMap] = useState<Record<string, string>>({});

  // View Client Selections Modal State
  const [inspectingClient, setInspectingClient] = useState<ClientProfile | null>(null);
  const [inspectingSelections, setInspectingSelections] = useState<{
    selectedSongs: SongItem[];
    selections?: Array<ClientSongSelectionItem & { song: SongItem }>;
    customRequests: ClientCustomSongRequest[];
    notes?: string | undefined;
  } | null>(null);
  const [loadingInspectingSelections, setLoadingInspectingSelections] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const [fetchedClients, fetchedLibraries] = await Promise.all([
        getClients(),
        getSongLibraries(true), // Include archived for admin
      ]);
      setClients(fetchedClients);
      setLibraries(fetchedLibraries);

      // Initialize default library mapping for pending clients
      const initialMap: Record<string, string> = {};
      const activeLibs = fetchedLibraries.filter((l) => !l.isArchived);
      const firstActive = activeLibs[0];
      fetchedClients.forEach((c) => {
        if (c.assignedLibraryId) {
          initialMap[c.id] = c.assignedLibraryId;
        } else if (firstActive) {
          initialMap[c.id] = firstActive.id;
        }
      });
      setSelectedLibraryMap(initialMap);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load song library data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Load songs when a library is selected
  const loadSongs = useCallback(async (libraryId: string) => {
    setLoadingSongs(true);
    try {
      const songs = await getSongsByLibrary(libraryId);
      setLibrarySongs(songs);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load songs for library.");
    } finally {
      setLoadingSongs(false);
    }
  }, []);

  useEffect(() => {
    if (selectedLibraryForSongs) {
      void loadSongs(selectedLibraryForSongs.id);
    }
  }, [selectedLibraryForSongs, loadSongs]);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      if (audioElement) {
        audioElement.pause();
      }
    };
  }, [audioElement]);

  const handleTogglePlay = async (songId: string, audioPath?: string) => {
    if (playingSongId === songId) {
      if (audioElement) audioElement.pause();
      setPlayingSongId(null);
    } else {
      if (audioElement) audioElement.pause();
      try {
        const url = await getSongPlaybackUrl(audioPath || songId);
        if (!url) {
          setErrorMessage("Playback audio preview is not available for this song.");
          return;
        }
        const audio = new Audio(url);
        audio.onended = () => setPlayingSongId(null);
        audio.play().catch(() => {
          setPlayingSongId(null);
        });
        setAudioElement(audio);
        setPlayingSongId(songId);
      } catch {
        setErrorMessage("Could not load audio preview.");
      }
    }
  };

  // CLIENT APPROVAL ACTIONS
  const handleApprove = async (clientId: string) => {
    setErrorMessage("");
    setSuccessMessage("");
    const activeLibs = libraries.filter((l) => !l.isArchived);
    const libraryId = selectedLibraryMap[clientId] || activeLibs[0]?.id;

    try {
      const res = await approveClient(clientId, libraryId);
      if (!res.success) {
        setErrorMessage(res.error || "Approval failed.");
        return;
      }
      setSuccessMessage(
        `Client successfully approved${libraryId ? " and assigned to library." : "."}`,
      );
      // Optimistic state update
      const libObj = libraries.find((l) => l.id === libraryId);
      setClients((prev) =>
        prev.map((c) => {
          if (c.id !== clientId) return c;
          const assignedIds = libraryId ? [libraryId] : [];
          const assignedNames = libObj?.name ? [libObj.name] : [];
          return {
            ...c,
            approvalStatus: "approved",
            assignedLibraryId: libraryId || null,
            assignedLibraryName: libObj?.name,
            assignedLibraryIds: assignedIds,
            assignedLibraryNames: assignedNames,
          };
        }),
      );
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error executing approval.");
    }
  };

  const handleStartReject = (clientId: string) => {
    setRejectingClientId(clientId);
    setRejectReason("");
  };

  const handleConfirmReject = async () => {
    if (!rejectingClientId) return;
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const res = await rejectClient(rejectingClientId, rejectReason);
      if (!res.success) {
        setErrorMessage(res.error || "Rejection failed.");
        return;
      }
      setSuccessMessage("Client registration rejected.");
      setRejectingClientId(null);
      setRejectReason("");
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error executing rejection.");
    }
  };

  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);

  const handleDeleteClient = async (clientId: string, clientName: string) => {
    if (
      !window.confirm(
        `Are you sure you want to permanently delete client "${clientName}"? This action cannot be undone.`,
      )
    ) {
      return;
    }
    setDeletingClientId(clientId);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const res = await deleteClientProfile(clientId);
      if (!res.success) {
        setErrorMessage(res.error || "Failed to delete client account.");
        return;
      }
      setSuccessMessage(`Client "${clientName}" has been permanently deleted.`);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error deleting client account.");
    } finally {
      setDeletingClientId(null);
    }
  };

  const handleInspectClientSelections = async (client: ClientProfile) => {
    setInspectingClient(client);
    setLoadingInspectingSelections(true);
    try {
      const details = await getClientCompleteSelections(client.id);
      setInspectingSelections(details);
    } catch {
      setInspectingSelections({ selectedSongs: [], customRequests: [] });
    } finally {
      setLoadingInspectingSelections(false);
    }
  };

  const handleAddLibraryToClient = async (clientId: string, libraryId: string) => {
    if (!libraryId) return;
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const libObj = libraries.find((l) => l.id === libraryId);
      const res = await addLibraryToClient(clientId, libraryId);
      if (!res.success) {
        setErrorMessage(res.error || "Failed to add library assignment.");
        return;
      }
      setSuccessMessage("Library successfully added to client.");
      // Optimistic state update
      setClients((prev) =>
        prev.map((c) => {
          if (c.id !== clientId) return c;
          const currentIds =
            c.assignedLibraryIds || (c.assignedLibraryId ? [c.assignedLibraryId] : []);
          const currentNames =
            c.assignedLibraryNames || (c.assignedLibraryName ? [c.assignedLibraryName] : []);
          if (!currentIds.includes(libraryId)) {
            const nextIds = [...currentIds, libraryId];
            const nextNames = [...currentNames, libObj?.name || "Library"];
            return {
              ...c,
              assignedLibraryId: nextIds[0] || null,
              assignedLibraryName: nextNames.join(", "),
              assignedLibraryIds: nextIds,
              assignedLibraryNames: nextNames,
            };
          }
          return c;
        }),
      );
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error adding library.");
    }
  };

  const handleRemoveLibraryFromClient = async (clientId: string, libraryId: string) => {
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const res = await removeLibraryFromClient(clientId, libraryId);
      if (!res.success) {
        setErrorMessage(res.error || "Failed to remove library assignment.");
        return;
      }
      setSuccessMessage("Library assignment removed.");
      // Optimistic state update
      setClients((prev) =>
        prev.map((c) => {
          if (c.id !== clientId) return c;
          const libMap = new Map(libraries.map((l) => [l.id, l.name]));
          const nextIds = (c.assignedLibraryIds || []).filter((id) => id !== libraryId);
          const nextNames = nextIds.map((id) => libMap.get(id)).filter(Boolean) as string[];
          return {
            ...c,
            assignedLibraryId: nextIds[0] || null,
            assignedLibraryName: nextNames.join(", "),
            assignedLibraryIds: nextIds,
            assignedLibraryNames: nextNames,
          };
        }),
      );
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error removing library.");
    }
  };

  const handleAssignLibrary = async (clientId: string, libraryId: string) => {
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const res = await assignClientToLibrary(clientId, libraryId);
      if (!res.success) {
        setErrorMessage(res.error || "Failed to assign library.");
        return;
      }
      setSuccessMessage("Client library assignment updated.");
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error assigning library.");
    }
  };

  // LIBRARY CRUD ACTIONS
  const handleSaveLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setSubmittingLibrary(true);

    try {
      if (editingLibraryId) {
        const res = await updateSongLibrary(editingLibraryId, libFormName, libFormDesc);
        if (!res.success || !res.library) {
          setErrorMessage(res.error || "Could not update library.");
          return;
        }
        setSuccessMessage(`Library "${res.library.name}" updated successfully.`);
        setEditingLibraryId(null);
        setLibraries((prev) =>
          prev.map((l) => (l.id === res.library!.id ? { ...l, ...res.library! } : l)),
        );
      } else {
        const res = await createSongLibrary(libFormName, libFormDesc);
        if (!res.success || !res.library) {
          setErrorMessage(res.error || "Could not create library.");
          return;
        }
        setSuccessMessage(`Library "${res.library.name}" created successfully.`);
        setIsCreatingLibrary(false);
        setLibraries((prev) => [res.library!, ...prev.filter((l) => l.id !== res.library!.id)]);
      }

      setLibFormName("");
      setLibFormDesc("");
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error saving library.");
    } finally {
      setSubmittingLibrary(false);
    }
  };

  const handleStartEditLibrary = (lib: SongLibraryRecord) => {
    setEditingLibraryId(lib.id);
    setIsCreatingLibrary(false);
    setLibFormName(lib.name);
    setLibFormDesc(lib.description);
  };

  const handleArchiveLibrary = async (lib: SongLibraryRecord) => {
    if (!lib.isArchived && lib.clientCount > 0) {
      setErrorMessage(
        `Cannot archive library "${lib.name}": There are ${lib.clientCount} clients currently assigned to this library. Please reassign or unassign clients before archiving.`,
      );
      return;
    }
    const actionLabel = lib.isArchived ? "unarchive" : "archive";
    if (!confirm(`Are you sure you want to ${actionLabel} the library "${lib.name}"?`)) {
      return;
    }
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const res = await archiveSongLibrary(lib.id, !lib.isArchived);
      if (!res.success) {
        setErrorMessage(res.error || "Could not update archive status.");
        return;
      }
      setSuccessMessage(lib.isArchived ? "Library unarchived." : "Library archived.");
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error toggling archive.");
    }
  };

  const handleDeleteLibrary = async (lib: SongLibraryRecord) => {
    if (lib.clientCount > 0) {
      setErrorMessage(
        `Cannot delete library "${lib.name}": There are ${lib.clientCount} clients currently assigned to this library. Please reassign clients before deleting.`,
      );
      return;
    }
    if (
      !confirm(
        `Are you sure you want to delete the library "${lib.name}"? This action cannot be undone.`,
      )
    ) {
      return;
    }
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const res = await deleteSongLibrary(lib.id);
      if (!res.success) {
        setErrorMessage(res.error || "Could not delete library.");
        return;
      }
      setSuccessMessage(`Library "${lib.name}" deleted successfully.`);
      if (selectedLibraryForSongs?.id === lib.id) {
        setSelectedLibraryForSongs(null);
      }
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error deleting library.");
    }
  };

  // SONG CRUD ACTIONS
  const handleSaveSong = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLibraryForSongs) return;

    setErrorMessage("");
    setSuccessMessage("");
    setSubmittingSong(true);

    try {
      let finalAudioPath = songAudioRef.trim() || undefined;

      // If user uploaded a new audio file, upload to storage bucket
      if (songFile) {
        setUploadingAudio(true);
        const uploadRes = await uploadSongAudio(selectedLibraryForSongs.id, songFile);
        if (!uploadRes.success || !uploadRes.storagePath) {
          setErrorMessage(uploadRes.error || "Failed to upload audio file.");
          setSubmittingSong(false);
          setUploadingAudio(false);
          return;
        }
        finalAudioPath = uploadRes.storagePath;
      }

      // Check for YouTube URL input
      const rawYtUrl = songYoutubeUrl.trim();
      const extractedVideoId = rawYtUrl ? extractYouTubeVideoId(rawYtUrl) : null;
      const ytVideoId = extractedVideoId || undefined;
      const ytThumbnail =
        songThumbnailUrl.trim() ||
        (extractedVideoId
          ? `https://img.youtube.com/vi/${extractedVideoId}/hqdefault.jpg`
          : undefined);

      if (editingSongId) {
        const res = await updateSong(editingSongId, {
          title: songTitle,
          artist: songArtist,
          eventGroup: songEventGroup,
          language: songLanguage,
          mood: songMood,
          ...(finalAudioPath ? { audioFileName: finalAudioPath } : {}),
          ...(rawYtUrl ? { youtubeUrl: rawYtUrl } : {}),
          ...(ytVideoId ? { youtubeVideoId: ytVideoId } : {}),
          ...(ytThumbnail ? { thumbnailUrl: ytThumbnail } : {}),
        });
        if (!res.success || !res.song) {
          setErrorMessage(res.error || "Failed to update song.");
          return;
        }
        setSuccessMessage(`Song "${res.song.title}" updated.`);
        setEditingSongId(null);
      } else {
        const res = await addSongToLibrary({
          libraryId: selectedLibraryForSongs.id,
          title: songTitle,
          artist: songArtist,
          eventGroup: songEventGroup,
          language: songLanguage || undefined,
          mood: songMood || undefined,
          ...(finalAudioPath ? { audioFileName: finalAudioPath } : {}),
          ...(rawYtUrl ? { youtubeUrl: rawYtUrl } : {}),
          ...(ytVideoId ? { youtubeVideoId: ytVideoId } : {}),
          ...(ytThumbnail ? { thumbnailUrl: ytThumbnail } : {}),
        });
        if (!res.success || !res.song) {
          setErrorMessage(res.error || "Failed to add song.");
          return;
        }
        setSuccessMessage(`Song "${res.song.title}" added to library.`);
        setIsAddingSong(false);
      }

      setSongTitle("");
      setSongArtist("");
      setSongLanguage("");
      setSongMood("");
      setSongThumbnailUrl("");
      setSongAudioRef("");
      setSongYoutubeUrl("");
      setSongFile(null);
      setSongEventGroup("Haldi");
      await loadSongs(selectedLibraryForSongs.id);
      await loadData(); // refresh counts
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error saving song.");
    } finally {
      setSubmittingSong(false);
      setUploadingAudio(false);
    }
  };

  const handleStartEditSong = (song: SongItem) => {
    setEditingSongId(song.id);
    setIsAddingSong(false);
    setSongTitle(song.title);
    setSongArtist(song.artist);
    setSongEventGroup(song.eventGroup);
    setSongLanguage(song.language || "");
    setSongMood(song.mood || "");
    setSongThumbnailUrl(song.thumbnailUrl || "");
    setSongAudioRef(song.audioFileName || "");
    setSongYoutubeUrl(
      song.youtubeUrl ||
        (song.youtubeVideoId ? `https://www.youtube.com/watch?v=s${song.youtubeVideoId}` : ""),
    );
  };

  // Direct YouTube URL quick-add handler
  const handleAddDirectYouTubeSong = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLibraryForSongs) {
      setErrorMessage("Please select a library first.");
      return;
    }

    const inputUrl = directYtUrl.trim();
    if (!inputUrl) {
      setErrorMessage("Please provide a YouTube video URL or ID.");
      return;
    }

    const videoId = extractYouTubeVideoId(inputUrl);
    if (!videoId) {
      setErrorMessage("Could not parse a valid YouTube Video ID from the provided URL.");
      return;
    }

    setDirectYtSubmitting(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const cleanTitle = directYtTitle.trim() || `YouTube Song (${videoId})`;
      const cleanArtist = directYtArtist.trim() || "YouTube Creator";
      const fullUrl = inputUrl.startsWith("http")
        ? inputUrl
        : `https://www.youtube.com/watch?v=${videoId}`;
      const thumbUrl = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

      const res = await addSongToLibrary({
        libraryId: selectedLibraryForSongs.id,
        title: cleanTitle,
        artist: cleanArtist,
        eventGroup: ytSelectedCategory,
        youtubeVideoId: videoId,
        youtubeUrl: fullUrl,
        thumbnailUrl: thumbUrl,
        channelName: cleanArtist,
      });

      if (!res.success || !res.song) {
        setErrorMessage(res.error || "Failed to add YouTube song.");
        return;
      }

      setSuccessMessage(`"${res.song.title}" added to ${ytSelectedCategory} in this library.`);
      setDirectYtUrl("");
      setDirectYtTitle("");
      setDirectYtArtist("");
      await loadSongs(selectedLibraryForSongs.id);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error adding YouTube song.");
    } finally {
      setDirectYtSubmitting(false);
    }
  };

  const handleDeleteSong = async (songId: string, title: string) => {
    if (!confirm(`Are you sure you want to remove "${title}"?`)) return;
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const res = await deleteSong(songId);
      if (!res.success) {
        setErrorMessage(res.error || "Failed to delete song.");
        return;
      }
      setSuccessMessage(`Song "${title}" removed.`);
      if (selectedLibraryForSongs) {
        await loadSongs(selectedLibraryForSongs.id);
      }
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error deleting song.");
    }
  };

  // Search YouTube Handler via secure server endpoint
  const handleSearchYouTube = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = ytSearchQuery.trim();
    if (!query) return;

    setYtSearching(true);
    setErrorMessage("");
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(query)}&limit=12`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Server responded with ${res.status}`);
      }
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "YouTube search failed.");
      }
      setYtSearchResults(data.results || []);
      if ((data.results || []).length === 0) {
        setErrorMessage("No YouTube results found for your search query.");
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to search YouTube.");
    } finally {
      setYtSearching(false);
    }
  };

  // Add YouTube Video to Library
  const handleAddYouTubeSongToLibrary = async (video: {
    videoId: string;
    title: string;
    channelName: string;
    thumbnailUrl: string;
    youtubeUrl: string;
  }) => {
    if (!selectedLibraryForSongs) {
      setErrorMessage("Please select a library first.");
      return;
    }

    setYtAddingVideoId(video.videoId);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const res = await addSongToLibrary({
        libraryId: selectedLibraryForSongs.id,
        title: video.title,
        artist: video.channelName,
        eventGroup: ytSelectedCategory,
        youtubeVideoId: video.videoId,
        channelName: video.channelName,
        thumbnailUrl: video.thumbnailUrl,
        youtubeUrl: video.youtubeUrl,
      });

      if (!res.success || !res.song) {
        setErrorMessage(res.error || "Failed to add YouTube video to library.");
        return;
      }

      setSuccessMessage(`"${video.title}" added to ${ytSelectedCategory} in this library.`);
      await loadSongs(selectedLibraryForSongs.id);
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error adding YouTube track.");
    } finally {
      setYtAddingVideoId(null);
    }
  };

  // Filtered clients list
  const filteredClients = clients.filter((c) => {
    const matchesStatus = clientStatusFilter === "all" || c.approvalStatus === clientStatusFilter;
    const query = clientSearchQuery.trim().toLowerCase();
    const matchesQuery =
      !query ||
      c.fullName.toLowerCase().includes(query) ||
      c.email.toLowerCase().includes(query) ||
      (c.partnerName && c.partnerName.toLowerCase().includes(query)) ||
      (c.assignedLibraryName && c.assignedLibraryName.toLowerCase().includes(query)) ||
      (c.assignedLibraryNames &&
        c.assignedLibraryNames.some((n) => n.toLowerCase().includes(query)));
    return matchesStatus && matchesQuery;
  });

  const pendingClientCount = clients.filter((c) => c.approvalStatus === "pending").length;
  const approvedClientCount = clients.filter((c) => c.approvalStatus === "approved").length;
  const rejectedClientCount = clients.filter((c) => c.approvalStatus === "rejected").length;
  const activeLibraries = showArchivedLibraries
    ? libraries
    : libraries.filter((l) => !l.isArchived);

  return (
    <div className="space-y-6">
      {/* Demo Data Banner (Gated behind isMockMode) */}
      {songLibraryConfig.isMockMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <span className="flex size-2 rounded-full bg-amber-600 animate-pulse" />
            <span className="font-semibold">Demo Data Mode Active:</span>
            <span>
              All client approvals, libraries, and assignments are running on the isolated mock
              service layer.
            </span>
          </div>
          <a
            href="/client"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-amber-900 underline hover:text-amber-950"
          >
            <span>Open Client Portal in New Tab</span>
            <ExternalLink className="size-3" />
          </a>
        </div>
      )}

      {/* Main Header with Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[#f7f0ee]">
            Song Library & Client Approvals
          </h2>
          <p className="mt-0.5 text-xs text-[#b8adb2]">
            Approve wedding clients, manage the shared song library, and view client song selections.
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-2 rounded-xl bg-[#1b181d] border border-[#30282e] p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setActiveTab("clients");
              setSelectedLibraryForSongs(null);
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-all ${
              activeTab === "clients"
                ? "bg-[#762d40] text-white shadow-[0_0_10px_rgba(197,108,125,0.25)] border border-[#c56c7d]/40 font-semibold"
                : "text-[#b8adb2] hover:text-[#f7f0ee]"
            }`}
          >
            <Users className="size-3.5" />
            <span>Clients & Approvals</span>
            {pendingClientCount > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.2 text-[10px] font-bold text-amber-800">
                {pendingClientCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("libraries")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-all ${
              activeTab === "libraries"
                ? "bg-[#762d40] text-white shadow-[0_0_10px_rgba(197,108,125,0.25)] border border-[#c56c7d]/40 font-semibold"
                : "text-[#b8adb2] hover:text-[#f7f0ee]"
            }`}
          >
            <Library className="size-3.5" />
            <span>Song Libraries ({libraries.length})</span>
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {errorMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <AlertCircle className="size-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-semibold">Action Failed:</span> {errorMessage}
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage("")}
            className="text-rose-600 hover:text-rose-800 font-bold ml-2"
          >
            ×
          </button>
        </div>
      )}

      {successMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
          <CheckCircle2 className="size-4 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{successMessage}</div>
          <button
            type="button"
            onClick={() => setSuccessMessage("")}
            className="text-emerald-600 hover:text-emerald-800 font-bold ml-2"
          >
            ×
          </button>
        </div>
      )}

      {/* TAB 1: CLIENTS & APPROVALS */}
      {activeTab === "clients" && (
        <div className="space-y-4">
          {pendingClientCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              <div className="flex items-center gap-2.5">
                <Clock3 className="size-4 shrink-0 text-amber-400" />
                <div>
                  <span className="font-semibold text-amber-100">
                    Pending Client Registrations ({pendingClientCount}):
                  </span>{" "}
                  New client accounts require Admin approval before they can access the Client Song
                  Portal.
                </div>
              </div>
              {clientStatusFilter !== "pending" && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setClientStatusFilter("pending")}
                  className="h-7 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-100 hover:bg-amber-500/30 text-xs px-3"
                >
                  Review Pending ({pendingClientCount})
                </Button>
              )}
            </div>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#30282e] bg-[#151317] p-3 shadow-2xs">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#a09d93]" />
              <Input
                placeholder="Search clients by name, partner, email, or library..."
                value={clientSearchQuery}
                onChange={(e) => setClientSearchQuery(e.target.value)}
                className="h-8 pl-8 text-xs border-[#30282e] bg-[#1b181d] text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[#89887e]">Status:</span>
              {(["all", "pending", "approved", "rejected"] as const).map((status) => {
                const count =
                  status === "all"
                    ? clients.length
                    : status === "pending"
                      ? pendingClientCount
                      : status === "approved"
                        ? approvedClientCount
                        : rejectedClientCount;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setClientStatusFilter(status)}
                    className={`capitalize rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      clientStatusFilter === status
                        ? "bg-[#762d40] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)]"
                        : "bg-[#1b181d] text-[#b8adb2] hover:bg-[#252026]"
                    }`}
                  >
                    {status} ({count})
                  </button>
                );
              })}
              <Button
                variant="ghost"
                size="sm"
                onClick={loadData}
                disabled={loading}
                className="h-7 text-xs text-[#b8adb2] hover:text-[#f7f0ee]"
              >
                <RefreshCw className={`size-3 mr-1 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
            </div>
          </div>

          {/* Rejection Modal / Dialog Box */}
          {rejectingClientId && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-rose-900 font-medium text-xs">
                <AlertCircle className="size-4 text-rose-700" />
                <span>
                  Provide an optional reason for declining client registration (shown to the client
                  on their rejected screen):
                </span>
              </div>
              <Input
                placeholder="e.g. Incomplete booking details, please verify your shoot contract."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="text-xs bg-[#1b181d] border-[#30282e] text-[#f7f0ee]"
              />
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setRejectingClientId(null)}
                  className="h-7 text-xs text-[#b8adb2]"
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleConfirmReject}
                  className="h-7 bg-rose-700 hover:bg-rose-800 text-white text-xs px-3 rounded-lg"
                >
                  Confirm Rejection
                </Button>
              </div>
            </div>
          )}

          {/* Clients Table */}
          <div className="rounded-2xl border border-[#30282e] bg-[#151317] shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#30282e] bg-[#100d10] font-medium text-[#b8adb2]">
                  <tr>
                    <th className="px-4 py-3">Couple / Client</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Wedding Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Assigned Library</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#30282e]">
                  {filteredClients.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[#89887e]">
                        {loading
                          ? "Loading clients..."
                          : "No client registrations match the filter."}
                      </td>
                    </tr>
                  ) : (
                    filteredClients.map((client) => {
                      const isPending = client.approvalStatus === "pending";
                      const isApproved = client.approvalStatus === "approved";
                      const isRejected = client.approvalStatus === "rejected";

                      return (
                        <tr key={client.id} className="hover:bg-[#1b181d] transition-colors">
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-[#f7f0ee]">{client.fullName}</div>
                            {client.partnerName && (
                              <div className="text-[11px] text-[#b8adb2]">
                                &amp; {client.partnerName}
                              </div>
                            )}
                            {client.createdAt && (
                              <div className="text-[10px] text-[#82767d] mt-0.5">
                                Registered:{" "}
                                {new Date(client.createdAt).toLocaleDateString("en-IN", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                })}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-[#b8adb2]">
                            <div>{client.email}</div>
                            {client.phone && (
                              <div className="text-[11px] text-[#89887e]">{client.phone}</div>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-[#b8adb2]">
                            {client.weddingDate ? (
                              <div className="flex items-center gap-1">
                                <Calendar className="size-3 text-[#99968c]" />
                                <span>{client.weddingDate}</span>
                              </div>
                            ) : (
                              <span className="text-[#a09d93]">Not set</span>
                            )}
                          </td>

                          <td className="px-4 py-3.5">
                            {isPending && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                <Clock3 className="size-3" /> Pending Review
                              </span>
                            )}
                            {isApproved && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                                <CheckCircle2 className="size-3" /> Approved
                              </span>
                            )}
                            {isRejected && (
                              <div>
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800">
                                  <XCircle className="size-3" /> Rejected
                                </span>
                                {client.rejectionReason && (
                                  <div
                                    className="text-[10px] text-rose-700 italic mt-0.5 max-w-[180px] truncate"
                                    title={client.rejectionReason}
                                  >
                                    Reason: {client.rejectionReason}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3.5">
                            {isApproved ? (
                              <span className="inline-flex items-center rounded-md border border-[#30282e] bg-[#1b181d] px-2.5 py-1 text-[11px] font-medium text-[#d9b98c]">
                                Shared Studio Library
                              </span>
                            ) : isPending ? (
                              <span className="text-xs text-[#82767d]">
                                Shared Library (upon approval)
                              </span>
                            ) : (
                              <span className="text-[#a09d93]">None</span>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                            {isPending && (
                              <>
                                <Button
                                  size="sm"
                                  onClick={() => handleApprove(client.id)}
                                  className="h-7 studio-glow-button bg-[#762d40] hover:bg-[#c56c7d] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)] text-xs px-2.5 rounded-lg"
                                >
                                  <CheckCircle2 className="size-3 mr-1" />
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleStartReject(client.id)}
                                  className="h-7 border-rose-200 text-rose-700 hover:bg-rose-50 text-xs px-2.5 rounded-lg"
                                >
                                  <XCircle className="size-3 mr-1" />
                                  Reject
                                </Button>
                              </>
                            )}

                            {isRejected && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleApprove(client.id)}
                                className="h-7 border-[#30282e] text-[#e7a0ad] hover:bg-[#252026] text-xs px-2.5 rounded-lg"
                              >
                                <RefreshCw className="size-3 mr-1" />
                                Re-approve
                              </Button>
                            )}

                            {isApproved && (
                              <div className="inline-flex items-center gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void handleInspectClientSelections(client)}
                                  className="h-7 border-[#30282e] bg-[#1b181d] text-[#e7a0ad] hover:bg-[#252026] text-xs px-2.5 rounded-lg shadow-2xs"
                                >
                                  <ListMusic className="size-3 mr-1 text-[#526052]" />
                                  View Songs
                                </Button>
                                <span className="text-[11px] text-[#89887e]">
                                  Reviewed by {client.reviewedBy || "Studio"}
                                </span>
                              </div>
                            )}

                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleDeleteClient(client.id, client.fullName)}
                              disabled={deletingClientId === client.id}
                              title="Delete Client Account"
                              className="h-7 px-2 text-rose-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg ml-1"
                            >
                              <Trash2 className="size-3.5 text-rose-400" />
                              <span className="sr-only">Delete</span>
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SONG LIBRARIES & SONGS MANAGEMENT */}
      {activeTab === "libraries" && (
        <div className="space-y-5">
          {/* VIEW A: Browsing / Managing songs inside a specific library */}
          {selectedLibraryForSongs ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#30282e] pb-4">
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedLibraryForSongs(null);
                      setIsAddingSong(false);
                      setEditingSongId(null);
                    }}
                    className="h-8 border-[#30282e] text-xs text-[#f7f0ee]"
                  >
                    <ArrowLeft className="size-3.5 mr-1" />
                    Back to Libraries
                  </Button>
                  <div>
                    <h3 className="text-base font-semibold text-[#f7f0ee] flex items-center gap-2">
                      <span>{selectedLibraryForSongs.name}</span>
                      {selectedLibraryForSongs.isArchived && (
                        <span className="rounded-full bg-[#252026] px-2 py-0.5 text-[10px] font-medium text-[#b8adb2]">
                          Archived
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-[#b8adb2]">{selectedLibraryForSongs.description}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      setIsSearchingYouTube(!isSearchingYouTube);
                      setYtActiveTab("search");
                      setIsAddingSong(false);
                      setEditingSongId(null);
                    }}
                    className="h-9 bg-[#762d40] hover:bg-[#c56c7d] text-[#f7f0ee] hover:!text-[#0b0a0c] border border-[#c56c7d]/40 text-xs font-medium px-3.5 rounded-xl flex items-center gap-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_20px_rgba(197,108,125,0.3)]"
                  >
                    <Youtube className="size-3.5" />
                    <span>{isSearchingYouTube ? "Close YouTube Search" : "YouTube Search"}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsAddingSong(!isAddingSong);
                      setIsSearchingYouTube(false);
                      setEditingSongId(null);
                      setSongTitle("");
                      setSongArtist("");
                      setSongAudioRef("");
                    }}
                    className="h-8 border-[#30282e] text-xs px-3 rounded-lg"
                  >
                    <Plus className="size-3.5 mr-1" />
                    {isAddingSong ? "Cancel" : "Manual / File Upload"}
                  </Button>
                </div>
              </div>

              {/* YouTube Music Search Interface */}
              {isSearchingYouTube && (
                <div className="rounded-2xl border border-[#c56c7d]/35 bg-gradient-to-b from-[#1b1418] to-[#121014] p-5 shadow-[0_12px_36px_rgba(0,0,0,0.45)] space-y-4 transition-all duration-200">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#30282e] pb-3.5">
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#d9b98c] flex items-center gap-1.5">
                        <Youtube className="size-4 text-[#e7a0ad]" />
                        YouTube Music Search &amp; Import
                      </h4>
                      <p className="mt-1 text-xs text-[#b8adb2]">
                        Search YouTube by title, artist, or keywords, preview videos, and add
                        directly to{" "}
                        <strong className="text-[#f7f0ee]">{selectedLibraryForSongs.name}</strong>.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[#b8adb2] font-medium whitespace-nowrap">
                        Category:
                      </span>
                      <select
                        aria-label="YouTube Assign Category"
                        value={ytSelectedCategory}
                        onChange={(e) => setYtSelectedCategory(e.target.value as WeddingEventGroup)}
                        className="h-9 rounded-xl border border-[#30282e] bg-[#0b0a0c] px-3 py-1 text-xs text-[#f7f0ee] font-medium transition-colors hover:border-[#c56c7d]/60 focus:border-[#c56c7d] focus:outline-hidden"
                      >
                        {WEDDING_EVENT_GROUPS.map((event) => (
                          <option key={event} value={event}>
                            {event}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Mode switcher tabs: Search Catalog vs Direct URL */}
                  <div className="flex flex-wrap items-center gap-2 border-b border-[#30282e] pb-3">
                    <button
                      type="button"
                      onClick={() => setYtActiveTab("search")}
                      className={`text-xs px-3.5 py-2 rounded-xl font-medium transition-all duration-200 ${
                        ytActiveTab === "search"
                          ? "bg-[#762d40] text-[#f7f0ee] border border-[#c56c7d]/50 shadow-[0_0_16px_rgba(197,108,125,0.22)] font-semibold"
                          : "border border-transparent text-[#b8adb2] hover:text-[#f7f0ee] hover:bg-[#1b181d] hover:border-[#30282e]"
                      }`}
                    >
                      Search YouTube Catalog
                    </button>
                    <button
                      type="button"
                      onClick={() => setYtActiveTab("direct")}
                      className={`text-xs px-3.5 py-2 rounded-xl font-medium transition-all duration-200 ${
                        ytActiveTab === "direct"
                          ? "bg-[#762d40] text-[#f7f0ee] border border-[#c56c7d]/50 shadow-[0_0_16px_rgba(197,108,125,0.22)] font-semibold"
                          : "border border-transparent text-[#b8adb2] hover:text-[#f7f0ee] hover:bg-[#1b181d] hover:border-[#30282e]"
                      }`}
                    >
                      Paste YouTube URL
                    </button>
                  </div>

                  {/* TAB 1: Direct YouTube URL input form */}
                  {ytActiveTab === "direct" ? (
                    <form onSubmit={handleAddDirectYouTubeSong} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-1">
                          <label className="block text-[11px] font-medium text-[#b8adb2]">
                            YouTube URL or Video ID *
                          </label>
                          <Input
                            required
                            placeholder="https://www.youtube.com/watch?v=... or youtu.be/..."
                            value={directYtUrl}
                            onChange={(e) => setDirectYtUrl(e.target.value)}
                            className="h-9 mt-1 text-xs border-[#30282e] bg-[#1b181d] text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                          />
                          {directYtUrl && extractYouTubeVideoId(directYtUrl) && (
                            <span className="text-[10px] text-emerald-600 mt-0.5 block truncate">
                              Valid Video ID: {extractYouTubeVideoId(directYtUrl)}
                            </span>
                          )}
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#b8adb2]">
                            Song Title (Optional)
                          </label>
                          <Input
                            placeholder="e.g. Din Shagna Da"
                            value={directYtTitle}
                            onChange={(e) => setDirectYtTitle(e.target.value)}
                            className="h-9 mt-1 text-xs border-[#30282e] bg-[#1b181d] text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#b8adb2]">
                            Artist / Channel Name (Optional)
                          </label>
                          <Input
                            placeholder="e.g. Jasleen Royal"
                            value={directYtArtist}
                            onChange={(e) => setDirectYtArtist(e.target.value)}
                            className="h-9 mt-1 text-xs border-[#30282e] bg-[#1b181d] text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-1">
                        <Button
                          type="submit"
                          disabled={directYtSubmitting || !directYtUrl.trim()}
                          className="h-9 bg-[#c56c7d] hover:bg-[#e7a0ad] !text-[#0b0a0c] font-semibold text-xs px-5 rounded-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_18px_rgba(197,108,125,0.3)]"
                        >
                          {directYtSubmitting ? (
                            <>
                              <RefreshCw className="size-3.5 mr-1.5 animate-spin" />
                              Adding Song...
                            </>
                          ) : (
                            <>
                              <Plus className="size-3.5 mr-1.5" />
                              Add YouTube Song to Library
                            </>
                          )}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    /* TAB 2: YouTube Search Catalog Bar */
                    <form onSubmit={handleSearchYouTube} className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-stone-400" />
                        <Input
                          type="search"
                          placeholder="Search song title, artist, or wedding soundtrack (e.g. Din Shagna Da, Kesariya, Kudmayi)..."
                          value={ytSearchQuery}
                          onChange={(e) => setYtSearchQuery(e.target.value)}
                          className="h-9 pl-9 text-xs border-[#30282e] bg-[#1b181d] text-[#f7f0ee] placeholder:text-[#82767d] focus:border-[#c56c7d]"
                        />
                      </div>
                      <Button
                        type="submit"
                        disabled={ytSearching || !ytSearchQuery.trim()}
                        className="h-9 bg-[#c56c7d] hover:bg-[#e7a0ad] !text-[#0b0a0c] font-semibold text-xs px-4 rounded-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_18px_rgba(197,108,125,0.3)]"
                      >
                        {ytSearching ? (
                          <>
                            <RefreshCw className="size-3.5 mr-1.5 animate-spin" />
                            Searching...
                          </>
                        ) : (
                          "Search"
                        )}
                      </Button>
                    </form>
                  )}

                  {/* YouTube Video Player Modal / Preview Banner */}
                  {ytPreviewVideoId && (
                    <div className="rounded-xl border border-[#30282e] bg-black/95 p-3 text-white">
                      <div className="flex items-center justify-between mb-2 px-1">
                        <span className="text-xs font-medium text-stone-300 flex items-center gap-1.5">
                          <Video className="size-3.5 text-red-500" />
                          Video Preview Player
                        </span>
                        <button
                          type="button"
                          onClick={() => setYtPreviewVideoId(null)}
                          className="rounded p-1 text-stone-400 hover:bg-[#1b181d] hover:text-[#f7f0ee] transition-colors"
                        >
                          <X className="size-4" />
                        </button>
                      </div>
                      <div className="relative aspect-video w-full max-w-xl mx-auto overflow-hidden rounded-lg shadow-lg">
                        <iframe
                          src={`https://www.youtube-nocookie.com/embed/${ytPreviewVideoId}?autoplay=1&enablejsapi=1`}
                          title="YouTube Video Preview"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="h-full w-full border-0"
                        />
                      </div>
                    </div>
                  )}

                  {/* Search Results Grid */}
                  {ytSearchResults.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                      {ytSearchResults.map((video) => {
                        const isAlreadyInLibrary = librarySongs.some(
                          (s) => s.youtubeVideoId === video.videoId,
                        );

                        return (
                          <div
                            key={video.videoId}
                            className={`group rounded-2xl border overflow-hidden bg-[#151317] flex flex-col justify-between transition-all duration-300 hover:-translate-y-0.5 ${
                              isAlreadyInLibrary
                                ? "border-emerald-500/40 bg-emerald-950/20 shadow-[0_0_20px_rgba(16,185,129,0.12)]"
                                : "border-[#30282e] hover:border-[#c56c7d]/60 hover:bg-[#1a161c] hover:shadow-[0_0_24px_rgba(197,108,125,0.18)]"
                            }`}
                          >
                            <div className="relative aspect-video bg-[#100d10] overflow-hidden">
                              <img
                                src={video.thumbnailUrl}
                                alt={video.title}
                                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                loading="lazy"
                              />
                              <button
                                type="button"
                                onClick={() => setYtPreviewVideoId(video.videoId)}
                                className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-85 group-hover:opacity-100 transition-opacity"
                                title="Play preview"
                              >
                                <div className="flex size-10 items-center justify-center rounded-full bg-[#c56c7d] text-[#0b0a0c] shadow-lg transition-transform duration-200 hover:scale-110">
                                  <Play className="size-4 ml-0.5" />
                                </div>
                              </button>
                            </div>

                            <div className="p-3.5 flex-1 flex flex-col justify-between">
                              <div>
                                <h5 className="font-semibold text-xs text-[#f7f0ee] line-clamp-2 leading-snug">
                                  {video.title}
                                </h5>
                                <p className="text-[11px] text-[#b8adb2] mt-1 flex items-center gap-1">
                                  <span>{video.channelName}</span>
                                </p>
                              </div>

                              <div className="mt-3 pt-2.5 border-t border-[#30282e] flex items-center justify-between gap-2">
                                <a
                                  href={video.youtubeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[11px] text-[#b8adb2] hover:text-[#e7a0ad] flex items-center gap-1 transition-colors"
                                >
                                  <span>YouTube</span>
                                  <ExternalLink className="size-3" />
                                </a>

                                {isAlreadyInLibrary ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-200 bg-emerald-950/60 border border-emerald-500/40 px-2.5 py-1 rounded-lg">
                                    <Check className="size-3" />
                                    In Library
                                  </span>
                                ) : (
                                  <Button
                                    size="sm"
                                    disabled={ytAddingVideoId === video.videoId}
                                    onClick={() => handleAddYouTubeSongToLibrary(video)}
                                    className="h-7 text-xs studio-glow-button bg-[#762d40] hover:bg-[#c56c7d] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)] px-2.5"
                                  >
                                    {ytAddingVideoId === video.videoId ? (
                                      <>
                                        <RefreshCw className="size-3 mr-1 animate-spin" />
                                        Adding...
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="size-3 mr-1" />
                                        Add to Library
                                      </>
                                    )}
                                  </Button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Add / Edit Song Form */}
              {(isAddingSong || editingSongId) && (
                <form
                  onSubmit={handleSaveSong}
                  className="rounded-2xl border border-[#30282e] bg-[#151317] p-5 shadow-xs space-y-3"
                >
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#e7a0ad]">
                    {editingSongId ? "Edit Song Details" : "Add Song to Library"}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2]">
                        Song Title *
                      </label>
                      <Input
                        required
                        placeholder="e.g. Gud Naal Ishq Mitha"
                        value={songTitle}
                        onChange={(e) => setSongTitle(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2]">
                        Artist / Producer *
                      </label>
                      <Input
                        required
                        placeholder="e.g. The Wedding Band feat. Navraj"
                        value={songArtist}
                        onChange={(e) => setSongArtist(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2]">
                        Wedding Event Group *
                      </label>
                      <select
                        value={songEventGroup}
                        onChange={(e) => setSongEventGroup(e.target.value as WeddingEventGroup)}
                        className="mt-1 h-9 w-full rounded-lg border border-[#30282e] bg-[#151317] px-2 py-1 text-xs text-[#f7f0ee] focus:border-[#344234] focus:outline-hidden"
                      >
                        {WEDDING_EVENT_GROUPS.map((event) => (
                          <option key={event} value={event}>
                            {event}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2]">
                        Language (Optional)
                      </label>
                      <Input
                        placeholder="e.g. Hindi, Punjabi, Urdu, English"
                        value={songLanguage}
                        onChange={(e) => setSongLanguage(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2]">
                        Mood (Optional)
                      </label>
                      <Input
                        placeholder="e.g. Romantic, Upbeat, Soulful"
                        value={songMood}
                        onChange={(e) => setSongMood(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2]">
                        Album Artwork URL (Optional)
                      </label>
                      <Input
                        placeholder="https://... (auto-filled for YouTube)"
                        value={songThumbnailUrl}
                        onChange={(e) => setSongThumbnailUrl(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2] flex items-center gap-1">
                        <Youtube className="size-3 text-red-600" />
                        YouTube URL / Video ID
                      </label>
                      <Input
                        placeholder="https://youtu.be/... or ID"
                        value={songYoutubeUrl}
                        onChange={(e) => setSongYoutubeUrl(e.target.value)}
                        className="mt-1 text-xs"
                      />
                      {songYoutubeUrl && extractYouTubeVideoId(songYoutubeUrl) && (
                        <span className="text-[10px] text-emerald-600 mt-0.5 block truncate">
                          Detected Video ID: {extractYouTubeVideoId(songYoutubeUrl)}
                        </span>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2]">
                        Upload Audio File (Optional)
                      </label>
                      <Input
                        type="file"
                        accept="audio/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            setSongFile(file);
                            setSongAudioRef(file.name);
                          }
                        }}
                        className="mt-1 text-xs"
                      />
                      {songAudioRef && (
                        <span className="text-[10px] text-stone-500 font-mono mt-0.5 block truncate">
                          {songFile ? `Selected file: ${songFile.name}` : `Path: ${songAudioRef}`}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setIsAddingSong(false);
                        setEditingSongId(null);
                      }}
                      className="h-8 text-xs text-[#b8adb2]"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={submittingSong}
                      size="sm"
                      className="h-8 studio-glow-button bg-[#762d40] hover:bg-[#c56c7d] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)] text-xs px-4"
                    >
                      {submittingSong ? "Saving..." : editingSongId ? "Update Song" : "Add Song"}
                    </Button>
                  </div>
                </form>
              )}

              {/* Grouped Songs by 16 Wedding Event Groups */}
              <div className="space-y-6">
                {loadingSongs ? (
                  <div className="py-12 text-center text-xs text-[#89887e]">
                    Loading songs in library...
                  </div>
                ) : librarySongs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#30282e] p-8 text-center text-xs text-[#89887e]">
                    No songs in this library yet. Click &quot;Search YouTube&quot; or &quot;Manual /
                    File Upload&quot; above to add your first track.
                  </div>
                ) : (
                  WEDDING_EVENT_GROUPS.map((eventGroup) => {
                    const eventSongs = librarySongs.filter((s) => s.eventGroup === eventGroup);
                    if (eventSongs.length === 0) return null;

                    return (
                      <div
                        key={eventGroup}
                        className="rounded-2xl border border-[#30282e] bg-[#151317] overflow-hidden shadow-2xs"
                      >
                        <div className="border-b border-[#30282e] bg-[#100d10] px-4 py-2.5 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-xs text-[#f7f0ee]">
                              {eventGroup}
                            </span>
                            <span className="rounded-full border border-[#30282e] bg-[#1b181d] px-2 py-0.5 text-[10px] font-medium text-[#e7a0ad]">
                              {eventSongs.length} {eventSongs.length === 1 ? "song" : "songs"}
                            </span>
                          </div>
                        </div>

                        <div className="divide-y divide-[#30282e]">
                          {eventSongs.map((song) => (
                            <div
                              key={song.id}
                              className="studio-glow-card px-4 py-3 flex items-center justify-between rounded-lg border border-transparent hover:border-[#c56c7d]/50 hover:bg-[#1b181d] transition-all duration-200 gap-3 cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {song.youtubeVideoId ? (
                                  <button
                                    type="button"
                                    onClick={() => setYtPreviewVideoId(song.youtubeVideoId!)}
                                    className="relative flex size-10 shrink-0 overflow-hidden rounded-lg border border-[#30282e] group"
                                    title="Play YouTube video"
                                  >
                                    {song.thumbnailUrl ? (
                                      <img
                                        src={song.thumbnailUrl}
                                        alt={song.title}
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <div className="h-full w-full bg-red-600 flex items-center justify-center text-white">
                                        <Youtube className="size-4" />
                                      </div>
                                    )}
                                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity">
                                      <Play className="size-3.5 text-white ml-0.5" />
                                    </div>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePlay(song.id, song.audioFileName)}
                                    className={`flex size-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                                      playingSongId === song.id
                                        ? "bg-[#762d40] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)]"
                                        : "bg-[#1b181d] text-[#b8adb2] hover:bg-[#252026]"
                                    }`}
                                    title="Play audio preview"
                                  >
                                    {playingSongId === song.id ? (
                                      <Pause className="size-3.5" />
                                    ) : (
                                      <Play className="size-3.5 ml-0.5" />
                                    )}
                                  </button>
                                )}

                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="text-xs font-semibold text-[#f7f0ee] truncate">
                                      {song.title}
                                    </p>
                                    {song.youtubeVideoId && (
                                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.2 rounded">
                                        <Youtube className="size-2.5" />
                                        YouTube
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-[#b8adb2] truncate">
                                    {song.artist || song.channelName} ·{" "}
                                    <span className="text-[#a09d93]">{song.durationFormatted}</span>
                                    {song.audioFileName && (
                                      <span className="ml-2 font-mono text-[10px] text-stone-400">
                                        ({song.audioFileName})
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {song.youtubeUrl && (
                                  <a
                                    href={song.youtubeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="h-7 w-7 flex items-center justify-center text-stone-400 hover:text-red-600 transition-colors"
                                    title="Open on YouTube"
                                  >
                                    <ExternalLink className="size-3.5" />
                                  </a>
                                )}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleStartEditSong(song)}
                                  className="h-7 w-7 p-0 text-[#b8adb2] hover:text-[#f7f0ee]"
                                  title="Edit song"
                                >
                                  <Edit2 className="size-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDeleteSong(song.id, song.title)}
                                  className="h-7 w-7 p-0 text-[#b8adb2] hover:text-rose-600"
                                  title="Delete song"
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            /* VIEW B: List of all libraries */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <p className="text-xs text-[#b8adb2]">
                    Libraries group wedding soundtracks for clients. Create custom collections for
                    different wedding styles.
                  </p>
                  <label className="flex items-center gap-1.5 text-xs text-[#b8adb2] cursor-pointer ml-3">
                    <input
                      type="checkbox"
                      checked={showArchivedLibraries}
                      onChange={(e) => setShowArchivedLibraries(e.target.checked)}
                      className="rounded border-[#30282e] text-[#e7a0ad]"
                    />
                    <span>Show Archived</span>
                  </label>
                </div>

                <Button
                  size="sm"
                  onClick={() => {
                    setIsCreatingLibrary(!isCreatingLibrary);
                    setEditingLibraryId(null);
                    setLibFormName("");
                    setLibFormDesc("");
                  }}
                  className="h-8 studio-glow-button bg-[#762d40] hover:bg-[#c56c7d] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)] text-xs px-3 rounded-lg"
                >
                  <Plus className="size-3.5 mr-1" />
                  {isCreatingLibrary ? "Cancel" : "Create New Library"}
                </Button>
              </div>

              {/* Create or Edit Library Form */}
              {(isCreatingLibrary || editingLibraryId) && (
                <form
                  onSubmit={handleSaveLibrary}
                  className="rounded-2xl border border-[#30282e] bg-[#151317] p-5 shadow-xs space-y-3"
                >
                  <h3 className="text-sm font-semibold text-[#f7f0ee] flex items-center gap-1.5">
                    <FolderPlus className="size-4 text-[#e7a0ad]" />
                    {editingLibraryId ? "Edit Song Library" : "Create New Wedding Song Library"}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2]">
                        Library Name *
                      </label>
                      <Input
                        required
                        placeholder="e.g. Royal Heritage Collection"
                        value={libFormName}
                        onChange={(e) => setLibFormName(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#b8adb2]">
                        Description
                      </label>
                      <Input
                        placeholder="e.g. Traditional shehnai and grand entrance anthems"
                        value={libFormDesc}
                        onChange={(e) => setLibFormDesc(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setIsCreatingLibrary(false);
                        setEditingLibraryId(null);
                      }}
                      className="h-8 text-xs text-[#b8adb2]"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={submittingLibrary}
                      size="sm"
                      className="h-8 studio-glow-button bg-[#762d40] hover:bg-[#c56c7d] text-white border border-[#c56c7d]/40 shadow-[0_0_10px_rgba(197,108,125,0.25)] text-xs px-4"
                    >
                      {submittingLibrary
                        ? "Saving..."
                        : editingLibraryId
                          ? "Update Library"
                          : "Save Library"}
                    </Button>
                  </div>
                </form>
              )}

              {/* Library Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeLibraries.map((lib) => (
                  <div
                    key={lib.id}
                    className={`flex flex-col justify-between rounded-2xl border p-5 shadow-2xs transition-all ${
                      lib.isArchived
                        ? "border-[#30282e] bg-[#151317] opacity-75"
                        : "border-[#30282e] bg-[#151317] hover:shadow-xs"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex size-8 items-center justify-center rounded-lg bg-[#1b181d] text-[#e7a0ad]">
                          <Library className="size-4" />
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEditLibrary(lib)}
                            className="text-[#99968c] hover:text-[#f7f0ee] p-1 transition-colors"
                            title="Edit library name/description"
                          >
                            <Edit2 className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchiveLibrary(lib)}
                            className="text-[#99968c] hover:text-[#f7f0ee] p-1 transition-colors"
                            title={lib.isArchived ? "Unarchive library" : "Archive library"}
                          >
                            {lib.isArchived ? (
                              <ArchiveRestore className="size-3.5 text-amber-700" />
                            ) : (
                              <Archive className="size-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLibrary(lib)}
                            className="text-[#99968c] hover:text-rose-600 p-1 transition-colors"
                            title="Delete library"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>

                      <h4 className="mt-3 text-sm font-semibold text-[#f7f0ee] flex items-center gap-2">
                        <span>{lib.name}</span>
                        {lib.isArchived && (
                          <span className="rounded-full bg-[#252026] px-2 py-0.2 text-[10px] font-medium text-[#b8adb2]">
                            Archived
                          </span>
                        )}
                      </h4>
                      <p className="mt-1 text-xs text-[#b8adb2] line-clamp-2 leading-relaxed">
                        {lib.description}
                      </p>
                    </div>

                    <div className="mt-5 pt-3 border-t border-[#f1eee6] flex items-center justify-between">
                      <div className="flex items-center gap-3 text-xs text-[#89887e]">
                        <span className="inline-flex items-center gap-1 font-medium text-[#b8adb2]">
                          <Music2 className="size-3.5 text-[#e7a0ad]" />
                          {lib.songCount} songs
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-[#b8adb2]">
                          <Users className="size-3.5 text-[#e7a0ad]" />
                          {lib.clientCount} clients
                        </span>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedLibraryForSongs(lib)}
                        className="h-7 border-[#30282e] hover:bg-[#252026] text-xs px-2.5 text-[#f7f0ee]"
                      >
                        Manage Songs
                        <ChevronRight className="size-3 ml-1" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {/* Client Song Selections Details Modal */}
      {inspectingClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-[#151317] shadow-2xl overflow-hidden border border-[#30282e]">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#30282e] px-6 py-4 bg-[#100d10]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="flex size-2 rounded-full bg-emerald-600" />
                  <h3 className="font-serif text-lg font-normal text-[#f7f0ee]">
                    Client Song Selections
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-stone-500">
                  {inspectingClient.fullName}
                  {inspectingClient.partnerName ? ` & ${inspectingClient.partnerName}` : ""}
                  {" · "}
                  <span className="font-medium text-[#b8adb2]">
                    {inspectingClient.assignedLibraryNames &&
                    inspectingClient.assignedLibraryNames.length > 0
                      ? inspectingClient.assignedLibraryNames.join(", ")
                      : inspectingClient.assignedLibraryName || "Assigned Library"}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectingClient(null);
                  setInspectingSelections(null);
                }}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-[#1b181d] hover:text-[#b8adb2] transition-colors"
                title="Close"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {loadingInspectingSelections ? (
                <div className="py-12 text-center text-xs text-stone-500">
                  <RefreshCw className="size-5 animate-spin mx-auto mb-2 text-stone-400" />
                  Loading client selections...
                </div>
              ) : (
                <>
                  {/* Notes from Client */}
                  {inspectingSelections?.notes && (
                    <div className="rounded-xl border border-[#d9b98c]/35 bg-[#1b1613] p-4 text-xs text-[#f7f0ee]">
                      <p className="font-semibold uppercase tracking-wider text-[10px] text-[#d9b98c] mb-1">
                        Client Note / Special Requests:
                      </p>
                      <p className="italic leading-relaxed text-[#e8dce0]">{inspectingSelections.notes}</p>
                    </div>
                  )}

                  {/* Custom Requested Songs by Client */}
                  {inspectingSelections?.customRequests &&
                    inspectingSelections.customRequests.length > 0 && (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#e7a0ad] flex items-center gap-1.5">
                            <Plus className="size-3.5 text-[#c56c7d]" />
                            <span>
                              Client YouTube &amp; Custom Selections (
                              {inspectingSelections.customRequests.length})
                            </span>
                          </h4>
                        </div>
                        <div className="rounded-xl border border-[#c56c7d]/35 bg-[#1b1418] divide-y divide-[#30282e] overflow-hidden">
                          {inspectingSelections.customRequests.map((req) => (
                            <div
                              key={req.id}
                              className="p-3.5 flex flex-wrap items-center justify-between gap-2 transition-colors hover:bg-[#22191e]"
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-xs text-[#f7f0ee]">
                                    {req.songTitle}
                                  </span>
                                  <span className="rounded-full bg-[#100d10] px-2 py-0.5 text-[10px] font-semibold text-[#d9b98c] border border-[#30282e]">
                                    {req.eventGroup}
                                  </span>
                                  {req.purpose && (
                                    <span className="rounded-full bg-[#762d40]/40 px-2 py-0.5 text-[10px] font-semibold text-[#e7a0ad] border border-[#c56c7d]/40">
                                      {req.purpose}
                                    </span>
                                  )}
                                </div>
                                {req.artistOrDetails && (
                                  <p className="text-[11px] text-[#b8adb2] mt-0.5">
                                    Artist / Version: {req.artistOrDetails}
                                  </p>
                                )}
                                {req.notes && (
                                  <p className="text-[11px] italic text-[#82767d] mt-0.5">
                                    Note: &quot;{req.notes}&quot;
                                  </p>
                                )}
                              </div>
                              {req.youtubeUrl && (
                                <a
                                  href={req.youtubeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#e7a0ad] bg-[#100d10] border border-[#30282e] rounded-lg px-2.5 py-1 hover:border-[#c56c7d]/60 hover:bg-[#241b20] transition-all"
                                >
                                  <Youtube className="size-3" />
                                  <span>Reference Link</span>
                                  <ExternalLink className="size-2.5" />
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Selected Songs from Library */}
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#b8adb2] mb-2 flex items-center gap-1.5">
                      <Music2 className="size-3.5 text-emerald-700" />
                      <span>
                        Catalog Songs Picked ({inspectingSelections?.selectedSongs.length || 0})
                      </span>
                    </h4>

                    {(!inspectingSelections?.selections ||
                      inspectingSelections.selections.length === 0) &&
                    (!inspectingSelections?.selectedSongs ||
                      inspectingSelections.selectedSongs.length === 0) ? (
                      <div className="rounded-xl border border-dashed border-[#30282e] p-6 text-center text-xs text-stone-500">
                        The client has not picked any catalog tracks yet.
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#30282e] overflow-hidden divide-y divide-[#30282e] bg-[#151317]">
                        {(inspectingSelections.selections &&
                        inspectingSelections.selections.length > 0
                          ? inspectingSelections.selections
                          : inspectingSelections.selectedSongs.map((song) => ({
                              id: song.id,
                              songId: song.id,
                              eventGroup: song.eventGroup,
                              purpose: "Wedding Event" as SelectionPurpose,
                              song,
                            }))
                        ).map((item) => {
                          const song = item.song;
                          return (
                          <div
                            key={`${item.songId}-${item.eventGroup}-${item.purpose}`}
                            className="p-3 flex items-center justify-between gap-3 hover:bg-[#1b181d] transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-xs text-[#f7f0ee] truncate">
                                  {song.title}
                                </span>
                                <span className="rounded-full bg-[#1b181d] px-2 py-0.5 text-[10px] text-[#b8adb2]">
                                  {item.eventGroup}
                                </span>
                                <span className="rounded-full border border-[#c56c7d]/40 bg-[#762d40]/30 px-2 py-0.5 text-[10px] text-[#e7a0ad]">
                                  {item.purpose}
                                </span>
                              </div>
                              <p className="text-[11px] text-stone-500 mt-0.5">
                                {song.artist || song.channelName} · {song.durationFormatted}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {song.youtubeUrl && (
                                <a
                                  href={song.youtubeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-red-600 px-2 py-1 rounded"
                                >
                                  <Youtube className="size-3 text-red-600" />
                                  <span>Watch</span>
                                </a>
                              )}
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-800 font-medium bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                                <CheckCircle2 className="size-3 text-emerald-600" />
                                Selected
                              </span>
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="border-t border-[#30282e] px-6 py-3 bg-[#100d10] flex items-center justify-between">
              <span className="text-[11px] text-stone-500">
                Total Selections:{" "}
                <strong>
                  {(inspectingSelections?.selectedSongs.length || 0) +
                    (inspectingSelections?.customRequests.length || 0)}
                </strong>
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setInspectingClient(null);
                  setInspectingSelections(null);
                }}
                className="text-xs border-[#30282e]"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
