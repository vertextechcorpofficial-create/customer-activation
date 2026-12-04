"use client";

import { useState } from "react";
import { MotionConfig } from "framer-motion";
import { RefreshCw, RotateCcw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PeriodSelect, rollingPeriodOptions } from "./components/period-select";
import { LeaderboardTable } from "./components/leaderboard-table";
import { useLeaderboard } from "./hooks/use-leaderboard";
import {
  LEADERBOARD_PERIODS,
  type LeaderboardPeriod,
  type LeaderboardRange,
} from "./types/leaderboard.schema";

const DEFAULT_PERIOD: LeaderboardPeriod = 30;

const rangeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

const PERIOD_SELECT_OPTIONS = rollingPeriodOptions(LEADERBOARD_PERIODS);

/** "15 Oct – 22 Oct" from Manila wall-clock stamps ("YYYY-MM-DD HH:mm:ss"). */
function formatRangeShort(range: LeaderboardRange): string {
  const toDate = (stamp: string): Date | null => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(stamp);
    if (!match) return null;
    const date = new Date(`${match[1]}-${match[2]}-${match[3]}T12:00:00+08:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const start = toDate(range.start);
  const end = toDate(range.end);
  if (!start || !end) return "";
  return `${rangeFormat.format(start)} – ${rangeFormat.format(end)}`;
}

export function UserLeaderboardModule() {
  const [period, setPeriod] = useState<LeaderboardPeriod>(DEFAULT_PERIOD);
  const [search, setSearch] = useState("");
  const { rows, range, isLoading, error, refresh } = useLeaderboard(period);
  const rangeText = range ? formatRangeShort(range) : "";
  const isFiltered = search.trim() !== "" || period !== DEFAULT_PERIOD;

  function resetFilters() {
    setSearch("");
    setPeriod(DEFAULT_PERIOD);
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 p-2 sm:p-4">
        {/* Anchored Page Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">Leaderboard</h1>
              <span
                className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground"
                aria-live="polite"
              >
                {rows.length} {rows.length === 1 ? "agent" : "agents"}
              </span>
              {rangeText !== "" ? (
                <span className="hidden text-xs tabular-nums text-muted-foreground md:inline">
                  · {rangeText}
                </span>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">
              Compare top-performing telemarketing agents by score, conversions, and activity.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search agents…"
                aria-label="Search leaderboard by agent name or code"
                className="h-8 bg-background pr-7 pl-8 text-xs"
              />
              {search !== "" ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </div>

            <PeriodSelect
              value={String(period)}
              options={PERIOD_SELECT_OPTIONS}
              onChange={(value) => {
                const next = Number(value);
                if (LEADERBOARD_PERIODS.includes(next as LeaderboardPeriod)) {
                  setPeriod(next as LeaderboardPeriod);
                }
              }}
            />

            {isFiltered ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetFilters}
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
              disabled={isLoading}
              onClick={() => void refresh()}
              aria-label="Refresh leaderboard"
              title="Refresh"
            >
              <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
            </Button>
          </div>
        </div>

        <LeaderboardTable
          rows={rows}
          isLoading={isLoading}
          error={error}
          onRetry={() => void refresh()}
          search={search}
          onResetSearch={() => setSearch("")}
        />
      </div>
    </MotionConfig>
  );
}
