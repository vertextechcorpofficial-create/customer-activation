import type { Metadata } from "next";
import { TelemarketingPageShell } from "../_shell/telemarketing-page-shell";
import { VerificationModule } from "@/modules/customer-activation/telemarketing/telemarketing_verification";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verification | VOS ERP",
  description: "Verify proof of transaction for terminal telemarketing leads.",
};

export default async function VerificationPage() {
  return (
    <TelemarketingPageShell crumb="Verification">
      <VerificationModule />
    </TelemarketingPageShell>
  );
}
