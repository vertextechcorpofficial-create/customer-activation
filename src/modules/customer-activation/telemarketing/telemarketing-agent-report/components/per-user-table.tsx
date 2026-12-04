"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleAlert,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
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
import { cn, formatDateTime as formatSharedDateTime } from "@/lib/utils";
import { PeriodSelect } from "./period-select";
import { StatusPill } from "./status-pill";
import {
  PERIOD_OPTIONS,
  type AgentReportRow,
  type ReportPeriod,
} from "../types/report.schema";

interface PerUserTableProps {
  rows: AgentReportRow[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  period?: ReportPeriod;
  onPeriodChange?: (period: ReportPeriod) => void;
  defaultPeriod?: ReportPeriod;
}

const ROWS_STORAGE_KEY = "tm.agent-report.rows";
const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

/** Canonical channel colours — the agent page donut/legend uses this same mapping. */
const KIND_META = [
  { key: "call", label: "Calls", short: "C", Icon: Phone, bar: "bg-primary" },
  { key: "email", label: "Emails", short: "E", Icon: Mail, bar: "bg-info" },
  { key: "visit", label: "Visits", short: "V", Icon: MapPin, bar: "bg-success" },
  { key: "meeting", label: "Meetings", short: "M", Icon: Users, bar: "bg-warning" },
] as const;

type SortKey = "activities" | "claimed" | "won" | "rate";
type SortDir = "asc" | "desc";

const SORT_COLUMNS: Array<{ key: SortKey; label: string }> = [
  { key: "activities", label: "Activities" },
  { key: "claimed", label: "Claimed" },
  { key: "won", label: "Won" },
  { key: "rate", label: "Conv. rate" },
];

function readStoredPageSize(): number {
  if (typeof window === "undefined") return 20;
  try {
    const raw = Number(window.localStorage.getItem(ROWS_STORAGE_KEY));
    if ((PAGE_SIZE_OPTIONS as readonly number[]).includes(raw)) return raw;
  } catch {
    // Ignore storage errors.
  }
  return 20;
}

function compactSummary(row: AgentReportRow): string {
  return KIND_META.map(({ key, short }) => `${short} ${row.breakdown[key]}`).join(" · ");
}

/** Conversions ÷ leads claimed — both counted inside the selected period; null when there is no base. */
function convRate(row: AgentReportRow): number | null {
  if (row.leads_claimed <= 0) return null;
  return row.conversions / row.leads_claimed;
}

function DistributionBar({ row }: { row: AgentReportRow }) {
  if (row.activities_total <= 0) return null;
  return (
    <span
      className="mt-1 flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={`Activity mix: ${compactSummary(row)}`}
      title={compactSummary(row)}
    >
      {KIND_META.map(({ key, bar, label }) =>
        row.breakdown[key] > 0 ? (
          <span
            key={key}
            className={bar}
            title={`${label}: ${row.breakdown[key]}`}
            style={{
              width: `${(row.breakdown[key] / row.activities_total) * 100}%`,
            }}
          />
        ) : null,
      )}
    </span>
  );
}

/**
 * The stored value is Philippine wall-clock ("YYYY-MM-DD HH:mm:ss"), so it is
 * read as +08:00 before formatting via the shared formatter.
 */
function formatDbDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const iso = value.includes("T") ? value : value.replace(" ", "T");
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(iso);
  const date = new Date(hasZone ? iso : `${iso}+08:00`);
  return Number.isNaN(date.getTime()) ? "—" : formatSharedDateTime(date);
}

function BreakdownDetail({ row }: { row: AgentReportRow }) {
  return (
    <div className="flex flex-wrap gap-2 py-1">
      {KIND_META.map(({ key, label, Icon }) => (
        <span
          key={key}
          className="inline-flex items-center gap-1.5 rounded-md border border-border/60 bg-background px-2 py-1 text-xs text-muted-foreground"
        >
          <Icon className="size-3.5" aria-hidden />
          {label}
          <span className="font-semibold text-foreground tabular-nums">{row.breakdown[key]}</span>
        </span>
      ))}
    </div>
  );
}

