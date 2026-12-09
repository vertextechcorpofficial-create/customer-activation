import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_NAME } from "@/lib/auth-utils";
import {
  listVerifications,
  VerificationServiceError,
} from "@/modules/customer-activation/telemarketing/telemarketing_verification/services/verification-service";
import type { VerificationStatus } from "@/modules/customer-activation/telemarketing/telemarketing_verification/types/verification.schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_STATUS = new Set(["pending", "approved", "rejected", "all"]);

export async function GET(req: NextRequest) {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const rawStatus = (sp.get("status") ?? "pending").trim();
  if (!ALLOWED_STATUS.has(rawStatus)) {
    return NextResponse.json({ success: false, message: "Invalid status filter" }, { status: 400 });
  }

  const page = Number(sp.get("page") ?? 1);
  const limit = Number(sp.get("limit") ?? 10);
  if (!Number.isInteger(page) || page < 1) {
    return NextResponse.json({ success: false, message: "Invalid page" }, { status: 400 });
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return NextResponse.json({ success: false, message: "Invalid limit" }, { status: 400 });
  }

  const search = sp.get("search") ?? undefined;

  try {
    const result = await listVerifications({
      status: rawStatus as VerificationStatus | "all",
      search,
      page,
      limit,
    });
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error("[telemarketing_verification] GET failed:", error);
    const status = error instanceof VerificationServiceError ? error.status : 500;
    const message =
      error instanceof VerificationServiceError
        ? error.message
        : "Could not load verification requests";
    return NextResponse.json({ success: false, message }, { status });
  }
}
