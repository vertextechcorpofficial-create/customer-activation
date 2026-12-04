"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Pencil,
  Plus,
  PowerOff,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { stageDotClass, stageTone } from "../lib/stage-tone";
import type { Stage } from "../types/pipeline.schema";
import { useStages } from "../hooks/use-stages";

const PAGE_SIZES = [10, 25, 50];
const ROWS_STORAGE_KEY = "tm.pipeline.stages.rows";

type StatusFilter = "all" | "active" | "inactive";
type StageKind = "open" | "won" | "lost";

const flagOn = (v: Stage["is_won"]) => Number(v) === 1;

function slugifyCode(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

function StageTypeBadge({ stage }: { stage: Stage }) {
  if (flagOn(stage.is_won)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
        <span className="size-1.5 rounded-full bg-success" aria-hidden />
        Closed won
      </span>
    );
  }
  if (flagOn(stage.is_lost)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
        <span className="size-1.5 rounded-full bg-destructive" aria-hidden />
        Closed lost
      </span>
    );
  }
  return <span className="text-xs text-muted-foreground">Pipeline</span>;
}

function ActiveIndicator({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium",
        active ? "text-foreground/85" : "text-muted-foreground",
      )}
    >
      <span
        className={cn("size-1.5 shrink-0 rounded-full", active ? "bg-success" : "bg-muted-foreground/50")}
        aria-hidden
      />
      {active ? "Active" : "Inactive"}
    </span>
  );
}

interface FormState {
  stage_code: string;
  stage_name: string;
  is_won: boolean;
  is_lost: boolean;
  is_active: boolean;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

const EMPTY_FORM: FormState = {
  stage_code: "",
  stage_name: "",
  is_won: false,
  is_lost: false,
  is_active: true,
};

function formFrom(stage: Stage): FormState {
  return {
    stage_code: stage.stage_code,
    stage_name: stage.stage_name,
    is_won: flagOn(stage.is_won),
    is_lost: flagOn(stage.is_lost),
    is_active: flagOn(stage.is_active),
  };
}

function StageActions({
  stage,
  index,
  total,
  busy,
  canReorder,
  onMove,
  onEdit,
  onDeactivate,
}: {
  stage: Stage;
  index: number;
  total: number;
  busy: boolean;
  canReorder: boolean;
  onMove: (index: number, dir: -1 | 1) => void;
  onEdit: (stage: Stage) => void;
  onDeactivate: (stage: Stage) => void;
}) {
  const reorderHint = canReorder ? undefined : "Clear filters to reorder stages";
  return (
    <div
      className="flex items-center justify-end gap-0.5"
      onClick={(e) => e.stopPropagation()}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move ${stage.stage_name} up`}
        title={reorderHint ?? "Move up"}
        disabled={busy || !canReorder || index === 0}
        onClick={() => onMove(index, -1)}
        className="size-8 focus-visible:ring-ring"
      >
        <ArrowUp className="size-3.5" aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move ${stage.stage_name} down`}
        title={reorderHint ?? "Move down"}
        disabled={busy || !canReorder || index === total - 1}
        onClick={() => onMove(index, 1)}
        className="size-8 focus-visible:ring-ring"
      >
        <ArrowDown className="size-3.5" aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Edit ${stage.stage_name}`}
        title="Edit stage"
        onClick={() => onEdit(stage)}
        className="size-8 focus-visible:ring-ring"
      >
        <Pencil className="size-3.5" aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Deactivate ${stage.stage_name}`}
        title={flagOn(stage.is_active) ? "Deactivate stage" : "Already inactive"}
        disabled={busy || !flagOn(stage.is_active)}
        onClick={() => onDeactivate(stage)}
        className="size-8 text-muted-foreground hover:text-destructive focus-visible:ring-ring"
      >
        <PowerOff className="size-3.5" aria-hidden />
      </Button>
    </div>
  );
}

