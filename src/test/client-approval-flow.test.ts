import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/config/songLibraryConfig", () => ({
  songLibraryConfig: {
    isMockMode: true,
    apiBaseUrl: "https://api.tabridals.internal",
    audioStorageBaseUrl: "https://media.tabridals.internal/songs",
    playbackTokenExpirySeconds: 3600,
    maxUploadSizeMb: 50,
    supportedAudioTypes: ["audio/mpeg", "audio/mp3", "audio/wav", "audio/aac", "audio/m4a"],
  },
}));

import {
  approveClient,
  clientLogin,
  clientSignOut,
  clientSignUp,
  getClientSelections,
  rejectClient,
  restoreClientSession,
  saveClientSelections,
} from "@/lib/songLibraryService";

describe("Client approval and portal access flow", () => {
  beforeEach(async () => {
    localStorage.clear();
    await clientSignOut();
  });

  it("signs up a client with normalized 10-digit phone and pending approval status without ReferenceError", async () => {
    const res = await clientSignUp({
      fullName: "Aarav",
      partnerName: "Meera",
      email: "aarav.meera@example.com",
      phone: "+91 98765-43210",
      weddingDate: "2026-12-28",
      password: "Password123!",
      confirmPassword: "Password123!",
    });

    expect(res.success).toBe(true);
    expect(res.client).toBeDefined();
    expect(res.client?.phone).toBe("9876543210");
    expect(res.client?.approvalStatus).toBe("pending");
  });

  it("enforces pending status before admin approval, unlocks approved access across session restore, and supports sign-out/re-login", async () => {
    const signup = await clientSignUp({
      fullName: "Kabir",
      partnerName: "Zoya",
      email: "kabir.zoya@example.com",
      phone: "9811122233",
      weddingDate: "2026-11-15",
      password: "Password123!",
      confirmPassword: "Password123!",
    });

    expect(signup.success).toBe(true);
    const clientId = signup.client!.id;

    // Newly signed-up client remains pending on login until Admin approves
    const pendingLogin = await clientLogin("9811122233", "Password123!");
    expect(pendingLogin.success).toBe(true);
    expect(pendingLogin.client?.approvalStatus).toBe("pending");

    // Admin approves client
    const approval = await approveClient(clientId);
    expect(approval.success).toBe(true);

    // Session restore (simulating page refresh) sees approved status
    const restoredAfterApproval = await restoreClientSession();
    expect(restoredAfterApproval?.id).toBe(clientId);
    expect(restoredAfterApproval?.approvalStatus).toBe("approved");

    // Sign out clears session
    await clientSignOut();
    const restoredAfterSignOut = await restoreClientSession();
    expect(restoredAfterSignOut).toBeNull();

    // Re-login by normalized mobile succeeds with approved status
    const mobileLogin = await clientLogin("+91 98111 22233", "Password123!");
    expect(mobileLogin.success).toBe(true);
    expect(mobileLogin.client?.id).toBe(clientId);
    expect(mobileLogin.client?.approvalStatus).toBe("approved");

    // Re-login by email also succeeds with approved status
    await clientSignOut();
    const emailLogin = await clientLogin("kabir.zoya@example.com", "Password123!");
    expect(emailLogin.success).toBe(true);
    expect(emailLogin.client?.id).toBe(clientId);
    expect(emailLogin.client?.approvalStatus).toBe("approved");
  });

  it("fails explicitly when approving a non-existent client ID", async () => {
    const result = await approveClient("non-existent-client-id");
    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it("keeps rejected clients non-approved and isolates selections between two clients", async () => {
    const clientA = await clientSignUp({
      fullName: "Client One",
      partnerName: "Partner One",
      email: "client1@example.com",
      phone: "9000011111",
      weddingDate: "2026-12-01",
      password: "Password123!",
      confirmPassword: "Password123!",
    });
    const clientB = await clientSignUp({
      fullName: "Client Two",
      partnerName: "Partner Two",
      email: "client2@example.com",
      phone: "9000022222",
      weddingDate: "2026-12-05",
      password: "Password123!",
      confirmPassword: "Password123!",
    });

    await approveClient(clientA.client!.id);
    await rejectClient(clientB.client!.id, "Incomplete event details");

    const loginB = await clientLogin("9000022222", "Password123!");
    expect(loginB.success).toBe(true);
    expect(loginB.client?.approvalStatus).toBe("rejected");
    expect(loginB.client?.rejectionReason).toBe("Incomplete event details");

    await saveClientSelections(
      [{ songId: "song-a", eventGroup: "Haldi" }],
      clientA.client!.id,
      "Notes for A",
    );
    await saveClientSelections(
      [{ songId: "song-b", eventGroup: "Mehendi" }],
      clientB.client!.id,
      "Notes for B",
    );

    const selectionsA = await getClientSelections(clientA.client!.id);
    const selectionsB = await getClientSelections(clientB.client!.id);

    expect(selectionsA.map((s) => s.songId)).toEqual(["song-a"]);
    expect(selectionsB.map((s) => s.songId)).toEqual(["song-b"]);
  });
});
