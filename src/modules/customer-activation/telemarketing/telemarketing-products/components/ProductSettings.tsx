"use client";

import { useCallback, useMemo, useState, type FormEvent } from "react";
import {
    AlertTriangle,
    CheckCircle2,
    Globe,
    Loader2,
    MoreHorizontal,
    Package,
    PauseCircle,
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
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
    DEFAULT_PAGE_SIZE_OPTIONS,
    ProductsListShell,
    type ProductListColumn,
} from "./products-list-shell";
import { StatusPill } from "./status-pill";
import { WebsiteCombobox, WebsiteFilterCombobox } from "./website-combobox";
import type { Product } from "../types/product.schema";
import { useProducts } from "../hooks/use-products";
import { useWebsites } from "../hooks/use-websites";

const ROWS_STORAGE_KEY = "tm.products.rows";
const DEFAULT_PAGE_SIZE = 10;

type StatusFilter = "all" | "active" | "inactive";

const flagOn = (v: Product["is_active"]) => Number(v) === 1;

function slugifyCode(name: string): string {
    return name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 64);
}

/** Row clicks must ignore interactive elements and portalled menus. */
function isRowClickIgnored(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return (
        target.closest(
            "a,button,input,select,textarea,[role='menuitem'],[role='menu'],[role='dialog'],[data-no-row-click]",
        ) !== null
    );
}

function ProductStatus({ product }: { product: Product }) {
    return flagOn(product.is_active) ? (
        <StatusPill tone="success">Active</StatusPill>
    ) : (
        <StatusPill tone="neutral">Inactive</StatusPill>
    );
}

