import { NextRequest, NextResponse } from "next/server";
import { COOKIE_NAME, decodeJwtPayload } from "@/lib/auth-utils";
import { getLeaderboard } from "@/modules/customer-activation/telemarketing/telemarketing-leaderboard/services/leaderboard-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  try {
    const period = req.nextUrl.searchParams.get("period") ?? undefined;
    const jwt = decodeJwtPayload(token);
    const sub = jwt?.sub;
    const userId =
      typeof sub === "number"
        ? sub
        : typeof sub === "string" && /^\d+$/.test(sub)
          ? Number(sub)
          : null;
    const data = await getLeaderboard(period, userId);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Invalid leaderboard period")) {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }
    console.error("[telemarketing/telemarketing-leaderboard] GET failed:", error);
    return NextResponse.json({ success: false, message: "Failed to load leaderboard" }, { status: 500 });
  }
}
