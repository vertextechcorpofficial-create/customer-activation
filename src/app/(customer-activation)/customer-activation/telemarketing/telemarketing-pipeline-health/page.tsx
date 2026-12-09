import type { Metadata } from "next";
import { ReportPipelineHealthModule } from "@/modules/customer-activation/telemarketing/telemarketing-pipeline-health/ReportPipelineHealthModule";
import { TelemarketingPageShell } from "../_shell/telemarketing-page-shell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pipeline Health | VOS ERP",
  description: "Telemarketing pipeline health: leads per stage, stage ageing, and stuck leads.",
};

export default function PipelineHealthPage() {
  return (
    <TelemarketingPageShell crumb="Pipeline Health">
      <ReportPipelineHealthModule />
    </TelemarketingPageShell>
  );
}
