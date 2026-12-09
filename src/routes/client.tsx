import { useState, useEffect, useCallback } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Music2,
  Clock3,
  CheckCircle2,
  XCircle,
  LogOut,
  RefreshCw,
  Sparkles,
  ArrowRight,
  Heart,
  ShieldCheck,
  AlertCircle,
  Calendar,
  User,
  Mail,
  Lock,
  Phone,
  Layers,
  Youtube,
  Play,
  X,
  ExternalLink,
  Plus,
  FileText,
  Settings,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AccountSettingsModal } from "@/components/AccountSettingsModal";
import { ClientSongPortalExperience } from "@/components/client-portal/ClientSongPortalExperience";
import { songLibraryConfig } from "@/config/songLibraryConfig";
import { supabase } from "@/integrations/supabase/client";
import {
  clientLogin,
  clientSignUp,
  clientSignOut,
  getClientSession,
  restoreClientSession,
  refreshClientStatus,
  getSongsByLibrary,
  getSongsByMultipleLibraries,
  getAllSharedSongs,
  getSharedSongLibraries,
  getSongPlaybackUrl,
  saveClientSelections,
  getClientSelections,
  addClientCustomSongRequest,
  getClientCustomSongRequests,
  DEMO_CLIENT_ACCOUNTS,
} from "@/lib/songLibraryService";
import {
  WEDDING_EVENT_GROUPS,
  type ClientProfile,
  type SongItem,
  type SongLibraryRecord,
  type WeddingEventGroup,
  type SelectionPurpose,
  type ClientSongSelectionItem,
  type ClientCustomSongRequest,
} from "@/types/songLibrary";

export const Route = createFileRoute("/client")({
  component: ClientRouteComponent,
});

