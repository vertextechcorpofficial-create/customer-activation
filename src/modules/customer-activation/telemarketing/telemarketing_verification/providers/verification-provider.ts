import type {
  VerificationDecisionInput,
  VerificationListResult,
  VerificationStatus,
} from "../types/verification.schema";

const BASE = "/api/customer-activation/telemarketing/telemarketing_verification";

interface Envelope<T> {
  success: boolean;
  data?: T;
  message?: string;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || !body?.success) {
    throw new Error(body?.message ?? "Something went wrong. Please try again.");
  }
  return body.data as T;
}

export function fetchVerifications(params: {
  status: VerificationStatus | "all";
  search?: string;
  page: number;
  limit: number;
}): Promise<VerificationListResult> {
  const qs = new URLSearchParams({
    status: params.status,
    page: String(params.page),
    limit: String(params.limit),
  });
  if (params.search?.trim()) qs.set("search", params.search.trim());
  return request<VerificationListResult>(`${BASE}?${qs.toString()}`);
}

export function submitVerificationDecision(
  verificationId: number,
  input: VerificationDecisionInput,
): Promise<{ verification: unknown; conversion: unknown }> {
  return request<{ verification: unknown; conversion: unknown }>(`${BASE}/${verificationId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function verificationProofPreviewUrl(fileId: string): string {
  return `${BASE}/proof/${encodeURIComponent(fileId)}`;
}

export function verificationProofDownloadUrl(fileId: string): string {
  return `${BASE}/proof/${encodeURIComponent(fileId)}?download=1`;
}
