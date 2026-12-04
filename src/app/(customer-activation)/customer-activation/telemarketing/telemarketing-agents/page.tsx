import type { Metadata } from "next";
import { TelemarketingPageShell } from "../_shell/telemarketing-page-shell";
import { UserCreationModule } from "@/modules/customer-activation/telemarketing/telemarketing-agents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
    title: "Agents | VOS ERP",
    description: "Register existing users as telemarketing agents.",
};

export default async function Page() {
    return (
        <TelemarketingPageShell crumb="Agents">
            <UserCreationModule />
        </TelemarketingPageShell>
    );
}
