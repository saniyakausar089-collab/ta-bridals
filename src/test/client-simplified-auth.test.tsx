import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";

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

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: { component: React.ComponentType }) => ({
    options: opts,
  }),
  Link: ({
    to,
    children,
    className,
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

import {
  approveClient,
  clientLogin,
  clientSignOut,
  clientSignUp,
  getAllSharedSongs,
  getClientSelections,
  rejectClient,
  restoreClientSession,
  saveClientSelections,
} from "@/lib/songLibraryService";
import { Route as ClientRoute } from "@/routes/client";

const ClientPage = (ClientRoute as unknown as { options: { component: React.ComponentType } })
  .options.component;

describe("Simplified Client Portal Authentication", () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await clientSignOut();
  });

  describe("Service layer (email + password only)", () => {
    it("allows new client signup with only email and password and sets pending status", async () => {
      const res = await clientSignUp({
        email: "bride.groom@example.com",
        password: "StrongPassword123",
      });

      expect(res.success).toBe(true);
      expect(res.client).toBeDefined();
      expect(res.client?.email).toBe("bride.groom@example.com");
      expect(res.client?.approvalStatus).toBe("pending");

      const restored = await restoreClientSession();
      expect(restored?.email).toBe("bride.groom@example.com");
      expect(restored?.approvalStatus).toBe("pending");
    });

    it("enforces password validation (minimum 6 characters) on email-only signup", async () => {
      const res = await clientSignUp({
        email: "shortpass@example.com",
        password: "123",
      });

      expect(res.success).toBe(false);
      expect(res.error).toMatch(/at least 6 characters/i);
    });

    it("allows existing client login with email and password after sign out", async () => {
      await clientSignUp({
        email: "existing.couple@example.com",
        password: "ExistingPassword123",
      });
      await clientSignOut();

      const loginRes = await clientLogin("existing.couple@example.com", "ExistingPassword123");
      expect(loginRes.success).toBe(true);
      expect(loginRes.client?.email).toBe("existing.couple@example.com");
    });
  });

  describe("Client Portal UI (/client)", () => {
    it("renders ONLY Email Address, Password, and Sign In button on Client Login", async () => {
      render(<ClientPage />);

      const emailInput = await screen.findByLabelText("Email Address");
      const passwordInput = screen.getByLabelText("Password");
      const signInButton = screen.getByRole("button", { name: /Sign In/i });

      expect(emailInput).toHaveAttribute("type", "email");
      expect(passwordInput).toHaveAttribute("type", "password");
      expect(signInButton).toBeInTheDocument();

      // Mobile number and extra fields must not be present
      expect(screen.queryByLabelText(/mobile/i)).not.toBeInTheDocument();
      expect(screen.queryByPlaceholderText(/10-digit/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Min 6 characters/i)).not.toBeInTheDocument();
    });

    it("renders ONLY Email Address, Password, and Create Account button on New Client Signup", async () => {
      render(<ClientPage />);

      const signupTab = await screen.findByRole("button", { name: /New Client Signup/i });
      fireEvent.click(signupTab);

      const emailInput = screen.getByLabelText("Email Address");
      const passwordInput = screen.getByLabelText("Password");
      const createButton = screen.getByRole("button", { name: /Create Account/i });

      expect(emailInput).toHaveAttribute("type", "email");
      expect(passwordInput).toHaveAttribute("type", "password");
      expect(createButton).toBeInTheDocument();

      // Removed fields must not appear
      expect(screen.queryByText(/Your Full Name/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Partner Name/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Mobile Number/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Wedding Date/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Confirm/i)).not.toBeInTheDocument();
    });

    it("creates an account via the simplified signup form with Pending Approval and blocks portal access", async () => {
      render(<ClientPage />);

      const signupTab = await screen.findByRole("button", { name: /New Client Signup/i });
      fireEvent.click(signupTab);

      fireEvent.change(screen.getByLabelText("Email Address"), {
        target: { value: "newclient@example.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "MySecret123" },
      });
      fireEvent.click(screen.getByRole("button", { name: /Create Account/i }));

      await waitFor(() => {
        expect(
          screen.getByText(
            /Your account has been created successfully\. Please wait for Admin approval before accessing the Client Portal\./i,
          ),
        ).toBeInTheDocument();
      });
      expect(screen.getByText(/Pending Approval/i)).toBeInTheDocument();
      expect(screen.queryByText(/TA Bridals Song Library/i)).not.toBeInTheDocument();
    });

    it("blocks pending and rejected clients on direct /client access, and grants portal access once approved", async () => {
      const signup = await clientSignUp({
        email: "returning@example.com",
        password: "ReturnPass123",
      });
      await clientSignOut();

      // Pending client logs in -> blocked from portal
      render(<ClientPage />);

      fireEvent.change(await screen.findByLabelText("Email Address"), {
        target: { value: "returning@example.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "ReturnPass123" },
      });
      fireEvent.click(screen.getByRole("button", { name: /Sign In/i }));

      await waitFor(() => {
        expect(screen.getByText(/Awaiting Admin Approval/i)).toBeInTheDocument();
      });
      expect(screen.queryByText(/TA Bridals Song Library/i)).not.toBeInTheDocument();

      // Admin approves the existing account -> clicking Check Approval Status unlocks portal
      await approveClient(signup.client!.id);
      fireEvent.click(screen.getByRole("button", { name: /Check Approval Status/i }));

      await waitFor(() => {
        expect(screen.getByText(/TA Bridals Song Library/i)).toBeInTheDocument();
      });

      // Rejected client cannot access the portal
      await rejectClient(signup.client!.id, "Booking cancelled");
      await clientSignOut();
      await clientLogin("returning@example.com", "ReturnPass123");
      const restoredRejected = await restoreClientSession();
      expect(restoredRejected?.approvalStatus).toBe("rejected");
    });
  });

  describe("Full Auth Lifecycle (Tests A-G)", () => {
    it("rejects invalid credentials with a clear error", async () => {
      await clientSignUp({
        email: "valid.client@example.com",
        password: "CorrectPassword123",
      });
      await clientSignOut();

      const badPassRes = await clientLogin("valid.client@example.com", "123");
      expect(badPassRes.success).toBe(false);
      expect(badPassRes.client).toBeNull();
      expect(badPassRes.error).toBeTruthy();
    });

    it("persists session across page refresh and allows accessing songs and saving selections", async () => {
      const signupRes = await clientSignUp({
        email: "lifecycle@example.com",
        password: "LifecyclePassword123",
      });
      expect(signupRes.success).toBe(true);
      await clientSignOut();

      const loginRes = await clientLogin("lifecycle@example.com", "LifecyclePassword123");
      expect(loginRes.success).toBe(true);

      // Simulate page refresh
      const restored = await restoreClientSession();
      expect(restored?.id).toBe(loginRes.client?.id);
      expect(restored?.email).toBe("lifecycle@example.com");

      // Verify songs & selections remain accessible
      const songs = await getAllSharedSongs();
      expect(songs.length).toBeGreaterThan(0);

      const firstSong = songs[0]!;
      const saveRes = await saveClientSelections(
        [{ songId: firstSong.id, eventGroup: "Sangeet", purpose: "Reels" }],
        restored!.id,
      );
      expect(saveRes.success).toBe(true);

      const saved = await getClientSelections(restored!.id);
      expect(saved.some((s) => s.songId === firstSong.id && s.purpose === "Reels")).toBe(true);
    });
  });
});
