import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  validateIndianMobile,
  isMobileNumberAvailable,
  signInWithMobileNumber,
  sanitizeMobileInput,
  linkCurrentAccountMobileNumber,
  type SignInWithMobileResult,
} from "./phoneAuth";

export {
  validateIndianMobile,
  isMobileNumberAvailable,
  signInWithMobileNumber,
  sanitizeMobileInput,
  linkCurrentAccountMobileNumber,
  type SignInWithMobileResult,
};

export type UserRole = "admin" | "team_member" | "client";
export type ApprovalStatus = "pending" | "approved" | "rejected";
export type AccessStatus = "checking" | "allowed" | "pending" | "rejected" | "signed-out";

export interface UserAccessResult {
  status: AccessStatus;
  role: UserRole | null;
  isAdmin: boolean;
  isApproved: boolean;
  displayName: string;
  email: string;
  errorMessage?: string;
}

export type WorkerCategory = "shoot_crew" | "studio_worker";

export const STUDIO_WORKER_ROLES = [
  "Photo Editor",
  "Video Editor",
  "Album Designer",
  "Other Studio Worker",
] as const;

export interface ProfileRecord {
  user_id: string;
  display_name: string;
  email: string | null;
  phone_number?: string | null;
  worker_category?: WorkerCategory;
  studio_role?: string | null;
  approval_status: ApprovalStatus;
  reviewed_at: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

const OWNER_EMAILS = ["saniyakausar089@gmail.com"];
const OWNER_PHONES = ["9948026203", "9876543210"];

export function isOwnerPhone(phone?: string | null): boolean {
  const digits = (phone ?? "").replace(/\D/g, "");
  const normalized = digits.length > 10 ? digits.slice(-10) : digits;
  return OWNER_PHONES.includes(normalized);
}

export function isOwnerEmail(email?: string | null): boolean {
  const normalized = (email ?? "").trim().toLowerCase();
  return OWNER_EMAILS.includes(normalized);
}

/**
 * Checks the authenticated user's access level and approval status.
 * Enforces admin vs approved team member vs pending vs rejected.
 */
export async function checkUserAccess(session: Session | null): Promise<UserAccessResult> {
  if (!session?.user) {
    return {
      status: "signed-out",
      role: null,
      isAdmin: false,
      isApproved: false,
      displayName: "",
      email: "",
    };
  }

  const user = session.user;
  const userEmail = (user.email ?? "").toLowerCase();

  // The primary owner account always has administrative owner access
  const userPhone = user.phone || user.user_metadata?.["phone"];
  const isOwner = isOwnerEmail(userEmail) || isOwnerPhone(userPhone);
  let isOwnerVerified = isOwner;

  try {
    const [rolesResult, profileResult] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
    ]);

    const roles = (rolesResult.data ?? []).map((r) => r.role as string);

    const hasAdminRole = roles.includes("admin") || isOwnerVerified;
    const hasTeamRole = roles.includes("team_member");

    if (isOwnerPhone(user.phone) || isOwnerPhone(user.user_metadata?.phone)) isOwnerVerified = true;
    const profile = profileResult.data as
      (ProfileRecord & { display_name?: string; approval_status?: ApprovalStatus }) | null;
    const displayName =
      profile?.display_name ||
      user.user_metadata?.["full_name"] ||
      user.user_metadata?.["display_name"] ||
      userEmail.split("@")[0] ||
      (hasAdminRole ? "Studio owner" : "Team member");

    // 1. Studio owner account always retains administrative access
    if (isOwnerVerified) {
      return {
        status: "allowed",
        role: "admin",
        isAdmin: true,
        isApproved: true,
        displayName: displayName || "Studio owner",
        email: userEmail,
      };
    }

    // 2. For all other users, check approval status BEFORE granting any role
    const rawStatus = (profile?.approval_status as ApprovalStatus) || "pending";

    // If profile is missing or marked rejected, strictly block access
    if (rawStatus === "rejected") {
      return {
        status: "rejected",
        role: null,
        isAdmin: false,
        isApproved: false,
        displayName,
        email: userEmail,
      };
    }

    // If profile is missing or marked pending, keep in pending state
    if (rawStatus === "pending" || !profile) {
      return {
        status: "pending",
        role: null,
        isAdmin: false,
        isApproved: false,
        displayName,
        email: userEmail,
      };
    }

