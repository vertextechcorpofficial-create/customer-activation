"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Crown,
  RefreshCw,
  SearchX,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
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
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { LeaderboardRow } from "../types/leaderboard.schema";
import { AgentDetail } from "./agent-detail";
import { ScoreExplainer } from "./score-explainer";
import {
  MomentumBadge,
  RankDeltaBadge,
  StreakBadge,
} from "./leaderboard-badges";

export interface LeaderboardTableProps {
  rows: LeaderboardRow[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  search?: string;
  onResetSearch?: () => void;
}

const FORMULA_CAPTION = "Score = conversions × 3 + qualified × 2 + activities × 1.";
const ROWS_STORAGE_KEY = "tm.leaderboard.rows";
const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

type Surface = "podium" | "table" | "card";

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

function panelId(agentId: number, surface: Surface): string {
  return `leaderboard-detail-${agentId}-${surface}`;
}

function isRowClickIgnored(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest(
      "a,button,input,select,textarea,[role='menuitem'],[role='menu'],[role='dialog'],[data-no-row-click]",
    ) !== null
  );
}

/** Animated count-up — the number itself is the fact being encoded. */
function CountUp({ value, className }: { value: number; className?: string }) {
  const reduceMotion = useReducedMotion();
  const mv = useMotionValue(reduceMotion ? value : 0);
  const text = useTransform(mv, (latest) => String(Math.round(latest)));
  useEffect(() => {
    if (reduceMotion) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 0.9, ease: "easeOut" });
    return () => controls.stop();
  }, [value, reduceMotion, mv]);
  return <motion.span className={cn("tabular-nums", className)}>{text}</motion.span>;
}

function ScoreBar({
  score,
  maxScore,
  barClass,
  label,
}: {
  score: number;
  maxScore: number;
  barClass: string;
  label: string;
}) {
  const pct = Math.round((score / maxScore) * 100);
  return (
    <span
      className="block h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={label}
    >
      <motion.span
        className={cn("block h-full rounded-full", barClass)}
        initial={{ width: "0%" }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.7, ease: "easeOut" }}
      />
    </span>
  );
}

function BadgeRow({ row, className }: { row: LeaderboardRow; className?: string }) {
  return (
    <span className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <RankDeltaBadge row={row} />
      {row.previous_rank === null ? null : <MomentumBadge row={row} />}
      <StreakBadge days={row.streak_days} />
    </span>
  );
}

function PodiumCard({
  row,
  place,
  featured,
  maxScore,
  expanded,
  onToggle,
}: {
  row: LeaderboardRow;
  place: 1 | 2 | 3;
  featured?: boolean;
  maxScore: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      onClick={(event) => {
        if (isRowClickIgnored(event.target)) return;
        onToggle();
      }}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-xl border bg-card px-4 py-4 text-center shadow-xs transition-colors hover:bg-muted/20",
        featured
          ? "border-warning/50 bg-warning/5 py-5"
          : "border-border/60",
        place === 1 && "sm:order-2",
        place === 2 && "sm:order-1",
        place === 3 && "sm:order-3",
      )}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground tabular-nums">
        {featured ? <Crown className="size-3.5 text-warning" aria-hidden /> : null}
        Rank {row.rank}
      </div>
      <p
        className={cn(
          "w-full truncate font-semibold",
          featured ? "text-base" : "text-sm",
        )}
        title={row.display_name}
      >
        {row.display_name}
      </p>
      <p className="font-mono text-xs text-muted-foreground">{row.agent_code}</p>
      {featured ? (
        <ScoreExplainer
          row={row}
          triggerClassName="text-3xl font-bold text-foreground"
        >
          <CountUp
            value={row.score}
            className="text-3xl font-bold text-foreground"
          />
        </ScoreExplainer>
      ) : (
        <ScoreExplainer
          row={row}
          triggerClassName="text-xl font-semibold text-foreground tabular-nums"
        >
          {row.score}
        </ScoreExplainer>
      )}
      <BadgeRow row={row} className="justify-center" />
      <span className="mt-1 w-full">
        <ScoreBar
          score={row.score}
          maxScore={maxScore}
          barClass={featured ? "bg-warning" : "bg-primary/70"}
          label={`Score ${row.score}, highest on the board is ${maxScore}`}
        />
      </span>
      <button
        type="button"
        data-no-row-click
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        aria-expanded={expanded}
        aria-controls={panelId(row.agent_id, "podium")}
        aria-label={`${expanded ? "Hide" : "Show"} details for ${row.display_name}`}
        className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <ChevronDown
          className={cn(
            "size-4 shrink-0 transition-transform",
            expanded && "rotate-180",
          )}
          aria-hidden
        />
      </button>
      {expanded ? (
        <span
          data-no-row-click
          className="mt-1 w-full border-t border-border/50 pt-3 text-left"
          onClick={(event) => event.stopPropagation()}
        >
          <AgentDetail row={row} id={panelId(row.agent_id, "podium")} />
        </span>
      ) : null}
    </div>
  );
}

