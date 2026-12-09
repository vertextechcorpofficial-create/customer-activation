"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock,
  Gauge,
  Layers,
  Lightbulb,
  Minus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Users,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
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
import { stageColor } from "./stage-tone";
import { usePipelineHealth } from "../hooks/use-pipeline-health";
import {
  PERIOD_OPTIONS,
  type HealthInsight,
  type Period,
  type PipelineHealth,
  type StageHealth,
} from "../types/report.schema";

type Verdict = "healthy" | "at risk" | "critical";

const DEFAULT_PERIOD: Period = 30;
const STUCK_ROWS_STORAGE_KEY = "tm.pipeline-health.stuck.rows";
const PAGE_SIZE_OPTIONS = [5, 10, 25] as const;

const VERDICT_LABEL: Record<Verdict, string> = {
  healthy: "Healthy",
  "at risk": "At risk",
  critical: "Critical",
};

const VERDICT_PILL: Record<Verdict, string> = {
  healthy: "border-success/25 bg-success/10 text-success",
  "at risk": "border-warning/25 bg-warning/10 text-warning",
  critical: "border-destructive/25 bg-destructive/10 text-destructive",
};

const VERDICT_DOT: Record<Verdict, string> = {
  healthy: "bg-success",
  "at risk": "bg-warning",
  critical: "bg-destructive",
};

const VERDICT_SENTENCE: Record<Verdict, string> = {
  healthy: "Leads are moving steadily through the pipeline.",
  "at risk": "A few leads need follow-up to keep stages moving.",
  critical: "Several leads are stalled and need immediate follow-up.",
};

function deriveVerdict(stuckShare: number): Verdict {
  if (stuckShare >= 20) return "critical";
  if (stuckShare >= 10) return "at risk";
  return "healthy";
}

function readStoredPageSize(): number {
  if (typeof window === "undefined") return 5;
  try {
    const raw = Number(window.localStorage.getItem(STUCK_ROWS_STORAGE_KEY));
    if ((PAGE_SIZE_OPTIONS as readonly number[]).includes(raw)) return raw;
  } catch {
    // Ignore storage read errors in restricted environments.
  }
  return 5;
}

const STATUS_TITLE_ID = "pipeline-health-status-title";
const STUCK_TITLE_ID = "pipeline-health-stuck-title";
const FUNNEL_TITLE_ID = "pipeline-health-funnel-title";
const AGEING_TITLE_ID = "pipeline-health-ageing-title";
const INSIGHTS_TITLE_ID = "pipeline-health-insights-title";

function DeltaLine({ delta }: { delta: number | null | undefined }) {
  if (delta === null || delta === undefined) return null;
  if (delta === 0) {
    return (
      <p className="mt-2 flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
          <Minus className="size-3" aria-hidden />
          0.0%
        </span>
        <span className="text-[11px] text-muted-foreground">vs prior period</span>
      </p>
    );
  }
  const down = delta < 0;
  const Icon = down ? TrendingDown : TrendingUp;
  return (
    <p className="mt-2 flex items-center gap-1.5">
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums",
          down ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive",
        )}
      >
        <Icon className="size-3" aria-hidden />
        {`${Math.abs(delta).toFixed(1)}%`}
      </span>
      <span className="text-[11px] text-muted-foreground">vs prior period</span>
    </p>
  );
}

