"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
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
  RotateCcw,
  StickyNote,
  Trophy,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useAgentHistory } from "../hooks/use-agent-history";
import { PeriodSelect } from "./period-select";
import type {
  AgentHistory as AgentHistoryData,
  AgentHistoryActivity,
} from "../services/agent-history-service";
import { PERIOD_OPTIONS, type ReportPeriod } from "../types/report.schema";
import { DonutChart } from "./donut-chart";
import { StatusPill, type Tone } from "./status-pill";

const DEFAULT_PERIOD: ReportPeriod = "last_30";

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
  neutral: "border bg-muted text-muted-foreground",
  info: "border-transparent bg-info/15 text-info",
  primary: "border-transparent bg-primary/15 text-primary",
  success: "border-transparent bg-success/15 text-success",
  warning: "border-transparent bg-warning/15 text-warning",
  destructive: "border-transparent bg-destructive/15 text-destructive",
};

const KIND_TEXT: Record<string, string> = {
  call: "text-primary",
  email: "text-info",
  visit: "text-success",
  meeting: "text-warning",
};

const MIX_ORDER = [
  { key: "call", label: "Calls" },
  { key: "email", label: "Emails" },
  { key: "visit", label: "Visits" },
  { key: "meeting", label: "Meetings" },
] as const;

const OUTCOME_TONE: Record<string, Tone> = {
  connected: "success",
  interested: "primary",
  callback: "info",
  no_answer: "warning",
  wrong_number: "destructive",
  not_interested: "neutral",
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function stageTone(stageName: string): Tone {
  const name = stageName.toLowerCase();
  if (name.includes("won")) return "success";
  if (name.includes("lost")) return "destructive";
  return "neutral";
}

function parseWallClock(value: string | null | undefined): {
  dayKey: string;
  time: string;
  label: string;
} | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value ?? "");
  if (!m) return null;
  const monthIndex = Number(m[2]) - 1;
  const month = MONTHS[monthIndex] ?? "";
  const weekday = WEEKDAYS[new Date(Number(m[1]), monthIndex, Number(m[3])).getDay()] ?? "";
  if (!month || !weekday) return null;
  return {
    dayKey: `${m[1]}-${m[2]}-${m[3]}`,
    time: `${m[4]}:${m[5]}`,
    label: `${weekday}, ${month} ${Number(m[3])}`,
  };
}

function formatClaimedDate(value: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  if (!m) return "—";
  const month = MONTHS[Number(m[2]) - 1] ?? "";
  if (!month) return "—";
  return `${month} ${Number(m[3])}, ${m[1]}`;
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
  const groups: DayGroup[] = [];
  for (const activity of activities) {
    const parsed = parseWallClock(activity.occurred_at);
    const key = parsed?.dayKey ?? "unknown";
    const label = parsed?.label ?? "Unknown date";
    const time = parsed?.time ?? "—";
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.rows.push({ activity, time });
    else groups.push({ key, label, rows: [{ activity, time }] });
  }
  return groups;
}

function LeadLink({
  leadId,
  company,
  code,
}: {
  leadId: number;
  company?: string | null;
  code?: string | null;
}) {
  const name = company?.trim() || code?.trim() || "Unknown lead";
  const secondary = company?.trim() ? code?.trim() || null : null;
  const label = company?.trim()
    ? `Open lead ${code?.trim() || leadId}, ${company.trim()}`
    : code?.trim()
      ? `Open lead ${code.trim()}`
      : "Open lead, Unknown lead";
  return (
    <Link
      href={`/customer-activation/telemarketing/telemarketing-pipeline/leads/${leadId}`}
      className="inline-flex min-w-0 max-w-full items-baseline gap-x-1.5 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      aria-label={label}
      title={name}
    >
      <span className="min-w-0 truncate">{name}</span>
      {secondary ? (
        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
          · {secondary}
        </span>
      ) : null}
    </Link>
  );
}

function DeltaLine({ delta, unit }: { delta: number | null; unit: "%" | "pts" }) {
  if (delta === null) return null;
  const Icon = delta > 0 ? ArrowUp : delta < 0 ? ArrowDown : Minus;
  const tone =
    delta > 0 ? "text-success" : delta < 0 ? "text-destructive" : "text-muted-foreground";
  const magnitude = `${Math.abs(delta).toFixed(1)}${unit}`;
  const direction = delta > 0 ? "up" : delta < 0 ? "down" : "unchanged";
  return (
    <p
      className={cn("mt-1 flex items-center gap-1 text-xs tabular-nums", tone)}
      aria-label={`${direction} ${magnitude} versus previous period`}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      <span>{magnitude}</span>
      <span className="font-normal text-muted-foreground">vs prev</span>
    </p>
  );
}

