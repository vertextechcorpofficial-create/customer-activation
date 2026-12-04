"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronsUpDown, Lock, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { StatusPill } from "./status-pill";
import { stageTone } from "../lib/stage-tone";
import { ActivityForm } from "./activity-form";
import { ActivityTimeline } from "./activity-timeline";
import { ClaimPanel } from "./claim-panel";
import { MoveLeadDialog } from "./move-lead-dialog";
import { useActivities } from "../hooks/use-activities";
import { useClaims } from "../hooks/use-claims";
import { useLeadRecord } from "../hooks/use-lead-record";
import { useStages } from "../hooks/use-stages";
import { isTerminalStage, type Stage } from "../types/pipeline.schema";

interface TelemarketingProduct {
  product_id: number;
  product_code: string;
  name: string;
  is_active: number | boolean;
  sort_order: number | null;
}

const PRODUCTS_URL = "/api/customer-activation/telemarketing/telemarketing-products";

/**
 * Active products for name resolution. Never throws: a missing catalog
 * resolves to an empty list and every product row renders nothing.
 */
function useProducts() {
  const [products, setProducts] = useState<TelemarketingProduct[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(PRODUCTS_URL, { cache: "no-store" });
        const body = (await res.json().catch(() => null)) as {
          success: boolean;
          data?: TelemarketingProduct[];
        } | null;
        if (!res.ok || !body?.success) throw new Error("Could not load products");
        if (!cancelled) setProducts((body.data ?? []).filter((p) => Number(p.is_active) === 1));
      } catch {
        if (!cancelled) setProducts([]);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { products };
}

function Field({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm" title={value}>
        {value}
      </dd>
    </div>
  );
}

/** Searchable stage picker backed by the `telemarketing_stage` table. */
function StageCombobox({
  value,
  onValueChange,
  stages,
  disabled,
}: {
  value: string;
  onValueChange: (value: string) => void;
  stages: Stage[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const filtered = query
    ? stages.filter(
        (stage) =>
          stage.stage_name.toLowerCase().includes(query) ||
          stage.stage_code.toLowerCase().includes(query),
      )
    : stages;
  const selected = stages.find((stage) => String(stage.stage_id) === value);
  const label = selected?.stage_name ?? "Select a stage";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id="lead-stage"
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="h-9 w-full justify-between px-3 text-sm font-normal"
        >
          <span
            className={cn("min-w-0 flex-1 truncate text-left", !selected && "text-muted-foreground")}
            title={label}
          >
            {label}
          </span>
          <ChevronsUpDown className="ml-1.5 size-3.5 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-[260px] max-w-[calc(100vw-2rem)] p-0"
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search stages…"
            value={search}
            onValueChange={setSearch}
          />
          <CommandList
            className="max-h-64 overflow-y-auto overscroll-contain"
            onWheel={(e) => e.stopPropagation()}
          >
            <CommandEmpty>No stages found.</CommandEmpty>
            <CommandGroup>
              {filtered.map((stage) => {
                const isSelected = value === String(stage.stage_id);
                return (
                  <CommandItem
                    key={stage.stage_id}
                    value={`${stage.stage_name} ${stage.stage_id}`}
                    onSelect={() => {
                      onValueChange(String(stage.stage_id));
                      setOpen(false);
                      setSearch("");
                    }}
                  >
                    <Check
                      className={cn("mr-2 size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate" title={stage.stage_name}>
                        {stage.stage_name}
                      </span>
                      <span
                        className="block truncate font-mono text-xs text-muted-foreground"
                        title={stage.stage_code}
                      >
                        {stage.stage_code}
                      </span>
                    </div>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** One lead: hero, metric band, activity, claim, stage and contact. */
export function LeadDetailView({ leadId }: { leadId: number }) {
  const { lead, tags, isLoading, error, refresh } = useLeadRecord(leadId);
  const { stages, isLoading: stagesLoading } = useStages();
  const { products } = useProducts();
  const {
    activities,
    isLoading: activitiesLoading,
    isCreating,
    error: activitiesError,
    refresh: refreshActivities,
    log,
  } = useActivities(leadId);
  const { agentId, claimants } = useClaims(leadId);
  const [targetStage, setTargetStage] = useState<Stage | null>(null);

  const currentStage = useMemo(
    () => stages.find((stage) => stage.stage_id === lead?.stage_id),
    [stages, lead?.stage_id],
  );

  // The route metadata is the generic "Lead"; name the record once it loads.
  useEffect(() => {
    if (lead) document.title = `${lead.company_name} (${lead.lead_code})`;
  }, [lead]);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-[1600px] space-y-4" aria-label="Loading lead">
        <Skeleton className="h-32 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          <Skeleton className="h-72 w-full lg:col-span-2" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-[1600px]">
        <div className="grid gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm font-medium">Could not load the lead.</p>
          <p className="text-sm text-muted-foreground" role="alert">
            {error}
          </p>
          <div>
            <Button size="sm" variant="outline" onClick={() => void refresh()}>
              <RefreshCw className="size-4" aria-hidden />
              Retry
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!lead) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ArrowLeft />
          </EmptyMedia>
          <EmptyTitle>Lead not available</EmptyTitle>
          <EmptyDescription>
            This lead no longer exists, or the id is not a lead id.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const isTerminal = currentStage ? isTerminalStage(currentStage) : false;
  const isUnderVerification = lead.pending_verification_id != null;
  const isLocked = isTerminal || isUnderVerification;
  const lockedReason = isTerminal
    ? "This lead is in a terminal stage and is permanently locked."
    : isUnderVerification
      ? "This lead is under verification and cannot be claimed or released until reviewed."
      : null;

  const handleStageChange = (value: string) => {
    if (isLocked) return;
    const target = stages.find((stage) => stage.stage_id === Number(value));
    if (!target || target.stage_id === lead.stage_id) return;
    setTargetStage(target);
  };

  const activeClaimants = claimants.length;
  const claimedByMe =
    agentId !== null && claimants.some((claimant) => claimant.agent_id === agentId);
  // Read-only identity fact: an unknown or null product_id renders nothing,
  // never a placeholder — same for an empty catalog.
  const productName =
    lead.product_id == null
      ? null
      : (products.find((p) => p.product_id === lead.product_id)?.name ?? null);

  return (
    <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-col gap-3">
      {/* Slim flat action strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
        <Button asChild variant="ghost" size="sm" className="-ml-2 h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground">
          <Link href="/customer-activation/telemarketing/telemarketing-pipeline/pool">
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to pool
          </Link>
        </Button>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {lead.lead_code}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            aria-label="Refresh lead"
            title="Refresh lead"
            onClick={() => {
              void refresh();
              void refreshActivities();
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden />
          </Button>
        </div>
      </div>

      {/* Compact identity header card */}
      <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Lead record · {lead.source.replace(/_/g, " ")}
            </p>
            <h1
              className="mt-0.5 line-clamp-2 text-lg font-semibold tracking-tight break-words sm:text-xl"
              title={lead.company_name}
            >
              {lead.company_name}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {claimedByMe ? (
              <StatusPill tone="info">Claimed by you</StatusPill>
            ) : activeClaimants > 0 ? (
              <StatusPill tone="neutral">
                {activeClaimants} active claimant{activeClaimants === 1 ? "" : "s"}
              </StatusPill>
            ) : (
              <StatusPill tone="neutral">Unclaimed</StatusPill>
            )}
            {isUnderVerification ? (
              <StatusPill tone="warning">Under verification</StatusPill>
            ) : isTerminal ? (
              <StatusPill tone="neutral">Locked</StatusPill>
            ) : null}
            {tags.slice(0, 3).map((tag) => (
              <span
                key={tag.tag_id}
                role="img"
                aria-label={tag.tag_name}
                title={tag.tag_name}
                className="size-2.5 rounded-full border border-border"
                style={{ backgroundColor: tag.color ?? "transparent" }}
              />
            ))}
            {tags.length > 3 ? (
              <span className="text-[11px] tabular-nums text-muted-foreground">
                +{tags.length - 3}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Compact KPI strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <div className="rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Activities logged
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{activities.length}</p>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-3.5 shadow-xs">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Active claimants
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{activeClaimants}</p>
        </div>
        <div className="col-span-2 rounded-xl border border-border/60 bg-card p-3.5 shadow-xs sm:col-span-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Current stage
          </p>
          <p className="mt-1.5">
            {currentStage ? (
              <StatusPill tone={stageTone(currentStage)}>
                {currentStage.stage_name}
              </StatusPill>
            ) : (
              <StatusPill tone="neutral">Unknown stage</StatusPill>
            )}
          </p>
        </div>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-3">
        <Card className="rounded-xl border border-border/60 bg-card shadow-xs lg:col-span-2">
          <CardHeader className="pb-3">
            <h2 className="text-sm font-semibold leading-none">Current activity</h2>
          </CardHeader>
          <CardContent className="space-y-4">
            {activitiesError ? (
              <div className="space-y-2">
                <p className="text-sm text-destructive" role="alert">
                  {activitiesError}
                </p>
                <Button size="sm" variant="outline" className="h-8 gap-1.5 px-3 text-xs" onClick={() => void refreshActivities()}>
                  <RefreshCw className="size-3.5" aria-hidden />
                  Retry
                </Button>
              </div>
            ) : (
              <ActivityTimeline activities={activities} isLoading={activitiesLoading} />
            )}
            {isTerminal ? (
              <div className="border-t border-border/60 pt-4">
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Lock className="size-3.5 shrink-0" aria-hidden />
                  Closed leads are permanently locked and cannot accept new activities.
                </p>
              </div>
            ) : (
              <div className="border-t border-border/60 pt-4">
                <ActivityForm onSubmit={log} isPending={isCreating} />
              </div>
            )}
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-3">
          <ClaimPanel leadId={lead.lead_id} lockedReason={lockedReason} />

          <Card className="rounded-xl border border-border/60 bg-card shadow-xs">
            <CardHeader className="pb-3">
              <h2 className="text-sm font-semibold leading-none">Stage</h2>
              <CardDescription className="text-xs">
                Every stage move requires a comment. Moving to a terminal stage requires proof and
                verifier approval.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {isUnderVerification ? (
                <div
                  role="note"
                  className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-foreground"
                >
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  <p>
                    Under verification — stage changes are locked until a verifier approves or
                    rejects the terminal stage request.
                  </p>
                </div>
              ) : isTerminal ? (
                <div
                  role="note"
                  className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground"
                >
                  <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <p>Verified terminal stage — this lead is permanently locked and immutable.</p>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="lead-stage" className="text-xs">Current stage</Label>
                <StageCombobox
                  value={String(lead.stage_id)}
                  stages={stages}
                  disabled={stagesLoading || isLocked}
                  onValueChange={handleStageChange}
                />
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>Now in </span>
                  {currentStage ? (
                    <StatusPill tone={stageTone(currentStage)}>
                      {currentStage.stage_name}
                    </StatusPill>
                  ) : (
                    "an unknown stage"
                  )}
                </p>
              </div>

              {lead.lost_reason ? (
                <p className="text-xs text-muted-foreground">
                  Lost reason: {lead.lost_reason}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <MoveLeadDialog
            open={targetStage !== null}
            onOpenChange={(open) => {
              if (!open) setTargetStage(null);
            }}
            leadId={lead.lead_id}
            leadLabel={`${lead.company_name} (${lead.lead_code})`}
            fromStage={currentStage ?? null}
            targetStage={targetStage}
            onSuccess={() => {
              setTargetStage(null);
              void refresh();
              void refreshActivities();
            }}
          />

          <Card className="rounded-xl border border-border/60 bg-card shadow-xs">
            <CardHeader className="pb-3">
              <h2 className="text-sm font-semibold leading-none">Contact</h2>
              <CardDescription className="text-xs">The details captured when the lead was created.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-3 sm:grid-cols-2">
                <Field label="Company" value={lead.company_name} />
                <Field label="Contact" value={lead.contact_name} />
                <Field label="Position" value={lead.contact_position} />
                <Field label="Mobile" value={lead.mobile} />
                <Field label="Email" value={lead.email} />
                <Field label="Address" value={lead.address} />
                <Field label="Industry" value={lead.industry} />
                {productName ? <Field label="Product" value={productName} /> : null}
                <Field label="Need" value={lead.need} />
                <Field label="Referral code" value={lead.referral_code} />
                <Field label="Campaign code" value={lead.campaign_code} />
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
