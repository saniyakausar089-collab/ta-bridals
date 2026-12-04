import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  History,
  Lock,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  canTransitionDeliverableStatus,
  DELIVERABLE_STATUSES,
  getDeliverablePriorityInfo,
  POST_PRODUCTION_ROLES,
  TEAM_MEMBER_ALLOWED_STATUSES,
  type DeliverableStatus,
  type PostProductionAssignment,
  type PostProductionDeliverable,
  type PriorityLevel,
  type Shoot,
  type TeamMember,
} from "@/lib/postProduction";

export function StatusBadge({ status }: { status: DeliverableStatus }) {
  const styles: Record<DeliverableStatus, string> = {
    Assigned: "border-[#30282e] bg-[#1b181d] text-[#b8adb2]",
    "In Progress": "border-[#d9b98c]/40 bg-[#d9b98c]/10 text-[#d9b98c]",
    "Submitted for Review": "border-sky-500/40 bg-sky-500/10 text-sky-300",
    Approved: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    Delivered: "border-emerald-400/50 bg-emerald-500/20 text-emerald-200",
    "Changes Requested": "border-amber-500/40 bg-amber-500/10 text-amber-300",
    "On Hold": "border-[#82767d]/40 bg-[#82767d]/10 text-[#b8adb2]",
    Blocked: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function PriorityBadge({
  level,
  isUrgent,
}: {
  level: PriorityLevel;
  isUrgent?: boolean;
}) {
  const styles: Record<PriorityLevel, string> = {
    Overdue: "border-rose-500/50 bg-rose-500/20 text-rose-200",
    "Due Soon": "border-amber-500/50 bg-amber-500/15 text-amber-200",
    "At Risk": "border-orange-500/40 bg-orange-500/15 text-orange-200",
    Blocked: "border-red-500/40 bg-red-500/10 text-red-300",
    Normal: "border-[#30282e] bg-[#1b181d] text-[#b8adb2]",
    Completed: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${styles[level]}`}
      >
        {level}
      </span>
      {isUrgent && (
        <span className="inline-flex items-center gap-0.5 rounded-full border border-[#c56c7d]/60 bg-[#762d40]/50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#e7a0ad]">
          <Flame className="size-3" />
          Urgent
        </span>
      )}
    </span>
  );
}

export function DaysRemainingLabel({
  daysRemaining,
  isDelivered,
}: {
  daysRemaining: number | null;
  isDelivered?: boolean;
}) {
  if (isDelivered) {
    return <span className="text-xs text-emerald-300">Delivered</span>;
  }
  if (daysRemaining === null) {
    return <span className="text-xs text-[#82767d]">No deadline</span>;
  }
  if (daysRemaining < 0) {
    return (
      <span className="text-xs font-medium text-rose-300">
        {Math.abs(daysRemaining)}d overdue
      </span>
    );
  }
  if (daysRemaining === 0) {
    return <span className="text-xs font-medium text-amber-300">Due today</span>;
  }
  if (daysRemaining <= 7) {
    return <span className="text-xs font-medium text-amber-200">{daysRemaining}d left</span>;
  }
  return <span className="text-xs text-[#b8adb2]">{daysRemaining}d left</span>;
}

export interface DeliverableDetailModalProps {
  open: boolean;
  deliverable: PostProductionDeliverable | null;
  shoot: Shoot | null;
  team: TeamMember[];
  assignments: PostProductionAssignment[];
  isAdmin: boolean;
  actorName: string;
  warningDays: number;
  onClose: () => void;
  onSaveDeliverable: (
    next: PostProductionDeliverable,
    nextAssignments?: { team_member_id: string; role: string }[],
  ) => Promise<void>;
}

export function DeliverableDetailModal({
  open,
  deliverable,
  shoot,
  team,
  assignments,
  isAdmin,
  actorName,
  warningDays,
  onClose,
  onSaveDeliverable,
}: DeliverableDetailModalProps) {
  const [status, setStatus] = useState<DeliverableStatus>("Assigned");
  const [progress, setProgress] = useState(0);
  const [ownerId, setOwnerId] = useState<string>("");
  const [startDate, setStartDate] = useState("");
  const [deadline, setDeadline] = useState("");
  const [deadlineLocked, setDeadlineLocked] = useState(false);
  const [isUrgent, setIsUrgent] = useState(false);
  const [deliveryLink, setDeliveryLink] = useState("");
  const [notes, setNotes] = useState("");
  const [revisionNote, setRevisionNote] = useState("");
  const [memberRows, setMemberRows] = useState<{ team_member_id: string; role: string }[]>([]);
  const [newMemberId, setNewMemberId] = useState("");
  const [newMemberRole, setNewMemberRole] = useState(POST_PRODUCTION_ROLES[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!deliverable) return;
    setStatus(deliverable.status);
    setProgress(deliverable.progress);
    setOwnerId(deliverable.owner_member_id || "");
    setStartDate(deliverable.start_date || "");
    setDeadline(deliverable.deadline || "");
    setDeadlineLocked(deliverable.deadline_locked);
    setIsUrgent(deliverable.is_urgent);
    setDeliveryLink(deliverable.delivery_link || "");
    setNotes(deliverable.notes || "");
    setRevisionNote("");
    setError("");
    const active = assignments
      .filter((a) => a.deliverable_id === deliverable.id && a.is_active)
      .map((a) => ({ team_member_id: a.team_member_id, role: a.role }));
    setMemberRows(active);
  }, [deliverable, assignments]);

  if (!open || !deliverable || !shoot) return null;

  const allowedStatuses = isAdmin ? DELIVERABLE_STATUSES : TEAM_MEMBER_ALLOWED_STATUSES;
  const priorityInfo = getDeliverablePriorityInfo(
    { status, deadline: deadline || deliverable.deadline, progress },
    warningDays,
  );

  function addMember() {
    if (!newMemberId) return;
    if (memberRows.some((m) => m.team_member_id === newMemberId)) {
      setError("This team member is already assigned to this deliverable.");
      return;
    }
    setMemberRows((prev) => [...prev, { team_member_id: newMemberId, role: newMemberRole }]);
    if (!ownerId) setOwnerId(newMemberId);
    setNewMemberId("");
    setError("");
  }

  function removeMember(memberId: string) {
    setMemberRows((prev) => prev.filter((m) => m.team_member_id !== memberId));
    if (ownerId === memberId) setOwnerId("");
  }

  async function handleSave(overrideStatus?: DeliverableStatus) {
    if (!deliverable) return;
    const targetStatus = overrideStatus ?? status;
    if (!canTransitionDeliverableStatus({ isAdmin, nextStatus: targetStatus })) {
      setError("Only authorized managers or reviewers can approve or deliver work.");
      return;
    }
    if (targetStatus === "Changes Requested" && !revisionNote.trim()) {
      setError("Please add a feedback note explaining the requested changes.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const nowIso = new Date().toISOString();
      const history = [...(deliverable.revision_history || [])];

      if (targetStatus !== deliverable.status || revisionNote.trim()) {
        history.unshift({
          id: `rev_${Date.now()}`,
          timestamp: nowIso,
          actor_name: actorName || (isAdmin ? "Studio Manager" : "Team Member"),
          actor_role: isAdmin ? "admin" : "team_member",
          action:
            targetStatus !== deliverable.status
              ? `Status changed to ${targetStatus}`
              : "Updated notes / progress",
          from_status: deliverable.status,
          to_status: targetStatus,
          note: revisionNote.trim() || undefined,
        });
      }

      const nextProgress =
        targetStatus === "Delivered"
          ? 100
          : targetStatus === "Submitted for Review" && progress < 80
            ? 90
            : progress;

      const nextDeliverable: PostProductionDeliverable = {
        ...deliverable,
        status: targetStatus,
        progress: nextProgress,
        owner_member_id: ownerId || null,
        start_date: startDate || null,
        deadline: deadline || null,
        deadline_locked: deadlineLocked,
        is_urgent: isUrgent,
        delivery_link: deliveryLink.trim() || null,
        notes: notes.trim() || null,
        submitted_at:
          targetStatus === "Submitted for Review" ? nowIso : deliverable.submitted_at,
        approved_at: targetStatus === "Approved" ? nowIso : deliverable.approved_at,
        delivered_at: targetStatus === "Delivered" ? nowIso : deliverable.delivered_at,
        revision_history: history,
      };

      await onSaveDeliverable(nextDeliverable, isAdmin ? memberRows : undefined);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save deliverable.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Manage deliverable ${deliverable.title}`}
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#30282e] bg-[#151317] p-6 text-[#f7f0ee] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#30282e] pb-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d9b98c]">
              {shoot.couple_name} · {shoot.event_type} ({shoot.event_date})
            </p>
            <h2 className="mt-1 font-serif text-2xl font-normal text-[#f7f0ee]">
              {deliverable.title}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={status} />
              <PriorityBadge level={priorityInfo.level} isUrgent={isUrgent} />
              <DaysRemainingLabel
                daysRemaining={priorityInfo.daysRemaining}
                isDelivered={status === "Delivered"}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#b8adb2] hover:bg-[#242026] hover:text-[#f7f0ee]"
            aria-label="Close modal"
          >
            <X className="size-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-5 space-y-5">
          {/* Status & Progress */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                Workflow Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as DeliverableStatus)}
                className="w-full rounded-lg border border-[#30282e] bg-[#0b0a0c] px-3 py-2 text-sm text-[#f7f0ee] focus:border-[#c56c7d] focus:outline-none"
              >
                {allowedStatuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                {!allowedStatuses.includes(status) && (
                  <option value={status}>{status}</option>
                )}
              </select>
              {!isAdmin && (
                <p className="mt-1 text-[11px] text-[#82767d]">
                  Manager approval is required to mark Approved or Delivered.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#b8adb2]">
                <span>Completion Progress</span>
                <span className="font-semibold text-[#e7a0ad]">{progress}%</span>
              </label>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={progress}
                onChange={(e) => setProgress(Number(e.target.value))}
                className="mt-2 w-full accent-[#c56c7d]"
              />
            </div>
          </div>

          {/* Dates & Deadline */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                Start Date
              </label>
              <Input
                type="date"
                value={startDate}
                disabled={!isAdmin}
                onChange={(e) => setStartDate(e.target.value)}
                className="border-[#30282e] bg-[#0b0a0c] text-[#f7f0ee]"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#b8adb2]">
                <span>Delivery Deadline</span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setDeadlineLocked((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] ${
                      deadlineLocked
                        ? "bg-[#762d40]/60 text-[#e7a0ad]"
                        : "bg-[#1b181d] text-[#82767d]"
                    }`}
                  >
                    <Lock className="size-3" />
                    {deadlineLocked ? "Locked" : "Auto-sync"}
                  </button>
                )}
              </label>
              <Input
                type="date"
                value={deadline}
                disabled={!isAdmin}
                onChange={(e) => {
                  setDeadline(e.target.value);
                  setDeadlineLocked(true);
                }}
                className="border-[#30282e] bg-[#0b0a0c] text-[#f7f0ee]"
              />
            </div>
          </div>

          {/* Delivery Link & Urgent */}
          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                Google Drive / Delivery File Link
              </label>
              <div className="flex gap-2">
                <Input
                  type="url"
                  placeholder="https://drive.google.com/..."
                  value={deliveryLink}
                  onChange={(e) => setDeliveryLink(e.target.value)}
                  className="border-[#30282e] bg-[#0b0a0c] text-[#f7f0ee]"
                />
                {deliveryLink && (
                  <a
                    href={deliveryLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#30282e] bg-[#1b181d] px-3 text-xs text-[#e7a0ad] hover:bg-[#242026]"
                  >
                    <ExternalLink className="size-3.5" />
                    Open
                  </a>
                )}
              </div>
              <p className="mt-1 text-[11px] text-[#82767d]">
                Uploading a link does not auto-complete the task — submit for manager review & approval.
              </p>
            </div>

            {isAdmin && (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#30282e] bg-[#1b181d] px-3 py-2 text-xs text-[#f7f0ee]">
                <input
                  type="checkbox"
                  checked={isUrgent}
                  onChange={(e) => setIsUrgent(e.target.checked)}
                  className="accent-[#c56c7d]"
                />
                <Flame className="size-4 text-[#e7a0ad]" />
                <span>Mark as Urgent Priority (retains automatic deadline ordering)</span>
              </label>
            )}
          </div>

          {/* Team Assignments (Admin) */}
          {isAdmin && (
            <div className="rounded-xl border border-[#30282e] bg-[#100d10] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#d9b98c]">
                  <Users className="size-3.5" />
                  Assigned Team & Responsible Owner
                </span>
              </div>

              <div className="mb-3">
                <label className="mb-1 block text-[11px] text-[#82767d]">
                  Responsible Owner
                </label>
                <select
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  className="w-full rounded-lg border border-[#30282e] bg-[#0b0a0c] px-3 py-2 text-xs text-[#f7f0ee]"
                >
                  <option value="">Unassigned</option>
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>

              {memberRows.length > 0 && (
                <div className="mb-3 space-y-2">
                  {memberRows.map((row) => {
                    const member = team.find((m) => m.id === row.team_member_id);
                    return (
                      <div
                        key={row.team_member_id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#30282e] bg-[#151317] px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-[#f7f0ee]">
                            {member?.full_name || "Unknown member"}
                          </span>
                          {ownerId === row.team_member_id && (
                            <span className="ml-2 rounded bg-[#762d40]/60 px-1.5 py-0.5 text-[10px] text-[#e7a0ad]">
                              Owner
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={row.role}
                            onChange={(e) =>
                              setMemberRows((prev) =>
                                prev.map((m) =>
                                  m.team_member_id === row.team_member_id
                                    ? { ...m, role: e.target.value }
                                    : m,
                                ),
                              )
                            }
                            className="rounded border border-[#30282e] bg-[#0b0a0c] px-2 py-1 text-[11px] text-[#b8adb2]"
                          >
                            {POST_PRODUCTION_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => removeMember(row.team_member_id)}
                            className="text-[#82767d] hover:text-rose-400"
                            aria-label="Remove member"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <select
                  value={newMemberId}
                  onChange={(e) => setNewMemberId(e.target.value)}
                  className="min-w-[160px] flex-1 rounded-lg border border-[#30282e] bg-[#0b0a0c] px-2.5 py-1.5 text-xs text-[#f7f0ee]"
                >
                  <option value="">Select team member...</option>
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.role})
                    </option>
                  ))}
                </select>
                <select
                  value={newMemberRole}
                  onChange={(e) => setNewMemberRole(e.target.value)}
                  className="rounded-lg border border-[#30282e] bg-[#0b0a0c] px-2.5 py-1.5 text-xs text-[#f7f0ee]"
                >
                  {POST_PRODUCTION_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addMember}
                  className="border-[#30282e] bg-[#1b181d] text-xs text-[#e7a0ad]"
                >
                  <UserPlus className="mr-1 size-3.5" />
                  Assign
                </Button>
              </div>
            </div>
          )}

          {/* Notes & Revision Feedback */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                Production Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Editing brief, music preference, aspect ratio..."
                className="w-full rounded-lg border border-[#30282e] bg-[#0b0a0c] px-3 py-2 text-xs text-[#f7f0ee] focus:border-[#c56c7d] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b8adb2]">
                Revision / Review Note (logged in history)
              </label>
              <textarea
                rows={3}
                value={revisionNote}
                onChange={(e) => setRevisionNote(e.target.value)}
                placeholder="Optional note for submission or requested changes..."
                className="w-full rounded-lg border border-[#30282e] bg-[#0b0a0c] px-3 py-2 text-xs text-[#f7f0ee] focus:border-[#c56c7d] focus:outline-none"
              />
            </div>
          </div>

          {/* Revision History */}
          {deliverable.revision_history && deliverable.revision_history.length > 0 && (
            <div className="rounded-xl border border-[#30282e] bg-[#100d10] p-4">
              <p className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#d9b98c]">
                <History className="size-3.5" />
                Revision History ({deliverable.revision_history.length})
              </p>
              <div className="max-h-36 space-y-2 overflow-y-auto pr-1">
                {deliverable.revision_history.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-[#30282e]/60 bg-[#151317] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#f7f0ee]">{entry.action}</span>
                      <span className="text-[10px] text-[#82767d]">
                        {entry.actor_name} · {entry.timestamp.slice(0, 10)}
                      </span>
                    </div>
                    {entry.note && <p className="mt-1 text-[#b8adb2]">{entry.note}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#30282e] pt-4">
          <div className="flex flex-wrap gap-2">
            {!isAdmin && status !== "Submitted for Review" && status !== "Approved" && status !== "Delivered" && (
              <Button
                type="button"
                disabled={saving}
                onClick={() => handleSave("Submitted for Review")}
                className="bg-sky-600 text-white hover:bg-sky-500"
              >
                <Send className="mr-1.5 size-3.5" />
                Submit for Review
              </Button>
            )}
            {isAdmin && status === "Submitted for Review" && (
              <>
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave("Approved")}
                  className="bg-emerald-600 text-white hover:bg-emerald-500"
                >
                  <ShieldCheck className="mr-1.5 size-3.5" />
                  Approve
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => handleSave("Changes Requested")}
                  className="border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                >
                  <AlertTriangle className="mr-1.5 size-3.5" />
                  Request Changes
                </Button>
              </>
            )}
            {isAdmin && status === "Approved" && (
              <Button
                type="button"
                disabled={saving}
                onClick={() => handleSave("Delivered")}
                className="bg-emerald-600 text-white hover:bg-emerald-500"
              >
                <CheckCircle2 className="mr-1.5 size-3.5" />
                Mark Delivered
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-[#30282e] bg-[#1b181d] text-[#b8adb2]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => handleSave()}
              className="bg-[#c56c7d] text-[#0b0a0c] hover:bg-[#e7a0ad]"
            >
              <Check className="mr-1.5 size-3.5" />
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
