import type { Metadata } from "next";
import { TelemarketingPageShell } from "../_shell/telemarketing-page-shell";

import { NewCustomerModule } from "@/modules/customer-activation/telemarketing/telemarketing-new-customer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "New Customer | VOS ERP",
  description: "Create a new prospect and add it directly to the Telemarketing Pipeline as New.",
};

export default function Page() {
  return (
    <TelemarketingPageShell crumb="New Customer">
      <NewCustomerModule />
    </TelemarketingPageShell>
  );
}
