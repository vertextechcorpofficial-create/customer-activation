"use client";

import { useState, type FormEvent } from "react";
import {
  CalendarClock,
  Loader2,
  Mail,
  MapPin,
  Phone,
  StickyNote,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  ACTIVITY_KINDS,
  OUTCOMES_BY_KIND,
  kindSupportsDuration,
  type ActivityCreate,
  type ActivityKind,
  type ActivityOutcome,
} from "../types/pipeline.schema";
import type { ActivityDraft } from "../hooks/use-activities";

const KIND_ICON: Record<ActivityKind, LucideIcon> = {
  call: Phone,
  email: Mail,
  visit: MapPin,
  meeting: Users,
  note: StickyNote,
};

const NOTES_PLACEHOLDER: Record<ActivityKind, string> = {
  call: "Key takeaways from the call…",
  email: "Subject or summary of the email…",
  visit: "Summary of the on-site visit…",
  meeting: "Attendees, decisions, and next steps…",
  note: "Write an internal note about this lead…",
};

function phInputFromDate(date: Date): string {
  return date
    .toLocaleString("sv-SE", { timeZone: "Asia/Manila" })
    .replace(" ", "T")
    .slice(0, 16);
}

function phNowInput(): string {
  return phInputFromDate(new Date());
}

function phPlusDaysInput(days: number): string {
  const next = new Date();
  next.setDate(next.getDate() + days);
  next.setHours(9, 0, 0, 0);
  return phInputFromDate(next);
}

function phTimestamp(local: string): string {
  return new Date(`${local}:00+08:00`).toLocaleString("sv-SE", {
    timeZone: "Asia/Manila",
  });
}

