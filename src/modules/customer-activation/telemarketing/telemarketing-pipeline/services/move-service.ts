/**
 * Pipeline move service — server-only.
 *
 * Non-terminal moves update `stage_id` immediately and log a required comment +
 * optional proof file in `telemarketing_activity`.
 *
 * Terminal moves (`is_won = 1` or `is_lost = 1`) do NOT move `stage_id` or run
 * customer conversion directly — they require a proof file and create a pending
 * request in `telemarketing_terminal_verification`, locking the lead via
 * `pending_verification_id` until a verifier approves or rejects it.
 *
 * Leads already in a terminal stage or under verification are locked (409).
 */

import { dFetch } from "../utils/directus";
import { isTerminalStage, type LeadView, type Stage } from "../types/pipeline.schema";

const LEADS = "telemarketing_lead";
const ACTIVITIES = "telemarketing_activity";
const STAGES = "telemarketing_stage";
const VERIFICATIONS = "telemarketing_terminal_verification";

function phNow(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: "Asia/Manila" });
}

function readData<T>(body: unknown): T | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  if ("errors" in record) return null;
  return (record.data ?? null) as T | null;
}

export interface MoveOptions {
  comment: string;
  lostReason?: string | null;
  proofFileId?: string | null;
  userId?: number | null;
  agentId: number;
}

export interface MoveResult {
  lead: LeadView;
  conversion: null;
  status: "moved" | "pending_verification";
  verificationId: number | null;
}

/**
 * Move a lead to another stage, or submit a terminal verification request when
 * the target stage is terminal (`is_won` or `is_lost`).
 */
export async function moveStage(
  leadId: number,
  stageId: number,
  opts: MoveOptions,
): Promise<MoveResult> {
  const comment = (opts.comment ?? "").trim();
  if (!comment) {
    throw new Error("VALIDATION_FAILED: A comment is required for every stage move");
  }

  const currentLead = readData<LeadView>(await dFetch(`/items/${LEADS}/${leadId}`));
  if (!currentLead) {
    throw new Error("NOT_FOUND: Lead not found");
  }

  const [currentStage, targetStage] = await Promise.all([
    dFetch(`/items/${STAGES}/${currentLead.stage_id}`).then((b) => readData<Stage>(b)),
    dFetch(`/items/${STAGES}/${stageId}`).then((b) => readData<Stage>(b)),
  ]);

  if (!targetStage) {
    console.error("pipeline/moveStage: target stage not found", stageId);
    throw new Error("NOT_FOUND: Stage not found");
  }

  if (currentStage && isTerminalStage(currentStage)) {
    throw new Error("CONFLICT: This lead is in a terminal stage and is permanently locked");
  }

  if (currentLead.pending_verification_id != null) {
    throw new Error("CONFLICT: This lead is under verification and cannot be moved");
  }

  if (currentLead.stage_id === stageId) {
    throw new Error("VALIDATION_FAILED: Lead is already in this stage");
  }

  const lostReason = (opts.lostReason ?? "").trim();
  const proofFileId = opts.proofFileId?.trim() || null;
  const now = phNow();

  // Terminal targets go through verification instead of mutating stage_id directly.
  if (isTerminalStage(targetStage)) {
    if (!proofFileId) {
      throw new Error("VALIDATION_FAILED: Proof of transaction is required when moving to a terminal stage");
    }
    if (Number(targetStage.is_lost) === 1 && !lostReason) {
      throw new Error("VALIDATION_FAILED: A lost reason is required for a lost stage");
    }

    const verifBody = await dFetch(`/items/${VERIFICATIONS}`, {
      method: "POST",
      body: JSON.stringify({
        lead_id: leadId,
        from_stage_id: currentLead.stage_id,
        requested_stage_id: stageId,
        requested_by_agent: opts.agentId,
        requested_by_user: opts.userId ?? null,
        comment,
        lost_reason: lostReason || null,
        proof_file_id: proofFileId,
        verification_status: "pending",
        created_by: opts.userId ?? null,
        created_at: now,
        updated_by: opts.userId ?? null,
        updated_at: now,
      }),
    });
    const verification = readData<{ verification_id: number }>(verifBody);
    if (!verification?.verification_id) {
      console.error("pipeline/moveStage: could not create verification request", verifBody);
      throw new Error("INTERNAL_FAIL: Could not submit verification request");
    }

    const lockedBody = await dFetch(`/items/${LEADS}/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify({
        pending_verification_id: verification.verification_id,
        last_activity_at: now,
        updated_by: opts.userId ?? null,
        updated_at: now,
      }),
    });
    const lockedLead = readData<LeadView>(lockedBody);
    if (!lockedLead) {
      // Compensate so we do not leave an unlinked pending verification row behind.
      await dFetch(`/items/${VERIFICATIONS}/${verification.verification_id}`, { method: "DELETE" });
      console.error("pipeline/moveStage: could not lock lead for verification", lockedBody);
      throw new Error("INTERNAL_FAIL: Could not lock the lead for verification");
    }

    const noteText = `Submitted for verification → ${targetStage.stage_name}: ${comment}${
      lostReason ? ` (Lost reason: ${lostReason})` : ""
    }`;
    try {
      const activity = await dFetch(`/items/${ACTIVITIES}`, {
        method: "POST",
        body: JSON.stringify({
          lead_id: leadId,
          agent_id: opts.agentId,
          kind: "note",
          notes: noteText,
          from_stage_id: currentLead.stage_id,
          to_stage_id: stageId,
          proof_file_id: proofFileId,
          occurred_at: now,
          created_by: opts.userId ?? null,
          created_at: now,
          updated_by: opts.userId ?? null,
          updated_at: now,
        }),
      });
      if (!readData(activity)) {
        console.error("pipeline/moveStage: verification request activity rejected", activity);
      }
    } catch (error) {
      console.error("pipeline/moveStage: verification request activity failed", error);
    }

    return {
      lead: lockedLead,
      conversion: null,
      status: "pending_verification",
      verificationId: verification.verification_id,
    };
  }

  // Non-terminal stage move
  const body = await dFetch(`/items/${LEADS}/${leadId}`, {
    method: "PATCH",
    body: JSON.stringify({
      stage_id: stageId,
      last_activity_at: now,
      updated_by: opts.userId ?? null,
      updated_at: now,
    }),
  });
  const lead = readData<LeadView>(body);
  if (!lead) {
    console.error("pipeline/moveStage: could not move the lead", body);
    throw new Error("INTERNAL_FAIL: Could not move the lead");
  }

  const fromName = currentStage?.stage_name ?? `Stage ${currentLead.stage_id}`;
  const note = `Moved ${fromName} → ${targetStage.stage_name}: ${comment}`;
  try {
    const activity = await dFetch(`/items/${ACTIVITIES}`, {
      method: "POST",
      body: JSON.stringify({
        lead_id: leadId,
        agent_id: opts.agentId,
        kind: "note",
        notes: note,
        from_stage_id: currentLead.stage_id,
        to_stage_id: stageId,
        proof_file_id: proofFileId,
        occurred_at: now,
        created_by: opts.userId ?? null,
        created_at: now,
        updated_by: opts.userId ?? null,
        updated_at: now,
      }),
    });
    if (!readData(activity)) console.error("pipeline/moveStage: activity note rejected", activity);
  } catch (error) {
    console.error("pipeline/moveStage: activity note failed", error);
  }

  return { lead, conversion: null, status: "moved", verificationId: null };
}