    // 3. The user's approval_status is 'approved' - now evaluate role
    if (hasAdminRole) {
      return {
        status: "allowed",
        role: "admin",
        isAdmin: true,
        isApproved: true,
        displayName,
        email: userEmail,
      };
    }

    if (roles.includes("client")) {
      return {
        status: "allowed",
        role: "client",
        isAdmin: false,
        isApproved: true,
        displayName,
        email: userEmail,
      };
    }

    // Default approved role is team member
    return {
      status: "allowed",
      role: "team_member",
      isAdmin: false,
      isApproved: true,
      displayName,
      email: userEmail,
    };
  } catch (error) {
    // If table fetch failed, check if it's the owner account as a failsafe
    if (isOwnerVerified) {
      return {
        status: "allowed",
        role: "admin",
        isAdmin: true,
        isApproved: true,
        displayName: "Studio owner",
        email: userEmail,
      };
    }

    return {
      status: "pending",
      role: null,
      isAdmin: false,
      isApproved: false,
      displayName: userEmail.split("@")[0] || "Team applicant",
      email: userEmail,
      errorMessage: error instanceof Error ? error.message : "Failed to verify access level.",
    };
  }
}

export interface SignUpParams {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  mobileNumber?: string;
  workerCategory?: WorkerCategory;
  studioRole?: string;
}

export interface SignUpResult {
  success: boolean;
  requiresEmailConfirmation: boolean;
  user: User | null;
  message?: string;
  error?: string;
}

/**
 * Registers a new user with Supabase Auth.
 * Sanitizes input, strictly validates 10-digit mobile number, enforces password match and minimum length,
 * and handles duplicate registrations and mobile uniqueness.
 */
export async function signUpTeamMember({
  fullName,
  email,
  password,
  confirmPassword,
  mobileNumber,
  workerCategory = "studio_worker",
  studioRole,
}: SignUpParams): Promise<SignUpResult> {
  if (workerCategory === "shoot_crew") {
    return {
      success: false,
      requiresEmailConfirmation: false,
      user: null,
      error:
        "Online Event Crew members are managed directly by the Studio Admin and do not use login accounts. Only Offline Post-Production Team (Editors & Designers) can register for studio login.",
    };
  }
  const trimmedName = fullName.trim();
  const trimmedEmail = email.trim().toLowerCase();

  if (!trimmedName) {
    return {
      success: false,
      requiresEmailConfirmation: false,
      user: null,
      error: "Please enter your full name.",
    };
  }

  let normalizedPhone: string | undefined;
  if (mobileNumber !== undefined) {
    const phoneVal = validateIndianMobile(mobileNumber);
    if (!phoneVal.isValid) {
      return {
        success: false,
        requiresEmailConfirmation: false,
        user: null,
        error: phoneVal.error || "Enter a valid 10-digit mobile number",
      };
    }
    normalizedPhone = phoneVal.digits;

    // Check server uniqueness
    const available = await isMobileNumberAvailable(normalizedPhone);
    if (!available) {
      return {
        success: false,
        requiresEmailConfirmation: false,
        user: null,
        error: "An account with this mobile number already exists. Please sign in instead.",
      };
    }
  }

  if (!trimmedEmail || !trimmedEmail.includes("@")) {
    return {
      success: false,
      requiresEmailConfirmation: false,
      user: null,
      error: "Please enter a valid email address.",
    };
  }

  if (password.length < 6) {
    return {
      success: false,
      requiresEmailConfirmation: false,
      user: null,
      error: "Password must be at least 6 characters long.",
    };
  }

  if (password !== confirmPassword) {
    return {
      success: false,
      requiresEmailConfirmation: false,
      user: null,
      error: "Passwords do not match.",
    };
  }

  // Ensure public signup NEVER assigns admin role
  const { data, error } = await supabase.auth.signUp({
    email: trimmedEmail,
    password,
    options: {
      data: {
        full_name: trimmedName,
        display_name: trimmedName,
        worker_category: workerCategory,
        ...(workerCategory === "studio_worker" && studioRole ? { studio_role: studioRole } : {}),
        ...(normalizedPhone ? { phone: normalizedPhone, phone_number: normalizedPhone } : {}),
      },
    },
  });

  if (error) {
    const errorLower = error.message.toLowerCase();
    if (
      errorLower.includes("already registered") ||
      errorLower.includes("unique constraint") ||
      errorLower.includes("already in use")
    ) {
      return {
        success: false,
        requiresEmailConfirmation: false,
        user: null,
        error: "An account with this email address already exists. Please sign in instead.",
      };
    }
    return {
      success: false,
      requiresEmailConfirmation: false,
      user: null,
      error: error.message,
    };
  }

  // Detect duplicate registrations where Supabase returns obfuscated empty identities
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return {
      success: false,
      requiresEmailConfirmation: false,
      user: null,
      error: "An account with this email address already exists. Please sign in instead.",
    };
  }

  // Persist worker_category & studio_role on profiles if column exists (non-blocking)
  if (data.user) {
    try {
      await (supabase.from("profiles") as any)
        .update({
          worker_category: workerCategory,
          studio_role: workerCategory === "studio_worker" ? studioRole || "Photo Editor" : null,
        })
        .eq("user_id", data.user.id);
    } catch {
      // Ignore if migration hasn't been applied yet
    }
  }

  const requiresEmailConfirmation = !data.session && !!data.user;

  return {
    success: true,
    requiresEmailConfirmation,
    user: data.user,
    message: requiresEmailConfirmation
      ? "Account created! Please check your inbox to confirm your email. Once confirmed, your registration will be reviewed by the studio owner."
      : "Account created successfully! Your registration is awaiting owner approval.",
  };
}

