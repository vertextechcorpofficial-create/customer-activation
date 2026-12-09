"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { PoolResult, PoolSort } from "../services/claim-service";
import { claimLead, getPool, releaseLead } from "../providers/claim-provider";

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

export interface UsePoolParams {
  search?: string;
  stageId?: number;
  productId?: number;
  tagId?: number;
  sort?: PoolSort;
  page?: number;
  limit?: number;
  includeClosed?: boolean;
  includeCold?: boolean;
}

/** Lead pool: open leads, plus closed/cold ones when enabled. */
export function usePool(params: UsePoolParams = {}) {
  const {
    search,
    stageId,
    productId,
    tagId,
    sort,
    page = 1,
    limit = 10,
    includeClosed = false,
    includeCold = false,
  } = params;
  const [pool, setPool] = useState<PoolResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const key = JSON.stringify({
    search: search ?? "",
    stageId: stageId ?? null,
    productId: productId ?? null,
    tagId: tagId ?? null,
    sort: sort ?? null,
    page,
    limit,
    includeClosed,
    includeCold,
  });

  const refresh = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const parsed = JSON.parse(key) as UsePoolParams & { page: number; limit: number };
      setPool(
        await getPool(
          {
            search: parsed.search?.trim() ? parsed.search.trim() : undefined,
            stageId: parsed.stageId ?? undefined,
            productId: parsed.productId ?? undefined,
            tagId: parsed.tagId ?? undefined,
            sort: parsed.sort ?? undefined,
            page: parsed.page,
            limit: parsed.limit,
            includeClosed: parsed.includeClosed || undefined,
            includeCold: parsed.includeCold || undefined,
          },
          controller.signal,
        ),
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(toMessage(err));
    } finally {
      if (abortRef.current === controller) setIsLoading(false);
    }
  }, [key]);

  useEffect(() => {
    void refresh();
    return () => abortRef.current?.abort();
  }, [refresh]);

  const claim = useCallback(
    async (leadId: number): Promise<boolean> => {
      try {
        await claimLead(leadId);
        toast.success("Lead claimed");
        await refresh();
        return true;
      } catch (err) {
        toast.error("Failed to claim lead", { description: toMessage(err) });
        return false;
      }
    },
    [refresh],
  );

  const release = useCallback(
    async (leadId: number): Promise<boolean> => {
      try {
        await releaseLead(leadId);
        toast.success("Claim released");
        await refresh();
        return true;
      } catch (err) {
        toast.error("Failed to release claim", { description: toMessage(err) });
        return false;
      }
    },
    [refresh],
  );

  return {
    items: pool?.items ?? [],
    meta: pool?.meta ?? { total: 0, page, limit },
    isLoading,
    error,
    refresh,
    claim,
    release,
  };
}
