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
import { VerificationReviewDialog } from "./components/verification-review-dialog";
import { useVerifications } from "./hooks/use-verifications";
import { formatPhtDisplay } from "./utils/pht";
import type { VerificationItem, VerificationStatus } from "./types/verification.schema";

const ROWS_STORAGE_KEY = "tm.verification.list.rows";
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

const STATUS_TABS: Array<{ key: VerificationStatus | "all"; label: string }> = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "all", label: "All" },
];

function StatusIndicator({ status }: { status: VerificationItem["verification_status"] }) {
  const dotClass =
    status === "approved"
      ? "bg-success"
      : status === "rejected"
        ? "bg-destructive"
        : "bg-warning";
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium capitalize text-foreground/85">
      <span className={cn("size-1.5 shrink-0 rounded-full", dotClass)} aria-hidden />
      {status}
    </span>
  );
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
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5">
      {/* Anchored Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-xl font-semibold tracking-tight">Verification</h1>
          <p className="text-sm text-muted-foreground">
            Review terminal stage requests and supporting proof before finalizing deals.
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
        {/* Integrated toolbar: Search + Segmented Status Filter */}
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

          <div
            role="group"
            aria-label="Filter by verification status"
            className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5"
          >
            {STATUS_TABS.map((tab) => {
              const active = status === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setStatus(tab.key);
                    setPage(1);
                  }}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    active
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>{tab.label}</span>
                  {tab.key === "pending" && pendingCount > 0 ? (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums",
                        active
                          ? "bg-warning/20 text-warning"
                          : "bg-warning/15 text-warning",
                      )}
                    >
                      {pendingCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {hasFilters ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1 px-2 text-xs text-muted-foreground sm:ml-auto"
              onClick={resetFilters}
            >
              <RotateCcw className="size-3" aria-hidden />
              Reset
            </Button>
          ) : null}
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
            <ul className="divide-y divide-border lg:hidden">
              {items.map((item) => (
                <li
                  key={item.verification_id}
                  onClick={() => setSelected(item)}
                  className="cursor-pointer space-y-2.5 p-4 transition-colors hover:bg-muted/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium">{item.company_name}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{item.lead_code}</span> · {item.agent_name}
                      </p>
                    </div>
                    <StatusIndicator status={item.verification_status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-muted-foreground">{item.from_stage_name}</span>
                    <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 font-medium",
                        item.requested_is_won
                          ? "bg-success/10 text-success"
                          : "bg-destructive/10 text-destructive",
                      )}
                    >
                      {item.requested_stage_name}
                    </span>
                  </div>

                  <p className="line-clamp-2 break-words text-xs text-muted-foreground">
                    {item.comment}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-muted-foreground">
                    <span className="tabular-nums">{formatPhtDisplay(item.created_at)}</span>
                    {item.proof_filename ? (
                      <span className="inline-flex max-w-44 items-center gap-1 truncate">
                        <Paperclip className="size-3 shrink-0" aria-hidden />
                        <span className="truncate">{item.proof_filename}</span>
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto lg:block">
              <Table className="min-w-[820px] [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
                <TableHeader>
                  <TableRow className="bg-muted/35 hover:bg-muted/35">
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Lead
                    </TableHead>
                    <TableHead className="w-[230px] py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Transition
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Comment &amp; proof
                    </TableHead>
                    <TableHead className="w-40 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Submitted
                    </TableHead>
                    <TableHead className="w-28 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="w-24 py-2.5 text-right">
                      <span className="sr-only">Action</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const isPending = item.verification_status === "pending";
                    return (
                      <TableRow
                        key={item.verification_id}
                        onClick={() => setSelected(item)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelected(item);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-label={`${isPending ? "Review" : "View"} verification for ${item.company_name}`}
                        className="group cursor-pointer transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <TableCell className="max-w-[240px] py-3">
                          <span
                            className="block truncate text-sm font-medium text-foreground"
                            title={item.company_name}
                          >
                            {item.company_name}
                          </span>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span className="shrink-0 font-mono text-[11px]" title={item.lead_code}>
                              {item.lead_code}
                            </span>
                            <span aria-hidden className="text-border">
                              ·
                            </span>
                            <span className="truncate" title={item.agent_name}>
                              {item.agent_name}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="flex items-center gap-1.5 text-xs">
                            <span
                              className="max-w-[96px] truncate text-muted-foreground"
                              title={item.from_stage_name}
                            >
                              {item.from_stage_name}
                            </span>
                            <ArrowRight
                              className="size-3 shrink-0 text-muted-foreground/70"
                              aria-hidden
                            />
                            <span
                              className={cn(
                                "max-w-[110px] truncate rounded-md px-2 py-0.5 font-medium",
                                item.requested_is_won
                                  ? "bg-success/10 text-success"
                                  : "bg-destructive/10 text-destructive",
                              )}
                              title={item.requested_stage_name}
                            >
                              {item.requested_stage_name}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[300px] py-3">
                          <span
                            className="block truncate text-xs text-foreground/85"
                            title={item.comment}
                          >
                            {item.comment}
                          </span>
                          {item.proof_filename ? (
                            <span
                              className="mt-1 inline-flex max-w-full items-center gap-1 text-[11px] text-muted-foreground"
                              title={item.proof_filename}
                            >
                              <Paperclip className="size-3 shrink-0" aria-hidden />
                              <span className="truncate">{item.proof_filename}</span>
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-nowrap py-3 text-xs tabular-nums text-muted-foreground">
                          {formatPhtDisplay(item.created_at)}
                        </TableCell>
                        <TableCell className="py-3">
                          <StatusIndicator status={item.verification_status} />
                        </TableCell>
                        <TableCell className="py-3 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            className={cn(
                              "h-7 gap-1 rounded-md px-2.5 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100",
                              isPending
                                ? "bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground"
                                : "bg-muted text-foreground hover:bg-muted/80",
                            )}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelected(item);
                            }}
                          >
                            <Eye className="size-3.5" aria-hidden />
                            {isPending ? "Review" : "View"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        {/* QA.MD §11 always-visible pagination footer */}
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
                  disabled={totalPages <= 1}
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
