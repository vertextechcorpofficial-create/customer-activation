"use client";

import { useEffect, useState, type FormEvent } from "react";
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
import { StatusPill } from "./status-pill";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { Stage } from "../types/pipeline.schema";
import { useStages } from "../hooks/use-stages";

const PAGE_SIZES = [10, 25, 50];
const ROWS_STORAGE_KEY = "tm.pipeline.stages.rows";

const flagOn = (v: Stage["is_won"]) => Number(v) === 1;

function StageStatus({ stage }: { stage: Stage }) {
  // A closed stage is terminal, so an enabled/disabled badge on it says nothing
  // useful and reads as a contradiction next to "Won"/"Lost".
  const terminal = flagOn(stage.is_won) || flagOn(stage.is_lost);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {flagOn(stage.is_won) && <StatusPill tone="success">Won</StatusPill>}
      {flagOn(stage.is_lost) && <StatusPill tone="destructive">Lost</StatusPill>}
      {terminal ? null : flagOn(stage.is_active) ? (
        <StatusPill tone="success">Active</StatusPill>
      ) : (
        <StatusPill tone="neutral">Inactive</StatusPill>
      )}
    </div>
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

function FlagRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
      <div className="grid gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function StageActions({
  stage,
  index,
  total,
  busy,
  onMove,
  onEdit,
  onDeactivate,
}: {
  stage: Stage;
  index: number;
  total: number;
  busy: boolean;
  onMove: (index: number, dir: -1 | 1) => void;
  onEdit: (stage: Stage) => void;
  onDeactivate: (stage: Stage) => void;
}) {
  return (
    <div className="flex items-center justify-end gap-0.5">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Move ${stage.stage_name} up`}
        title="Move up"
        disabled={busy || index === 0}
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
        title="Move down"
        disabled={busy || index === total - 1}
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
        title="Deactivate stage"
        disabled={busy || !flagOn(stage.is_active)}
        onClick={() => onDeactivate(stage)}
        className="size-8 focus-visible:ring-ring"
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
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState<Stage | null>(null);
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

  const totalPages = Math.max(1, Math.ceil(stages.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const offset = (currentPage - 1) * pageSize;
  const visible = stages.slice(offset, offset + pageSize);
  const nextOrder = stages.reduce((max, stage) => Math.max(max, stage.stage_order), 0) + 1;
  const canSubmit = form.stage_code.trim().length > 0 && form.stage_name.trim().length > 0;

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

  const openCreate = () => {
    setForm({ ...EMPTY_FORM });
    setErrors({});
    setDialog({ mode: "create" });
  };

  const openEdit = (stage: Stage) => {
    setForm(formFrom(stage));
    setErrors({});
    setDialog({ mode: "edit", stage });
  };

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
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

  return (
    <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-col gap-3">
      {/* Slim flat toolbar matching Board and Pool */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="text-base font-semibold tracking-tight">Pipeline stages</h1>
          <span
            className="text-xs tabular-nums text-muted-foreground"
            aria-live="polite"
          >
            {isLoading && stages.length === 0
              ? "—"
              : `${stages.length} ${stages.length === 1 ? "stage" : "stages"}`}
          </span>
        </div>
        <div className="flex items-center gap-1.5 sm:ml-auto">
          <Button
            type="button"
            variant="ghost"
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

      <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
        {isLoading ? (
          <div className="space-y-2 p-4" aria-label="Loading stages" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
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
        ) : stages.length === 0 ? (
          <div className="p-6">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Layers />
                </EmptyMedia>
                <EmptyTitle>No stages yet</EmptyTitle>
                <EmptyDescription>Create the first pipeline stage to start tracking leads.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button size="sm" onClick={openCreate} className="h-8 gap-1.5 px-3 text-xs">
                  <Plus className="size-3.5" aria-hidden />
                  Add stage
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {visible.map((stage, i) => (
                <li key={stage.stage_id} className="flex flex-col gap-2.5 p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">{stage.stage_name}</p>
                      <p className="font-mono text-xs text-muted-foreground break-words">{stage.stage_code}</p>
                    </div>
                    <StageStatus stage={stage} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground tabular-nums">Order {stage.stage_order}</span>
                    <StageActions
                      stage={stage}
                      index={offset + i}
                      total={stages.length}
                      busy={reordering}
                      onMove={(idx, dir) => void move(idx, dir)}
                      onEdit={openEdit}
                      onDeactivate={setConfirmDeactivate}
                    />
                  </div>
                </li>
              ))}
            </ul>

            <div className="hidden overflow-x-auto md:block">
              <Table className="min-w-2xl [&_th:first-child]:pl-4 [&_td:first-child]:pl-4 [&_th:last-child]:pr-4 [&_td:last-child]:pr-4">
                <TableHeader className="bg-muted/35">
                  <TableRow>
                    <TableHead className="w-20 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Order
                    </TableHead>
                    <TableHead className="w-44 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Code
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Name
                    </TableHead>
                    <TableHead className="w-44 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="w-44 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((stage, i) => (
                    <TableRow key={stage.stage_id} className="transition-colors hover:bg-muted/30">
                      <TableCell className="py-2.5 font-medium tabular-nums">{stage.stage_order}</TableCell>
                      <TableCell className="max-w-44 truncate py-2.5 font-mono text-xs" title={stage.stage_code}>
                        {stage.stage_code}
                      </TableCell>
                      <TableCell className="max-w-72 truncate py-2.5 font-medium" title={stage.stage_name}>
                        {stage.stage_name}
                      </TableCell>
                      <TableCell className="py-2.5">
                        <StageStatus stage={stage} />
                      </TableCell>
                      <TableCell className="py-2.5 text-right">
                        <StageActions
                          stage={stage}
                          index={offset + i}
                          total={stages.length}
                          busy={reordering}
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

            {/* Standard pagination footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
              <p className="text-xs text-muted-foreground tabular-nums">
                Showing {offset + 1}–{offset + visible.length} of {stages.length}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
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
                {totalPages > 1 ? (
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
                ) : null}
              </div>
            </div>
          </>
        )}
      </div>

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (submitting) return;
          if (!open) setDialog(null);
        }}
      >
        <DialogContent className="flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[500px]">
          <DialogHeader className="shrink-0 border-b px-6 py-4">
            <DialogTitle className="line-clamp-1">
              {dialog?.mode === "edit" ? "Edit stage" : "Add stage"}
            </DialogTitle>
            <DialogDescription>
              {dialog?.mode === "edit"
                ? "Rename the stage or update its behavior. Position is set with the order arrows."
                : "Add a step to the telemarketing pipeline. It is appended to the end of the order."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-6 py-4">
              <div className="grid gap-1.5">
                <Label htmlFor="stage-code">
                  Code <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="stage-code"
                  value={form.stage_code}
                  onChange={(e) => setField("stage_code", e.target.value)}
                  placeholder="e.g. qualification"
                  maxLength={64}
                  disabled={submitting}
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
              <div className="grid gap-1.5">
                <Label htmlFor="stage-name">
                  Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="stage-name"
                  value={form.stage_name}
                  onChange={(e) => setField("stage_name", e.target.value)}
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
              <div className="grid gap-3 sm:grid-cols-2">
                <FlagRow
                  id="stage-won"
                  label="Closed won"
                  description="Leads here count as won."
                  checked={form.is_won}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, is_won: checked, is_lost: checked ? false : prev.is_lost }))
                  }
                />
                <FlagRow
                  id="stage-lost"
                  label="Closed lost"
                  description="Leads here count as lost."
                  checked={form.is_lost}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, is_lost: checked, is_won: checked ? false : prev.is_won }))
                  }
                />
              </div>
              <FlagRow
                id="stage-active"
                label="Active"
                description="Inactive stages stay on past leads but cannot be picked."
                checked={form.is_active}
                onCheckedChange={(checked) => setField("is_active", checked)}
              />
            </div>
            <DialogFooter className="shrink-0 justify-end border-t bg-muted/20 px-6 py-4">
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
              {confirmDeactivate ? `"${confirmDeactivate.stage_name}" leaves the pipeline. Leads already in it stay put.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deactivating}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={deactivating} onClick={(e) => void handleDeactivate(e)}>
              {deactivating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <PowerOff className="size-4" aria-hidden />}
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
