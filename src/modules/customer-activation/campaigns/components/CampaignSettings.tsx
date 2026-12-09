"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Globe,
  LayoutTemplate,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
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
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { Campaign } from "../types/campaign.schema";
import { durationTitle, formatCampaignDuration } from "./campaign-duration";
import { WebsiteCombobox, WebsiteFilterCombobox } from "./website-combobox";
import { useCampaigns, type CampaignStatusFilter } from "../hooks/use-campaigns";
import { useWebsites } from "../hooks/use-websites";

const flagOn = (v: Campaign["is_active"]) => Number(v) === 1;
const CODE_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

const STATUS_OPTIONS: ReadonlyArray<{ value: CampaignStatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

function slugifyCode(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/** Directus `YYYY-MM-DD HH:mm:ss` → `datetime-local` value. */
function toInput(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace(" ", "T").slice(0, 16);
}

/** `datetime-local` value → Directus `YYYY-MM-DD HH:mm:ss`, or null when empty. */
function toDb(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return `${trimmed.replace("T", " ")}:00`;
}

/** Current Philippine wall-clock timestamp (`YYYY-MM-DD HH:mm:ss`) for schedule state checks. */
function phNowWall(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: "Asia/Manila" });
}

/** Build `datetime-local` strings in Asia/Manila wall time for quick duration presets. */
function manilaDateInput(offsetDays: number, endOfDay = false): string {
  const base = new Date(Date.now() + offsetDays * 86_400_000);
  const datePart = base.toLocaleDateString("sv-SE", { timeZone: "Asia/Manila" });
  return `${datePart}T${endOfDay ? "23:59" : "00:00"}`;
}

