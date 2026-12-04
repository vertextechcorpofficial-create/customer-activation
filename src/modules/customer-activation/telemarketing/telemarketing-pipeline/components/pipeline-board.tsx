"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Archive,
  ArrowRightLeft,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  GripVertical,
  Inbox,
  Layers,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Snowflake,
  Users,
  X,
} from "lucide-react";
import { useDebounce } from "use-debounce";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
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
import { cn } from "@/lib/utils";
import { MoveLeadDialog } from "./move-lead-dialog";
import { StatusPill } from "./status-pill";
import { stageAccentClass, stageTone } from "../lib/stage-tone";
import { useBoard } from "../hooks/use-board";
import { isTerminalStage, type LeadView, type Stage } from "../types/pipeline.schema";
import type { BoardClaimScope, BoardLead } from "../services/board-service";

interface TelemarketingProduct {
  product_id: number;
  product_code: string;
  name: string;
  is_active: number | boolean;
  sort_order: number | null;
}

const PRODUCTS_ENDPOINT =
  "/api/customer-activation/telemarketing/telemarketing-products?limit=200";

const ALL_PRODUCTS = "__all__";

function useProducts(): { products: TelemarketingProduct[] } {
  const [products, setProducts] = useState<TelemarketingProduct[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(PRODUCTS_ENDPOINT, { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { success?: boolean; data?: TelemarketingProduct[] } | null) => {
        if (!body?.success || !Array.isArray(body.data)) return;
        const active = body.data
          .filter((p) => Number(p.is_active) === 1)
          .sort(
            (a, b) =>
              (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) ||
              a.name.localeCompare(b.name),
          );
        setProducts(active);
      })
      .catch(() => {
        // An empty catalog renders no chip rather than breaking the board.
      });
    return () => controller.abort();
  }, []);
  return { products };
}

