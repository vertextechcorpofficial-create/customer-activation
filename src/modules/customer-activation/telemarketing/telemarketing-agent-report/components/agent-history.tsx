"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Building2,
  Flame,
  Mail,
  MapPin,
  Minus,
  Phone,
  RefreshCw,
  StickyNote,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Cell, Pie, PieChart } from "recharts";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useAgentHistory } from "../hooks/use-agent-history";
import type {
  AgentHistory as AgentHistoryData,
  AgentHistoryActivity,
} from "../services/agent-history-service";
import { PERIOD_OPTIONS, type ReportPeriod } from "../types/report.schema";
import { StatusPill, type Tone } from "./status-pill";

const DEFAULT_PERIOD: ReportPeriod = "last_30";

const PERIOD_SHORT_LABEL: Record<ReportPeriod, string> = {
  mtd: "MTD",
  last_30: "30d",
  last_90: "90d",
};

const OUTCOME_LABELS_BY_KIND: Record<string, Record<string, string>> = {
  call: {
    connected: "Connected",
    interested: "Interested",
    callback: "Callback requested",
    no_answer: "No answer",
    not_interested: "Not interested",
    wrong_number: "Wrong number",
  },
  email: {
    connected: "Sent / Replied",
    interested: "Interested",
    callback: "Follow-up needed",
    no_answer: "No reply",
    not_interested: "Not interested",
    wrong_number: "Bounced / Invalid email",
  },
  visit: {
    connected: "Met contact",
    interested: "Interested",
    callback: "Follow-up visit needed",
    no_answer: "Contact unavailable",
    not_interested: "Not interested",
  },
  meeting: {
    connected: "Completed",
    interested: "Interested",
    callback: "Reschedule / Follow-up",
    no_answer: "No-show",
    not_interested: "Not interested",
  },
};

function formatOutcomeLabel(kind: string, outcome: string | null | undefined): string {
  if (!outcome) return "";
  const match = OUTCOME_LABELS_BY_KIND[kind]?.[outcome];
  if (match) return match;
  return outcome.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

const KIND_ICON: Record<string, LucideIcon> = {
  call: Phone,
  email: Mail,
  visit: MapPin,
  meeting: UsersRound,
  note: StickyNote,
};

const KIND_TONE: Record<string, Tone> = {
  call: "primary",
  email: "info",
  visit: "success",
  meeting: "warning",
  note: "neutral",
};

const KIND_BADGE: Record<Tone, string> = {
  neutral: "border-border bg-muted text-muted-foreground",
  info: "border-info/30 bg-info/10 text-info",
  primary: "border-primary/30 bg-primary/10 text-primary",
  success: "border-success/30 bg-success/10 text-success",
  warning: "border-warning/30 bg-warning/10 text-warning",
  destructive: "border-destructive/30 bg-destructive/10 text-destructive",
};

const OUTCOME_TONE: Record<string, Tone> = {
  connected: "success",
  interested: "success",
  callback: "info",
  no_answer: "warning",
  not_interested: "neutral",
  wrong_number: "destructive",
};

const MIX_META = [
  { key: "call", label: "Calls", color: "var(--color-primary)", dot: "bg-primary" },
  { key: "email", label: "Emails", color: "var(--color-info)", dot: "bg-info" },
  { key: "visit", label: "Visits", color: "var(--color-success)", dot: "bg-success" },
  { key: "meeting", label: "Meetings", color: "var(--color-warning)", dot: "bg-warning" },
] as const;

const MIX_CHART_CONFIG = {
  call: { label: "Calls", color: "var(--color-primary)" },
  email: { label: "Emails", color: "var(--color-info)" },
  visit: { label: "Visits", color: "var(--color-success)" },
  meeting: { label: "Meetings", color: "var(--color-warning)" },
} satisfies ChartConfig;

const DAY_LABEL = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "Asia/Manila",
});

const TIME_LABEL = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});

