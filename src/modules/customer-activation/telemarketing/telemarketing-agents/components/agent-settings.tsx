"use client";

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import {
    AlertTriangle,
    Check,
    ChevronsUpDown,
    Loader2,
    MoreHorizontal,
    Pencil,
    PhoneCall,
    Plus,
    Power,
    PowerOff,
    RefreshCw,
    RotateCcw,
    Search,
    SearchX,
    UserCheck,
    UserPlus,
    Users,
    UserX,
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
    Command,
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
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
    AgentsListShell,
    DEFAULT_PAGE_SIZE_OPTIONS,
    type AgentListColumn,
} from "./agents-list-shell";
import { StatusPill } from "./status-pill";
import type { UserOption } from "../types/agent.schema";
import type { AgentView } from "../services/agent-service";
import type { AgentStatusFilter } from "../providers/agent-provider";
import { useAgents } from "../hooks/use-agents";
import { useUserOptions } from "../hooks/use-user-options";

const ROWS_STORAGE_KEY = "tm.agents.rows";
const DEFAULT_PAGE_SIZE = 10;
const TARGET_PRESETS = [20, 30, 50, 80] as const;

const flagOn = (v: AgentView["is_active"]) => Number(v) === 1;

function initialsOf(name: string): string {
    return (
        name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() ?? "")
            .join("") || "?"
    );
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

function AgentStatus({ agent }: { agent: AgentView }) {
    return flagOn(agent.is_active) ? (
        <StatusPill tone="success">Active</StatusPill>
    ) : (
        <StatusPill tone="neutral">Inactive</StatusPill>
    );
}

