"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowUpRight,
  Award,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Crown,
  Flame,
  Gem,
  HelpCircle,
  Medal,
  PartyPopper,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  Star,
  Target,
  TrendingUp,
  Trophy,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import { AgentDetail } from "./agent-detail";
import { MomentumBadge, RankDeltaBadge, StreakBadge } from "./leaderboard-badges";
import { ScoreExplainer } from "./score-explainer";
import {
  LEADERBOARD_PERIODS,
  type LeaderboardPeriod,
  type LeaderboardRow,
} from "../types/leaderboard.schema";
import stageBackdropImg from "../assets/stage-backdrop.webp";
import laurelLeftImg from "../assets/laurel-left.webp";
import crownFirstImg from "../assets/crown-1st.webp";
import crownSecondImg from "../assets/crown-2nd.webp";
import crownThirdImg from "../assets/crown-3rd.webp";
import scoreCoinImg from "../assets/score-coin.webp";

export interface LeaderboardTableProps {
  rows: LeaderboardRow[];
  meAgentId?: number | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  period: LeaderboardPeriod;
  onPeriodChange?: (period: LeaderboardPeriod) => void;
  rangeText?: string;
  onCheer?: () => void;
}

type SortKey = "score" | "conversions" | "qualified" | "activities";

const ROWS_STORAGE_KEY = "tm.leaderboard.rows";
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

const AVATAR_COLORS = [
  "bg-violet-600 text-white",
  "bg-rose-600 text-white",
  "bg-amber-600 text-white",
  "bg-indigo-600 text-white",
  "bg-emerald-600 text-white",
  "bg-sky-600 text-white",
  "bg-fuchsia-600 text-white",
] as const;

interface LeagueTier {
  id: string;
  label: string;
  minScore: number;
  nextThreshold: number | null;
  nextLabel: string | null;
  pillClass: string;
  Icon: LucideIcon;
}

const LEAGUE_TIERS: readonly LeagueTier[] = [
  {
    id: "rookie",
    label: "Rookie",
    minScore: 0,
    nextThreshold: 5,
    nextLabel: "Bronze",
    pillClass: "border-border bg-muted text-muted-foreground",
    Icon: Star,
  },
  {
    id: "bronze",
    label: "Bronze",
    minScore: 5,
    nextThreshold: 15,
    nextLabel: "Silver",
    pillClass: "border-orange-500/35 bg-orange-500/12 text-orange-700 dark:text-orange-300",
    Icon: Award,
  },
  {
    id: "silver",
    label: "Silver",
    minScore: 15,
    nextThreshold: 30,
    nextLabel: "Gold",
    pillClass: "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
    Icon: Medal,
  },
  {
    id: "gold",
    label: "Gold",
    minScore: 30,
    nextThreshold: 50,
    nextLabel: "Diamond",
    pillClass: "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
    Icon: Crown,
  },
  {
    id: "diamond",
    label: "Diamond",
    minScore: 50,
    nextThreshold: null,
    nextLabel: null,
    pillClass: "border-fuchsia-500/35 bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300",
    Icon: Gem,
  },
] as const;

interface Achievement {
  id: string;
  label: string;
  Icon: LucideIcon;
  toneClass: string;
}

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

function avatarColor(agentId: number): string {
  return AVATAR_COLORS[Math.abs(agentId) % AVATAR_COLORS.length];
}

function leagueFor(score: number): LeagueTier {
  for (let i = LEAGUE_TIERS.length - 1; i >= 0; i -= 1) {
    if (score >= LEAGUE_TIERS[i].minScore) return LEAGUE_TIERS[i];
  }
  return LEAGUE_TIERS[0];
}

function achievementsFor(
  row: LeaderboardRow,
  boardHighs: { maxConversions: number; maxActivities: number },
): Achievement[] {
  const badges: Achievement[] = [];
  if (row.conversions > 0 && row.conversions === boardHighs.maxConversions) {
    badges.push({
      id: "top-closer",
      label: "Top closer",
      Icon: Trophy,
      toneClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    });
  } else if (row.conversions >= 3) {
    badges.push({
      id: "closer",
      label: "Closer",
      Icon: Trophy,
      toneClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    });
  }
  if (row.streak_days >= 3) {
    badges.push({
      id: "on-fire",
      label: `${row.streak_days}d streak`,
      Icon: Flame,
      toneClass: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
    });
  }
  if (row.rank_delta >= 2 || row.momentum === "accelerating") {
    badges.push({
      id: "rising",
      label: "Rising fast",
      Icon: TrendingUp,
      toneClass: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
    });
  }
  if (row.activities > 0 && row.activities === boardHighs.maxActivities) {
    badges.push({
      id: "workhorse",
      label: "Most active",
      Icon: Zap,
      toneClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    });
  }
  if (row.qualified >= 3) {
    badges.push({
      id: "builder",
      label: "Pipeline builder",
      Icon: Target,
      toneClass: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
    });
  }
  return badges;
}

