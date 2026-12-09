/**
 * Self-contained customer conversion service for `telemarketing_verification`.
 * Runs when a verifier approves a Closed Won terminal request.
 */

import { dFetch } from "../utils/directus";
import { phtStamp } from "../utils/pht";

const CUSTOMERS = "customer";
const LEADS = "telemarketing_lead";
const CODE_PREFIX = "CA-";

function readData<T>(body: unknown): T | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  if ("errors" in record) return null;
  return (record.data ?? null) as T | null;
}

function readRows<T>(body: unknown): T[] {
  const data = readData<T[]>(body);
  return Array.isArray(data) ? data : [];
}

function errorText(body: unknown): string {
  if (!body || typeof body !== "object") return "unknown error";
  const errors = (body as { errors?: Array<{ message?: string }> }).errors;
  return errors?.[0]?.message ?? "unknown error";
}

export interface ConversionLead {
  lead_id: number;
  lead_code: string;
  company_name: string;
  mobile?: string | null;
  email?: string | null;
  converted_customer_id?: number | null;
}

export interface ConversionResult {
  customerId: number;
  customerCode: string;
  reused: boolean;
}

let cachedStoreTypeId: number | null = null;

async function resolveStoreType(): Promise<number> {
  if (cachedStoreTypeId !== null) return cachedStoreTypeId;
  const rows = readRows<{ id: number }>(
    await dFetch(`/items/store_type?limit=1&sort=id&fields=id`),
  );
  const id = rows[0]?.id;
  if (typeof id !== "number") {
    throw new Error("No store_type rows exist; cannot convert");
  }
  cachedStoreTypeId = id;
  return id;
}

async function linkLead(leadId: number, customerId: number, actorId: number | null): Promise<void> {
  const now = phtStamp();
  const body = await dFetch(`/items/${LEADS}/${leadId}`, {
    method: "PATCH",
    body: JSON.stringify({
      converted_customer_id: customerId,
      converted_at: now,
      updated_by: actorId,
      updated_at: now,
    }),
  });
  if (readData<unknown>(body) === null) {
    throw new Error(`Could not link lead to customer ${customerId}: ${errorText(body)}`);
  }
}

export async function convertLeadToCustomer(
  lead: ConversionLead,
  actorId: number | null,
): Promise<ConversionResult> {
  const code = `${CODE_PREFIX}${lead.lead_code}`;
  const filter = encodeURIComponent(JSON.stringify({ customer_code: { _eq: code } }));
  const existing = readRows<{ id: number; customer_code: string; lead_id: number | null }>(
    await dFetch(`/items/${CUSTOMERS}?filter=${filter}&limit=1&fields=id,customer_code,lead_id`),
  )[0];

  if (existing) {
    if (existing.lead_id !== lead.lead_id) {
      throw new Error(
        `customer_code ${code} already belongs to customer ${existing.id} (lead ${existing.lead_id ?? "none"})`,
      );
    }
    await linkLead(lead.lead_id, existing.id, actorId);
    return { customerId: existing.id, customerCode: code, reused: true };
  }

  const body = await dFetch(`/items/${CUSTOMERS}`, {
    method: "POST",
    body: JSON.stringify({
      customer_code: code,
      customer_name: lead.company_name,
      isActive: 1,
      lead_id: lead.lead_id,
      store_type: await resolveStoreType(),
      contact_number: lead.mobile ?? null,
      customer_email: lead.email ?? null,
      date_entered: phtStamp(),
      encoder_id: actorId ?? 0,
    }),
  });
  const created = readData<{ id: number }>(body);
  if (!created?.id) {
    throw new Error(`Could not create customer record for ${code}: ${errorText(body)}`);
  }

  try {
    await linkLead(lead.lead_id, created.id, actorId);
  } catch (error) {
    await dFetch(`/items/${CUSTOMERS}/${created.id}`, { method: "DELETE" });
    throw error;
  }

  return { customerId: created.id, customerCode: code, reused: false };
}