function StreakBadge({ days }: { days: number }) {
  if (days <= 0) return null;
  return (
    <span
      aria-label={`${days} day activity streak`}
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums",
        days >= 7
          ? "border-transparent bg-destructive/15 text-destructive"
          : days >= 3
            ? "border-transparent bg-warning/15 text-warning"
            : "border bg-muted text-muted-foreground",
      )}
    >
      <Flame className="size-3" aria-hidden />
      {days}d
    </span>
  );
}

function KpiCard({
  label,
  value,
  icon,
  iconClass,
  className = "",
  children,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  iconClass: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </p>
        <span
          aria-hidden
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-md",
            iconClass,
          )}
        >
          {icon}
        </span>
      </div>
      <p className="mt-1.5 text-xl font-semibold tabular-nums">{value}</p>
      <div className="mt-1 text-xs text-muted-foreground">{children}</div>
    </div>
  );
}

function KpiBand({ history }: { history: AgentHistoryData }) {
  const { kpis, deltas } = history;
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" aria-label="Agent KPIs">
      <KpiCard
        label="Activities"
        value={String(kpis.activities)}
        icon={<Activity className="size-3.5" aria-hidden />}
        iconClass="bg-primary/10 text-primary"
      >
        <DeltaLine delta={deltas.activities} unit="%" />
      </KpiCard>
      <KpiCard
        label="Claimed"
        value={String(kpis.claimed)}
        icon={<UsersRound className="size-3.5" aria-hidden />}
        iconClass="bg-info/10 text-info"
      >
        <DeltaLine delta={deltas.claimed} unit="%" />
      </KpiCard>
      <KpiCard
        label="Won"
        value={String(kpis.won)}
        icon={<Trophy className="size-3.5" aria-hidden />}
        iconClass="bg-success/10 text-success"
        className="col-span-2 sm:col-span-1"
      >
        <p className="tabular-nums">
          {kpis.won}/{kpis.claimed} claimed · {formatRate(kpis.conv_rate)}
        </p>
        <DeltaLine delta={deltas.conv_rate} unit="pts" />
      </KpiCard>
    </div>
  );
}

function countGapChip(
  agent: number,
  teamAvg: number,
): { text: string; className: string; label: string } {
  const base =
    "inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums";
  if (!teamAvg) {
    return {
      text: "—",
      className: cn(base, "border bg-muted text-muted-foreground"),
      label: "No team average",
    };
  }
  const gap = Math.round(((agent - teamAvg) / teamAvg) * 1000) / 10;
  if (gap === 0) {
    return {
      text: "level",
      className: cn(base, "border bg-muted text-muted-foreground"),
      label: "Level with the team average",
    };
  }
  const abs = Math.abs(gap).toFixed(1);
  return gap > 0
    ? {
        text: `+${abs}%`,
        className: cn(base, "border-transparent bg-success/15 text-success"),
        label: `${abs} percent above the team average`,
      }
    : {
        text: `−${abs}%`,
        className: cn(base, "border-transparent bg-destructive/15 text-destructive"),
        label: `${abs} percent below the team average`,
      };
}

function rateGapChip(
  agent: number | null,
  teamAvg: number | null,
): { text: string; className: string; label: string } {
  const base =
    "inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums";
  const muted = {
    text: "—",
    className: cn(base, "border bg-muted text-muted-foreground"),
    label: "No team average",
  };
  if (agent === null || teamAvg === null || !teamAvg) return muted;
  const pts = Math.round((agent - teamAvg) * 1000) / 10;
  if (pts === 0) {
    return {
      text: "level",
      className: cn(base, "border bg-muted text-muted-foreground"),
      label: "Level with the team average",
    };
  }
  const abs = Math.abs(pts).toFixed(1);
  return pts > 0
    ? {
        text: `+${abs} pts`,
        className: cn(base, "border-transparent bg-success/15 text-success"),
        label: `${abs} points above the team average`,
      }
    : {
        text: `−${abs} pts`,
        className: cn(base, "border-transparent bg-destructive/15 text-destructive"),
        label: `${abs} points below the team average`,
      };
}

