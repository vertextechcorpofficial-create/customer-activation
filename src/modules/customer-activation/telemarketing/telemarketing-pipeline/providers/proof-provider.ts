/**
 * Client-safe proof upload and proxy URL helpers for `telemarketing-pipeline`.
 */

const UPLOAD_URL = "/api/customer-activation/telemarketing/telemarketing-pipeline/proof/upload";
const STREAM_BASE = "/api/customer-activation/telemarketing/telemarketing-pipeline/proof";

export interface UploadedProof {
  id: string;
  filename_download: string;
  filesize: number;
  type: string;
}

interface Envelope<T> {
  success: boolean;
  data?: T;
  message?: string;
}

export async function uploadMoveProof(file: File): Promise<UploadedProof> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(UPLOAD_URL, { method: "POST", body: form });
  const body = (await res.json().catch(() => null)) as Envelope<UploadedProof> | null;
  if (!res.ok || !body?.success || !body.data) {
    throw new Error(body?.message ?? "Failed to upload proof file");
  }
  return body.data;
}

export function proofPreviewUrl(fileId: string): string {
  return `${STREAM_BASE}/${encodeURIComponent(fileId)}`;
}

export function proofDownloadUrl(fileId: string): string {
  return `${STREAM_BASE}/${encodeURIComponent(fileId)}?download=1`;
}
