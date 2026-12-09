"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDebounce } from "use-debounce";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Inbox,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Snowflake,
  Tag,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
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
import { StatusPill } from "./status-pill";
import { stageTone } from "../lib/stage-tone";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePool } from "../hooks/use-pool";
import type { UsePoolParams } from "../hooks/use-pool";
import { useStages } from "../hooks/use-stages";
import { claimLead, getPool } from "../providers/claim-provider";
import { isTerminalStage } from "../types/pipeline.schema";
import type { Stage } from "../types/pipeline.schema";
import type { PoolLead, PoolSort } from "../services/claim-service";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const ALL = "all";
const PAGE_SIZES = [10, 25, 50];
const ROWS_STORAGE_KEY = "tm.pipeline.pool.rows";
const PRODUCTS_URL = "/api/customer-activation/telemarketing/telemarketing-products";
const TAGS_URL = "/api/customer-activation/telemarketing/telemarketing-tags?limit=100";

interface TelemarketingTag {
  tag_id: number;
  tag_code: string;
  tag_name: string;
  color: string | null;
  is_active: number | boolean;
}

function useTags() {
  const [tags, setTags] = useState<TelemarketingTag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    fetch(TAGS_URL, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { success?: boolean; data?: TelemarketingTag[] } | null) => {
        if (cancelled) return;
        const rows = Array.isArray(body?.data) ? body.data : [];
        setTags(
          rows
            .filter((t) => Number(t.is_active) === 1)
            .sort((a, b) => a.tag_name.localeCompare(b.tag_name)),
        );
      })
      .catch(() => {
        if (!cancelled) setTags([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return { tags, isLoading };
}

interface TelemarketingProduct {
  product_id: number;
  product_code: string;
  name: string;
  is_active: number | boolean;
  sort_order: number | null;
  website_id?: number | null;
  website_code?: string | null;
  website_name?: string | null;
}

/** Distinct site key — products without any site field all share one bucket. */
function siteKey(p: TelemarketingProduct): string | number {
  return (p.website_id ?? p.website_code ?? p.website_name ?? "__single__") as string | number;
}

/** `name — website` only when the catalogue spans sites; plain name otherwise. */
function productLabel(p: TelemarketingProduct, multiSite: boolean): string {
  if (!multiSite) return p.name;
  const site = (p.website_name ?? "").trim();
  return site ? `${p.name} — ${site}` : p.name;
}

/**
 * Active products for the filter. Never throws: a missing catalog resolves
 * to an empty list and the filter stays on "All products" without breaking layout.
 */
function useProducts() {
  const [products, setProducts] = useState<TelemarketingProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);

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
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { products, isLoading };
}

type SortKey = "code" | "company" | "claimants";
type SortDir = "asc" | "desc";

/** First click on a column lands on its useful direction: text A→Z, most-claimed first. */
const SORT_INITIAL_DIR: Record<SortKey, SortDir> = {
  code: "asc",
  company: "asc",
  claimants: "desc",
};

/** The URL and the API share one sort vocabulary: `<key>` ascending, `-<key>` descending. */
function parseSort(raw: string | null): { key: SortKey | null; dir: SortDir } {
  if (!raw) return { key: null, dir: "asc" };
  const key = raw.startsWith("-") ? raw.slice(1) : raw;
  if (!(key in SORT_INITIAL_DIR)) return { key: null, dir: "asc" };
  return { key: key as SortKey, dir: raw.startsWith("-") ? "desc" : "asc" };
}

function SortHeaderButton({
  label,
  column,
  sortKey,
  sortDir,
  onToggle,
}: {
  label: string;
  column: SortKey;
  sortKey: SortKey | null;
  sortDir: SortDir;
  onToggle: (column: SortKey) => void;
}) {
  const active = sortKey === column;
  const Icon = active ? (sortDir === "desc" ? ArrowDown : ArrowUp) : ArrowUpDown;
  return (
    <button
      type="button"
      onClick={() => onToggle(column)}
      aria-label={`Sort by ${label}${active ? (sortDir === "desc" ? " (descending)" : " (ascending)") : ""}`}
      className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-semibold uppercase tracking-wider hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {label}
      <Icon className={cn("size-3.5", !active && "opacity-50")} aria-hidden />
    </button>
  );
}

/** Searchable single-select stage filter — Popover + Command combobox matching the Board toolbar. */
function StageCombobox({
  options,
  value,
  onChange,
  disabled,
}: {
  options: Stage[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter(
        (stage) =>
          stage.stage_name.toLowerCase().includes(q) ||
          stage.stage_code.toLowerCase().includes(q),
      )
    : options;
  const selected = options.find((stage) => String(stage.stage_id) === value) ?? null;
  const label = selected ? selected.stage_name : "All stages";
  const showAll = q === "" || "all stages".includes(q);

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
          aria-label="Filter by stage"
          disabled={disabled}
          className="h-8 w-full justify-between px-2.5 text-xs font-normal sm:w-44"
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
      <PopoverContent align="start" className="w-[340px] max-w-[calc(100vw-2rem)] p-0">
        <Command shouldFilter={false} label="Search stages">
          <CommandInput placeholder="Search stages…" value={query} onValueChange={setQuery} />
          <CommandList
            className="max-h-64 overflow-y-auto overscroll-contain"
            onWheel={(e) => e.stopPropagation()}
          >
            <CommandEmpty>No stages found.</CommandEmpty>
            <CommandGroup>
              {showAll ? (
                <CommandItem
                  value="all-stages"
                  keywords={["All stages"]}
                  onSelect={() => {
                    onChange(ALL);
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  <Check
                    className={cn("mr-2 size-4 shrink-0", value === ALL ? "opacity-100" : "opacity-0")}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate" title="All stages">
                    All stages
                  </span>
                </CommandItem>
              ) : null}
              {filtered.map((stage) => {
                const stageValue = String(stage.stage_id);
                const isSelected = stageValue === value;
                return (
                  <CommandItem
                    key={stage.stage_id}
                    value={`${stage.stage_name} ${stageValue}`}
                    keywords={[stage.stage_name, stage.stage_code]}
                    onSelect={() => {
                      onChange(stageValue);
                      setOpen(false);
                      setQuery("");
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

/** Searchable single-select product filter — Popover + Command combobox matching the Board toolbar. */
function ProductCombobox({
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
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const multiSite = new Set(options.map(siteKey)).size > 1;
  const filtered = q
    ? options.filter((product) => {
        const label = productLabel(product, multiSite).toLowerCase();
        return (
          label.includes(q) ||
          product.name.toLowerCase().includes(q) ||
          product.product_code.toLowerCase().includes(q) ||
          (product.website_name ?? "").toLowerCase().includes(q)
        );
      })
    : options;
  const selected = options.find((product) => String(product.product_id) === value) ?? null;
  const label = selected ? productLabel(selected, multiSite) : "All products";
  const showAll = q === "" || "all products".includes(q);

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
          aria-label="Filter by product"
          disabled={disabled}
          className="h-8 w-full justify-between px-2.5 text-xs font-normal sm:w-44"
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
      <PopoverContent align="start" className="w-[340px] max-w-[calc(100vw-2rem)] p-0">
        <Command shouldFilter={false} label="Search products">
          <CommandInput placeholder="Search products…" value={query} onValueChange={setQuery} />
          <CommandList
            className="max-h-64 overflow-y-auto overscroll-contain"
            onWheel={(e) => e.stopPropagation()}
          >
            <CommandEmpty>No products found.</CommandEmpty>
            <CommandGroup>
              {showAll ? (
                <CommandItem
                  value="all-products"
                  keywords={["All products"]}
                  onSelect={() => {
                    onChange(ALL);
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  <Check
                    className={cn("mr-2 size-4 shrink-0", value === ALL ? "opacity-100" : "opacity-0")}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate" title="All products">
                    All products
                  </span>
                </CommandItem>
              ) : null}
              {filtered.map((product) => {
                const productValue = String(product.product_id);
                const isSelected = productValue === value;
                const optionLabel = productLabel(product, multiSite);
                const sub = product.product_code;
                return (
                  <CommandItem
                    key={product.product_id}
                    value={`${optionLabel} ${productValue}`}
                    keywords={[optionLabel, product.name, product.product_code]}
                    onSelect={() => {
                      onChange(productValue);
                      setOpen(false);
                      setQuery("");
                    }}
                  >
                    <Check
                      className={cn("mr-2 size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate" title={optionLabel}>
                        {optionLabel}
                      </span>
                      {sub ? (
                        <span
                          className="block truncate font-mono text-xs text-muted-foreground"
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

/** Open leads — claim one to start working it. "Show closed" adds read-only terminal rows. */
function TagCombobox({
  options,
  value,
  onChange,
  disabled,
}: {
  options: TelemarketingTag[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const showAll = query === "" || "all tags".includes(query);
  const filtered = query
    ? options.filter(
        (tag) =>
          tag.tag_name.toLowerCase().includes(query) ||
          tag.tag_code.toLowerCase().includes(query),
      )
    : options;
  const selected = options.find((tag) => String(tag.tag_id) === value);
  const label = selected?.tag_name ?? "All tags";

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
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Filter by tag"
          disabled={disabled}
          className="h-8 w-full justify-between px-2.5 text-xs font-normal sm:w-40"
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
            {selected?.color ? (
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: selected.color }}
                aria-hidden
              />
            ) : (
              <Tag className="size-3 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <span
              className={cn("min-w-0 flex-1 truncate", !selected && "text-muted-foreground")}
              title={label}
            >
              {label}
            </span>
          </span>
          <ChevronsUpDown className="ml-1 size-3.5 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[260px] max-w-[calc(100vw-2rem)] p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search tags…" value={search} onValueChange={setSearch} />
          <CommandList
            className="max-h-64 overflow-y-auto overscroll-contain"
            onWheel={(e) => e.stopPropagation()}
          >
            <CommandEmpty>No tags found.</CommandEmpty>
            <CommandGroup>
              {showAll ? (
                <CommandItem
                  value={ALL}
                  onSelect={() => {
                    onChange(ALL);
                    setOpen(false);
                    setSearch("");
                  }}
                >
                  <Check
                    className={cn("mr-2 size-4 shrink-0", value === ALL ? "opacity-100" : "opacity-0")}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">All tags</span>
                </CommandItem>
              ) : null}
              {filtered.map((tag) => {
                const isSelected = value === String(tag.tag_id);
                return (
                  <CommandItem
                    key={tag.tag_id}
                    value={`${tag.tag_name} ${tag.tag_code} ${tag.tag_id}`}
                    onSelect={() => {
                      onChange(String(tag.tag_id));
                      setOpen(false);
                      setSearch("");
                    }}
                  >
                    <Check
                      className={cn("mr-2 size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")}
                      aria-hidden
                    />
                    <span
                      className="mr-2 size-2.5 shrink-0 rounded-full border border-border/60"
                      style={{ backgroundColor: tag.color ?? "transparent" }}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate" title={tag.tag_name}>
                        {tag.tag_name}
                      </span>
                      <span
                        className="block truncate font-mono text-[11px] text-muted-foreground"
                        title={tag.tag_code}
                      >
                        {tag.tag_code}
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

export function PoolList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Listing state lives in the URL too, so a filtered pool can be shared,
  // bookmarked and reloaded. The keys match the API's own parameter names.
  const [search, setSearch] = useState(() => searchParams.get("search") ?? "");
  const [debouncedSearch] = useDebounce(search, 300);
  const [stageFilter, setStageFilter] = useState<string>(() => searchParams.get("stageId") ?? ALL);
  const [productFilter, setProductFilter] = useState<string>(() => searchParams.get("productId") ?? ALL);
  const [tagFilter, setTagFilter] = useState<string>(() => searchParams.get("tagId") ?? ALL);
  const [includeClosed, setIncludeClosed] = useState(() => searchParams.get("includeClosed") === "1");
  const [includeCold, setIncludeCold] = useState(() => searchParams.get("includeCold") === "1");
  const [sortKey, setSortKey] = useState<SortKey | null>(() => parseSort(searchParams.get("sort")).key);
  const [sortDir, setSortDir] = useState<SortDir>(() => parseSort(searchParams.get("sort")).dir);
  const [page, setPage] = useState(() => {
    const requested = Number(searchParams.get("page"));
    return Number.isInteger(requested) && requested > 0 ? requested : 1;
  });
  const [pageSize, setPageSize] = useState<number>(() => {
    const requested = Number(searchParams.get("limit"));
    return PAGE_SIZES.includes(requested) ? requested : PAGE_SIZES[0];
  });
  const [pageInput, setPageInput] = useState(() => String(page));

  // Restore persisted rows-per-page preference when the URL does not pin one.
  const hasUrlLimit = searchParams.get("limit") !== null;
  useEffect(() => {
    if (hasUrlLimit) return;
    try {
      const saved = Number(window.localStorage.getItem(ROWS_STORAGE_KEY));
      if (PAGE_SIZES.includes(saved)) setPageSize(saved);
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  }, [hasUrlLimit]);

  useEffect(() => {
    setPageInput(String(page));
  }, [page]);
  const [selected, setSelected] = useState<Map<number, PoolLead>>(new Map());
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkDone, setBulkDone] = useState(0);
  const [bulkTotal, setBulkTotal] = useState(0);
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  const { stages, isLoading: stagesLoading, error: stagesError } = useStages();
  const { products, isLoading: productsLoading } = useProducts();
  const { tags, isLoading: tagsLoading } = useTags();

  const stageOptions = useMemo(
    () => stages.filter((stage) => Number(stage.is_active) === 1 && (includeClosed || !isTerminalStage(stage))),
    [stages, includeClosed],
  );
  const stageById = useMemo(() => new Map(stages.map((stage) => [stage.stage_id, stage])), [stages]);
  const isClosedLead = (lead: PoolLead) => {
    const stage = stageById.get(lead.stage_id);
    return (stage ? isTerminalStage(stage) : false) || lead.pending_verification_id != null;
  };

  const sort: PoolSort | undefined =
    sortKey === null ? undefined : ((sortDir === "desc" ? `-${sortKey}` : sortKey) as PoolSort);

  const { items, meta, isLoading, error, refresh, claim, release } = usePool({
    search: debouncedSearch.trim() || undefined,
    stageId: stageFilter === ALL ? undefined : Number(stageFilter),
    // Forwarded to the pool endpoint once use-pool carries it — until then the
    // URL still mirrors the filter below.
    productId: productFilter === ALL ? undefined : Number(productFilter),
    tagId: tagFilter === ALL ? undefined : Number(tagFilter),
    sort,
    page,
    limit: pageSize,
    includeClosed,
    includeCold,
  } as UsePoolParams);

  const pageCount = Math.max(1, Math.ceil(meta.total / pageSize));
  const from = meta.total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, meta.total);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  // Page-scoped selection never survives a listing change.
  useEffect(() => {
    setSelected(new Map());
  }, [debouncedSearch, stageFilter, productFilter, tagFilter, includeClosed, includeCold, sort, page, pageSize]);

  // Mirror the listing into the address bar. replaceState keeps the back
  // button meaning "leave the page" rather than "undo one keystroke".
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    if (stageFilter !== ALL) params.set("stageId", stageFilter);
    if (productFilter !== ALL) params.set("productId", productFilter);
    if (tagFilter !== ALL) params.set("tagId", tagFilter);
    if (includeClosed) params.set("includeClosed", "1");
    if (includeCold) params.set("includeCold", "1");
    if (sort) params.set("sort", sort);
    if (page > 1) params.set("page", String(page));
    if (pageSize !== PAGE_SIZES[0]) params.set("limit", String(pageSize));
    const query = params.toString();
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
  }, [debouncedSearch, stageFilter, productFilter, tagFilter, includeClosed, includeCold, sort, page, pageSize, pathname]);

  const isActive =
    search.trim() !== "" ||
    stageFilter !== ALL ||
    productFilter !== ALL ||
    tagFilter !== ALL ||
    sortKey !== null ||
    includeClosed ||
    includeCold;
  const isFiltered =
    search.trim() !== "" || stageFilter !== ALL || productFilter !== ALL || tagFilter !== ALL;

  // The header talks about the pool, not the filter, so a no-match search
  // reads "0 of 12 open leads" instead of claiming the pool is empty.
  const [collectionTotal, setCollectionTotal] = useState(0);
  const [totalFailed, setTotalFailed] = useState(false);
  const requestedTotal = useRef(false);
  const rememberTotal = () => {
    if (!isFiltered) setCollectionTotal(meta.total);
  };
  // Never print a count that is not known yet: "—" while the first response
  // (or the deep-link total) is in flight, and a plain count if the extra
  // request fails — a bare "0 open leads" reads as an empty pool.
  const totalUnknown = (isLoading && meta.total === 0) || (isFiltered && collectionTotal === 0 && !totalFailed);
  const noun = meta.total === 1 ? (includeClosed ? "lead" : "open lead") : includeClosed ? "leads" : "open leads";
  const countLabel = error || totalUnknown
    ? "—"
    : isFiltered && collectionTotal > 0
      ? `${meta.total} of ${collectionTotal} ${collectionTotal === 1 ? (includeClosed ? "lead" : "open lead") : includeClosed ? "leads" : "open leads"}`
      : `${meta.total} ${noun}`;

  // A deep link can arrive already filtered, so no unfiltered response was ever
  // seen — ask the API for the pool total once rather than showing a bare "0".
  useEffect(() => {
    if (requestedTotal.current || collectionTotal > 0 || !isFiltered) return;
    requestedTotal.current = true;
    let cancelled = false;
    void getPool({ page: 1, limit: 1, includeClosed: includeClosed || undefined })
      .then((result) => {
        if (!cancelled) setCollectionTotal(result.meta.total);
      })
      .catch(() => {
        requestedTotal.current = false;
        if (!cancelled) setTotalFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [collectionTotal, isFiltered, includeClosed]);

  const selectedCount = selected.size;
  // Closed rows are read-only: never selectable, so bulk claim cannot touch them.
  const claimableItems = items.filter((lead) => !isClosedLead(lead));
  const allSelected = claimableItems.length > 0 && claimableItems.every((lead) => selected.has(lead.lead_id));
  const someSelected = claimableItems.some((lead) => selected.has(lead.lead_id));

  function toggleSort(column: SortKey) {
    if (sortKey !== column) {
      setSortKey(column);
      setSortDir(SORT_INITIAL_DIR[column]);
      return;
    }
    const initial = SORT_INITIAL_DIR[column];
    if (sortDir === initial) {
      setSortDir(initial === "asc" ? "desc" : "asc");
      return;
    }
    setSortKey(null);
    setSortDir("asc");
  }

  function resetControls() {
    setSearch("");
    setStageFilter(ALL);
    setProductFilter(ALL);
    setTagFilter(ALL);
    setIncludeClosed(false);
    setIncludeCold(false);
    setSortKey(null);
    setSortDir("asc");
    setPage(1);
  }

  function toggleOne(leadId: number, lead: PoolLead, checked: boolean) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (checked) next.set(leadId, lead);
      else next.delete(leadId);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelected((prev) => {
      const next = new Map(prev);
      for (const lead of items) {
        // Closed rows stay unselected — there is nothing to claim on them.
        if (checked && isClosedLead(lead)) continue;
        if (checked) next.set(lead.lead_id, lead);
        else next.delete(lead.lead_id);
      }
      return next;
    });
  }

  // Sequential so one failure never aborts the rest; the summary — not the
  // first error — is the outcome. Claiming is idempotent server-side, so rows
  // already held are skipped without a write.
  async function runBulkClaim() {
    const targets = items.filter((lead) => selected.has(lead.lead_id) && !isClosedLead(lead));
    if (targets.length === 0 || bulkRunning) return;
    setBulkRunning(true);
    setBulkDone(0);
    setBulkTotal(targets.length);
    setLastSummary(null);
    let claimed = 0;
    let skipped = 0;
    let failed = 0;
    for (const lead of targets) {
      if (lead.claimed_by_me) {
        skipped += 1;
      } else {
        try {
          await claimLead(lead.lead_id);
          claimed += 1;
        } catch {
          failed += 1;
        }
      }
      setBulkDone((done) => done + 1);
    }
    setBulkRunning(false);
    const summary = `${claimed} claimed · ${skipped} skipped · ${failed} failed`;
    setLastSummary(summary);
    if (failed > 0) toast.error("Bulk claim finished with failures", { description: summary });
    else toast.success("Bulk claim finished", { description: summary });
    setSelected(new Map());
    await refresh();
  }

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
      setPageInput(String(page));
      return;
    }
    const clamped = Math.min(Math.max(1, parsed), pageCount);
    setPage(clamped);
    setPageInput(String(clamped));
  };

  const handleToggle = async (leadId: number, claimed: boolean) => {
    setPendingId(leadId);
    try {
      await (claimed ? release(leadId) : claim(leadId));
    } finally {
      setPendingId(null);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5">
      {/* Anchored Page Header (no KPI cards) */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-xl font-semibold tracking-tight">Lead Pool</h1>
          <p className="text-sm text-muted-foreground">
            Browse leads across pipeline stages and claim records to work on.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            aria-label="Refresh pool"
            title="Refresh pool"
            disabled={isLoading}
            onClick={() => void refresh()}
          >
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} aria-hidden />
          </Button>
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative w-full sm:w-52">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => {
              rememberTotal();
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search leads…"
            aria-label="Search by company, code, contact name or mobile"
            className="h-8 pr-7 pl-8 text-xs"
          />
          {search !== "" ? (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setPage(1);
              }}
              aria-label="Clear search"
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
        <StageCombobox
          options={stageOptions}
          value={stageFilter}
          onChange={(selectedValue) => {
            rememberTotal();
            setStageFilter(selectedValue);
            setPage(1);
          }}
          disabled={stagesLoading}
        />
        <ProductCombobox
          options={products}
          value={productFilter}
          onChange={(selectedValue) => {
            rememberTotal();
            setProductFilter(selectedValue);
            setPage(1);
          }}
          disabled={productsLoading}
        />
        <TagCombobox
          options={tags}
          value={tagFilter}
          onChange={(selectedValue) => {
            rememberTotal();
            setTagFilter(selectedValue);
            setPage(1);
          }}
          disabled={tagsLoading}
        />
        <div className="flex w-full flex-wrap items-center gap-1.5 sm:ml-auto sm:w-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={includeCold}
            title="Show or hide leads with no movement for more than 3 months"
            onClick={() => {
              rememberTotal();
              setIncludeCold((prev) => !prev);
              setPage(1);
            }}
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
            aria-pressed={includeClosed}
            title="Show or hide closed leads"
            onClick={() => {
              rememberTotal();
              setIncludeClosed((prev) => !prev);
              setPage(1);
            }}
            className={cn(
              "h-8 gap-1.5 px-2.5 text-xs font-normal",
              includeClosed
                ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                : "text-muted-foreground",
            )}
          >
            <Archive className="size-3.5" aria-hidden />
            Closed
          </Button>
          {isActive ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetControls}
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
            {countLabel}
          </span>
        </div>
      </div>

      <div className="grid min-w-0 gap-3">

          {stagesError ? (
            <p className="text-sm text-destructive" role="alert">
              {stagesError}
            </p>
          ) : null}

          {error ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-border/60 bg-card p-10 text-center shadow-xs">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" size="sm" className="h-8 gap-1.5 px-3 text-xs" onClick={() => void refresh()}>
                <RefreshCw className="size-3.5" aria-hidden />
                Retry
              </Button>
            </div>
          ) : isLoading && items.length === 0 ? (
            <div
              className="grid gap-2 rounded-xl border border-border/60 bg-card p-4 shadow-xs"
              aria-label="Loading lead pool"
              aria-busy="true"
            >
              {Array.from({ length: Math.min(pageSize, 10) }).map((_, index) => (
                <Skeleton key={index} className="h-9 w-full" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-border/60 bg-card p-6 shadow-xs">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Inbox />
                  </EmptyMedia>
                  <EmptyTitle>
                    {isActive ? "No leads match this filter" : "No leads are waiting to be claimed"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {isActive
                      ? "No lead matches these filters. Clear the search or widen the stage or product filter."
                      : includeClosed
                        ? "Leads appear here as soon as they reach an active stage."
                        : "Open leads appear here as soon as they reach a non-terminal stage."}
                  </EmptyDescription>
                </EmptyHeader>
                {isActive ? (
                  <EmptyContent>
                    <Button type="button" variant="outline" size="sm" className="h-8 px-3 text-xs" onClick={resetControls}>
                      Reset
                    </Button>
                  </EmptyContent>
                ) : null}
              </Empty>
            </div>
          ) : (
            <>
              {selectedCount > 0 ? (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2"
                  aria-live="polite"
                >
                  <p className="text-xs font-medium text-foreground tabular-nums">
                    {selectedCount} selected
                    {bulkRunning ? ` · claiming ${bulkDone} of ${bulkTotal}…` : ""}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2.5 text-xs"
                      onClick={() => setSelected(new Map())}
                      disabled={bulkRunning}
                    >
                      Clear
                    </Button>
                    <Button
                      size="sm"
                      className="h-8 px-3 text-xs"
                      onClick={() => void runBulkClaim()}
                      disabled={bulkRunning}
                      aria-label={`Claim ${selectedCount} selected lead${selectedCount === 1 ? "" : "s"}`}
                    >
                      {bulkRunning ? `Claiming ${bulkDone} of ${bulkTotal}…` : `Claim ${selectedCount} selected`}
                    </Button>
                  </div>
                </div>
              ) : null}
              {lastSummary ? (
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  Last bulk run: {lastSummary}
                </p>
              ) : null}

              <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
                {/* Mobile list below sm — avoids cramped horizontal table scrolling */}
                <ul className="divide-y divide-border sm:hidden">
                  {items.map((lead) => {
                    const stage = stageById.get(lead.stage_id);
                    const closed = stage ? isTerminalStage(stage) : false;
                    const underVerification = lead.pending_verification_id != null;
                    const locked = closed || underVerification;
                    const pending = pendingId === lead.lead_id;
                    const checked = selected.has(lead.lead_id);
                    const leadHref = `/customer-activation/telemarketing/telemarketing-pipeline/leads/${lead.lead_id}`;
                    return (
                      <li
                        key={lead.lead_id}
                        className="relative grid gap-1.5 p-3.5 transition-colors hover:bg-muted/30"
                      >
                        <Link
                          href={leadHref}
                          aria-label={`Open lead ${lead.lead_code} ${lead.company_name}`}
                          className="absolute inset-0 z-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                        />
                        <div className="flex items-start gap-2.5">
                          <span className="relative z-10" data-no-row-click>
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(value) => toggleOne(lead.lead_id, lead, value === true)}
                              aria-label={`Select ${lead.company_name}`}
                              disabled={locked}
                              className="mt-1 focus-visible:ring-ring"
                            />
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="block text-sm font-medium break-words">
                              {lead.company_name}
                            </span>
                            <p className="font-mono text-xs text-muted-foreground break-words tabular-nums">
                              {lead.lead_code}
                            </p>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground break-words">
                          {lead.contact_name || "—"} · {lead.mobile || lead.email || "—"}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill tone={stage ? stageTone(stage) : "neutral"}>
                            {stage?.stage_name ?? "Unknown stage"}
                          </StatusPill>
                          {lead.is_cold ? (
                            <StatusPill tone="info" title="No movement for more than 3 months">
                              Cold (3m+)
                            </StatusPill>
                          ) : null}
                          <StatusPill tone="neutral" className="rounded-full tabular-nums">
                            {lead.claimant_count}
                          </StatusPill>
                          {lead.claimed_by_me ? <StatusPill tone="info">you</StatusPill> : null}
                        </div>
                        <div className="mt-1 flex justify-end">
                          {closed ? (
                            <span className="text-xs text-muted-foreground">Closed</span>
                          ) : underVerification ? (
                            <StatusPill
                              tone="warning"
                              title={
                                lead.pending_target_stage_name
                                  ? `Under verification for ${lead.pending_target_stage_name}`
                                  : "Under verification"
                              }
                            >
                              Under verification
                            </StatusPill>
                          ) : (
                            <Button
                              variant={lead.claimed_by_me ? "outline" : "default"}
                              size="sm"
                              data-no-row-click
                              className="relative z-10 min-h-11 w-full gap-1.5 text-xs focus-visible:ring-ring"
                              disabled={pending || isLoading || bulkRunning}
                              onClick={() => void handleToggle(lead.lead_id, lead.claimed_by_me)}
                            >
                              {pending ? (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                              ) : lead.claimed_by_me ? (
                                <UserMinus className="size-3.5" aria-hidden />
                              ) : (
                                <UserPlus className="size-3.5" aria-hidden />
                              )}
                              {lead.claimed_by_me ? "Release" : "Claim"}
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[720px] caption-bottom text-sm [&_th:first-child]:pl-4 [&_td:first-child]:pl-4 [&_th:last-child]:pr-4 [&_td:last-child]:pr-4">
                    <TableHeader className="bg-muted/35">
                      <TableRow>
                        <TableHead className="w-10 py-2.5">
                          <Checkbox
                            checked={allSelected ? true : someSelected ? "indeterminate" : false}
                            onCheckedChange={(value) => toggleAll(value === true || value === "indeterminate")}
                            aria-label="Select all rows on this page"
                            className="focus-visible:ring-ring"
                          />
                        </TableHead>
                        <TableHead
                          className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                          aria-sort={
                            sortKey === "code" ? (sortDir === "desc" ? "descending" : "ascending") : "none"
                          }
                        >
                          <SortHeaderButton
                            label="Code"
                            column="code"
                            sortKey={sortKey}
                            sortDir={sortDir}
                            onToggle={toggleSort}
                          />
                        </TableHead>
                        <TableHead
                          className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                          aria-sort={
                            sortKey === "company"
                              ? sortDir === "desc"
                                ? "descending"
                                : "ascending"
                              : "none"
                          }
                        >
                          <SortHeaderButton
                            label="Company"
                            column="company"
                            sortKey={sortKey}
                            sortDir={sortDir}
                            onToggle={toggleSort}
                          />
                        </TableHead>
                        <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Contact
                        </TableHead>
                        <TableHead className="py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Stage
                        </TableHead>
                        <TableHead
                          aria-sort={
                            sortKey === "claimants"
                              ? sortDir === "desc"
                                ? "descending"
                                : "ascending"
                              : "none"
                          }
                          className="py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground tabular-nums"
                        >
                          <span className="ml-auto inline-flex justify-end">
                            <SortHeaderButton
                              label="Claimants"
                              column="claimants"
                              sortKey={sortKey}
                              sortDir={sortDir}
                              onToggle={toggleSort}
                            />
                          </span>
                        </TableHead>
                        <TableHead className="py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Action
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((lead) => {
                        const stage = stageById.get(lead.stage_id);
                        const closed = stage ? isTerminalStage(stage) : false;
                        const pending = pendingId === lead.lead_id;
                        const checked = selected.has(lead.lead_id);
                        const leadHref = `/customer-activation/telemarketing/telemarketing-pipeline/leads/${lead.lead_id}`;
                        return (
                          <TableRow
                            key={lead.lead_id}
                            data-state={checked ? "selected" : undefined}
                            className="cursor-pointer transition-colors hover:bg-muted/30"
                            onClick={(event) => {
                              if (
                                (event.target as HTMLElement).closest(
                                  "a,button,input,select,textarea,[role='menuitem'],[role='menu'],[role='dialog'],[data-no-row-click]",
                                )
                              )
                                return;
                              router.push(leadHref);
                            }}
                          >
                            <TableCell className="py-2.5" data-no-row-click>
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(value) => toggleOne(lead.lead_id, lead, value === true)}
                                aria-label={`Select ${lead.company_name}`}
                                disabled={closed || lead.pending_verification_id != null}
                                className="focus-visible:ring-ring"
                              />
                            </TableCell>
                            <TableCell
                              className="max-w-36 truncate py-2.5 font-mono text-xs tabular-nums"
                              title={lead.lead_code}
                            >
                              {lead.lead_code}
                            </TableCell>
                            <TableCell className="max-w-56 py-2.5">
                              <Link
                                href={leadHref}
                                className="block truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                title={lead.company_name}
                              >
                                {lead.company_name}
                              </Link>
                              {lead.tags && lead.tags.length > 0 ? (
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  {lead.tags.slice(0, 2).map((tag) => (
                                    <span
                                      key={tag.tag_id}
                                      className="inline-flex max-w-24 items-center gap-1 rounded border border-border/50 bg-muted/40 px-1.5 py-0 text-[10px] font-medium text-foreground/85"
                                      style={
                                        tag.color
                                          ? {
                                              backgroundColor: `${tag.color}18`,
                                              borderColor: `${tag.color}38`,
                                            }
                                          : undefined
                                      }
                                      title={tag.tag_name}
                                    >
                                      {tag.color ? (
                                        <span
                                          className="size-1.5 shrink-0 rounded-full"
                                          style={{ backgroundColor: tag.color }}
                                          aria-hidden
                                        />
                                      ) : null}
                                      <span className="truncate">{tag.tag_name}</span>
                                    </span>
                                  ))}
                                  {lead.tags.length > 2 ? (
                                    <span className="text-[10px] tabular-nums text-muted-foreground">
                                      +{lead.tags.length - 2}
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                            </TableCell>
                            <TableCell className="max-w-48 py-2.5">
                              <span className="block truncate" title={lead.contact_name ?? undefined}>
                                {lead.contact_name || "—"}
                              </span>
                              <span
                                className="block truncate text-xs text-muted-foreground"
                                title={lead.mobile ?? lead.email ?? undefined}
                              >
                                {lead.mobile || lead.email || "—"}
                              </span>
                            </TableCell>
                            <TableCell className="max-w-40 py-2.5">
                              <div className="flex min-w-0 flex-wrap items-center gap-1">
                                <StatusPill
                                  tone={stage ? stageTone(stage) : "neutral"}
                                  className="max-w-full truncate"
                                  title={stage?.stage_name ?? "Unknown stage"}
                                >
                                  {stage?.stage_name ?? "Unknown stage"}
                                </StatusPill>
                                {lead.is_cold ? (
                                  <StatusPill
                                    tone="info"
                                    title="No movement for more than 3 months"
                                  >
                                    Cold (3m+)
                                  </StatusPill>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="py-2.5 text-right tabular-nums">
                              <StatusPill tone="neutral" className="rounded-full tabular-nums">
                                {lead.claimant_count}
                              </StatusPill>
                              {lead.claimed_by_me ? (
                                <StatusPill tone="info" className="ml-1.5">
                                  you
                                </StatusPill>
                              ) : null}
                            </TableCell>
                            <TableCell className="py-2.5 text-right" data-no-row-click>
                              {closed ? (
                                <span className="text-xs text-muted-foreground">Closed</span>
                              ) : lead.pending_verification_id != null ? (
                                <StatusPill
                                  tone="warning"
                                  title={
                                    lead.pending_target_stage_name
                                      ? `Under verification for ${lead.pending_target_stage_name}`
                                      : "Under verification"
                                  }
                                >
                                  Under verification
                                </StatusPill>
                              ) : (
                                <Button
                                  variant={lead.claimed_by_me ? "outline" : "default"}
                                  size="sm"
                                  data-no-row-click
                                  className="h-8 gap-1.5 px-2.5 text-xs focus-visible:ring-ring"
                                  disabled={pending || isLoading || bulkRunning}
                                  onClick={() => void handleToggle(lead.lead_id, lead.claimed_by_me)}
                                >
                                  {pending ? (
                                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                                  ) : lead.claimed_by_me ? (
                                    <UserMinus className="size-3.5" aria-hidden />
                                  ) : (
                                    <UserPlus className="size-3.5" aria-hidden />
                                  )}
                                  {lead.claimed_by_me ? "Release" : "Claim"}
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </table>
                </div>

                {/* Standard pagination footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
                  <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
                    Showing {from}–{to} of {meta.total}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <label htmlFor="pool-page-size" className="text-xs whitespace-nowrap text-muted-foreground">
                        Rows per page
                      </label>
                      <Select
                        value={String(pageSize)}
                        onValueChange={handlePageSizeChange}
                        disabled={isLoading || bulkRunning}
                      >
                        <SelectTrigger
                          id="pool-page-size"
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
                        disabled={page <= 1 || isLoading || bulkRunning}
                        onClick={() => setPage((current) => Math.max(1, current - 1))}
                      >
                        <ChevronLeft className="size-3.5" aria-hidden />
                      </Button>
                      <Input
                        aria-label="Page number"
                        inputMode="numeric"
                        value={pageInput}
                        disabled={pageCount <= 1 || isLoading || bulkRunning}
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
                        of {pageCount}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8"
                        aria-label="Next page"
                        disabled={page >= pageCount || isLoading || bulkRunning}
                        onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                      >
                        <ChevronRight className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
      </div>
    </div>
  );
}
