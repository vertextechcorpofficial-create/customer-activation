"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronsUpDown,
  Copy,
  Loader2,
  Mail,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  ShieldCheck,
  Tag,
  TriangleAlert,
  X,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { ProspectCreateSchema } from "../types/prospect.schema";
import { useProspectCreate } from "../hooks/use-prospect-create";
import { cn } from "@/lib/utils";
import type { CreatedProspectRecord, DuplicateMatch } from "../providers/prospect-provider";

const PRODUCTS_URL = "/api/customer-activation/telemarketing/telemarketing-products";
const TAGS_URL = "/api/customer-activation/telemarketing/telemarketing-tags?limit=100";
const NEED_MAX_LENGTH = 1000;

const INDUSTRY_SUGGESTIONS = [
  "Retail",
  "Wholesale & Distribution",
  "Food & Beverage",
  "Construction",
  "Manufacturing",
  "Healthcare",
  "Hospitality",
  "Logistics",
  "Real Estate",
  "Services",
] as const;

const DUPLICATE_TABLE_LABELS: Record<string, string> = {
  telemarketing_prospect: "Prospects",
  telemarketing_lead: "Telemarketing Pipeline",
  customer: "Customer Directory",
  company_list: "Company Directory",
  dealer_list: "Dealer Directory",
};

