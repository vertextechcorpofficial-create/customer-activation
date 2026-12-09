"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";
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
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { LeadCreateSchema, type LeadCreate, type SourceOption } from "../types/lead.schema";
import { createLead } from "../providers/lead-provider";
import { TagMultiCombobox } from "./tag-multi-combobox";
import { cn } from "@/lib/utils";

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

/** Secondary line for two-line option context inside the combobox. */
function productSublabel(p: TelemarketingProduct, multiSite: boolean): string {
  const parts: string[] = [];
  if (p.product_code.trim()) parts.push(p.product_code.trim());
  if (multiSite && p.website_name?.trim()) parts.push(p.website_name.trim());
  return parts.join(" · ");
}

const PRODUCTS_URL = "/api/customer-activation/telemarketing/telemarketing-products";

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

/** Required single-select over the product catalog — Popover + Command, one product per lead. */
export function ProductCombobox({
  controlId,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
  websiteId,
  preselectCode,
  size = "default",
  modal = false,
}: {
  controlId: string;
  value: number | null;
  onChange: (id: number) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /**
   * Referral conversion only: when set, only products of that website are
   * offered so a lead never lands in the wrong brand. Null/undefined means
   * no narrowing.
   */
  websiteId?: number | null;
  /**
   * Referral conversion only: product code to preselect, matched within
   * the scoped (website-narrowed) list. A code that matches nothing leaves
   * the picker empty — the required-product validation speaks instead.
   */
  preselectCode?: string | null;
  size?: "sm" | "default";
  modal?: boolean;
}) {
  const { products, isLoading, error, retry } = useProducts();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const scoped =
    websiteId === null || websiteId === undefined
      ? products
      : products.filter((p) => Number(p.website_id) === websiteId);
  const code = preselectCode?.trim() ?? "";
  // Preselect once per code: an exact (case-insensitive) match on
  // `product_code` within the account's own website wins. A ref (not
  // state) guards repeats, and a parent reset back to null re-arms the
  // same code — e.g. dialog reopen or bulk clear-then-reselect.
  const appliedRef = useRef<string | null>(null);
  const prevValueRef = useRef<number | null>(null);
  useEffect(() => {
    // A parent reset back to null (dialog reopen, bulk clear) re-arms
    // the same code instead of sticking to a stale guard.
    if (prevValueRef.current !== null && value === null) appliedRef.current = null;
    prevValueRef.current = value;
    if (isLoading || value !== null || !code || appliedRef.current === code) return;
    const match = scoped.find((p) => p.product_code.trim().toLowerCase() === code.toLowerCase());
    if (!match) return;
    appliedRef.current = code;
    onChange(match.product_id);
  }, [isLoading, value, code, scoped, onChange]);
  const scopedMatch = code
    ? scoped.find((p) => p.product_code.trim().toLowerCase() === code.toLowerCase())
    : undefined;
  const unmatched = !isLoading && !error && code !== "" && value === null && !scopedMatch;
  const multiSite = new Set(products.map(siteKey)).size > 1;
  const filtered = q
    ? scoped.filter((p) => {
        const label = productLabel(p, multiSite).toLowerCase();
        return (
          label.includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.product_code.toLowerCase().includes(q) ||
          (p.website_name ?? "").toLowerCase().includes(q)
        );
      })
    : scoped;
  const selected = products.find((p) => p.product_id === value) ?? null;
  const label = selected
    ? productLabel(selected, multiSite)
    : isLoading
      ? "Loading products…"
      : "Select a product";

  const isCompact = size === "sm";

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
        modal={modal}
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
              "w-full justify-between font-normal",
              isCompact ? "h-8 bg-background px-2.5 text-xs sm:w-56" : "h-9 px-3 text-sm",
            )}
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
        <PopoverContent
          align="start"
          className={cn(
            "p-0",
            isCompact
              ? "w-[340px] max-w-[calc(100vw-2rem)]"
              : "w-(--radix-popover-trigger-width) min-w-[260px]",
          )}
        >
          <Command shouldFilter={false} label="Search products">
            <CommandInput placeholder="Search products…" value={query} onValueChange={setQuery} />
            <CommandList
              className="max-h-64 overflow-y-auto overscroll-contain"
              onWheel={(e) => e.stopPropagation()}
            >
              <CommandEmpty>
                {isLoading ? (
                  "Loading products…"
                ) : error ? (
                  <span className="grid justify-items-center gap-2 py-2">
                    <span>{error}</span>
                    <Button type="button" size="sm" variant="outline" onClick={retry}>
                      Retry
                    </Button>
                  </span>
                ) : (
                  "No products found."
                )}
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
      {!isCompact && error && !isLoading ? (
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
      ) : !isCompact && unmatched ? (
        <p className="text-xs text-muted-foreground">
          No product matches &ldquo;{code}&rdquo; in this website&rsquo;s catalogue — pick the
          closest one.
        </p>
      ) : null}
    </>
  );
}

