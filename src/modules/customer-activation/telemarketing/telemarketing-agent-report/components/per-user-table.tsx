"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  User,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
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
import {
  PERIOD_OPTIONS,
  type AgentReportRow,
  type ReportPeriod,
} from "../types/report.schema";

interface PerUserTableProps {
  rows: AgentReportRow[];
  meAgentId?: number | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  period?: ReportPeriod;
  onPeriodChange?: (period: ReportPeriod) => void;
  defaultPeriod?: ReportPeriod;
}

type SortKey = "activities" | "claimed" | "conversions" | "convRate";
type SortDir = "asc" | "desc";
type ActivityFilter = "all" | "active" | "quiet";

const ROWS_STORAGE_KEY = "tm.agent-report.rows";
const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

const PERIOD_SHORT_LABEL: Record<ReportPeriod, string> = {
  mtd: "MTD",
  last_30: "30d",
  last_90: "90d",
};

const KIND_META = [
  { key: "call", label: "Calls", short: "C", Icon: Phone, bar: "bg-primary", color: "var(--color-primary)" },
  { key: "email", label: "Emails", short: "E", Icon: Mail, bar: "bg-info", color: "var(--color-info)" },
  { key: "visit", label: "Visits", short: "V", Icon: MapPin, bar: "bg-success", color: "var(--color-success)" },
  { key: "meeting", label: "Meetings", short: "M", Icon: Users, bar: "bg-warning", color: "var(--color-warning)" },
] as const;

const SORT_COLUMNS: ReadonlyArray<{ key: SortKey; label: string }> = [
  { key: "activities", label: "Outreach" },
  { key: "claimed", label: "Claimed" },
  { key: "conversions", label: "Won" },
  { key: "convRate", label: "Conv. rate" },
];

const OUTREACH_CHART_CONFIG = {
  call: { label: "Calls", color: "var(--color-primary)" },
  email: { label: "Emails", color: "var(--color-info)" },
  visit: { label: "Visits", color: "var(--color-success)" },
  meeting: { label: "Meetings", color: "var(--color-warning)" },
} satisfies ChartConfig;

function readStoredPageSize(): number {
  if (typeof window === "undefined") return 10;
  try {
    const raw = Number(window.localStorage.getItem(ROWS_STORAGE_KEY));
    if ((PAGE_SIZE_OPTIONS as readonly number[]).includes(raw)) return raw;
  } catch {
    // Ignore storage errors.
  }
  return 10;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function shortAgentLabel(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const label = `${parts[0]} ${parts[parts.length - 1][0]}.`;
    return label.length > 15 ? `${label.slice(0, 14)}…` : label;
  }
  return name.length > 15 ? `${name.slice(0, 14)}…` : name;
}

function breakdownTooltip(row: AgentReportRow): string {
  return KIND_META.map(({ key, label }) => `${label}: ${row.breakdown[key]}`).join(" · ");
}

function convRate(row: AgentReportRow): number | null {
  if (row.leads_claimed <= 0) return null;
  return row.conversions / row.leads_claimed;
}

function formatDbDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const iso = value.includes("T") ? value : value.replace(" ", "T");
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(iso);
  const date = new Date(hasZone ? iso : `${iso}+08:00`);
  return Number.isNaN(date.getTime()) ? "—" : formatSharedDateTime(date);
}