function AgentRowMenu({
    agent,
    onEdit,
    onDeactivate,
    onActivate,
}: {
    agent: AgentView;
    onEdit: (agent: AgentView) => void;
    onDeactivate: (agent: AgentView) => void;
    onActivate: (agent: AgentView) => void;
}) {
    const active = flagOn(agent.is_active);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0"
                    data-no-row-click
                    aria-label={`Actions for ${agent.display_name}`}
                >
                    <MoreHorizontal className="size-4" aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[170px]">
                <DropdownMenuItem onClick={() => onEdit(agent)}>
                    <Pencil className="mr-2 size-3.5" aria-hidden />
                    Edit
                </DropdownMenuItem>
                {active ? (
                    <DropdownMenuItem onClick={() => onDeactivate(agent)}>
                        <PowerOff className="mr-2 size-3.5" aria-hidden />
                        Deactivate
                    </DropdownMenuItem>
                ) : (
                    <DropdownMenuItem onClick={() => onActivate(agent)}>
                        <Power className="mr-2 size-3.5" aria-hidden />
                        Activate
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

interface FormState {
    display_name: string;
    daily_call_target: string;
    is_active: boolean;
}

type FormErrors = Partial<Record<"user_id" | keyof FormState, string>>;

const EMPTY_FORM: FormState = { display_name: "", daily_call_target: "", is_active: true };

/**
 * Single-user searchable picker. Portalled `PopoverContent` adds zero layout
 * height to the dialog; `DialogContent` ignores pointer-downs inside `[data-user-picker]`.
 */
function UserCombobox({
    value,
    onPick,
    error,
    disabled,
}: {
    value: UserOption | null;
    onPick: (user: UserOption) => void;
    error?: string;
    disabled?: boolean;
}) {
    const panelId = useId();
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [highlighted, setHighlighted] = useState("");
    const { options, isSearching, isLoadingMore, loadMore } = useUserOptions(search, open);

    const activeUserId =
        highlighted && options.some((user) => String(user.user_id) === highlighted)
            ? highlighted
            : options[0]
              ? String(options[0].user_id)
              : "";

    const pick = (userId: string) => {
        const user = options.find((option) => String(option.user_id) === userId) ?? options[0];
        if (!user) return;
        onPick(user);
        setOpen(false);
    };

    const triggerLabel = value ? value.name : "Search existing users…";
    const triggerTitle = value
        ? value.email
            ? `${value.name} — ${value.email}`
            : value.name
        : "Search existing users…";

    return (
        <div className="grid gap-1.5">
            <Label>
                User <span className="text-destructive">*</span>
            </Label>
            <Popover open={open} onOpenChange={setOpen} modal={true}>
                <PopoverTrigger asChild>
                    <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        disabled={disabled}
                        aria-expanded={open}
                        aria-controls={open ? panelId : undefined}
                        aria-invalid={Boolean(error)}
                        className="h-9 w-full justify-between px-3 text-sm font-normal"
                    >
                        <span
                            className={cn(
                                "min-w-0 flex-1 truncate text-left",
                                !value && "text-muted-foreground",
                            )}
                            title={triggerTitle}
                        >
                            {triggerLabel}
                        </span>
                        {isSearching ? (
                            <Loader2
                                className="ml-1.5 size-3.5 shrink-0 animate-spin opacity-50"
                                aria-hidden
                            />
                        ) : (
                            <ChevronsUpDown
                                className="ml-1.5 size-3.5 shrink-0 opacity-50"
                                aria-hidden
                            />
                        )}
                    </Button>
                </PopoverTrigger>
                <PopoverContent
                    align="start"
                    sideOffset={4}
                    data-user-picker
                    className="pointer-events-auto w-(--radix-popover-trigger-width) min-w-[260px] p-0"
                >
                    <Command
                        id={panelId}
                        shouldFilter={false}
                        value={activeUserId}
                        onValueChange={setHighlighted}
                    >
                        <CommandInput
                            placeholder="Search users…"
                            value={search}
                            onValueChange={setSearch}
                            autoFocus
                            onKeyDown={(event) => {
                                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                                event.preventDefault();
                                event.stopPropagation();
                                pick(activeUserId);
                            }}
                        />
                        <CommandList
                            className="max-h-64 overflow-y-auto overscroll-contain"
                            aria-busy={isSearching || isLoadingMore}
                            onWheel={(event) => event.stopPropagation()}
                            onScroll={(event) => {
                                const list = event.currentTarget;
                                if (list.scrollHeight - list.scrollTop - list.clientHeight < 48) {
                                    loadMore();
                                }
                            }}
                        >
                            {options.length === 0 ? (
                                <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                                    {isSearching ? "Searching users…" : "No users found."}
                                </div>
                            ) : (
                                <CommandGroup>
                                    {options.map((user) => {
                                        const isSelected = value?.user_id === user.user_id;
                                        return (
                                            <CommandItem
                                                key={user.user_id}
                                                value={String(user.user_id)}
                                                onSelect={() => pick(String(user.user_id))}
                                            >
                                                <Check
                                                    className={cn(
                                                        "mr-2 size-4 shrink-0",
                                                        isSelected ? "opacity-100" : "opacity-0",
                                                    )}
                                                    aria-hidden
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <span className="block truncate" title={user.name}>
                                                        {user.name}
                                                    </span>
                                                    {user.email ? (
                                                        <span
                                                            className="block truncate text-xs text-muted-foreground"
                                                            title={user.email}
                                                        >
                                                            {user.email}
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </CommandItem>
                                        );
                                    })}
                                </CommandGroup>
                            )}
                            {isLoadingMore ? (
                                <p
                                    className="px-3 py-2 text-center text-xs text-muted-foreground"
                                    role="status"
                                >
                                    Loading more…
                                </p>
                            ) : null}
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>
            {error ? (
                <p className="flex items-start gap-1 text-xs text-destructive">
                    <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
                    {error}
                </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
                Links an existing VOS user without creating a new account.
            </p>
        </div>
    );
}

export function AgentSettings() {
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(() => {
        if (typeof window !== "undefined") {
            try {
                const raw = window.localStorage.getItem(ROWS_STORAGE_KEY);
                const parsed = raw ? Number(raw) : NaN;
                if ((DEFAULT_PAGE_SIZE_OPTIONS as readonly number[]).includes(parsed)) {
                    return parsed;
                }
            } catch {
                // Ignore storage access errors in restricted contexts.
            }
        }
        return DEFAULT_PAGE_SIZE;
    });
    const [searchDraft, setSearchDraft] = useState("");
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<AgentStatusFilter>("all");

    const { agents, total, isLoading, error, refresh, registerAgent, updateAgent, deactivateAgent } =
        useAgents({ page, limit: pageSize, search, status });

    const [collectionTotal, setCollectionTotal] = useState(0);

    useEffect(() => {
        if (searchDraft === search) return;
        const timer = setTimeout(() => {
            if (search.trim() === "" && searchDraft.trim() !== "" && status === "all") {
                setCollectionTotal(total);
            }
            setSearch(searchDraft);
            setPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchDraft, search, status, total]);

    const [dialog, setDialog] = useState<
        { mode: "create" } | { mode: "edit"; agent: AgentView } | null
    >(null);
    const [form, setForm] = useState<FormState>(EMPTY_FORM);
    const [errors, setErrors] = useState<FormErrors>({});
    const [submitting, setSubmitting] = useState(false);
    const [deactivating, setDeactivating] = useState(false);
    const [confirmDeactivate, setConfirmDeactivate] = useState<AgentView | null>(null);
    const [selectedUser, setSelectedUser] = useState<UserOption | null>(null);

    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const hasCommittedFilter = search.trim() !== "" || status !== "all";
    const isFiltered = searchDraft.trim() !== "" || hasCommittedFilter;

    const openCreate = useCallback(() => {
        setForm({ ...EMPTY_FORM });
        setErrors({});
        setSelectedUser(null);
        setDialog({ mode: "create" });
    }, []);

    const openEdit = useCallback((agent: AgentView) => {
        setForm({
            display_name: agent.display_name,
            daily_call_target: agent.daily_call_target == null ? "" : String(agent.daily_call_target),
            is_active: flagOn(agent.is_active),
        });
        setErrors({});
        setDialog({ mode: "edit", agent });
    }, []);

    const handleActivate = useCallback(
        (agent: AgentView) => {
            void updateAgent(agent.agent_id, { is_active: true });
        },
        [updateAgent],
    );

    const handlePaginationChange = useCallback(
        ({ pageIndex, pageSize: nextSize }: { pageIndex: number; pageSize: number }) => {
            if (nextSize !== pageSize) {
                try {
                    window.localStorage.setItem(ROWS_STORAGE_KEY, String(nextSize));
                } catch {
                    // Ignore storage write errors.
                }
                setPageSize(nextSize);
                setPage(1);
            } else {
                setPage(pageIndex + 1);
            }
        },
        [pageSize],
    );

    const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
        setForm((prev) => ({ ...prev, [key]: value }));
        setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    };

    const validate = (): boolean => {
        const next: FormErrors = {};
        if (dialog?.mode === "create" && !selectedUser) next.user_id = "Pick a user to register.";
        if (!form.display_name.trim()) next.display_name = "Enter a display name.";
        if (form.daily_call_target.trim()) {
            const n = Number(form.daily_call_target);
            if (!Number.isInteger(n) || n < 0) {
                next.daily_call_target = "Enter a whole number, 0 or more.";
            }
        }
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!dialog || submitting || !validate()) return;
        setSubmitting(true);
        const target = form.daily_call_target.trim();
        const ok =
            dialog.mode === "create"
                ? await registerAgent({
                      user_id: selectedUser!.user_id,
                      display_name: form.display_name.trim(),
                      daily_call_target: target === "" ? null : Number(target),
                  })
                : await updateAgent(dialog.agent.agent_id, {
                      display_name: form.display_name.trim(),
                      daily_call_target: target === "" ? null : Number(target),
                      is_active: form.is_active,
                  });
        setSubmitting(false);
        if (ok) setDialog(null);
    };

    const handleDeactivate = async (event: { preventDefault: () => void }) => {
        event.preventDefault();
        if (!confirmDeactivate || deactivating) return;
        setDeactivating(true);
        const ok = await deactivateAgent(confirmDeactivate.agent_id);
        setDeactivating(false);
        if (ok) setConfirmDeactivate(null);
    };

    const handleStatusChange = (next: AgentStatusFilter) => {
        if (status === "all" && next !== "all" && search.trim() === "") {
            setCollectionTotal(total);
        }
        setStatus(next);
        setPage(1);
    };

    const clearSearch = () => {
        setSearchDraft("");
        setSearch("");
        setPage(1);
    };

    const resetFilters = () => {
        setSearchDraft("");
        setSearch("");
        setStatus("all");
        setPage(1);
    };

    const columns: AgentListColumn<AgentView>[] = useMemo(
        () => [
            {
                id: "display_name",
                header: "Agent",
                cell: (agent) => (
                    <div className="flex max-w-72 items-center gap-2.5">
                        <span
                            aria-hidden="true"
                            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                        >
                            {initialsOf(agent.display_name)}
                        </span>
                        <div className="min-w-0">
                            <span
                                className="block truncate font-medium text-foreground"
                                title={agent.display_name}
                            >
                                {agent.display_name}
                            </span>
                            <span
                                className="block truncate text-xs text-muted-foreground"
                                title={agent.user_email ?? undefined}
                            >
                                {agent.user_email ?? "No email"}
                            </span>
                        </div>
                    </div>
                ),
            },
            {
                id: "agent_code",
                header: "Code",
                cell: (agent) => (
                    <span
                        className="block max-w-40 truncate font-mono text-xs tabular-nums text-muted-foreground"
                        title={agent.agent_code}
                    >
                        {agent.agent_code}
                    </span>
                ),
            },
            {
                id: "daily_call_target",
                header: "Daily target",
                headerClassName: "text-right",
                cellClassName: "text-right",
                cell: (agent) =>
                    agent.daily_call_target != null ? (
                        <span className="inline-flex items-baseline justify-end gap-1 tabular-nums">
                            <span className="font-medium text-foreground">
                                {agent.daily_call_target}
                            </span>
                            <span className="text-xs text-muted-foreground">/ day</span>
                        </span>
                    ) : (
                        <span className="text-muted-foreground">—</span>
                    ),
            },
            {
                id: "is_active",
                header: "Status",
                cell: (agent) => <AgentStatus agent={agent} />,
            },
            {
                id: "actions",
                header: "Actions",
                headerClassName: "text-right",
                cellClassName: "text-right",
                cell: (agent) => (
                    <AgentRowMenu
                        agent={agent}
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
    const emptyIcon = activeQuery || status !== "all" ? <SearchX /> : <UserPlus />;
    const emptyTitle = activeQuery
        ? `No agents match “${activeQuery}”`
        : status !== "all"
          ? `No ${status === "active" ? "active" : "inactive"} agents`
          : "No agents yet";
    const emptyDescription = activeQuery
        ? "Check the spelling, or clear the search to see every agent."
        : status !== "all"
          ? "Nothing in this status. Click Total agents or reset to see everyone."
          : "Register an existing user to start assigning telemarketing work.";
    const emptyAction = activeQuery ? (
        <Button type="button" variant="outline" size="sm" onClick={clearSearch}>
            Clear search
        </Button>
    ) : status !== "all" ? (
        <Button type="button" variant="outline" size="sm" onClick={() => handleStatusChange("all")}>
            Show all agents
        </Button>
    ) : (
        <Button type="button" size="sm" onClick={openCreate}>
            <Plus className="size-3.5" aria-hidden />
            Register agent
        </Button>
    );

    const activeCount = useMemo(() => agents.filter((a) => flagOn(a.is_active)).length, [agents]);
    const inactiveCount = agents.length - activeCount;
    const isPageSubset = total > agents.length;
    const totalDisplay =
        status !== "all" && collectionTotal > 0 ? collectionTotal : total;
    const canSubmit =
        !submitting &&
        form.display_name.trim().length > 0 &&
        (dialog?.mode === "edit" || selectedUser !== null);

    return (
        <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5 p-2 sm:p-4">
            {/* Anchored page header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                    <h1 className="text-xl font-semibold tracking-tight">Agents</h1>
                    <p className="text-sm text-muted-foreground">
                        Register telemarketing agents, set daily call targets, and manage
                        availability.
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8 shrink-0"
                        aria-label="Refresh agents"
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
                        Register agent
                    </Button>
                </div>
            </div>

            {/* Interactive 3-tile summary strip (single status filter — no duplicate dropdown) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                    type="button"
                    onClick={() => handleStatusChange("all")}
                    aria-pressed={status === "all"}
                    className={cn(
                        "flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-left shadow-xs transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        status === "all"
                            ? "border-primary/40 ring-1 ring-primary/30"
                            : "border-border/60",
                    )}
                >
                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Total agents
                        </p>
                        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                            {error ? "—" : totalDisplay}
                        </p>
                    </div>
                    <div className="rounded-lg bg-primary/10 p-2 text-primary">
                        <Users className="size-4" aria-hidden />
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => handleStatusChange(status === "active" ? "all" : "active")}
                    aria-pressed={status === "active"}
                    className={cn(
                        "flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-left shadow-xs transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        status === "active"
                            ? "border-primary/40 ring-1 ring-primary/30"
                            : "border-border/60",
                    )}
                >
                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Active{isPageSubset && status === "all" ? " (page)" : ""}
                        </p>
                        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                            {error ? "—" : status === "active" ? total : activeCount}
                        </p>
                    </div>
                    <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-600 dark:text-emerald-400">
                        <UserCheck className="size-4" aria-hidden />
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => handleStatusChange(status === "inactive" ? "all" : "inactive")}
                    aria-pressed={status === "inactive"}
                    className={cn(
                        "flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-left shadow-xs transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        status === "inactive"
                            ? "border-primary/40 ring-1 ring-primary/30"
                            : "border-border/60",
                    )}
                >
                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Inactive{isPageSubset && status === "all" ? " (page)" : ""}
                        </p>
                        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-muted-foreground">
                            {error ? "—" : status === "inactive" ? total : inactiveCount}
                        </p>
                    </div>
                    <div className="rounded-lg bg-muted p-2 text-muted-foreground">
                        <UserX className="size-4" aria-hidden />
                    </div>
                </button>
            </div>

            <AgentsListShell
                toolbar={
                    <>
                        <div className="relative w-full sm:w-64">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                aria-hidden
                            />
                            <Input
                                value={searchDraft}
                                onChange={(event) => setSearchDraft(event.target.value)}
                                placeholder="Search by name, code, or email…"
                                aria-label="Search agents"
                                className="h-8 bg-background pr-7 pl-8 text-xs"
                            />
                            {searchDraft !== "" ? (
                                <button
                                    type="button"
                                    onClick={clearSearch}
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
                data={agents}
                getRowKey={(agent) => agent.agent_id}
                isLoading={isLoading}
                error={error}
                onRefresh={() => void refresh()}
                onRowClick={openEdit}
                getRowLabel={(agent) => `Edit ${agent.display_name}`}
                totalItems={total}
                pageCount={pageCount}
                pagination={{ pageIndex: page - 1, pageSize }}
                onPaginationChange={handlePaginationChange}
                emptyIcon={emptyIcon}
                emptyTitle={emptyTitle}
                emptyDescription={emptyDescription}
                emptyAction={emptyAction}
                cards={
                    <ul className="divide-y divide-border">
                        {agents.map((agent) => (
                            <li
                                key={agent.agent_id}
                                tabIndex={0}
                                role="button"
                                aria-label={`Edit ${agent.display_name}`}
                                onClick={(event) => {
                                    if (isRowClickIgnored(event.target)) return;
                                    openEdit(agent);
                                }}
                                onKeyDown={(event) => {
                                    if (event.key !== "Enter" && event.key !== " ") return;
                                    if (isRowClickIgnored(event.target)) return;
                                    event.preventDefault();
                                    openEdit(agent);
                                }}
                                className="flex cursor-pointer items-start justify-between gap-3 p-4 transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                            >
                                <div className="flex min-w-0 items-start gap-2.5">
                                    <span
                                        aria-hidden="true"
                                        className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                                    >
                                        {initialsOf(agent.display_name)}
                                    </span>
                                    <div className="min-w-0 space-y-0.5">
                                        <p className="font-medium break-words">
                                            {agent.display_name}
                                        </p>
                                        <p className="font-mono text-xs break-words text-muted-foreground">
                                            {agent.agent_code}
                                        </p>
                                        {agent.user_email ? (
                                            <p className="text-xs break-words text-muted-foreground">
                                                {agent.user_email}
                                            </p>
                                        ) : null}
                                        <p className="text-xs tabular-nums text-muted-foreground">
                                            Daily target:{" "}
                                            {agent.daily_call_target != null
                                                ? `${agent.daily_call_target} / day`
                                                : "—"}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                    <AgentStatus agent={agent} />
                                    <AgentRowMenu
                                        agent={agent}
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

            {/* Register / Edit Agent Dialog */}
            <Dialog
                open={dialog !== null}
                onOpenChange={(open) => {
                    if (!open && !submitting) setDialog(null);
                }}
            >
                <DialogContent
                    className="flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[500px]"
                    onPointerDownOutside={(event) => {
                        const target = event.target;
                        if (target instanceof Element && target.closest("[data-user-picker]")) {
                            event.preventDefault();
                        }
                    }}
                >
                    <DialogHeader className="shrink-0 border-b px-6 py-4">
                        <DialogTitle className="line-clamp-1">
                            {dialog?.mode === "edit" ? "Edit agent" : "Register agent"}
                        </DialogTitle>
                        <DialogDescription>
                            {dialog?.mode === "edit"
                                ? "Update display name, daily call target, or availability."
                                : "Link an existing VOS user as a telemarketing agent."}
                        </DialogDescription>
                    </DialogHeader>
                    <form
                        onSubmit={(event) => void handleSubmit(event)}
                        className="flex min-h-0 flex-1 flex-col overflow-hidden"
                    >
                        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-6 py-4">
                            {dialog?.mode === "edit" ? (
                                <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/25 px-3.5 py-2.5">
                                    <span
                                        aria-hidden="true"
                                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                                    >
                                        {initialsOf(dialog.agent.display_name)}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate font-mono text-xs text-muted-foreground">
                                            {dialog.agent.agent_code}
                                        </p>
                                        <p
                                            className="truncate text-xs text-muted-foreground"
                                            title={dialog.agent.user_email ?? undefined}
                                        >
                                            {dialog.agent.user_email ?? "No linked email"}
                                        </p>
                                    </div>
                                    <StatusPill tone={form.is_active ? "success" : "neutral"}>
                                        {form.is_active ? "Active" : "Inactive"}
                                    </StatusPill>
                                </div>
                            ) : (
                                <UserCombobox
                                    value={selectedUser}
                                    error={errors.user_id}
                                    disabled={submitting}
                                    onPick={(user) => {
                                        setSelectedUser(user);
                                        setErrors((prev) => ({ ...prev, user_id: undefined }));
                                        setForm((prev) =>
                                            prev.display_name.trim()
                                                ? prev
                                                : { ...prev, display_name: user.name },
                                        );
                                    }}
                                />
                            )}

                            <div className="grid gap-1.5">
                                <Label htmlFor="agent-name">
                                    Display name <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="agent-name"
                                    value={form.display_name}
                                    onChange={(e) => setField("display_name", e.target.value)}
                                    placeholder="e.g. Maria Santos"
                                    maxLength={191}
                                    disabled={submitting}
                                    aria-required="true"
                                    aria-invalid={Boolean(errors.display_name)}
                                    aria-describedby={
                                        errors.display_name ? "agent-name-error" : undefined
                                    }
                                />
                                {errors.display_name ? (
                                    <p
                                        id="agent-name-error"
                                        className="flex items-start gap-1 text-xs text-destructive"
                                    >
                                        <AlertTriangle
                                            className="mt-px size-3.5 shrink-0"
                                            aria-hidden
                                        />
                                        {errors.display_name}
                                    </p>
                                ) : null}
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="agent-target">Daily call target</Label>
                                <div className="relative">
                                    <PhoneCall
                                        className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                                        aria-hidden
                                    />
                                    <Input
                                        id="agent-target"
                                        value={form.daily_call_target}
                                        onChange={(e) =>
                                            setField("daily_call_target", e.target.value)
                                        }
                                        placeholder="Optional — e.g. 40"
                                        inputMode="numeric"
                                        disabled={submitting}
                                        className="pl-9 tabular-nums"
                                        aria-invalid={Boolean(errors.daily_call_target)}
                                        aria-describedby={
                                            errors.daily_call_target
                                                ? "agent-target-error"
                                                : undefined
                                        }
                                    />
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    {TARGET_PRESETS.map((preset) => {
                                        const active = form.daily_call_target.trim() === String(preset);
                                        return (
                                            <button
                                                key={preset}
                                                type="button"
                                                disabled={submitting}
                                                onClick={() =>
                                                    setField("daily_call_target", String(preset))
                                                }
                                                className={cn(
                                                    "rounded-md border px-2 py-0.5 text-xs tabular-nums transition-colors",
                                                    active
                                                        ? "border-primary/40 bg-primary/10 text-primary"
                                                        : "border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground",
                                                )}
                                            >
                                                {preset} / day
                                            </button>
                                        );
                                    })}
                                    {form.daily_call_target ? (
                                        <button
                                            type="button"
                                            disabled={submitting}
                                            onClick={() => setField("daily_call_target", "")}
                                            className="px-1.5 text-xs text-muted-foreground hover:text-foreground"
                                        >
                                            Clear
                                        </button>
                                    ) : null}
                                </div>
                                {errors.daily_call_target ? (
                                    <p
                                        id="agent-target-error"
                                        className="flex items-start gap-1 text-xs text-destructive"
                                    >
                                        <AlertTriangle
                                            className="mt-px size-3.5 shrink-0"
                                            aria-hidden
                                        />
                                        {errors.daily_call_target}
                                    </p>
                                ) : null}
                            </div>

                            {dialog?.mode === "edit" ? (
                                <div className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/20 p-3">
                                    <div className="grid gap-0.5">
                                        <Label htmlFor="agent-active">Active</Label>
                                        <p className="text-xs text-muted-foreground">
                                            Inactive agents stop receiving new work. Past leads and
                                            activities stay linked.
                                        </p>
                                    </div>
                                    <Switch
                                        id="agent-active"
                                        checked={form.is_active}
                                        disabled={submitting}
                                        onCheckedChange={(checked) => setField("is_active", checked)}
                                    />
                                </div>
                            ) : null}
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
                                {dialog?.mode === "edit" ? "Save changes" : "Register agent"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <AlertDialog
                open={confirmDeactivate !== null}
                onOpenChange={(open) => {
                    if (!open && !deactivating) setConfirmDeactivate(null);
                }}
            >
                <AlertDialogContent size="sm" className="w-[95vw] rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Deactivate agent?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {confirmDeactivate
                                ? `"${confirmDeactivate.display_name}" stops receiving new work. Past leads and activities stay linked. You can turn the agent back on from Edit.`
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
