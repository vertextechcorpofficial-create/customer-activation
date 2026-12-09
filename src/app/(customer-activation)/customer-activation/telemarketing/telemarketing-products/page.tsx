import type { Metadata } from "next";
import { TelemarketingPageShell } from "../_shell/telemarketing-page-shell";
import { ProductSettings } from "@/modules/customer-activation/telemarketing/telemarketing-products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
    title: "Products | VOS ERP",
    description: "Create and manage telemarketing products.",
};

export default async function Page() {
    return (
        <TelemarketingPageShell crumb="Products">
            <ProductSettings />
        </TelemarketingPageShell>
    );
}
