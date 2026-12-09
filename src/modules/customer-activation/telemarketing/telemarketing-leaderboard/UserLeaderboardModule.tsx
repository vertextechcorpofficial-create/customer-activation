"use client";

import { useCallback, useState } from "react";
import { MotionConfig } from "framer-motion";
import { LeaderboardTable } from "./components/leaderboard-table";
import { useLeaderboard } from "./hooks/use-leaderboard";
import {
  type LeaderboardPeriod,
  type LeaderboardRange,
} from "./types/leaderboard.schema";

const DEFAULT_PERIOD: LeaderboardPeriod = 30;

const rangeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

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

async function fireDualConfetti() {
  if (
    typeof window === "undefined" ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }
  try {
    const mod = await import("canvas-confetti");
    const confetti = mod.default;
    const colors = ["#d946ef", "#fb7185", "#fb923c", "#facc15", "#38bdf8"];
    void confetti({
      particleCount: 55,
      angle: 60,
      spread: 58,
      origin: { x: 0.12, y: 0.65 },
      colors,
    });
    void confetti({
      particleCount: 55,
      angle: 120,
      spread: 58,
      origin: { x: 0.88, y: 0.65 },
      colors,
    });
  } catch {
    // Non-critical visual flourish.
  }
}

export function UserLeaderboardModule() {
  const [period, setPeriod] = useState<LeaderboardPeriod>(DEFAULT_PERIOD);
  const { rows, range, meAgentId, isLoading, error, refresh } = useLeaderboard(period);
  const rangeText = range ? formatRangeShort(range) : "";

  const handleCheer = useCallback(() => {
    void fireDualConfetti();
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5">
        <LeaderboardTable
          rows={rows}
          meAgentId={meAgentId}
          isLoading={isLoading}
          error={error}
          onRetry={() => void refresh()}
          period={period}
          onPeriodChange={setPeriod}
          rangeText={rangeText}
          onCheer={handleCheer}
        />
      </div>
    </MotionConfig>
  );
}
