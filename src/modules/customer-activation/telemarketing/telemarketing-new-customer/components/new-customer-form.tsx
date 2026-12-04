"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Loader2, RotateCcw, TriangleAlert, X } from "lucide-react";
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
import type { DuplicateMatch } from "../providers/prospect-provider";

const PRODUCTS_URL = "/api/customer-activation/telemarketing/telemarketing-products";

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
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  controlId: string;
  value: number | null;
  onChange: (id: number) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const { products, isLoading, error, retry } = useProducts();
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
            className="h-9 w-full justify-between px-3 text-sm font-normal"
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

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="flex items-start gap-1 text-xs text-destructive" role="alert">
      <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
      {message}
    </p>
  );
}

/** Manual entry of a prospect that never existed as a lead — not conversion. */
export function NewCustomerForm({ onCreated }: { onCreated?: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState(BLANK);
  const [productId, setProductId] = useState<number | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [duplicate, setDuplicate] = useState<DuplicateMatch | null>(null);
  const { create, isSubmitting } = useProspectCreate();

  const set = (key: keyof typeof BLANK) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const isDirty =
    productId !== null || Object.values(form).some((value) => value.trim().length > 0);

  const canSubmit =
    form.companyName.trim().length > 0 &&
    (form.mobile.trim().length > 0 || form.email.trim().length > 0) &&
    !isSubmitting;

  function reset() {
    setForm(BLANK);
    setProductId(null);
    setFieldErrors({});
    setDuplicate(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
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
      need: form.need.trim() || null,
    });
    // The product is required for a new prospect — a field error, not a silent default.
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
    const outcome = await create(parsed.data);
    if (!outcome) return;
    if (outcome.duplicate) {
      setDuplicate(outcome.matched);
      return;
    }
    reset();
    onCreated?.();
  }

  const error = (field: string) => fieldErrors[field]?.[0];

  return (
    <div className="flex flex-col gap-5">
      {/* Anchored Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">New customer</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Manually enter a new prospect directly into the Telemarketing Pipeline as New.
          </p>
        </div>
      </div>

      {duplicate ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden />
          <AlertTitle>Possible duplicate — nothing was saved</AlertTitle>
          <AlertDescription>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                Matches {duplicate.label || "an existing record"}
                {duplicate.table ? ` in ${duplicate.table}` : ""}.
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2"
                onClick={() => setDuplicate(null)}
              >
                <X className="size-3.5" aria-hidden />
                Dismiss
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs"
      >
        <div className="divide-y divide-border/50">
          {/* Section 1: Company & Contact */}
          <section className="space-y-3.5 p-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Company &amp; Contact
            </h2>

            <div className="grid gap-1.5">
              <Label htmlFor="nc-company">
                Company name{" "}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </Label>
              <Input
                id="nc-company"
                value={form.companyName}
                onChange={(e) => set("companyName")(e.target.value)}
                placeholder="Acme Trading"
                maxLength={191}
                aria-required="true"
                aria-invalid={Boolean(error("company_name"))}
                disabled={isSubmitting}
              />
              <FieldError message={error("company_name")} />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="nc-contact">Contact name</Label>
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
                <Label htmlFor="nc-position">Contact position</Label>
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

          {/* Section 2: Reach & Profile */}
          <section className="space-y-3.5 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Channels &amp; Profile
              </h2>
              <p id="nc-contact-channel-requirement" className="text-xs text-muted-foreground">
                At least one of mobile or email is required{" "}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="nc-mobile">Mobile</Label>
                <Input
                  id="nc-mobile"
                  value={form.mobile}
                  onChange={(e) => set("mobile")(e.target.value)}
                  placeholder="0917…"
                  maxLength={32}
                  inputMode="tel"
                  aria-invalid={Boolean(error("mobile"))}
                  aria-describedby="nc-contact-channel-requirement"
                  disabled={isSubmitting}
                />
                <FieldError message={error("mobile")} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="nc-email">Email</Label>
                <Input
                  id="nc-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => set("email")(e.target.value)}
                  placeholder="jane@example.com"
                  maxLength={191}
                  aria-invalid={Boolean(error("email"))}
                  aria-describedby="nc-contact-channel-requirement"
                  disabled={isSubmitting}
                />
                <FieldError message={error("email")} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="nc-address">Address</Label>
                <Input
                  id="nc-address"
                  value={form.address}
                  onChange={(e) => set("address")(e.target.value)}
                  placeholder="Street, City, Province"
                  maxLength={255}
                  disabled={isSubmitting}
                />
                <FieldError message={error("address")} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="nc-industry">Industry</Label>
                <Input
                  id="nc-industry"
                  value={form.industry}
                  onChange={(e) => set("industry")(e.target.value)}
                  placeholder="Retail"
                  maxLength={128}
                  disabled={isSubmitting}
                />
                <FieldError message={error("industry")} />
              </div>
            </div>
          </section>

          {/* Section 3: Interest & Need */}
          <section className="space-y-3.5 p-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Product &amp; Requirement
            </h2>

            <div className="grid gap-1.5">
              <Label htmlFor="nc-product">
                Product{" "}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </Label>
              <ProductCombobox
                controlId="nc-product"
                value={productId}
                onChange={(id) => {
                  setProductId(id);
                  setFieldErrors((prev) => {
                    if (!prev.product_id) return prev;
                    const next = { ...prev };
                    delete next.product_id;
                    return next;
                  });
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

            <div className="grid gap-1.5">
              <Label htmlFor="nc-need">Need</Label>
              <Textarea
                id="nc-need"
                value={form.need}
                onChange={(e) => set("need")(e.target.value)}
                placeholder="What the customer needs…"
                rows={3}
                className="min-h-[92px] resize-none"
                disabled={isSubmitting}
              />
              <FieldError message={error("need")} />
            </div>
          </section>
        </div>

        {/* Pinned footer bar: Reset / Cancel before Submit */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 bg-muted/20 px-5 py-3.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground"
            onClick={reset}
            disabled={!isDirty || isSubmitting}
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Reset
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                router.push("/customer-activation/telemarketing/telemarketing-pipeline")
              }
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {isSubmitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {isSubmitting ? "Saving…" : "Save prospect"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
