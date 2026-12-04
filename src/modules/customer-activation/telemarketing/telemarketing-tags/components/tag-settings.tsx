"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
    AlertTriangle,
    Check,
    CheckCircle2,
    Loader2,
    MoreHorizontal,
    PauseCircle,
    Pencil,
    Plus,
    Power,
    PowerOff,
    RefreshCw,
    RotateCcw,
    Search,
    SearchX,
    Tag as TagIcon,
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
import { StatusPill } from "./status-pill";
import {
    DEFAULT_PAGE_SIZE_OPTIONS,
    TagsListShell,
    type TagListColumn,
} from "./tags-list-shell";
import type { Tag } from "../types/tag.schema";
import { useTags } from "../hooks/use-tags";

const ROWS_STORAGE_KEY = "tm.tags.rows";
const DEFAULT_PAGE_SIZE = 10;

type StatusFilter = "all" | "active" | "inactive";

/** Curated swatch palette for quick one-click tag colours (stored as hex in DB). */
const TAG_COLOR_PRESETS = [
    { name: "Emerald", value: "#10b981" },
    { name: "Sky", value: "#0ea5e9" },
    { name: "Cyan", value: "#06b6d4" },
    { name: "Blue", value: "#3b82f6" },
    { name: "Indigo", value: "#6366f1" },
    { name: "Violet", value: "#8b5cf6" },
    { name: "Rose", value: "#f43f5e" },
    { name: "Red", value: "#ef4444" },
    { name: "Amber", value: "#f59e0b" },
    { name: "Slate", value: "#64748b" },
] as const;

const HEX_RE = /^#[0-9a-f]{6}$/i;

const flagOn = (v: Tag["is_active"]) => Number(v) === 1;

function slugifyCode(name: string): string {
    return name
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "-")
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

function TagStatus({ tag }: { tag: Tag }) {
    return flagOn(tag.is_active) ? (
        <StatusPill tone="success">Active</StatusPill>
    ) : (
        <StatusPill tone="neutral">Inactive</StatusPill>
    );
}

/** Live chip preview showing how a tag renders with its DB colour. */
function TagBadgePreview({
    name,
    color,
    className,
}: {
    name: string;
    color?: string | null;
    className?: string;
}) {
    const cleanColor = color?.trim() || null;
    return (
        <span
            className={cn(
                "inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-foreground",
                className,
            )}
            style={
                cleanColor
                    ? {
                          borderColor: `${cleanColor}55`,
                          backgroundColor: `${cleanColor}14`,
                      }
                    : undefined
            }
            title={name}
        >
            <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full border border-border/50"
                style={{ backgroundColor: cleanColor ?? "currentColor" }}
            />
            <span className="truncate">{name || "Untitled tag"}</span>
        </span>
    );
}

