"use client";

import { PerUserTable } from "./components/per-user-table";
import { usePerUserReport } from "./hooks/use-per-user-report";

export function PerUserReportModule() {
  const { rows, meAgentId, period, setPeriod, isLoading, error, refresh } =
    usePerUserReport("last_30");

  return (
    <PerUserTable
      rows={rows}
      meAgentId={meAgentId}
      isLoading={isLoading}
      error={error}
      onRetry={() => void refresh()}
      period={period}
      onPeriodChange={setPeriod}
      defaultPeriod="last_30"
    />
  );
}