function parseDate(raw: string): Date | null {
  const parsed = new Date(raw.includes("T") ? raw : raw.replace(" ", "T"));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDay(raw: string): string {
  const date = parseDate(raw);
  return date ? date.toLocaleDateString("en-PH", { month: "short", day: "numeric" }) : raw;
}

function formatRelative(raw: string): string {
  const date = parseDate(raw);
  if (!date) return raw;
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days}d` : formatDay(raw);
}

/** Prefer the column directly under the pointer; fall back to rect/corner checks for keyboard drags. */
const boardCollisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  if (pointer.length > 0) return pointer;
  const rect = rectIntersection(args);
  return rect.length > 0 ? rect : closestCorners(args);
};

function BoardProductCombobox({
  options,
  value,
  onChange,
  disabled,
}: {
  options: TelemarketingProduct[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected =
    value === ALL_PRODUCTS ? null : options.find((p) => String(p.product_id) === value);
  const triggerLabel = selected ? selected.name : "All products";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Filter by product"
          disabled={disabled}
          className="h-8 w-full justify-between px-2.5 text-xs font-normal sm:w-44"
        >
          <span
            className={cn("min-w-0 truncate", !selected && "text-muted-foreground")}
            title={triggerLabel}
          >
            {triggerLabel}
          </span>
          <ChevronsUpDown className="ml-1.5 size-3.5 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[340px] max-w-[calc(100vw-2rem)] p-0">
        <Command>
          <CommandInput placeholder="Search products…" />
          <CommandList
            className="max-h-64 overflow-y-auto overscroll-contain"
            onWheel={(e) => e.stopPropagation()}
          >
            <CommandEmpty>No products found.</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="All products"
                onSelect={() => {
                  onChange(ALL_PRODUCTS);
                  setOpen(false);
                }}
              >
                <Check
                  className={cn(
                    "mr-2 size-4 shrink-0",
                    value === ALL_PRODUCTS ? "opacity-100" : "opacity-0",
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate">All products</span>
              </CommandItem>
              {options.map((product) => {
                const key = String(product.product_id);
                return (
                  <CommandItem
                    key={product.product_id}
                    value={`${product.name} ${product.product_id}`}
                    onSelect={() => {
                      onChange(key);
                      setOpen(false);
                    }}
                  >
                    <Check
                      className={cn("mr-2 size-4 shrink-0", value === key ? "opacity-100" : "opacity-0")}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate" title={product.name}>
                      {product.name}
                    </span>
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

function MoveMenu({
  lead,
  stages,
  disabled,
  onSelect,
}: {
  lead: LeadView;
  stages: Stage[];
  disabled?: boolean;
  onSelect: (stage: Stage) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={`Move ${lead.company_name} to another stage`}
          title="Move to another stage"
          className="size-6 shrink-0 text-muted-foreground opacity-100 transition-opacity hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 data-[state=open]:opacity-100"
        >
          <ArrowRightLeft className="size-3.5" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuRadioGroup
          value={String(lead.stage_id)}
          onValueChange={(value) => {
            const target = stages.find((s) => s.stage_id === Number(value));
            if (target) onSelect(target);
          }}
        >
          {stages.map((stage) => (
            <DropdownMenuRadioItem
              key={stage.stage_id}
              value={String(stage.stage_id)}
              className="min-h-11 md:min-h-0"
            >
              {stage.stage_name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Pure card visual — shared by the sortable card and the DragOverlay preview. */
function CardVisual({
  lead,
  productsById,
  dragHandle,
  moveControl,
  className,
  navigable = true,
}: {
  lead: BoardLead;
  productsById: Map<number, string>;
  dragHandle?: ReactNode;
  moveControl?: ReactNode;
  className?: string;
  navigable?: boolean;
}) {
  const contactName = lead.contact_name || "—";
  const contactValue = lead.mobile || lead.email;
  const productName =
    lead.product_id == null ? null : (productsById.get(lead.product_id) ?? null);
  const leadHref = `/customer-activation/telemarketing/telemarketing-pipeline/leads/${lead.lead_id}`;
  const hasBadges =
    productName !== null || lead.pending_verification_id != null || lead.is_cold;

  return (
    <article
      className={cn(
        "group relative min-w-0 rounded-lg border border-border/80 bg-card p-2.5 shadow-xs transition-shadow hover:border-border hover:shadow-sm",
        className,
      )}
    >
      {navigable ? (
        <Link
          href={leadHref}
          aria-label={`Open lead ${lead.lead_code} ${lead.company_name}`}
          className="absolute inset-0 z-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        />
      ) : null}

      {/* Row 1: Grip/Lock + Company + Hover Move */}
      <div className="flex min-w-0 items-center gap-1.5">
        {dragHandle ? <span className="relative z-10 shrink-0">{dragHandle}</span> : null}
        <span className="min-w-0 flex-1 text-[13px] font-medium leading-tight group-hover:underline">
          <span className="block truncate" title={lead.company_name}>
            {lead.company_name}
          </span>
        </span>
        {moveControl ? <span className="relative z-10 shrink-0">{moveControl}</span> : null}
      </div>

      {/* Row 2: Contact + phone/email */}
      <p className="mt-1 flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground">
        <span className="min-w-0 truncate" title={contactName}>
          {contactName}
        </span>
        {contactValue ? (
          <span className="shrink-0 tabular-nums text-[11px]">{contactValue}</span>
        ) : null}
      </p>

      {/* Row 3: Compact metadata */}
      <dl className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
        <div className="flex items-center">
          <dt className="sr-only">Lead code</dt>
          <dd className="font-mono tabular-nums" title={lead.lead_code}>
            {lead.lead_code}
          </dd>
        </div>
        <div className="flex items-center gap-1">
          <Users className="size-3 shrink-0" aria-hidden />
          <dt className="sr-only">Claimants</dt>
          <dd className="tabular-nums">{lead.claimant_count}</dd>
        </div>
        {lead.last_activity_at ? (
          <div className="flex items-center gap-1">
            <Clock className="size-3 shrink-0" aria-hidden />
            <dt className="sr-only">Last activity</dt>
            <dd>{formatRelative(lead.last_activity_at)}</dd>
          </div>
        ) : null}
        {lead.next_follow_up_at ? (
          <div className="flex items-center gap-1">
            <CalendarClock className="size-3 shrink-0" aria-hidden />
            <dt className="sr-only">Next follow-up</dt>
            <dd>{formatDay(lead.next_follow_up_at)}</dd>
          </div>
        ) : null}
      </dl>

      {/* Conditional Row 4: Chips only when present */}
      {hasBadges ? (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {productName ? (
            <span
              className="max-w-32 truncate rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
              title={productName}
            >
              {productName}
            </span>
          ) : null}
          {lead.pending_verification_id != null ? (
            <StatusPill
              tone="warning"
              className="max-w-full truncate px-1.5 py-0 text-[11px]"
              title={
                lead.pending_target_stage_name
                  ? `Under verification for ${lead.pending_target_stage_name}`
                  : "Under verification"
              }
            >
              <ShieldAlert className="mr-1 inline size-3 shrink-0" aria-hidden />
              {lead.pending_target_stage_name
                ? `Verifying → ${lead.pending_target_stage_name}`
                : "Verifying"}
            </StatusPill>
          ) : null}
          {lead.is_cold ? (
            <StatusPill
              tone="info"
              className="px-1.5 py-0 text-[11px]"
              title="No movement for more than 3 months"
            >
              <Snowflake className="mr-1 inline size-3 shrink-0" aria-hidden />
              Cold
            </StatusPill>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function SortableCard({
  lead,
  stages,
  stage,
  productsById,
  onRequestMove,
}: {
  lead: BoardLead;
  stages: Stage[];
  stage: Stage;
  productsById: Map<number, string>;
  onRequestMove: (lead: BoardLead, fromStage: Stage, targetStage: Stage) => void;
}) {
  const terminal = isTerminalStage(stage);
  const underVerification = lead.pending_verification_id != null;
  const locked = terminal || underVerification;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: lead.lead_id,
    data: { stageId: stage.stage_id },
    disabled: locked,
  });
  const style: HTMLAttributes<HTMLElement>["style"] = isDragging
    ? undefined
    : {
        transform: CSS.Transform.toString(transform) ?? undefined,
        transition: transition ?? undefined,
      };

  return (
    <li ref={setNodeRef} style={style} className="min-w-0">
      <CardVisual
        lead={lead}
        productsById={productsById}
        className={isDragging ? "opacity-40" : undefined}
        dragHandle={
          locked ? (
            <span
              className="inline-flex shrink-0 p-0.5 text-muted-foreground"
              title={
                terminal
                  ? "Terminal stage — permanently locked"
                  : "Under verification — locked until reviewed"
              }
              aria-label={terminal ? "Locked terminal lead" : "Locked under verification"}
            >
              <Lock className="size-3.5" aria-hidden />
            </span>
          ) : (
            <button
              type="button"
              {...attributes}
              {...listeners}
              aria-label={`Drag ${lead.company_name} to another stage`}
              title="Drag to move to another stage"
              className="shrink-0 cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:text-foreground active:cursor-grabbing"
            >
              <GripVertical className="size-3.5" aria-hidden />
            </button>
          )
        }
        moveControl={
          locked ? undefined : (
            <MoveMenu
              lead={lead}
              stages={stages}
              onSelect={(target) => {
                if (target.stage_id !== lead.stage_id) {
                  onRequestMove(lead, stage, target);
                }
              }}
            />
          )
        }
      />
    </li>
  );
}

function StageColumn({
  stage,
  stages,
  leads,
  total,
  productsById,
  isOver,
  dropHint,
  onRequestMove,
}: {
  stage: Stage;
  stages: Stage[];
  leads: BoardLead[];
  total: number;
  productsById: Map<number, string>;
  isOver: boolean;
  dropHint: boolean;
  onRequestMove: (lead: BoardLead, fromStage: Stage, targetStage: Stage) => void;
}) {
  const tone = stageTone(stage);
  const { setNodeRef } = useDroppable({
    id: `column-${stage.stage_id}`,
    data: { stageId: stage.stage_id },
  });
  const countLabel =
    leads.length < total
      ? `${leads.length} of ${total} leads`
      : `${total} ${total === 1 ? "lead" : "leads"}`;

  return (
    <section
      ref={setNodeRef}
      data-stage-column={stage.stage_id}
      className={cn(
        "flex h-full min-h-0 w-72 shrink-0 snap-start flex-col rounded-xl border border-border/70 border-t-2 bg-muted/25",
        stageAccentClass(tone),
        isOver && "ring-2 ring-primary",
      )}
    >
      <header className="flex min-w-0 shrink-0 items-center justify-between gap-2 border-b border-border/50 px-3 py-2">
        <h2 className="min-w-0 truncate text-xs font-semibold tracking-wide uppercase text-foreground/90" title={stage.stage_name}>
          {stage.stage_name}
        </h2>
        <StatusPill tone={tone} className="shrink-0 rounded-full px-2 py-0 text-[11px] tabular-nums" aria-label={countLabel}>
          {leads.length < total ? `${leads.length}/${total}` : total}
        </StatusPill>
      </header>

      <div data-column-scroll className="min-h-0 flex-1 overflow-y-auto p-2">
        {total === 0 ? (
          <div className="flex h-28 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border/70 text-center text-xs text-muted-foreground">
            <Inbox className="size-4 opacity-60" aria-hidden />
            <span>No leads</span>
          </div>
        ) : null}

        <ul className="min-w-0 space-y-2">
          <SortableContext
            items={leads.map((lead) => lead.lead_id)}
            strategy={verticalListSortingStrategy}
          >
            {leads.map((lead) => (
              <SortableCard
                key={lead.lead_id}
                lead={lead}
                stages={stages}
                stage={stage}
                productsById={productsById}
                onRequestMove={onRequestMove}
              />
            ))}
          </SortableContext>
          {dropHint ? (
            <li aria-hidden="true">
              <div className="rounded-lg border border-dashed border-primary bg-primary/5 p-2.5 text-center text-xs text-primary">
                Drop to move here
              </div>
            </li>
          ) : null}
        </ul>
      </div>
    </section>
  );
}

export function PipelineBoard() {
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounce(search, 300);
  const [productFilter, setProductFilter] = useState<string>(ALL_PRODUCTS);
  const [claimScope, setClaimScope] = useState<BoardClaimScope>("all");
  const [includeCold, setIncludeCold] = useState(false);
  const [showClosed, setShowClosed] = useState(true);

  const { columns, isLoading, error, refresh } = useBoard({
    search: debouncedSearch,
    productId: productFilter === ALL_PRODUCTS ? undefined : Number(productFilter),
    claimScope,
    includeCold,
  });
  const { products } = useProducts();
  const productsById = useMemo(
    () => new Map(products.map((p) => [p.product_id, p.name])),
    [products],
  );
  const visibleColumns = useMemo(
    () => (showClosed ? columns : columns.filter((column) => !isTerminalStage(column.stage))),
    [columns, showClosed],
  );
  const totalLeads = useMemo(
    () => visibleColumns.reduce((sum, col) => sum + col.total, 0),
    [visibleColumns],
  );
  const stages = columns.map((column) => column.stage);
  const isFiltered =
    search.trim() !== "" ||
    productFilter !== ALL_PRODUCTS ||
    claimScope !== "all" ||
    includeCold ||
    !showClosed;

  const resetFilters = () => {
    setSearch("");
    setProductFilter(ALL_PRODUCTS);
    setClaimScope("all");
    setIncludeCold(false);
    setShowClosed(true);
  };

  const [activeDrag, setActiveDrag] = useState<{ leadId: number; fromStageId: number } | null>(
    null,
  );
  const [overStageId, setOverStageId] = useState<number | null>(null);
  const [pendingMove, setPendingMove] = useState<{
    lead: BoardLead;
    fromStage: Stage;
    targetStage: Stage;
  } | null>(null);
  const [stageJumpOpen, setStageJumpOpen] = useState(false);

  // Horizontal navigation: hand-grab panning, smart wheel-to-X, edge chevrons, and keyboard arrows.
  const stripRef = useRef<HTMLDivElement>(null);
  const panStateRef = useRef<{ startX: number; startScrollLeft: number } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const syncScrollBounds = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    syncScrollBounds();
    el.addEventListener("scroll", syncScrollBounds, { passive: true });
    const observer = new ResizeObserver(syncScrollBounds);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", syncScrollBounds);
      observer.disconnect();
    };
  }, [syncScrollBounds, visibleColumns.length]);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      if (event.shiftKey) {
        event.preventDefault();
        el.scrollLeft += event.deltaY;
        return;
      }
      // If pointer is inside a column that can actually scroll vertically in this direction, let it.
      const colScroll = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-column-scroll]",
      );
      if (colScroll && colScroll.scrollHeight > colScroll.clientHeight + 2) {
        const scrollingDown = event.deltaY > 0;
        const atTop = colScroll.scrollTop <= 1;
        const atBottom = colScroll.scrollTop + colScroll.clientHeight >= colScroll.scrollHeight - 1;
        if ((scrollingDown && !atBottom) || (!scrollingDown && !atTop)) {
          return;
        }
      }
      if (el.scrollWidth > el.clientWidth + 2) {
        event.preventDefault();
        el.scrollLeft += event.deltaY;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [visibleColumns.length]);

  const handlePanMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || activeDrag !== null) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        "a,button,input,select,textarea,article,[role='menuitem'],[role='menu'],[role='dialog']",
      )
    ) {
      return;
    }
    const el = stripRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 2) return;
    panStateRef.current = { startX: event.clientX, startScrollLeft: el.scrollLeft };
    setIsPanning(true);

    const onMove = (moveEvent: MouseEvent) => {
      const state = panStateRef.current;
      const strip = stripRef.current;
      if (!state || !strip) return;
      strip.scrollLeft = state.startScrollLeft - (moveEvent.clientX - state.startX);
    };
    const onUp = () => {
      panStateRef.current = null;
      setIsPanning(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const scrollBoardBy = (delta: number) => {
    stripRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  const jumpToStage = (stageId: number) => {
    stripRef.current
      ?.querySelector<HTMLElement>(`[data-stage-column="${stageId}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
    setStageJumpOpen(false);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const readStageId = (data: unknown): number | null => {
    if (!data || typeof data !== "object") return null;
    const stageId = (data as { stageId?: unknown }).stageId;
    return typeof stageId === "number" ? stageId : null;
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDrag({
      leadId: Number(event.active.id),
      fromStageId: readStageId(event.active.data.current) ?? -1,
    });
    setOverStageId(readStageId(event.active.data.current));
  };

  const handleDragOver = (event: DragOverEvent) => {
    setOverStageId(readStageId(event.over?.data.current));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const targetStageId = readStageId(event.over?.data.current);
    const lead = columns
      .flatMap((column) => column.leads)
      .find((item) => item.lead_id === Number(event.active.id));
    setActiveDrag(null);
    setOverStageId(null);
    if (!lead || targetStageId === null) return;
    const fromStage = stages.find((stage) => stage.stage_id === lead.stage_id);
    const targetStage = stages.find((stage) => stage.stage_id === targetStageId);
    if (!fromStage || !targetStage || targetStage.stage_id === lead.stage_id) return;
    if (isTerminalStage(fromStage) || lead.pending_verification_id != null) return;
    setPendingMove({ lead, fromStage, targetStage });
  };

  const handleDragCancel = () => {
    setActiveDrag(null);
    setOverStageId(null);
  };

  const activeLead = activeDrag
    ? columns.flatMap((column) => column.leads).find((lead) => lead.lead_id === activeDrag.leadId)
    : undefined;

  if (isLoading && columns.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2" aria-live="polite">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="flex h-full w-72 shrink-0 flex-col gap-2.5 rounded-xl border border-border/70 bg-muted/25 p-3"
          >
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (error && columns.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-border p-10 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" size="sm" onClick={() => void refresh()}>
          <RefreshCw className="size-4" aria-hidden />
          Retry
        </Button>
      </div>
    );
  }

  if (columns.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Layers />
          </EmptyMedia>
          <EmptyTitle>No active stages</EmptyTitle>
          <EmptyDescription>
            The board follows the stage list. Activate a stage to see it as a column.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {/* Flat slim command bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/60 pb-2.5">
        <div className="relative w-full sm:w-52">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search leads…"
            aria-label="Search leads by company, code, contact name or mobile"
            className="h-8 pr-7 pl-8 text-xs"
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

        <BoardProductCombobox
          options={products}
          value={productFilter}
          onChange={setProductFilter}
        />

        <Select
          value={claimScope}
          onValueChange={(value) => setClaimScope(value as BoardClaimScope)}
        >
          <SelectTrigger
            className="h-8 w-full px-2.5 text-xs sm:w-36"
            aria-label="Filter by claim status"
          >
            <SelectValue placeholder="All leads" />
          </SelectTrigger>
          <SelectContent className="max-h-60">
            <SelectItem value="all">All leads</SelectItem>
            <SelectItem value="mine">Claimed by me</SelectItem>
            <SelectItem value="unclaimed">Unclaimed</SelectItem>
          </SelectContent>
        </Select>

        <div className="flex w-full flex-wrap items-center gap-1.5 sm:ml-auto sm:w-auto">
          <Popover open={stageJumpOpen} onOpenChange={setStageJumpOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                role="combobox"
                aria-expanded={stageJumpOpen}
                aria-label="Jump to stage"
                className="h-8 gap-1.5 px-2.5 text-xs font-normal text-muted-foreground"
              >
                <Layers className="size-3.5" aria-hidden />
                Stages
                <ChevronsUpDown className="size-3 opacity-50" aria-hidden />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-60 p-0">
              <Command>
                <CommandInput placeholder="Jump to stage…" />
                <CommandList
                  className="max-h-64 overflow-y-auto overscroll-contain"
                  onWheel={(e) => e.stopPropagation()}
                >
                  <CommandEmpty>No stages found.</CommandEmpty>
                  <CommandGroup>
                    {visibleColumns.map((column) => (
                      <CommandItem
                        key={column.stage.stage_id}
                        value={column.stage.stage_name}
                        onSelect={() => jumpToStage(column.stage.stage_id)}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="min-w-0 flex-1 truncate" title={column.stage.stage_name}>
                          {column.stage.stage_name}
                        </span>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                          {column.total}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={includeCold}
            title="Show or hide leads with no movement for more than 3 months"
            onClick={() => setIncludeCold((prev) => !prev)}
            className={cn(
              "h-8 gap-1.5 px-2.5 text-xs font-normal",
              includeCold
                ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                : "text-muted-foreground",
            )}
          >
            <Snowflake className="size-3.5" aria-hidden />
            Cold (3m+)
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={showClosed}
            title="Show or hide terminal stages"
            onClick={() => setShowClosed((prev) => !prev)}
            className={cn(
              "h-8 gap-1.5 px-2.5 text-xs font-normal",
              showClosed
                ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                : "text-muted-foreground",
            )}
          >
            <Archive className="size-3.5" aria-hidden />
            Closed
          </Button>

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

          <span
            className="hidden px-1.5 text-xs tabular-nums text-muted-foreground lg:inline"
            aria-live="polite"
          >
            {totalLeads} {totalLeads === 1 ? "lead" : "leads"}
          </span>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            aria-label="Refresh board"
            title="Refresh board"
            disabled={isLoading}
            onClick={() => void refresh()}
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
          </Button>
        </div>
      </div>

      {/* Full-height Kanban strip with edge scroll buttons, fade hints, and drag-to-pan */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {canScrollLeft ? (
          <>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-background/90 to-transparent"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Scroll board left"
              title="Scroll left"
              onClick={() => scrollBoardBy(-300)}
              className="absolute top-1/2 left-2 z-20 size-9 -translate-y-1/2 rounded-full border-border bg-background/95 shadow-md backdrop-blur hover:bg-accent"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
          </>
        ) : null}

        {canScrollRight ? (
          <>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-background/90 to-transparent"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Scroll board right"
              title="Scroll right"
              onClick={() => scrollBoardBy(300)}
              className="absolute top-1/2 right-2 z-20 size-9 -translate-y-1/2 rounded-full border-border bg-background/95 shadow-md backdrop-blur hover:bg-accent"
            >
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </>
        ) : null}

        <DndContext
          sensors={sensors}
          collisionDetection={boardCollisionDetection}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div
            ref={stripRef}
            tabIndex={0}
            role="region"
            aria-label="Pipeline stages"
            onMouseDown={handlePanMouseDown}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === "ArrowRight") {
                event.preventDefault();
                scrollBoardBy(300);
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                scrollBoardBy(-300);
              }
            }}
            className={cn(
              "flex min-h-0 flex-1 gap-3 overflow-x-auto pt-2.5 pb-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              isPanning ? "cursor-grabbing select-none" : "cursor-grab",
            )}
          >
            {visibleColumns.map((column) => (
              <StageColumn
                key={column.stage.stage_id}
                stage={column.stage}
                stages={stages}
                leads={column.leads}
                total={column.total}
                productsById={productsById}
                isOver={activeDrag !== null && overStageId === column.stage.stage_id}
                dropHint={
                  activeDrag !== null &&
                  overStageId === column.stage.stage_id &&
                  activeDrag.fromStageId !== column.stage.stage_id
                }
                onRequestMove={(lead, fromStage, targetStage) =>
                  setPendingMove({ lead, fromStage, targetStage })
                }
              />
            ))}
          </div>
          <DragOverlay>
            {activeLead ? (
              <div className="w-72 scale-105 opacity-95 shadow-xl">
                <CardVisual lead={activeLead} productsById={productsById} navigable={false} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>

      <MoveLeadDialog
        open={pendingMove !== null}
        onOpenChange={(open) => {
          if (!open) setPendingMove(null);
        }}
        leadId={pendingMove?.lead.lead_id ?? 0}
        leadLabel={
          pendingMove
            ? `${pendingMove.lead.company_name} (${pendingMove.lead.lead_code})`
            : ""
        }
        fromStage={pendingMove?.fromStage ?? null}
        targetStage={pendingMove?.targetStage ?? null}
        onSuccess={() => {
          setPendingMove(null);
          void refresh();
        }}
      />
    </div>
  );
}
