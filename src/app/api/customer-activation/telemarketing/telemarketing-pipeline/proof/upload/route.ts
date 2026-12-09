import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_NAME } from "@/lib/auth-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FOLDER_NAME = "telemarketing_move_proofs";
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

function directusConfig(): { base: string; token: string } | null {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "");
  const token = process.env.DIRECTUS_STATIC_TOKEN;
  if (!base || !token) return null;
  return { base, token };
}

async function resolveOrCreateFolder(base: string, token: string): Promise<string | null> {
  const headers = { Authorization: `Bearer ${token}` };
  try {
    const lookup = await fetch(
      `${base}/folders?filter[name][_eq]=${FOLDER_NAME}&limit=1&fields=id`,
      { method: "GET", headers, cache: "no-store" },
    );
    if (lookup.ok) {
      const json = (await lookup.json().catch(() => null)) as { data?: Array<{ id?: string }> } | null;
      const existing = json?.data?.[0]?.id;
      if (existing) return existing;
    }

    const created = await fetch(`${base}/folders`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ name: FOLDER_NAME }),
    });
    if (created.ok) {
      const json = (await created.json().catch(() => null)) as { data?: { id?: string } } | null;
      return json?.data?.id ?? null;
    }
  } catch (error) {
    console.error("[telemarketing-pipeline proof upload] folder resolution failed:", error);
  }
  return null;
}

export async function POST(req: NextRequest) {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const cfg = directusConfig();
  if (!cfg) {
    return NextResponse.json(
      { success: false, message: "Upstream storage is not configured" },
      { status: 500 },
    );
  }

  try {
    const formData = await req.formData();
    const rawFile = formData.get("file");
    if (!(rawFile instanceof File) || rawFile.size === 0) {
      return NextResponse.json(
        { success: false, message: "Please attach a proof file" },
        { status: 400 },
      );
    }

    if (rawFile.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { success: false, message: "File exceeds the 10 MB size limit" },
        { status: 413 },
      );
    }

    if (!ALLOWED_MIME.has(rawFile.type)) {
      return NextResponse.json(
        {
          success: false,
          message: "Unsupported file type. Allowed: images (JPG, PNG, WebP, GIF), PDF, Word, Excel.",
        },
        { status: 415 },
      );
    }

    if (rawFile.type === "application/pdf") {
      const head = new Uint8Array(await rawFile.slice(0, 5).arrayBuffer());
      const signature = String.fromCharCode(...head);
      if (signature !== "%PDF-") {
        return NextResponse.json(
          { success: false, message: "Invalid PDF file" },
          { status: 415 },
        );
      }
    }

    const folderId = await resolveOrCreateFolder(cfg.base, cfg.token);
    const upstream = new FormData();
    if (folderId) upstream.append("folder", folderId);
    upstream.append("file", rawFile);

    const uploadRes = await fetch(`${cfg.base}/files`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}` },
      body: upstream,
    });

    if (!uploadRes.ok) {
      const errText = await uploadRes.text().catch(() => "Unknown error");
      console.error("[telemarketing-pipeline proof upload] Directus rejected:", uploadRes.status, errText);
      return NextResponse.json(
        { success: false, message: "Upload failed. Please try again." },
        { status: 502 },
      );
    }

    const body = (await uploadRes.json().catch(() => null)) as {
      data?: { id?: string; filename_download?: string; filesize?: number; type?: string };
    } | null;
    if (!body?.data?.id) {
      return NextResponse.json(
        { success: false, message: "Upload succeeded without a file id" },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          id: body.data.id,
          filename_download: body.data.filename_download ?? rawFile.name,
          filesize: body.data.filesize ?? rawFile.size,
          type: body.data.type ?? rawFile.type,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[telemarketing-pipeline proof upload] error:", error);
    return NextResponse.json(
      { success: false, message: "Upload failed. Please try again." },
      { status: 500 },
    );
  }
}
