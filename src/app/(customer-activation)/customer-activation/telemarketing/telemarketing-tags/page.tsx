import type { Metadata } from "next";
import { TelemarketingPageShell } from "../_shell/telemarketing-page-shell";
import { TagCreationModule } from "@/modules/customer-activation/telemarketing/telemarketing-tags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
    title: "Tags | VOS ERP",
    description: "Create and manage telemarketing lead tags.",
};

export default async function Page() {
    return (
        <TelemarketingPageShell crumb="Tags">
            <TagCreationModule />
        </TelemarketingPageShell>
    );
}