function humanizeDuplicateTable(table: string): string {
  return DUPLICATE_TABLE_LABELS[table] ?? table.replace(/_/g, " ");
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

/** Secondary context line inside the combobox option. */
function productSublabel(p: TelemarketingProduct, multiSite: boolean): string {
  const parts: string[] = [];
  if (p.product_code.trim()) parts.push(p.product_code.trim());
  if (multiSite && p.website_name?.trim()) parts.push(p.website_name.trim());
  return parts.join(" · ");
}

/**
 * Active products for the single-select. Never throws: a missing catalog
 * resolves to an empty list so the form keeps its layout and the field
 * validates as "select a product" instead of breaking.
 */
function useProducts() {
  const [products, setProducts] = useState<TelemarketingProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetch(PRODUCTS_URL, { cache: "no-store" });
        const body = (await res.json().catch(() => null)) as {
          success: boolean;
          data?: TelemarketingProduct[];
          message?: string;
        } | null;
        if (!res.ok || !body?.success) {
          throw new Error(body?.message ?? "Could not load products");
        }
        if (!cancelled) setProducts((body.data ?? []).filter((p) => Number(p.is_active) === 1));
      } catch (e) {
        if (!cancelled) {
          setProducts([]);
          setError(e instanceof Error ? e.message : "Could not load products");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  return { products, isLoading, error, retry: () => setNonce((n) => n + 1) };
}

/** Required single-select over the product catalog — Popover + Command, one product per prospect. */
function ProductCombobox({
  controlId,
  products,
  isLoading,
  error,
  retry,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  controlId: string;
  products: TelemarketingProduct[];
  isLoading: boolean;
  error: string | null;
  retry: () => void;
  value: number | null;
  onChange: (id: number) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const multiSite = new Set(products.map(siteKey)).size > 1;
  const filtered = q
    ? products.filter((p) => {
        const label = productLabel(p, multiSite).toLowerCase();
        return (
          label.includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.product_code.toLowerCase().includes(q) ||
          (p.website_name ?? "").toLowerCase().includes(q)
        );
      })
    : products;
  const selected = products.find((p) => p.product_id === value) ?? null;
  const label = selected
    ? productLabel(selected, multiSite)
    : isLoading
      ? "Loading products…"
      : "Select a product";

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={controlId}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label="Product"
            aria-invalid={invalid}
            aria-describedby={describedBy}
            disabled={disabled}
            className={cn(
              "h-9 w-full justify-between px-3 text-sm font-normal",
              invalid && "border-destructive focus-visible:ring-destructive/30",
            )}
          >
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <Package className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span
                className={cn("min-w-0 flex-1 truncate text-left", !selected && "text-muted-foreground")}
                title={label}
              >
                {label}
              </span>
            </span>
            <ChevronsUpDown className="ml-1.5 size-3.5 shrink-0 opacity-50" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) min-w-[260px] p-0"
        >
          <Command shouldFilter={false} label="Search products">
            <CommandInput placeholder="Search products…" value={query} onValueChange={setQuery} />
            <CommandList
              className="max-h-64 overflow-y-auto overscroll-contain"
              onWheel={(e) => e.stopPropagation()}
            >
              <CommandEmpty>
                {isLoading
                  ? "Loading products…"
                  : error
                    ? "Could not load products."
                    : "No products found."}
              </CommandEmpty>
              <CommandGroup>
                {filtered.map((p) => {
                  const optionLabel = productLabel(p, multiSite);
                  const sub = productSublabel(p, multiSite);
                  return (
                    <CommandItem
                      key={p.product_id}
                      value={`${optionLabel} ${p.product_code} ${p.product_id}`}
                      keywords={[optionLabel, p.name, p.product_code]}
                      onSelect={() => {
                        onChange(p.product_id);
                        setOpen(false);
                        setQuery("");
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 size-4 shrink-0",
                          p.product_id === value ? "opacity-100" : "opacity-0",
                        )}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate" title={p.name}>
                          {p.name}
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
      {error && !isLoading ? (
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{error}</span>
          <button
            type="button"
            onClick={retry}
            className="rounded-sm underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Retry
          </button>
        </p>
      ) : null}
    </>
  );
}

interface TelemarketingTagOption {
  tag_id: number;
  tag_code: string;
  tag_name: string;
  color: string | null;
  is_active: number | boolean;
}

function TagMultiCombobox({
  controlId,
  value,
  onChange,
  disabled,
}: {
  controlId: string;
  value: number[];
  onChange: (ids: number[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState<TelemarketingTagOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function loadTags() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(TAGS_URL, { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as {
        success: boolean;
        data?: TelemarketingTagOption[];
        message?: string;
      } | null;
      if (!res.ok || !body?.success) throw new Error(body?.message ?? "Could not load tags");
      setTags((body.data ?? []).filter((t) => Number(t.is_active) === 1));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load tags");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next && tags === null) void loadTags();
  };

  const selected = (tags ?? []).filter((t) => value.includes(t.tag_id));
  const toggle = (id: number) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  const triggerLabel =
    value.length > 0 ? `${value.length} tag${value.length === 1 ? "" : "s"} selected` : "Select tags";

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button
            id={controlId}
            type="button"
            variant="outline"
            role="combobox"
            aria-label="Tags"
            aria-expanded={open}
            disabled={disabled}
            className="h-9 w-full justify-between px-3 text-sm font-normal"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <Tag className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-left",
                  value.length === 0 && "text-muted-foreground",
                )}
                title={triggerLabel}
              >
                {triggerLabel}
              </span>
            </span>
            <ChevronsUpDown className="ml-1.5 size-3.5 shrink-0 opacity-50" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) min-w-[260px] p-0"
        >
          <Command label="Search tags">
            <CommandInput placeholder="Search tags…" />
            <CommandList
              className="max-h-64 overflow-y-auto overscroll-contain"
              onWheel={(e) => e.stopPropagation()}
            >
              <CommandEmpty>
                {loading ? (
                  "Loading tags…"
                ) : error ? (
                  <span className="grid justify-items-center gap-2 py-2">
                    <span>{error}</span>
                    <Button type="button" size="sm" variant="outline" onClick={() => void loadTags()}>
                      Retry
                    </Button>
                  </span>
                ) : (
                  "No tags found."
                )}
              </CommandEmpty>
              <CommandGroup>
                {(tags ?? []).map((tag) => {
                  const isSelected = value.includes(tag.tag_id);
                  return (
                    <CommandItem
                      key={tag.tag_id}
                      value={`${tag.tag_name} ${tag.tag_code}`}
                      onSelect={() => toggle(tag.tag_id)}
                    >
                      <Check
                        className={cn("mr-2 size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")}
                        aria-hidden
                      />
                      {tag.color ? (
                        <span
                          className="mr-2 size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: tag.color }}
                          aria-hidden
                        />
                      ) : null}
                      <span className="truncate">{tag.tag_name}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((tag) => (
            <span
              key={tag.tag_id}
              className="inline-flex items-center gap-1 rounded-full border border-transparent bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
              style={
                tag.color
                  ? {
                      backgroundColor: `${tag.color}1f`,
                      borderColor: `${tag.color}38`,
                    }
                  : undefined
              }
            >
              {tag.color ? (
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: tag.color }}
                  aria-hidden
                />
              ) : null}
              <span>{tag.tag_name}</span>
              <button
                type="button"
                onClick={() => toggle(tag.tag_id)}
                disabled={disabled}
                aria-label={`Remove ${tag.tag_name}`}
                className="ml-0.5 rounded-full p-0.5 text-muted-foreground hover:bg-background/60 hover:text-foreground"
              >
                <X className="size-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const BLANK = {
  companyName: "",
  contactName: "",
  contactPosition: "",
  mobile: "",
  email: "",
  address: "",
  industry: "",
  need: "",
};

const FIELD_KEY_MAP: Record<keyof typeof BLANK, string> = {
  companyName: "company_name",
  contactName: "contact_name",
  contactPosition: "contact_position",
  mobile: "mobile",
  email: "email",
  address: "address",
  industry: "industry",
  need: "need",
};

interface SavedConfirmation {
  prospect: CreatedProspectRecord;
  productName: string | null;
  tagCount: number;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="flex items-start gap-1 text-xs text-destructive" role="alert">
      <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
      {message}
    </p>
  );
}

function ReadinessChip({ done, label }: { done: boolean; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
        done
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "border-border/70 bg-muted/40 text-muted-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full transition-colors",
          done ? "bg-emerald-500" : "bg-muted-foreground/40",
        )}
      />
      {label}
    </span>
  );
}

/** Manual entry of a prospect that never existed as a lead — not conversion. */
export function NewCustomerForm({ onCreated }: { onCreated?: () => void }) {
  const companyInputRef = useRef<HTMLInputElement>(null);
  const { products, isLoading: productsLoading, error: productsError, retry: retryProducts } =
    useProducts();
  const [form, setForm] = useState(BLANK);
  const [productId, setProductId] = useState<number | null>(null);
  const [tagIds, setTagIds] = useState<number[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [duplicate, setDuplicate] = useState<DuplicateMatch | null>(null);
  const [savedBanner, setSavedBanner] = useState<SavedConfirmation | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const { create, isSubmitting } = useProspectCreate();

  const hasCompany = form.companyName.trim().length > 0;
  const hasContact = form.mobile.trim().length > 0 || form.email.trim().length > 0;
  const hasProduct = productId !== null;

  const isDirty =
    productId !== null ||
    tagIds.length > 0 ||
    Object.values(form).some((value) => value.trim().length > 0);
  const canSubmit = hasCompany && hasContact && hasProduct && !isSubmitting;

  function clearErrorsFor(keys: string[]) {
    setFieldErrors((prev) => {
      if (!keys.some((k) => Boolean(prev[k]))) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
  }

  const set = (key: keyof typeof BLANK) => (value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    const schemaKey = FIELD_KEY_MAP[key];
    if (key === "mobile" || key === "email") {
      clearErrorsFor(["mobile", "email"]);
      setDuplicate(null);
    } else {
      clearErrorsFor([schemaKey]);
    }
  };

  function reset() {
    setForm(BLANK);
    setProductId(null);
    setTagIds([]);
    setFieldErrors({});
    setDuplicate(null);
  }

  async function submitForm() {
    if (isSubmitting) return;
    setDuplicate(null);
    const parsed = ProspectCreateSchema.safeParse({
      company_name: form.companyName.trim(),
      contact_name: form.contactName.trim() || null,
      contact_position: form.contactPosition.trim() || null,
      mobile: form.mobile.trim() || null,
      email: form.email.trim() || null,
      address: form.address.trim() || null,
      industry: form.industry.trim() || null,
      product_id: productId,
      tag_ids: tagIds.length > 0 ? tagIds : undefined,
      need: form.need.trim() || null,
    });
    const productErrors = productId === null ? ["Select a product"] : [];
    if (!parsed.success) {
      setFieldErrors({
        ...(parsed.error.flatten().fieldErrors as Record<string, string[]>),
        ...(productErrors.length ? { product_id: productErrors } : {}),
      });
      return;
    }
    if (productErrors.length) {
      setFieldErrors({ product_id: productErrors });
      return;
    }
    setFieldErrors({});
    const selectedProduct = products.find((p) => p.product_id === productId) ?? null;
    const savedTagCount = tagIds.length;
    const outcome = await create(parsed.data);
    if (!outcome) return;
    if (outcome.duplicate) {
      setDuplicate(outcome.matched);
      return;
    }
    setSavedBanner({
      prospect: outcome.prospect,
      productName: selectedProduct?.name ?? null,
      tagCount: savedTagCount,
    });
    setCopiedCode(false);
    reset();
    onCreated?.();
    companyInputRef.current?.focus();
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    void submitForm();
  }

  async function copySavedCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard unavailable.
    }
  }

  const error = (field: string) => fieldErrors[field]?.[0];

  return (
    <div className="flex flex-col gap-5">
      {/* Anchored Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-xl font-semibold tracking-tight">New customer</h1>
          <p className="text-sm text-muted-foreground">
            Create a new prospect and add it directly to the Telemarketing Pipeline as New.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Required fields status">
          <ReadinessChip done={hasCompany} label="Company" />
          <ReadinessChip done={hasContact} label="Contact" />
          <ReadinessChip done={hasProduct} label="Product" />
        </div>
      </div>

      {/* Just-saved confirmation strip (dismissible; not a Recent Prospects table) */}
      {savedBanner ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3 text-sm"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-foreground">
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  {savedBanner.prospect.lead_code ?? savedBanner.prospect.prospect_code}
                </span>
                <span className="truncate font-semibold">{savedBanner.prospect.company_name}</span>
                {savedBanner.productName ? (
                  <span className="text-xs text-muted-foreground">· {savedBanner.productName}</span>
                ) : null}
                {savedBanner.tagCount > 0 ? (
                  <span className="text-xs text-muted-foreground">
                    · {savedBanner.tagCount} {savedBanner.tagCount === 1 ? "tag" : "tags"}
                  </span>
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground">
                {savedBanner.prospect.lead_id
                  ? "Added to Pipeline as New. Ready for the next entry."
                  : "Prospect saved as New. Ready for the next entry."}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {savedBanner.prospect.lead_id ? (
              <Button asChild size="sm" className="h-7 gap-1 px-2.5 text-xs">
                <Link
                  href={`/customer-activation/telemarketing/telemarketing-pipeline/leads/${savedBanner.prospect.lead_id}`}
                >
                  Open in Pipeline
                  <ArrowUpRight className="size-3" aria-hidden />
                </Link>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 bg-background/80 px-2.5 text-xs"
              onClick={() =>
                void copySavedCode(
                  savedBanner.prospect.lead_code ?? savedBanner.prospect.prospect_code,
                )
              }
            >
              {copiedCode ? (
                <Check className="size-3 text-emerald-600" aria-hidden />
              ) : (
                <Copy className="size-3" aria-hidden />
              )}
              {copiedCode ? "Copied" : "Copy code"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-foreground"
              aria-label="Dismiss confirmation"
              onClick={() => setSavedBanner(null)}
            >
              <X className="size-3.5" aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}

      {/* Duplicate match alert */}
      {duplicate ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden />
          <AlertTitle>Possible duplicate — nothing was saved</AlertTitle>
          <AlertDescription>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <span>
                Matches{" "}
                <strong className="font-semibold">
                  {duplicate.label || "an existing record"}
                </strong>
                {duplicate.table ? ` in ${humanizeDuplicateTable(duplicate.table)}` : ""}. Check
                the mobile, email, or product before saving again.
              </span>
              <div className="flex items-center gap-1.5">
                {duplicate.table === "telemarketing_lead" && duplicate.id > 0 ? (
                  <Button asChild variant="outline" size="sm" className="h-7 gap-1 px-2.5 text-xs">
                    <Link
                      href={`/customer-activation/telemarketing/telemarketing-pipeline/leads/${duplicate.id}`}
                    >
                      Open lead
                      <ArrowUpRight className="size-3" aria-hidden />
                    </Link>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setDuplicate(null)}
                >
                  <X className="size-3.5" aria-hidden />
                  Dismiss
                </Button>
              </div>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs"
      >
        <div className="divide-y divide-border/50">
          {/* Section 1: Account & Contact */}
          <section className="space-y-4 p-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Account &amp; Contact
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="grid gap-1.5">
                <Label htmlFor="nc-company">
                  Company name{" "}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </Label>
                <div className="relative">
                  <Building2
                    className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    ref={companyInputRef}
                    id="nc-company"
                    value={form.companyName}
                    onChange={(e) => set("companyName")(e.target.value)}
                    placeholder="Acme Trading Corp."
                    maxLength={191}
                    aria-required="true"
                    aria-invalid={Boolean(error("company_name"))}
                    disabled={isSubmitting}
                    className="pl-8"
                  />
                </div>
                <FieldError message={error("company_name")} />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="nc-industry">Industry</Label>
                <Input
                  id="nc-industry"
                  list="nc-industry-options"
                  value={form.industry}
                  onChange={(e) => set("industry")(e.target.value)}
                  placeholder="Retail, Distribution, Food…"
                  maxLength={128}
                  disabled={isSubmitting}
                />
                <datalist id="nc-industry-options">
                  {INDUSTRY_SUGGESTIONS.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
                <FieldError message={error("industry")} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="nc-contact">Contact person</Label>
                <Input
                  id="nc-contact"
                  value={form.contactName}
                  onChange={(e) => set("contactName")(e.target.value)}
                  placeholder="Jane Dela Cruz"
                  maxLength={191}
                  disabled={isSubmitting}
                />
                <FieldError message={error("contact_name")} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="nc-position">Role / Position</Label>
                <Input
                  id="nc-position"
                  value={form.contactPosition}
                  onChange={(e) => set("contactPosition")(e.target.value)}
                  placeholder="Purchasing Manager"
                  maxLength={128}
                  disabled={isSubmitting}
                />
                <FieldError message={error("contact_position")} />
              </div>
            </div>
          </section>

          {/* Section 2: Reach & Location */}
          <section className="space-y-4 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Contact Channels &amp; Location
              </h2>
              <p
                id="nc-contact-channel-requirement"
                className={cn(
                  "text-xs transition-colors",
                  hasContact
                    ? "font-medium text-emerald-600 dark:text-emerald-400"
                    : "text-muted-foreground",
                )}
              >
                {hasContact ? (
                  "Contact channel provided"
                ) : (
                  <>
                    Mobile or email required{" "}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="nc-mobile">Mobile</Label>
                <div className="relative">
                  <Phone
                    className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    id="nc-mobile"
                    value={form.mobile}
                    onChange={(e) => set("mobile")(e.target.value)}
                    placeholder="0917 123 4567"
                    maxLength={32}
                    inputMode="tel"
                    aria-invalid={Boolean(error("mobile"))}
                    aria-describedby="nc-contact-channel-requirement"
                    disabled={isSubmitting}
                    className="pl-8"
                  />
                </div>
                <FieldError message={error("mobile")} />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="nc-email">Email</Label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    id="nc-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => set("email")(e.target.value)}
                    placeholder="jane@company.com"
                    maxLength={191}
                    aria-invalid={Boolean(error("email"))}
                    aria-describedby="nc-contact-channel-requirement"
                    disabled={isSubmitting}
                    className="pl-8"
                  />
                </div>
                <FieldError message={error("email")} />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="nc-address">Address</Label>
              <div className="relative">
                <MapPin
                  className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  id="nc-address"
                  value={form.address}
                  onChange={(e) => set("address")(e.target.value)}
                  placeholder="Unit / Street, Barangay, City, Province"
                  maxLength={255}
                  disabled={isSubmitting}
                  className="pl-8"
                />
              </div>
              <FieldError message={error("address")} />
            </div>
          </section>

          {/* Section 3: Product, Tags & Requirement */}
          <section className="space-y-4 p-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Product, Tags &amp; Requirement
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid content-start gap-1.5">
                <Label htmlFor="nc-product">
                  Product{" "}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </Label>
                <ProductCombobox
                  controlId="nc-product"
                  products={products}
                  isLoading={productsLoading}
                  error={productsError}
                  retry={retryProducts}
                  value={productId}
                  onChange={(id) => {
                    setProductId(id);
                    setDuplicate(null);
                    clearErrorsFor(["product_id"]);
                  }}
                  disabled={isSubmitting}
                  invalid={Boolean(error("product_id"))}
                  describedBy={error("product_id") ? "nc-product-error" : undefined}
                />
                {error("product_id") ? (
                  <span id="nc-product-error">
                    <FieldError message={error("product_id")} />
                  </span>
                ) : null}
              </div>

              <div className="grid content-start gap-1.5">
                <Label htmlFor="nc-tags">Tags</Label>
                <TagMultiCombobox
                  controlId="nc-tags"
                  value={tagIds}
                  onChange={setTagIds}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <Label htmlFor="nc-need">Need / Notes</Label>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {form.need.length} / {NEED_MAX_LENGTH}
                </span>
              </div>
              <Textarea
                id="nc-need"
                value={form.need}
                onChange={(e) => set("need")(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && canSubmit) {
                    e.preventDefault();
                    void submitForm();
                  }
                }}
                placeholder="Describe what the customer is looking for, volume, or timeline…"
                rows={3}
                maxLength={NEED_MAX_LENGTH}
                className="min-h-[96px] resize-none"
                disabled={isSubmitting}
              />
              <FieldError message={error("need")} />
            </div>
          </section>
        </div>

        {/* Footer bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 bg-muted/20 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground"
              onClick={reset}
              disabled={!isDirty || isSubmitting}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Clear form
            </Button>
            <span className="hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:inline-flex">
              <ShieldCheck className="size-3.5 text-muted-foreground/80" aria-hidden />
              Auto-checked for duplicates before saving
            </span>
          </div>

          <Button type="submit" disabled={!canSubmit} className="gap-1.5">
            {isSubmitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {isSubmitting ? "Saving…" : "Save prospect"}
          </Button>
        </div>
      </form>
    </div>
  );
}