function Podium({
  rows,
  maxScore,
  expandedIds,
  onToggle,
}: {
  rows: LeaderboardRow[];
  maxScore: number;
  expandedIds: Set<number>;
  onToggle: (agentId: number) => void;
}) {
  const top = rows.slice(0, 3);
  return (
    <section aria-labelledby="leaderboard-podium-heading" className="min-w-0">
      <h2 id="leaderboard-podium-heading" className="sr-only">
        Top performers
      </h2>
      <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-3 sm:items-stretch">
        {top.map((row, index) => (
          <PodiumCard
            key={row.agent_id}
            row={row}
            place={(index + 1) as 1 | 2 | 3}
            featured={index === 0}
            maxScore={maxScore}
            expanded={expandedIds.has(row.agent_id)}
            onToggle={() => onToggle(row.agent_id)}
          />
        ))}
      </div>
    </section>
  );
}

function RankedTable({
  rows,
  maxScore,
  expandedIds,
  onToggle,
}: {
  rows: LeaderboardRow[];
  maxScore: number;
  expandedIds: Set<number>;
  onToggle: (agentId: number) => void;
}) {
  return (
    <section
      aria-labelledby="leaderboard-ranked-heading"
      className="hidden overflow-x-auto md:block"
    >
      <h2 id="leaderboard-ranked-heading" className="sr-only">
        Ranked agents
      </h2>
      <Table className="[&_th:first-child]:pl-4 [&_td:first-child]:pl-4 [&_th:last-child]:pr-4 [&_td:last-child]:pr-4">
        <TableHeader>
          <TableRow className="bg-muted/35 hover:bg-muted/35">
            <TableHead className="w-16 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Rank
            </TableHead>
            <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Agent
            </TableHead>
            <TableHead className="w-56 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Score
            </TableHead>
            <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Movement
            </TableHead>
            <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Momentum
            </TableHead>
            <TableHead
              title="Consecutive days with recorded activity"
              className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Streak
            </TableHead>
            <TableHead className="w-10 py-2.5">
              <span className="sr-only">Details</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const expanded = expandedIds.has(row.agent_id);
            return [
              <motion.tr
                key={row.agent_id}
                layout
                transition={{ type: "spring", stiffness: 350, damping: 32 }}
                onClick={(event) => {
                  if (isRowClickIgnored(event.target)) return;
                  onToggle(row.agent_id);
                }}
                className={cn(
                  "cursor-pointer border-b border-border/60 transition-colors hover:bg-muted/30",
                  expanded && "bg-muted/25",
                )}
              >
                <td className="py-2.5 text-right align-middle text-sm font-medium text-muted-foreground tabular-nums">
                  {row.rank}
                </td>
                <td className="max-w-56 py-2.5 align-middle">
                  <span
                    className="block truncate text-sm font-medium"
                    title={`${row.display_name} (${row.agent_code})`}
                  >
                    {row.display_name}
                  </span>
                  <span className="block font-mono text-xs text-muted-foreground">
                    {row.agent_code}
                  </span>
                </td>
                <td className="min-w-36 py-2.5 align-middle">
                  <ScoreExplainer
                    row={row}
                    triggerClassName="block text-sm font-semibold tabular-nums"
                  >
                    {row.score}
                  </ScoreExplainer>
                  <span className="mt-1 block">
                    <ScoreBar
                      score={row.score}
                      maxScore={maxScore}
                      barClass="bg-primary"
                      label={`Score ${row.score}, highest on the board is ${maxScore}`}
                    />
                  </span>
                </td>
                <td className="py-2.5 align-middle">
                  <RankDeltaBadge row={row} />
                </td>
                <td className="py-2.5 align-middle">
                  {row.previous_rank === null ? (
                    <span className="text-xs text-muted-foreground">
                      <span aria-hidden>—</span>
                      <span className="sr-only">no previous period</span>
                    </span>
                  ) : (
                    <MomentumBadge row={row} />
                  )}
                </td>
                <td className="py-2.5 align-middle">
                  {row.streak_days > 0 ? (
                    <StreakBadge days={row.streak_days} />
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      <span aria-hidden>—</span>
                      <span className="sr-only">no active streak</span>
                    </span>
                  )}
                </td>
                <td className="py-2.5 text-right align-middle">
                  <button
                    type="button"
                    data-no-row-click
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggle(row.agent_id);
                    }}
                    aria-expanded={expanded}
                    aria-controls={panelId(row.agent_id, "table")}
                    aria-label={`${expanded ? "Hide" : "Show"} details for ${row.display_name}`}
                    className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <ChevronDown
                      className={cn(
                        "size-4 shrink-0 transition-transform",
                        expanded && "rotate-180",
                      )}
                      aria-hidden
                    />
                  </button>
                </td>
              </motion.tr>,
              expanded ? (
                <tr key={`${row.agent_id}-detail`} className="border-b border-border/60">
                  <td colSpan={7} className="bg-muted/25 px-4 py-3">
                    <AgentDetail row={row} id={panelId(row.agent_id, "table")} />
                  </td>
                </tr>
              ) : null,
            ];
          })}
        </TableBody>
      </Table>
    </section>
  );
}

