"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  UserSearch,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useDebounce } from "use-debounce";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  LeadCreateSchema,
  SOURCE_PAGE_SIZE,
  leadSourceForRow,
  type ClientOption,
  type SourceRow,
} from "../types/lead.schema";
import {
  useClients,
  useClientSource,
  useReferralAccounts,
  useWebsites,
  type ClientSourceKind as SourceKind,
} from "../hooks/use-sources";
import type { WebsiteOption } from "../providers/source-provider";
import { createLead } from "../providers/lead-provider";
import {
  CreateLeadDialog,
  ProductCombobox,
  warnProvenanceOnce,
  type LeadPrefill,
} from "./create-lead-dialog";
import { StatusPill, type Tone } from "./status-pill";

const ROWS_STORAGE_KEY = "tm.lead-generation.rows";
const PAGE_SIZES = [10, 25, 50] as const;

type TabKey = SourceKind | "referrals";

const SOURCE_TABS: Array<{
  key: TabKey;
  label: string;
  subtitle: string;
  icon: LucideIcon;
}> = [
  {
    key: "customer",
    label: "Customer DB",
    subtitle: "Existing client customers",
    icon: Users,
  },
  {
    key: "prospecting",
    label: "Prospecting",
    subtitle: "Outbound prospect records",
    icon: UserSearch,
  },
  {
    key: "referrals",
    label: "Referral accounts",
    subtitle: "Website & referral signups",
    icon: Globe,
  },
];

function readStoredPageSize(): number {
  if (typeof window === "undefined") return SOURCE_PAGE_SIZE;
  const raw = Number(window.localStorage.getItem(ROWS_STORAGE_KEY));
  return PAGE_SIZES.includes(raw as (typeof PAGE_SIZES)[number]) ? raw : SOURCE_PAGE_SIZE;
}

function toPrefill(row: SourceRow, dealerId: number): LeadPrefill {
  if (row.source === "referral_accounts") {
    // Website registrants carry no party linkage — the person name goes
    // to the contact, the company (or the person name when no company
    // was given) to the company, position display-only. The account's
    // enquiry (need, address, industry, product code) rides along; empty
    // columns stay null, never invented. The tab id never becomes the
    // lead source: referred accounts convert as `referral`, direct
    // signups as `portal`.
    return {
      company_name: row.name,
      contact_name: row.contactName,
      mobile: row.contact,
      email: row.email,
      address: row.enquiryAddress ?? null,
      industry: row.enquiryIndustry ?? null,
      product_code: row.productCode ?? null,
      need: row.needText ?? null,
      position: row.position ?? null,
      source: leadSourceForRow(row),
      party_kind: "none",
      party_id: null,
      dealer_id: dealerId,
      referrer_id: row.referrer_id ?? (Number.isInteger(row.id) && row.id > 0 ? row.id : null),
      website_id: row.websiteId ?? null,
      website_name: row.websiteName ?? null,
    };
  }
  return {
    company_name: row.name,
    mobile: row.contact,
    email: row.email,
    address: [row.city, row.province].filter(Boolean).join(", ") || null,
    source: row.source,
    party_kind: row.party_kind,
    party_id: row.party_id,
    dealer_id: dealerId,
  };
}

function locationOf(row: SourceRow): string {
  return [row.city, row.province].filter(Boolean).join(", ") || "—";
}

/** Raw `created_at` ("YYYY-MM-DD HH:mm:ss" or ISO) → "Oct 29, 2026"; never throws. */
function formatRegisteredDate(raw: string | null | undefined): string {
  if (!raw) return "—";
  const parsed = new Date(raw.includes("T") ? raw : raw.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" });
}

/** Two-letter monogram for row avatars. */
function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Minimal semantic dot + label status indicator — avoids heavy badge clutter. */
function StatusIndicator({ status }: { status: string | null | undefined }) {
  const tone = accountTone(status);
  const dotClass =
    tone === "success"
      ? "bg-emerald-500"
      : tone === "warning"
        ? "bg-amber-500"
        : tone === "destructive"
          ? "bg-destructive"
          : "bg-muted-foreground/50";
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-foreground/85">
      <span className={cn("size-1.5 shrink-0 rounded-full", dotClass)} aria-hidden />
      <span>{formatAccountStatus(status)}</span>
    </span>
  );
}

/** Humanize raw DB enum strings like "pending_verification" → "Pending verification". */
function formatAccountStatus(status: string | null | undefined): string {
  if (!status) return "Unknown";
  const cleaned = status.trim().replace(/[_-]+/g, " ");
  if (!cleaned) return "Unknown";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
}

/** Account status → pill tone. Destructive checked before success so "inactive" never reads as active. */
function accountTone(status: string | null | undefined): Tone {
  const s = (status ?? "").toLowerCase();
  if (!s) return "neutral";
  if (
    s.includes("suspend") ||
    s.includes("ban") ||
    s.includes("deactiv") ||
    s.includes("inactive") ||
    s.includes("reject") ||
    s.includes("block") ||
    s.includes("disable")
  )
    return "destructive";
  if (s.includes("pend") || s.includes("review") || s.includes("unverif")) return "warning";
  if (s.includes("activ") || s.includes("verif") || s.includes("approv")) return "success";
  return "neutral";
}

/** Tooltip for the enquiry line — full need plus consent date when known. */
function enquiryTitle(row: SourceRow): string {
  const bits: string[] = [];
  if (row.productCode) bits.push(`Product: ${row.productCode}`);
  if (row.needText) bits.push(row.needText);
  if (row.consentAcceptedAt) bits.push(`Consent ${formatRegisteredDate(row.consentAcceptedAt)}`);
  return bits.join(" · ") || "No enquiry";
}

/** Product + truncated need under a referral row's name — the agent's convert/don't signal. */
function EnquiryLine({ row, className }: { row: SourceRow; className?: string }) {
  if (!row.productCode && !row.needText) return null;
  return (
    <span
      className={
        className ??
        "mt-0.5 block max-w-[260px] overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-foreground"
      }
      title={enquiryTitle(row)}
    >
      {row.productCode ? <span className="font-mono">{row.productCode}</span> : null}
      {row.productCode && row.needText ? <span aria-hidden> · </span> : null}
      {row.needText ? <span>{row.needText}</span> : null}
    </span>
  );
}

function rowKey(row: SourceRow): string {
  return `${row.source}-${row.id}`;
}

/** A referral row whose website signup already produced a lead — never convertible again. */
function hasLead(row: SourceRow): boolean {
  return typeof row.leadId === "number" && row.leadId > 0;
}

/** Pipeline lead-detail route for a converted referral row; null when leadless. */
function leadHrefFor(row: SourceRow): string | null {
  if (!hasLead(row)) return null;
  return `/customer-activation/telemarketing/telemarketing-pipeline/leads/${row.leadId}`;
}

/**
 * Row-click handlers must ignore clicks that originate from interactive elements
 * (including portalled ones like popover menus and dialogs) to avoid accidental
 * navigation/dialog opens.
 */