/**
 * Approve a pending registration (Admin only).
 * Grants the user 'team_member' access and updates their approval status.
 */
export async function approveRegistration(
  userId: string,
  role: string = "team_member",
  options?: { workerCategory?: WorkerCategory; studioRole?: string | null },
): Promise<{ error: string | null }> {
  let approveError: string | null = null;
  // First attempt RPC if available
  try {
    const { error: rpcError } = await supabase.rpc("approve_user_registration", {
      p_user_id: userId,
      p_role: role,
    });

    if (!rpcError) {
      approveError = null;
    } else {
      approveError = rpcError.message;
    }
  } catch {
    approveError = "rpc_unavailable";
  }

  if (approveError !== null) {
    try {
      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          approval_status: "approved",
          reviewed_at: new Date().toISOString(),
        })
        .eq("user_id", userId);

      if (profileError) return { error: profileError.message };

      const { error: roleError } = await supabase
        .from("user_roles")
        .upsert({ user_id: userId, role: "team_member" }, { onConflict: "user_id,role" });

      if (roleError) return { error: roleError.message };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Failed to approve user." };
    }
  }

  // If this user registered as a studio_worker, safely ensure their studio_workers record exists (no duplicates)
  try {
    const { data: profileData } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    const profileAny = profileData as any;
    const category: WorkerCategory =
      options?.workerCategory ?? profileAny?.worker_category ?? "shoot_crew";
    if (category === "studio_worker") {
      const studioRole = options?.studioRole ?? profileAny?.studio_role ?? "Photo Editor";
      const { data: existingWorker } = await (supabase.from("studio_workers" as any) as any)
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      if (!existingWorker) {
        await (supabase.from("studio_workers" as any) as any).insert({
          user_id: userId,
          full_name: profileAny?.display_name || "Studio Worker",
          role: studioRole,
          email: profileAny?.email || null,
          phone: profileAny?.phone_number || null,
          status: "active",
        });
      }
    }
  } catch {
    // Non-blocking if studio_workers table is not migrated yet
  }

  return { error: null };
}

/**
 * Reject a registration (Admin only).
 */
export async function rejectRegistration(userId: string): Promise<{ error: string | null }> {
  try {
    const { error: rpcError } = await supabase.rpc("reject_user_registration", {
      p_user_id: userId,
    });

    if (!rpcError) return { error: null };
  } catch {
    // Fallback
  }

  try {
    const { error: profileError } = await supabase
      .from("profiles")
      .update({
        approval_status: "rejected",
        reviewed_at: new Date().toISOString(),
      })
      .eq("user_id", userId);

    if (profileError) return { error: profileError.message };

    // Remove any team_member role
    await supabase.from("user_roles").delete().eq("user_id", userId).eq("role", "team_member");

    return { error: null };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to reject registration." };
  }
}