function RankedCards({
  rows,
  maxScore,
  expandedIds,
  onToggle,
}: {
  rows: LeaderboardRow[];
  maxScore: number;
  expandedIds: Set<number>;
  onToggle: (agentId: number) => void;
}) {
  return (
    <section
      aria-labelledby="leaderboard-ranked-cards-heading"
      className="min-w-0 md:hidden"
    >
      <h2 id="leaderboard-ranked-cards-heading" className="sr-only">
        Ranked agents
      </h2>
      <ul className="divide-y divide-border">
        {rows.map((row) => {
          const expanded = expandedIds.has(row.agent_id);
          return (
            <motion.li
              key={row.agent_id}
              layout
              transition={{ type: "spring", stiffness: 350, damping: 32 }}
              className={cn("min-w-0", expanded && "bg-muted/20")}
            >
              <button
                type="button"
                onClick={() => onToggle(row.agent_id)}
                aria-expanded={expanded}
                aria-controls={panelId(row.agent_id, "card")}
                aria-label={`${row.display_name}, rank ${row.rank}, score ${row.score}. ${expanded ? "Hide" : "Show"} details.`}
                className="grid w-full min-w-0 gap-2 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
                    #{row.rank}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium break-words">
                      {row.display_name}
                    </span>
                    <span className="block font-mono text-xs text-muted-foreground">
                      {row.agent_code}
                    </span>
                  </span>
                  <ScoreExplainer
                    row={row}
                    nested
                    triggerClassName="shrink-0 text-base font-semibold tabular-nums"
                  >
                    {row.score}
                  </ScoreExplainer>
                  <ChevronDown
                    className={cn(
                      "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform",
                      expanded && "rotate-180",
                    )}
                    aria-hidden
                  />
                </span>
                <span className="block">
                  <ScoreBar
                    score={row.score}
                    maxScore={maxScore}
                    barClass="bg-primary"
                    label={`Score ${row.score}, highest on the board is ${maxScore}`}
                  />
                </span>
                <BadgeRow row={row} />
              </button>
              {expanded ? (
                <div className="border-t border-border/50 bg-muted/25 px-4 py-3">
                  <AgentDetail row={row} id={panelId(row.agent_id, "card")} />
                </div>
              ) : null}
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}

export function LeaderboardTable({
  rows,
  isLoading,
  error,
  onRetry,
  search = "",
  onResetSearch,
}: LeaderboardTableProps) {
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [pageSize, setPageSize] = useState<number>(readStoredPageSize);
  const [page, setPage] = useState<number>(1);
  const [pageInput, setPageInput] = useState<string>("1");
  const reduceMotion = useReducedMotion();
  const confettiFiredRef = useRef(false);

  const trimmedSearch = search.trim().toLowerCase();

  function toggleExpand(agentId: number) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(agentId)) next.delete(agentId);
      else next.add(agentId);
      return next;
    });
  }

  // Restrained celebration: once per browser session, only on the first
  // successful load whose top score is above zero — never under reduced motion.
  useEffect(() => {
    if (reduceMotion) return;
    if (confettiFiredRef.current) return;
    if (isLoading || rows.length === 0) return;
    if ((rows[0]?.score ?? 0) <= 0) return;
    try {
      if (sessionStorage.getItem("tm-leaderboard-confetti") !== null) {
        confettiFiredRef.current = true;
        return;
      }
    } catch {
      confettiFiredRef.current = true;
      return;
    }
    confettiFiredRef.current = true;
    let cancelled = false;
    void import("canvas-confetti").then((mod) => {
      if (cancelled) return;
      mod.default({
        particleCount: 75,
        spread: 70,
        origin: { y: 0.25 },
        disableForReducedMotion: true,
      });
      try {
        sessionStorage.setItem("tm-leaderboard-confetti", "1");
      } catch {
        // Storage unavailable — the in-memory ref still prevents repeats.
      }
    });
    return () => {
      cancelled = true;
    };
  }, [rows, isLoading, reduceMotion]);

  const ranked = useMemo(() => {
    let displayRank = 0;
    return rows.map((row, index) => {
      if (index === 0 || row.score !== rows[index - 1].score) displayRank = index + 1;
      return {
        ...row,
        rank: displayRank,
        rank_delta: row.previous_rank === null ? 0 : row.previous_rank - displayRank,
      };
    });
  }, [rows]);

  const summary = useMemo(() => {
    let conversions = 0;
    let qualified = 0;
    let activities = 0;
    let onStreak = 0;
    for (const row of rows) {
      conversions += row.conversions;
      qualified += row.qualified;
      activities += row.activities;
      if (row.streak_days > 0) onStreak += 1;
    }
    return {
      topScore: rows[0]?.score ?? 0,
      topName: rows[0]?.display_name ?? "—",
      conversions,
      qualified,
      activities,
      onStreak,
    };
  }, [rows]);

  const tableRows = useMemo(() => {
    if (trimmedSearch !== "") {
      return ranked.filter((row) =>
        `${row.display_name} ${row.agent_code}`.toLowerCase().includes(trimmedSearch),
      );
    }
    return ranked.slice(3);
  }, [ranked, trimmedSearch]);

  const totalPages = Math.max(1, Math.ceil(tableRows.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
    setPageInput("1");
  }, [trimmedSearch, rows.length]);

  useEffect(() => {
    setPageInput(String(safePage));
  }, [safePage]);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return tableRows.slice(start, start + pageSize);
  }, [tableRows, safePage, pageSize]);

  const rangeStart = tableRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, tableRows.length);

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

  if (error && rows.length === 0) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-5"
      >
        <p className="flex items-center gap-2 text-sm font-semibold">
          <CircleAlert className="size-4 text-destructive" aria-hidden />
          Could not load leaderboard
        </p>
        <p className="text-xs text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" className="h-8 text-xs" onClick={onRetry}>
          <RefreshCw className="size-3.5" aria-hidden />
          Retry
        </Button>
      </div>
    );
  }

  if (isLoading && rows.length === 0) {
    return (
      <div className="flex flex-col gap-3" role="status" aria-label="Loading leaderboard">
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <Skeleton className="order-2 h-36 w-full rounded-xl sm:order-1" />
          <Skeleton className="order-1 h-40 w-full rounded-xl sm:order-2" />
          <Skeleton className="order-3 h-36 w-full rounded-xl" />
        </div>
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Trophy />
          </EmptyMedia>
          <EmptyTitle>No agent activity in this period</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={onRetry}>
            <RefreshCw className="size-3.5" aria-hidden />
            Refresh
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const maxScore = Math.max(...rows.map((row) => row.score), 1);

  return (
    <div
      className={cn("flex min-w-0 flex-col gap-3", isLoading && "opacity-70")}
      aria-busy={isLoading}
    >
      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2.5"
        >
          <p className="text-xs text-destructive">{error}</p>
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={onRetry}>
            <RefreshCw className="size-3.5" aria-hidden />
            Retry
          </Button>
        </div>
      ) : null}

      {/* Flat KPI stat strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" aria-label="Leaderboard summary">
        <div className="min-w-0 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Top score
          </p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums">{summary.topScore}</p>
          <p className="mt-1 truncate text-xs text-muted-foreground" title={summary.topName}>
            {summary.topName}
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Ranked agents
          </p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums">{rows.length}</p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {summary.onStreak} on active streak
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Conversions
          </p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums">{summary.conversions}</p>
          <p className="mt-1 text-xs text-muted-foreground">×3 pts each</p>
        </div>
        <div className="min-w-0 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Activities
          </p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums">{summary.activities}</p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {summary.qualified} qualified (×2 pts)
          </p>
        </div>
      </div>

      {/* Top 3 podium (hidden while searching so matching top-3 agents appear cleanly in table) */}
      {trimmedSearch === "" ? (
        <Podium
          rows={ranked}
          maxScore={maxScore}
          expandedIds={expandedIds}
          onToggle={toggleExpand}
        />
      ) : null}

      {/* Ranked table / empty-search state */}
      {trimmedSearch !== "" && tableRows.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchX className="size-5" />
            </EmptyMedia>
            <EmptyTitle>{`No agents match ‘${search.trim()}’`}</EmptyTitle>
            <EmptyDescription>Try a different name or agent code.</EmptyDescription>
            {onResetSearch ? (
              <Button variant="outline" size="sm" onClick={onResetSearch}>
                Reset search
              </Button>
            ) : null}
          </EmptyHeader>
        </Empty>
      ) : tableRows.length > 0 ? (
        <div className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 px-4 py-2.5">
            <span className="text-xs font-medium text-foreground">
              {trimmedSearch !== "" ? "Search results" : "Full rankings"}
            </span>
            <span className="text-[11px] text-muted-foreground">{FORMULA_CAPTION}</span>
          </div>

          <RankedTable
            rows={pagedRows}
            maxScore={maxScore}
            expandedIds={expandedIds}
            onToggle={toggleExpand}
          />
          <RankedCards
            rows={pagedRows}
            maxScore={maxScore}
            expandedIds={expandedIds}
            onToggle={toggleExpand}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
            <p className="text-xs tabular-nums text-muted-foreground">
              Showing {rangeStart}–{rangeEnd} of {tableRows.length}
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
        </div>
      ) : (
        <p className="px-1 text-xs text-muted-foreground">{FORMULA_CAPTION}</p>
      )}
    </div>
  );
}