function manilaEndOfMonthInput(): string {
  const nowStr = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Manila" });
  const [y, m] = nowStr.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}T23:59`;
}

type SchedulePhase = "live" | "scheduled" | "ended" | "permanent";

function schedulePhaseOf(campaign: Campaign, nowWall: string): SchedulePhase {
  const start = campaign.starts_at?.trim() ? campaign.starts_at.trim().replace("T", " ") : null;
  const end = campaign.ends_at?.trim() ? campaign.ends_at.trim().replace("T", " ") : null;
  if (!start && !end) return "permanent";
  if (end && end < nowWall) return "ended";
  if (start && start > nowWall) return "scheduled";
  return "live";
}

function SchedulePhaseBadge({ phase, active }: { phase: SchedulePhase; active: boolean }) {
  if (!active || phase === "permanent") return null;
  if (phase === "live") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-1.5 py-0 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
        <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
        Live
      </span>
    );
  }
  if (phase === "scheduled") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-1.5 py-0 text-[10px] font-medium text-sky-700 dark:text-sky-300">
        <span className="size-1.5 rounded-full bg-sky-500" aria-hidden />
        Scheduled
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0 text-[10px] font-medium text-muted-foreground">
      Ended
    </span>
  );
}

function isRowClickIgnored(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest(
      "a,button,input,select,textarea,[role='menuitem'],[role='menu'],[role='dialog'],[data-no-row-click]",
    ) !== null
  );
}

interface FormState {
  campaign_code: string;
  title: string;
  website_id: string;
  description: string;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
}

type FormErrors = Partial<Record<"campaign_code" | "title" | "website_id" | "ends_at", string>>;

const EMPTY_FORM: FormState = {
  campaign_code: "",
  title: "",
  website_id: "",
  description: "",
  starts_at: "",
  ends_at: "",
  is_active: true,
};

function formFrom(campaign: Campaign): FormState {
  return {
    campaign_code: campaign.campaign_code,
    title: campaign.title,
    website_id: campaign.website_id != null ? String(campaign.website_id) : "",
    description: campaign.description ?? "",
    starts_at: toInput(campaign.starts_at),
    ends_at: toInput(campaign.ends_at),
    is_active: flagOn(campaign.is_active),
  };
}

function CampaignSearchInput({
  value,
  onSearch,
}: {
  value: string;
  onSearch: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (draft === value) return;
    const timer = setTimeout(() => onSearch(draft), 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  return (
    <div className="relative w-full min-w-0 sm:w-64">
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Search title or code…"
        aria-label="Search campaigns"
        className="h-8 bg-background pr-7 pl-8 text-xs"
      />
      {draft !== "" ? (
        <button
          type="button"
          onClick={() => {
            setDraft("");
            onSearch("");
          }}
          aria-label="Clear search"
          className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

export function CampaignSettings() {
  const router = useRouter();
  const {
    campaigns,
    total,
    pagination,
    onPaginationChange,
    pageCount,
    search,
    setSearch,
    status,
    setStatus,
    websiteId,
    setWebsiteId,
    isLoading,
    error,
    refresh,
    createCampaign,
    updateCampaign,
    setCampaignActive,
  } = useCampaigns();
  const {
    websites,
    isLoading: websitesLoading,
    error: websitesError,
    refresh: retryWebsites,
  } = useWebsites();

  const [dialog, setDialog] = useState<
    { mode: "create" } | { mode: "edit"; campaign: Campaign } | null
  >(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<Campaign | null>(null);
  const [pageInput, setPageInput] = useState("1");

  const currentPage = pagination.pageIndex + 1;
  const safePage = Math.min(currentPage, pageCount);

  useEffect(() => {
    setPageInput(String(safePage));
  }, [safePage]);

  const nowWall = phNowWall();
  const isFiltered = search.trim() !== "" || status !== "all" || websiteId !== null;

  const openCreate = () => {
    setForm({ ...EMPTY_FORM });
    setCodeManuallyEdited(false);
    setErrors({});
    setDialog({ mode: "create" });
  };

  const openEdit = (campaign: Campaign) => {
    setForm(formFrom(campaign));
    setCodeManuallyEdited(true);
    setErrors({});
    setDialog({ mode: "edit", campaign });
  };

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key as keyof FormErrors] ? { ...prev, [key]: undefined } : prev));
  };

  const handleTitleChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      title: value,
      campaign_code:
        dialog?.mode === "create" && !codeManuallyEdited ? slugifyCode(value) : prev.campaign_code,
    }));
    setErrors((prev) => ({
      ...prev,
      title: undefined,
      ...(dialog?.mode === "create" && !codeManuallyEdited ? { campaign_code: undefined } : {}),
    }));
  };

  const handleCodeChange = (value: string) => {
    setCodeManuallyEdited(true);
    setField("campaign_code", value.toLowerCase());
  };

  const applyWindowPreset = (preset: "always" | "7d" | "30d" | "month") => {
    if (preset === "always") {
      setForm((prev) => ({ ...prev, starts_at: "", ends_at: "" }));
    } else if (preset === "7d") {
      setForm((prev) => ({
        ...prev,
        starts_at: manilaDateInput(0, false),
        ends_at: manilaDateInput(7, true),
      }));
    } else if (preset === "30d") {
      setForm((prev) => ({
        ...prev,
        starts_at: manilaDateInput(0, false),
        ends_at: manilaDateInput(30, true),
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        starts_at: manilaDateInput(0, false),
        ends_at: manilaEndOfMonthInput(),
      }));
    }
    setErrors((prev) => (prev.ends_at ? { ...prev, ends_at: undefined } : prev));
  };

  const validate = (): boolean => {
    const next: FormErrors = {};
    const code = form.campaign_code.trim();
    if (!code) next.campaign_code = "Enter a campaign code.";
    else if (!CODE_PATTERN.test(code)) {
      next.campaign_code = "Use lowercase letters, numbers, and hyphens.";
    }
    if (!form.title.trim()) next.title = "Enter a campaign title.";
    if (!form.website_id.trim()) next.website_id = "Select a website.";
    if (form.starts_at && form.ends_at && form.ends_at < form.starts_at) {
      next.ends_at = "End date must not be before the start date.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const canSubmit =
    form.title.trim().length > 0 &&
    CODE_PATTERN.test(form.campaign_code.trim()) &&
    form.website_id.trim().length > 0 &&
    !(form.starts_at && form.ends_at && form.ends_at < form.starts_at) &&
    !submitting;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dialog || submitting || !validate()) return;
    setSubmitting(true);
    const payload = {
      campaign_code: form.campaign_code.trim(),
      title: form.title.trim(),
      website_id: Number(form.website_id),
      description: form.description.trim() ? form.description.trim() : null,
      starts_at: toDb(form.starts_at),
      ends_at: toDb(form.ends_at),
      is_active: form.is_active,
    };
    const ok =
      dialog.mode === "create"
        ? await createCampaign(payload)
        : await updateCampaign(dialog.campaign.campaign_id, payload);
    setSubmitting(false);
    if (ok) setDialog(null);
  };

  const handleToggle = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (!confirmToggle || toggling) return;
    setToggling(true);
    const ok = await setCampaignActive(
      confirmToggle.campaign_id,
      !flagOn(confirmToggle.is_active),
    );
    setToggling(false);
    if (ok) setConfirmToggle(null);
  };

  const resetFilters = () => {
    setSearch("");
    setStatus("all");
    setWebsiteId(null);
  };

  const commitPageInput = () => {
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isNaN(parsed)) {
      setPageInput(String(safePage));
      return;
    }
    const clamped = Math.max(1, Math.min(pageCount, parsed));
    onPaginationChange({ ...pagination, pageIndex: clamped - 1 });
    setPageInput(String(clamped));
  };

  const rangeStart = total === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
  const rangeEnd = Math.min((pagination.pageIndex + 1) * pagination.pageSize, total);
  const togglingToActive = confirmToggle ? !flagOn(confirmToggle.is_active) : false;

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5">
      {/* Anchored Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-xl font-semibold tracking-tight">Campaigns</h1>
          <p className="text-sm text-muted-foreground">
            Schedule referral campaigns, assign websites, and design custom landing pages.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            onClick={() => void refresh()}
            disabled={isLoading}
            aria-label="Refresh campaigns"
            title="Refresh"
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
          </Button>
          <Button type="button" size="sm" onClick={openCreate} className="h-8 gap-1.5 text-xs">
            <Plus className="size-3.5" aria-hidden />
            New campaign
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden />
          <AlertTitle>Could not load campaigns</AlertTitle>
          <AlertDescription>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <span>{error}</span>
              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => void refresh()}>
                <RefreshCw className="size-3.5" aria-hidden />
                Retry
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Main Table Card */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
          <CampaignSearchInput value={search} onSearch={setSearch} />

          <div
            role="group"
            aria-label="Filter by status"
            className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5"
          >
            {STATUS_OPTIONS.map((opt) => {
              const active = status === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatus(opt.value)}
                  className={cn(
                    "h-7 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    active
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <WebsiteFilterCombobox
            value={websiteId}
            onChange={setWebsiteId}
            websites={websites}
            isLoading={websitesLoading}
            error={websitesError}
            onRetry={() => void retryWebsites()}
          />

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

        {isLoading && campaigns.length === 0 ? (
          <div className="space-y-2 p-4" aria-label="Loading campaigns">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : campaigns.length === 0 ? (
          <div className="p-8">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  {isFiltered ? <SearchX className="size-5" /> : <Megaphone className="size-5" />}
                </EmptyMedia>
                <EmptyTitle>{isFiltered ? "No matching campaigns" : "No campaigns yet"}</EmptyTitle>
                <EmptyDescription>
                  {isFiltered
                    ? "Try adjusting your search, status, or website filter."
                    : "Create your first campaign to schedule referral windows and design landing pages."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {isFiltered ? (
                  <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                    Reset filters
                  </Button>
                ) : (
                  <Button type="button" size="sm" onClick={openCreate}>
                    <Plus className="size-4" aria-hidden />
                    New campaign
                  </Button>
                )}
              </EmptyContent>
            </Empty>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className={cn("hidden overflow-x-auto md:block", isLoading && "opacity-65")}>
              <Table className="[&_th:first-child]:pl-4 [&_td:first-child]:pl-4 [&_th:last-child]:pr-4 [&_td:last-child]:pr-4">
                <TableHeader>
                  <TableRow className="bg-muted/35 hover:bg-muted/35">
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Campaign
                    </TableHead>
                    <TableHead className="w-44 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Website
                    </TableHead>
                    <TableHead className="w-52 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Schedule
                    </TableHead>
                    <TableHead className="w-32 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Page
                    </TableHead>
                    <TableHead className="w-24 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="w-24 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.map((campaign) => {
                    const active = flagOn(campaign.is_active);
                    const hasPage = campaign.content_json != null;
                    const phase = schedulePhaseOf(campaign, nowWall);
                    const designerHref = `/customer-activation/campaigns/${campaign.campaign_id}/content`;
                    return (
                      <TableRow
                        key={campaign.campaign_id}
                        onClick={(e) => {
                          if (isRowClickIgnored(e.target)) return;
                          router.push(designerHref);
                        }}
                        className="group cursor-pointer transition-colors hover:bg-muted/35"
                      >
                        <TableCell className="py-3">
                          <div className="min-w-0 max-w-md space-y-0.5">
                            <p
                              className="truncate text-sm font-medium text-foreground group-hover:text-primary"
                              title={campaign.title}
                            >
                              {campaign.title}
                            </p>
                            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                              <span className="shrink-0 font-mono">{campaign.campaign_code}</span>
                              {campaign.description ? (
                                <>
                                  <span className="text-muted-foreground/40">·</span>
                                  <span className="truncate" title={campaign.description}>
                                    {campaign.description}
                                  </span>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          {campaign.website_name ? (
                            <span
                              className="inline-flex max-w-40 items-center gap-1.5 text-xs text-foreground/85"
                              title={campaign.website_name}
                            >
                              <Globe className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                              <span className="truncate">{campaign.website_name}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="whitespace-nowrap text-xs tabular-nums text-foreground/85"
                              title={durationTitle(campaign.starts_at, campaign.ends_at)}
                            >
                              {formatCampaignDuration(campaign.starts_at, campaign.ends_at)}
                            </span>
                            <SchedulePhaseBadge phase={phase} active={active} />
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          {hasPage ? (
                            <span
                              title="Custom canvas page authored (v2)"
                              className="inline-flex items-center gap-1 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300"
                            >
                              <LayoutTemplate className="size-3" aria-hidden />
                              Custom
                            </span>
                          ) : (
                            <span
                              title="No custom page authored yet — site shows title and description"
                              className="text-xs text-muted-foreground"
                            >
                              Default
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="py-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                            <span
                              className={cn(
                                "size-1.5 rounded-full",
                                active ? "bg-emerald-500" : "bg-muted-foreground/45",
                              )}
                              aria-hidden
                            />
                            <span className={active ? "text-foreground" : "text-muted-foreground"}>
                              {active ? "Active" : "Inactive"}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-foreground"
                              aria-label={`Edit ${campaign.title}`}
                              title="Edit details"
                              onClick={() => openEdit(campaign)}
                            >
                              <Pencil className="size-3.5" aria-hidden />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={toggling}
                              className="size-7 text-muted-foreground hover:text-foreground"
                              aria-label={`${active ? "Deactivate" : "Activate"} ${campaign.title}`}
                              title={active ? "Deactivate" : "Activate"}
                              onClick={() => setConfirmToggle(campaign)}
                            >
                              {active ? (
                                <PowerOff className="size-3.5" aria-hidden />
                              ) : (
                                <Power className="size-3.5" aria-hidden />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Card List */}
            <ul className="divide-y divide-border md:hidden">
              {campaigns.map((campaign) => {
                const active = flagOn(campaign.is_active);
                const hasPage = campaign.content_json != null;
                const phase = schedulePhaseOf(campaign, nowWall);
                return (
                  <li
                    key={campaign.campaign_id}
                    onClick={(e) => {
                      if (isRowClickIgnored(e.target)) return;
                      router.push(`/customer-activation/campaigns/${campaign.campaign_id}/content`);
                    }}
                    className="cursor-pointer space-y-2.5 p-4 transition-colors hover:bg-muted/30"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{campaign.title}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {campaign.campaign_code}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium">
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            active ? "bg-emerald-500" : "bg-muted-foreground/45",
                          )}
                          aria-hidden
                        />
                        {active ? "Active" : "Inactive"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {campaign.website_name ? (
                        <span className="inline-flex items-center gap-1">
                          <Globe className="size-3" aria-hidden />
                          {campaign.website_name}
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Calendar className="size-3" aria-hidden />
                        {formatCampaignDuration(campaign.starts_at, campaign.ends_at)}
                      </span>
                      <SchedulePhaseBadge phase={phase} active={active} />
                      <span className={hasPage ? "font-medium text-indigo-600 dark:text-indigo-400" : ""}>
                        {hasPage ? "Custom page" : "Default page"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 flex-1 text-xs"
                        onClick={() => openEdit(campaign)}
                      >
                        Edit details
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 flex-1 text-xs"
                        disabled={toggling}
                        onClick={() => setConfirmToggle(campaign)}
                      >
                        {active ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* QA.MD §11 always-visible pagination footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
              <p className="text-xs tabular-nums text-muted-foreground">
                Showing {rangeStart}–{rangeEnd} of {total}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Rows per page</span>
                  <Select
                    value={String(pagination.pageSize)}
                    onValueChange={(next) => {
                      const size = Number(next);
                      if (!Number.isFinite(size)) return;
                      onPaginationChange({ pageIndex: 0, pageSize: size });
                    }}
                  >
                    <SelectTrigger className="h-8 w-[72px] px-2 text-xs" aria-label="Rows per page">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {PAGE_SIZE_OPTIONS.map((size) => (
                        <SelectItem key={size} value={String(size)} className="text-xs tabular-nums">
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
                    disabled={safePage <= 1}
                    onClick={() =>
                      onPaginationChange({
                        ...pagination,
                        pageIndex: Math.max(0, pagination.pageIndex - 1),
                      })
                    }
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                  </Button>
                  <Input
                    aria-label="Page number"
                    inputMode="numeric"
                    value={pageInput}
                    disabled={pageCount <= 1}
                    onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ""))}
                    onBlur={commitPageInput}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitPageInput();
                    }}
                    className="h-8 w-12 text-center text-xs tabular-nums"
                  />
                  <span className="text-xs tabular-nums text-muted-foreground">of {pageCount}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-8"
                    disabled={safePage >= pageCount}
                    onClick={() =>
                      onPaginationChange({
                        ...pagination,
                        pageIndex: Math.min(pageCount - 1, pagination.pageIndex + 1),
                      })
                    }
                    aria-label="Next page"
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Campaign Dialog */}
      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[560px]">
          <DialogHeader className="shrink-0 border-b bg-muted/20 px-6 py-4">
            <DialogTitle className="text-base">
              {dialog?.mode === "edit" ? "Edit campaign" : "New campaign"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {dialog?.mode === "edit"
                ? "Update campaign details, website assignment, or schedule window."
                : "Create a referral campaign. You can design its custom landing page right after."}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleSubmit}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
            noValidate
          >
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Section 1: Identity */}
              <div className="space-y-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Campaign details
                </p>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="grid content-start gap-1.5">
                    <Label htmlFor="campaign-title">
                      Title <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="campaign-title"
                      value={form.title}
                      onChange={(e) => handleTitleChange(e.target.value)}
                      placeholder="e.g. Solar Referral Month"
                      maxLength={191}
                      aria-required="true"
                      aria-invalid={Boolean(errors.title)}
                      aria-describedby={errors.title ? "campaign-title-error" : undefined}
                      disabled={submitting}
                    />
                    {errors.title ? (
                      <p id="campaign-title-error" className="text-xs text-destructive">
                        {errors.title}
                      </p>
                    ) : null}
                  </div>

                  <div className="grid content-start gap-1.5">
                    <Label htmlFor="campaign-code">
                      Code <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="campaign-code"
                      value={form.campaign_code}
                      onChange={(e) => handleCodeChange(e.target.value)}
                      placeholder="solar-referral-month"
                      maxLength={64}
                      className="font-mono text-xs"
                      aria-required="true"
                      aria-invalid={Boolean(errors.campaign_code)}
                      aria-describedby={errors.campaign_code ? "campaign-code-error" : undefined}
                      disabled={submitting}
                    />
                    {errors.campaign_code ? (
                      <p id="campaign-code-error" className="text-xs text-destructive">
                        {errors.campaign_code}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="campaign-website">
                    Website <span className="text-destructive">*</span>
                  </Label>
                  {websitesError ? (
                    <p
                      id="campaign-website-load-error"
                      role="alert"
                      className="text-xs text-destructive"
                    >
                      Could not load websites.{" "}
                      <button
                        type="button"
                        className="underline underline-offset-2"
                        onClick={() => void retryWebsites()}
                      >
                        Retry
                      </button>
                    </p>
                  ) : (
                    <WebsiteCombobox
                      controlId="campaign-website"
                      value={form.website_id}
                      onChange={(id) => setField("website_id", id)}
                      websites={websites}
                      websitesLoading={websitesLoading}
                      disabled={submitting}
                      invalid={Boolean(errors.website_id)}
                      describedBy={errors.website_id ? "campaign-website-error" : undefined}
                      modal={true}
                    />
                  )}
                  {errors.website_id ? (
                    <p id="campaign-website-error" className="text-xs text-destructive">
                      {errors.website_id}
                    </p>
                  ) : null}
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="campaign-description">Description</Label>
                  <Textarea
                    id="campaign-description"
                    value={form.description}
                    onChange={(e) => setField("description", e.target.value)}
                    placeholder="Shown on the referral page when no custom canvas is authored…"
                    rows={2}
                    className="min-h-[72px] resize-none"
                    disabled={submitting}
                  />
                </div>
              </div>

              <div className="border-t border-border/60" />

              {/* Section 2: Schedule & Availability */}
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Schedule window
                  </p>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { key: "always", label: "Always on" },
                        { key: "7d", label: "7d" },
                        { key: "30d", label: "30d" },
                        { key: "month", label: "This month" },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.key}
                        type="button"
                        disabled={submitting}
                        onClick={() => applyWindowPreset(preset.key)}
                        className="rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="campaign-starts-at">Starts at</Label>
                    <Input
                      id="campaign-starts-at"
                      type="datetime-local"
                      value={form.starts_at}
                      onChange={(e) => setField("starts_at", e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="campaign-ends-at">Ends at</Label>
                    <Input
                      id="campaign-ends-at"
                      type="datetime-local"
                      value={form.ends_at}
                      onChange={(e) => setField("ends_at", e.target.value)}
                      aria-invalid={Boolean(errors.ends_at)}
                      aria-describedby={errors.ends_at ? "campaign-ends-at-error" : undefined}
                      disabled={submitting}
                    />
                    {errors.ends_at ? (
                      <p id="campaign-ends-at-error" className="text-xs text-destructive">
                        {errors.ends_at}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/20 px-3.5 py-3">
                  <div className="grid gap-0.5">
                    <Label htmlFor="campaign-active" className="text-sm font-medium">
                      Active
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Inactive campaigns remain on past referrals but cannot be picked for new ones.
                    </p>
                  </div>
                  <Switch
                    id="campaign-active"
                    checked={form.is_active}
                    onCheckedChange={(checked) => setField("is_active", checked)}
                    disabled={submitting}
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="shrink-0 flex-wrap items-center justify-between gap-2 border-t bg-muted/20 px-6 py-3.5 sm:justify-between">
              {dialog?.mode === "edit" ? (
                <Button
                  asChild
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1.5 px-2.5 text-xs text-primary"
                >
                  <Link
                    href={`/customer-activation/campaigns/${dialog.campaign.campaign_id}/content`}
                  >
                    <LayoutTemplate className="size-3.5" aria-hidden />
                    Design page
                    <ArrowUpRight className="size-3" aria-hidden />
                  </Link>
                </Button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <DialogClose asChild>
                  <Button type="button" variant="outline" size="sm" disabled={submitting}>
                    Cancel
                  </Button>
                </DialogClose>
                <Button type="submit" size="sm" disabled={!canSubmit}>
                  {submitting ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                  {dialog?.mode === "edit" ? "Save changes" : "Create campaign"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Activate / Deactivate Confirmation */}
      <AlertDialog
        open={confirmToggle !== null}
        onOpenChange={(open) => !open && setConfirmToggle(null)}
      >
        <AlertDialogContent size="sm" className="w-[95vw] rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {togglingToActive ? "Activate campaign?" : "Deactivate campaign?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmToggle
                ? togglingToActive
                  ? `"${confirmToggle.title}" becomes available for new referrals again.`
                  : `"${confirmToggle.title}" will no longer be offered for new referrals. Past referrals carrying it stay intact.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggling}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={togglingToActive ? "default" : "destructive"}
              disabled={toggling}
              onClick={(e) => void handleToggle(e)}
            >
              {toggling ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : togglingToActive ? (
                <Power className="size-4" aria-hidden />
              ) : (
                <PowerOff className="size-4" aria-hidden />
              )}
              {togglingToActive ? "Activate" : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
