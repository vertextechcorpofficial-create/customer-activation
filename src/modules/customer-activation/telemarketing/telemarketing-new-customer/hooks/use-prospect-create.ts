"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { ProspectCreate } from "../types/prospect.schema";
import {
    createProspect as apiCreate,
    type ProspectCreateOutcome,
} from "../providers/prospect-provider";

const TABLE_LABELS: Record<string, string> = {
    telemarketing_prospect: "Prospects",
    telemarketing_lead: "Telemarketing Pipeline",
    customer: "Customer Directory",
    company_list: "Company Directory",
    dealer_list: "Dealer Directory",
};

function humanizeTable(table: string): string {
    return TABLE_LABELS[table] ?? table.replace(/_/g, " ");
}

function toMessage(error: unknown): string {
    return error instanceof Error ? error.message : "Something went wrong";
}

/**
 * Manual prospect entry. Returns the full outcome so the form can render a
 * duplicate match inline; toasts alone are not enough for a match.
 */
export function useProspectCreate() {
    const [isSubmitting, setIsSubmitting] = useState(false);

    const create = useCallback(async (input: ProspectCreate): Promise<ProspectCreateOutcome | null> => {
        setIsSubmitting(true);
        try {
            const outcome = await apiCreate(input);
            if (outcome.duplicate) {
                const source = outcome.matched.table ? humanizeTable(outcome.matched.table) : "";
                toast.error("Possible duplicate", {
                    description: outcome.matched.label
                        ? `Matches ${outcome.matched.label}${source ? ` in ${source}` : ""}`
                        : "This contact already exists",
                });
                return outcome;
            }
            toast.success(
                outcome.prospect.lead_code
                    ? `Lead ${outcome.prospect.lead_code} added to Pipeline`
                    : `Prospect ${outcome.prospect.prospect_code} saved`,
            );
            return outcome;
        } catch (err) {
            toast.error("Failed to save prospect", { description: toMessage(err) });
            return null;
        } finally {
            setIsSubmitting(false);
        }
    }, []);

    return { create, isSubmitting };
}