export interface LeadPrefill {
  company_name?: string;
  contact_name?: string | null;
  mobile?: string | null;
  email?: string | null;
  address?: string | null;
  industry?: string | null;
  product_interest?: string | null;
  need?: string | null;
  /** Referral accounts only: the registrant's job title — display only, never written to the lead. */
  position?: string | null;
  source: SourceOption;
  party_kind?: "customer" | "company" | "dealer" | "none";
  party_id?: number | null;
  /** Client the row was browsed from — recorded as lead provenance when the column exists. */
  dealer_id?: number | null;
  /** Referral accounts only: `referrer_id` of the account — persisted on the lead. Other sources send nothing. */
  referrer_id?: number | null;
  /** Referral accounts only: owning website — narrows the product picker to that brand. */
  website_id?: number | null;
  /** Referral accounts only: owning website name — display only. */
  website_name?: string | null;
  /**
   * Referral accounts only: product code the account asked for — the
   * dialog preselects the matching product within `website_id`. Empty
   * when the account carries no enquiry; never invented.
   */
  product_code?: string | null;
}

let provenanceWarned = false;

/**
 * Session-once, non-blocking notice that the client origin could not be
 * persisted (the `dealer_id` column is not applied yet). Shared by the single
 * and bulk create paths so one session warns at most once, never per row.
 */
export function warnProvenanceOnce(): void {
  if (provenanceWarned) return;
  provenanceWarned = true;
  toast.warning("Client origin not stored yet", {
    description: "The lead was created, but its client database origin could not be saved yet.",
  });
}