function KpiStrip({ data }: { data: PipelineHealth }) {
  const openStageCount = data.stages.filter((s) => !s.isTerminal).length;
  const hasClosed = data.totals.won + data.totals.lost > 0;

  return (
    <section
      aria-labelledby={STATUS_TITLE_ID}
      className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4"
    >
      <h2 id={STATUS_TITLE_ID} className="sr-only">
        Pipeline Status
      </h2>

      <div className="min-w-0 rounded-xl border border-border/60 bg-card p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">Open leads</p>
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Users className="size-3.5" aria-hidden />
          </span>
        </div>
        <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
          {data.totals.open.toLocaleString()}
        </p>
        <p className="mt-1 truncate text-xs text-muted-foreground tabular-nums">
          {hasClosed
            ? `Won ${data.totals.won} · Lost ${data.totals.lost} (${data.totals.conversionRate}%)`
            : `Across ${openStageCount} active ${openStageCount === 1 ? "stage" : "stages"}`}
        </p>
      </div>

      <div className="min-w-0 rounded-xl border border-border/60 bg-card p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">Stuck leads</p>
          <span
            className={cn(
              "inline-flex size-7 shrink-0 items-center justify-center rounded-lg",
              data.stuckTotal > 0
                ? "bg-warning/15 text-warning"
                : "bg-muted text-muted-foreground",
            )}
          >
            <Clock className="size-3.5" aria-hidden />
          </span>
        </div>
        <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
          {data.stuckTotal.toLocaleString()}
        </p>
        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
          No activity &gt; {data.stuckDays} days
        </p>
        <DeltaLine delta={data.deltas.stuck} />
      </div>

      <div className="min-w-0 rounded-xl border border-border/60 bg-card p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">Median stage age</p>
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-info/15 text-info">
            <Gauge className="size-3.5" aria-hidden />
          </span>
        </div>
        <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
          {data.medianAgeDays}
          <span className="ml-1 text-sm font-normal text-muted-foreground">days</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Across open leads</p>
        <DeltaLine delta={data.deltas.medianAge} />
      </div>

      <div className="min-w-0 rounded-xl border border-border/60 bg-card p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">Stalled stages</p>
          <span
            className={cn(
              "inline-flex size-7 shrink-0 items-center justify-center rounded-lg",
              data.stalledStages > 0
                ? "bg-destructive/15 text-destructive"
                : "bg-muted text-muted-foreground",
            )}
          >
            <Layers className="size-3.5" aria-hidden />
          </span>
        </div>
        <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
          {data.stalledStages}
          <span className="ml-1 text-sm font-normal text-muted-foreground">
            / {openStageCount}
          </span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
          Oldest lead &gt; {data.stuckDays}d
        </p>
        <DeltaLine delta={data.deltas.stalledStages} />
      </div>
    </section>
  );
}

const CHEVRON_FIRST = "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%)";
const CHEVRON_MID =
  "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%, 14px 50%)";
const CHEVRON_LAST = "polygon(0 0, 100% 0, 100% 100%, 0 100%, 14px 50%)";

function percentageTenths(counts: number[], total: number): number[] {
  if (total <= 0) return counts.map(() => 0);
  const exact = counts.map((count) => (count / total) * 1000);
  const tenths = exact.map((value) => Math.floor(value));
  const spare = 1000 - tenths.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - tenths[index] }))
    .sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < spare && i < byRemainder.length; i += 1) {
    tenths[byRemainder[i].index] += 1;
  }
  return tenths;
}

