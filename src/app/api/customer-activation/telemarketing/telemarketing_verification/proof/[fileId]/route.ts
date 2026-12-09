import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_NAME } from "@/lib/auth-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ fileId: string }> },
) {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const { fileId } = await params;
  if (!UUID_RE.test(fileId)) {
    return NextResponse.json({ success: false, message: "Invalid file id" }, { status: 400 });
  }

  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "");
  const staticToken = process.env.DIRECTUS_STATIC_TOKEN;
  if (!base || !staticToken) {
    return NextResponse.json(
      { success: false, message: "Upstream storage is not configured" },
      { status: 500 },
    );
  }

  try {
    const authHeaders = { Authorization: `Bearer ${staticToken}` };
    const metaRes = await fetch(
      `${base}/files/${fileId}?fields=id,filename_download,type`,
      { method: "GET", headers: authHeaders, cache: "no-store" },
    ).catch(() => null);
    const metaJson = metaRes?.ok
      ? ((await metaRes.json().catch(() => null)) as {
          data?: { filename_download?: string; type?: string };
        } | null)
      : null;

    const assetRes = await fetch(`${base}/assets/${fileId}`, {
      method: "GET",
      headers: authHeaders,
      cache: "no-store",
    });

    if (!assetRes.ok) {
      return NextResponse.json(
        { success: false, message: "Proof file not found" },
        { status: assetRes.status === 404 ? 404 : 502 },
      );
    }

    const filename = metaJson?.data?.filename_download || `proof-${fileId}`;
    const contentType =
      metaJson?.data?.type || assetRes.headers.get("content-type") || "application/octet-stream";
    const download = req.nextUrl.searchParams.get("download") === "1";
    const disposition = download ? "attachment" : "inline";

    const headers = new Headers();
    headers.set("Content-Type", contentType);
    headers.set(
      "Content-Disposition",
      `${disposition}; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
    headers.set("Cache-Control", "private, no-store");

    return new NextResponse(assetRes.body, { status: 200, headers });
  } catch (error) {
    console.error("[telemarketing_verification proof stream] error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to load proof file" },
      { status: 500 },
    );
  }
}