function ClientRouteComponent() {
  const [session, setSession] = useState<ClientProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [checkingStatus, setCheckingStatus] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>("");
  const [successNotice, setSuccessNotice] = useState<string>("");
  const [requiresPasswordReset, setRequiresPasswordReset] = useState<boolean>(false);
  const [sendingReset, setSendingReset] = useState<boolean>(false);

  // Songs & selections state for authenticated clients
  const [songs, setSongs] = useState<SongItem[]>([]);
  const [libraries, setLibraries] = useState<SongLibraryRecord[]>([]);
  const [librariesError, setLibrariesError] = useState<string>("");
  const [selectedLibraryFilter, setSelectedLibraryFilter] = useState<string>("all");
  const [loadingSongs, setLoadingSongs] = useState<boolean>(false);
  const [selections, setSelections] = useState<ClientSongSelectionItem[]>([]);
  const [savingSelections, setSavingSelections] = useState<boolean>(false);
  const [selectionNotice, setSelectionNotice] = useState<string>("");
  const [playingSongId, setPlayingSongId] = useState<string | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState<number>(0);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);

  // Custom client song requests & notes
  const [customSongRequests, setCustomSongRequests] = useState<ClientCustomSongRequest[]>([]);
  const [clientSelectionNotes, setClientSelectionNotes] = useState<string>("");
  const [isAddingCustomSong, setIsAddingCustomSong] = useState<boolean>(false);
  const [customSongTitle, setCustomSongTitle] = useState<string>("");
  const [customSongArtist, setCustomSongArtist] = useState<string>("");
  const [customSongEventGroup, setCustomSongEventGroup] =
    useState<WeddingEventGroup>("Bride Entry");
  const [customSongYoutubeUrl, setCustomSongYoutubeUrl] = useState<string>("");
  const [customSongNotes, setCustomSongNotes] = useState<string>("");
  const [savingCustomSong, setSavingCustomSong] = useState<boolean>(false);
  const [customSongNotice, setCustomSongNotice] = useState<string>("");

  // Login form state (email and password only)
  const [loginEmail, setLoginEmail] = useState<string>("");
  const [loginPassword, setLoginPassword] = useState<string>("");

  // Signup form state (email and password only; role is NEVER an option)
  const [signupEmail, setSignupEmail] = useState<string>("");
  const [signupPassword, setSignupPassword] = useState<string>("");

  // Restore session on mount and subscribe to auth state changes
  useEffect(() => {
    let active = true;
    void (async () => {
      const current = await restoreClientSession();
      if (active) {
        setSession(current);
        setLoading(false);
      }
    })();

    if (songLibraryConfig.isMockMode) {
      return () => {
        active = false;
      };
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (!active) return;
      if (event === "SIGNED_OUT") {
        setSession(null);
      } else if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        void (async () => {
          const current = await restoreClientSession();
          if (active) {
            setSession(current);
          }
        })();
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Quick fill helper for testing demo accounts
  const handleQuickDemo = (demoAccount: (typeof DEMO_CLIENT_ACCOUNTS)[number]) => {
    setAuthError("");
    setSuccessNotice("");
    setLoginEmail(demoAccount.profile.email);
    setLoginPassword(demoAccount.demoPasswordHint);
    setMode("login");
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setSuccessNotice("");
    setRequiresPasswordReset(false);

    const trimmedEmail = loginEmail.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setAuthError("Please enter a valid email address.");
      return;
    }

    setLoading(true);

    try {
      const res = await clientLogin(trimmedEmail, loginPassword);
      if (!res.success || !res.client) {
        setAuthError(res.error || "Login failed.");
        setRequiresPasswordReset(Boolean(res.requiresPasswordReset));
      } else {
        setSession(res.client);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to sign in.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendPasswordReset = async () => {
    const targetEmail = loginEmail.trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes("@")) {
      setAuthError("Enter your registered email address first.");
      return;
    }
    setSendingReset(true);
    setAuthError("");
    setSuccessNotice("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: typeof window !== "undefined" ? `${window.location.origin}/client` : undefined,
      });
      if (error) {
        setAuthError(error.message);
      } else {
        setRequiresPasswordReset(false);
        setSuccessNotice(
          `Password reset link sent to ${targetEmail}. Choose a new, unique password and sign in again.`,
        );
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to send password reset email.");
    } finally {
      setSendingReset(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setSuccessNotice("");
    setLoading(true);

    try {
      const res = await clientSignUp({
        email: signupEmail,
        password: signupPassword,
      });

      if (!res.success) {
        setAuthError(res.error || "Signup failed.");
      } else if (res.requiresEmailConfirmation || !res.client) {
        setMode("login");
        setLoginEmail(signupEmail.trim());
        setSuccessNotice(
          "Your account has been created successfully. Please wait for Admin approval before accessing the Client Portal.",
        );
      } else {
        setSession(res.client);
        setSuccessNotice(
          "Your account has been created successfully. Please wait for Admin approval before accessing the Client Portal.",
        );
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to create account.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (audioElement) audioElement.pause();
    await clientSignOut();
    setSession(null);
    setLoginPassword("");
    setAuthError("");
    setSuccessNotice("");
    setSongs([]);
    setLibraries([]);
    setLibrariesError("");
    setSelectedLibraryFilter("all");
    setSelections([]);
  };

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const handleRefreshStatus = async () => {
    if (!session) return;
    setCheckingStatus(true);
    try {
      const updatedProfile = await restoreClientSession();
      if (updatedProfile) {
        setSession(updatedProfile);
      } else if (!songLibraryConfig.isMockMode) {
        setSession(null);
        setMode("login");
        setSuccessNotice(
          "Please sign in with your mobile number or email to access your updated client portal."
        );
      } else {
        const newStatus = await refreshClientStatus(session.id);
        setSession((prev) => (prev ? { ...prev, approvalStatus: newStatus } : null));
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      if (audioElement) {
        audioElement.pause();
      }
    };
  }, [audioElement]);

  const loadClientPortalData = useCallback(async (clientId: string) => {
    setLoadingSongs(true);
    setLibrariesError("");
    try {
      const [libsResult, loadedSongs, savedSelections, customSongs] = await Promise.all([
        getSharedSongLibraries(),
        getAllSharedSongs(),
        getClientSelections(clientId),
        getClientCustomSongRequests(clientId),
      ]);
      setLibraries(libsResult.libraries);
      if (libsResult.error) {
        setLibrariesError(libsResult.error);
      }
      setSelectedLibraryFilter((prev) => {
        if (prev === "all") return "all";
        return libsResult.libraries.some((l) => l.id === prev) ? prev : "all";
      });
      setSongs(loadedSongs);
      setSelections(
        savedSelections.map((s) => ({
          id: s.id,
          clientId: s.clientId,
          songId: s.songId,
          eventGroup: s.eventGroup,
          purpose: s.purpose || "Wedding Event",
          notes: s.notes,
        })),
      );
      setCustomSongRequests(customSongs);
      const dbNotes = savedSelections.find((s) => s.notes)?.notes;
      if (dbNotes) {
        setClientSelectionNotes(dbNotes);
      } else if (typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem("ta_bridals_mock_client_selections");
          if (raw) {
            const map = JSON.parse(raw);
            if (map[clientId] && map[clientId].notes) {
              setClientSelectionNotes(map[clientId].notes);
            }
          }
        } catch {
          // ignore
        }
      }
    } catch (err) {
      console.error("Failed to load client library songs:", err);
    } finally {
      setLoadingSongs(false);
    }
  }, []);

  // Load shared song library, custom song requests & existing selections ONLY when client is approved
  useEffect(() => {
    if (session?.approvalStatus === "approved") {
      void loadClientPortalData(session.id);
    }
  }, [session?.approvalStatus, session?.id, loadClientPortalData]);

  // YouTube preview player state
  const [activeYouTubeVideoId, setActiveYouTubeVideoId] = useState<string | null>(null);

  const handleAddSelection = (
    songId: string,
    eventGroup: WeddingEventGroup,
    purpose: SelectionPurpose = "Wedding Event",
  ): { added: boolean; duplicate?: boolean } => {
    const exists = selections.some(
      (s) => s.songId === songId && s.eventGroup === eventGroup && s.purpose === purpose,
    );
    if (exists) {
      setSelectionNotice(
        `This song is already selected for ${eventGroup} (${purpose}). Choose a different event or purpose.`,
      );
      return { added: false, duplicate: true };
    }
    setSelectionNotice("");
    setSelections((prev) => [
      ...prev,
      {
        id: `sel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        clientId: session?.id,
        songId,
        eventGroup,
        purpose,
      },
    ]);
    return { added: true };
  };

  const handleRemoveSelection = (
    songId: string,
    eventGroup: WeddingEventGroup,
    purpose: SelectionPurpose,
  ) => {
    setSelectionNotice("");
    setSelections((prev) =>
      prev.filter(
        (s) => !(s.songId === songId && s.eventGroup === eventGroup && s.purpose === purpose),
      ),
    );
  };

  const handleUpdateSelection = (
    oldItem: { songId: string; eventGroup: WeddingEventGroup; purpose: SelectionPurpose },
    nextEventGroup: WeddingEventGroup,
    nextPurpose: SelectionPurpose,
  ): { updated: boolean; duplicate?: boolean } => {
    if (oldItem.eventGroup === nextEventGroup && oldItem.purpose === nextPurpose) {
      return { updated: true };
    }
    const dup = selections.some(
      (s) =>
        s.songId === oldItem.songId &&
        s.eventGroup === nextEventGroup &&
        s.purpose === nextPurpose,
    );
    if (dup) {
      setSelectionNotice(
        `This song is already assigned to ${nextEventGroup} (${nextPurpose}).`,
      );
      return { updated: false, duplicate: true };
    }
    setSelectionNotice("");
    setSelections((prev) =>
      prev.map((s) =>
        s.songId === oldItem.songId &&
        s.eventGroup === oldItem.eventGroup &&
        s.purpose === oldItem.purpose
          ? { ...s, eventGroup: nextEventGroup, purpose: nextPurpose }
          : s,
      ),
    );
    return { updated: true };
  };

  const handleToggleSongSelect = (songId: string) => {
    const existing = selections.find((s) => s.songId === songId);
    if (existing) {
      setSelections((prev) => prev.filter((s) => s.songId !== songId));
      return;
    }
    const song = songs.find((s) => s.id === songId);
    handleAddSelection(songId, song?.eventGroup || "Haldi", "Wedding Event");
  };

  const handleAddCustomSongRequest = async () => {
    if (!customSongTitle.trim()) {
      setCustomSongNotice("Please enter a song name or title.");
      return;
    }

    if (!session?.id) return;

    setSavingCustomSong(true);
    setCustomSongNotice("");
    try {
      const res = await addClientCustomSongRequest(session.id, {
        songTitle: customSongTitle.trim(),
        artistOrDetails: customSongArtist.trim() || undefined,
        eventGroup: customSongEventGroup,
        youtubeUrl: customSongYoutubeUrl.trim() || undefined,
        notes: customSongNotes.trim() || undefined,
      });

      if (!res.success || !res.customRequest) {
        setCustomSongNotice(res.error || "Failed to add custom song request.");
      } else {
        setCustomSongRequests((prev) => [res.customRequest!, ...prev]);
        setCustomSongNotice(`Added "${customSongTitle}" to your wedding requests!`);
        setCustomSongTitle("");
        setCustomSongArtist("");
        setCustomSongYoutubeUrl("");
        setCustomSongNotes("");
        setIsAddingCustomSong(false);
      }
    } catch (err) {
      setCustomSongNotice(err instanceof Error ? err.message : "Error saving request.");
    } finally {
      setSavingCustomSong(false);
    }
  };

  const handleSaveAllSelections = async () => {
    if (
      selections.length === 0 &&
      customSongRequests.length === 0 &&
      !clientSelectionNotes.trim()
    ) {
      setSelectionNotice(
        "Please select at least one song or add a custom song request before saving.",
      );
      return;
    }

    setSavingSelections(true);
    setSelectionNotice("");
    try {
      const selectionsPayload = selections.map((s) => ({
        songId: s.songId,
        eventGroup: s.eventGroup,
        purpose: s.purpose,
      }));

      const res = await saveClientSelections(
        selectionsPayload,
        session?.id,
        clientSelectionNotes.trim() || undefined,
      );
      if (!res.success) {
        setSelectionNotice(res.error || "Failed to save selections.");
      } else {
        const total = selections.length + customSongRequests.length;
        setSelectionNotice(
          `Successfully saved your wedding music choices (${total} total selection${total === 1 ? "" : "s"} synced to your project)!`,
        );
      }
    } catch (err) {
      setSelectionNotice(err instanceof Error ? err.message : "Error saving selections.");
    } finally {
      setSavingSelections(false);
    }
  };

  const handleTogglePlay = async (song: SongItem) => {
    if (playingSongId === song.id && audioElement) {
      if (isAudioPlaying) {
        audioElement.pause();
        setIsAudioPlaying(false);
      } else {
        audioElement.play().catch(() => setIsAudioPlaying(false));
        setIsAudioPlaying(true);
      }
      return;
    }

    if (audioElement) {
      audioElement.pause();
    }

    try {
      const url = await getSongPlaybackUrl(song.audioFileName || song.id);
      if (!url) {
        if (song.youtubeVideoId) {
          setPlayingSongId(null);
          setIsAudioPlaying(false);
          setActiveYouTubeVideoId(song.youtubeVideoId);
          return;
        }
        setSelectionNotice("Audio preview is not available for this track.");
        return;
      }
      const audio = new Audio(url);
      audio.ontimeupdate = () => setAudioCurrentTime(audio.currentTime || 0);
      audio.onloadedmetadata = () => setAudioDuration(audio.duration || song.durationSeconds || 0);
      audio.onended = () => {
        setIsAudioPlaying(false);
        setAudioCurrentTime(0);
      };
      audio.play().catch(() => setIsAudioPlaying(false));
      setAudioElement(audio);
      setPlayingSongId(song.id);
      setIsAudioPlaying(true);
      setAudioCurrentTime(0);
      setAudioDuration(song.durationSeconds || 0);
      setActiveYouTubeVideoId(null);
    } catch {
      setSelectionNotice("Could not load audio preview.");
    }
  };

  const handleSeekAudio = (seconds: number) => {
    if (audioElement) {
      audioElement.currentTime = seconds;
      setAudioCurrentTime(seconds);
    }
  };

  const handleCloseAudioPlayer = () => {
    if (audioElement) {
      audioElement.pause();
    }
    setPlayingSongId(null);
    setIsAudioPlaying(false);
    setAudioCurrentTime(0);
  };

  // Demo Banner component shown on all client screens
  const DemoDataBanner = () => {
    if (!songLibraryConfig.isMockMode) return null;
    return (
      <div className="w-full border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium">
            <span className="flex size-2 rounded-full bg-amber-600 animate-pulse" />
            <span>Demo Data Mode Active</span>
            <span className="text-amber-700 font-normal">
              â€” Isolated service layer. Real passwords are never stored in browser.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-amber-800 font-medium">Quick switch:</span>
            {DEMO_CLIENT_ACCOUNTS.map((acc) => (
              <button
                key={acc.profile.id}
                type="button"
                onClick={() => handleQuickDemo(acc)}
                className="rounded border border-amber-500/30 bg-[#151317] px-2 py-0.5 text-[11px] font-medium text-amber-300 shadow-2xs hover:bg-[#1b181d] transition-colors"
              >
                {acc.profile.approvalStatus === "approved"
                  ? "Approved Client"
                  : acc.profile.approvalStatus === "pending"
                    ? "Pending Client"
                    : "Rejected Client"}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="studio-app flex min-h-screen items-center justify-center bg-[#0b0a0c] text-[#b8adb2]">
        <div className="flex items-center gap-2 text-sm">
          <RefreshCw className="size-4 animate-spin text-stone-400" />
          <span>Verifying client access...</span>
        </div>
      </div>
    );
  }

  // SCREEN 1: Client is logged in and status is PENDING
  if (session && session.approvalStatus === "pending") {
    return (
      <div className="studio-app min-h-screen bg-[#0b0a0c] text-[#f7f0ee] flex flex-col">
        <DemoDataBanner />
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-lg rounded-2xl border border-amber-500/30 bg-[#151317] p-8 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#30282e] pb-5">
              <div className="flex items-center gap-2">
                <div className="flex size-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <Clock3 className="size-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold tracking-wide text-[#f7f0ee] uppercase">
                    TA Bridals
                  </h2>
                  <p className="text-[11px] text-[#82767d]">Client Song Library</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                <Clock3 className="size-3" />
                Pending Approval
              </span>
            </div>

            <div className="mt-6">
              <h1 className="font-serif text-2xl font-normal text-[#f7f0ee]">
                Awaiting Admin Approval
              </h1>
              <p className="mt-2 text-sm text-[#b8adb2] leading-relaxed">
                {successNotice ||
                  "Your account is currently pending Admin approval. Please wait for Admin approval before accessing the Client Portal."}
              </p>

              <div className="mt-5 rounded-xl border border-[#30282e] bg-[#1b181d] p-4 space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-[#30282e]/60">
                  <span className="text-[#82767d]">Registered Email:</span>
                  <span className="font-medium text-[#f7f0ee]">{session.email}</span>
                </div>
                {session.fullName && (
                  <div className="flex justify-between py-1 border-b border-[#30282e]/60">
                    <span className="text-[#82767d]">Client Name:</span>
                    <span className="font-medium text-[#f7f0ee]">
                      {session.fullName}
                      {session.partnerName ? ` & ${session.partnerName}` : ""}
                    </span>
                  </div>
                )}
                <div className="flex justify-between py-1">
                  <span className="text-[#82767d]">Status:</span>
                  <span className="font-semibold text-amber-400">Awaiting Admin Review</span>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                onClick={() => void handleRefreshStatus()}
                disabled={checkingStatus}
                className="bg-[#762d40] hover:bg-[#c56c7d] text-white border border-[#c56c7d]/40"
              >
                <RefreshCw className={`size-3.5 mr-1.5 ${checkingStatus ? "animate-spin" : ""}`} />
                {checkingStatus ? "Checking Status..." : "Check Approval Status"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleSignOut}
                className="border-[#30282e] text-[#b8adb2]"
              >
                <LogOut className="size-3.5 mr-1.5" />
                Sign Out
              </Button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // SCREEN 2: Client is logged in and status is REJECTED
  if (session && session.approvalStatus === "rejected") {
    return (
      <div className="studio-app min-h-screen bg-[#0b0a0c] text-[#f7f0ee] flex flex-col">
        <DemoDataBanner />
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-lg rounded-2xl border border-rose-500/30 bg-[#151317] p-8 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#30282e] pb-5">
              <div className="flex items-center gap-2">
                <div className="flex size-9 items-center justify-center rounded-xl bg-rose-100 text-rose-800">
                  <Music2 className="size-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold tracking-wide text-[#f7f0ee] uppercase">
                    TA Bridals
                  </h2>
                  <p className="text-[11px] text-[#82767d]">Client Song Library</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-800">
                <XCircle className="size-3" />
                Registration Declined
              </span>
            </div>

            <div className="mt-6 text-center sm:text-left">
              <h1 className="font-serif text-2xl font-normal text-[#f7f0ee]">
                Access Not Available
              </h1>
              <p className="mt-2 text-sm text-[#b8adb2] leading-relaxed">
                Your client registration could not be approved at this time. If you believe this is
                an error or if you have booked a shoot with TA Bridals under a different email,
                please contact your studio manager directly.
              </p>

              {session.rejectionReason && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-900">
                  <div className="font-semibold text-rose-950 flex items-center gap-1.5 mb-1">
                    <AlertCircle className="size-3.5 text-rose-700" />
                    Reason provided by studio:
                  </div>
                  <p className="text-rose-800 leading-relaxed italic">
                    &ldquo;{session.rejectionReason}&rdquo;
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end">
              <Button
                variant="outline"
                onClick={handleSignOut}
                className="border-[#30282e] text-[#b8adb2]"
              >
                <LogOut className="size-3.5 mr-1.5" />
                Sign Out to Client Login
              </Button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // SCREEN 3: Authenticated & Approved Client Portal
  if (session && session.approvalStatus === "approved") {
    return (
      <div className="studio-app min-h-screen bg-[#0b0a0c] text-[#f7f0ee] flex flex-col">
        <DemoDataBanner />
        <header className="border-b border-[#30282e] bg-[#100d10] px-6 py-4">
          <div className="mx-auto flex max-w-6xl items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-[#2d3a2e] text-white">
                <Music2 className="size-5" />
              </div>
              <div>
                <h1 className="text-base font-semibold text-[#f7f0ee] tracking-tight">
                  TA Bridals Song Library
                </h1>
                <p className="text-xs text-[#82767d]">
                  Welcome, {session.fullName}
                  {session.partnerName ? ` & ${session.partnerName}` : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                <ShieldCheck className="size-3.5" />
                Client Portal
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsSettingsOpen(true)}
                className="border-[#30282e] text-xs text-[#b8adb2] hover:bg-[#1b181d]"
              >
                <Settings className="size-3.5 mr-1 text-[#b8adb2]" />
                Settings
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleSignOut}
                className="border-[#30282e] text-xs text-[#b8adb2]"
              >
                <LogOut className="size-3.5 mr-1" />
                Sign Out
              </Button>
            </div>
          </div>
        </header>

        <AccountSettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          currentName={session.fullName}
          userEmail={session.email}
          role="client"
          clientId={session.id}
          onNameUpdated={(newName) => {
            setSession((prev) => (prev ? { ...prev, fullName: newName } : null));
          }}
        />

        <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-6 pb-28">
          <ClientSongPortalExperience
            session={session}
            songs={songs}
            libraries={libraries}
            librariesError={librariesError}
            loadingSongs={loadingSongs}
            onRefreshSongs={() => {
              if (session?.id) {
                void loadClientPortalData(session.id);
              }
            }}
            selections={selections}
            onAddSelection={handleAddSelection}
            onUpdateSelection={handleUpdateSelection}
            onRemoveSelection={handleRemoveSelection}
            selectedSongIds={new Set(selections.map((s) => s.songId))}
            onToggleSongSelect={handleToggleSongSelect}
            selectedLibraryFilter={selectedLibraryFilter}
            onSelectLibraryFilter={setSelectedLibraryFilter}
            playingSongId={playingSongId}
            isAudioPlaying={isAudioPlaying}
            audioCurrentTime={audioCurrentTime}
            audioDuration={audioDuration}
            onSeekAudio={handleSeekAudio}
            onCloseAudioPlayer={handleCloseAudioPlayer}
            onTogglePlay={(song) => void handleTogglePlay(song)}
            activeYouTubeVideoId={activeYouTubeVideoId}
            onOpenYouTube={(videoId) => {
              if (videoId && audioElement) audioElement.pause();
              if (videoId) {
                setPlayingSongId(null);
                setIsAudioPlaying(false);
              }
              setActiveYouTubeVideoId(videoId);
            }}
            customSongRequests={customSongRequests}
            onAddCustomSong={async (params) => {
              if (!session?.id) return { success: false, error: "Not signed in." };
              const res = await addClientCustomSongRequest(session.id, params);
              if (res.success && res.customRequest) {
                setCustomSongRequests((prev) => [res.customRequest!, ...prev]);
              }
              return { success: res.success, error: res.error };
            }}
            clientSelectionNotes={clientSelectionNotes}
            onChangeNotes={setClientSelectionNotes}
            onSaveAllSelections={handleSaveAllSelections}
            savingSelections={savingSelections}
            selectionNotice={selectionNotice}
          />
        </main>
      </div>
    );
  }

  // SCREEN 4: Client Login / Signup screen (when signed out)
  return (
    <div className="studio-app min-h-screen bg-[#0b0a0c] text-[#f7f0ee] flex flex-col">
      <DemoDataBanner />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[#30282e] bg-[#151317] p-8 shadow-xl">
          {/* Brand header */}
          <div className="text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#2d3a2e] text-white shadow-xs">
              <Music2 className="size-6" />
            </div>
            <h1 className="mt-4 font-serif text-2xl font-normal text-[#f7f0ee]">
              TA Bridals Client Portal
            </h1>
            <p className="mt-1 text-xs text-[#82767d]">
              {mode === "login"
                ? "Sign in to listen, select, and finalize your wedding songs"
                : "Create your couple account to access your curated song library"}
            </p>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="mt-6 grid grid-cols-2 rounded-xl bg-[#1b181d] border border-[#30282e] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setAuthError("");
                setSuccessNotice("");
              }}
              className={`rounded-lg py-2 transition-all ${
                mode === "login"
                  ? "bg-[#762d40] text-white shadow-2xs font-semibold border border-[#c56c7d]/40"
                  : "text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              Client Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setAuthError("");
                setSuccessNotice("");
              }}
              className={`rounded-lg py-2 transition-all ${
                mode === "signup"
                  ? "bg-[#762d40] text-white shadow-2xs font-semibold border border-[#c56c7d]/40"
                  : "text-[#b8adb2] hover:text-[#f7f0ee]"
              }`}
            >
              New Client Signup
            </button>
          </div>

          {/* Feedback Alerts */}
          {authError && (
            <div className="mt-4 space-y-2 rounded-xl border border-rose-500/40 bg-rose-950/60 p-3 text-xs text-rose-100">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-300" />
                <span>{authError}</span>
              </div>
              {requiresPasswordReset && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={sendingReset}
                  onClick={() => void handleSendPasswordReset()}
                  className="h-7 border-rose-400/40 bg-rose-900/40 text-[11px] text-rose-100 hover:bg-rose-800/60"
                >
                  {sendingReset ? "Sending reset link..." : "Send Password Reset Email"}
                </Button>
              )}
            </div>
          )}

          {successNotice && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/60 p-3 text-xs text-emerald-100">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-300" />
              <span>{successNotice}</span>
            </div>
          )}

          {/* LOGIN FORM */}
          {mode === "login" ? (
            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="client-login-email"
                  className="block text-xs font-medium text-[#b8adb2]"
                >
                  Email Address
                </label>
                <div className="relative mt-1">
                  <Mail className="absolute left-3 top-2.5 size-4 text-[#82767d]" />
                  <Input
                    id="client-login-email"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={loginEmail}
                    onChange={(e) => {
                      setLoginEmail(e.target.value);
                      setRequiresPasswordReset(false);
                    }}
                    className="pl-9 text-xs"
                    autoComplete="email"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="client-login-password"
                  className="block text-xs font-medium text-[#b8adb2]"
                >
                  Password
                </label>
                <div className="relative mt-1">
                  <Lock className="absolute left-3 top-2.5 size-4 text-stone-400" />
                  <Input
                    id="client-login-password"
                    type="password"
                    required
                    placeholder="••••••••"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="pl-9 text-xs"
                    autoComplete="current-password"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full studio-glow-button bg-[#762d40] hover:bg-[#c56c7d] text-white text-xs py-2.5 font-medium rounded-xl border border-[#c56c7d]/40 shadow-[0_0_12px_rgba(197,108,125,0.25)]"
              >
                Sign In
                <ArrowRight className="size-3.5 ml-1.5" />
              </Button>
            </form>
          ) : (
            /* SIGNUP FORM */
            <form onSubmit={handleSignUpSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="client-signup-email"
                  className="block text-xs font-medium text-[#b8adb2]"
                >
                  Email Address
                </label>
                <div className="relative mt-1">
                  <Mail className="absolute left-3 top-2.5 size-4 text-[#82767d]" />
                  <Input
                    id="client-signup-email"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    className="pl-9 text-xs"
                    autoComplete="email"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="client-signup-password"
                  className="block text-xs font-medium text-[#b8adb2]"
                >
                  Password
                </label>
                <div className="relative mt-1">
                  <Lock className="absolute left-3 top-2.5 size-4 text-stone-400" />
                  <Input
                    id="client-signup-password"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Min 6 characters"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    className="pl-9 text-xs"
                    autoComplete="new-password"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full studio-glow-button bg-[#762d40] hover:bg-[#c56c7d] text-white text-xs py-2.5 font-medium rounded-xl border border-[#c56c7d]/40 shadow-[0_0_12px_rgba(197,108,125,0.25)]"
              >
                Create Account
                <ArrowRight className="size-3.5 ml-1.5" />
              </Button>
            </form>
          )}

          {/* Link back to Studio Management login for Team/Owner */}
          <div className="mt-6 border-t border-[#30282e] pt-4 text-center">
            <Link
              to="/"
              className="text-xs text-[#82767d] hover:text-[#f7f0ee] transition-colors inline-flex items-center gap-1"
            >
              <span>Are you a Studio team member or Owner?</span>
              <span className="font-medium underline">Studio Portal</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