function isInteractiveOrigin(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.closest(
      "a,button,input,select,textarea,[role='menuitem'],[role='menu'],[role='dialog'],[data-no-row-click]",
    ) !== null
  );
}

/**
 * Top-level client selector. Unconnected rows stay visible but disabled —
 * picking them is impossible, hiding them would hide a provisioning problem.
 */
function ClientCombobox({
  clients,
  value,
  onChange,
  isLoading,
  error,
  onRetry,
}: {
  clients: ClientOption[];
  value: number | null;
  onChange: (dealerId: number) => void;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filtered = q
    ? clients.filter(
        (c) =>
          c.dealer_name.toLowerCase().includes(q) ||
          (c.dealer_code ?? "").toLowerCase().includes(q),
      )
    : clients;
  const selected = clients.find((c) => c.dealer_id === value) ?? null;
  const label = selected
    ? selected.dealer_code
      ? `${selected.dealer_name} (${selected.dealer_code})`
      : selected.dealer_name
    : isLoading
      ? "Loading clients…"
      : "Select client…";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Select client database"
          disabled={isLoading}
          className="h-8 w-full justify-between bg-background px-2.5 text-xs font-normal sm:w-52"
        >
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-left",
              !selected && "text-muted-foreground",
            )}
            title={label}
          >
            {label}
          </span>
          <ChevronsUpDown className="ml-1.5 size-3.5 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[340px] max-w-[calc(100vw-2rem)] p-0">
        <Command shouldFilter={false} label="Search clients">
          <CommandInput placeholder="Search clients…" value={query} onValueChange={setQuery} />
          <CommandList
            className="max-h-64 overflow-y-auto overscroll-contain"
            onWheel={(e) => e.stopPropagation()}
          >
            <CommandEmpty>
              {isLoading ? (
                "Loading clients…"
              ) : error ? (
                <span className="grid justify-items-center gap-2 py-2">
                  <span>{error}</span>
                  <Button type="button" size="sm" variant="outline" onClick={onRetry}>
                    Retry
                  </Button>
                </span>
              ) : (
                "No clients found."
              )}
            </CommandEmpty>
            <CommandGroup>
              {filtered.map((client) => {
                const unconnected = !client.has_connection;
                const isSelected = client.dealer_id === value;
                const sub = [
                  client.dealer_code,
                  client.is_default ? "Default" : null,
                  unconnected ? "No database configured" : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <CommandItem
                    key={client.dealer_id}
                    value={String(client.dealer_id)}
                    keywords={[client.dealer_name, client.dealer_code ?? ""]}
                    disabled={unconnected}
                    aria-disabled={unconnected}
                    onSelect={() => {
                      if (unconnected) return;
                      onChange(client.dealer_id);
                      setOpen(false);
                      setQuery("");
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 size-4 shrink-0",
                        isSelected ? "opacity-100" : "opacity-0",
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate" title={client.dealer_name}>
                        {client.dealer_name}
                      </span>
                      {sub ? (
                        <span
                          className="block truncate text-xs text-muted-foreground"
                          title={sub}
                        >
                          {sub}
                        </span>
                      ) : null}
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

/** Searchable DB-sourced combobox for the referral website filter. */
function WebsiteCombobox({
  websites,
  value,
  onChange,
}: {
  websites: WebsiteOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const showAll = q === "" || "all websites".includes(q);
  const filtered = q
    ? websites.filter(
        (w) =>
          w.name.toLowerCase().includes(q) || w.website_code.toLowerCase().includes(q),
      )
    : websites;
  const selected =
    value === "all" ? null : (websites.find((w) => String(w.website_id) === value) ?? null);
  const label = selected ? selected.name : "All websites";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Filter by website"
          className="h-8 w-full justify-between bg-background px-2.5 text-xs font-normal sm:w-44"
        >
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-left",
              !selected && "text-muted-foreground",
            )}
            title={label}
          >
            {label}
          </span>
          <ChevronsUpDown className="ml-1.5 size-3.5 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[340px] max-w-[calc(100vw-2rem)] p-0">
        <Command shouldFilter={false} label="Search websites">
          <CommandInput placeholder="Search websites…" value={query} onValueChange={setQuery} />
          <CommandList
            className="max-h-64 overflow-y-auto overscroll-contain"
            onWheel={(e) => e.stopPropagation()}
          >
            <CommandEmpty>No websites found.</CommandEmpty>
            <CommandGroup>
              {showAll ? (
                <CommandItem
                  value="all"
                  onSelect={() => {
                    onChange("all");
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 size-4 shrink-0",
                      value === "all" ? "opacity-100" : "opacity-0",
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate" title="All websites">
                    All websites
                  </span>
                </CommandItem>
              ) : null}
              {filtered.map((website) => {
                const isSelected = String(website.website_id) === value;
                return (
                  <CommandItem
                    key={website.website_id}
                    value={`${website.name} ${website.website_code} ${website.website_id}`}
                    onSelect={() => {
                      onChange(String(website.website_id));
                      setOpen(false);
                      setQuery("");
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 size-4 shrink-0",
                        isSelected ? "opacity-100" : "opacity-0",
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate" title={website.name}>
                        {website.name}
                      </span>
                      {website.website_code ? (
                        <span
                          className="block truncate font-mono text-xs text-muted-foreground"
                          title={website.website_code}
                        >
                          {website.website_code}
                        </span>
                      ) : null}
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

/**
 * Database browser for one `ok` result: checkbox selection (page-scoped
 * select-all), sequential bulk create with a partial-failure summary, and
 * server pagination over the live `filter_count` total.
 */
function SourceTable({
  kind,
  rows,
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  isLoading,
  dealerId,
  onCreate,
  onOpenLead,
  variant = "standard",
}: {
  kind: string;
  rows: SourceRow[];
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  isLoading: boolean;
  dealerId: number;
  onCreate: (row: SourceRow) => void;
  /** Navigate to the signup-created lead in the pipeline. Referral tab only. */
  onOpenLead: (row: SourceRow) => void;
  /** `referral` swaps the location column for company, registered date, and account status. */
  variant?: "standard" | "referral";
}) {
  const [selected, setSelected] = useState<Map<string, SourceRow>>(new Map());
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkDone, setBulkDone] = useState(0);
  const [bulkTotal, setBulkTotal] = useState(0);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [bulkProductId, setBulkProductId] = useState<number | null>(null);
  const [bulkProductError, setBulkProductError] = useState<string | null>(null);
  const isReferral = variant === "referral";

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const from = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, total);

  const [pageBox, setPageBox] = useState(String(safePage));
  const [lastSyncedPage, setLastSyncedPage] = useState(safePage);
  if (safePage !== lastSyncedPage) {
    setLastSyncedPage(safePage);
    setPageBox(String(safePage));
  }

  const commitPageBox = () => {
    const parsed = Number(pageBox);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setPageBox(String(safePage));
      return;
    }
    const clamped = Math.min(pageCount, Math.max(1, Math.floor(parsed)));
    setPageBox(String(clamped));
    if (clamped !== safePage) onPageChange(clamped);
  };

  const selectedCount = selected.size;
  const allSelected = rows.length > 0 && rows.every((row) => selected.has(rowKey(row)));
  const someSelected = rows.some((row) => selected.has(rowKey(row)));
  const bulkNeedsProduct = bulkProductId === null;
  const bulkHintId = `bulk-product-${kind}-hint`;
  // Referral conversion must not mix brands: the distinct owning websites
  // across the selection. Null (unassigned) is its own bucket — mixing it
  // with a branded account is still mixing.
  const selectedRows = [...selected.values()];
  // Converted accounts must never re-enter the create path — bulk create
  // only ever targets leadless rows. A mixed selection disables the button
  // until the already-converted rows are deselected.
  const leadlessSelected = selectedRows.filter((row) => !hasLead(row));
  const withLeadCount = selectedRows.length - leadlessSelected.length;
  const onlyLeads = selectedRows.length > 0 && leadlessSelected.length === 0;
  const selectedSiteKeys = new Set(selectedRows.map((row) => row.websiteId ?? 0));
  const mixedWebsites = isReferral && selectedSiteKeys.size > 1;
  const singleWebsiteId =
    isReferral && !mixedWebsites && selectedRows.length > 0
      ? (selectedRows[0].websiteId ?? null)
      : null;
  // Shared enquiry product across the convertible selection — preselects
  // the bulk product picker. Differing (or absent) codes leave it for the
  // agent to choose.
  const leadlessCodes = leadlessSelected
    .map((row) => row.productCode?.trim() ?? "")
    .filter(Boolean);
  const sharedProductCode =
    isReferral &&
    leadlessSelected.length > 0 &&
    leadlessCodes.length === leadlessSelected.length &&
    new Set(leadlessCodes.map((c) => c.toLowerCase())).size === 1
      ? leadlessCodes[0]
      : null;
  const scopeKey = isReferral
    ? mixedWebsites
      ? "mixed"
      : `site:${singleWebsiteId ?? "none"}|code:${sharedProductCode?.toLowerCase() ?? "none"}`
    : "na";
  const [lastScopeKey, setLastScopeKey] = useState(scopeKey);
  // A scope change invalidates the picked product (it may belong to the
  // wrong brand), so the next selection starts disabled with the reason
  // visible. Same-brand additions keep the pick.
  if (scopeKey !== lastScopeKey) {
    setLastScopeKey(scopeKey);
    setBulkProductId(null);
    setBulkProductError(null);
  }
  // Clearing the last row resets the product choice too, so the next
  // selection starts disabled with the reason visible.
  function clearSelection() {
    setSelected(new Map());
    setBulkProductId(null);
    setBulkProductError(null);
  }

  function toggleOne(key: string, row: SourceRow, checked: boolean) {
    if (!checked && selected.size === 1 && selected.has(key)) clearSelection();
    else {
      setSelected((prev) => {
        const next = new Map(prev);
        if (checked) next.set(key, row);
        else next.delete(key);
        return next;
      });
    }
  }

  function toggleAll(checked: boolean) {
    if (!checked) {
      clearSelection();
      return;
    }
    setSelected((prev) => {
      const next = new Map(prev);
      for (const row of rows) {
        if (checked) next.set(rowKey(row), row);
        else next.delete(rowKey(row));
      }
      return next;
    });
  }

  // Sequential so one duplicate never aborts the rest; the summary — not
  // the first failure — is the outcome.
  async function runBulk() {
    // Defense in depth: the button is disabled for converted rows, but a
    // stale selection could still carry them — convert leadless rows only.
    const targets = [...selected.values()].filter((row) => !hasLead(row));
    if (targets.length === 0 || bulkRunning) return;
    // Never convert accounts of different websites together — one bulk
    // product cannot belong to two brands at once.
    if (isReferral && new Set(targets.map((row) => row.websiteId ?? 0)).size > 1) return;
    // A lead requires a product and the bulk path used to send none —
    // every row landed in the null-product bucket (or failed a stricter
    // validation). Block here until the agent picks one.
    if (bulkProductId === null) {
      setBulkProductError("Select a product — every lead needs one.");
      return;
    }
    setBulkProductError(null);
    setBulkRunning(true);
    setBulkDone(0);
    setBulkTotal(targets.length);
    setLastSummary(null);
    let created = 0;
    let duplicates = 0;
    let failed = 0;
    for (const row of targets) {
      const parsed = LeadCreateSchema.safeParse({
        source: leadSourceForRow(row),
        party_kind: row.party_kind,
        party_id: row.party_id,
        company_name: row.name,
        contact_name: isReferral ? (row.contactName ?? null) : null,
        mobile: row.contact,
        email: row.email,
        address: isReferral
          ? (row.enquiryAddress ?? null)
          : [row.city, row.province].filter(Boolean).join(", ") || null,
        industry: isReferral ? (row.enquiryIndustry ?? null) : null,
        need: isReferral ? (row.needText ?? null) : null,
        product_id: bulkProductId,
        dealer_id: dealerId,
        ...(isReferral
          ? {
              referrer_id:
                row.referrer_id ?? (Number.isInteger(row.id) && row.id > 0 ? row.id : null),
            }
          : {}),
      });
      if (!parsed.success) {
        failed += 1;
      } else {
        try {
          const outcome = await createLead(parsed.data);
          if (outcome.duplicate) duplicates += 1;
          else {
            created += 1;
            if (!outcome.provenance_recorded) warnProvenanceOnce();
          }
        } catch {
          failed += 1;
        }
      }
      setBulkDone((d) => d + 1);
    }
    setBulkRunning(false);
    const summary = `${created} created · ${duplicates} skipped as duplicate · ${failed} failed`;
    setLastSummary(summary);
    if (failed > 0) toast.error("Bulk create finished with failures", { description: summary });
    else toast.success("Bulk create finished", { description: summary });
    clearSelection();
  }

  return (
    <div className="flex flex-col">
      {selectedCount > 0 ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2.5 border-b border-primary/20 bg-primary/[0.04] px-4 py-2"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary tabular-nums">
              {selectedCount} selected
            </span>
            {bulkRunning ? (
              <span className="text-xs text-muted-foreground tabular-nums">
                Creating {bulkDone} of {bulkTotal}…
              </span>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={clearSelection}
              disabled={bulkRunning}
            >
              Clear
            </Button>
          </div>
          {onlyLeads ? (
            <p className="text-xs text-muted-foreground">
              Selected accounts already have leads — open them instead.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor={`bulk-product-${kind}`}
                className="text-xs font-medium text-muted-foreground"
              >
                Product{" "}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </label>
              <ProductCombobox
                controlId={`bulk-product-${kind}`}
                value={bulkProductId}
                onChange={(id) => {
                  setBulkProductId(id);
                  setBulkProductError(null);
                }}
                disabled={bulkRunning || mixedWebsites}
                invalid={Boolean(bulkProductError)}
                describedBy={bulkProductError ? bulkHintId : undefined}
                websiteId={isReferral ? singleWebsiteId : null}
                preselectCode={isReferral ? sharedProductCode : null}
                size="sm"
              />
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs"
                onClick={() => void runBulk()}
                disabled={
                  bulkRunning || bulkNeedsProduct || mixedWebsites || withLeadCount > 0
                }
                aria-label={`Create leads for ${leadlessSelected.length} selected row${leadlessSelected.length === 1 ? "" : "s"}`}
                aria-describedby={bulkProductError ? bulkHintId : undefined}
                title={
                  withLeadCount > 0
                    ? "Deselect the accounts that already have a lead to enable bulk create"
                    : mixedWebsites
                      ? "Select accounts from one website to convert together"
                      : bulkNeedsProduct
                        ? "Select a product to enable bulk create"
                        : undefined
                }
              >
                {bulkRunning ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                {bulkRunning
                  ? `Creating ${bulkDone} of ${bulkTotal}…`
                  : `Create ${leadlessSelected.length} lead${leadlessSelected.length === 1 ? "" : "s"}`}
              </Button>
            </div>
          )}
        </div>
      ) : null}

      {bulkProductError && selectedCount > 0 && !onlyLeads ? (
        <p
          id={bulkHintId}
          className="border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-xs text-destructive"
          role="alert"
        >
          {bulkProductError}
        </p>
      ) : null}

      {withLeadCount > 0 && !onlyLeads ? (
        <p
          className="border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-xs text-destructive"
          role="alert"
        >
          {withLeadCount} selected already {withLeadCount === 1 ? "has" : "have"} a lead — deselect{" "}
          {withLeadCount === 1 ? "it" : "them"} to enable bulk create.
        </p>
      ) : null}
      {mixedWebsites ? (
        <p
          className="border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-xs text-destructive"
          role="alert"
        >
          Select accounts from one website to convert together
        </p>
      ) : null}
      {lastSummary ? (
        <p
          className="border-b border-border/50 bg-muted/20 px-4 py-1.5 text-xs text-muted-foreground"
          aria-live="polite"
        >
          Last bulk run: {lastSummary}
        </p>
      ) : null}

      {/* Single clean table shell */}
      <div className="overflow-hidden">
        {/* Mobile card fallback */}
        <ul className={cn("divide-y divide-border", isReferral ? "lg:hidden" : "md:hidden")}>
          {rows.map((row) => {
            const key = rowKey(row);
            const checked = selected.has(key);
            const converted = hasLead(row);
            const href = leadHrefFor(row);
            return (
              <li
                key={key}
                className="relative space-y-2 p-4 transition-colors hover:bg-muted/30"
              >
                {converted && href ? (
                  <a
                    aria-hidden
                    tabIndex={-1}
                    href={href}
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenLead(row);
                    }}
                    className="absolute inset-0 z-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                ) : (
                  <button
                    type="button"
                    aria-hidden
                    tabIndex={-1}
                    onClick={() => onCreate(row)}
                    className="absolute inset-0 z-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                )}
                <div className="flex items-start gap-2.5">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(v) => toggleOne(key, row, v === true)}
                    aria-label={`Select ${row.name}`}
                    className="relative z-10 mt-0.5"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="break-words text-sm font-medium">{row.name}</p>
                    {row.code ? (
                      <p className="break-all font-mono text-xs text-muted-foreground">
                        {row.code}
                      </p>
                    ) : null}
                    {converted ? (
                      <div className="pt-0.5">
                        <StatusPill tone="success">
                          Has lead{row.leadCode ? ` · ${row.leadCode}` : ""}
                        </StatusPill>
                      </div>
                    ) : null}
                  </div>
                </div>
                {isReferral && row.contactName && row.contactName !== row.name ? (
                  <p className="break-words text-xs text-foreground">
                    {row.contactName}
                    {row.position ? (
                      <span className="text-muted-foreground"> · {row.position}</span>
                    ) : null}
                  </p>
                ) : null}
                <p className="break-words text-xs text-muted-foreground">
                  {row.contact ?? row.email ?? "—"}
                </p>
                {isReferral && (row.productCode || row.needText) ? (
                  <p className="break-words text-xs text-muted-foreground">
                    {row.productCode ? <span className="font-mono">{row.productCode}</span> : null}
                    {row.productCode && row.needText ? <span aria-hidden> · </span> : null}
                    {row.needText ? <span>{row.needText}</span> : null}
                  </p>
                ) : null}
                {isReferral ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {row.websiteName ? (
                      <span className="inline-flex max-w-44 items-center gap-1 text-foreground/85">
                        <Globe className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="truncate">{row.websiteName}</span>
                      </span>
                    ) : null}
                    <StatusIndicator status={row.accountStatus} />
                    <span className="tabular-nums">
                      {formatRegisteredDate(row.registeredAt)}
                    </span>
                  </div>
                ) : (
                  <p className="break-words text-xs text-muted-foreground">{locationOf(row)}</p>
                )}
                <div className="relative z-10 flex justify-end pt-0.5">
                  {converted && href ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11 gap-1.5 px-3 text-xs md:min-h-0 md:h-8"
                      asChild
                    >
                      <a
                        href={href}
                        aria-label={`Open lead ${row.leadCode ?? row.leadId} for ${row.name}`}
                      >
                        <ArrowUpRight className="size-3.5" aria-hidden />
                        Open lead
                      </a>
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11 gap-1.5 px-3 text-xs md:min-h-0 md:h-8"
                      aria-label={`Create lead for ${row.name}`}
                      onClick={() => onCreate(row)}
                    >
                      <Plus className="size-3.5" aria-hidden />
                      Create lead
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {/* Desktop table */}
        <div
          className={cn(
            "hidden overflow-x-auto",
            isReferral ? "lg:block" : "md:block",
          )}
        >
          <Table
            className={cn(
              "[&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4",
              isReferral ? "min-w-[820px]" : "min-w-[680px]",
            )}
          >
            <TableHeader>
              <TableRow className="bg-muted/35 hover:bg-muted/35">
                <TableHead className="w-10 py-2.5">
                  <Checkbox
                    checked={allSelected ? true : someSelected ? "indeterminate" : false}
                    onCheckedChange={(v) => toggleAll(v === true || v === "indeterminate")}
                    aria-label="Select all rows on this page"
                  />
                </TableHead>
                {isReferral ? (
                  <>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Account
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Contact
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Website
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Registered
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Status
                    </TableHead>
                  </>
                ) : (
                  <>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Account
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Contact
                    </TableHead>
                    <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Location
                    </TableHead>
                  </>
                )}
                <TableHead className="w-[124px] py-2.5 text-right">
                  <span className="sr-only">Action</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const key = rowKey(row);
                const checked = selected.has(key);
                const converted = hasLead(row);
                const href = leadHrefFor(row);
                const openRow = () => {
                  if (converted) onOpenLead(row);
                  else onCreate(row);
                };
                return (
                  <TableRow
                    key={key}
                    data-state={checked ? "selected" : undefined}
                    onClick={(e) => {
                      if (isInteractiveOrigin(e.target)) return;
                      openRow();
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" && e.key !== " ") return;
                      if (isInteractiveOrigin(e.target)) return;
                      e.preventDefault();
                      openRow();
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={
                      converted
                        ? `Open lead ${row.leadCode ?? row.leadId} for ${row.name}`
                        : `Open create-lead form for ${row.name}`
                    }
                    className="group cursor-pointer transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <TableCell className="py-3">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) => toggleOne(key, row, v === true)}
                        aria-label={`Select ${row.name}`}
                      />
                    </TableCell>
                    {isReferral ? (
                      <>
                        <TableCell className="py-3">
                          <div className="flex min-w-0 max-w-[290px] items-center gap-3">
                            <span
                              aria-hidden
                              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground"
                            >
                              {initialsOf(row.contactName ?? row.name)}
                            </span>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <span
                                className="block truncate text-sm font-medium text-foreground"
                                title={row.contactName ?? row.name}
                              >
                                {row.contactName ?? row.name}
                              </span>
                              {row.code || row.company ? (
                                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                  {row.code ? (
                                    <span className="shrink-0 font-mono text-[11px]" title={row.code}>
                                      {row.code}
                                    </span>
                                  ) : null}
                                  {row.code && row.company ? (
                                    <span aria-hidden className="text-border">
                                      ·
                                    </span>
                                  ) : null}
                                  {row.company ? (
                                    <span className="truncate" title={row.company}>
                                      {row.company}
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                              <EnquiryLine row={row} />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          {row.contact || row.email ? (
                            <div className="min-w-0 max-w-[230px] space-y-0.5">
                              {row.contact ? (
                                <span
                                  className="block truncate text-xs tabular-nums text-foreground"
                                  title={row.contact}
                                >
                                  {row.contact}
                                </span>
                              ) : null}
                              {row.email ? (
                                <span
                                  className={cn(
                                    "block truncate text-xs",
                                    row.contact ? "text-muted-foreground" : "text-foreground",
                                  )}
                                  title={row.email}
                                >
                                  {row.email}
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground/60">—</span>
                          )}
                        </TableCell>
                        <TableCell className="py-3">
                          {row.websiteName ? (
                            <span
                              className="inline-flex max-w-[180px] items-center gap-1.5 text-xs text-foreground/85"
                              title={row.websiteName}
                            >
                              <Globe
                                className="size-3.5 shrink-0 text-muted-foreground/70"
                                aria-hidden
                              />
                              <span className="truncate">{row.websiteName}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground/60">—</span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap py-3 text-xs tabular-nums text-muted-foreground">
                          <span
                            className="block max-w-32 truncate"
                            title={formatRegisteredDate(row.registeredAt)}
                          >
                            {formatRegisteredDate(row.registeredAt)}
                          </span>
                        </TableCell>
                        <TableCell className="py-3">
                          <StatusIndicator status={row.accountStatus} />
                        </TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell className="py-3">
                          <div className="flex min-w-0 max-w-[320px] items-center gap-3">
                            <span
                              aria-hidden
                              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground"
                            >
                              {initialsOf(row.name)}
                            </span>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <span
                                className="block truncate text-sm font-medium text-foreground"
                                title={row.name}
                              >
                                {row.name}
                              </span>
                              {row.code ? (
                                <span
                                  className="block truncate font-mono text-[11px] text-muted-foreground"
                                  title={row.code}
                                >
                                  {row.code}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          {row.contact || row.email ? (
                            <div className="min-w-0 max-w-[230px] space-y-0.5">
                              {row.contact ? (
                                <span
                                  className="block truncate text-xs tabular-nums text-foreground"
                                  title={row.contact}
                                >
                                  {row.contact}
                                </span>
                              ) : null}
                              {row.email ? (
                                <span
                                  className={cn(
                                    "block truncate text-xs",
                                    row.contact ? "text-muted-foreground" : "text-foreground",
                                  )}
                                  title={row.email}
                                >
                                  {row.email}
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground/60">—</span>
                          )}
                        </TableCell>
                        <TableCell className="py-3">
                          <span
                            className={cn(
                              "block max-w-52 truncate text-xs",
                              locationOf(row) === "—"
                                ? "text-muted-foreground/60"
                                : "text-muted-foreground",
                            )}
                            title={locationOf(row)}
                          >
                            {locationOf(row)}
                          </span>
                        </TableCell>
                      </>
                    )}
                    <TableCell className="py-3 text-right">
                      {converted && href ? (
                        <a
                          href={href}
                          aria-label={`Open lead ${row.leadCode ?? row.leadId} for ${row.name}`}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 font-mono text-[11px] font-medium text-emerald-700 transition-colors hover:bg-emerald-500/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:text-emerald-400"
                        >
                          <span>{row.leadCode ?? "Open lead"}</span>
                          <ArrowUpRight className="size-3" aria-hidden />
                        </a>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 gap-1 rounded-md bg-primary/10 px-2.5 text-xs font-medium text-primary opacity-0 transition-opacity hover:bg-primary hover:text-primary-foreground group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                          aria-label={`Create lead for ${row.name}`}
                          onClick={() => onCreate(row)}
                        >
                          <Plus className="size-3.5" aria-hidden />
                          Create
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {/* Uniform pagination footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 px-4 py-2.5">
          <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
            Showing {from}–{to} of {total}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor={`page-size-${kind}`}
                className="text-xs text-muted-foreground"
              >
                Rows per page
              </label>
              <Select
                value={String(pageSize)}
                onValueChange={(v) => onPageSizeChange(Number(v))}
                disabled={isLoading || bulkRunning}
              >
                <SelectTrigger
                  id={`page-size-${kind}`}
                  className="h-8 w-[72px] text-xs"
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
                variant="outline"
                size="icon"
                className="size-8"
                aria-label="Previous page"
                disabled={safePage <= 1 || isLoading}
                onClick={() => onPageChange(safePage - 1)}
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <Input
                aria-label="Page number"
                inputMode="numeric"
                value={pageBox}
                onChange={(e) => setPageBox(e.target.value)}
                onBlur={commitPageBox}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitPageBox();
                }}
                disabled={pageCount <= 1 || isLoading}
                className="h-8 w-12 text-center text-xs tabular-nums"
              />
              <span className="text-xs tabular-nums text-muted-foreground">
                of {pageCount}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label="Next page"
                disabled={safePage >= pageCount || isLoading}
                onClick={() => onPageChange(safePage + 1)}
              >
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PanelSkeleton({ rows = 8 }: { rows?: number }) {
  const count = Math.min(rows, 10);
  return (
    <div
      className="space-y-2.5 p-4"
      aria-live="polite"
      aria-busy="true"
    >
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

function UnavailablePanel({
  title,
  detail,
  onRetry,
}: {
  title: string;
  detail: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="grid gap-2 p-5"
      role="alert"
    >
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground">{detail}</p>
      {onRetry ? (
        <div className="pt-1">
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={onRetry}>
            <RefreshCw className="size-3.5" aria-hidden />
            Retry
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * One client-scoped tab. Branches explicitly on the discriminated result —
 * `empty` and `unavailable` are never rendered as "no rows".
 */
function SourcePanel({
  kind,
  dealerId,
  search,
  contact,
  isFiltered,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onCreate,
  onOpenLead,
  onTotal,
}: {
  kind: SourceKind;
  dealerId: number;
  search: string;
  contact: "with" | "missing" | "all";
  isFiltered: boolean;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onCreate: (row: SourceRow) => void;
  onOpenLead: (row: SourceRow) => void;
  onTotal: (total: number | null) => void;
}) {
  const { result, isLoading, error, refresh } = useClientSource(
    kind,
    dealerId,
    search,
    page,
    pageSize,
    contact,
  );
  const nouns = kind === "customer" ? "customers" : "prospects";
  const emptyTitle =
    kind === "customer"
      ? "No customers yet in this database"
      : "No prospects yet in this database";

  // A narrowed search can strand the tab past its last page — clamp back.
  const total = result?.status === "ok" ? result.total : 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  useEffect(() => {
    if (page > pageCount) onPageChange(pageCount);
  }, [page, pageCount, onPageChange]);

  useEffect(() => {
    if (result?.status === "ok") onTotal(result.total);
    else if (result?.status === "empty") onTotal(0);
    else if (result?.status === "unavailable") onTotal(null);
  }, [result, onTotal]);

  if (result?.status === "ok") {
    // Stale-while-revalidate: the hook keeps the previous result during a
    // refetch, so the table never blanks. An out-of-range page briefly
    // yields zero rows for a live total — wait for the clamp above.
    if (result.rows.length === 0 && result.total > 0) return <PanelSkeleton rows={pageSize} />;
    return (
      <SourceTable
        key={`${kind}-${dealerId}-${search}-${pageSize}-${contact}`}
        kind={kind}
        rows={result.rows}
        total={result.total}
        page={page}
        pageSize={pageSize}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        isLoading={isLoading}
        dealerId={dealerId}
        onCreate={onCreate}
        onOpenLead={onOpenLead}
      />
    );
  }
  if (result?.status === "empty") {
    return (
      <div className="py-6">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Users className="size-5" />
            </EmptyMedia>
            <EmptyTitle>{emptyTitle}</EmptyTitle>
            <EmptyDescription>
              {isFiltered
                ? `No ${nouns} match these filters — try a different search or clear the filters.`
                : `This database is connected — it just holds no ${nouns} yet.`}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }
  if (result?.status === "unavailable") {
    if (result.reason === "forbidden") {
      return (
        <UnavailablePanel
          title={`This database does not grant access to its ${nouns} table.`}
          detail={result.detail}
        />
      );
    }
    if (result.reason === "not_found") {
      return (
        <UnavailablePanel
          title={`This database has not been provisioned for ${nouns} yet.`}
          detail={result.detail}
        />
      );
    }
    return (
      <UnavailablePanel
        title="This database could not be reached"
        detail={result.detail}
        onRetry={() => void refresh()}
      />
    );
  }
  // Transport failure with nothing cached — the only error-as-alert case.
  if (error) {
    return (
      <Alert variant="destructive" className="flex items-center justify-between gap-3">
        <AlertDescription>{error}</AlertDescription>
        <Button size="sm" variant="outline" onClick={() => void refresh()}>
          Retry
        </Button>
      </Alert>
    );
  }
  return <PanelSkeleton rows={pageSize} />;
}

/**
 * Global website-registrant tab. Same discriminated-result branching as
 * `SourcePanel`, but the query is narrowed by `account_status` (not contact
 * completeness) and needs no client database. Distinct statuses report
 * upward so the toolbar filter only ever offers values the API returned.
 */
function ReferralPanel({
  dealerId,
  search,
  status,
  websiteId,
  isFiltered,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onCreate,
  onOpenLead,
  onStatuses,
  onTotal,
}: {
  dealerId: number;
  search: string;
  status: string;
  websiteId: number | null;
  isFiltered: boolean;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onCreate: (row: SourceRow) => void;
  onOpenLead: (row: SourceRow) => void;
  onStatuses: (statuses: string[]) => void;
  onTotal: (total: number | null) => void;
}) {
  const { result, isLoading, error, refresh } = useReferralAccounts(
    search,
    status,
    page,
    pageSize,
    websiteId,
  );

  const total = result?.status === "ok" ? result.total : 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  useEffect(() => {
    if (page > pageCount) onPageChange(pageCount);
  }, [page, pageCount, onPageChange]);

  useEffect(() => {
    if (result?.status === "ok") onTotal(result.total);
    else if (result?.status === "empty") onTotal(0);
    else if (result?.status === "unavailable") onTotal(null);
  }, [result, onTotal]);

  useEffect(() => {
    if (result?.status !== "ok") return;
    const distinct = Array.from(
      new Set(
        result.rows.map((row) => row.accountStatus).filter((s): s is string => Boolean(s)),
      ),
    ).sort((a, b) => a.localeCompare(b));
    onStatuses(distinct);
  }, [result, onStatuses]);

  if (result?.status === "ok") {
    if (result.rows.length === 0 && result.total > 0) return <PanelSkeleton rows={pageSize} />;
    return (
      <SourceTable
        key={`referrals-${dealerId}-${search}-${status}-${websiteId ?? "all"}-${pageSize}`}
        kind="referrals"
        variant="referral"
        rows={result.rows}
        total={result.total}
        page={page}
        pageSize={pageSize}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        isLoading={isLoading}
        dealerId={dealerId}
        onCreate={onCreate}
        onOpenLead={onOpenLead}
      />
    );
  }
  if (result?.status === "empty") {
    return (
      <div className="py-6">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Users className="size-5" />
            </EmptyMedia>
            <EmptyTitle>No referral accounts yet</EmptyTitle>
            <EmptyDescription>
              {isFiltered
                ? "No referral accounts match these filters — try a different search or clear the filters."
                : "No website registrants have signed up yet — new accounts appear here automatically."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }
  if (result?.status === "unavailable") {
    return (
      <UnavailablePanel title="Referral accounts could not be reached" detail={result.detail} />
    );
  }
  if (error) {
    return (
      <Alert variant="destructive" className="flex items-center justify-between gap-3">
        <AlertDescription>{error}</AlertDescription>
        <Button size="sm" variant="outline" onClick={() => void refresh()}>
          Retry
        </Button>
      </Alert>
    );
  }
  return <PanelSkeleton rows={pageSize} />;
}

export function LeadGenerationTabs() {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounce(search, 300);
  const [contactFilter, setContactFilter] = useState<"all" | "with" | "missing">("all");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [pageSize, setPageSize] = useState<number>(readStoredPageSize);
  const [customerPage, setCustomerPage] = useState(1);
  const [prospectingPage, setProspectingPage] = useState(1);
  const [referralsPage, setReferralsPage] = useState(1);
  const [referralStatus, setReferralStatus] = useState("all");
  const [referralWebsite, setReferralWebsite] = useState("all");
  // Account statuses the API has actually returned — the toolbar filter
  // only offers these, never invented values.
  const [knownStatuses, setKnownStatuses] = useState<string[]>([]);
  // Tab totals reported upward from mounted panels for the segmented switcher pills.
  const [tabTotals, setTabTotals] = useState<Partial<Record<TabKey, number | null>>>({});
  // Read once on mount so a reload keeps the picked database.
  const [dealerId, setDealerId] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const n = Number(new URLSearchParams(window.location.search).get("client"));
    return Number.isInteger(n) && n > 0 ? n : null;
  });
  const [prefill, setPrefill] = useState<LeadPrefill | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [tab, setTab] = useState<TabKey>("customer");

  const hasFilter =
    search.trim() !== "" ||
    (tab === "referrals"
      ? referralStatus !== "all" || referralWebsite !== "all"
      : contactFilter !== "all");

  const reportReferralStatuses = useCallback((statuses: string[]) => {
    setKnownStatuses((prev) => {
      const next = [...prev];
      for (const s of statuses) if (!next.includes(s)) next.push(s);
      return next.length === prev.length ? prev : next;
    });
  }, []);

  const reportCustomerTotal = useCallback((count: number | null) => {
    setTabTotals((prev) => (prev.customer === count ? prev : { ...prev, customer: count }));
  }, []);

  const reportProspectingTotal = useCallback((count: number | null) => {
    setTabTotals((prev) =>
      prev.prospecting === count ? prev : { ...prev, prospecting: count },
    );
  }, []);

  const reportReferralsTotal = useCallback((count: number | null) => {
    setTabTotals((prev) => (prev.referrals === count ? prev : { ...prev, referrals: count }));
  }, []);

  const {
    clients,
    isLoading: clientsLoading,
    error: clientsError,
    refresh: refreshClients,
  } = useClients();

  // Referral websites catalogue — the website filter offers every active
  // site (All websites first, then each by name), not just the brands on
  // the current page.
  const { websites } = useWebsites();

  const writeClientParam = useCallback(
    (id: number | null) => {
      const params = new URLSearchParams(window.location.search);
      if (id === null) params.delete("client");
      else params.set("client", String(id));
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  // Resolved selection: the picked client while it stays connected, else the
  // default client, else the first connected one. An invalid, stale, or
  // unconnected pick (including the mount-time URL value) falls back here —
  // render-time adjustment, the sanctioned reset-on-key-change shape.
  const selectable = clientsLoading ? null : clients.filter((c) => c.has_connection);
  const resolved =
    selectable === null
      ? undefined
      : selectable.some((c) => c.dealer_id === dealerId)
        ? dealerId
        : ((selectable.find((c) => c.is_default) ?? selectable[0])?.dealer_id ?? null);
  if (resolved !== undefined && resolved !== dealerId) {
    setDealerId(resolved);
    setCustomerPage(1);
    setProspectingPage(1);
    setReferralsPage(1);
    setTabTotals((prev) => ({ referrals: prev.referrals }));
  }

  // Keep `?client=` reflecting the resolved selection. External sync only
  // (URL write) — no setState, so no cascading render.
  useEffect(() => {
    if (resolved === undefined) return;
    const params = new URLSearchParams(window.location.search);
    const current = params.get("client");
    const want = resolved === null ? null : String(resolved);
    if (current === want) return;
    writeClientParam(resolved);
  }, [resolved, writeClientParam]);

  // A new settled search or filter starts tabs back on the first page
  // (render-time adjustment, not an effect — the sanctioned reset-on-key-change shape).
  const [lastSearch, setLastSearch] = useState(debouncedSearch);
  if (debouncedSearch !== lastSearch) {
    setLastSearch(debouncedSearch);
    setCustomerPage(1);
    setProspectingPage(1);
    setReferralsPage(1);
    setTabTotals({});
  }
  const [lastContact, setLastContact] = useState(contactFilter);
  if (contactFilter !== lastContact) {
    setLastContact(contactFilter);
    setCustomerPage(1);
    setProspectingPage(1);
    setTabTotals((prev) => ({ referrals: prev.referrals }));
  }
  const [lastReferralStatus, setLastReferralStatus] = useState(referralStatus);
  if (referralStatus !== lastReferralStatus) {
    setLastReferralStatus(referralStatus);
    setReferralsPage(1);
    setTabTotals((prev) => ({ customer: prev.customer, prospecting: prev.prospecting }));
  }
  const [lastReferralWebsite, setLastReferralWebsite] = useState(referralWebsite);
  if (referralWebsite !== lastReferralWebsite) {
    setLastReferralWebsite(referralWebsite);
    setReferralsPage(1);
    setTabTotals((prev) => ({ customer: prev.customer, prospecting: prev.prospecting }));
  }

  function pickClient(id: number) {
    setDealerId(id);
    setCustomerPage(1);
    setProspectingPage(1);
    setReferralsPage(1);
    setTabTotals((prev) => ({ referrals: prev.referrals }));
    writeClientParam(id);
  }

  function changePageSize(size: number) {
    setPageSize(size);
    setCustomerPage(1);
    setProspectingPage(1);
    setReferralsPage(1);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ROWS_STORAGE_KEY, String(size));
    }
  }

  function resetFilters() {
    setSearch("");
    setContactFilter("all");
    setReferralStatus("all");
    setReferralWebsite("all");
    setCustomerPage(1);
    setProspectingPage(1);
    setReferralsPage(1);
  }

  // Refresh remounts the visible panel (its hook refetches on mount) and
  // reloads the client registry. Selection resets — same as the reference.
  function refreshAll() {
    setRefreshNonce((n) => n + 1);
    void refreshClients();
  }

  function openLead(row: SourceRow) {
    if (typeof row.leadId !== "number" || row.leadId <= 0) return;
    router.push(`/customer-activation/telemarketing/telemarketing-pipeline/leads/${row.leadId}`);
  }

  function openFor(row: SourceRow) {
    // Converted accounts never open the create dialog — route to the lead.
    if (typeof row.leadId === "number" && row.leadId > 0) {
      openLead(row);
      return;
    }
    if (dealerId === null) return;
    setPrefill(toPrefill(row, dealerId));
    setDialogOpen(true);
  }

  function openBlank(source: LeadPrefill["source"]) {
    if (dealerId === null) return;
    setPrefill({
      company_name: "",
      source,
      party_kind: "none",
      party_id: null,
      dealer_id: dealerId,
    });
    setDialogOpen(true);
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5">
      {/* Anchored Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Lead Generation</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Browse customer databases, prospecting lists, and referral signups to create pipeline leads.
          </p>
        </div>
        {resolved != null ? (
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="size-8 shrink-0"
              onClick={refreshAll}
              aria-label="Refresh sources"
              title="Refresh"
            >
              <RefreshCw className="size-3.5" aria-hidden />
            </Button>
            {tab === "prospecting" ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs"
                onClick={() => openBlank("prospecting")}
              >
                <Plus className="size-3.5" aria-hidden />
                Add prospect
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {clientsLoading ? (
        <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
          <PanelSkeleton rows={pageSize} />
        </div>
      ) : clientsError && clients.length === 0 ? (
        <Alert variant="destructive" className="flex items-center justify-between gap-3">
          <AlertDescription>{clientsError}</AlertDescription>
          <Button size="sm" variant="outline" onClick={() => void refreshClients()}>
            Retry
          </Button>
        </Alert>
      ) : resolved == null ? (
        <div className="rounded-xl border border-border/60 bg-card shadow-xs">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Users className="size-5" />
              </EmptyMedia>
              <EmptyTitle>No client databases are configured</EmptyTitle>
              <EmptyDescription>
                Connect a client database before browsing customer or prospect records.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <>
          {/* Interactive 3-tile source selector (doubles as tablist + live counts) */}
          <div
            role="tablist"
            aria-label="Lead generation sources"
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            {SOURCE_TABS.map((item) => {
              const isActive = tab === item.key;
              const Icon = item.icon;
              const count = tabTotals[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  id={`lg-tab-${item.key}`}
                  aria-selected={isActive}
                  aria-controls={`lg-panel-${item.key}`}
                  onClick={() => setTab(item.key)}
                  className={cn(
                    "group flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    isActive
                      ? "border-primary/40 bg-primary/[0.03] ring-1 ring-primary/20 shadow-xs"
                      : "border-border/60 bg-card hover:border-border hover:bg-muted/30",
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex size-6 shrink-0 items-center justify-center rounded-md transition-colors",
                          isActive
                            ? "bg-primary/10 text-primary"
                            : "bg-muted text-muted-foreground group-hover:text-foreground",
                        )}
                      >
                        <Icon className="size-3.5" aria-hidden />
                      </span>
                      <span
                        className={cn(
                          "truncate text-xs font-semibold",
                          isActive ? "text-foreground" : "text-muted-foreground group-hover:text-foreground",
                        )}
                      >
                        {item.label}
                      </span>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-xl font-semibold tracking-tight tabular-nums",
                      typeof count === "number"
                        ? isActive
                          ? "text-foreground"
                          : "text-foreground/80"
                        : "text-muted-foreground/40",
                    )}
                  >
                    {typeof count === "number" ? count.toLocaleString() : "—"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Unified table card with integrated toolbar */}
          <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
            <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, code, contact…"
                  aria-label="Search sources"
                  className="h-8 bg-background pr-7 pl-8 text-xs"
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

              {tab !== "referrals" ? (
                <ClientCombobox
                  clients={clients}
                  value={resolved ?? null}
                  onChange={pickClient}
                  isLoading={clientsLoading}
                  error={clientsError}
                  onRetry={() => void refreshClients()}
                />
              ) : null}

              {tab === "referrals" ? (
                <>
                  <WebsiteCombobox
                    websites={websites}
                    value={referralWebsite}
                    onChange={setReferralWebsite}
                  />
                  <Select value={referralStatus} onValueChange={setReferralStatus}>
                    <SelectTrigger
                      className="h-8 w-full bg-background px-2.5 text-xs sm:w-44"
                      aria-label="Filter by account status"
                    >
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      <SelectItem value="all">All statuses</SelectItem>
                      {knownStatuses.map((s) => (
                        <SelectItem key={s} value={s}>
                          {formatAccountStatus(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              ) : (
                <Select
                  value={contactFilter}
                  onValueChange={(value) => setContactFilter(value as typeof contactFilter)}
                >
                  <SelectTrigger
                    className="h-8 w-full bg-background px-2.5 text-xs sm:w-36"
                    aria-label="Filter by contact"
                  >
                    <SelectValue placeholder="Contact" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    <SelectItem value="all">All contacts</SelectItem>
                    <SelectItem value="with">With contact</SelectItem>
                    <SelectItem value="missing">Missing contact</SelectItem>
                  </SelectContent>
                </Select>
              )}

              {hasFilter ? (
                <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1 px-2 text-xs text-muted-foreground"
                    onClick={resetFilters}
                  >
                    <RotateCcw className="size-3" aria-hidden />
                    Reset
                  </Button>
                </div>
              ) : null}
            </div>

            {/* Active tab panel */}
            {tab === "customer" ? (
              <div role="tabpanel" id="lg-panel-customer" aria-labelledby="lg-tab-customer">
                <SourcePanel
                  key={`customer-${resolved}-${refreshNonce}`}
                  kind="customer"
                  dealerId={resolved}
                  search={debouncedSearch}
                  contact={contactFilter}
                  isFiltered={hasFilter}
                  page={customerPage}
                  pageSize={pageSize}
                  onPageChange={setCustomerPage}
                  onPageSizeChange={changePageSize}
                  onCreate={openFor}
                  onOpenLead={openLead}
                  onTotal={reportCustomerTotal}
                />
              </div>
            ) : tab === "prospecting" ? (
              <div role="tabpanel" id="lg-panel-prospecting" aria-labelledby="lg-tab-prospecting">
                <SourcePanel
                  key={`prospecting-${resolved}-${refreshNonce}`}
                  kind="prospecting"
                  dealerId={resolved}
                  search={debouncedSearch}
                  contact={contactFilter}
                  isFiltered={hasFilter}
                  page={prospectingPage}
                  pageSize={pageSize}
                  onPageChange={setProspectingPage}
                  onPageSizeChange={changePageSize}
                  onCreate={openFor}
                  onOpenLead={openLead}
                  onTotal={reportProspectingTotal}
                />
              </div>
            ) : (
              <div role="tabpanel" id="lg-panel-referrals" aria-labelledby="lg-tab-referrals">
                <ReferralPanel
                  key={`referrals-${resolved}-${refreshNonce}`}
                  dealerId={resolved}
                  search={debouncedSearch}
                  status={referralStatus}
                  websiteId={referralWebsite === "all" ? null : Number(referralWebsite)}
                  isFiltered={
                    search.trim() !== "" || referralStatus !== "all" || referralWebsite !== "all"
                  }
                  page={referralsPage}
                  pageSize={pageSize}
                  onPageChange={setReferralsPage}
                  onPageSizeChange={changePageSize}
                  onCreate={openFor}
                  onOpenLead={openLead}
                  onStatuses={reportReferralStatuses}
                  onTotal={reportReferralsTotal}
                />
              </div>
            )}
          </div>
        </>
      )}

      <CreateLeadDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        prefill={prefill}
        onCreated={refreshAll}
      />
    </div>
  );
}
