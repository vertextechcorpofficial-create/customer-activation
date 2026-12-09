/**
 * Server-only verification service for `telemarketing_verification`.
 * Lists terminal verification requests and executes Approve / Reject decisions.
 */

import { dFetch } from "../utils/directus";
import { phtStamp } from "../utils/pht";
import { convertLeadToCustomer, type ConversionResult } from "./conversion-service";
import type {
  VerificationDecisionInput,
  VerificationItem,
  VerificationListResult,
  VerificationRow,
  VerificationStatus,
} from "../types/verification.schema";

const VERIFICATIONS = "telemarketing_terminal_verification";
const LEADS = "telemarketing_lead";
const STAGES = "telemarketing_stage";
const AGENTS = "telemarketing_agent";
const ACTIVITIES = "telemarketing_activity";

export class VerificationServiceError extends Error {
  readonly status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = "VerificationServiceError";
    this.status = status;
  }
}

function readData<T>(body: unknown): T | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  if ("errors" in record) return null;
  return (record.data ?? null) as T | null;
}

function readList<T>(body: unknown): T[] {
  const data = readData<T[]>(body);
  return Array.isArray(data) ? data : [];
}

interface LeadBrief {
  lead_id: number;
  lead_code: string;
  company_name: string;
  contact_name: string | null;
  mobile: string | null;
  email: string | null;
  stage_id: number;
  pending_verification_id: number | null;
  converted_customer_id: number | null;
  lost_reason: string | null;
}

interface StageBrief {
  stage_id: number;
  stage_name: string;
  is_won: boolean | 0 | 1;
  is_lost: boolean | 0 | 1;
}

interface AgentBrief {
  agent_id: number;
  display_name: string;
}

interface FileMeta {
  id: string;
  filename_download?: string | null;
  type?: string | null;
}

/**
 * List terminal verification requests with status filter, search, and pagination.
 */