function StageFunnelCard({ data }: { data: PipelineHealth }) {
  const [mode, setMode] = useState<"count" | "percentage">("count");
  const open = [...data.stages]
    .filter((s) => !s.isTerminal)
    .sort((a, b) => a.stage_order - b.stage_order);
  const openTotal = open.reduce((sum, s) => sum + s.leadCount, 0);
  const max = Math.max(1, ...open.map((s) => s.leadCount));
  const tenths = percentageTenths(
    open.map((s) => s.leadCount),
    openTotal,
  );
  const tenthsByStage = new Map(open.map((s, i) => [s.stage_id, tenths[i]]));
  const value = (stage: StageHealth): string =>
    mode === "count"
      ? stage.leadCount.toLocaleString()
      : `${((tenthsByStage.get(stage.stage_id) ?? 0) / 10).toFixed(1)}%`;

  return (
    <section
      role="region"
      aria-labelledby={FUNNEL_TITLE_ID}
      className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
        <div className="min-w-0">
          <h2 id={FUNNEL_TITLE_ID} className="text-sm font-semibold leading-none">
            Stage funnel
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Open lead volume and share across active pipeline stages.
          </p>
        </div>
        <div
          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5"
          role="group"
          aria-label="Funnel value mode"
        >
          {(["count", "percentage"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              aria-pressed={mode === m}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                mode === m
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m === "count" ? "Count" : "Share"}
            </button>
          ))}
        </div>
      </div>
      <div className="p-4">
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open stages to show.</p>
        ) : (
          <>
            <div className="hidden min-w-0 md:flex" role="list" aria-label="Stage funnel">
              {open.map((s, i) => {
                const color = stageColor(s);
                const last = i === open.length - 1;
                const clipPath =
                  open.length === 1
                    ? "none"
                    : i === 0
                      ? CHEVRON_FIRST
                      : last
                        ? CHEVRON_LAST
                        : CHEVRON_MID;
                const widthPct =
                  s.leadCount === 0 ? 0 : Math.max(4, Math.round((s.leadCount / max) * 100));
                return (
                  <div
                    key={s.stage_id}
                    role="listitem"
                    style={{
                      backgroundColor: `color-mix(in oklab, ${color} 11%, transparent)`,
                      clipPath,
                      marginLeft: i > 0 ? "-10px" : 0,
                    }}
                    className={cn(
                      "min-w-0 flex-1 py-3.5",
                      i === 0 ? "pr-6 pl-4" : last ? "pr-4 pl-7" : "px-6",
                    )}
                  >
                    <p
                      className="truncate text-xs font-medium text-foreground/85"
                      title={s.stage_name}
                    >
                      {s.stage_name}
                    </p>
                    <p className="mt-1 text-xl font-semibold tracking-tight tabular-nums">
                      {value(s)}
                    </p>
                    <div
                      className="mt-2 h-1.5 overflow-hidden rounded-full"
                      style={{ backgroundColor: `color-mix(in oklab, ${color} 22%, transparent)` }}
                      role="img"
                      aria-label={`${s.stage_name}: ${value(s)}, average ${s.avgDaysInStage} days in stage`}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${widthPct}%`, backgroundColor: color }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] tabular-nums text-muted-foreground">
                      Avg {s.avgDaysInStage}d
                    </p>
                  </div>
                );
              })}
            </div>

            <ul className="flex min-w-0 flex-col gap-3 md:hidden">
              {open.map((s) => {
                const color = stageColor(s);
                const widthPct =
                  s.leadCount === 0 ? 0 : Math.max(4, Math.round((s.leadCount / max) * 100));
                return (
                  <li key={s.stage_id} className="min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="min-w-0 truncate text-sm font-medium" title={s.stage_name}>
                        {s.stage_name}
                      </p>
                      <p className="shrink-0 text-sm font-semibold tabular-nums">
                        {value(s)}
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                          · avg {s.avgDaysInStage}d
                        </span>
                      </p>
                    </div>
                    <div
                      className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted"
                      role="img"
                      aria-label={`${s.stage_name}: ${value(s)}, average ${s.avgDaysInStage} days in stage`}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${widthPct}%`, backgroundColor: color }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

const AGEING_CHART_CONFIG = {
  avgDays: {
    label: "Avg days in stage",
    color: "var(--color-primary)",
  },
} satisfies ChartConfig;

function shortStageLabel(name: string): string {
  const first = name.split("/")[0]?.trim() ?? name;
  return first.length > 13 ? `${first.slice(0, 12)}…` : first;
}

/**
 * Stage ageing chart — Recharts vertical bar chart comparing each stage's
 * average age against the active inactivity threshold.
 */
function StageAgeingCard({ data }: { data: PipelineHealth }) {
  const open = [...data.stages]
    .filter((s) => !s.isTerminal)
    .sort((a, b) => a.stage_order - b.stage_order);
  const threshold = data.stuckDays;

  const chartData = open.map((s) => ({
    stageId: s.stage_id,
    name: s.stage_name,
    shortName: shortStageLabel(s.stage_name),
    avgDays: s.avgDaysInStage,
    oldestDays: s.oldestAgeDays,
    leadCount: s.leadCount,
    overdue: s.avgDaysInStage > threshold,
  }));

  const maxVal = Math.max(threshold, ...chartData.map((d) => d.avgDays), 1);
  const yMax = Math.ceil((maxVal * 1.15) / 5) * 5;

  return (
    <section
      role="region"
      aria-labelledby={AGEING_TITLE_ID}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
        <div className="min-w-0">
          <h2 id={AGEING_TITLE_ID} className="text-sm font-semibold leading-none">
            Stage ageing
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Average days in stage vs {threshold}-day inactivity limit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2 rounded-xs bg-primary" aria-hidden />
            Within limit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2 rounded-xs bg-destructive/80" aria-hidden />
            Over limit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 border-t border-dashed border-warning" aria-hidden />
            {threshold}d limit
          </span>
        </div>
      </div>

      <div className="flex-1 p-4">
        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open stages to show.</p>
        ) : (
          <ChartContainer config={AGEING_CHART_CONFIG} className="aspect-auto h-[230px] w-full">
            <BarChart
              data={chartData}
              margin={{ top: 14, right: 12, left: -8, bottom: 4 }}
              barCategoryGap="26%"
            >
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="shortName"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                interval={0}
                tick={{ fontSize: 11 }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={42}
                domain={[0, yMax]}
                tickFormatter={(v: number) => `${v}d`}
                tick={{ fontSize: 11 }}
              />
              <ReferenceLine
                y={threshold}
                stroke="var(--color-warning)"
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
              <ChartTooltip
                cursor={{ fill: "var(--color-muted)", opacity: 0.45 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]?.payload as (typeof chartData)[number] | undefined;
                  if (!row) return null;
                  return (
                    <div className="rounded-lg border border-border/70 bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                      <p className="font-semibold">{row.name}</p>
                      <div className="mt-1.5 space-y-0.5 tabular-nums text-muted-foreground">
                        <p className="flex items-center justify-between gap-4">
                          <span>Avg age</span>
                          <span className="font-medium text-foreground">{row.avgDays}d</span>
                        </p>
                        <p className="flex items-center justify-between gap-4">
                          <span>Oldest lead</span>
                          <span className="font-medium text-foreground">{row.oldestDays}d</span>
                        </p>
                        <p className="flex items-center justify-between gap-4">
                          <span>Open leads</span>
                          <span className="font-medium text-foreground">{row.leadCount}</span>
                        </p>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="avgDays" radius={[6, 6, 0, 0]} maxBarSize={44}>
                {chartData.map((entry) => (
                  <Cell
                    key={entry.stageId}
                    fill={
                      entry.overdue
                        ? "color-mix(in oklab, var(--color-destructive) 80%, transparent)"
                        : "var(--color-primary)"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        )}
      </div>
    </section>
  );
}

const INSIGHT_ICON = {
  speed: Gauge,
  stalled: TriangleAlert,
} as const;

const INSIGHT_TONE_CIRCLE: Record<HealthInsight["tone"], string> = {
  success: "bg-success/15 text-success",
  warning: "bg-warning/15 text-warning",
  info: "bg-info/15 text-info",
  destructive: "bg-destructive/15 text-destructive",
};

function InsightsCard({ data }: { data: PipelineHealth }) {
  return (
    <section
      role="region"
      aria-labelledby={INSIGHTS_TITLE_ID}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs"
    >
      <div className="border-b border-border/60 bg-muted/20 px-4 py-2.5">
        <h2
          id={INSIGHTS_TITLE_ID}
          className="flex items-center gap-2 text-sm font-semibold leading-none"
        >
          <Lightbulb className="size-4 text-muted-foreground" aria-hidden />
          Key insights
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Automated signals at the {data.period}-day inactivity threshold.
        </p>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        {data.insights.length === 0 ? (
          <p className="text-sm text-muted-foreground">No insights for this period yet.</p>
        ) : (
          data.insights.map((insight) => {
            const Icon = INSIGHT_ICON[insight.id];
            return (
              <div
                key={insight.id}
                className="flex items-start gap-3 rounded-lg border border-border/50 bg-muted/30 px-3.5 py-3"
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
                    INSIGHT_TONE_CIRCLE[insight.tone],
                  )}
                  aria-hidden
                >
                  <Icon className="size-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold leading-snug text-foreground">
                    {insight.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {insight.detail}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

function StuckLeadsTable({ data }: { data: PipelineHealth }) {
  const router = useRouter();
  const [pageSize, setPageSize] = useState<number>(readStoredPageSize);
  const [page, setPage] = useState<number>(1);
  const [pageInput, setPageInput] = useState<string>("1");

  const stageById = useMemo(
    () => new Map(data.stages.map((stage) => [stage.stage_id, stage])),
    [data.stages],
  );

  const rows = useMemo(() => {
    const terminalStageIds = new Set(
      data.stages.filter((stage) => stage.isTerminal).map((stage) => stage.stage_id),
    );
    return data.stuck.filter((lead) => !terminalStageIds.has(lead.stage_id));
  }, [data.stages, data.stuck]);

  const threshold = data.stuckDays;
  const total = data.stuckTotal;
  const truncated = total > rows.length;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
    setPageInput("1");
  }, [data.period, rows.length]);

  useEffect(() => {
    setPageInput(String(safePage));
  }, [safePage]);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, safePage, pageSize]);

  const rangeStart = rows.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, rows.length);

  function handlePageSizeChange(nextValue: string) {
    const next = Number(nextValue);
    if (!(PAGE_SIZE_OPTIONS as readonly number[]).includes(next)) return;
    setPageSize(next);
    setPage(1);
    setPageInput("1");
    try {
      window.localStorage.setItem(STUCK_ROWS_STORAGE_KEY, String(next));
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
    <section
      role="region"
      aria-labelledby={STUCK_TITLE_ID}
      className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 id={STUCK_TITLE_ID} className="text-sm font-semibold leading-none">
              Stuck leads
            </h2>
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
              {total.toLocaleString()}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {total === 0
              ? "All open leads have recent activity."
              : `No activity for more than ${threshold} days — click any row to open.`}
          </p>
        </div>
        {truncated && (
          <p className="text-xs text-muted-foreground tabular-nums">
            Showing oldest {rows.length} of {total.toLocaleString()}
          </p>
        )}
      </div>

      {rows.length > 0 && (
        <>
          <div className="hidden overflow-x-auto md:block">
            <Table className="[&_th:first-child]:pl-4 [&_td:first-child]:pl-4 [&_th:last-child]:pr-4 [&_td:last-child]:pr-4">
              <TableHeader>
                <TableRow className="bg-muted/35 hover:bg-muted/35">
                  <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Lead
                  </TableHead>
                  <TableHead className="w-44 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Stage
                  </TableHead>
                  <TableHead className="w-64 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Inactivity
                  </TableHead>
                  <TableHead className="w-24 py-2.5 text-right">
                    <span className="sr-only">Open</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedRows.map((lead) => {
                  const stage = stageById.get(lead.stage_id);
                  const dotColor = stage ? stageColor(stage) : "var(--color-muted-foreground)";
                  const href = `/customer-activation/telemarketing/telemarketing-pipeline/leads/${lead.lead_id}`;
                  const severe = lead.daysStuck >= threshold * 2;
                  return (
                    <TableRow
                      key={lead.lead_id}
                      onClick={() => router.push(href)}
                      className="group cursor-pointer transition-colors hover:bg-muted/35"
                    >
                      <TableCell className="py-3">
                        <div className="min-w-0 max-w-md space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span
                              className="truncate text-sm font-medium text-foreground"
                              title={lead.company_name}
                            >
                              {lead.company_name}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                              {lead.lead_code}
                            </span>
                          </div>
                          {lead.contact_name ? (
                            <p
                              className="truncate text-xs text-muted-foreground"
                              title={lead.contact_name}
                            >
                              {lead.contact_name}
                            </p>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="py-3">
                        <span className="inline-flex max-w-40 items-center gap-1.5 text-xs font-medium text-foreground/85">
                          <span
                            className="size-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: dotColor }}
                            aria-hidden
                          />
                          <span className="truncate" title={lead.stage_name}>
                            {lead.stage_name}
                          </span>
                        </span>
                      </TableCell>
                      <TableCell className="py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2 tabular-nums">
                          <span className="text-xs text-muted-foreground">
                            {lead.lastActivityAt == null ? "No activity" : "Idle"}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold",
                              severe
                                ? "bg-destructive/10 text-destructive"
                                : "bg-warning/15 text-warning",
                            )}
                          >
                            {lead.daysStuck}d
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="py-3 text-right">
                        <Link
                          href={href}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Open lead ${lead.lead_code} ${lead.company_name}`}
                          className="inline-flex h-7 items-center gap-1 rounded-md bg-primary/10 px-2 text-xs font-medium text-primary opacity-0 transition-opacity hover:bg-primary hover:text-primary-foreground group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                        >
                          Open
                          <ArrowUpRight className="size-3" aria-hidden />
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <ul className="divide-y divide-border md:hidden">
            {pagedRows.map((lead) => {
              const stage = stageById.get(lead.stage_id);
              const dotColor = stage ? stageColor(stage) : "var(--color-muted-foreground)";
              const severe = lead.daysStuck >= threshold * 2;
              return (
                <li key={lead.lead_id} className="flex flex-col gap-1.5 px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/customer-activation/telemarketing/telemarketing-pipeline/leads/${lead.lead_id}`}
                      aria-label={`Open lead ${lead.lead_code} ${lead.company_name}`}
                      className="inline-flex items-center gap-1 font-mono text-xs font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {lead.lead_code}
                      <ArrowUpRight className="size-3 shrink-0" aria-hidden />
                    </Link>
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums",
                        severe
                          ? "bg-destructive/10 text-destructive"
                          : "bg-warning/15 text-warning",
                      )}
                    >
                      {lead.daysStuck}d
                    </span>
                  </div>
                  <p className="text-sm font-medium break-words">{lead.company_name}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 text-foreground/85">
                      <span
                        className="size-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: dotColor }}
                        aria-hidden
                      />
                      {lead.stage_name}
                    </span>
                    <span>
                      {lead.lastActivityAt == null ? "No activity since creation" : "Idle"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* QA.MD §11 always-visible pagination footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
            <p className="text-xs tabular-nums text-muted-foreground">
              Showing {rangeStart}–{rangeEnd} of {rows.length}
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
                  onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ""))}
                  onBlur={commitPageInput}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitPageInput();
                  }}
                  disabled={totalPages <= 1}
                  className="h-8 w-12 text-center text-xs tabular-nums"
                />
                <span className="text-xs tabular-nums text-muted-foreground">of {totalPages}</span>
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
    </section>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-4" aria-live="polite" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
      <Skeleton className="h-44 w-full rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-64 w-full rounded-xl lg:col-span-7" />
        <Skeleton className="h-64 w-full rounded-xl lg:col-span-5" />
      </div>
      <Skeleton className="h-52 w-full rounded-xl" />
    </div>
  );
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5"
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold leading-none">
        <CircleAlert className="size-4 text-destructive" aria-hidden />
        Could not load pipeline health
      </h2>
      <p className="text-xs text-muted-foreground">{message}</p>
      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={onRetry}>
        <RefreshCw className="size-3.5" aria-hidden />
        Retry
      </Button>
    </div>
  );
}

function NoPipelineData() {
  return (
    <div className="rounded-xl border border-border/60 bg-card shadow-xs">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Activity />
          </EmptyMedia>
          <EmptyTitle>No pipeline data</EmptyTitle>
          <EmptyDescription>There are no stages or leads to report on yet.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  );
}

export function HealthDashboard() {
  const [period, setPeriod] = useState<Period>(DEFAULT_PERIOD);
  const { data, isLoading, error, refresh } = usePipelineHealth(period);

  const verdict = useMemo<Verdict | null>(() => {
    if (!data) return null;
    const stuckShare = data.totals.open === 0 ? 0 : (data.stuckTotal / data.totals.open) * 100;
    return deriveVerdict(stuckShare);
  }, [data]);

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Pipeline Health</h1>
            {verdict ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                  VERDICT_PILL[verdict],
                )}
              >
                <span className={cn("size-1.5 rounded-full", VERDICT_DOT[verdict])} aria-hidden />
                {VERDICT_LABEL[verdict]}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {verdict
              ? VERDICT_SENTENCE[verdict]
              : "Monitor stage velocity, ageing bottlenecks, and stalled leads."}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:inline">Stuck after</span>
            <div
              role="group"
              aria-label="Inactivity threshold"
              className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5"
            >
              {PERIOD_OPTIONS.map((days) => {
                const active = period === days;
                return (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={active}
                    disabled={isLoading}
                    onClick={() => setPeriod(days)}
                    className={cn(
                      "h-7 rounded-md px-2.5 text-xs font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                      active
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {days}d
                  </button>
                );
              })}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            onClick={() => {
              void refresh();
            }}
            disabled={isLoading}
            aria-label="Refresh pipeline health"
            title="Refresh"
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
          </Button>
        </div>
      </div>

      {isLoading && !data ? (
        <LoadingSkeleton />
      ) : !data ? (
        error ? (
          <LoadError message={error} onRetry={() => void refresh()} />
        ) : (
          <NoPipelineData />
        )
      ) : data.totals.total === 0 && data.stages.length === 0 ? (
        <NoPipelineData />
      ) : (
        <div
          aria-busy={isLoading}
          className={cn("flex min-w-0 flex-col gap-4", isLoading && "opacity-70")}
        >
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2.5"
            >
              <p className="min-w-0 text-xs">
                <span className="font-medium">Could not refresh.</span>{" "}
                <span className="text-muted-foreground">
                  Showing the last successful load. {error}
                </span>
              </p>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => void refresh()}>
                <RefreshCw className="size-3.5" aria-hidden />
                Retry
              </Button>
            </div>
          )}

          <KpiStrip data={data} />

          <StageFunnelCard data={data} />

          <div className="grid min-w-0 gap-4 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7">
              <StageAgeingCard data={data} />
            </div>
            <div className="min-w-0 lg:col-span-5">
              <InsightsCard data={data} />
            </div>
          </div>

          <StuckLeadsTable data={data} />
        </div>
      )}
    </div>
  );
}