export function ActivityForm({
  onSubmit,
  isPending = false,
}: {
  onSubmit: (draft: ActivityDraft) => Promise<boolean>;
  isPending?: boolean;
}) {
  const [kind, setKind] = useState<ActivityKind>("call");
  const [outcome, setOutcome] = useState<ActivityOutcome | "">("");
  const [notes, setNotes] = useState("");
  const [duration, setDuration] = useState("");
  const [occurredAt, setOccurredAt] = useState(phNowInput);
  const [nextFollowUp, setNextFollowUp] = useState("");
  const [showFollowUpInput, setShowFollowUpInput] = useState(false);

  const showDuration = kindSupportsDuration(kind);
  const outcomes = kind === "note" ? [] : OUTCOMES_BY_KIND[kind];
  const needsOutcome = kind !== "note" && !outcome;
  const needsNotes = kind === "note" && notes.trim().length === 0;
  const suggestFollowUp = outcome === "callback" || outcome === "no_answer";

  function handleKindChange(nextKind: ActivityKind) {
    setKind(nextKind);
    if (nextKind === "note") {
      setOutcome("");
      setDuration("");
      return;
    }
    const validForNext = OUTCOMES_BY_KIND[nextKind].some((item) => item.value === outcome);
    if (!validForNext) setOutcome("");
    if (!kindSupportsDuration(nextKind)) setDuration("");
  }

  function applyFollowUpPreset(days: number) {
    setNextFollowUp(phPlusDaysInput(days));
    setShowFollowUpInput(true);
  }

  function clearFollowUp() {
    setNextFollowUp("");
    setShowFollowUpInput(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (needsOutcome || needsNotes) return;

    const ok = await onSubmit({
      kind,
      outcome: kind === "note" ? null : (outcome as ActivityCreate["outcome"]),
      notes: notes.trim() || null,
      duration_minutes: showDuration && duration !== "" ? Number(duration) : null,
      occurred_at: occurredAt ? phTimestamp(occurredAt) : undefined,
      next_follow_up_at: nextFollowUp ? phTimestamp(nextFollowUp) : undefined,
    });

    if (ok) {
      setOutcome("");
      setNotes("");
      setDuration("");
      setOccurredAt(phNowInput());
      setNextFollowUp("");
      setShowFollowUpInput(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3.5"
    >
      {/* Top bar: type switcher on the left, occurred-at timestamp on the right */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="radiogroup"
          aria-label="Activity type"
          className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-border/60 bg-muted/70 p-0.5"
        >
          {ACTIVITY_KINDS.map((option) => {
            const Icon = KIND_ICON[option];
            const active = kind === option;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleKindChange(option)}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  active
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3 shrink-0" aria-hidden />
                {option}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <Label htmlFor="activity-occurred-at" className="sr-only">
            Occurred at
          </Label>
          <Input
            id="activity-occurred-at"
            type="datetime-local"
            value={occurredAt}
            onChange={(e) => setOccurredAt(e.target.value)}
            aria-label="Occurred at"
            title="Occurred at"
            className="h-8 w-auto bg-background text-xs tabular-nums"
          />
        </div>
      </div>

      {/* Outcome + Duration row (only for non-note activities) */}
      {kind !== "note" ? (
        <div className={cn("grid gap-2.5", showDuration ? "sm:grid-cols-3" : "sm:grid-cols-1")}>
          <div className={cn("space-y-1", showDuration && "sm:col-span-2")}>
            <Label htmlFor="activity-outcome" className="text-xs text-muted-foreground">
              Outcome <span className="text-destructive">*</span>
            </Label>
            <Select
              value={outcome}
              onValueChange={(v) => setOutcome(v as ActivityOutcome)}
            >
              <SelectTrigger id="activity-outcome" className="h-8 w-full bg-background text-xs">
                <SelectValue placeholder="Select outcome" />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {outcomes.map((option) => (
                  <SelectItem key={option.value} value={option.value} className="text-xs">
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {showDuration ? (
            <div className="space-y-1">
              <Label htmlFor="activity-duration" className="text-xs text-muted-foreground">
                Duration (min)
              </Label>
              <Input
                id="activity-duration"
                type="number"
                min={0}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="0"
                className="h-8 bg-background text-xs tabular-nums"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Notes composer */}
      <div className="space-y-1">
        <Label htmlFor="activity-notes" className="sr-only">
          {kind === "note" ? "Note" : "Notes"}
        </Label>
        <Textarea
          id="activity-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={NOTES_PLACEHOLDER[kind]}
          className="min-h-[76px] resize-none bg-background text-xs"
        />
      </div>

      {/* Single-row footer: inline follow-up controls on left, primary submit on right */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              "inline-flex items-center gap-1 text-xs",
              suggestFollowUp && !nextFollowUp ? "font-medium text-primary" : "text-muted-foreground",
            )}
          >
            <CalendarClock className="size-3.5 shrink-0" aria-hidden />
            Follow-up
          </span>

          {showFollowUpInput || nextFollowUp ? (
            <div className="flex items-center gap-1">
              <Input
                id="activity-followup"
                type="datetime-local"
                aria-label="Next follow-up"
                value={nextFollowUp}
                onChange={(e) => setNextFollowUp(e.target.value)}
                className="h-7 w-auto bg-background px-2 text-xs tabular-nums"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground hover:text-foreground"
                onClick={clearFollowUp}
                aria-label="Clear next follow-up"
                title="Clear follow-up"
              >
                <X className="size-3.5" aria-hidden />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              {([1, 3, 7] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => applyFollowUpPreset(days)}
                  className="inline-flex h-7 items-center rounded-md border border-border/60 bg-background px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:text-foreground"
                >
                  +{days}d
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowFollowUpInput(true)}
                className="inline-flex h-7 items-center rounded-md border border-dashed border-border/70 px-2 text-xs text-muted-foreground transition-colors hover:border-border hover:text-foreground"
              >
                Custom
              </button>
            </div>
          )}
        </div>

        <Button
          type="submit"
          size="sm"
          className="h-8 gap-1.5 px-3.5 text-xs"
          disabled={isPending || needsOutcome || needsNotes}
        >
          {isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          {isPending ? "Logging…" : kind === "note" ? "Add note" : "Log activity"}
        </Button>
      </div>
    </form>
  );
}
