"use client";

import { LeadGenerationTabs } from "./components/lead-generation-tabs";

export function LeadGenerationModule() {
  return (
    <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 p-2 sm:p-4">
      <LeadGenerationTabs />
    </div>
  );
}
