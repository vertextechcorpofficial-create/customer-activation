"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { StatusPill, type Tone } from "./components/status-pill";
import { VerificationReviewDialog } from "./components/verification-review-dialog";
import { useVerifications } from "./hooks/use-verifications";
import { formatPhtDisplay } from "./utils/pht";
import type { VerificationItem, VerificationStatus } from "./types/verification.schema";

const ROWS_STORAGE_KEY = "tm.verification.list.rows";
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

function statusTone(status: VerificationItem["verification_status"]): Tone {
  if (status === "approved") return "success";
  if (status === "rejected") return "destructive";
  return "warning";
}

function readStoredPageSize(): number {
  if (typeof window === "undefined") return 10;
  const raw = Number(window.localStorage.getItem(ROWS_STORAGE_KEY));
  return PAGE_SIZE_OPTIONS.includes(raw as (typeof PAGE_SIZE_OPTIONS)[number]) ? raw : 10;
}

export function VerificationModule() {
  const [status, setStatus] = useState<VerificationStatus | "all">("pending");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [pageBox, setPageBox] = useState("1");
  const [selected, setSelected] = useState<VerificationItem | null>(null);

  useEffect(() => {
    setPageSize(readStoredPageSize());
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { items, total, pendingCount, isLoading, error, refresh, decide } = useVerifications({
    status,
    search: debouncedSearch,
    page,
    limit: pageSize,
  });

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    setPageBox(String(safePage));
  }, [safePage]);

  const commitPageBox = () => {
    const parsed = Number(pageBox);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setPageBox(String(safePage));
      return;
    }
    const clamped = Math.min(totalPages, Math.max(1, Math.floor(parsed)));
    setPage(clamped);
    setPageBox(String(clamped));
  };

  const handlePageSizeChange = (value: string) => {
    const next = Number(value);
    if (!Number.isInteger(next)) return;
    setPageSize(next);
    setPage(1);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ROWS_STORAGE_KEY, String(next));
    }
  };

  const hasFilters = status !== "pending" || searchInput.trim().length > 0;
  const resetFilters = () => {
    setStatus("pending");
    setSearchInput("");
    setDebouncedSearch("");
    setPage(1);
  };

  const startRow = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endRow = Math.min(total, safePage * pageSize);

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5 p-2 sm:p-4">
      {/* Anchored Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Verification</h1>
            <StatusPill
              tone={pendingCount > 0 ? "warning" : "neutral"}
              className="tabular-nums"
            >
              {pendingCount} pending
            </StatusPill>
          </div>
          <p className="text-sm text-muted-foreground">
            Review terminal stage transition requests and supporting proof before finalizing deals.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            aria-label="Refresh verification requests"
            title="Refresh"
            disabled={isLoading}
            onClick={() => void refresh()}
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not load verification requests</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void refresh()}>
              <RefreshCw className="size-3.5" aria-hidden />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
        {/* Integrated card toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search lead, company, agent…"
              className="h-8 bg-background pr-7 pl-8 text-xs"
              aria-label="Search verification requests"
            />
            {searchInput !== "" ? (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>

          <Select
            value={status}
            onValueChange={(value) => {
              setStatus(value as VerificationStatus | "all");
              setPage(1);
            }}
          >
            <SelectTrigger
              className="h-8 w-full bg-background px-2.5 text-xs sm:w-36"
              aria-label="Filter by status"
            >
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent className="max-h-60">
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="all">All statuses</SelectItem>
            </SelectContent>
          </Select>

          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {hasFilters ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2 text-xs text-muted-foreground"
                onClick={resetFilters}
              >
                <RotateCcw className="size-3" aria-hidden />
                Reset
              </Button>
            ) : null}
            {!isLoading ? (
              <span className="text-xs tabular-nums text-muted-foreground">
                {total} {total === 1 ? "request" : "requests"}
              </span>
            ) : null}
          </div>
        </div>
        {isLoading ? (
          <div className="space-y-2.5 p-4" aria-live="polite">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-2 px-4 text-center">
            <ShieldCheck className="size-8 text-muted-foreground/60" aria-hidden />
            <p className="text-sm font-medium">No verification requests found.</p>
            <p className="text-xs text-muted-foreground">
              {status === "pending"
                ? "All terminal stage requests have been reviewed."
                : "Try adjusting your status filter or search query."}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile card fallback */}
            <ul className="divide-y divide-border xl:hidden">
              {items.map((item) => (
                <li key={item.verification_id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium">{item.company_name}</p>
                      <p className="font-mono text-xs text-muted-foreground">{item.lead_code}</p>
                    </div>
                    <StatusPill tone={statusTone(item.verification_status)} className="capitalize">
                      {item.verification_status}
                    </StatusPill>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <StatusPill tone="neutral">{item.from_stage_name}</StatusPill>
                    <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
                    <StatusPill tone={item.requested_is_won ? "success" : "destructive"}>
                      {item.requested_stage_name}
                    </StatusPill>
                  </div>

                  <p className="break-words text-xs text-muted-foreground">{item.comment}</p>

                  {item.proof_filename ? (
                    <p className="inline-flex items-center gap-1 break-all text-xs text-muted-foreground">
                      <Paperclip className="size-3.5 shrink-0" aria-hidden />
                      <span>{item.proof_filename}</span>
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      {item.agent_name} · {formatPhtDisplay(item.created_at)}
                    </span>
                    <Button
                      size="sm"
                      variant={item.verification_status === "pending" ? "default" : "outline"}
                      className="min-h-11 gap-1.5 px-3 text-xs md:min-h-0 md:h-8"
                      onClick={() => setSelected(item)}
                    >
                      <Eye className="size-3.5" aria-hidden />
                      {item.verification_status === "pending" ? "Review" : "View"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto xl:block">
              <Table className="min-w-[960px] [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
                <TableHeader>
                  <TableRow className="bg-muted/35 hover:bg-muted/35">
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Lead
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Transition
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Agent
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Comment
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Proof
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Submitted
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="w-[116px] py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Action
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow
                      key={item.verification_id}
                      className="transition-colors hover:bg-muted/30"
                    >
                      <TableCell className="max-w-[220px] py-2.5">
                        <span className="block truncate font-medium" title={item.company_name}>
                          {item.company_name}
                        </span>
                        <span
                          className="block truncate font-mono text-xs text-muted-foreground"
                          title={item.lead_code}
                        >
                          {item.lead_code}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[240px] py-2.5">
                        <div className="flex items-center gap-1.5">
                          <StatusPill
                            tone="neutral"
                            className="max-w-[100px] truncate"
                            title={item.from_stage_name}
                          >
                            {item.from_stage_name}
                          </StatusPill>
                          <ArrowRight
                            className="size-3 shrink-0 text-muted-foreground"
                            aria-hidden
                          />
                          <StatusPill
                            tone={item.requested_is_won ? "success" : "destructive"}
                            className="max-w-[110px] truncate"
                            title={item.requested_stage_name}
                          >
                            {item.requested_stage_name}
                          </StatusPill>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[160px] py-2.5">
                        <span className="block truncate text-sm" title={item.agent_name}>
                          {item.agent_name}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[260px] py-2.5">
                        <span
                          className="line-clamp-2 whitespace-normal break-words text-sm text-muted-foreground"
                          title={item.comment}
                        >
                          {item.comment}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[160px] py-2.5">
                        <span
                          className="inline-flex max-w-full items-center gap-1 truncate text-xs text-muted-foreground"
                          title={item.proof_filename ?? "Attached proof"}
                        >
                          <Paperclip className="size-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{item.proof_filename ?? "Proof file"}</span>
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap py-2.5 text-xs tabular-nums text-muted-foreground">
                        {formatPhtDisplay(item.created_at)}
                      </TableCell>
                      <TableCell className="py-2.5">
                        <StatusPill
                          tone={statusTone(item.verification_status)}
                          className="capitalize"
                        >
                          {item.verification_status}
                        </StatusPill>
                      </TableCell>
                      <TableCell className="py-2.5 text-right">
                        <Button
                          size="sm"
                          variant={item.verification_status === "pending" ? "default" : "outline"}
                          className="h-8 gap-1.5 px-2.5 text-xs"
                          onClick={() => setSelected(item)}
                        >
                          <Eye className="size-3.5" aria-hidden />
                          {item.verification_status === "pending" ? "Review" : "View"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        {/* Uniform pagination footer */}
        {total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 px-4 py-2.5">
            <span className="text-xs tabular-nums text-muted-foreground">
              Showing {startRow}–{endRow} of {total}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Rows per page</span>
                <Select value={String(pageSize)} onValueChange={handlePageSizeChange}>
                  <SelectTrigger className="h-8 w-[72px] text-xs" aria-label="Rows per page">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {totalPages > 1 ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-8"
                    aria-label="Previous page"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                  </Button>
                  <Input
                    aria-label="Page number"
                    inputMode="numeric"
                    value={pageBox}
                    onChange={(e) => setPageBox(e.target.value)}
                    onBlur={commitPageBox}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitPageBox();
                    }}
                    className="h-8 w-12 text-center text-xs tabular-nums"
                  />
                  <span className="text-xs tabular-nums text-muted-foreground">
                    of {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-8"
                    aria-label="Next page"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <VerificationReviewDialog
        item={selected}
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        onDecide={decide}
      />
    </div>
  );
}
