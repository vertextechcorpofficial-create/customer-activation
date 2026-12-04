import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_NAME, decodeJwtPayload } from "@/lib/auth-utils";
import { VerificationDecisionSchema } from "@/modules/customer-activation/telemarketing/telemarketing_verification/types/verification.schema";
import {
  reviewVerification,
  VerificationServiceError,
} from "@/modules/customer-activation/telemarketing/telemarketing_verification/services/verification-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function userIdFrom(token: string): number | null {
  const payload = decodeJwtPayload(token);
  if (!payload) return null;
  for (const key of ["id", "user_id", "sub"]) {
    const value = payload[key];
    if (value === undefined || value === null || value === "") continue;
    const id = Number(value);
    if (Number.isInteger(id) && id > 0) return id;
  }
  return null;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const verificationId = Number(id);
  if (!Number.isInteger(verificationId) || verificationId <= 0) {
    return NextResponse.json(
      { success: false, message: "Invalid verification id" },
      { status: 400 },
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = VerificationDecisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: parsed.error.issues[0]?.message ?? "Validation failed",
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  try {
    const result = await reviewVerification(verificationId, parsed.data, userIdFrom(token));
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error("[telemarketing_verification/:id] PATCH failed:", error);
    const status = error instanceof VerificationServiceError ? error.status : 500;
    const message =
      error instanceof VerificationServiceError
        ? error.message
        : "Failed to process verification decision";
    return NextResponse.json({ success: false, message }, { status });
  }
}