function isRowClickIgnored(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest(
      "a,button,input,select,textarea,[role='menuitem'],[role='menu'],[role='dialog'],[data-no-row-click]",
    ) !== null
  );
}

function CountUp({ value, className }: { value: number; className?: string }) {
  const reduced = useReducedMotion();
  const motionValue = useMotionValue(reduced ? value : 0);
  const [display, setDisplay] = useState(reduced ? value : 0);

  useEffect(() => {
    if (reduced) {
      motionValue.set(value);
      return;
    }
    const controls = animate(motionValue, value, {
      duration: 0.7,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [motionValue, value, reduced]);

  return <span className={cn("tabular-nums", className)}>{reduced ? value : display}</span>;
}

const CROWN_ASSETS = {
  1: crownFirstImg,
  2: crownSecondImg,
  3: crownThirdImg,
} as const;

/** Illustrated 3D golden laurel wreath flanking the stage podium. */
function LaurelWreath({ side }: { side: "left" | "right" }) {
  return (
    <Image
      src={laurelLeftImg}
      alt=""
      aria-hidden="true"
      className={cn(
        "pointer-events-none hidden h-48 w-auto shrink-0 select-none drop-shadow-[0_6px_18px_rgba(245,158,11,0.45)] md:block lg:h-56",
        side === "left" ? "-mr-2" : "-ml-2 -scale-x-100",
      )}
    />
  );
}

/** Illustrated 3D jeweled crown perched above each podium place. */
function PodiumCrown({ place }: { place: 1 | 2 | 3 }) {
  const glowClass =
    place === 1
      ? "w-12 sm:w-14 drop-shadow-[0_4px_14px_rgba(217,70,239,0.75)]"
      : place === 2
        ? "w-9 sm:w-11 drop-shadow-[0_4px_12px_rgba(244,63,94,0.6)]"
        : "w-9 sm:w-11 drop-shadow-[0_4px_12px_rgba(251,146,60,0.6)]";

  return (
    <Image
      src={CROWN_ASSETS[place]}
      alt=""
      aria-hidden="true"
      className={cn(
        "h-auto shrink-0 select-none transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-110",
        glowClass,
      )}
    />
  );
}

/**
 * Spotlight Championship Arena Stage — inspired by vibrant esports/arcade
 * leaderboard stages: deep violet spotlight beams, golden laurel wreaths,
 * three joined glowing 3D-beveled pillars (1st magenta-violet, 2nd ruby-coral,
 * 3rd tangerine-orange), crowned avatars, and bottom standing strip.
 */
function SpotlightStage({
  rows,
  podiumRows,
  meRow,
  meAgentId,
  period,
  rangeText,
  isLoading,
  onPeriodChange,
  onRetry,
  onCheer,
  onInspect,
}: {
  rows: LeaderboardRow[];
  podiumRows: LeaderboardRow[];
  meRow: LeaderboardRow | null;
  meAgentId: number | null;
  period: LeaderboardPeriod;
  rangeText: string;
  isLoading: boolean;
  onPeriodChange?: (period: LeaderboardPeriod) => void;
  onRetry: () => void;
  onCheer?: () => void;
  onInspect: (row: LeaderboardRow) => void;
}) {
  const reduced = useReducedMotion();

  const teamTotals = useMemo(() => {
    let score = 0;
    let conversions = 0;
    let qualified = 0;
    let activities = 0;
    for (const r of rows) {
      score += r.score;
      conversions += r.conversions;
      qualified += r.qualified;
      activities += r.activities;
    }
    return { score, conversions, qualified, activities };
  }, [rows]);

  return (
    <section
      aria-label="Championship stage"
      className="relative overflow-hidden rounded-2xl border border-violet-500/30 bg-[#160b2e] text-white shadow-xl"
    >
      {/* Volumetric 3D stage arena backdrop */}
      <Image
        src={stageBackdropImg}
        alt=""
        aria-hidden="true"
        fill
        priority
        sizes="(min-width: 1280px) 1248px, 100vw"
        className="pointer-events-none object-cover object-center select-none"
      />
      {/* Subtle readability vignette at top bar and floor */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#120726]/55 via-transparent to-[#120726]/75"
      />

      {/* Top Stage Header Bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-7 sm:pt-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white shadow-md shadow-fuchsia-500/30">
            <Trophy className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">Leaderboard</h1>
              {rangeText ? (
                <span className="text-xs font-medium tabular-nums text-violet-200/75">
                  {rangeText}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-violet-200/70">
              Top performers and live rankings across the telemarketing team
            </p>
          </div>
        </div>

        {/* Right Controls: Cheer + Scoring + Period Pills + Refresh */}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {onCheer ? (
            <button
              type="button"
              onClick={onCheer}
              aria-label="Cheer the team"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-400/15 px-3 text-xs font-semibold text-amber-200 transition-all hover:bg-amber-400/25 active:scale-95"
            >
              <PartyPopper className="size-3.5 text-amber-300" aria-hidden />
              Cheer
            </button>
          ) : null}

          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="How points work"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-violet-100/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                <HelpCircle className="size-3.5" aria-hidden />
                <span className="hidden sm:inline">Scoring</span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 rounded-xl border-border/60 p-4 shadow-lg">
              <p className="text-xs font-semibold text-foreground">How points are earned</p>
              <ul className="mt-2.5 space-y-1.5 text-xs text-muted-foreground">
                <li className="flex items-center justify-between">
                  <span>Closed won conversion</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    +3 pts
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Qualified lead</span>
                  <span className="font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                    +2 pts
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Outreach touch (call, email, visit, meeting)</span>
                  <span className="font-semibold text-foreground tabular-nums">+1 pt</span>
                </li>
              </ul>
              <p className="mt-3 border-t border-border/60 pt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                Notes are excluded from points. Streaks count consecutive Manila days with at least
                one real outreach touch.
              </p>
            </PopoverContent>
          </Popover>

          {onPeriodChange ? (
            <div
              role="group"
              aria-label="Leaderboard period"
              className="inline-flex items-center gap-0.5 rounded-lg border border-white/15 bg-black/25 p-0.5 backdrop-blur-xs"
            >
              {LEADERBOARD_PERIODS.map((days) => {
                const active = period === days;
                return (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={active}
                    disabled={isLoading}
                    onClick={() => onPeriodChange(days)}
                    className={cn(
                      "h-7 rounded-md px-2.5 text-xs font-semibold tabular-nums transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-400",
                      active
                        ? "bg-gradient-to-r from-fuchsia-500 to-violet-600 text-white shadow-sm shadow-fuchsia-500/30"
                        : "text-violet-200/75 hover:text-white",
                    )}
                  >
                    {days}d
                  </button>
                );
              })}
            </div>
          ) : null}

          <button
            type="button"
            onClick={onRetry}
            disabled={isLoading}
            aria-label="Refresh leaderboard"
            title="Refresh"
            className="inline-flex size-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-violet-100/85 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
          </button>
        </div>
      </div>

      {/* Center Stage: Laurel Wreaths + Joined 3D Glowing Pillars */}
      {podiumRows.length > 0 ? (
        <div className="relative z-10 mt-6 flex items-end justify-center px-3 sm:mt-8 sm:px-6">
          <LaurelWreath side="left" />

          <div className="flex items-end justify-center">
            {podiumRows.map((row, index) => {
              const place = (index + 1) as 1 | 2 | 3;
              const isFirst = place === 1;
              const isSecond = place === 2;
              const isMe = meAgentId === row.agent_id;

              const style = isFirst
                ? {
                    order: podiumRows.length === 3 ? "order-2 z-20" : "order-1 z-20",
                    width: "w-[122px] sm:w-[178px]",
                    height: "h-[168px] sm:h-[196px]",
                    topCap: "from-[#f5d0fe] via-[#e879f9] to-[#c026d3]",
                    body: "from-[#d946ef] via-[#9333ea] to-[#160b2e]/10",
                    ring: "ring-2 ring-fuchsia-300 shadow-[0_0_20px_rgba(217,70,239,0.65)]",
                    hoverGlow: "group-hover:brightness-110",
                    label: "1st",
                    delay: 0.12,
                  }
                : isSecond
                  ? {
                      order: podiumRows.length === 3 ? "order-1 z-10 -mr-1" : "order-2 z-10",
                      width: "w-[104px] sm:w-[154px]",
                      height: "h-[126px] sm:h-[148px]",
                      topCap: "from-[#fecdd3] via-[#fb7185] to-[#e11d48]",
                      body: "from-[#f43f5e] via-[#be123c] to-[#160b2e]/10",
                      ring: "ring-2 ring-rose-300 shadow-[0_0_16px_rgba(244,63,94,0.55)]",
                      hoverGlow: "group-hover:brightness-110",
                      label: "2nd",
                      delay: 0.04,
                    }
                  : {
                      order: "order-3 z-10 -ml-1",
                      width: "w-[104px] sm:w-[154px]",
                      height: "h-[106px] sm:h-[124px]",
                      topCap: "from-[#fed7aa] via-[#fb923c] to-[#ea580c]",
                      body: "from-[#fb923c] via-[#c2410c] to-[#160b2e]/10",
                      ring: "ring-2 ring-amber-300 shadow-[0_0_16px_rgba(251,146,60,0.55)]",
                      hoverGlow: "group-hover:brightness-110",
                      label: "3rd",
                      delay: 0.08,
                    };

              return (
                <motion.article
                  key={row.agent_id}
                  initial={reduced ? false : { opacity: 0, y: 22 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: style.delay, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => {
                    if (isRowClickIgnored(e.target)) return;
                    onInspect(row);
                  }}
                  className={cn(
                    "group relative flex cursor-pointer flex-col items-center text-center",
                    style.order,
                    style.width,
                  )}
                >
                  {/* Floating Crown + Uppercase Name + Ringed Avatar */}
                  <div className="mb-2 flex w-full flex-col items-center px-1">
                    <PodiumCrown place={place} />
                    <div className="mt-1.5 flex max-w-full items-center justify-center gap-1">
                      <p
                        title={row.display_name}
                        className={cn(
                          "truncate font-extrabold tracking-wide uppercase text-white drop-shadow-xs",
                          isFirst ? "text-[11px] sm:text-xs" : "text-[10px] sm:text-[11px]",
                        )}
                      >
                        {row.display_name}
                      </p>
                      {isMe ? (
                        <span className="shrink-0 rounded bg-amber-400 px-1 py-0 text-[9px] font-black text-amber-950 uppercase">
                          You
                        </span>
                      ) : null}
                    </div>

                    <div
                      className={cn(
                        "mt-2 flex items-center justify-center rounded-full font-bold transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-105",
                        isFirst ? "size-13 text-sm sm:size-15 sm:text-base" : "size-10 text-xs sm:size-12 sm:text-sm",
                        avatarColor(row.agent_id),
                        style.ring,
                      )}
                    >
                      {initialsOf(row.display_name)}
                    </div>
                  </div>

                  {/* 3D Beveled Luminous Pillar fading into the stage floor */}
                  <div
                    className={cn(
                      "relative flex w-full flex-col items-center overflow-hidden rounded-t-xl transition-all duration-200",
                      style.height,
                      style.hoverGlow,
                    )}
                  >
                    {/* Glowing slanted 3D top face */}
                    <div
                      aria-hidden
                      className={cn(
                        "h-2.5 w-full shrink-0 bg-gradient-to-b border-t border-white/50",
                        style.topCap,
                      )}
                    />
                    {/* Luminous vertical pillar body */}
                    <div
                      className={cn(
                        "flex w-full flex-1 flex-col items-center bg-gradient-to-b px-2 pt-3 pb-4",
                        style.body,
                      )}
                    >
                      <span
                        className={cn(
                          "font-black tracking-tight text-white drop-shadow-sm select-none",
                          isFirst ? "text-2xl sm:text-4xl" : "text-xl sm:text-2xl",
                        )}
                      >
                        {style.label}
                      </span>

                      {/* Recessed translucent Score Pill */}
                      <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-2.5 py-1 backdrop-blur-xs sm:px-3">
                        <Image
                          src={scoreCoinImg}
                          alt=""
                          aria-hidden="true"
                          className="size-4 shrink-0 select-none"
                        />
                        <ScoreExplainer
                          row={row}
                          triggerClassName="text-xs font-extrabold text-white sm:text-sm"
                        >
                          <CountUp value={row.score} />
                        </ScoreExplainer>
                        <span className="text-[10px] font-semibold text-white/75">pts</span>
                      </div>

                      {/* Subtle micro-stats */}
                      <p className="mt-2 hidden text-[10px] font-semibold tabular-nums text-white/80 sm:block">
                        {row.conversions}W · {row.qualified}Q · {row.activities}T
                      </p>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>

          <LaurelWreath side="right" />
        </div>
      ) : null}

      {/* Bottom Stage Summary Bar */}
      <div className="relative z-20 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 border-t border-white/10 bg-black/25 px-5 py-3 text-center text-xs text-violet-100/85 backdrop-blur-xs">
        {meRow ? (
          <>
            <span className="flex flex-wrap items-center justify-center gap-1.5">
              <span>You achieved</span>
              <span className="inline-flex items-center gap-1 font-bold text-amber-300 tabular-nums">
                <Image
                  src={scoreCoinImg}
                  alt=""
                  aria-hidden="true"
                  className="size-4 shrink-0 select-none"
                />
                {meRow.score} pts
              </span>
              <span>
                this period and are ranked{" "}
                <strong className="font-bold text-white">#{meRow.rank}</strong> out of{" "}
                <strong className="font-bold text-white tabular-nums">{rows.length}</strong>{" "}
                {rows.length === 1 ? "agent" : "agents"}
              </span>
            </span>
            <Link
              href={`/customer-activation/telemarketing/telemarketing-agent-report/${meRow.agent_id}`}
              className="inline-flex items-center gap-1 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-fuchsia-100 transition-colors hover:bg-fuchsia-500/35"
            >
              My report
              <ArrowUpRight className="size-3" aria-hidden />
            </Link>
          </>
        ) : (
          <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 tabular-nums">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span>Team earned</span>
              <strong className="inline-flex items-center gap-1 font-bold text-amber-300">
                <Image
                  src={scoreCoinImg}
                  alt=""
                  aria-hidden="true"
                  className="size-4 shrink-0 select-none"
                />
                {teamTotals.score} pts
              </strong>
              <span>
                across <strong className="font-bold text-white">{rows.length}</strong>{" "}
                {rows.length === 1 ? "agent" : "agents"}
              </span>
            </span>
            <span className="text-white/30">·</span>
            <span>{teamTotals.conversions} won</span>
            <span className="text-white/30">·</span>
            <span>{teamTotals.qualified} qualified</span>
            <span className="text-white/30">·</span>
            <span>{teamTotals.activities} outreach touches</span>
          </span>
        )}
      </div>
    </section>
  );
}

export function LeaderboardTable({
  rows,
  meAgentId = null,
  isLoading,
  error,
  onRetry,
  period,
  onPeriodChange,
  rangeText = "",
  onCheer,
}: LeaderboardTableProps) {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("score");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(readStoredPageSize);
  const [pageInput, setPageInput] = useState("1");
  const [spotlight, setSpotlight] = useState<LeaderboardRow | null>(null);

  const meRow = useMemo(
    () => (meAgentId !== null ? (rows.find((r) => r.agent_id === meAgentId) ?? null) : null),
    [rows, meAgentId],
  );

  const boardHighs = useMemo(() => {
    let maxConversions = 0;
    let maxActivities = 0;
    for (const r of rows) {
      if (r.conversions > maxConversions) maxConversions = r.conversions;
      if (r.activities > maxActivities) maxActivities = r.activities;
    }
    return { maxConversions, maxActivities };
  }, [rows]);

  const maxScore = useMemo(() => rows.reduce((m, r) => Math.max(m, r.score), 0), [rows]);

  const trimmedSearch = search.trim();
  const isFiltered = trimmedSearch !== "" || sortBy !== "score";

  const sortedRows = useMemo(() => {
    const q = trimmedSearch.toLowerCase();
    const filtered = q
      ? rows.filter(
          (row) =>
            row.display_name.toLowerCase().includes(q) ||
            row.agent_code.toLowerCase().includes(q),
        )
      : rows;

    if (sortBy === "score") return filtered;
    return [...filtered].sort((a, b) => {
      const primary = b[sortBy] - a[sortBy];
      if (primary !== 0) return primary;
      return b.score - a.score || a.rank - b.rank;
    });
  }, [rows, trimmedSearch, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [trimmedSearch, sortBy, period]);

  useEffect(() => {
    setPageInput(String(safePage));
  }, [safePage]);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const rangeStart = sortedRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, sortedRows.length);

  function handlePageSizeChange(nextValue: string) {
    const parsed = Number(nextValue);
    if (!Number.isFinite(parsed)) return;
    setPageSize(parsed);
    setPage(1);
    try {
      window.localStorage.setItem(ROWS_STORAGE_KEY, String(parsed));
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

  function resetFilters() {
    setSearch("");
    setSortBy("score");
    setPage(1);
  }

  if (isLoading && rows.length === 0) {
    return (
      <div className="flex flex-col gap-5" aria-label="Loading leaderboard">
        <Skeleton className="h-[360px] w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  if (error && rows.length === 0) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 p-5"
      >
        <p className="flex items-center gap-2 text-sm font-semibold">
          <CircleAlert className="size-4 text-destructive" aria-hidden />
          Could not load the leaderboard.
        </p>
        <p className="text-xs text-muted-foreground">{error}</p>
        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={onRetry}>
          <RefreshCw className="size-3.5" aria-hidden />
          Try again
        </Button>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-border/70 bg-card shadow-xs">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Trophy className="size-5" />
            </EmptyMedia>
            <EmptyTitle>No leaderboard activity yet</EmptyTitle>
            <EmptyDescription>
              Log calls, qualify leads, or close deals to appear on the board.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  const podiumRows = rows.slice(0, 3);

  return (
    <div
      aria-busy={isLoading}
      className={cn("flex min-w-0 flex-col gap-5", isLoading && "opacity-70")}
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

      {/* Spotlight Arena Stage */}
      <SpotlightStage
        rows={rows}
        podiumRows={podiumRows}
        meRow={meRow}
        meAgentId={meAgentId}
        period={period}
        rangeText={rangeText}
        isLoading={isLoading}
        onPeriodChange={onPeriodChange}
        onRetry={onRetry}
        onCheer={onCheer}
        onInspect={setSpotlight}
      />

      {/* Full Standings Feed */}
      <section
        aria-label="Standings feed"
        className="min-w-0 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs"
      >
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-muted/25 px-4 py-3">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search agent or code…"
              aria-label="Search leaderboard"
              className="h-8 bg-background pr-7 pl-8 text-xs"
            />
            {search !== "" ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>

          {isFiltered ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="h-8 gap-1 px-2 text-xs text-muted-foreground sm:ml-auto"
            >
              <RotateCcw className="size-3" aria-hidden />
              Reset
            </Button>
          ) : null}
        </div>

        {sortedRows.length === 0 ? (
          <div className="p-6">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchX className="size-5" />
                </EmptyMedia>
                <EmptyTitle>{`No agents match ‘${trimmedSearch}’`}</EmptyTitle>
                <EmptyDescription>Try a different name or clear the search.</EmptyDescription>
                <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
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
                    <TableHead className="w-24 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Placement
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Agent
                    </TableHead>
                    <TableHead className="w-28 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      League
                    </TableHead>
                    <TableHead className="w-36 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Momentum
                    </TableHead>
                    <TableHead className="w-20 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider">
                      <button
                        type="button"
                        onClick={() => setSortBy("conversions")}
                        className={cn(
                          "ml-auto inline-flex items-center gap-1 uppercase transition-colors hover:text-foreground",
                          sortBy === "conversions" ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        Won
                        {sortBy === "conversions" ? (
                          <ArrowDown className="size-3" aria-hidden />
                        ) : null}
                      </button>
                    </TableHead>
                    <TableHead className="w-24 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider">
                      <button
                        type="button"
                        onClick={() => setSortBy("qualified")}
                        className={cn(
                          "ml-auto inline-flex items-center gap-1 uppercase transition-colors hover:text-foreground",
                          sortBy === "qualified" ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        Qualified
                        {sortBy === "qualified" ? (
                          <ArrowDown className="size-3" aria-hidden />
                        ) : null}
                      </button>
                    </TableHead>
                    <TableHead className="w-24 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider">
                      <button
                        type="button"
                        onClick={() => setSortBy("activities")}
                        className={cn(
                          "ml-auto inline-flex items-center gap-1 uppercase transition-colors hover:text-foreground",
                          sortBy === "activities" ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        Outreach
                        {sortBy === "activities" ? (
                          <ArrowDown className="size-3" aria-hidden />
                        ) : null}
                      </button>
                    </TableHead>
                    <TableHead className="w-40 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider">
                      <button
                        type="button"
                        onClick={() => setSortBy("score")}
                        className={cn(
                          "ml-auto inline-flex items-center gap-1 uppercase transition-colors hover:text-foreground",
                          sortBy === "score" ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        Points
                        {sortBy === "score" ? <ArrowDown className="size-3" aria-hidden /> : null}
                      </button>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedRows.map((row, idx) => {
                    const displayRank =
                      sortBy === "score" ? row.rank : (safePage - 1) * pageSize + idx + 1;
                    const isMe = meAgentId === row.agent_id;
                    const scorePct =
                      maxScore > 0 ? Math.min(100, Math.round((row.score / maxScore) * 100)) : 0;
                    const badges = achievementsFor(row, boardHighs).slice(0, 2);
                    const league = leagueFor(row.score);
                    const LeagueIcon = league.Icon;

                    const barColor =
                      displayRank === 1
                        ? "bg-fuchsia-500"
                        : displayRank === 2
                          ? "bg-rose-500"
                          : displayRank === 3
                            ? "bg-orange-500"
                            : "bg-violet-500";

                    const rankChipClass =
                      displayRank === 1
                        ? "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300"
                        : displayRank === 2
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : displayRank === 3
                            ? "bg-orange-500/15 text-orange-700 dark:text-orange-300"
                            : "text-xs text-muted-foreground";

                    return (
                      <TableRow
                        key={row.agent_id}
                        onClick={(e) => {
                          if (isRowClickIgnored(e.target)) return;
                          setSpotlight(row);
                        }}
                        className={cn(
                          "group cursor-pointer transition-colors hover:bg-muted/35",
                          isMe && "bg-violet-500/[0.05]",
                        )}
                      >
                        <TableCell className="py-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "inline-flex size-6 items-center justify-center rounded-md font-bold tabular-nums",
                                rankChipClass,
                              )}
                            >
                              {displayRank === 1 ? (
                                <Crown className="size-3.5" aria-label="Rank 1" />
                              ) : displayRank === 2 ? (
                                <Medal className="size-3.5" aria-label="Rank 2" />
                              ) : displayRank === 3 ? (
                                <Award className="size-3.5" aria-label="Rank 3" />
                              ) : (
                                displayRank
                              )}
                            </span>
                            {sortBy === "score" ? <RankDeltaBadge row={row} /> : null}
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              aria-hidden
                              className={cn(
                                "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                                avatarColor(row.agent_id),
                              )}
                            >
                              {initialsOf(row.display_name)}
                            </span>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="block max-w-44 truncate text-sm font-semibold text-foreground group-hover:text-primary"
                                  title={row.display_name}
                                >
                                  {row.display_name}
                                </span>
                                {isMe ? (
                                  <span className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                                    You
                                  </span>
                                ) : null}
                                {badges.map(({ id, label, Icon, toneClass }) => (
                                  <span
                                    key={id}
                                    title={label}
                                    className={cn(
                                      "hidden shrink-0 items-center rounded p-0.5 lg:inline-flex",
                                      toneClass,
                                    )}
                                  >
                                    <Icon className="size-3" aria-hidden />
                                  </span>
                                ))}
                              </div>
                              <span className="block font-mono text-[11px] text-muted-foreground">
                                {row.agent_code}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                              league.pillClass,
                            )}
                          >
                            <LeagueIcon className="size-3" aria-hidden />
                            {league.label}
                          </span>
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <MomentumBadge row={row} />
                            <StreakBadge days={row.streak_days} />
                          </div>
                        </TableCell>
                        <TableCell
                          className={cn(
                            "py-3 text-right text-sm tabular-nums",
                            sortBy === "conversions" || row.conversions > 0
                              ? "font-semibold text-emerald-600 dark:text-emerald-400"
                              : "text-muted-foreground/60",
                          )}
                        >
                          {row.conversions}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "py-3 text-right text-sm tabular-nums",
                            sortBy === "qualified"
                              ? "font-bold text-violet-600 dark:text-violet-400"
                              : "text-foreground/85",
                          )}
                        >
                          {row.qualified}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "py-3 text-right text-sm tabular-nums",
                            sortBy === "activities"
                              ? "font-bold text-foreground"
                              : "text-muted-foreground",
                          )}
                        >
                          {row.activities}
                        </TableCell>
                        <TableCell className="py-3 text-right">
                          <div className="ml-auto flex max-w-[132px] flex-col items-end gap-1">
                            <ScoreExplainer
                              row={row}
                              triggerClassName="text-sm font-bold text-foreground tabular-nums"
                            >
                              {row.score}
                            </ScoreExplainer>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn("h-full rounded-full", barColor)}
                                style={{ width: `${row.score > 0 ? Math.max(4, scorePct) : 0}%` }}
                              />
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile list */}
            <ul className="divide-y divide-border md:hidden">
              {pagedRows.map((row, idx) => {
                const displayRank =
                  sortBy === "score" ? row.rank : (safePage - 1) * pageSize + idx + 1;
                const isMe = meAgentId === row.agent_id;
                const league = leagueFor(row.score);
                return (
                  <li
                    key={row.agent_id}
                    onClick={() => setSpotlight(row)}
                    className={cn(
                      "cursor-pointer space-y-2 p-4 transition-colors hover:bg-muted/30",
                      isMe && "bg-violet-500/[0.05]",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="w-6 text-center text-xs font-bold tabular-nums text-muted-foreground">
                          #{displayRank}
                        </span>
                        <span
                          aria-hidden
                          className={cn(
                            "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                            avatarColor(row.agent_id),
                          )}
                        >
                          {initialsOf(row.display_name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {row.display_name}
                            {isMe ? (
                              <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                                You
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            <span className="font-mono">{row.agent_code}</span> · {league.label}
                          </p>
                        </div>
                      </div>
                      <span className="text-base font-bold tabular-nums">{row.score} pts</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                      <span>
                        {row.conversions} won · {row.qualified} qual. · {row.activities} touches
                      </span>
                      <div className="flex items-center gap-1">
                        <RankDeltaBadge row={row} />
                        <StreakBadge days={row.streak_days} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* QA.MD §11 always-visible pagination footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
              <p className="text-xs tabular-nums text-muted-foreground">
                Showing {rangeStart}–{rangeEnd} of {sortedRows.length}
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
      </section>

      {/* Agent Spotlight Modal */}
      <Dialog
        open={spotlight !== null}
        onOpenChange={(open) => {
          if (!open) setSpotlight(null);
        }}
      >
        <DialogContent className="w-[95vw] overflow-hidden rounded-2xl p-0 sm:max-w-[520px]">
          {spotlight ? (
            <>
              {(() => {
                const league = leagueFor(spotlight.score);
                const LeagueIcon = league.Icon;
                const earned = achievementsFor(spotlight, boardHighs);
                const nextPct =
                  league.nextThreshold !== null
                    ? Math.min(
                        100,
                        Math.round(
                          ((spotlight.score - league.minScore) /
                            Math.max(1, league.nextThreshold - league.minScore)) *
                            100,
                        ),
                      )
                    : 100;
                return (
                  <DialogHeader className="border-b bg-muted/30 px-6 py-4">
                    <div className="flex items-center gap-3 pr-6">
                      <span
                        className={cn(
                          "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                          avatarColor(spotlight.agent_id),
                        )}
                      >
                        {initialsOf(spotlight.display_name)}
                      </span>
                      <div className="min-w-0">
                        <DialogTitle className="flex items-center gap-2 text-base">
                          <span className="truncate">{spotlight.display_name}</span>
                          <span className="shrink-0 font-mono text-xs font-bold text-muted-foreground">
                            #{spotlight.rank}
                          </span>
                        </DialogTitle>
                        <DialogDescription className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-mono">{spotlight.agent_code}</span>
                          <span>·</span>
                          <span className="font-bold text-foreground tabular-nums">
                            {spotlight.score} pts
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0 text-[10px] font-semibold",
                              league.pillClass,
                            )}
                          >
                            <LeagueIcon className="size-2.5" aria-hidden />
                            {league.label}
                          </span>
                        </DialogDescription>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
                        <span>
                          {league.nextLabel && league.nextThreshold !== null
                            ? `${Math.max(0, league.nextThreshold - spotlight.score)} pts to ${league.nextLabel} League`
                            : "Diamond League achieved"}
                        </span>
                        <span className="font-semibold text-foreground">{nextPct}%</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-fuchsia-500"
                          style={{ width: `${Math.max(spotlight.score > 0 ? 6 : 0, nextPct)}%` }}
                        />
                      </div>
                    </div>

                    {earned.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {earned.map(({ id, label, Icon, toneClass }) => (
                          <span
                            key={id}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                              toneClass,
                            )}
                          >
                            <Icon className="size-3" aria-hidden />
                            {label}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </DialogHeader>
                );
              })()}
              <div className="p-6">
                <AgentDetail row={spotlight} id={`spotlight-${spotlight.agent_id}`} />
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
