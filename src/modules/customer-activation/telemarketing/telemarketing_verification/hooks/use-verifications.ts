"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  fetchVerifications,
  submitVerificationDecision,
} from "../providers/verification-provider";
import type {
  VerificationDecisionInput,
  VerificationItem,
  VerificationStatus,
} from "../types/verification.schema";

/**
 * Data + mutations hook for the `telemarketing_verification` queue.
 */
export function useVerifications(args: {
  status: VerificationStatus | "all";
  search: string;
  page: number;
  limit: number;
}) {
  const { status, search, page, limit } = args;
  const [items, setItems] = useState<VerificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetchVerifications({ status, search, page, limit });
      setItems(result.items);
      setTotal(result.meta.total);
      setPendingCount(result.meta.pendingCount);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load verification requests";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [status, search, page, limit]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const decide = useCallback(
    async (verificationId: number, input: VerificationDecisionInput) => {
      const result = await submitVerificationDecision(verificationId, input);
      if (input.action === "approve") {
        const conv = result.conversion;
        if (conv && typeof conv === "object" && "error" in conv) {
          toast.warning("Approved, but customer conversion failed", {
            description: String((conv as { error: unknown }).error ?? "Check customer records."),
          });
        } else {
          toast.success("Terminal stage verified and locked");
        }
      } else {
        toast.success("Verification request rejected");
      }
      await refresh();
    },
    [refresh],
  );

  return { items, total, pendingCount, isLoading, error, refresh, decide };
}
