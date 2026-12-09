/** Server-only referral-account reads for the Lead Generation lane. */

import { dFetch } from "../utils/directus";

const COLLECTION = "referrals_account";

export const REFERRAL_ACCOUNT_FIELDS =
    "referrer_id,referrer_code,attached_referral_code,full_name,company_name,position,mobile,email,account_status,email_verified,created_at,website_id,product_code,need_text,address,industry,consent_accepted_at";

export type ReferralAccountStatus = "pending_verification" | "active" | "suspended";

export interface ReferralAccount {
    referrer_id: number;
    referrer_code: string | null;
    attached_referral_code: string | null;
    full_name: string | null;
    company_name: string | null;
    position: string | null;
    mobile: string | null;
    email: string | null;
    account_status: ReferralAccountStatus | string | null;
    email_verified: number | boolean | null;
    created_at: string | null;
    /** Optional origin/signup website id (`referrals_account.website_id` is nullable; accounts are global). */
    website_id: number | null;
    /** Product code the registrant asked for (`product_code`). Null when no enquiry. */
    product_code: string | null;
    /** Free-text need stored at registration (`need_text`). */
    need_text: string | null;
    /** Address as given at registration. */
    address: string | null;
    /** Industry as given at registration. */
    industry: string | null;
    /** Raw consent timestamp (`consent_accepted_at`). */
    consent_accepted_at: string | null;
    website_code: string | null;
    website_name: string | null;
    /** Signup-created lead (`telemarketing_lead.referrer_id`). Null when unconverted. */
    lead_id: number | null;
    lead_code: string | null;
}

export interface ReferralAccountQuery {
    page: number;
    limit: number;
    search?: string;
    status?: ReferralAccountStatus;
    websiteId?: number;
}

export interface ReferralAccountPage {
    items: ReferralAccount[];
    total: number;
    page: number;
    limit: number;
}

/** A Directus failure carrying the HTTP status the route should forward. */
export class ReferralAccountServiceError extends Error {
    readonly status: number;

    constructor(message: string, status = 500) {
        super(message);
        this.name = "ReferralAccountServiceError";
        this.status = status;
    }
}

function qs(params: Record<string, string | undefined>): string {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined) search.set(key, value);
    }
    const query = search.toString();
    return query ? `?${query}` : "";
}

function readList<T>(body: unknown): T[] {
    if (!body || typeof body !== "object") return [];
    const record = body as Record<string, unknown>;
    if ("errors" in record) return [];
    return Array.isArray(record.data) ? (record.data as T[]) : [];
}

function readTotal(body: unknown, fallback: number): number {
    if (!body || typeof body !== "object") return fallback;
    const meta = (body as { meta?: { filter_count?: unknown } }).meta;
    const n = Number(meta?.filter_count);
    return Number.isInteger(n) && n >= 0 ? n : fallback;
}

interface ReferralWebsite {
    website_id: number;
    website_code: string;
    name: string;
}

type RawReferralAccount = Omit<ReferralAccount, "website_id" | "website_code" | "website_name"> & {
    website_id: number | null;
};

interface ReferralLead {
    lead_id: number;
    lead_code: string;
    referrer_id: number | null;
}

/**
 * One server-paged window of `referrals_account`, newest first.
 * `total` is the filtered total from `meta=filter_count`.
 * Website rows are fetched once per request and mapped in code; an
 * unresolvable website yields null code/name, never an invented value.
 * Signup-created leads are resolved in one batched query over the page's
 * account ids (`referrer_id _in`); the most recent lead (`-lead_id`) wins
 * per account, otherwise `lead_id`/`lead_code` stay null.
 */
export async function listReferralAccounts(query: ReferralAccountQuery): Promise<ReferralAccountPage> {
    const page = Math.trunc(query.page);
    const limit = Math.trunc(query.limit);
    const clauses: Record<string, unknown>[] = [];
    if (query.status) clauses.push({ account_status: { _eq: query.status } });
    if (query.websiteId !== undefined) clauses.push({ website_id: { _eq: query.websiteId } });
    const search = query.search?.trim();
    if (search) {
        clauses.push({
            _or: [
                { full_name: { _icontains: search } },
                { email: { _icontains: search } },
                { mobile: { _icontains: search } },
                { referrer_code: { _icontains: search } },
            ],
        });
    }
    const body = await dFetch(
        `/items/${COLLECTION}${qs({
            filter: clauses.length ? JSON.stringify({ _and: clauses }) : undefined,
            fields: REFERRAL_ACCOUNT_FIELDS,
            sort: "-created_at",
            limit: String(limit),
            offset: String((page - 1) * limit),
            meta: "filter_count",
        })}`,
    );
    const items = readList<RawReferralAccount>(body);
    const sitesBody = await dFetch<{ data?: ReferralWebsite[] }>(
        `/items/referrals_website?fields=website_id,website_code,name&limit=-1`,
    );
    const sites = new Map<number, ReferralWebsite>();
    for (const site of sitesBody?.data ?? []) {
        if (typeof site?.website_id === "number") sites.set(site.website_id, site);
    }
    const leadByReferrer = new Map<number, ReferralLead>();
    const accountIds = items.filter((item) => Number.isInteger(item.referrer_id)).map((item) => item.referrer_id);
    if (accountIds.length > 0) {
        const leadsBody = await dFetch(
            `/items/telemarketing_lead${qs({
                filter: JSON.stringify({ referrer_id: { _in: accountIds } }),
                fields: "lead_id,lead_code,referrer_id",
                sort: "-lead_id",
                limit: "-1",
            })}`,
        );
        for (const lead of readList<ReferralLead>(leadsBody)) {
            if (typeof lead?.referrer_id !== "number" || typeof lead?.lead_id !== "number") continue;
            if (!leadByReferrer.has(lead.referrer_id)) leadByReferrer.set(lead.referrer_id, lead);
        }
    }
    const enriched: ReferralAccount[] = items.map((item) => {
        const site = typeof item.website_id === "number" ? sites.get(item.website_id) : undefined;
        const lead = leadByReferrer.get(item.referrer_id);
        return {
            ...item,
            website_id: typeof item.website_id === "number" ? item.website_id : null,
            website_code: site?.website_code ?? null,
            website_name: site?.name ?? null,
            lead_id: lead?.lead_id ?? null,
            lead_code: lead?.lead_code ?? null,
        };
    });
    return { items: enriched, total: readTotal(body, items.length), page, limit };
}