/**
 * Update user display name in auth metadata and profiles table.
 */
export async function updateUserDisplayName(
  newName: string,
): Promise<{ success: boolean; error?: string }> {
  const trimmed = newName.trim();
  if (!trimmed) {
    return { success: false, error: "Name cannot be empty." };
  }

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: "Not authenticated." };
    }

    const { error: authError } = await supabase.auth.updateUser({
      data: { full_name: trimmed, display_name: trimmed },
    });
    if (authError) return { success: false, error: authError.message };

    // Update in profiles table
    await supabase.from("profiles").update({ display_name: trimmed }).eq("user_id", user.id);

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update profile name.",
    };
  }
}

/**
 * Update user email address with mandatory current password verification.
 */
export async function updateUserEmail({
  newEmail,
  currentPassword,
}: {
  newEmail: string;
  currentPassword: string;
}): Promise<{ success: boolean; error?: string; message?: string }> {
  const trimmedEmail = newEmail.trim().toLowerCase();
  if (!trimmedEmail || !trimmedEmail.includes("@")) {
    return { success: false, error: "Please enter a valid email address." };
  }
  if (!currentPassword) {
    return { success: false, error: "Please enter your current password to change your email." };
  }

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || !user.email) {
      return { success: false, error: "Not authenticated." };
    }

    if (user.email.toLowerCase() === trimmedEmail) {
      return { success: false, error: "New email must be different from current email." };
    }

    // Step 1: Verify current password
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });

    if (verifyError) {
      return {
        success: false,
        error: "Incorrect current password. Please re-enter your password to confirm.",
      };
    }

    // Step 2: Update email in Supabase Auth
    const { error: updateError } = await supabase.auth.updateUser({
      email: trimmedEmail,
    });

    if (updateError) {
      return { success: false, error: updateError.message };
    }

    // Step 3: Update email in public.profiles table
    await supabase
      .from("profiles")
      .update({ email: trimmedEmail })
      .eq("user_id", user.id);

    // Also update team_members table if existing
    await supabase
      .from("team_members")
      .update({ email: trimmedEmail })
      .eq("user_id", user.id);

    return {
      success: true,
      message:
        "Email update initiated! A confirmation link has been sent to your new email. Once confirmed, you can log in with your new email.",
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update email address.",
    };
  }
}

/**
 * Update password with mandatory current password verification.
 */
export async function updateUserPassword({
  currentPassword,
  newPassword,
  confirmNewPassword,
}: {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}): Promise<{ success: boolean; error?: string }> {
  if (!currentPassword) {
    return { success: false, error: "Please enter your current password." };
  }
  if (!newPassword || newPassword.length < 6) {
    return { success: false, error: "New password must be at least 6 characters long." };
  }
  if (newPassword !== confirmNewPassword) {
    return { success: false, error: "New passwords do not match." };
  }
  if (currentPassword === newPassword) {
    return { success: false, error: "New password must be different from current password." };
  }

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || !user.email) {
      return { success: false, error: "Not authenticated." };
    }

    // Step 1: Verify current password by signing in with it
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });

    if (verifyError) {
      return {
        success: false,
        error: "Incorrect current password. Please verify your current password.",
      };
    }

    // Step 2: Update password
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      return { success: false, error: updateError.message };
    }

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to change password.",
    };
  }
}

/**
 * ADMIN: Delete any user account (removes team member record, profile, assignments, and roles).
 */
export async function deleteUserAccount(
  userId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Delete shoot assignments
    await supabase.from("shoot_assignments").delete().eq("team_member_id", userId);

    // 2. Delete team_members entry if any
    await supabase.from("team_members").delete().eq("id", userId);
    await supabase.from("team_members").delete().eq("user_id", userId);

    // 3. Delete availability requests
    await supabase.from("availability_requests").delete().eq("user_id", userId);

    // 4. Delete user roles & profile
    await supabase.from("user_roles").delete().eq("user_id", userId);
    const { error: profileError } = await supabase.from("profiles").delete().eq("user_id", userId);

    if (profileError) {
      console.warn("Profile delete warning:", profileError.message);
    }

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to delete user account.",
    };
  }
}
