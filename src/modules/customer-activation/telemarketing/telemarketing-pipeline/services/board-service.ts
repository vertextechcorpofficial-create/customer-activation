"use server";

/**
 * Pipeline board service — server-only (Server Action, called from `use-board`).
 * Per-stage lead windows with server-side search, product, claim-scope, and
 * 3-month cold/inactive lead filtering.
 */

import { cookies } from "next/headers";
import { COOKIE_NAME } from "@/lib/auth-utils";
import { dFetch } from "../utils/directus";
import { resolveAgentId } from "./claim-service";
import type { LeadAgent, LeadTagView, LeadView, Stage } from "../types/pipeline.schema";

const STAGE_CAP = 100;

export type BoardClaimScope = "all" | "mine" | "unclaimed";

export interface BoardFilters {
  perStageLimit?: number;
  search?: string;
  productId?: number;
  tagId?: number;
  claimScope?: BoardClaimScope;
  includeCold?: boolean;
}

export interface BoardLead extends LeadView {
  claimant_count: number;
  pending_target_stage_name?: string | null;
  is_cold: boolean;
  tags: LeadTagView[];
}

export interface BoardColumn {
  stage_id: number;
  leads: BoardLead[];
  total: number;
}

/** Explicit PHT timestamp 3 calendar months ago (`YYYY-MM-DD HH:mm:ss`). */
function coldCutoffPht(): string {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - 3);
  return cutoff.toLocaleString("sv-SE", { timeZone: "Asia/Manila" });
}

function isLeadCold(lead: Pick<LeadView, "last_activity_at" | "updated_at" | "created_at">, cutoff: string): boolean {
  const lastMoved = lead.last_activity_at || lead.updated_at || lead.created_at;
  if (!lastMoved) return false;
  return lastMoved < cutoff;
}

/** Unwrap a Directus body, turning its `errors` array into a thrown Error. */
function checked<T>(body: unknown, action: string): T {
  if (body === null) throw new Error(`Failed to ${action}`);
  if (typeof body === "object" && "errors" in body) {
    const errors = (body as { errors?: Array<{ message?: string }> }).errors;
    throw new Error(errors?.[0]?.message ?? `Failed to ${action}`);
  }
  return body as T;
}

/**
 * One lead window per active stage, newest first, honoring toolbar filters.
 */
