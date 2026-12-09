"use client";

import { Fragment } from "react";
import { formatOutcomeLabel, type Activity } from "../types/pipeline.schema";
import { StatusPill, type Tone } from "./status-pill";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatDateTime } from "@/lib/utils";
import {
  Clock,
  Download,
  ExternalLink,
  Mail,
  MapPin,
  Paperclip,
  Phone,
  StickyNote,
  Users,
  type LucideIcon,
} from "lucide-react";
import { proofDownloadUrl, proofPreviewUrl } from "../providers/proof-provider";

const KIND_ICON: Record<Activity["kind"], LucideIcon> = {
  call: Phone,
  email: Mail,
  visit: MapPin,
  meeting: Users,
  note: StickyNote,
};

const OUTCOME_TONE: Record<string, Tone> = {
  connected: "success",
  interested: "success",
  callback: "info",
  no_answer: "warning",
  wrong_number: "destructive",
  not_interested: "neutral",
};

const TONE_NODE_CLASS: Record<Tone, string> = {
  success: "border-success/30 bg-success/10 text-success",
  info: "border-info/30 bg-info/10 text-info",
  primary: "border-primary/30 bg-primary/10 text-primary",
  warning: "border-warning/30 bg-warning/10 text-warning",
  destructive: "border-destructive/30 bg-destructive/10 text-destructive",
  neutral: "border-border bg-muted text-muted-foreground",
};

function occurredAtLabel(value: string): string {
  const iso = value.includes("T") ? value : value.replace(" ", "T");
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(iso);
  const date = new Date(hasZone ? iso : `${iso}+08:00`);
  return Number.isNaN(date.getTime()) ? value : formatDateTime(date);
}

function formatDayHeading(dayKey: string): string {
  const date = new Date(`${dayKey}T00:00:00+08:00`);
  if (Number.isNaN(date.getTime())) return dayKey;
  return date.toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function ActivityTimeline({
  activities,
  isLoading,
}: {
  activities: Activity[];
  isLoading?: boolean;
}) {
  if (isLoading) {
    return (
      <div className="space-y-3" aria-live="polite">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (!activities.length) {
    return (
      <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-border/70 bg-muted/20 px-4 py-6 text-xs text-muted-foreground">
        <Clock className="size-4 shrink-0 opacity-60" aria-hidden />
        <span>No activity logged yet. Record a call, email, visit, meeting, or note below.</span>
      </div>
    );
  }

  const days = new Map<string, Activity[]>();
  for (const activity of activities) {
    const key =
      activity.occurred_at.length >= 10 ? activity.occurred_at.slice(0, 10) : activity.occurred_at;
    const list = days.get(key);
    if (list) list.push(activity);
    else days.set(key, [activity]);
  }

  return (
    <div className="lg:max-h-[54dvh] lg:overflow-y-auto lg:pr-1">
      <ol aria-label="Activity timeline" className="relative space-y-4">
        {[...days].map(([day, items]) => (
          <Fragment key={day}>
            <li className="sticky top-0 z-10 list-none bg-card/95 py-1 backdrop-blur">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {formatDayHeading(day)}
              </span>
            </li>
            {items.map((activity, idx) => {
              const Icon = KIND_ICON[activity.kind];
              const tone = OUTCOME_TONE[activity.outcome ?? ""] ?? "neutral";
              const isLastInDay = idx === items.length - 1;
              return (
                <li key={activity.activity_id} className="relative flex gap-3 pb-1">
                  <div className="relative flex flex-col items-center">
                    <span
                      className={cn(
                        "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border",
                        TONE_NODE_CLASS[tone],
                      )}
                      aria-hidden
                    >
                      <Icon className="size-3.5" />
                    </span>
                    {!isLastInDay ? (
                      <span
                        aria-hidden
                        className="mt-1 w-px flex-1 bg-border/70"
                      />
                    ) : null}
                  </div>

                  <div className="min-w-0 flex-1 pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold capitalize text-foreground">
                          {activity.from_stage_id != null || activity.to_stage_id != null
                            ? "Stage move"
                            : activity.kind}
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
                        {occurredAtLabel(activity.occurred_at)}
                      </span>
                    </div>

                    {activity.notes ? (
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                        {activity.notes}
                      </p>
                    ) : null}

                    {activity.proof_file_id ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <a
                          href={proofPreviewUrl(activity.proof_file_id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs text-foreground hover:bg-muted"
                        >
                          <Paperclip className="size-3" aria-hidden />
                          View proof
                          <ExternalLink className="size-3 text-muted-foreground" aria-hidden />
                        </a>
                        <a
                          href={proofDownloadUrl(activity.proof_file_id)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <Download className="size-3" aria-hidden />
                          Download
                        </a>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </Fragment>
        ))}
      </ol>
    </div>
  );
}