function SortHeaderButton({
  label,
  column,
  sortKey,
  sortDir,
  onToggle,
}: {
  label: string;
  column: SortKey;
  sortKey: SortKey | null;
  sortDir: SortDir;
  onToggle: (column: SortKey) => void;
}) {
  const active = sortKey === column;
  const Icon = active ? (sortDir === "desc" ? ArrowDown : ArrowUp) : ArrowUpDown;
  return (
    <button
      type="button"
      onClick={() => onToggle(column)}
      aria-label={`Sort by ${label}${active ? (sortDir === "desc" ? " (descending)" : " (ascending)") : ""}`}
      className="ml-auto inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      {label}
      <Icon className={cn("size-3", !active && "opacity-50")} aria-hidden />
    </button>
  );
}

function isRowClickIgnored(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest(
      "a,button,input,select,textarea,[role='menuitem'],[role='menu'],[role='dialog'],[data-no-row-click]",
    ) !== null
  );
}

function defaultCompare(a: AgentReportRow, b: AgentReportRow): number {
  return (
    b.conversions - a.conversions ||
    b.activities_total - a.activities_total ||
    a.agent_id - b.agent_id
  );
}

export function PerUserTable({
  rows,
  isLoading,
  error,
  onRetry,
  period,
  onPeriodChange,
  defaultPeriod = "last_30",
}: PerUserTableProps) {
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [pageSize, setPageSize] = useState<number>(readStoredPageSize);
  const [page, setPage] = useState<number>(1);
  const [pageInput, setPageInput] = useState<string>("1");
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const visibleRows = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (q && !`${row.display_name} ${row.agent_code}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    if (sortKey === null) return filtered;
    const valueOf = (row: AgentReportRow): number | null => {
      switch (sortKey) {
        case "activities":
          return row.activities_total;
        case "claimed":
          return row.leads_claimed;
        case "won":
          return row.conversions;
        case "rate":
          return convRate(row);
      }
    };
    return [...filtered].sort((a, b) => {
      const av = valueOf(a);
      const bv = valueOf(b);
      if (av === null && bv === null) return defaultCompare(a, b);
      if (av === null) return 1;
      if (bv === null) return -1;
      if (av !== bv) return sortDir === "desc" ? bv - av : av - bv;
      return defaultCompare(a, b);
    });
  }, [rows, debouncedQuery, sortKey, sortDir]);

  const summary = useMemo(() => {
    let activities = 0;
    let claimed = 0;
    let won = 0;
    let activeAgents = 0;
    let calls = 0;
    let emails = 0;
    let visits = 0;
    let meetings = 0;
    for (const row of rows) {
      activities += row.activities_total;
      claimed += row.leads_claimed;
      won += row.conversions;
      if (row.activities_total > 0) activeAgents += 1;
      calls += row.breakdown.call;
      emails += row.breakdown.email;
      visits += row.breakdown.visit;
      meetings += row.breakdown.meeting;
    }
    const pooledRate = claimed > 0 ? `${((won / claimed) * 100).toFixed(1)}%` : "—";
    return {
      activities,
      claimed,
      won,
      activeAgents,
      pooledRate,
      mixText: `C ${calls} · E ${emails} · V ${visits} · M ${meetings}`,
    };
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
    setPageInput("1");
  }, [debouncedQuery, sortKey, sortDir, period]);

  useEffect(() => {
    setPageInput(String(safePage));
  }, [safePage]);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return visibleRows.slice(start, start + pageSize);
  }, [visibleRows, safePage, pageSize]);

  const rangeStart = visibleRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, visibleRows.length);

  const trimmedQuery = debouncedQuery.trim();
  const periodChanged = period !== undefined && period !== defaultPeriod;
  const isActive =
    query.trim() !== "" || sortKey !== null || expandedIds.size > 0 || periodChanged;

  const countLabel =
    error || (isLoading && rows.length === 0)
      ? "—"
      : trimmedQuery !== ""
        ? `${visibleRows.length} of ${rows.length} ${rows.length === 1 ? "agent" : "agents"}`
        : `${rows.length} ${rows.length === 1 ? "agent" : "agents"}`;

  function resetControls() {
    setQuery("");
    setDebouncedQuery("");
    setSortKey(null);
    setSortDir("desc");
    setExpandedIds(new Set());
    if (periodChanged && onPeriodChange) {
      onPeriodChange(defaultPeriod);
    }
  }

  function toggleSort(column: SortKey) {
    if (sortKey !== column) {
      setSortKey(column);
      setSortDir("desc");
      return;
    }
    if (sortDir === "desc") {
      setSortDir("asc");
      return;
    }
    setSortKey(null);
    setSortDir("desc");
  }

  function toggleExpand(agentId: number) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(agentId)) next.delete(agentId);
      else next.add(agentId);
      return next;
    });
  }

  const allExpanded =
    pagedRows.length > 0 && pagedRows.every((row) => expandedIds.has(row.agent_id));

  function toggleAll() {
    if (allExpanded) setExpandedIds(new Set());
    else setExpandedIds(new Set(pagedRows.map((row) => row.agent_id)));
  }

  function handlePageSizeChange(nextValue: string) {
    const next = Number(nextValue);
    if (!(PAGE_SIZE_OPTIONS as readonly number[]).includes(next)) return;
    setPageSize(next);
    setPage(1);
    setPageInput("1");
    try {
      window.localStorage.setItem(ROWS_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors.
    }
  }

  function commitPageInput() {
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isNaN(parsed)) {
      setPageInput(String(safePage));
      return;
    }
    const clamped = Math.max(1, Math.min(totalPages, parsed));
    setPage(clamped);
    setPageInput(String(clamped));
  }

  return (
    <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 p-2 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Agent Report</h1>
            {!isLoading || rows.length > 0 ? (
              <span
                className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground"
                aria-live="polite"
              >
                {countLabel}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            Track individual agent outreach, claimed leads, and conversion performance.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {period !== undefined && onPeriodChange ? (
            <PeriodSelect
              value={period}
              options={PERIOD_OPTIONS}
              onChange={(value) => onPeriodChange(value as ReportPeriod)}
            />
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            onClick={onRetry}
            disabled={isLoading}
            aria-label="Refresh agent report"
            title="Refresh"
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
          </Button>
        </div>
      </div>

      {isLoading && rows.length === 0 ? (
        <div className="flex flex-col gap-4" aria-label="Loading report">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-20 w-full rounded-xl" />
          </div>
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      ) : error && rows.length === 0 ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-5"
        >
          <p className="flex items-center gap-2 text-sm font-semibold">
            <CircleAlert className="size-4 text-destructive" aria-hidden />
            Could not load the report.
          </p>
          <p className="text-xs text-muted-foreground">{error}</p>
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={onRetry}>
            <RefreshCw className="size-3.5" aria-hidden />
            Try again
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersRound className="size-5" />
            </EmptyMedia>
            <EmptyTitle>No agent activity</EmptyTitle>
            <EmptyDescription>
              No activities, claims, or conversions fall inside this period.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div
          aria-busy={isLoading}
          className={cn("flex min-w-0 flex-col gap-4", isLoading && "opacity-70")}
        >
          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2.5"
            >
              <p className="text-xs text-destructive">{error}</p>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={onRetry}>
                <RefreshCw className="size-3.5" aria-hidden />
                Retry
              </Button>
            </div>
          ) : null}

          {/* Flat KPI strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Report summary">
            <div className="min-w-0 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Agents
              </p>
              <p className="mt-1.5 text-xl font-semibold tabular-nums">{rows.length}</p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {summary.activeAgents} with activity
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Activities
              </p>
              <p className="mt-1.5 text-xl font-semibold tabular-nums">{summary.activities}</p>
              <p
                className="mt-1 truncate text-xs text-muted-foreground tabular-nums"
                title={summary.mixText}
              >
                {summary.mixText}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Leads claimed
              </p>
              <p className="mt-1.5 text-xl font-semibold tabular-nums">{summary.claimed}</p>
              <p className="mt-1 text-xs text-muted-foreground">Selected period</p>
            </div>
            <div className="min-w-0 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Conversions
              </p>
              <p className="mt-1.5 text-xl font-semibold tabular-nums">{summary.won}</p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                Pooled conv. rate: {summary.pooledRate}
              </p>
            </div>
          </div>

          <div className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
            <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search agents…"
                  aria-label="Search agents by name or code"
                  className="h-8 bg-background pr-7 pl-8 text-xs"
                />
                {query !== "" ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                ) : null}
              </div>

              <div className="flex w-full flex-wrap items-center gap-1.5 sm:ml-auto sm:w-auto">
                {pagedRows.length > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-pressed={allExpanded}
                    onClick={toggleAll}
                    className={cn(
                      "h-8 gap-1.5 bg-background px-2.5 text-xs font-normal",
                      allExpanded
                        ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                        : "text-muted-foreground",
                    )}
                  >
                    <ChevronsUpDown className="size-3.5" aria-hidden />
                    {allExpanded ? "Collapse all" : "Expand all"}
                  </Button>
                ) : null}

                {isActive ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={resetControls}
                    className="h-8 gap-1 px-2 text-xs text-muted-foreground"
                  >
                    <RotateCcw className="size-3" aria-hidden />
                    Reset
                  </Button>
                ) : null}
              </div>
            </div>

            {visibleRows.length === 0 ? (
              <div className="p-6">
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <SearchX className="size-5" />
                    </EmptyMedia>
                    <EmptyTitle>{`No agents match ‘${trimmedQuery}’`}</EmptyTitle>
                    <EmptyDescription>Try a different search or clear the filter.</EmptyDescription>
                    <Button type="button" variant="outline" size="sm" onClick={resetControls}>
                      Reset
                    </Button>
                  </EmptyHeader>
                </Empty>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border/50 px-4 py-2">
                <ul
                  aria-label="Channel colours"
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
                >
                  {KIND_META.map(({ key, label, bar }) => (
                    <li key={key} className="inline-flex items-center gap-1.5">
                      <span
                        className={cn("size-2 shrink-0 rounded-full", bar)}
                        aria-hidden
                      />
                      {label}
                    </li>
                  ))}
                </ul>
                <span className="text-xs text-muted-foreground tabular-nums lg:hidden">
                  {countLabel}
                </span>
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <Table className="[&_th:first-child]:pl-4 [&_td:first-child]:pl-4 [&_th:last-child]:pr-4 [&_td:last-child]:pr-4">
                  <TableHeader>
                    <TableRow className="bg-muted/35 hover:bg-muted/35">
                      <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Agent
                      </TableHead>
                      {SORT_COLUMNS.map(({ key, label }) => (
                        <TableHead
                          key={key}
                          aria-sort={
                            sortKey === key
                              ? sortDir === "desc"
                                ? "descending"
                                : "ascending"
                              : "none"
                          }
                          className="py-2.5 text-right tabular-nums"
                        >
                          <SortHeaderButton
                            label={label}
                            column={key}
                            sortKey={sortKey}
                            sortDir={sortDir}
                            onToggle={toggleSort}
                          />
                        </TableHead>
                      ))}
                      <TableHead className="py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider whitespace-nowrap text-muted-foreground tabular-nums">
                        Last activity
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedRows.map((row) => {
                      const expanded = expandedIds.has(row.agent_id);
                      const rate = convRate(row);
                      return (
                        <Fragment key={row.agent_id}>
                          <TableRow
                            className="cursor-pointer transition-colors hover:bg-muted/30"
                            onClick={(event) => {
                              if (isRowClickIgnored(event.target)) return;
                              router.push(
                                `/customer-activation/telemarketing/telemarketing-agent-report/${row.agent_id}`,
                              );
                            }}
                          >
                            <TableCell className="min-w-0 py-2.5">
                              <span className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  data-no-row-click
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleExpand(row.agent_id);
                                  }}
                                  aria-expanded={expanded}
                                  aria-controls={`breakdown-${row.agent_id}`}
                                  aria-label={`${expanded ? "Collapse" : "Expand"} channel breakdown for ${row.display_name}`}
                                  title={`${expanded ? "Collapse" : "Expand"} breakdown`}
                                  className="rounded p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                                >
                                  <ChevronDown
                                    className={cn(
                                      "size-4 shrink-0 text-muted-foreground transition-transform",
                                      expanded && "rotate-180",
                                    )}
                                  />
                                </button>
                                <Link
                                  href={`/customer-activation/telemarketing/telemarketing-agent-report/${row.agent_id}`}
                                  onClick={(e) => e.stopPropagation()}
                                  title={`${row.display_name} (${row.agent_code})`}
                                  aria-label={`Open history for ${row.display_name}, ${row.agent_code}`}
                                  className="block max-w-48 truncate text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 sm:max-w-56"
                                >
                                  {row.display_name}
                                </Link>
                              </span>
                              <span className="block pl-6 font-mono text-xs text-muted-foreground">
                                {row.agent_code}
                              </span>
                            </TableCell>
                            <TableCell className="py-2.5 text-right tabular-nums">
                              <span className="font-semibold tabular-nums">
                                {row.activities_total}
                              </span>
                              <span
                                className="block text-xs text-muted-foreground tabular-nums"
                                title={compactSummary(row)}
                              >
                                {compactSummary(row)}
                              </span>
                              <DistributionBar row={row} />
                            </TableCell>
                            <TableCell className="py-2.5 text-right text-sm tabular-nums">
                              {row.leads_claimed}
                            </TableCell>
                            <TableCell className="py-2.5 text-right tabular-nums">
                              <StatusPill tone={row.conversions > 0 ? "success" : "neutral"}>
                                <span className="tabular-nums">{row.conversions}</span>
                              </StatusPill>
                            </TableCell>
                            <TableCell className="py-2.5 text-right text-sm text-muted-foreground tabular-nums">
                              {rate === null ? "—" : `${(rate * 100).toFixed(1)}%`}
                            </TableCell>
                            <TableCell className="py-2.5 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                              {formatDbDateTime(row.last_activity_at)}
                            </TableCell>
                          </TableRow>
                          <TableRow
                            id={`breakdown-${row.agent_id}`}
                            hidden={!expanded}
                            aria-label={`Channel breakdown for ${row.display_name}`}
                          >
                            <TableCell colSpan={6} className="bg-muted/25 py-2.5">
                              <BreakdownDetail row={row} />
                            </TableCell>
                          </TableRow>
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile card fallback */}
              <ul className="divide-y divide-border md:hidden">
                {pagedRows.map((row) => {
                  const expanded = expandedIds.has(row.agent_id);
                  const rate = convRate(row);
                  return (
                    <li key={row.agent_id} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/customer-activation/telemarketing/telemarketing-agent-report/${row.agent_id}`}
                            className="text-sm font-medium break-words underline-offset-4 hover:underline"
                          >
                            {row.display_name}
                          </Link>
                          <p className="font-mono text-xs text-muted-foreground">
                            {row.agent_code}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <StatusPill tone={row.conversions > 0 ? "success" : "neutral"}>
                            <span className="tabular-nums">{row.conversions} won</span>
                          </StatusPill>
                          <button
                            type="button"
                            onClick={() => toggleExpand(row.agent_id)}
                            aria-expanded={expanded}
                            aria-label={`${expanded ? "Collapse" : "Expand"} breakdown for ${row.display_name}`}
                            className="rounded p-1 text-muted-foreground hover:bg-muted"
                          >
                            <ChevronDown
                              className={cn(
                                "size-4 transition-transform",
                                expanded && "rotate-180",
                              )}
                            />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <span className="text-muted-foreground">Activities</span>
                          <p className="font-semibold tabular-nums">{row.activities_total}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Claimed</span>
                          <p className="font-semibold tabular-nums">{row.leads_claimed}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Conv. rate</span>
                          <p className="font-semibold tabular-nums">
                            {rate === null ? "—" : `${(rate * 100).toFixed(1)}%`}
                          </p>
                        </div>
                      </div>
                      <DistributionBar row={row} />
                      <p className="mt-2 text-xs text-muted-foreground tabular-nums">
                        Last active: {formatDbDateTime(row.last_activity_at)}
                      </p>
                      {expanded ? (
                        <div className="mt-2 border-t border-border/50 pt-2">
                          <BreakdownDetail row={row} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              {/* Uniform pagination footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
                <p className="text-xs tabular-nums text-muted-foreground">
                  Showing {rangeStart}–{rangeEnd} of {visibleRows.length}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Rows per page</span>
                    <Select value={String(pageSize)} onValueChange={handlePageSizeChange}>
                      <SelectTrigger className="h-8 w-[72px] px-2 text-xs" aria-label="Rows per page">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {PAGE_SIZE_OPTIONS.map((size) => (
                          <SelectItem key={size} value={String(size)} className="text-xs tabular-nums">
                            {size}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {totalPages > 1 && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        aria-label="Previous page"
                      >
                        <ChevronLeft className="size-3.5" aria-hidden />
                      </Button>
                      <Input
                        aria-label="Page number"
                        inputMode="numeric"
                        value={pageInput}
                        onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ""))}
                        onBlur={commitPageInput}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitPageInput();
                        }}
                        className="h-8 w-12 text-center text-xs tabular-nums"
                      />
                      <span className="px-1 text-xs tabular-nums text-muted-foreground">
                        of {totalPages}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8"
                        disabled={safePage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        aria-label="Next page"
                      >
                        <ChevronRight className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
