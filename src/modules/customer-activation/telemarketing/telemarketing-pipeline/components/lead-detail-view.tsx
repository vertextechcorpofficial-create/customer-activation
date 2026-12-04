"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronsUpDown,
  Lock,
  Mail,
  Package,
  Phone,
  RefreshCw,
  ShieldAlert,
  User,
} from "lucide-react";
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
  const router = useRouter();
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
  const [targetStage, setTargetStage] = useState<Stage | null>(null);

  const currentStage = useMemo(
    () => stages.find((stage) => stage.stage_id === lead?.stage_id),
    [stages, lead?.stage_id],
  );

  // The route metadata is the generic "Lead"; name the record once it loads.
  useEffect(() => {
    if (lead) document.title = `${lead.company_name} (${lead.lead_code})`;
  }, [lead]);

  const formatSource = (raw: string) =>
    raw
      .replace(/[_-]+/g, " ")
      .replace(/\bdb\b/gi, "DB")
      .replace(/^\w/, (c) => c.toUpperCase());

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-4" aria-label="Loading lead">
        <Skeleton className="h-28 w-full rounded-xl" />
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-96 w-full rounded-xl lg:col-span-8" />
          <Skeleton className="h-96 w-full rounded-xl lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-7xl">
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

  const productName =
    lead.product_id == null
      ? null
      : (products.find((p) => p.product_id === lead.product_id)?.name ?? null);

  const handleBack = () => {
    const sameOriginReferrer =
      typeof document !== "undefined" &&
      document.referrer.length > 0 &&
      document.referrer.startsWith(window.location.origin);
    if (typeof window !== "undefined" && (window.history.length > 1 || sameOriginReferrer)) {
      router.back();
      return;
    }
    router.push("/customer-activation/telemarketing/telemarketing-pipeline");
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-4">
      {/* Slim navigation & utility strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleBack}
          className="-ml-2 h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Back
        </Button>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {lead.lead_code}
          </span>
          <Button
            type="button"
            variant="outline"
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

      {/* Focused identity hero — no redundant KPI strip */}
      <div className="rounded-xl border border-border/60 bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {formatSource(lead.source)}
              </span>
              {productName ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-foreground/85">
                  <Package className="size-3 text-muted-foreground" aria-hidden />
                  {productName}
                </span>
              ) : null}
            </div>

            <h1
              className="line-clamp-2 text-xl font-semibold tracking-tight break-words sm:text-2xl"
              title={lead.company_name}
            >
              {lead.company_name}
            </h1>

            {/* Quick reachability & tags strip */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              {lead.contact_name ? (
                <span className="inline-flex items-center gap-1.5 text-foreground/85">
                  <User className="size-3.5 text-muted-foreground" aria-hidden />
                  {lead.contact_name}
                  {lead.contact_position ? (
                    <span className="text-muted-foreground">· {lead.contact_position}</span>
                  ) : null}
                </span>
              ) : null}
              {lead.mobile ? (
                <a
                  href={`tel:${lead.mobile}`}
                  className="inline-flex items-center gap-1.5 tabular-nums hover:text-foreground"
                >
                  <Phone className="size-3.5 text-muted-foreground" aria-hidden />
                  {lead.mobile}
                </a>
              ) : null}
              {lead.email ? (
                <a
                  href={`mailto:${lead.email}`}
                  className="inline-flex items-center gap-1.5 hover:text-foreground"
                >
                  <Mail className="size-3.5 text-muted-foreground" aria-hidden />
                  {lead.email}
                </a>
              ) : null}
              {lead.next_follow_up_at ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-primary tabular-nums">
                  <CalendarClock className="size-3.5" aria-hidden />
                  Follow-up{" "}
                  {new Date(
                    `${lead.next_follow_up_at.replace(" ", "T")}+08:00`,
                  ).toLocaleString("en-PH", {
                    timeZone: "Asia/Manila",
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              ) : null}
            </div>

            {tags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {tags.map((tag) => (
                  <span
                    key={tag.tag_id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border/50 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground/85"
                    style={
                      tag.color
                        ? {
                            backgroundColor: `${tag.color}18`,
                            borderColor: `${tag.color}38`,
                          }
                        : undefined
                    }
                  >
                    {tag.color ? (
                      <span
                        className="size-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: tag.color }}
                        aria-hidden
                      />
                    ) : null}
                    {tag.tag_name}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {currentStage ? (
              <StatusPill tone={stageTone(currentStage)} className="px-2.5 py-1 text-xs">
                {currentStage.stage_name}
              </StatusPill>
            ) : null}
            {isUnderVerification ? (
              <StatusPill tone="warning" className="px-2.5 py-1 text-xs">
                <ShieldAlert className="size-3.5" aria-hidden />
                Under verification
              </StatusPill>
            ) : isTerminal ? (
              <StatusPill tone="neutral" className="px-2.5 py-1 text-xs">
                <Lock className="size-3.5" aria-hidden />
                Locked
              </StatusPill>
            ) : null}
          </div>
        </div>
      </div>

      {/* Main 8/4 workspace */}
      <div className="grid items-start gap-4 lg:grid-cols-12">
        <Card className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-5 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold leading-none">Activity</h2>
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                {activities.length}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-5 p-5">
            {activitiesError ? (
              <div className="space-y-2">
                <p className="text-sm text-destructive" role="alert">
                  {activitiesError}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 px-3 text-xs"
                  onClick={() => void refreshActivities()}
                >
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
                <ActivityForm
                  onSubmit={async (draft) => {
                    const ok = await log(draft);
                    if (ok) void refresh();
                    return ok;
                  }}
                  isPending={isCreating}
                />
              </div>
            )}
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-4 lg:col-span-4">
          <Card className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
            <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3">
              <h2 className="text-sm font-semibold leading-none">Stage</h2>
              <CardDescription className="text-xs">
                Moves require a comment; terminal stages require proof and approval.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 p-4">
              {isUnderVerification ? (
                <div
                  role="note"
                  className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-foreground"
                >
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  <p>
                    Under verification — stage changes are locked until reviewed.
                  </p>
                </div>
              ) : isTerminal ? (
                <div
                  role="note"
                  className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground"
                >
                  <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <p>Verified terminal stage — permanently locked.</p>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="lead-stage" className="text-xs">
                  Move to stage
                </Label>
                <StageCombobox
                  value={String(lead.stage_id)}
                  stages={stages}
                  disabled={stagesLoading || isLocked}
                  onValueChange={handleStageChange}
                />
              </div>

              {lead.lost_reason ? (
                <p className="text-xs text-muted-foreground">
                  Lost reason: <span className="text-foreground">{lead.lost_reason}</span>
                </p>
              ) : null}
            </CardContent>
          </Card>

          <ClaimPanel leadId={lead.lead_id} lockedReason={lockedReason} />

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

          <Card className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
            <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3">
              <h2 className="text-sm font-semibold leading-none">Details</h2>
            </CardHeader>
            <CardContent className="p-4">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Field label="Address" value={lead.address} />
                <Field label="Industry" value={lead.industry} />
                {lead.need ? (
                  <div className="space-y-0.5 sm:col-span-2">
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Need
                    </dt>
                    <dd className="text-xs leading-relaxed text-foreground">{lead.need}</dd>
                  </div>
                ) : null}
                {lead.referral_code ? (
                  <Field label="Referral code" value={lead.referral_code} />
                ) : null}
                {lead.campaign_code ? (
                  <Field label="Campaign code" value={lead.campaign_code} />
                ) : null}
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
