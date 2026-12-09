"use client";

import { useState } from "react";
import { Loader2, RefreshCw, UserMinus, UserPlus } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "./status-pill";
import { useClaims } from "../hooks/use-claims";

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/** Timestamps are stored as Philippine time — read them back as such. */
function formatClaimedAt(value: string): string {
  const date = new Date(`${value.replace(" ", "T")}+08:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Who is working this lead — claim or release it for the signed-in agent. */
export function ClaimPanel({
  leadId,
  lockedReason,
}: {
  leadId: number;
  lockedReason?: string | null;
}) {
  const { agentId, claimants, isLoading, error, refresh, claim, release } = useClaims(leadId);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const mine = agentId !== null && claimants.some((c) => c.agent_id === agentId);
  const locked = Boolean(lockedReason);

  const handleToggle = async () => {
    if (locked) return;
    setIsSubmitting(true);
    try {
      await (mine ? release() : claim());
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold leading-none">
            Claimed by
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
              {claimants.length}
            </span>
          </h2>
          {lockedReason ? (
            <CardDescription className="text-xs">{lockedReason}</CardDescription>
          ) : null}
        </div>
        {!locked ? (
          <Button
            type="button"
            variant={mine ? "outline" : "default"}
            size="sm"
            disabled={isLoading || isSubmitting}
            onClick={handleToggle}
            className="h-8 shrink-0 gap-1.5 px-3 text-xs"
          >
            {isSubmitting ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : mine ? (
              <UserMinus className="size-3.5" aria-hidden />
            ) : (
              <UserPlus className="size-3.5" aria-hidden />
            )}
            {mine ? "Release" : "Claim"}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-4">
        {isLoading ? (
          <div className="space-y-2.5" aria-live="polite">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="space-y-2">
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
            <Button size="sm" variant="outline" className="h-8 gap-1.5 px-3 text-xs" onClick={() => void refresh()}>
              <RefreshCw className="size-3.5" aria-hidden />
              Retry
            </Button>
          </div>
        ) : claimants.length === 0 ? (
          <p className="text-xs text-muted-foreground">Unclaimed — claim to start work.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {claimants.map((claimant) => {
              const isYou = claimant.agent_id === agentId;
              return (
                <li key={claimant.agent_id} className="flex min-w-0 items-center gap-2.5 py-2">
                  <Avatar size="sm">
                    <AvatarFallback className="text-xs font-semibold">
                      {initials(claimant.display_name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1 truncate text-sm" title={claimant.display_name}>
                    {claimant.display_name}
                  </span>
                  {isYou ? <StatusPill tone="info">you</StatusPill> : null}
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {formatClaimedAt(claimant.claimed_at)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