export async function listVerifications(args: {
  status?: VerificationStatus | "all";
  search?: string;
  page?: number;
  limit?: number;
}): Promise<VerificationListResult> {
  const page = Math.max(1, args.page ?? 1);
  const limit = Math.min(100, Math.max(1, args.limit ?? 10));
  const status = args.status ?? "pending";
  const search = (args.search ?? "").trim().toLowerCase();

  const allRows = readList<VerificationRow>(
    await dFetch(`/items/${VERIFICATIONS}?sort=-created_at&limit=-1`),
  );

  const pendingCount = allRows.filter((r) => r.verification_status === "pending").length;
  const statusFiltered =
    status === "all" ? allRows : allRows.filter((r) => r.verification_status === status);

  if (statusFiltered.length === 0) {
    return { items: [], meta: { total: 0, page, limit, pendingCount } };
  }

  const leadIds = [...new Set(statusFiltered.map((r) => r.lead_id))];
  const stageIds = [
    ...new Set(statusFiltered.flatMap((r) => [r.from_stage_id, r.requested_stage_id])),
  ];
  const agentIds = [...new Set(statusFiltered.map((r) => r.requested_by_agent))];

  const [leads, stages, agents] = await Promise.all([
    dFetch(
      `/items/${LEADS}?filter=${encodeURIComponent(JSON.stringify({ lead_id: { _in: leadIds } }))}&limit=-1&fields=lead_id,lead_code,company_name,contact_name,mobile,email,stage_id,pending_verification_id,converted_customer_id,lost_reason`,
    ).then((b) => readList<LeadBrief>(b)),
    dFetch(
      `/items/${STAGES}?filter=${encodeURIComponent(JSON.stringify({ stage_id: { _in: stageIds } }))}&limit=-1&fields=stage_id,stage_name,is_won,is_lost`,
    ).then((b) => readList<StageBrief>(b)),
    dFetch(
      `/items/${AGENTS}?filter=${encodeURIComponent(JSON.stringify({ agent_id: { _in: agentIds } }))}&limit=-1&fields=agent_id,display_name`,
    ).then((b) => readList<AgentBrief>(b)),
  ]);

  const leadMap = new Map(leads.map((l) => [l.lead_id, l]));
  const stageMap = new Map(stages.map((s) => [s.stage_id, s]));
  const agentMap = new Map(agents.map((a) => [a.agent_id, a.display_name]));

  let enriched: VerificationItem[] = statusFiltered.map((row) => {
    const lead = leadMap.get(row.lead_id);
    const fromStage = stageMap.get(row.from_stage_id);
    const reqStage = stageMap.get(row.requested_stage_id);
    return {
      ...row,
      lead_code: lead?.lead_code ?? `LEAD-${row.lead_id}`,
      company_name: lead?.company_name ?? "Unknown lead",
      contact_name: lead?.contact_name ?? null,
      mobile: lead?.mobile ?? null,
      email: lead?.email ?? null,
      from_stage_name: fromStage?.stage_name ?? `Stage ${row.from_stage_id}`,
      requested_stage_name: reqStage?.stage_name ?? `Stage ${row.requested_stage_id}`,
      requested_is_won: Number(reqStage?.is_won ?? 0) === 1,
      requested_is_lost: Number(reqStage?.is_lost ?? 0) === 1,
      agent_name: agentMap.get(row.requested_by_agent) ?? `Agent ${row.requested_by_agent}`,
      proof_filename: null,
      proof_mime: null,
    };
  });

  if (search) {
    enriched = enriched.filter(
      (item) =>
        item.lead_code.toLowerCase().includes(search) ||
        item.company_name.toLowerCase().includes(search) ||
        item.agent_name.toLowerCase().includes(search) ||
        item.requested_stage_name.toLowerCase().includes(search) ||
        item.comment.toLowerCase().includes(search),
    );
  }

  const total = enriched.length;
  const start = (page - 1) * limit;
  const pageItems = enriched.slice(start, start + limit);

  // Enrich file metadata only for the current page; missing files never fail the list.
  const fileIds = [...new Set(pageItems.map((i) => i.proof_file_id).filter(Boolean))];
  const fileEntries = await Promise.all(
    fileIds.map(async (id): Promise<[string, FileMeta | null]> => {
      const meta = await dFetch(`/files/${encodeURIComponent(id)}?fields=id,filename_download,type`)
        .then((b) => readData<FileMeta>(b))
        .catch(() => null);
      return [id, meta];
    }),
  );
  const fileMap = new Map(fileEntries);

  const items = pageItems.map((item) => {
    const meta = fileMap.get(item.proof_file_id);
    return {
      ...item,
      proof_filename: meta?.filename_download ?? null,
      proof_mime: meta?.type ?? null,
    };
  });

  return {
    items,
    meta: { total, page, limit, pendingCount },
  };
}

/**
 * Approve or reject a pending terminal verification request.
 * Approve moves the lead to the terminal stage (permanently locking it) and runs
 * customer conversion when `is_won = 1`. Reject unlocks the lead in its origin stage.
 */