function ProductRowMenu({
    product,
    toggling,
    onEdit,
    onToggle,
}: {
    product: Product;
    toggling: boolean;
    onEdit: (product: Product) => void;
    onToggle: (product: Product) => void;
}) {
    const active = flagOn(product.is_active);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0"
                    data-no-row-click
                    aria-label={`Actions for ${product.name}`}
                >
                    <MoreHorizontal className="size-4" aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[170px]">
                <DropdownMenuItem onClick={() => onEdit(product)}>
                    <Pencil className="mr-2 size-3.5" aria-hidden />
                    Edit
                </DropdownMenuItem>
                <DropdownMenuItem disabled={toggling} onClick={() => onToggle(product)}>
                    {active ? (
                        <>
                            <PowerOff className="mr-2 size-3.5" aria-hidden />
                            Deactivate
                        </>
                    ) : (
                        <>
                            <Power className="mr-2 size-3.5" aria-hidden />
                            Activate
                        </>
                    )}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

interface FormState {
    product_code: string;
    name: string;
    website_id: string;
    description: string;
    sort_order: string;
    is_active: boolean;
}

type FormErrors = Partial<
    Record<"product_code" | "name" | "website_id" | "description" | "sort_order", string>
>;

const EMPTY_FORM: FormState = {
    product_code: "",
    name: "",
    website_id: "",
    description: "",
    sort_order: "0",
    is_active: true,
};

function formFrom(product: Product): FormState {
    return {
        product_code: product.product_code,
        name: product.name,
        website_id: product.website_id != null ? String(product.website_id) : "",
        description: product.description ?? "",
        sort_order: String(product.sort_order),
        is_active: flagOn(product.is_active),
    };
}

export function ProductSettings() {
    const {
        products,
        isLoading,
        error,
        refresh,
        websiteId,
        setWebsiteId,
        createProduct,
        updateProduct,
        setProductActive,
    } = useProducts();
    const {
        websites,
        isLoading: websitesLoading,
        error: websitesError,
        refresh: retryWebsites,
    } = useWebsites();

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

    const [pagination, setPagination] = useState(() => {
        if (typeof window !== "undefined") {
            try {
                const raw = window.localStorage.getItem(ROWS_STORAGE_KEY);
                const parsed = raw ? Number(raw) : NaN;
                if ((DEFAULT_PAGE_SIZE_OPTIONS as readonly number[]).includes(parsed)) {
                    return { pageIndex: 0, pageSize: parsed };
                }
            } catch {
                // Ignore storage access errors in restricted contexts.
            }
        }
        return { pageIndex: 0, pageSize: DEFAULT_PAGE_SIZE };
    });

    const handlePaginationChange = useCallback(
        (next: { pageIndex: number; pageSize: number }) => {
            setPagination((prev) => {
                if (next.pageSize !== prev.pageSize) {
                    try {
                        window.localStorage.setItem(ROWS_STORAGE_KEY, String(next.pageSize));
                    } catch {
                        // Ignore storage write errors.
                    }
                }
                return next;
            });
        },
        [],
    );

    const filteredProducts = useMemo(() => {
        const q = search.trim().toLowerCase();
        return products.filter((product) => {
            if (statusFilter === "active" && !flagOn(product.is_active)) return false;
            if (statusFilter === "inactive" && flagOn(product.is_active)) return false;
            if (!q) return true;
            return (
                product.name.toLowerCase().includes(q) ||
                product.product_code.toLowerCase().includes(q) ||
                (product.description?.toLowerCase().includes(q) ?? false) ||
                (product.website_name?.toLowerCase().includes(q) ?? false)
            );
        });
    }, [products, search, statusFilter]);

    const pageCount = Math.max(1, Math.ceil(filteredProducts.length / pagination.pageSize));
    const safePageIndex = Math.min(pagination.pageIndex, pageCount - 1);
    const pageRows = useMemo(() => {
        const start = safePageIndex * pagination.pageSize;
        return filteredProducts.slice(start, start + pagination.pageSize);
    }, [filteredProducts, safePageIndex, pagination.pageSize]);

    const [dialog, setDialog] = useState<
        { mode: "create" } | { mode: "edit"; product: Product } | null
    >(null);
    const [form, setForm] = useState<FormState>(EMPTY_FORM);
    const [codeTouched, setCodeTouched] = useState(false);
    const [errors, setErrors] = useState<FormErrors>({});
    const [submitting, setSubmitting] = useState(false);
    const [toggling, setToggling] = useState(false);
    const [confirmToggle, setConfirmToggle] = useState<Product | null>(null);

    const isFiltered = search.trim() !== "" || websiteId !== null || statusFilter !== "all";

    const openCreate = useCallback(() => {
        setForm({ ...EMPTY_FORM });
        setCodeTouched(false);
        setErrors({});
        setDialog({ mode: "create" });
    }, []);

    const openEdit = useCallback((product: Product) => {
        setForm(formFrom(product));
        setCodeTouched(true);
        setErrors({});
        setDialog({ mode: "edit", product });
    }, []);

    const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
        setForm((prev) => {
            const next = { ...prev, [key]: value };
            if (key === "name" && dialog?.mode === "create" && !codeTouched) {
                next.product_code = slugifyCode(String(value));
            }
            return next;
        });
        if (key === "product_code") setCodeTouched(true);
        setErrors((prev) => (prev[key as keyof FormErrors] ? { ...prev, [key]: undefined } : prev));
    };

    const validate = (): boolean => {
        const next: FormErrors = {};
        if (!form.product_code.trim()) next.product_code = "Enter a product code.";
        if (!form.name.trim()) next.name = "Enter a product name.";
        if (!form.website_id.trim()) next.website_id = "Select a website.";
        if (form.description.trim().length > 500) {
            next.description = "Description must be 500 characters or fewer.";
        }
        if (!/^\d+$/.test(form.sort_order.trim())) {
            next.sort_order = "Sort order must be a whole number.";
        }
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!dialog || submitting || !validate()) return;
        setSubmitting(true);
        const trimmedDescription = form.description.trim();
        const payload = {
            product_code: form.product_code.trim(),
            name: form.name.trim(),
            website_id: Number(form.website_id),
            description: trimmedDescription === "" ? null : trimmedDescription,
            sort_order: Number(form.sort_order.trim()),
            is_active: form.is_active,
        };
        const ok =
            dialog.mode === "create"
                ? await createProduct(payload)
                : await updateProduct(dialog.product.product_id, payload);
        setSubmitting(false);
        if (ok) setDialog(null);
    };

    const handleToggle = async (event: { preventDefault: () => void }) => {
        event.preventDefault();
        if (!confirmToggle || toggling) return;
        setToggling(true);
        const ok = await setProductActive(
            confirmToggle.product_id,
            !flagOn(confirmToggle.is_active),
        );
        setToggling(false);
        if (ok) setConfirmToggle(null);
    };

    const handleStatusFilter = (next: StatusFilter) => {
        setStatusFilter(next);
        setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    };

    const resetFilters = () => {
        setSearch("");
        setWebsiteId(null);
        setStatusFilter("all");
        setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    };

    const togglingToActive = confirmToggle ? !flagOn(confirmToggle.is_active) : false;

    const columns: ProductListColumn<Product>[] = useMemo(
        () => [
            {
                id: "name",
                header: "Product",
                cell: (product) => (
                    <div className="max-w-72 min-w-0">
                        <span className="block truncate font-medium" title={product.name}>
                            {product.name}
                        </span>
                        {product.description ? (
                            <span
                                className="block truncate text-xs text-muted-foreground"
                                title={product.description}
                            >
                                {product.description}
                            </span>
                        ) : null}
                    </div>
                ),
            },
            {
                id: "product_code",
                header: "Code",
                cell: (product) => (
                    <span
                        className="block max-w-40 truncate font-mono text-xs tabular-nums text-muted-foreground"
                        title={product.product_code}
                    >
                        {product.product_code}
                    </span>
                ),
            },
            {
                id: "website_name",
                header: "Website",
                cell: (product) =>
                    product.website_name ? (
                        <StatusPill tone="info" className="max-w-44 gap-1">
                            <Globe className="size-3 shrink-0" aria-hidden />
                            <span className="truncate" title={product.website_name}>
                                {product.website_name}
                            </span>
                        </StatusPill>
                    ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                    ),
            },
            {
                id: "sort_order",
                header: "Order",
                headerClassName: "text-right",
                cellClassName: "text-right",
                cell: (product) => (
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {product.sort_order}
                    </span>
                ),
            },
            {
                id: "is_active",
                header: "Status",
                cell: (product) => <ProductStatus product={product} />,
            },
            {
                id: "actions",
                header: "Actions",
                headerClassName: "text-right",
                cellClassName: "text-right",
                cell: (product) => (
                    <ProductRowMenu
                        product={product}
                        toggling={toggling}
                        onEdit={openEdit}
                        onToggle={setConfirmToggle}
                    />
                ),
            },
        ],
        [openEdit, toggling],
    );

    const activeQuery = search.trim();
    const emptyIcon = isFiltered ? <SearchX /> : <Package />;
    const emptyTitle = activeQuery
        ? `No products match “${activeQuery}”`
        : statusFilter !== "all"
          ? `No ${statusFilter} products`
          : isFiltered
            ? "No products match these filters"
            : "No products yet";
    const emptyDescription = isFiltered
        ? "Try adjusting or clearing the filters to see every product."
        : "Create your first product so agents can tag what leads enquired about.";
    const emptyAction = isFiltered ? (
        <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
            Clear filters
        </Button>
    ) : (
        <Button type="button" size="sm" onClick={openCreate}>
            <Plus className="size-3.5" aria-hidden />
            New product
        </Button>
    );

    const activeCount = useMemo(
        () => products.filter((p) => flagOn(p.is_active)).length,
        [products],
    );
    const inactiveCount = products.length - activeCount;
    const canSubmit =
        !submitting &&
        form.name.trim().length > 0 &&
        form.product_code.trim().length > 0 &&
        form.website_id.trim().length > 0 &&
        /^\d+$/.test(form.sort_order.trim());

    return (
        <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5 p-2 sm:p-4">
            {/* Anchored page header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                    <h1 className="text-xl font-semibold tracking-tight">Products</h1>
                    <p className="text-sm text-muted-foreground">
                        Maintain the product catalogue linked to referral websites and telemarketing
                        leads.
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8 shrink-0"
                        aria-label="Refresh products"
                        title="Refresh"
                        disabled={isLoading}
                        onClick={() => void refresh()}
                    >
                        <RefreshCw
                            className={cn("size-3.5", isLoading && "animate-spin")}
                            aria-hidden
                        />
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        onClick={openCreate}
                        className="h-8 gap-1.5 px-3 text-xs"
                    >
                        <Plus className="size-3.5" aria-hidden />
                        New product
                    </Button>
                </div>
            </div>

            {/* Interactive 3-tile summary strip (single status filter — no duplicate toggle) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                    type="button"
                    onClick={() => handleStatusFilter("all")}
                    aria-pressed={statusFilter === "all"}
                    className={cn(
                        "flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-left shadow-xs transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        statusFilter === "all"
                            ? "border-primary/40 ring-1 ring-primary/30"
                            : "border-border/60",
                    )}
                >
                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Total products
                        </p>
                        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                            {error ? "—" : products.length}
                        </p>
                    </div>
                    <div className="rounded-lg bg-primary/10 p-2 text-primary">
                        <Package className="size-4" aria-hidden />
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() =>
                        handleStatusFilter(statusFilter === "active" ? "all" : "active")
                    }
                    aria-pressed={statusFilter === "active"}
                    className={cn(
                        "flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-left shadow-xs transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        statusFilter === "active"
                            ? "border-primary/40 ring-1 ring-primary/30"
                            : "border-border/60",
                    )}
                >
                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Active
                        </p>
                        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                            {error ? "—" : activeCount}
                        </p>
                    </div>
                    <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="size-4" aria-hidden />
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() =>
                        handleStatusFilter(statusFilter === "inactive" ? "all" : "inactive")
                    }
                    aria-pressed={statusFilter === "inactive"}
                    className={cn(
                        "flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-left shadow-xs transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        statusFilter === "inactive"
                            ? "border-primary/40 ring-1 ring-primary/30"
                            : "border-border/60",
                    )}
                >
                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Inactive
                        </p>
                        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-muted-foreground">
                            {error ? "—" : inactiveCount}
                        </p>
                    </div>
                    <div className="rounded-lg bg-muted p-2 text-muted-foreground">
                        <PauseCircle className="size-4" aria-hidden />
                    </div>
                </button>
            </div>

            <ProductsListShell
                toolbar={
                    <>
                        <div className="relative w-full sm:w-64">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                aria-hidden
                            />
                            <Input
                                value={search}
                                onChange={(event) => {
                                    setSearch(event.target.value);
                                    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                                }}
                                placeholder="Search by name, code, or website…"
                                aria-label="Search products"
                                className="h-8 bg-background pr-7 pl-8 text-xs"
                            />
                            {search !== "" ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearch("");
                                        setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                                    }}
                                    aria-label="Clear search"
                                    className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                >
                                    <X className="size-3.5" aria-hidden />
                                </button>
                            ) : null}
                        </div>

                        <WebsiteFilterCombobox
                            value={websiteId}
                            onChange={(next) => {
                                setWebsiteId(next);
                                setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                            }}
                            websites={websites}
                            isLoading={websitesLoading}
                            error={websitesError}
                            onRetry={() => void retryWebsites()}
                        />

                        <div className="flex w-full flex-wrap items-center gap-1.5 sm:ml-auto sm:w-auto">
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
                        </div>
                    </>
                }
                columns={columns}
                data={pageRows}
                getRowKey={(product) => product.product_id}
                isLoading={isLoading}
                error={error}
                onRefresh={() => void refresh()}
                onRowClick={openEdit}
                getRowLabel={(product) => `Edit ${product.name}`}
                totalItems={filteredProducts.length}
                pageCount={pageCount}
                pagination={{ pageIndex: safePageIndex, pageSize: pagination.pageSize }}
                onPaginationChange={handlePaginationChange}
                emptyIcon={emptyIcon}
                emptyTitle={emptyTitle}
                emptyDescription={emptyDescription}
                emptyAction={emptyAction}
                cards={
                    <ul className="divide-y divide-border">
                        {pageRows.map((product) => (
                            <li
                                key={product.product_id}
                                tabIndex={0}
                                role="button"
                                aria-label={`Edit ${product.name}`}
                                onClick={(event) => {
                                    if (isRowClickIgnored(event.target)) return;
                                    openEdit(product);
                                }}
                                onKeyDown={(event) => {
                                    if (event.key !== "Enter" && event.key !== " ") return;
                                    if (isRowClickIgnored(event.target)) return;
                                    event.preventDefault();
                                    openEdit(product);
                                }}
                                className="flex cursor-pointer items-start justify-between gap-3 p-4 transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                            >
                                <div className="min-w-0 space-y-1">
                                    <p className="font-medium break-words">{product.name}</p>
                                    <p className="font-mono text-xs break-words text-muted-foreground">
                                        {product.product_code} · Order {product.sort_order}
                                    </p>
                                    {product.website_name ? (
                                        <StatusPill tone="info" className="w-fit max-w-full gap-1">
                                            <Globe className="size-3 shrink-0" aria-hidden />
                                            <span className="break-words">
                                                {product.website_name}
                                            </span>
                                        </StatusPill>
                                    ) : null}
                                    {product.description ? (
                                        <p className="text-xs break-words text-muted-foreground">
                                            {product.description}
                                        </p>
                                    ) : null}
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                    <ProductStatus product={product} />
                                    <ProductRowMenu
                                        product={product}
                                        toggling={toggling}
                                        onEdit={openEdit}
                                        onToggle={setConfirmToggle}
                                    />
                                </div>
                            </li>
                        ))}
                    </ul>
                }
            />

            {/* Create / Edit Product Dialog */}
            <Dialog
                open={dialog !== null}
                onOpenChange={(open) => {
                    if (!open && !submitting) setDialog(null);
                }}
            >
                <DialogContent
                    className="flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[560px]"
                    onPointerDownOutside={(event) => {
                        const target = event.target;
                        if (target instanceof Element && target.closest("[data-website-picker]")) {
                            event.preventDefault();
                        }
                    }}
                >
                    <DialogHeader className="shrink-0 border-b px-6 py-4">
                        <DialogTitle className="line-clamp-1">
                            {dialog?.mode === "edit" ? "Edit product" : "New product"}
                        </DialogTitle>
                        <DialogDescription>
                            {dialog?.mode === "edit"
                                ? "Update product details, website assignment, or availability."
                                : "Add a product agents can attach to telemarketing leads."}
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        onSubmit={(event) => void handleSubmit(event)}
                        className="flex min-h-0 flex-1 flex-col overflow-hidden"
                    >
                        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-6 py-4">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="grid gap-1.5">
                                    <Label htmlFor="product-name">
                                        Name <span className="text-destructive">*</span>
                                    </Label>
                                    <Input
                                        id="product-name"
                                        value={form.name}
                                        onChange={(e) => setField("name", e.target.value)}
                                        placeholder="e.g. Fiber Plan 100 Mbps"
                                        maxLength={191}
                                        disabled={submitting}
                                        aria-required="true"
                                        aria-invalid={Boolean(errors.name)}
                                        aria-describedby={
                                            errors.name ? "product-name-error" : undefined
                                        }
                                    />
                                    {errors.name ? (
                                        <p
                                            id="product-name-error"
                                            className="flex items-start gap-1 text-xs text-destructive"
                                        >
                                            <AlertTriangle
                                                className="mt-px size-3.5 shrink-0"
                                                aria-hidden
                                            />
                                            {errors.name}
                                        </p>
                                    ) : null}
                                </div>

                                <div className="grid gap-1.5">
                                    <Label htmlFor="product-code">
                                        Code <span className="text-destructive">*</span>
                                    </Label>
                                    <Input
                                        id="product-code"
                                        value={form.product_code}
                                        onChange={(e) => setField("product_code", e.target.value)}
                                        placeholder="e.g. fiber-plan-100"
                                        maxLength={64}
                                        disabled={submitting}
                                        className="font-mono text-xs"
                                        aria-required="true"
                                        aria-invalid={Boolean(errors.product_code)}
                                        aria-describedby={
                                            errors.product_code ? "product-code-error" : undefined
                                        }
                                    />
                                    {errors.product_code ? (
                                        <p
                                            id="product-code-error"
                                            className="flex items-start gap-1 text-xs text-destructive"
                                        >
                                            <AlertTriangle
                                                className="mt-px size-3.5 shrink-0"
                                                aria-hidden
                                            />
                                            {errors.product_code}
                                        </p>
                                    ) : null}
                                </div>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                                <div className="grid gap-1.5">
                                    <Label htmlFor="product-website">
                                        Website <span className="text-destructive">*</span>
                                    </Label>
                                    {websitesError ? (
                                        <p
                                            id="product-website-load-error"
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
                                            controlId="product-website"
                                            value={form.website_id}
                                            onChange={(nextWebsiteId) =>
                                                setField("website_id", nextWebsiteId)
                                            }
                                            websites={websites}
                                            websitesLoading={websitesLoading}
                                            disabled={submitting}
                                            invalid={Boolean(errors.website_id)}
                                            describedBy={
                                                errors.website_id
                                                    ? "product-website-error"
                                                    : undefined
                                            }
                                        />
                                    )}
                                    {errors.website_id ? (
                                        <p
                                            id="product-website-error"
                                            className="flex items-start gap-1 text-xs text-destructive"
                                        >
                                            <AlertTriangle
                                                className="mt-px size-3.5 shrink-0"
                                                aria-hidden
                                            />
                                            {errors.website_id}
                                        </p>
                                    ) : null}
                                </div>

                                <div className="grid gap-1.5">
                                    <Label htmlFor="product-sort-order">Sort order</Label>
                                    <Input
                                        id="product-sort-order"
                                        value={form.sort_order}
                                        onChange={(e) => setField("sort_order", e.target.value)}
                                        placeholder="0"
                                        inputMode="numeric"
                                        disabled={submitting}
                                        className="tabular-nums"
                                        aria-invalid={Boolean(errors.sort_order)}
                                        aria-describedby={
                                            errors.sort_order
                                                ? "product-sort-order-error"
                                                : undefined
                                        }
                                    />
                                    {errors.sort_order ? (
                                        <p
                                            id="product-sort-order-error"
                                            className="flex items-start gap-1 text-xs text-destructive"
                                        >
                                            <AlertTriangle
                                                className="mt-px size-3.5 shrink-0"
                                                aria-hidden
                                            />
                                            {errors.sort_order}
                                        </p>
                                    ) : null}
                                </div>
                            </div>

                            <div className="grid gap-1.5">
                                <div className="flex items-baseline justify-between gap-2">
                                    <Label htmlFor="product-description">Description</Label>
                                    <span
                                        className="text-xs tabular-nums text-muted-foreground"
                                        aria-live="polite"
                                    >
                                        {form.description.trim().length}/500
                                    </span>
                                </div>
                                <Textarea
                                    id="product-description"
                                    value={form.description}
                                    onChange={(e) => setField("description", e.target.value)}
                                    placeholder="Short copy shown on the website, e.g. what this plan includes."
                                    maxLength={500}
                                    rows={3}
                                    disabled={submitting}
                                    className="min-h-[88px] resize-none"
                                    aria-invalid={Boolean(errors.description)}
                                    aria-describedby={
                                        errors.description ? "product-description-error" : undefined
                                    }
                                />
                                {errors.description ? (
                                    <p
                                        id="product-description-error"
                                        className="flex items-start gap-1 text-xs text-destructive"
                                    >
                                        <AlertTriangle
                                            className="mt-px size-3.5 shrink-0"
                                            aria-hidden
                                        />
                                        {errors.description}
                                    </p>
                                ) : null}
                            </div>

                            <div className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/20 p-3">
                                <div className="grid gap-0.5">
                                    <Label htmlFor="product-active">Active</Label>
                                    <p className="text-xs text-muted-foreground">
                                        Inactive products stay on past leads but cannot be picked
                                        for new ones.
                                    </p>
                                </div>
                                <Switch
                                    id="product-active"
                                    checked={form.is_active}
                                    disabled={submitting}
                                    onCheckedChange={(checked) => setField("is_active", checked)}
                                />
                            </div>
                        </div>
                        <DialogFooter className="shrink-0 border-t bg-muted/20 px-6 py-4 sm:justify-end">
                            <DialogClose asChild>
                                <Button type="button" variant="outline" disabled={submitting}>
                                    Cancel
                                </Button>
                            </DialogClose>
                            <Button type="submit" disabled={!canSubmit}>
                                {submitting ? (
                                    <Loader2 className="size-4 animate-spin" aria-hidden />
                                ) : null}
                                {dialog?.mode === "edit" ? "Save changes" : "Create product"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Activate / Deactivate Confirmation */}
            <AlertDialog
                open={confirmToggle !== null}
                onOpenChange={(open) => {
                    if (!open && !toggling) setConfirmToggle(null);
                }}
            >
                <AlertDialogContent size="sm" className="w-[95vw] rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {togglingToActive ? "Activate product?" : "Deactivate product?"}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {confirmToggle
                                ? togglingToActive
                                    ? `"${confirmToggle.name}" becomes available for new leads again.`
                                    : `"${confirmToggle.name}" will no longer be offered for new leads. Leads already carrying it keep it.`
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