function MicroMixBar({ row }: { row: AgentReportRow }) {
  if (row.activities_total <= 0) return null;
  return (
    <span
      className="mt-1 flex h-1.5 w-24 gap-px overflow-hidden rounded-full bg-muted ml-auto"
      role="img"
      aria-label={breakdownTooltip(row)}
      title={breakdownTooltip(row)}
    >
      {KIND_META.map(({ key, bar }) =>
        row.breakdown[key] > 0 ? (
          <span
            key={key}
            className={bar}
            style={{ width: `${(row.breakdown[key] / row.activities_total) * 100}%` }}
          />
        ) : null,
      )}
    </span>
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

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function PerUserTable({
  rows,
  meAgentId = null,
  isLoading,
  error,
  onRetry,
  period,
  onPeriodChange,
  defaultPeriod = "last_30",
}: PerUserTableProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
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

  const trimmedQuery = debouncedQuery.trim();
  const activeAgentCount = useMemo(
    () => rows.filter((r) => r.activities_total > 0).length,
    [rows],
  );
  const quietAgentCount = rows.length - activeAgentCount;

  const visibleRows = useMemo(() => {
    const needle = trimmedQuery.toLowerCase();
    const filtered = rows.filter((row) => {
      if (activityFilter === "active" && row.activities_total <= 0) return false;
      if (activityFilter === "quiet" && row.activities_total > 0) return false;
      if (!needle) return true;
      return (
        row.display_name.toLowerCase().includes(needle) ||
        row.agent_code.toLowerCase().includes(needle)
      );
    });
    const list = [...filtered];
    if (!sortKey) {
      list.sort(defaultCompare);
      return list;
    }
    const dir = sortDir === "desc" ? -1 : 1;
    list.sort((a, b) => {
      if (sortKey === "convRate") {
        const ra = convRate(a);
        const rb = convRate(b);
        if (ra === null && rb === null) return defaultCompare(a, b);
        if (ra === null) return 1;
        if (rb === null) return -1;
        return dir * (ra - rb) || defaultCompare(a, b);
      }
      const va =
        sortKey === "activities"
          ? a.activities_total
          : sortKey === "claimed"
            ? a.leads_claimed
            : a.conversions;
      const vb =
        sortKey === "activities"
          ? b.activities_total
          : sortKey === "claimed"
            ? b.leads_claimed
            : b.conversions;
      return dir * (va - vb) || defaultCompare(a, b);
    });
    return list;
  }, [rows, trimmedQuery, activityFilter, sortKey, sortDir]);

  const summary = useMemo(() => {
    let activities = 0;
    let claimed = 0;
    let won = 0;
    const totals = { call: 0, email: 0, visit: 0, meeting: 0 };
    for (const row of rows) {
      activities += row.activities_total;
      claimed += row.leads_claimed;
      won += row.conversions;
      totals.call += row.breakdown.call;
      totals.email += row.breakdown.email;
      totals.visit += row.breakdown.visit;
      totals.meeting += row.breakdown.meeting;
    }
    const pooledRate = claimed > 0 ? `${((won / claimed) * 100).toFixed(1)}%` : "—";
    return { activities, claimed, won, totals, pooledRate };
  }, [rows]);

  const topOutreachChart = useMemo(() => {
    return [...rows]
      .filter((r) => r.activities_total > 0)
      .sort((a, b) => b.activities_total - a.activities_total || b.conversions - a.conversions)
      .slice(0, 7)
      .map((r) => ({
        agentId: r.agent_id,
        fullName: r.display_name,
        name: shortAgentLabel(r.display_name),
        call: r.breakdown.call,
        email: r.breakdown.email,
        visit: r.breakdown.visit,
        meeting: r.breakdown.meeting,
        total: r.activities_total,
        won: r.conversions,
      }));
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
    setPageInput("1");
  }, [trimmedQuery, activityFilter, sortKey, sortDir, period]);

  useEffect(() => {
    setPageInput(String(safePage));
  }, [safePage]);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return visibleRows.slice(start, start + pageSize);
  }, [visibleRows, safePage, pageSize]);

  const rangeStart = visibleRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, visibleRows.length);

  const isFiltered = query.trim() !== "" || activityFilter !== "all" || sortKey !== null;

  function resetControls() {
    setQuery("");
    setDebouncedQuery("");
    setActivityFilter("all");
    setSortKey(null);
    setSortDir("desc");
    setPage(1);
    setPageInput("1");
    if (period !== undefined && period !== defaultPeriod && onPeriodChange) {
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

  function exportCsv() {
    const header = [
      "Agent",
      "Code",
      "Calls",
      "Emails",
      "Visits",
      "Meetings",
      "Total outreach",
      "Leads claimed",
      "Deals won",
      "Conversion rate",
      "Last activity",
    ];
    const lines = [
      header.map(csvCell).join(","),
      ...visibleRows.map((row) => {
        const rate = convRate(row);
        return [
          row.display_name,
          row.agent_code,
          row.breakdown.call,
          row.breakdown.email,
          row.breakdown.visit,
          row.breakdown.meeting,
          row.activities_total,
          row.leads_claimed,
          row.conversions,
          rate === null ? "" : `${(rate * 100).toFixed(1)}%`,
          row.last_activity_at ?? "",
        ]
          .map(csvCell)
          .join(",");
      }),
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Manila" });
    link.href = url;
    link.download = `agent-report-${period ?? "period"}-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-xl font-semibold tracking-tight">Agent Report</h1>
          <p className="text-sm text-muted-foreground">
            Compare outreach volume, channel mix, claims, and conversions across the team.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {meAgentId != null ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-2.5 text-xs"
            >
              <Link href={`/customer-activation/telemarketing/telemarketing-agent-report/${meAgentId}`}>
                <User className="size-3.5" aria-hidden />
                My report
              </Link>
            </Button>
          ) : null}
          {period !== undefined && onPeriodChange ? (
            <div
              role="group"
              aria-label="Report period"
              className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5"
            >
              {PERIOD_OPTIONS.map((opt) => {
                const active = period === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    disabled={isLoading}
                    title={opt.label}
                    onClick={() => onPeriodChange(opt.value)}
                    className={cn(
                      "h-7 rounded-md px-2.5 text-xs font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                      active
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {PERIOD_SHORT_LABEL[opt.value]}
                  </button>
                );
              })}
            </div>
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
          <Skeleton className="h-24 w-full rounded-xl" />
          <div className="grid gap-4 lg:grid-cols-12">
            <Skeleton className="h-64 w-full rounded-xl lg:col-span-8" />
            <Skeleton className="h-64 w-full rounded-xl lg:col-span-4" />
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
        <div className="rounded-xl border border-border/60 bg-card shadow-xs">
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
        </div>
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

          {/* Unified 4-metric headline strip (one cohesive surface instead of 4 generic cards) */}
          <div
            className="grid grid-cols-2 divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs sm:grid-cols-4 sm:divide-x sm:divide-y-0"
            aria-label="Report summary"
          >
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Active agents</p>
              <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">
                {activeAgentCount}
                <span className="ml-1 text-sm font-normal text-muted-foreground">
                  / {rows.length}
                </span>
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Total outreach</p>
              <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">
                {summary.activities.toLocaleString()}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Leads claimed</p>
              <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">
                {summary.claimed.toLocaleString()}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Deals won</p>
              <p className="mt-1.5 flex items-baseline gap-2 text-2xl font-semibold tracking-tight tabular-nums">
                <span>{summary.won.toLocaleString()}</span>
                <span className="text-xs font-medium text-muted-foreground">
                  {summary.pooledRate} rate
                </span>
              </p>
            </div>
          </div>

          {/* Analytics Row: Top agents outreach chart (8 cols) + Team channel mix (4 cols) */}
          <div className="grid min-w-0 gap-4 lg:grid-cols-12">
            <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold leading-none">Outreach by agent</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Top active agents stacked by channel.
                  </p>
                </div>
                <ul className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                  {KIND_META.map(({ key, label, bar }) => (
                    <li key={key} className="inline-flex items-center gap-1.5">
                      <span className={cn("size-2 shrink-0 rounded-xs", bar)} aria-hidden />
                      {label}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex-1 p-4">
                {topOutreachChart.length === 0 ? (
                  <div className="flex h-[210px] items-center justify-center text-xs text-muted-foreground">
                    No recorded outreach in this period.
                  </div>
                ) : (
                  <ChartContainer
                    config={OUTREACH_CHART_CONFIG}
                    className="aspect-auto h-[220px] w-full"
                  >
                    <BarChart
                      data={topOutreachChart}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                      barCategoryGap="24%"
                      onClick={(state) => {
                        const idx = typeof state?.activeTooltipIndex === "number" ? state.activeTooltipIndex : -1;
                        const hit = idx >= 0 ? topOutreachChart[idx] : undefined;
                        if (hit) {
                          router.push(
                            `/customer-activation/telemarketing/telemarketing-agent-report/${hit.agentId}`,
                          );
                        }
                      }}
                      className="cursor-pointer"
                    >
                      <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11 }}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={108}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11 }}
                      />
                      <ChartTooltip
                        cursor={{ fill: "var(--color-muted)", opacity: 0.4 }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const item = payload[0]?.payload as (typeof topOutreachChart)[number] | undefined;
                          if (!item) return null;
                          return (
                            <div className="rounded-lg border border-border/70 bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                              <p className="font-semibold">{item.fullName}</p>
                              <div className="mt-1.5 space-y-0.5 tabular-nums text-muted-foreground">
                                {KIND_META.map(({ key, label }) => (
                                  <p key={key} className="flex items-center justify-between gap-4">
                                    <span>{label}</span>
                                    <span className="font-medium text-foreground">{item[key]}</span>
                                  </p>
                                ))}
                                <p className="mt-1 flex items-center justify-between gap-4 border-t border-border/50 pt-1">
                                  <span>Total outreach</span>
                                  <span className="font-semibold text-foreground">{item.total}</span>
                                </p>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar dataKey="call" stackId="a" fill="var(--color-primary)" maxBarSize={22} />
                      <Bar dataKey="email" stackId="a" fill="var(--color-info)" maxBarSize={22} />
                      <Bar dataKey="visit" stackId="a" fill="var(--color-success)" maxBarSize={22} />
                      <Bar
                        dataKey="meeting"
                        stackId="a"
                        fill="var(--color-warning)"
                        radius={[0, 4, 4, 0]}
                        maxBarSize={22}
                      />
                    </BarChart>
                  </ChartContainer>
                )}
              </div>
            </section>

            <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs lg:col-span-4">
              <div className="border-b border-border/60 bg-muted/20 px-4 py-2.5">
                <h2 className="text-sm font-semibold leading-none">Channel mix</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Share of team touches by type.
                </p>
              </div>
              <div className="flex flex-1 flex-col justify-center gap-3.5 p-4">
                {KIND_META.map(({ key, label, Icon, bar }) => {
                  const count = summary.totals[key];
                  const pct = summary.activities > 0 ? (count / summary.activities) * 100 : 0;
                  return (
                    <div key={key} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 font-medium text-foreground">
                          <Icon className="size-3.5 text-muted-foreground" aria-hidden />
                          {label}
                        </span>
                        <span className="tabular-nums">
                          <span className="font-semibold text-foreground">
                            {count.toLocaleString()}
                          </span>
                          <span className="ml-1.5 text-muted-foreground">{pct.toFixed(0)}%</span>
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted/70">
                        <div
                          className={cn("h-full rounded-full transition-all", bar)}
                          style={{ width: `${count > 0 ? Math.max(2, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Agent Roster Table */}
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
                  placeholder="Search agent or code…"
                  aria-label="Search agents by name or code"
                  className="h-8 bg-background pr-7 pl-8 text-xs"
                />
                {query !== "" ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                ) : null}
              </div>

              <div
                role="group"
                aria-label="Filter agents by activity"
                className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5"
              >
                {(
                  [
                    { key: "all", label: "All", count: rows.length },
                    { key: "active", label: "Active", count: activeAgentCount },
                    { key: "quiet", label: "No activity", count: quietAgentCount },
                  ] as const
                ).map((opt) => {
                  const active = activityFilter === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setActivityFilter(opt.key)}
                      className={cn(
                        "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        active
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span>{opt.label}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] leading-none font-medium tabular-nums text-muted-foreground">
                        {opt.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                {isFiltered ? (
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
                {visibleRows.length > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={exportCsv}
                    className="h-8 gap-1.5 bg-background px-2.5 text-xs"
                  >
                    <Download className="size-3.5" aria-hidden />
                    Export CSV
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
                    <EmptyTitle>
                      {trimmedQuery ? `No agents match ‘${trimmedQuery}’` : "No matching agents"}
                    </EmptyTitle>
                    <EmptyDescription>Try a different search or clear your filter.</EmptyDescription>
                    <Button type="button" variant="outline" size="sm" onClick={resetControls}>
                      Reset
                    </Button>
                  </EmptyHeader>
                </Empty>
              </div>
            ) : (
              <>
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
                        <TableHead className="py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider whitespace-nowrap text-muted-foreground">
                          Last activity
                        </TableHead>
                        <TableHead className="w-20 py-2.5 text-right">
                          <span className="sr-only">Open</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedRows.map((row) => {
                        const rate = convRate(row);
                        const href = `/customer-activation/telemarketing/telemarketing-agent-report/${row.agent_id}`;
                        return (
                          <TableRow
                            key={row.agent_id}
                            className="group cursor-pointer transition-colors hover:bg-muted/35"
                            onClick={(event) => {
                              if (isRowClickIgnored(event.target)) return;
                              router.push(href);
                            }}
                          >
                            <TableCell className="py-3">
                              <div className="flex min-w-0 items-center gap-3">
                                <span
                                  aria-hidden
                                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground"
                                >
                                  {initialsOf(row.display_name)}
                                </span>
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className="block max-w-52 truncate text-sm font-medium text-foreground"
                                      title={row.display_name}
                                    >
                                      {row.display_name}
                                    </span>
                                    {meAgentId === row.agent_id ? (
                                      <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                        You
                                      </span>
                                    ) : null}
                                  </div>
                                  <span className="block font-mono text-[11px] text-muted-foreground">
                                    {row.agent_code}
                                  </span>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="py-3 text-right tabular-nums">
                              <span
                                className="text-sm font-semibold text-foreground"
                                title={breakdownTooltip(row)}
                              >
                                {row.activities_total.toLocaleString()}
                              </span>
                              <MicroMixBar row={row} />
                            </TableCell>
                            <TableCell className="py-3 text-right text-sm tabular-nums text-foreground">
                              {row.leads_claimed.toLocaleString()}
                            </TableCell>
                            <TableCell className="py-3 text-right tabular-nums">
                              <span
                                className={cn(
                                  "text-sm font-semibold",
                                  row.conversions > 0 ? "text-success" : "text-muted-foreground/60",
                                )}
                              >
                                {row.conversions}
                              </span>
                            </TableCell>
                            <TableCell className="py-3 text-right text-xs tabular-nums text-muted-foreground">
                              {rate === null ? "—" : `${(rate * 100).toFixed(1)}%`}
                            </TableCell>
                            <TableCell className="whitespace-nowrap py-3 text-right text-xs tabular-nums text-muted-foreground">
                              {formatDbDateTime(row.last_activity_at)}
                            </TableCell>
                            <TableCell className="py-3 text-right">
                              <Link
                                href={href}
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`Open history for ${row.display_name}`}
                                className="inline-flex h-7 items-center gap-1 rounded-md bg-primary/10 px-2 text-xs font-medium text-primary opacity-0 transition-opacity hover:bg-primary hover:text-primary-foreground group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                              >
                                View
                                <ArrowUpRight className="size-3" aria-hidden />
                              </Link>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile card fallback */}
                <ul className="divide-y divide-border md:hidden">
                  {pagedRows.map((row) => {
                    const rate = convRate(row);
                    const href = `/customer-activation/telemarketing/telemarketing-agent-report/${row.agent_id}`;
                    return (
                      <li
                        key={row.agent_id}
                        onClick={() => router.push(href)}
                        className="cursor-pointer space-y-2.5 p-4 transition-colors hover:bg-muted/30"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              aria-hidden
                              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground"
                            >
                              {initialsOf(row.display_name)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{row.display_name}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {row.agent_code}
                              </p>
                            </div>
                          </div>
                          <span
                            className={cn(
                              "text-xs font-semibold tabular-nums",
                              row.conversions > 0 ? "text-success" : "text-muted-foreground",
                            )}
                          >
                            {row.conversions} won
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div>
                            <span className="text-muted-foreground">Outreach</span>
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
                        <p className="text-xs text-muted-foreground tabular-nums">
                          Last active: {formatDbDateTime(row.last_activity_at)}
                        </p>
                      </li>
                    );
                  })}
                </ul>

                {/* QA.MD §11 always-visible pagination footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
                  <p className="text-xs tabular-nums text-muted-foreground">
                    Showing {rangeStart}–{rangeEnd} of {visibleRows.length}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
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
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        aria-label="Previous page"
                      >
                        <ChevronLeft className="size-4" aria-hidden />
                      </Button>
                      <Input
                        aria-label="Page number"
                        inputMode="numeric"
                        value={pageInput}
                        disabled={totalPages <= 1}
                        onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ""))}
                        onBlur={commitPageInput}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitPageInput();
                        }}
                        className="h-8 w-12 text-center text-xs tabular-nums"
                      />
                      <span className="text-xs tabular-nums text-muted-foreground">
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
                        <ChevronRight className="size-4" aria-hidden />
                      </Button>
                    </div>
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