export async function reviewVerification(
  verificationId: number,
  decision: VerificationDecisionInput,
  reviewerUserId: number | null,
): Promise<{
  verification: VerificationRow;
  conversion: ConversionResult | { error: string } | null;
}> {
  const verif = readData<VerificationRow>(await dFetch(`/items/${VERIFICATIONS}/${verificationId}`));
  if (!verif) {
    throw new VerificationServiceError("Verification request not found", 404);
  }
  if (verif.verification_status !== "pending") {
    throw new VerificationServiceError(
      `This request has already been ${verif.verification_status}`,
      409,
    );
  }

  const [lead, requestedStage] = await Promise.all([
    dFetch(`/items/${LEADS}/${verif.lead_id}`).then((b) => readData<LeadBrief>(b)),
    dFetch(`/items/${STAGES}/${verif.requested_stage_id}`).then((b) => readData<StageBrief>(b)),
  ]);
  if (!lead) throw new VerificationServiceError("Lead not found", 404);
  if (!requestedStage) throw new VerificationServiceError("Target stage not found", 404);

  const now = phtStamp();
  const reviewNotes = decision.review_notes?.trim() || null;

  if (decision.action === "reject") {
    if (!reviewNotes) {
      throw new VerificationServiceError("Rejection reason is required", 400);
    }

    const updatedVerif = readData<VerificationRow>(
      await dFetch(`/items/${VERIFICATIONS}/${verificationId}`, {
        method: "PATCH",
        body: JSON.stringify({
          verification_status: "rejected",
          reviewed_by_user: reviewerUserId,
          reviewed_at: now,
          review_notes: reviewNotes,
          updated_by: reviewerUserId,
          updated_at: now,
        }),
      }),
    );
    if (!updatedVerif) {
      throw new VerificationServiceError("Could not update verification status", 500);
    }

    // Unlock the lead in its original stage.
    await dFetch(`/items/${LEADS}/${lead.lead_id}`, {
      method: "PATCH",
      body: JSON.stringify({
        pending_verification_id: null,
        last_activity_at: now,
        updated_by: reviewerUserId,
        updated_at: now,
      }),
    });

    await dFetch(`/items/${ACTIVITIES}`, {
      method: "POST",
      body: JSON.stringify({
        lead_id: lead.lead_id,
        agent_id: verif.requested_by_agent,
        kind: "note",
        notes: `Verification rejected for ${requestedStage.stage_name}: ${reviewNotes}`,
        from_stage_id: verif.from_stage_id,
        to_stage_id: verif.requested_stage_id,
        proof_file_id: verif.proof_file_id,
        occurred_at: now,
        created_by: reviewerUserId,
        created_at: now,
        updated_by: reviewerUserId,
        updated_at: now,
      }),
    }).catch((err) => console.error("[telemarketing_verification] reject activity failed:", err));

    return { verification: updatedVerif, conversion: null };
  }

  // Approve: transition lead into the terminal stage and clear pending lock.
  const updatedLead = readData<LeadBrief>(
    await dFetch(`/items/${LEADS}/${lead.lead_id}`, {
      method: "PATCH",
      body: JSON.stringify({
        stage_id: verif.requested_stage_id,
        pending_verification_id: null,
        lost_reason: verif.lost_reason || lead.lost_reason || null,
        last_activity_at: now,
        updated_by: reviewerUserId,
        updated_at: now,
      }),
    }),
  );
  if (!updatedLead) {
    throw new VerificationServiceError("Could not finalize lead terminal stage", 500);
  }

  const updatedVerif = readData<VerificationRow>(
    await dFetch(`/items/${VERIFICATIONS}/${verificationId}`, {
      method: "PATCH",
      body: JSON.stringify({
        verification_status: "approved",
        reviewed_by_user: reviewerUserId,
        reviewed_at: now,
        review_notes: reviewNotes,
        updated_by: reviewerUserId,
        updated_at: now,
      }),
    }),
  );
  if (!updatedVerif) {
    throw new VerificationServiceError("Lead moved, but verification record failed to update", 500);
  }

  let conversion: ConversionResult | { error: string } | null = null;
  if (Number(requestedStage.is_won) === 1 && !lead.converted_customer_id) {
    try {
      conversion = await convertLeadToCustomer(lead, reviewerUserId);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Conversion failed";
      console.error("[telemarketing_verification] conversion failed:", msg);
      conversion = { error: msg };
    }
  }

  const convertedNote =
    conversion && !("error" in conversion)
      ? ` — converted to customer ${conversion.customerCode}`
      : "";
  const extraNotes = reviewNotes ? ` (${reviewNotes})` : "";

  await dFetch(`/items/${ACTIVITIES}`, {
    method: "POST",
    body: JSON.stringify({
      lead_id: lead.lead_id,
      agent_id: verif.requested_by_agent,
      kind: "note",
      notes: `Verified & finalized as ${requestedStage.stage_name}${extraNotes}${convertedNote}`,
      from_stage_id: verif.from_stage_id,
      to_stage_id: verif.requested_stage_id,
      proof_file_id: verif.proof_file_id,
      occurred_at: now,
      created_by: reviewerUserId,
      created_at: now,
      updated_by: reviewerUserId,
      updated_at: now,
    }),
  }).catch((err) => console.error("[telemarketing_verification] approve activity failed:", err));

  return { verification: updatedVerif, conversion };
}
