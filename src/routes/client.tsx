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
import { sanitizeMobileInput, validateIndianMobile } from "@/lib/phoneAuth";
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
  type ClientApprovalStatus,
  type SongItem,
  type WeddingEventGroup,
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

  // Songs & selections state for approved clients
  const [songs, setSongs] = useState<SongItem[]>([]);
  const [selectedLibraryFilter, setSelectedLibraryFilter] = useState<string>("all");
  const [loadingSongs, setLoadingSongs] = useState<boolean>(false);
  const [selectedSongIds, setSelectedSongIds] = useState<Set<string>>(new Set());
  const [savingSelections, setSavingSelections] = useState<boolean>(false);
  const [selectionNotice, setSelectionNotice] = useState<string>("");
  const [playingSongId, setPlayingSongId] = useState<string | null>(null);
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

  // Login form state (supports mobile number or email)
  const [loginIdentifier, setLoginIdentifier] = useState<string>("");
  const [loginPassword, setLoginPassword] = useState<string>("");

  // Signup form state (role is NEVER an option)
  const [fullName, setFullName] = useState<string>("");
  const [partnerName, setPartnerName] = useState<string>("");
  const [signupEmail, setSignupEmail] = useState<string>("");
  const [signupPhone, setSignupPhone] = useState<string>("");
  const [weddingDate, setWeddingDate] = useState<string>("");
  const [signupPassword, setSignupPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");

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
    const raw = demoAccount.profile.phone || "";
    const digits = raw.replace(/\D/g, "").slice(-10);
    setLoginIdentifier(digits);
    setLoginPassword(demoAccount.demoPasswordHint);
    setMode("login");
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setSuccessNotice("");
    setLoading(true);

    try {
      const res = await clientLogin(loginIdentifier, loginPassword);
      if (!res.success || !res.client) {
        setAuthError(res.error || "Login failed.");
      } else {
        setSession(res.client);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to sign in.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setSuccessNotice("");
    setLoading(true);

    try {
      const res = await clientSignUp({
        fullName,
        partnerName,
        email: signupEmail,
        phone: signupPhone,
        weddingDate,
        password: signupPassword,
        confirmPassword,
      });

      if (!res.success || !res.client) {
        setAuthError(res.error || "Signup failed.");
      } else {
        setSession(res.client);
        setSuccessNotice("Registration received! Your account is awaiting studio approval.");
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
    setSelectedSongIds(new Set());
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

  // Load shared song library, custom song requests & existing selections when client is approved
  useEffect(() => {
    if (session?.approvalStatus === "approved") {
      void (async () => {
        setLoadingSongs(true);
        try {
          const [loadedSongs, savedSelections, customSongs] = await Promise.all([
            getAllSharedSongs(),
            getClientSelections(session.id),
            getClientCustomSongRequests(session.id),
          ]);
          setSongs(loadedSongs);
          setSelectedSongIds(new Set(savedSelections.map((s) => s.songId)));
          setCustomSongRequests(customSongs);

          if (typeof window !== "undefined") {
            try {
              const raw = localStorage.getItem("ta_bridals_mock_client_selections");
              if (raw) {
                const map = JSON.parse(raw);
                if (map[session.id] && map[session.id].notes) {
                  setClientSelectionNotes(map[session.id].notes);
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
      })();
    }
  }, [session?.approvalStatus, session?.id]);

  // YouTube preview player state
  const [activeYouTubeVideoId, setActiveYouTubeVideoId] = useState<string | null>(null);

  const handleToggleSongSelect = (songId: string) => {
    const next = new Set(selectedSongIds);
    if (next.has(songId)) {
      next.delete(songId);
    } else {
      next.add(songId);
    }
    setSelectedSongIds(next);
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
      selectedSongIds.size === 0 &&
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
      const selectionsPayload = songs
        .filter((s) => selectedSongIds.has(s.id))
        .map((s) => ({ songId: s.id, eventGroup: s.eventGroup }));

      const res = await saveClientSelections(
        selectionsPayload,
        session?.id,
        clientSelectionNotes.trim() || undefined,
      );
      if (!res.success) {
        setSelectionNotice(res.error || "Failed to save selections.");
      } else {
        const total = selectedSongIds.size + customSongRequests.length;
        setSelectionNotice(
          `Successfully saved your wedding music choices (${total} total song${total === 1 ? "" : "s"} selected & requested)!`,
        );
      }
    } catch (err) {
      setSelectionNotice(err instanceof Error ? err.message : "Error saving selections.");
    } finally {
      setSavingSelections(false);
    }
  };

  const handleTogglePlay = async (song: SongItem) => {
    if (playingSongId === song.id) {
      if (audioElement) audioElement.pause();
      setPlayingSongId(null);
    } else {
      if (audioElement) audioElement.pause();
      try {
        const url = await getSongPlaybackUrl(song.audioFileName || song.id);
        if (!url) {
          alert("Audio preview is not available for this song.");
          return;
        }
        const audio = new Audio(url);
        audio.onended = () => setPlayingSongId(null);
        audio.play().catch(() => setPlayingSongId(null));
        setAudioElement(audio);
        setPlayingSongId(song.id);
      } catch {
        alert("Could not load audio preview.");
      }
    }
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
          <div className="w-full max-w-lg rounded-2xl border border-[#30282e] bg-[#151317] p-8 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#30282e] pb-5">
              <div className="flex items-center gap-2">
                <div className="flex size-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <Music2 className="size-5" />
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

            <div className="mt-6 text-center sm:text-left">
              <h1 className="font-serif text-2xl font-normal text-[#f7f0ee]">
                Welcome, {session.fullName}
              </h1>
              <p className="mt-2 text-sm text-[#b8adb2] leading-relaxed">
                Your wedding music registration has been submitted. The studio owner reviews all
                client accounts before granting access to your assigned wedding song library.
              </p>
            </div>

            <div className="mt-6 rounded-xl border border-[#30282e] bg-[#1b181d] p-4 space-y-2 text-xs text-[#b8adb2]">
              <div className="flex justify-between py-1 border-b border-[#30282e]">
                <span className="text-[#82767d]">Client Account:</span>
                <span className="font-medium text-[#f7f0ee]">{session.fullName}</span>
              </div>
              {session.partnerName && (
                <div className="flex justify-between py-1 border-b border-[#30282e]">
                  <span className="text-[#82767d]">Partner:</span>
                  <span className="font-medium text-[#f7f0ee]">{session.partnerName}</span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-[#30282e]">
                <span className="text-[#82767d]">Email:</span>
                <span className="font-medium text-[#f7f0ee]">{session.email}</span>
              </div>
              {session.weddingDate && (
                <div className="flex justify-between py-1 border-b border-[#30282e]">
                  <span className="text-[#82767d]">Wedding Date:</span>
                  <span className="font-medium text-[#f7f0ee]">{session.weddingDate}</span>
                </div>
              )}
              <div className="flex justify-between py-1">
                <span className="text-[#82767d]">Status:</span>
                <span className="font-semibold text-amber-700">Awaiting Admin Review</span>
              </div>
            </div>

            <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
              <Button
                variant="outline"
                onClick={handleRefreshStatus}
                disabled={checkingStatus}
                className="flex-1 border-[#30282e] hover:bg-[#1b181d] text-[#b8adb2]"
              >
                <RefreshCw className={`size-3.5 mr-1.5 ${checkingStatus ? "animate-spin" : ""}`} />
                Check Status
              </Button>
              <Button
                variant="ghost"
                onClick={handleSignOut}
                className="text-[#b8adb2] hover:text-[#f7f0ee]"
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

  // SCREEN 3: Client is APPROVED (Ready for Step 5 Full Library)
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
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                <ShieldCheck className="size-3.5" />
                Approved Client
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

        <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-8">
          <div className="rounded-2xl border border-[#30282e] bg-[#151317] p-8 text-center shadow-xl">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
              <CheckCircle2 className="size-6" />
            </div>
            <h2 className="mt-4 font-serif text-2xl font-normal text-[#f7f0ee]">
              Account Approved & Verified
            </h2>
            <p className="mt-2 text-sm text-[#b8adb2] max-w-lg mx-auto">
              Your client profile is active!
              {session.assignedLibraryNames && session.assignedLibraryNames.length > 0 ? (
                <span>
                  {" "}
                  You have access to <strong>{session.assignedLibraryNames.join(", ")}</strong>.
                </span>
              ) : session.assignedLibraryName ? (
                <span>
                  {" "}
                  You have been assigned to the <strong>{session.assignedLibraryName}</strong>.
                </span>
              ) : (
                <span> Your library assignment will appear shortly once selected by admin.</span>
              )}
            </p>

            <div className="mt-6 rounded-xl border border-[#30282e] bg-[#1b181d] p-4 max-w-md mx-auto text-left text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#82767d]">Client ID:</span>
                <span className="font-mono text-[#b8adb2]">{session.id}</span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-[#82767d] whitespace-nowrap">Assigned Libraries:</span>
                <span className="font-semibold text-[#f7f0ee] text-right">
                  {session.assignedLibraryNames && session.assignedLibraryNames.length > 0
                    ? session.assignedLibraryNames.join(", ")
                    : session.assignedLibraryName || "Shared Studio Song Library"}
                </span>
              </div>
              {session.weddingDate && (
                <div className="flex justify-between">
                  <span className="text-[#82767d]">Wedding Date:</span>
                  <span className="font-semibold text-[#f7f0ee]">{session.weddingDate}</span>
                </div>
              )}
            </div>

            <div className="mt-8 border-t border-[#30282e] pt-6 text-left">
              <ClientSongPortalExperience
                session={session}
                songs={songs}
                loadingSongs={loadingSongs}
                selectedSongIds={selectedSongIds}
                onToggleSongSelect={handleToggleSongSelect}
                selectedLibraryFilter={selectedLibraryFilter}
                onSelectLibraryFilter={setSelectedLibraryFilter}
                playingSongId={playingSongId}
                onTogglePlay={(song) => void handleTogglePlay(song)}
                activeYouTubeVideoId={activeYouTubeVideoId}
                onOpenYouTube={(videoId) => {
                  if (videoId && audioElement) audioElement.pause();
                  if (videoId) setPlayingSongId(null);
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
            </div>
          </div>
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
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {successNotice && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              <CheckCircle2 className="size-4 shrink-0 mt-0.5" />
              <span>{successNotice}</span>
            </div>
          )}

          {/* LOGIN FORM */}
          {mode === "login" ? (
            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#b8adb2]">Mobile Number</label>
                <div className="relative mt-1">
                  <Phone className="absolute left-3 top-2.5 size-4 text-stone-400" />
                  <Input
                    type="tel"
                    inputMode="numeric"
                    required
                    placeholder="Enter your 10-digit mobile number"
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(sanitizeMobileInput(e.target.value))}
                    maxLength={10}
                    className="pl-9 text-xs"
                    autoComplete="tel"
                  />
                </div>
                <p className="mt-1 text-[11px] text-stone-400">
                  Enter your 10-digit Indian mobile number
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-[#b8adb2]">Password</label>
                  <span className="text-[11px] text-stone-400">Min 6 characters</span>
                </div>
                <div className="relative mt-1">
                  <Lock className="absolute left-3 top-2.5 size-4 text-stone-400" />
                  <Input
                    type="password"
                    required
                    placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="pl-9 text-xs"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full studio-glow-button bg-[#762d40] hover:bg-[#c56c7d] text-white text-xs py-2.5 font-medium rounded-xl border border-[#c56c7d]/40 shadow-[0_0_12px_rgba(197,108,125,0.25)]"
              >
                Sign In to Song Library
                <ArrowRight className="size-3.5 ml-1.5" />
              </Button>
            </form>
          ) : (
            /* SIGNUP FORM */
            <form onSubmit={handleSignUpSubmit} className="mt-5 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#b8adb2]">
                    Your Full Name *
                  </label>
                  <Input
                    required
                    placeholder="Aanya Verma"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#b8adb2]">
                    Partner Name
                  </label>
                  <Input
                    placeholder="Sameer Sen"
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    className="text-xs mt-1"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#b8adb2]">Email *</label>
                <Input
                  type="email"
                  required
                  placeholder="aanya@example.com"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  className="text-xs mt-1"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#b8adb2]">
                    Mobile Number *
                  </label>
                  <Input
                    type="tel"
                    inputMode="numeric"
                    required
                    placeholder="10-digit number"
                    maxLength={10}
                    value={signupPhone}
                    onChange={(e) => setSignupPhone(sanitizeMobileInput(e.target.value))}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#b8adb2]">
                    Wedding Date
                  </label>
                  <Input
                    type="date"
                    value={weddingDate}
                    onChange={(e) => setWeddingDate(e.target.value)}
                    className="text-xs mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#b8adb2]">Password *</label>
                  <Input
                    type="password"
                    required
                    placeholder="Min 6 chars"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#b8adb2]">Confirm *</label>
                  <Input
                    type="password"
                    required
                    placeholder="Repeat password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="text-xs mt-1"
                  />
                </div>
              </div>

              <div className="rounded-lg bg-[#151317] border border-[#30282e] p-2.5 text-[11px] text-[#82767d]">
                <strong>Studio Approval Policy:</strong> Client accounts are reviewed by the TA
                Bridals admin before song library access is granted. Signups always start as
                &quot;pending&quot;.
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full studio-glow-button bg-[#762d40] hover:bg-[#c56c7d] text-white text-xs py-2.5 font-medium rounded-xl border border-[#c56c7d]/40 shadow-[0_0_12px_rgba(197,108,125,0.25)]"
              >
                Register Client Account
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