export async function listBoardLeads({
  perStageLimit = 50,
  search,
  productId,
  tagId,
  claimScope = "all",
  includeCold = false,
}: BoardFilters = {}): Promise<BoardColumn[]> {
  const limit = Math.min(100, Math.max(1, perStageLimit));
  const stageFilter = encodeURIComponent(JSON.stringify({ is_active: { _eq: 1 } }));
  const stages = checked<{ data: Stage[] }>(
    await dFetch(`/items/telemarketing_stage?filter=${stageFilter}&sort=stage_order&limit=${STAGE_CAP}&fields=stage_id,stage_name`),
    "load stages",
  ).data;
  if (!stages || stages.length === 0) return [];
  const stageNameById = new Map(stages.map((s) => [s.stage_id, s.stage_name]));

  // Resolve claim-scope lead ID constraints once across all columns.
  let myClaimedIds: number[] | null = null;
  let allClaimedIds: number[] | null = null;
  if (claimScope === "mine") {
    const token = (await cookies()).get(COOKIE_NAME)?.value;
    const agentId = token ? await resolveAgentId(token) : null;
    if (agentId === null) {
      return stages.map((stage) => ({ stage_id: stage.stage_id, leads: [], total: 0 }));
    }
    const claimFilter = encodeURIComponent(
      JSON.stringify({ agent_id: { _eq: agentId }, released_at: { _null: true } }),
    );
    const rows = checked<{ data: Array<{ lead_id: number }> }>(
      await dFetch(`/items/telemarketing_lead_agent?filter=${claimFilter}&limit=-1&fields=lead_id`),
      "load agent claims",
    ).data;
    myClaimedIds = [...new Set((rows ?? []).map((r) => r.lead_id))];
    if (myClaimedIds.length === 0) {
      return stages.map((stage) => ({ stage_id: stage.stage_id, leads: [], total: 0 }));
    }
  } else if (claimScope === "unclaimed") {
    const claimFilter = encodeURIComponent(JSON.stringify({ released_at: { _null: true } }));
    const rows = checked<{ data: Array<{ lead_id: number }> }>(
      await dFetch(`/items/telemarketing_lead_agent?filter=${claimFilter}&limit=-1&fields=lead_id`),
      "load active claims",
    ).data;
    allClaimedIds = [...new Set((rows ?? []).map((r) => r.lead_id))];
  }

  // Resolve tag-filter lead ID constraint once across all columns.
  let taggedLeadIds: number[] | null = null;
  if (tagId !== undefined && Number.isInteger(tagId)) {
    const tagLinkFilter = encodeURIComponent(JSON.stringify({ tag_id: { _eq: tagId } }));
    const tagRows = checked<{ data: Array<{ lead_id: number }> }>(
      await dFetch(`/items/telemarketing_lead_tag?filter=${tagLinkFilter}&limit=-1&fields=lead_id`),
      "load tagged leads",
    ).data;
    taggedLeadIds = [...new Set((tagRows ?? []).map((r) => r.lead_id))];
    if (taggedLeadIds.length === 0) {
      return stages.map((stage) => ({ stage_id: stage.stage_id, leads: [], total: 0 }));
    }
  }

  const cutoff = coldCutoffPht();
  const trimmedSearch = search?.trim();

  const pages = await Promise.all(
    stages.map(async (stage): Promise<{ stage_id: number; leads: LeadView[]; total: number }> => {
      const clauses: Record<string, unknown>[] = [{ stage_id: { _eq: stage.stage_id } }];
      if (productId !== undefined && Number.isInteger(productId)) {
        clauses.push({ product_id: { _eq: productId } });
      }
      if (trimmedSearch) {
        clauses.push({
          _or: [
            { company_name: { _icontains: trimmedSearch } },
            { lead_code: { _icontains: trimmedSearch } },
            { contact_name: { _icontains: trimmedSearch } },
            { mobile: { _icontains: trimmedSearch } },
          ],
        });
      }
      if (!includeCold) {
        clauses.push({
          _or: [
            { last_activity_at: { _gte: cutoff } },
            { _and: [{ last_activity_at: { _null: true } }, { updated_at: { _gte: cutoff } }] },
          ],
        });
      }
      if (myClaimedIds !== null) {
        clauses.push({ lead_id: { _in: myClaimedIds } });
      } else if (allClaimedIds !== null && allClaimedIds.length > 0) {
        clauses.push({ lead_id: { _nin: allClaimedIds } });
      }
      if (taggedLeadIds !== null) {
        clauses.push({ lead_id: { _in: taggedLeadIds } });
      }

      const filterObj = clauses.length === 1 ? clauses[0] : { _and: clauses };
      const filter = encodeURIComponent(JSON.stringify(filterObj));
      const body = checked<{ data: LeadView[]; meta?: { filter_count?: number } }>(
        await dFetch(
          `/items/telemarketing_lead?filter=${filter}&sort=-updated_at&limit=${limit}&meta=filter_count`,
        ),
        "load board leads",
      );
      const leads = body.data ?? [];
      return { stage_id: stage.stage_id, leads, total: body.meta?.filter_count ?? leads.length };
    }),
  );

  const leadIds = [...new Set(pages.flatMap((page) => page.leads.map((lead) => lead.lead_id)))];
  const counts = new Map<number, number>();
  if (leadIds.length > 0) {
    const claimFilter = encodeURIComponent(
      JSON.stringify({ lead_id: { _in: leadIds }, released_at: { _null: true } }),
    );
    const rows = checked<{ data: LeadAgent[] }>(
      await dFetch(
        `/items/telemarketing_lead_agent?filter=${claimFilter}&limit=-1&fields=lead_id,agent_id`,
      ),
      "load claims",
    ).data;
    for (const row of rows ?? []) counts.set(row.lead_id, (counts.get(row.lead_id) ?? 0) + 1);
  }

  const pendingVerifIds = [
    ...new Set(
      pages
        .flatMap((p) => p.leads.map((l) => l.pending_verification_id))
        .filter((id): id is number => typeof id === "number" && Number.isInteger(id)),
    ),
  ];
  const pendingTargetByVerifId = new Map<number, string>();
  if (pendingVerifIds.length > 0) {
    const verifs = checked<{ data: Array<{ verification_id: number; requested_stage_id: number }> }>(
      await dFetch(
        `/items/telemarketing_terminal_verification?filter=${encodeURIComponent(
          JSON.stringify({ verification_id: { _in: pendingVerifIds } }),
        )}&limit=-1&fields=verification_id,requested_stage_id`,
      ),
      "load pending verifications",
    ).data;
    for (const v of verifs ?? []) {
      const targetName = stageNameById.get(v.requested_stage_id);
      if (targetName) pendingTargetByVerifId.set(v.verification_id, targetName);
    }
  }

  const tagsByLeadId = new Map<number, LeadTagView[]>();
  if (leadIds.length > 0) {
    const linkFilter = encodeURIComponent(JSON.stringify({ lead_id: { _in: leadIds } }));
    const links = checked<{ data: Array<{ lead_id: number; tag_id: number }> }>(
      await dFetch(
        `/items/telemarketing_lead_tag?filter=${linkFilter}&limit=-1&fields=lead_id,tag_id`,
      ),
      "load lead tags",
    ).data;
    const distinctTagIds = [
      ...new Set((links ?? []).map((l) => l.tag_id).filter((id) => Number.isInteger(id))),
    ];
    if (distinctTagIds.length > 0) {
      const tagFilter = encodeURIComponent(JSON.stringify({ tag_id: { _in: distinctTagIds } }));
      const tagRows = checked<{ data: LeadTagView[] }>(
        await dFetch(
          `/items/telemarketing_tag?filter=${tagFilter}&limit=-1&fields=tag_id,tag_name,color`,
        ),
        "load tags",
      ).data;
      const tagById = new Map((tagRows ?? []).map((t) => [t.tag_id, t]));
      for (const link of links ?? []) {
        const tag = tagById.get(link.tag_id);
        if (!tag) continue;
        const bucket = tagsByLeadId.get(link.lead_id) ?? [];
        if (!bucket.some((t) => t.tag_id === tag.tag_id)) bucket.push(tag);
        tagsByLeadId.set(link.lead_id, bucket);
      }
    }
  }

  return pages.map((page) => ({
    stage_id: page.stage_id,
    total: page.total,
    leads: page.leads.map((lead) => ({
      ...lead,
      claimant_count: counts.get(lead.lead_id) ?? 0,
      pending_target_stage_name:
        lead.pending_verification_id != null
          ? (pendingTargetByVerifId.get(lead.pending_verification_id) ?? null)
          : null,
      is_cold: isLeadCold(lead, cutoff),
      tags: tagsByLeadId.get(lead.lead_id) ?? [],
    })),
  }));
}