export function StageSettings() {
  const { stages, isLoading, error, refresh, createStage, updateStage, reorderStages, deactivateStage } =
    useStages();
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; stage: Stage } | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [codeTouched, setCodeTouched] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState<Stage | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const [pageInput, setPageInput] = useState("1");

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(ROWS_STORAGE_KEY));
      if (PAGE_SIZES.includes(saved)) setPageSize(saved);
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  }, []);

  const activeCount = useMemo(() => stages.filter((s) => flagOn(s.is_active)).length, [stages]);
  const inactiveCount = stages.length - activeCount;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stages.filter((stage) => {
      if (statusFilter === "active" && !flagOn(stage.is_active)) return false;
      if (statusFilter === "inactive" && flagOn(stage.is_active)) return false;
      if (!q) return true;
      return (
        stage.stage_name.toLowerCase().includes(q) ||
        stage.stage_code.toLowerCase().includes(q)
      );
    });
  }, [stages, search, statusFilter]);

  const isFiltered = search.trim() !== "" || statusFilter !== "all";
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const offset = (currentPage - 1) * pageSize;
  const visible = filtered.slice(offset, offset + pageSize);
  const nextOrder = stages.reduce((max, stage) => Math.max(max, stage.stage_order), 0) + 1;
  const canSubmit = form.stage_code.trim().length > 0 && form.stage_name.trim().length > 0;
  const stageKind: StageKind = form.is_won ? "won" : form.is_lost ? "lost" : "open";

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  const handlePageSizeChange = (value: string) => {
    const next = Number(value);
    if (!PAGE_SIZES.includes(next)) return;
    setPageSize(next);
    setPage(1);
    try {
      window.localStorage.setItem(ROWS_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  };

  const commitPageJump = () => {
    const parsed = Number.parseInt(pageInput.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setPageInput(String(currentPage));
      return;
    }
    const clamped = Math.min(Math.max(1, parsed), totalPages);
    setPage(clamped);
    setPageInput(String(clamped));
  };

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setPage(1);
  };

  const openCreate = () => {
    setForm({ ...EMPTY_FORM });
    setCodeTouched(false);
    setErrors({});
    setDialog({ mode: "create" });
  };

  const openEdit = (stage: Stage) => {
    setForm(formFrom(stage));
    setCodeTouched(true);
    setErrors({});
    setDialog({ mode: "edit", stage });
  };

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  };

  const setStageKind = (kind: StageKind) => {
    setForm((prev) => ({
      ...prev,
      is_won: kind === "won",
      is_lost: kind === "lost",
    }));
  };

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (!form.stage_code.trim()) next.stage_code = "Enter a stage code.";
    if (!form.stage_name.trim()) next.stage_name = "Enter a stage name.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dialog || submitting || !validate()) return;
    setSubmitting(true);
    const payload = {
      stage_code: form.stage_code.trim(),
      stage_name: form.stage_name.trim(),
      is_won: form.is_won,
      is_lost: form.is_lost,
      is_active: form.is_active,
    };
    const ok =
      dialog.mode === "create"
        ? await createStage({ ...payload, stage_order: nextOrder })
        : await updateStage(dialog.stage.stage_id, payload);
    setSubmitting(false);
    if (ok) setDialog(null);
  };

  const move = async (index: number, dir: -1 | 1) => {
    const next = [...stages];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setReordering(true);
    await reorderStages(next.map((s) => s.stage_id));
    setReordering(false);
  };

  const handleDeactivate = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (!confirmDeactivate || deactivating) return;
    setDeactivating(true);
    const ok = await deactivateStage(confirmDeactivate.stage_id);
    setDeactivating(false);
    if (ok) setConfirmDeactivate(null);
  };

  const statusOptions: Array<{ key: StatusFilter; label: string; count: number }> = [
    { key: "all", label: "All", count: stages.length },
    { key: "active", label: "Active", count: activeCount },
    { key: "inactive", label: "Inactive", count: inactiveCount },
  ];

  return (
    <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5">
      {/* Anchored Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-xl font-semibold tracking-tight">Pipeline stages</h1>
          <p className="text-sm text-muted-foreground">
            Manage the ordered columns and terminal outcomes shown on the pipeline board.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            aria-label="Refresh stages"
            title="Refresh stages"
            disabled={isLoading || reordering}
            onClick={() => void refresh()}
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={openCreate}
            className="h-8 gap-1.5 px-3 text-xs"
          >
            <Plus className="size-3.5" aria-hidden />
            Add stage
          </Button>
        </div>
      </div>

      {/* Unified table card */}
      <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search stage name or code…"
              aria-label="Search stages"
              className="h-8 bg-background pr-7 pl-8 text-xs"
            />
            {search !== "" ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Filter stages by status"
            className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5"
          >
            {statusOptions.map((opt) => {
              const active = statusFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setStatusFilter(opt.key);
                    setPage(1);
                  }}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    active
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>{opt.label}</span>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {isLoading && stages.length === 0 ? "—" : opt.count}
                  </span>
                </button>
              );
            })}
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

        {isLoading ? (
          <div className="space-y-2 p-4" aria-label="Loading stages" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="p-4">
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertTitle>Could not load stages</AlertTitle>
              <AlertDescription className="space-y-2">
                <p>{error}</p>
                <Button variant="outline" size="sm" className="h-8 gap-1.5 px-3 text-xs" onClick={() => void refresh()}>
                  <RefreshCw className="size-3.5" aria-hidden />
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Layers />
                </EmptyMedia>
                <EmptyTitle>{isFiltered ? "No matching stages" : "No stages yet"}</EmptyTitle>
                <EmptyDescription>
                  {isFiltered
                    ? "Try a different search or clear your active filter."
                    : "Create the first pipeline stage to start tracking leads."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {isFiltered ? (
                  <Button variant="outline" size="sm" onClick={resetFilters} className="h-8 gap-1.5 px-3 text-xs">
                    <RotateCcw className="size-3.5" aria-hidden />
                    Reset filters
                  </Button>
                ) : (
                  <Button size="sm" onClick={openCreate} className="h-8 gap-1.5 px-3 text-xs">
                    <Plus className="size-3.5" aria-hidden />
                    Add stage
                  </Button>
                )}
              </EmptyContent>
            </Empty>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {visible.map((stage, i) => (
                <li
                  key={stage.stage_id}
                  onClick={() => openEdit(stage)}
                  className="flex cursor-pointer flex-col gap-2.5 p-4 transition-colors hover:bg-muted/30"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
                        {stage.stage_order}
                      </span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-sm font-medium break-words">
                          <span
                            className={cn("size-2 shrink-0 rounded-full", stageDotClass(stageTone(stage)))}
                            aria-hidden
                          />
                          {stage.stage_name}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground break-words">
                          {stage.stage_code}
                        </p>
                      </div>
                    </div>
                    <ActiveIndicator active={flagOn(stage.is_active)} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <StageTypeBadge stage={stage} />
                    <StageActions
                      stage={stage}
                      index={offset + i}
                      total={stages.length}
                      busy={reordering}
                      canReorder={!isFiltered}
                      onMove={(idx, dir) => void move(idx, dir)}
                      onEdit={openEdit}
                      onDeactivate={setConfirmDeactivate}
                    />
                  </div>
                </li>
              ))}
            </ul>

            <div className="hidden overflow-x-auto md:block">
              <Table className="[&_th:first-child]:pl-4 [&_td:first-child]:pl-4 [&_th:last-child]:pr-4 [&_td:last-child]:pr-4">
                <TableHeader className="bg-muted/35">
                  <TableRow className="hover:bg-muted/35">
                    <TableHead className="w-20 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Order
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Stage
                    </TableHead>
                    <TableHead className="w-36 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Type
                    </TableHead>
                    <TableHead className="w-32 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="w-40 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((stage, i) => (
                    <TableRow
                      key={stage.stage_id}
                      onClick={() => openEdit(stage)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openEdit(stage);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-label={`Edit stage ${stage.stage_name}`}
                      className="cursor-pointer transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <TableCell className="py-3">
                        <span className="inline-flex size-6 items-center justify-center rounded-md bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
                          {stage.stage_order}
                        </span>
                      </TableCell>
                      <TableCell className="py-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn("size-2 shrink-0 rounded-full", stageDotClass(stageTone(stage)))}
                            aria-hidden
                          />
                          <div className="min-w-0 space-y-0.5">
                            <span
                              className="block truncate text-sm font-medium text-foreground"
                              title={stage.stage_name}
                            >
                              {stage.stage_name}
                            </span>
                            <span
                              className="block truncate font-mono text-[11px] text-muted-foreground"
                              title={stage.stage_code}
                            >
                              {stage.stage_code}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="py-3">
                        <StageTypeBadge stage={stage} />
                      </TableCell>
                      <TableCell className="py-3">
                        <ActiveIndicator active={flagOn(stage.is_active)} />
                      </TableCell>
                      <TableCell className="py-3 text-right">
                        <StageActions
                          stage={stage}
                          index={offset + i}
                          total={stages.length}
                          busy={reordering}
                          canReorder={!isFiltered}
                          onMove={(idx, dir) => void move(idx, dir)}
                          onEdit={openEdit}
                          onDeactivate={setConfirmDeactivate}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* QA.MD §11 always-visible pagination footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
              <p className="text-xs text-muted-foreground tabular-nums">
                Showing {offset + 1}–{offset + visible.length} of {filtered.length}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor="stages-page-size" className="text-xs whitespace-nowrap text-muted-foreground">
                    Rows per page
                  </label>
                  <Select value={String(pageSize)} onValueChange={handlePageSizeChange} disabled={reordering}>
                    <SelectTrigger
                      id="stages-page-size"
                      className="h-8 w-[72px] px-2.5 text-xs"
                      aria-label="Rows per page"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {PAGE_SIZES.map((size) => (
                        <SelectItem key={size} value={String(size)}>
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
                    aria-label="Previous page"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    <ChevronLeft className="size-3.5" aria-hidden />
                  </Button>
                  <Input
                    aria-label="Page number"
                    inputMode="numeric"
                    value={pageInput}
                    disabled={totalPages <= 1}
                    onChange={(e) => setPageInput(e.target.value.replace(/[^0-9]/g, ""))}
                    onBlur={commitPageJump}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitPageJump();
                      }
                    }}
                    className="h-8 w-12 px-1.5 text-center text-xs tabular-nums"
                  />
                  <span className="text-xs tabular-nums text-muted-foreground">
                    of {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-8"
                    aria-label="Next page"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    <ChevronRight className="size-3.5" aria-hidden />
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Stage Dialog */}
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (submitting) return;
          if (!open) setDialog(null);
        }}
      >
        <DialogContent className="flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[520px]">
          <DialogHeader className="shrink-0 border-b px-6 py-4">
            <DialogTitle className="line-clamp-1 text-base font-semibold">
              {dialog?.mode === "edit" ? "Edit stage" : "Add stage"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {dialog?.mode === "edit"
                ? "Update the stage details or outcome behavior. Use the order arrows to reposition."
                : "Add a column to the pipeline board. New stages append to the end of the order."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="stage-name">
                    Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="stage-name"
                    value={form.stage_name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setField("stage_name", nextName);
                      if (dialog?.mode === "create" && !codeTouched) {
                        setField("stage_code", slugifyCode(nextName));
                      }
                    }}
                    placeholder="e.g. Qualification"
                    maxLength={191}
                    disabled={submitting}
                    aria-required="true"
                    aria-invalid={Boolean(errors.stage_name)}
                    aria-describedby={errors.stage_name ? "stage-name-error" : undefined}
                  />
                  {errors.stage_name ? (
                    <p id="stage-name-error" className="text-xs text-destructive">
                      {errors.stage_name}
                    </p>
                  ) : null}
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="stage-code">
                    Code <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="stage-code"
                    value={form.stage_code}
                    onChange={(e) => {
                      setCodeTouched(true);
                      setField("stage_code", e.target.value);
                    }}
                    placeholder="e.g. qualification"
                    maxLength={64}
                    disabled={submitting}
                    className="font-mono text-xs"
                    aria-required="true"
                    aria-invalid={Boolean(errors.stage_code)}
                    aria-describedby={errors.stage_code ? "stage-code-error" : undefined}
                  />
                  {errors.stage_code ? (
                    <p id="stage-code-error" className="text-xs text-destructive">
                      {errors.stage_code}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Stage type</Label>
                <div
                  role="radiogroup"
                  aria-label="Stage type"
                  className="grid grid-cols-3 gap-1.5 rounded-lg border border-border/60 bg-muted/50 p-1"
                >
                  {(
                    [
                      { key: "open", label: "Pipeline", hint: "Active work" },
                      { key: "won", label: "Closed won", hint: "Terminal win" },
                      { key: "lost", label: "Closed lost", hint: "Terminal loss" },
                    ] as const
                  ).map((item) => {
                    const active = stageKind === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={submitting}
                        onClick={() => setStageKind(item.key)}
                        className={cn(
                          "flex flex-col items-start rounded-md px-2.5 py-2 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          active
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <span className="text-xs font-medium">{item.label}</span>
                        <span className="text-[11px] text-muted-foreground">{item.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border/60 p-3.5">
                <div className="grid gap-0.5">
                  <Label htmlFor="stage-active">Active</Label>
                  <p className="text-xs text-muted-foreground">
                    Inactive stages stay on historical leads but are hidden from the board.
                  </p>
                </div>
                <Switch
                  id="stage-active"
                  checked={form.is_active}
                  disabled={submitting}
                  onCheckedChange={(checked) => setField("is_active", checked)}
                />
              </div>
            </div>
            <DialogFooter className="shrink-0 justify-end border-t bg-muted/20 px-6 py-3.5">
              <DialogClose asChild>
                <Button type="button" variant="outline" disabled={submitting}>
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={submitting || !canSubmit}>
                {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                {dialog?.mode === "edit" ? "Save changes" : "Create stage"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={confirmDeactivate !== null}
        onOpenChange={(open) => {
          if (deactivating) return;
          if (!open) setConfirmDeactivate(null);
        }}
      >
        <AlertDialogContent size="sm" className="w-[95vw] rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate stage?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDeactivate
                ? `"${confirmDeactivate.stage_name}" leaves the pipeline. Leads already in it stay put.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deactivating}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deactivating}
              onClick={(e) => void handleDeactivate(e)}
            >
              {deactivating ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <PowerOff className="size-4" aria-hidden />
              )}
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