function TagRowMenu({
    tag,
    onEdit,
    onDeactivate,
    onActivate,
}: {
    tag: Tag;
    onEdit: (tag: Tag) => void;
    onDeactivate: (tag: Tag) => void;
    onActivate: (tag: Tag) => void;
}) {
    const active = flagOn(tag.is_active);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0"
                    data-no-row-click
                    aria-label={`Actions for ${tag.tag_name}`}
                >
                    <MoreHorizontal className="size-4" aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[170px]">
                <DropdownMenuItem onClick={() => onEdit(tag)}>
                    <Pencil className="mr-2 size-3.5" aria-hidden />
                    Edit
                </DropdownMenuItem>
                {active ? (
                    <DropdownMenuItem onClick={() => onDeactivate(tag)}>
                        <PowerOff className="mr-2 size-3.5" aria-hidden />
                        Deactivate
                    </DropdownMenuItem>
                ) : (
                    <DropdownMenuItem onClick={() => onActivate(tag)}>
                        <Power className="mr-2 size-3.5" aria-hidden />
                        Activate
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

interface FormState {
    tag_code: string;
    tag_name: string;
    color: string;
    description: string;
    is_active: boolean;
}

type FormErrors = Partial<Record<"tag_code" | "tag_name", string>>;

const EMPTY_FORM: FormState = {
    tag_code: "",
    tag_name: "",
    color: "#3b82f6",
    description: "",
    is_active: true,
};

function formFrom(tag: Tag): FormState {
    return {
        tag_code: tag.tag_code,
        tag_name: tag.tag_name,
        color: tag.color ?? "",
        description: tag.description ?? "",
        is_active: flagOn(tag.is_active),
    };
}

export function TagSettings() {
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
    const [searchDraft, setSearchDraft] = useState("");
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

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

    const { tags, total, isLoading, error, refresh, createTag, updateTag, deactivateTag } = useTags({
        page: pagination.pageIndex + 1,
        limit: pagination.pageSize,
        search,
    });

    useEffect(() => {
        if (searchDraft === search) return;
        const timer = setTimeout(() => {
            setSearch(searchDraft);
            setPagination((p) => ({ ...p, pageIndex: 0 }));
        }, 300);
        return () => clearTimeout(timer);
    }, [searchDraft, search]);

    const visibleTags = useMemo(() => {
        if (statusFilter === "all") return tags;
        return tags.filter((tag) =>
            statusFilter === "active" ? flagOn(tag.is_active) : !flagOn(tag.is_active),
        );
    }, [tags, statusFilter]);

    const effectiveTotal = statusFilter === "all" ? total : visibleTags.length;
    const pageCount = Math.max(1, Math.ceil(effectiveTotal / pagination.pageSize));
    const isFiltered =
        search.trim() !== "" || searchDraft.trim() !== "" || statusFilter !== "all";

    const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "edit"; tag: Tag } | null>(
        null,
    );
    const [form, setForm] = useState<FormState>(EMPTY_FORM);
    const [codeTouched, setCodeTouched] = useState(false);
    const [errors, setErrors] = useState<FormErrors>({});
    const [submitting, setSubmitting] = useState(false);
    const [deactivating, setDeactivating] = useState(false);
    const [confirmDeactivate, setConfirmDeactivate] = useState<Tag | null>(null);

    const openCreate = useCallback(() => {
        setForm({ ...EMPTY_FORM });
        setCodeTouched(false);
        setErrors({});
        setDialog({ mode: "create" });
    }, []);

    const openEdit = useCallback((tag: Tag) => {
        setForm(formFrom(tag));
        setCodeTouched(true);
        setErrors({});
        setDialog({ mode: "edit", tag });
    }, []);

    const handleActivate = useCallback(
        (tag: Tag) => {
            void updateTag(tag.tag_id, { is_active: true });
        },
        [updateTag],
    );

    const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
        setForm((prev) => {
            const next = { ...prev, [key]: value };
            if (key === "tag_name" && dialog?.mode === "create" && !codeTouched) {
                next.tag_code = slugifyCode(String(value));
            }
            return next;
        });
        if (key === "tag_code") setCodeTouched(true);
        if (key === "tag_code" || key === "tag_name") {
            const errorKey: keyof FormErrors = key;
            setErrors((prev) => (prev[errorKey] ? { ...prev, [errorKey]: undefined } : prev));
        }
    };

    const validate = (): boolean => {
        const next: FormErrors = {};
        if (!form.tag_code.trim()) next.tag_code = "Enter a tag code.";
        if (!form.tag_name.trim()) next.tag_name = "Enter a tag name.";
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!dialog || submitting || !validate()) return;
        setSubmitting(true);
        const payload = {
            tag_code: form.tag_code.trim(),
            tag_name: form.tag_name.trim(),
            color: form.color.trim() ? form.color.trim() : null,
            description: form.description.trim() ? form.description.trim() : null,
            is_active: form.is_active,
        };
        const ok =
            dialog.mode === "create"
                ? await createTag(payload)
                : await updateTag(dialog.tag.tag_id, payload);
        setSubmitting(false);
        if (ok) setDialog(null);
    };

    const handleDeactivate = async (event: { preventDefault: () => void }) => {
        event.preventDefault();
        if (!confirmDeactivate || deactivating) return;
        setDeactivating(true);
        const ok = await deactivateTag(confirmDeactivate.tag_id);
        setDeactivating(false);
        if (ok) setConfirmDeactivate(null);
    };

    const resetFilters = () => {
        setSearchDraft("");
        setSearch("");
        setStatusFilter("all");
        setPagination((p) => ({ ...p, pageIndex: 0 }));
    };

    const columns: TagListColumn<Tag>[] = useMemo(
        () => [
            {
                id: "tag_name",
                header: "Tag",
                cell: (tag) => (
                    <div className="max-w-60">
                        <TagBadgePreview name={tag.tag_name} color={tag.color} />
                    </div>
                ),
            },
            {
                id: "tag_code",
                header: "Code",
                cell: (tag) => (
                    <span
                        className="block max-w-40 truncate font-mono text-xs tabular-nums text-muted-foreground"
                        title={tag.tag_code}
                    >
                        {tag.tag_code}
                    </span>
                ),
            },
            {
                id: "description",
                header: "Description",
                cell: (tag) => (
                    <span
                        className="block max-w-72 truncate text-xs text-muted-foreground"
                        title={tag.description ?? undefined}
                    >
                        {tag.description || "—"}
                    </span>
                ),
            },
            {
                id: "color",
                header: "Colour",
                cell: (tag) => (
                    <span className="inline-flex min-w-0 items-center gap-2">
                        <span
                            aria-hidden="true"
                            className="size-3.5 shrink-0 rounded-full border border-border/80"
                            style={{ backgroundColor: tag.color ?? "transparent" }}
                        />
                        <span
                            className="block max-w-24 truncate font-mono text-xs tabular-nums text-muted-foreground"
                            title={tag.color ?? undefined}
                        >
                            {tag.color ?? "—"}
                        </span>
                    </span>
                ),
            },
            {
                id: "is_active",
                header: "Status",
                cell: (tag) => <TagStatus tag={tag} />,
            },
            {
                id: "actions",
                header: "Actions",
                headerClassName: "text-right",
                cellClassName: "text-right",
                cell: (tag) => (
                    <TagRowMenu
                        tag={tag}
                        onEdit={openEdit}
                        onDeactivate={setConfirmDeactivate}
                        onActivate={handleActivate}
                    />
                ),
            },
        ],
        [handleActivate, openEdit],
    );

    const activeQuery = search.trim();
    const activeCount = useMemo(() => tags.filter((t) => flagOn(t.is_active)).length, [tags]);
    const inactiveCount = tags.length - activeCount;
    const isPageSubset = total > tags.length;
    const canSubmit = !submitting && form.tag_code.trim().length > 0 && form.tag_name.trim().length > 0;
    const pickerHex = HEX_RE.test(form.color.trim()) ? form.color.trim() : "#3b82f6";

    return (
        <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5 p-2 sm:p-4">
            {/* Anchored page header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                    <h1 className="text-xl font-semibold tracking-tight">Tags</h1>
                    <p className="text-sm text-muted-foreground">
                        Colour-coded labels used to organise and filter telemarketing leads.
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8 shrink-0"
                        aria-label="Refresh tags"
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
                        New tag
                    </Button>
                </div>
            </div>

            {/* Interactive 3-tile summary strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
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
                            Total tags
                        </p>
                        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                            {error ? "—" : total}
                        </p>
                    </div>
                    <div className="rounded-lg bg-primary/10 p-2 text-primary">
                        <TagIcon className="size-4" aria-hidden />
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setStatusFilter((prev) => (prev === "active" ? "all" : "active"))}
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
                            Active{isPageSubset ? " (page)" : ""}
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
                        setStatusFilter((prev) => (prev === "inactive" ? "all" : "inactive"))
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
                            Inactive{isPageSubset ? " (page)" : ""}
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

            <TagsListShell
                toolbar={
                    <>
                        <div className="relative w-full sm:w-64">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                aria-hidden
                            />
                            <Input
                                value={searchDraft}
                                onChange={(e) => setSearchDraft(e.target.value)}
                                placeholder="Search by name or code…"
                                aria-label="Search tags"
                                className="h-8 bg-background pr-7 pl-8 text-xs"
                            />
                            {searchDraft !== "" ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearchDraft("");
                                        setSearch("");
                                        setPagination((p) => ({ ...p, pageIndex: 0 }));
                                    }}
                                    aria-label="Clear search"
                                    className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                >
                                    <X className="size-3.5" aria-hidden />
                                </button>
                            ) : null}
                        </div>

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
                data={visibleTags}
                getRowKey={(tag) => tag.tag_id}
                isLoading={isLoading}
                error={error}
                onRefresh={() => void refresh()}
                onRowClick={openEdit}
                getRowLabel={(tag) => `Edit ${tag.tag_name}`}
                totalItems={effectiveTotal}
                pageCount={pageCount}
                pagination={pagination}
                onPaginationChange={handlePaginationChange}
                emptyIcon={isFiltered ? <SearchX /> : <TagIcon />}
                emptyTitle={
                    activeQuery
                        ? `No tags match “${activeQuery}”`
                        : statusFilter !== "all"
                          ? `No ${statusFilter} tags found`
                          : "No tags yet"
                }
                emptyDescription={
                    isFiltered
                        ? "Try adjusting your search or status filter."
                        : "Create your first tag to start labelling telemarketing leads."
                }
                emptyAction={
                    isFiltered ? (
                        <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                            Reset filters
                        </Button>
                    ) : (
                        <Button type="button" size="sm" onClick={openCreate}>
                            <Plus className="size-3.5" aria-hidden />
                            New tag
                        </Button>
                    )
                }
                cards={
                    <ul className="divide-y divide-border">
                        {visibleTags.map((tag) => (
                            <li
                                key={tag.tag_id}
                                tabIndex={0}
                                role="button"
                                aria-label={`Edit ${tag.tag_name}`}
                                onClick={(event) => {
                                    if (isRowClickIgnored(event.target)) return;
                                    openEdit(tag);
                                }}
                                onKeyDown={(event) => {
                                    if (event.key !== "Enter" && event.key !== " ") return;
                                    if (isRowClickIgnored(event.target)) return;
                                    event.preventDefault();
                                    openEdit(tag);
                                }}
                                className="flex cursor-pointer items-start justify-between gap-3 p-4 transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                            >
                                <div className="min-w-0 flex-1 space-y-1.5">
                                    <TagBadgePreview name={tag.tag_name} color={tag.color} />
                                    <p className="font-mono text-xs break-words text-muted-foreground">
                                        {tag.tag_code}
                                        {tag.color ? ` · ${tag.color}` : ""}
                                    </p>
                                    {tag.description ? (
                                        <p className="text-xs break-words text-muted-foreground">
                                            {tag.description}
                                        </p>
                                    ) : null}
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                    <TagStatus tag={tag} />
                                    <TagRowMenu
                                        tag={tag}
                                        onEdit={openEdit}
                                        onDeactivate={setConfirmDeactivate}
                                        onActivate={handleActivate}
                                    />
                                </div>
                            </li>
                        ))}
                    </ul>
                }
            />

            {/* Create / Edit Tag Dialog */}
            <Dialog
                open={dialog !== null}
                onOpenChange={(open) => {
                    if (!open && !submitting) setDialog(null);
                }}
            >
                <DialogContent className="flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[520px]">
                    <DialogHeader className="shrink-0 border-b px-6 py-4">
                        <DialogTitle className="line-clamp-1">
                            {dialog?.mode === "edit" ? "Edit tag" : "New tag"}
                        </DialogTitle>
                        <DialogDescription>
                            {dialog?.mode === "edit"
                                ? "Update the tag label, colour, or availability."
                                : "Create a colour-coded label for telemarketing leads."}
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        onSubmit={(event) => void handleSubmit(event)}
                        className="flex min-h-0 flex-1 flex-col overflow-hidden"
                    >
                        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-6 py-4">
                            {/* Live badge preview */}
                            <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/25 px-4 py-3">
                                <div className="min-w-0 space-y-1">
                                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                                        Preview
                                    </p>
                                    <TagBadgePreview
                                        name={form.tag_name.trim() || "Tag label"}
                                        color={form.color}
                                    />
                                </div>
                                <div className="flex shrink-0 flex-col items-end gap-1">
                                    <StatusPill tone={form.is_active ? "success" : "neutral"}>
                                        {form.is_active ? "Active" : "Inactive"}
                                    </StatusPill>
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                        {form.tag_code.trim() || "TAG-CODE"}
                                    </span>
                                </div>
                            </div>

                            {/* Name & Code side-by-side */}
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="grid gap-1.5">
                                    <Label htmlFor="tag-name">
                                        Name <span className="text-destructive">*</span>
                                    </Label>
                                    <Input
                                        id="tag-name"
                                        value={form.tag_name}
                                        onChange={(e) => setField("tag_name", e.target.value)}
                                        placeholder="e.g. Hot Lead"
                                        maxLength={191}
                                        disabled={submitting}
                                        aria-required="true"
                                        aria-invalid={Boolean(errors.tag_name)}
                                        aria-describedby={
                                            errors.tag_name ? "tag-name-error" : undefined
                                        }
                                    />
                                    {errors.tag_name ? (
                                        <p
                                            id="tag-name-error"
                                            className="flex items-start gap-1 text-xs text-destructive"
                                        >
                                            <AlertTriangle
                                                className="mt-px size-3.5 shrink-0"
                                                aria-hidden
                                            />
                                            {errors.tag_name}
                                        </p>
                                    ) : null}
                                </div>

                                <div className="grid gap-1.5">
                                    <Label htmlFor="tag-code">
                                        Code <span className="text-destructive">*</span>
                                    </Label>
                                    <Input
                                        id="tag-code"
                                        value={form.tag_code}
                                        onChange={(e) => setField("tag_code", e.target.value)}
                                        placeholder="e.g. HOT-LEAD"
                                        maxLength={64}
                                        disabled={submitting}
                                        className="font-mono text-xs"
                                        aria-required="true"
                                        aria-invalid={Boolean(errors.tag_code)}
                                        aria-describedby={
                                            errors.tag_code ? "tag-code-error" : undefined
                                        }
                                    />
                                    {errors.tag_code ? (
                                        <p
                                            id="tag-code-error"
                                            className="flex items-start gap-1 text-xs text-destructive"
                                        >
                                            <AlertTriangle
                                                className="mt-px size-3.5 shrink-0"
                                                aria-hidden
                                            />
                                            {errors.tag_code}
                                        </p>
                                    ) : null}
                                </div>
                            </div>

                            {/* Curated swatch palette + custom colour picker */}
                            <div className="grid gap-2">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="tag-color">Colour</Label>
                                    {form.color ? (
                                        <button
                                            type="button"
                                            onClick={() => setField("color", "")}
                                            className="text-xs text-muted-foreground hover:text-foreground"
                                        >
                                            Clear
                                        </button>
                                    ) : null}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {TAG_COLOR_PRESETS.map((preset) => {
                                        const selected =
                                            form.color.trim().toLowerCase() === preset.value;
                                        return (
                                            <button
                                                key={preset.value}
                                                type="button"
                                                disabled={submitting}
                                                aria-label={`Select ${preset.name} (${preset.value})`}
                                                aria-pressed={selected}
                                                title={preset.name}
                                                onClick={() => setField("color", preset.value)}
                                                className={cn(
                                                    "flex size-7 items-center justify-center rounded-full border transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                                    selected
                                                        ? "border-foreground ring-2 ring-ring/50"
                                                        : "border-border/60",
                                                )}
                                                style={{ backgroundColor: preset.value }}
                                            >
                                                {selected ? (
                                                    <Check
                                                        className="size-3.5 text-white drop-shadow-xs"
                                                        aria-hidden
                                                    />
                                                ) : null}
                                            </button>
                                        );
                                    })}
                                </div>
                                <div className="flex items-center gap-2 pt-0.5">
                                    <label
                                        className="relative flex size-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-border/80"
                                        style={{
                                            backgroundColor: form.color.trim() || "transparent",
                                        }}
                                        title="Pick custom colour"
                                    >
                                        <input
                                            type="color"
                                            value={pickerHex}
                                            disabled={submitting}
                                            onChange={(e) => setField("color", e.target.value)}
                                            aria-label="Custom colour picker"
                                            className="absolute inset-0 cursor-pointer opacity-0"
                                        />
                                    </label>
                                    <Input
                                        id="tag-color"
                                        value={form.color}
                                        onChange={(e) => setField("color", e.target.value)}
                                        placeholder="e.g. #3b82f6"
                                        maxLength={32}
                                        disabled={submitting}
                                        className="font-mono text-xs"
                                    />
                                </div>
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="tag-description">Description</Label>
                                <Textarea
                                    id="tag-description"
                                    value={form.description}
                                    onChange={(e) => setField("description", e.target.value)}
                                    placeholder="Describe when agents should apply this tag…"
                                    rows={3}
                                    disabled={submitting}
                                    className="min-h-[88px] resize-none"
                                />
                            </div>

                            <div className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/20 p-3">
                                <div className="grid gap-0.5">
                                    <Label htmlFor="tag-active">Active</Label>
                                    <p className="text-xs text-muted-foreground">
                                        Inactive tags stay on past leads but cannot be picked for new
                                        ones.
                                    </p>
                                </div>
                                <Switch
                                    id="tag-active"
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
                                {dialog?.mode === "edit" ? "Save changes" : "Create tag"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Deactivate Confirmation */}
            <AlertDialog
                open={confirmDeactivate !== null}
                onOpenChange={(open) => {
                    if (!open && !deactivating) setConfirmDeactivate(null);
                }}
            >
                <AlertDialogContent size="sm" className="w-[95vw] rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Deactivate tag?</AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="space-y-2 text-sm text-muted-foreground">
                                {confirmDeactivate ? (
                                    <div>
                                        <TagBadgePreview
                                            name={confirmDeactivate.tag_name}
                                            color={confirmDeactivate.color}
                                        />
                                    </div>
                                ) : null}
                                <p>
                                    This tag will no longer be offered for new leads. Leads already
                                    carrying it will keep it.
                                </p>
                            </div>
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
