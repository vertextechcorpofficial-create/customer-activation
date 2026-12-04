/**
 * Server-only Directus fetch helper for `telemarketing_verification`.
 * Self-contained per module isolation rule.
 */

const DIRECTUS_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "");
const STATIC_TOKEN = process.env.DIRECTUS_STATIC_TOKEN ?? "";

export async function dFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  if (!DIRECTUS_URL || !STATIC_TOKEN) {
    throw new Error("Directus environment variables are not configured");
  }
  const method = (init.method ?? "GET").toUpperCase();
  const res = await fetch(`${DIRECTUS_URL}${path}`, {
    ...init,
    method,
    cache: method === "GET" ? "no-store" : undefined,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${STATIC_TOKEN}`,
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 204) return null;
  const text = await res.text().catch(() => "");
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { errors: [{ message: text || `Directus HTTP ${res.status}` }] };
  }
}