const CLAIMED_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "Asia/Manila",
});

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function stageDotClass(stageName: string): string {
  const lower = stageName.toLowerCase();
  if (lower.includes("won")) return "bg-success";
  if (lower.includes("lost")) return "bg-destructive";
  if (lower.includes("negotiation") || lower.includes("proposal") || lower.includes("quot")) {
    return "bg-warning";
  }
  if (lower.includes("qualif")) return "bg-primary";
  if (lower.includes("contact")) return "bg-info";
  return "bg-muted-foreground/50";
}

function parseWallClock(value: string): { date: Date; dayKey: string } | null {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/);
  if (!match) return null;
  const [, dayKey, clock] = match;
  const hms = clock.length === 5 ? `${clock}:00` : clock;
  const date = new Date(`${dayKey}T${hms}+08:00`);
  if (Number.isNaN(date.getTime())) return null;
  return { date, dayKey };
}

function formatClaimedDate(value: string): string {
  const parsed = parseWallClock(value);
  return parsed ? CLAIMED_DATE.format(parsed.date) : value;
}

function formatRate(rate: number | null): string {
  return rate === null ? "—" : `${(rate * 100).toFixed(1)}%`;
}

function isRowClickIgnored(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest(
      "a,button,input,select,textarea,[role='menuitem'],[role='menu'],[role='dialog'],[data-no-row-click]",
    ) !== null
  );
}

interface DayGroup {
  key: string;
  label: string;
  rows: Array<{ activity: AgentHistoryActivity; time: string }>;
}

function groupByDay(activities: AgentHistoryActivity[]): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  for (const activity of activities) {
    const parsed = parseWallClock(activity.occurred_at);
    const key = parsed ? parsed.dayKey : activity.occurred_at;
    const label = parsed ? DAY_LABEL.format(parsed.date) : activity.occurred_at;
    const time = parsed ? TIME_LABEL.format(parsed.date) : "";
    const existing = groups.get(key);
    if (existing) existing.rows.push({ activity, time });
    else groups.set(key, { key, label, rows: [{ activity, time }] });
  }
  return [...groups.values()];
}

function DeltaChip({ delta, unit }: { delta: number | null; unit: "%" | "pts" }) {
  if (delta === null) return null;
  const Icon = delta > 0 ? ArrowUp : delta < 0 ? ArrowDown : Minus;
  const tone =
    delta > 0 ? "text-success" : delta < 0 ? "text-destructive" : "text-muted-foreground";
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium tabular-nums", tone)}>
      <Icon className="size-3 shrink-0" aria-hidden />
      {Math.abs(delta).toFixed(1)}
      {unit}
      <span className="ml-0.5 font-normal text-muted-foreground">vs prev</span>
    </span>
  );
}

function StreakBadge({ days }: { days: number }) {
  if (days <= 0) return null;
  return (
    <span
      aria-label={`${days} day activity streak`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
        days >= 7
          ? "bg-destructive/15 text-destructive"
          : days >= 3
            ? "bg-warning/15 text-warning"
            : "bg-muted text-muted-foreground",
      )}
    >
      <Flame className="size-3" aria-hidden />
      {days}d streak
    </span>
  );
}