function WorkMixHalf({ history }: { history: AgentHistoryData }) {
  const total = MIX_ORDER.reduce((sum, { key }) => sum + history.breakdown[key], 0);
  const segments = [
    { label: "Calls", value: history.breakdown.call, strokeClass: "stroke-primary" },
    { label: "Emails", value: history.breakdown.email, strokeClass: "stroke-info" },
    { label: "Visits", value: history.breakdown.visit, strokeClass: "stroke-success" },
    { label: "Meetings", value: history.breakdown.meeting, strokeClass: "stroke-warning" },
  ];
  return (
    <section aria-label="Work mix" className="min-w-0">
      <h2 className="text-sm font-semibold leading-none">Work mix</h2>
      {total === 0 ? (
        <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Activity className="size-4 shrink-0" aria-hidden />
          No activity in this period.
        </p>
      ) : (
        <div className="mt-4 grid min-w-0 items-center gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div className="mx-auto w-fit">
            <DonutChart
              segments={segments}
              label="total touches"
              size={180}
              strokeWidth={22}
            />
          </div>
          <ul className="grid min-w-0 gap-2" aria-label="Activity mix legend">
            {MIX_ORDER.map(({ key, label }) => {
              const count = history.breakdown[key];
              const share = total > 0 ? (count / total) * 100 : 0;
              const Icon = KIND_ICON[key] ?? StickyNote;
              return (
                <li
                  key={key}
                  className="flex min-w-0 items-center gap-2 rounded-lg border border-border/50 bg-muted/25 px-2.5 py-1.5 text-xs"
                >
                  <Icon
                    className={cn("size-3.5 shrink-0", KIND_TEXT[key])}
                    aria-hidden
                  />
                  <span className="min-w-0 truncate font-medium">{label}</span>
                  <span className="ml-auto font-semibold tabular-nums">{count}</span>
                  <span className="w-12 shrink-0 text-right tabular-nums text-muted-foreground">
                    {share.toFixed(1)}%
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function VersusTeamHalf({ history }: { history: AgentHistoryData }) {
  const { kpis, team } = history;
  const countRows = (["activities", "claimed", "won"] as const).map((key) => {
    const agent = kpis[key];
    const teamAvg =
      key === "activities"
        ? team.avg_activities
        : key === "claimed"
          ? team.avg_claimed
          : team.avg_won;
    return {
      label: key === "activities" ? "Activities" : key === "claimed" ? "Claimed" : "Won",
      agentText: String(agent),
      teamText: teamAvg.toFixed(1),
      chip: countGapChip(agent, teamAvg),
    };
  });
  const rateRow = {
    label: "Conversion rate",
    agentText: formatRate(kpis.conv_rate),
    teamText: formatRate(team.avg_conv_rate),
    chip: rateGapChip(kpis.conv_rate, team.avg_conv_rate),
  };
  const rows = [...countRows, rateRow];
  return (
    <section
      aria-label="Versus team"
      className="min-w-0 lg:border-l lg:border-border/60 lg:pl-6"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold leading-none">Versus team</h2>
        <span className="text-xs tabular-nums text-muted-foreground">
          {team.agents} in team
        </span>
      </div>
      <table className="mt-3 w-full min-w-0 text-sm" aria-label="Agent versus team averages">
        <thead>
          <tr className="border-b border-border/60">
            <th className="py-2 pr-2 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Metric
            </th>
            <th className="py-2 pr-2 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Agent
            </th>
            <th className="py-2 pr-2 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Team avg
            </th>
            <th className="py-2 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Gap
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-border/50 last:border-0">
              <th
                scope="row"
                className="min-w-0 py-2.5 pr-2 text-left text-xs font-normal text-muted-foreground"
              >
                <span className="block truncate">{row.label}</span>
              </th>
              <td className="py-2.5 pr-2 text-right text-sm font-semibold tabular-nums">
                {row.agentText}
              </td>
              <td className="py-2.5 pr-2 text-right text-xs tabular-nums text-muted-foreground">
                {row.teamText}
              </td>
              <td className="py-2.5 text-right">
                <span className={row.chip.className} aria-label={row.chip.label}>
                  {row.chip.text}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2.5 text-[11px] text-muted-foreground">
        Averages cover agents with activity this period; the team rate is pooled team won ÷ claimed.
      </p>
    </section>
  );
}

function MixAndVersusCard({ history }: { history: AgentHistoryData }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card p-4 shadow-xs">
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <WorkMixHalf history={history} />
        <VersusTeamHalf history={history} />
      </div>
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div className="grid min-w-0 gap-3" aria-label="Loading agent history">
      <Skeleton className="h-10 w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="col-span-2 h-24 w-full rounded-xl sm:col-span-1" />
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-3">
        <Skeleton className="h-72 w-full rounded-xl lg:col-span-2" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
      <Skeleton className="h-56 w-full rounded-xl" />
    </div>
  );
}

/** One agent's KPIs, activity timeline and claimed leads for a period. */
export function AgentHistory({ agentId }: { agentId: number }) {
  const { history, period, setPeriod, isLoading, error, refresh } = useAgentHistory(
    agentId,
    DEFAULT_PERIOD,
  );
  const router = useRouter();
  const isFiltered = period !== DEFAULT_PERIOD;

  if (isLoading && !history) return <HistorySkeleton />;

  if (error && !history) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 pb-2.5">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-8 gap-1 px-2 text-xs text-muted-foreground"
          >
            <Link
              href="/customer-activation/telemarketing/telemarketing-agent-report"
              aria-label="Back to agent report"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Agent report
            </Link>
          </Button>
          <div className="flex items-center gap-1.5 sm:ml-auto">
            <PeriodSelect
              value={period}
              options={PERIOD_OPTIONS}
              onChange={(value) => setPeriod(value as ReportPeriod)}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              onClick={() => void refresh()}
              aria-label="Refresh agent history"
              title="Refresh"
            >
              <RefreshCw className="size-3.5" aria-hidden />
            </Button>
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
          <Alert variant="destructive">
            <AlertTitle>Could not load the agent history.</AlertTitle>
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

  const { agent } = history;
  const dayGroups = groupByDay(history.activities);

  return (
    <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 p-2 sm:p-4">
      {/* Anchored header with inline agent identity */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-3">
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="h-8 gap-1 px-2 text-xs text-muted-foreground"
        >
          <Link
            href="/customer-activation/telemarketing/telemarketing-agent-report"
            aria-label="Back to agent report"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Agents
          </Link>
        </Button>

        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h1
            className="max-w-56 truncate text-base font-semibold tracking-tight sm:max-w-72"
            title={agent.display_name}
          >
            {agent.display_name}
          </h1>
          <code className="rounded border border-border/60 bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
            {agent.agent_code}
          </code>
          <span
            className="text-xs tabular-nums text-muted-foreground"
            aria-label={`Team rank ${history.rank.position} of ${history.rank.of}`}
          >
            #{history.rank.position} of {history.rank.of}
          </span>
          <StreakBadge days={history.streak_days} />
        </div>

        <div className="flex w-full flex-wrap items-center gap-1.5 sm:ml-auto sm:w-auto">
          <PeriodSelect
            value={period}
            options={PERIOD_OPTIONS}
            onChange={(value) => setPeriod(value as ReportPeriod)}
          />
          {isFiltered ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPeriod(DEFAULT_PERIOD)}
              className="h-8 gap-1 px-2 text-xs text-muted-foreground"
            >
              <RotateCcw className="size-3" aria-hidden />
              Reset
            </Button>
          ) : null}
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

      {/* Period refetch keeps prior data on screen */}
      <div
        aria-busy={isLoading}
        className={cn("flex min-w-0 flex-col gap-3", isLoading && "opacity-70")}
      >
        <KpiBand history={history} />

        <div className="grid min-w-0 items-start gap-3 lg:grid-cols-3">
          <section className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs lg:col-span-2">
            <div className="flex flex-wrap items-center gap-2 border-b border-border/50 px-4 py-3">
              <Activity className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <h2 className="text-sm font-semibold leading-none">Activity</h2>
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                Showing {history.activities.length} entries · {history.kpis.activities} stage moves
              </span>
            </div>
            <div className="p-4">
              <div
                aria-label="Activity timeline"
                tabIndex={0}
                className="max-h-[62dvh] min-w-0 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {history.activities.length === 0 ? (
                  <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                    <Activity className="size-4 shrink-0" aria-hidden="true" />
                    No activity in this period.
                  </p>
                ) : (
                  <div className="grid gap-5">
                    {dayGroups.map((group) => (
                      <div key={group.key}>
                        <p className="sticky top-0 z-10 bg-card py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {group.label}
                        </p>
                        <ol className="mt-1.5">
                          {group.rows.map(({ activity, time }, rowIndex) => {
                            const isNote = activity.kind === "note";
                            const isLast = rowIndex === group.rows.length - 1;
                            const Icon = KIND_ICON[activity.kind] ?? StickyNote;
                            const kindTone = KIND_TONE[activity.kind] ?? "neutral";
                            const tone = OUTCOME_TONE[activity.outcome ?? ""] ?? "neutral";
                            return (
                              <li
                                key={activity.activity_id}
                                className="grid grid-cols-[2.75rem_1.75rem_minmax(0,1fr)] gap-x-3"
                              >
                                <span className="pt-1 text-right text-xs tabular-nums text-muted-foreground">
                                  {time}
                                </span>
                                <span className="relative flex justify-center" aria-hidden="true">
                                  <span
                                    className={
                                      isLast
                                        ? isNote
                                          ? "absolute top-0 h-4 w-px bg-border"
                                          : "absolute top-0 h-7 w-px bg-border"
                                        : "absolute inset-y-0 w-px bg-border"
                                    }
                                  />
                                  {isNote ? (
                                    <span className="relative z-10 mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/40" />
                                  ) : (
                                    <span
                                      className={cn(
                                        "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border",
                                        KIND_BADGE[kindTone],
                                      )}
                                    >
                                      <Icon className="size-3.5" />
                                    </span>
                                  )}
                                </span>
                                {isNote ? (
                                  <div className="min-w-0 pb-4">
                                    <p className="text-xs whitespace-pre-wrap text-muted-foreground">
                                      {activity.notes ?? "Note"}
                                    </p>
                                    <p className="mt-1 min-w-0 text-xs text-muted-foreground">
                                      <LeadLink
                                        leadId={activity.lead_id}
                                        company={activity.lead_company}
                                        code={activity.lead_code}
                                      />
                                    </p>
                                  </div>
                                ) : (
                                  <div className="min-w-0 pb-4">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                      <span className="text-sm font-medium capitalize">
                                        {activity.kind}
                                      </span>
                                      {activity.outcome ? (
                                        <StatusPill tone={tone} className="capitalize">
                                          {activity.outcome.replace(/_/g, " ")}
                                        </StatusPill>
                                      ) : null}
                                    </div>
                                    {activity.notes ? (
                                      <p className="mt-1 text-xs whitespace-pre-wrap text-muted-foreground">
                                        {activity.notes}
                                      </p>
                                    ) : null}
                                    <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                                      {activity.duration_minutes != null ? (
                                        <span className="tabular-nums">
                                          {activity.duration_minutes} min
                                        </span>
                                      ) : null}
                                      <LeadLink
                                        leadId={activity.lead_id}
                                        company={activity.lead_company}
                                        code={activity.lead_code}
                                      />
                                    </p>
                                  </div>
                                )}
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

          <section className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
            <div className="flex flex-wrap items-center gap-2 border-b border-border/50 px-4 py-3">
              <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <h2 className="text-sm font-semibold leading-none">Claimed leads</h2>
              <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                {history.leads_total}
              </span>
            </div>
            <div className="p-2">
              <div
                aria-label="Claimed leads"
                tabIndex={0}
                className="max-h-[62dvh] min-w-0 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {history.leads.length === 0 ? (
                  <p className="flex items-center gap-2 px-2 py-6 text-sm text-muted-foreground">
                    <Building2 className="size-4 shrink-0" aria-hidden="true" />
                    No claimed leads in this period.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/50">
                    {history.leads.map((lead) => (
                      <li
                        key={lead.lead_id}
                        onClick={(event) => {
                          if (isRowClickIgnored(event.target)) return;
                          router.push(
                            `/customer-activation/telemarketing/telemarketing-pipeline/leads/${lead.lead_id}`,
                          );
                        }}
                        className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/30"
                      >
                        <Building2
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/customer-activation/telemarketing/telemarketing-pipeline/leads/${lead.lead_id}`}
                            onClick={(event) => event.stopPropagation()}
                            className="block truncate text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                            title={`${lead.company_name} (${lead.lead_code})`}
                            aria-label={`Open lead ${lead.lead_code}, ${lead.company_name}`}
                          >
                            {lead.company_name}
                          </Link>
                          <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-muted-foreground">
                            {lead.lead_code} · {formatClaimedDate(lead.claimed_at)}
                          </p>
                        </div>
                        <StatusPill tone={stageTone(lead.stage_name)} className="shrink-0">
                          {lead.stage_name}
                        </StatusPill>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </div>

        <MixAndVersusCard history={history} />
      </div>
    </div>
  );
}