export function CreateLeadDialog({
  open,
  onOpenChange,
  prefill,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefill: LeadPrefill | null;
  onCreated?: () => void;
}) {
  const [companyName, setCompanyName] = useState("");
  const [contactName, setContactName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [industry, setIndustry] = useState("");
  const [productId, setProductId] = useState<number | null>(null);
  const [need, setNeed] = useState("");
  const [tagIds, setTagIds] = useState<number[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Inline, calm validation surface — set on submit, cleared as the user types.
  const [fieldErrors, setFieldErrors] = useState<{
    company?: string;
    contact?: string;
    product?: string;
  }>({});

  const prefillKey = JSON.stringify(prefill);

  useEffect(() => {
    if (!open) return;
    const p = JSON.parse(prefillKey) as LeadPrefill | null;
    setCompanyName(p?.company_name ?? "");
    setContactName(p?.contact_name ?? "");
    setMobile(p?.mobile ?? "");
    setEmail(p?.email ?? "");
    setAddress(p?.address ?? "");
    setIndustry(p?.industry ?? "");
    setProductId(null);
    setNeed(p?.need ?? "");
    setTagIds([]);
    setFieldErrors({});
  }, [open, prefillKey]);

  const source = prefill?.source ?? "prospecting";
  const sourceLabel = source
    .replace(/[_-]+/g, " ")
    .replace(/\bdb\b/gi, "DB")
    .replace(/^\w/, (c) => c.toUpperCase());
  const canSubmit =
    companyName.trim().length > 0 &&
    (mobile.trim().length > 0 || email.trim().length > 0) &&
    productId !== null &&
    !isSubmitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    const nextErrors: { company?: string; contact?: string; product?: string } = {};
    if (!companyName.trim()) nextErrors.company = "Company name is required";
    if (!mobile.trim() && !email.trim()) {
      nextErrors.contact = "Enter a mobile number or an email address";
    }
    if (productId === null) nextErrors.product = "Select a product";
    setFieldErrors(nextErrors);
    if (nextErrors.company || nextErrors.contact || nextErrors.product) return;
    const tags = tagIds.filter((v) => Number.isInteger(v));
    const parsed = LeadCreateSchema.safeParse({
      source,
      party_kind: prefill?.party_kind ?? "none",
      party_id: prefill?.party_id ?? null,
      dealer_id: prefill?.dealer_id ?? undefined,
      referrer_id: prefill?.referrer_id ?? undefined,
      company_name: companyName.trim(),
      contact_name: contactName.trim() || null,
      mobile: mobile.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
      industry: industry.trim() || null,
      need: need.trim() || null,
      tag_ids: tags.length ? tags : undefined,
    });
    if (!parsed.success) {
      toast.error("Check the form", {
        description: parsed.error.issues[0]?.message ?? "Invalid input",
      });
      return;
    }
    setIsSubmitting(true);
    try {
      // product_id rides alongside the schema payload until LeadCreateSchema
      // carries it — the provider serializes the whole object.
      const outcome = await createLead({ ...parsed.data, product_id: productId } as LeadCreate);
      if (outcome.duplicate) {
        toast.error("Duplicate lead", {
          description: outcome.matched.label
            ? `Matches ${outcome.matched.label}`
            : "Already exists",
        });
        return;
      }
      toast.success(`Lead ${outcome.lead.lead_code} created`);
      if (!outcome.provenance_recorded) warnProvenanceOnce();
      onOpenChange(false);
      onCreated?.();
    } catch (err) {
      toast.error("Failed to create lead", {
        description: err instanceof Error ? err.message : "Something went wrong",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isSubmitting) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[88vh] w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[600px]">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle className="pr-6 text-base font-semibold">Create lead</DialogTitle>
          <DialogDescription className="text-xs">
            {prefill?.website_name
              ? `From ${sourceLabel} · ${prefill.website_name}`
              : `From ${sourceLabel}`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {/* Section 1: Account & contact */}
            <div className="space-y-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Account &amp; contact
              </p>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="lg-company">
                    Company name{" "}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </Label>
                  <Input
                    id="lg-company"
                    value={companyName}
                    onChange={(e) => {
                      setCompanyName(e.target.value);
                      if (fieldErrors.company) {
                        setFieldErrors((prev) => ({ ...prev, company: undefined }));
                      }
                    }}
                    placeholder="Acme Trading"
                    maxLength={191}
                    required
                    disabled={isSubmitting}
                    aria-invalid={Boolean(fieldErrors.company)}
                    aria-describedby={fieldErrors.company ? "lg-company-error" : undefined}
                  />
                  {fieldErrors.company ? (
                    <p id="lg-company-error" role="alert" className="text-xs text-destructive">
                      {fieldErrors.company}
                    </p>
                  ) : null}
                </div>

                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="lg-contact">Contact name</Label>
                    {prefill?.position ? (
                      <span
                        className="max-w-36 truncate text-[11px] text-muted-foreground"
                        title={`Position: ${prefill.position}`}
                      >
                        {prefill.position}
                      </span>
                    ) : null}
                  </div>
                  <Input
                    id="lg-contact"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Jane Dela Cruz"
                    maxLength={191}
                    disabled={isSubmitting}
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="lg-industry">Industry</Label>
                  <Input
                    id="lg-industry"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    placeholder="Retail"
                    maxLength={128}
                    disabled={isSubmitting}
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="lg-mobile">Mobile</Label>
                  <Input
                    id="lg-mobile"
                    value={mobile}
                    onChange={(e) => {
                      setMobile(e.target.value);
                      if (fieldErrors.contact) {
                        setFieldErrors((prev) => ({ ...prev, contact: undefined }));
                      }
                    }}
                    placeholder="0917…"
                    maxLength={32}
                    disabled={isSubmitting}
                    aria-invalid={Boolean(fieldErrors.contact)}
                    aria-describedby={
                      fieldErrors.contact ? "lg-contact-hint lg-contact-error" : "lg-contact-hint"
                    }
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="lg-email">Email</Label>
                  <Input
                    id="lg-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.contact) {
                        setFieldErrors((prev) => ({ ...prev, contact: undefined }));
                      }
                    }}
                    placeholder="jane@example.com"
                    maxLength={191}
                    disabled={isSubmitting}
                    aria-invalid={Boolean(fieldErrors.contact)}
                    aria-describedby={
                      fieldErrors.contact ? "lg-contact-hint lg-contact-error" : "lg-contact-hint"
                    }
                  />
                </div>

                <div className="sm:col-span-2 -mt-2">
                  <p id="lg-contact-hint" className="text-[11px] text-muted-foreground">
                    Mobile or email required{" "}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </p>
                  {fieldErrors.contact ? (
                    <p id="lg-contact-error" role="alert" className="mt-1 text-xs text-destructive">
                      {fieldErrors.contact}
                    </p>
                  ) : null}
                </div>

                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="lg-address">Address</Label>
                  <Input
                    id="lg-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, City, Province"
                    maxLength={255}
                    disabled={isSubmitting}
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-border/60" />

            {/* Section 2: Lead details */}
            <div className="space-y-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Lead details
              </p>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="grid content-start gap-1.5">
                  <Label htmlFor="lg-product">
                    Product{" "}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </Label>
                  <ProductCombobox
                    controlId="lg-product"
                    value={productId}
                    onChange={(id) => {
                      setProductId(id);
                      if (fieldErrors.product) {
                        setFieldErrors((prev) => ({ ...prev, product: undefined }));
                      }
                    }}
                    disabled={isSubmitting}
                    invalid={Boolean(fieldErrors.product)}
                    describedBy={fieldErrors.product ? "lg-product-error" : undefined}
                    websiteId={prefill?.website_id ?? null}
                    preselectCode={prefill?.product_code ?? null}
                    modal={true}
                  />
                  {fieldErrors.product ? (
                    <p id="lg-product-error" role="alert" className="text-xs text-destructive">
                      {fieldErrors.product}
                    </p>
                  ) : null}
                </div>

                <div className="grid content-start gap-1.5">
                  <Label>Tags</Label>
                  <TagMultiCombobox
                    value={tagIds}
                    onChange={setTagIds}
                    disabled={isSubmitting}
                    modal={true}
                  />
                </div>

                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="lg-need">Need</Label>
                  <Textarea
                    id="lg-need"
                    value={need}
                    onChange={(e) => setNeed(e.target.value)}
                    placeholder="Summarize what the customer is looking for…"
                    rows={2}
                    className="min-h-[72px] resize-none"
                    disabled={isSubmitting}
                  />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="shrink-0 justify-end border-t bg-muted/20 px-6 py-3.5">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={isSubmitting}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit}>
              {isSubmitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {isSubmitting ? "Creating…" : "Create lead"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