function ChannelMixCard({ history }: { history: AgentHistoryData }) {
  const total = MIX_META.reduce((sum, { key }) => sum + history.breakdown[key], 0);
  const chartData = MIX_META.map((m) => ({
    key: m.key,
    label: m.label,
    value: history.breakdown[m.key],
    color: m.color,
    dot: m.dot,
  }));
  const nonZero = chartData.filter((d) => d.value > 0);

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
      <div className="border-b border-border/60 bg-muted/20 px-4 py-2.5">
        <h2 className="text-sm font-semibold leading-none">Channel mix</h2>
        <p className="mt-1 text-xs text-muted-foreground">Outreach split by activity type.</p>
      </div>
      <div className="flex flex-1 items-center p-4">
        {total === 0 ? (
          <p className="w-full py-8 text-center text-xs text-muted-foreground">
            No outreach recorded in this period.
          </p>
        ) : (
          <div className="grid w-full min-w-0 items-center gap-4 sm:grid-cols-[150px_minmax(0,1fr)]">
            <div className="relative mx-auto size-[150px]">
              <ChartContainer config={MIX_CHART_CONFIG} className="aspect-square size-[150px]">
                <PieChart>
                  <ChartTooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const item = payload[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!item) return null;
                      const share = total > 0 ? ((item.value / total) * 100).toFixed(1) : "0.0";
                      return (
                        <div className="rounded-lg border border-border/70 bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md tabular-nums">
                          <span className="font-medium">{item.label}:</span> {item.value} ({share}%)
                        </div>
                      );
                    }}
                  />
                  <Pie
                    data={nonZero}
                    dataKey="value"
                    nameKey="label"
                    innerRadius={48}
                    outerRadius={68}
                    paddingAngle={nonZero.length > 1 ? 3 : 0}
                    strokeWidth={0}
                  >
                    {nonZero.map((entry) => (
                      <Cell key={entry.key} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold leading-none tracking-tight tabular-nums">
                  {total}
                </span>
                <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  touches
                </span>
              </div>
            </div>

            <ul className="space-y-2">
              {chartData.map((item) => {
                const share = total > 0 ? (item.value / total) * 100 : 0;
                return (
                  <li key={item.key} className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-foreground">
                      <span className={cn("size-2 shrink-0 rounded-full", item.dot)} aria-hidden />
                      {item.label}
                    </span>
                    <span className="tabular-nums">
                      <span className="font-semibold text-foreground">{item.value}</span>
                      <span className="ml-1.5 text-muted-foreground">{share.toFixed(0)}%</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function BenchmarkCard({ history }: { history: AgentHistoryData }) {
  const { kpis, team } = history;

  const metrics: Array<{
    label: string;
    agentVal: number;
    teamVal: number;
    agentDisplay: string;
    teamDisplay: string;
    gapText: string;
    gapTone: "positive" | "negative" | "neutral";
  }> = [
    {
      label: "Outreach",
      agentVal: kpis.activities,
      teamVal: team.avg_activities,
      agentDisplay: String(kpis.activities),
      teamDisplay: team.avg_activities.toFixed(1),
      ...(() => {
        if (!team.avg_activities) return { gapText: "—", gapTone: "neutral" as const };
        const diff = Math.round(((kpis.activities - team.avg_activities) / team.avg_activities) * 1000) / 10;
        if (diff === 0) return { gapText: "On avg", gapTone: "neutral" as const };
        return {
          gapText: `${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(1)}%`,
          gapTone: diff > 0 ? ("positive" as const) : ("negative" as const),
        };
      })(),
    },
    {
      label: "Leads claimed",
      agentVal: kpis.claimed,
      teamVal: team.avg_claimed,
      agentDisplay: String(kpis.claimed),
      teamDisplay: team.avg_claimed.toFixed(1),
      ...(() => {
        if (!team.avg_claimed) return { gapText: "—", gapTone: "neutral" as const };
        const diff = Math.round(((kpis.claimed - team.avg_claimed) / team.avg_claimed) * 1000) / 10;
        if (diff === 0) return { gapText: "On avg", gapTone: "neutral" as const };
        return {
          gapText: `${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(1)}%`,
          gapTone: diff > 0 ? ("positive" as const) : ("negative" as const),
        };
      })(),
    },
    {
      label: "Deals won",
      agentVal: kpis.won,
      teamVal: team.avg_won,
      agentDisplay: String(kpis.won),
      teamDisplay: team.avg_won.toFixed(1),
      ...(() => {
        if (!team.avg_won) return { gapText: "—", gapTone: "neutral" as const };
        const diff = Math.round(((kpis.won - team.avg_won) / team.avg_won) * 1000) / 10;
        if (diff === 0) return { gapText: "On avg", gapTone: "neutral" as const };
        return {
          gapText: `${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(1)}%`,
          gapTone: diff > 0 ? ("positive" as const) : ("negative" as const),
        };
      })(),
    },
    {
      label: "Conversion rate",
      agentVal: (kpis.conv_rate ?? 0) * 100,
      teamVal: (team.avg_conv_rate ?? 0) * 100,
      agentDisplay: formatRate(kpis.conv_rate),
      teamDisplay: formatRate(team.avg_conv_rate),
      ...(() => {
        if (kpis.conv_rate === null || team.avg_conv_rate === null || !team.avg_conv_rate) {
          return { gapText: "—", gapTone: "neutral" as const };
        }
        const pts = Math.round((kpis.conv_rate - team.avg_conv_rate) * 1000) / 10;
        if (pts === 0) return { gapText: "On avg", gapTone: "neutral" as const };
        return {
          gapText: `${pts > 0 ? "+" : "−"}${Math.abs(pts).toFixed(1)} pts`,
          gapTone: pts > 0 ? ("positive" as const) : ("negative" as const),
        };
      })(),
    },
  ];

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
        <div>
          <h2 className="text-sm font-semibold leading-none">Benchmark vs team</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Compared against {team.agents} active team {team.agents === 1 ? "member" : "members"}.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-xs bg-primary" aria-hidden />
            Agent
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-xs bg-muted-foreground/35" aria-hidden />
            Team avg
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-center gap-4 p-4">
        {metrics.map((m) => {
          const max = Math.max(m.agentVal, m.teamVal, 1);
          const agentPct = (m.agentVal / max) * 100;
          const teamPct = (m.teamVal / max) * 100;
          return (
            <div key={m.label} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">{m.label}</span>
                <div className="flex items-center gap-2 tabular-nums">
                  <span className="font-semibold text-foreground">{m.agentDisplay}</span>
                  <span className="text-muted-foreground">vs {m.teamDisplay}</span>
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-[11px] font-medium",
                      m.gapTone === "positive"
                        ? "bg-success/15 text-success"
                        : m.gapTone === "negative"
                          ? "bg-destructive/15 text-destructive"
                          : "bg-muted text-muted-foreground",
                    )}
                  >
                    {m.gapText}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted/60">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${m.agentVal > 0 ? Math.max(2, agentPct) : 0}%` }}
                  />
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
                  <div
                    className="h-full rounded-full bg-muted-foreground/35 transition-all"
                    style={{ width: `${m.teamVal > 0 ? Math.max(2, teamPct) : 0}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function HistorySkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4" aria-label="Loading agent history">
      <Skeleton className="h-9 w-full rounded-lg" />
      <Skeleton className="h-36 w-full rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-60 w-full rounded-xl lg:col-span-5" />
        <Skeleton className="h-60 w-full rounded-xl lg:col-span-7" />
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-72 w-full rounded-xl lg:col-span-8" />
        <Skeleton className="h-72 w-full rounded-xl lg:col-span-4" />
      </div>
    </div>
  );
}

export function AgentHistory({ agentId }: { agentId: number }) {
  const { history, period, setPeriod, isLoading, error, refresh } = useAgentHistory(
    agentId,
    DEFAULT_PERIOD,
  );
  const [kindFilter, setKindFilter] = useState<string>("all");
  const router = useRouter();

  const handleBack = () => {
    const sameOriginReferrer =
      typeof document !== "undefined" &&
      document.referrer.length > 0 &&
      document.referrer.startsWith(window.location.origin);
    if (typeof window !== "undefined" && (window.history.length > 1 || sameOriginReferrer)) {
      router.back();
      return;
    }
    router.push("/customer-activation/telemarketing/telemarketing-agent-report");
  };

  const filteredActivities = useMemo(() => {
    const all = history?.activities ?? [];
    if (kindFilter === "all") return all;
    return all.filter((a) => a.kind === kindFilter);
  }, [history?.activities, kindFilter]);

  const dayGroups = useMemo(() => groupByDay(filteredActivities), [filteredActivities]);

  if (isLoading && !history) return <HistorySkeleton />;

  if (error && !history) {
    return (
      <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleBack}
            className="-ml-2 h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            onClick={() => void refresh()}
            aria-label="Refresh agent history"
            title="Refresh"
          >
            <RefreshCw className="size-3.5" aria-hidden />
          </Button>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-5 shadow-xs">
          <Alert variant="destructive">
            <AlertTitle>Could not load agent history</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
          <Button
            size="sm"
            variant="outline"
            className="mt-3 h-8 text-xs"
            onClick={() => void refresh()}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  if (!history) return null;

  const { agent, kpis, deltas } = history;
  const availableKinds = Array.from(new Set(history.activities.map((a) => a.kind)));

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5">
      {/* Slim navigation + period utility bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleBack}
          className="-ml-2 h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Back
        </Button>

        <div className="flex items-center gap-2">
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
                  onClick={() => setPeriod(opt.value)}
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
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            onClick={() => void refresh()}
            disabled={isLoading}
            aria-label="Refresh agent history"
            title="Refresh"
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
          </Button>
        </div>
      </div>

      <div
        aria-busy={isLoading}
        className={cn("flex min-w-0 flex-col gap-4", isLoading && "opacity-70")}
      >
        {/* Cohesive Agent Profile + 4-Metric Strip */}
        <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="flex min-w-0 items-center gap-3.5">
              <span
                aria-hidden
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
              >
                {initialsOf(agent.display_name)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-lg font-semibold tracking-tight sm:text-xl">
                    {agent.display_name}
                  </h1>
                  <span className="font-mono text-xs text-muted-foreground">
                    {agent.agent_code}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  Ranked #{history.rank.position} of {history.rank.of} active agents
                </p>
              </div>
            </div>
            <StreakBadge days={history.streak_days} />
          </div>

          <div
            className="grid grid-cols-2 divide-y divide-border/60 border-t border-border/60 sm:grid-cols-4 sm:divide-x sm:divide-y-0"
            aria-label="Agent KPIs"
          >
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Outreach</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                {kpis.activities.toLocaleString()}
              </p>
              <div className="mt-1">
                <DeltaChip delta={deltas.activities} unit="%" />
              </div>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Leads claimed</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                {kpis.claimed.toLocaleString()}
              </p>
              <div className="mt-1">
                <DeltaChip delta={deltas.claimed} unit="%" />
              </div>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Deals won</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                {kpis.won.toLocaleString()}
              </p>
              <div className="mt-1">
                <DeltaChip delta={deltas.won} unit="%" />
              </div>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Conversion rate</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                {formatRate(kpis.conv_rate)}
              </p>
              <div className="mt-1">
                <DeltaChip delta={deltas.conv_rate} unit="pts" />
              </div>
            </div>
          </div>
        </div>

        {/* Analytics Overview ABOVE logs: Channel mix (5) + Benchmark vs team (7) */}
        <div className="grid min-w-0 gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <ChannelMixCard history={history} />
          </div>
          <div className="min-w-0 lg:col-span-7">
            <BenchmarkCard history={history} />
          </div>
        </div>

        {/* Operational Drilldown: Activity log (8) + Claimed leads (4) */}
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-12">
          <section className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold leading-none">Activity log</h2>
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                  {filteredActivities.length}
                </span>
              </div>
              {availableKinds.length > 1 ? (
                <div
                  role="group"
                  aria-label="Filter activities by type"
                  className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5"
                >
                  {["all", ...availableKinds].map((k) => {
                    const active = kindFilter === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setKindFilter(k)}
                        className={cn(
                          "h-6 rounded-md px-2 text-[11px] font-medium capitalize transition-colors",
                          active
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {k}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="p-4">
              <div
                aria-label="Activity timeline"
                className="max-h-[56dvh] min-w-0 overflow-y-auto pr-1"
              >
                {filteredActivities.length === 0 ? (
                  <p className="flex items-center gap-2 py-8 text-xs text-muted-foreground">
                    <Activity className="size-4 shrink-0" aria-hidden="true" />
                    No activity recorded for this filter.
                  </p>
                ) : (
                  <div className="space-y-5">
                    {dayGroups.map((group) => (
                      <div key={group.key}>
                        <p className="sticky top-0 z-10 bg-card/95 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur">
                          {group.label}
                        </p>
                        <ol className="mt-2 space-y-3">
                          {group.rows.map(({ activity, time }, idx) => {
                            const Icon = KIND_ICON[activity.kind] ?? StickyNote;
                            const kindTone = KIND_TONE[activity.kind] ?? "neutral";
                            const tone = OUTCOME_TONE[activity.outcome ?? ""] ?? "neutral";
                            const isLast = idx === group.rows.length - 1;
                            const leadHref = `/customer-activation/telemarketing/telemarketing-pipeline/leads/${activity.lead_id}`;
                            return (
                              <li key={activity.activity_id} className="relative flex gap-3">
                                <div className="relative flex flex-col items-center">
                                  <span
                                    className={cn(
                                      "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border",
                                      KIND_BADGE[kindTone],
                                    )}
                                    aria-hidden
                                  >
                                    <Icon className="size-3.5" />
                                  </span>
                                  {!isLast ? (
                                    <span aria-hidden className="mt-1 w-px flex-1 bg-border/70" />
                                  ) : null}
                                </div>

                                <div className="min-w-0 flex-1 pb-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs font-semibold capitalize text-foreground">
                                        {activity.kind}
                                      </span>
                                      {activity.outcome ? (
                                        <StatusPill tone={tone} className="py-0 text-[11px]">
                                          {formatOutcomeLabel(activity.kind, activity.outcome)}
                                        </StatusPill>
                                      ) : null}
                                      {activity.duration_minutes != null ? (
                                        <span className="text-[11px] tabular-nums text-muted-foreground">
                                          {activity.duration_minutes}m
                                        </span>
                                      ) : null}
                                    </div>
                                    <span className="text-[11px] tabular-nums text-muted-foreground">
                                      {time}
                                    </span>
                                  </div>

                                  {activity.notes ? (
                                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                                      {activity.notes}
                                    </p>
                                  ) : null}

                                  <div className="mt-1">
                                    <Link
                                      href={leadHref}
                                      className="inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                                    >
                                      <span className="truncate">
                                        {activity.lead_company ??
                                          activity.lead_code ??
                                          `Lead #${activity.lead_id}`}
                                      </span>
                                      {activity.lead_company && activity.lead_code ? (
                                        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                                          {activity.lead_code}
                                        </span>
                                      ) : null}
                                    </Link>
                                  </div>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs lg:col-span-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
              <h2 className="text-sm font-semibold leading-none">Claimed leads</h2>
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                {history.leads_total}
              </span>
            </div>
            <div className="p-2">
              <div aria-label="Claimed leads" className="max-h-[56dvh] min-w-0 overflow-y-auto">
                {history.leads.length === 0 ? (
                  <p className="flex items-center gap-2 px-3 py-8 text-xs text-muted-foreground">
                    <Building2 className="size-4 shrink-0" aria-hidden="true" />
                    No claimed leads in this period.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/50">
                    {history.leads.map((lead) => {
                      const leadHref = `/customer-activation/telemarketing/telemarketing-pipeline/leads/${lead.lead_id}`;
                      return (
                        <li
                          key={lead.lead_id}
                          onClick={(event) => {
                            if (isRowClickIgnored(event.target)) return;
                            router.push(leadHref);
                          }}
                          className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2.5 transition-colors hover:bg-muted/35"
                        >
                          <div className="min-w-0 flex-1">
                            <Link
                              href={leadHref}
                              onClick={(e) => e.stopPropagation()}
                              className="block truncate text-xs font-medium text-foreground hover:text-primary"
                              title={lead.company_name}
                            >
                              {lead.company_name}
                            </Link>
                            <p className="mt-0.5 truncate text-[11px] tabular-nums text-muted-foreground">
                              <span className="font-mono">{lead.lead_code}</span> ·{" "}
                              {formatClaimedDate(lead.claimed_at)}
                            </p>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-foreground/85">
                            <span
                              className={cn(
                                "size-1.5 shrink-0 rounded-full",
                                stageDotClass(lead.stage_name),
                              )}
                              aria-hidden
                            />
                            <span className="max-w-24 truncate" title={lead.stage_name}>
                              {lead.stage_name}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
