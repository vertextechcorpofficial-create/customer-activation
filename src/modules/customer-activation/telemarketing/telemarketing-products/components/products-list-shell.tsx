"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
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

export const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

export interface ProductListColumn<T> {
    id: string;
    header: ReactNode;
    headerClassName?: string;
    cellClassName?: string;
    cell: (row: T) => ReactNode;
}

export interface ProductsListShellProps<T> {
    columns: ProductListColumn<T>[];
    data: T[];
    getRowKey: (row: T) => string | number;
    toolbar?: ReactNode;
    isLoading?: boolean;
    error?: string | null;
    onRefresh?: () => void;
    cards?: ReactNode;
    emptyIcon?: ReactNode;
    emptyTitle?: string;
    emptyDescription?: string;
    emptyAction?: ReactNode;
    totalItems: number;
    pageCount: number;
    pagination: { pageIndex: number; pageSize: number };
    onPaginationChange: (pagination: { pageIndex: number; pageSize: number }) => void;
    onRowClick?: (row: T) => void;
    getRowLabel?: (row: T) => string;
    pageSizeOptions?: readonly number[];
}

function isRowClickIgnored(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return (
        target.closest(
            "a,button,input,select,textarea,[role='menuitem'],[role='menu'],[role='dialog'],[data-no-row-click]",
        ) !== null
    );
}

export function ProductsListShell<T>({
    columns,
    data,
    getRowKey,
    toolbar,
    isLoading = false,
    error,
    onRefresh,
    cards,
    emptyIcon,
    emptyTitle = "No products yet",
    emptyDescription,
    emptyAction,
    totalItems,
    pageCount,
    pagination,
    onPaginationChange,
    onRowClick,
    getRowLabel,
    pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
}: ProductsListShellProps<T>) {
    const safePageCount = Math.max(1, pageCount);
    const currentPage = Math.min(safePageCount, pagination.pageIndex + 1);
    const [pageInput, setPageInput] = useState(String(currentPage));

    useEffect(() => {
        setPageInput(String(currentPage));
    }, [currentPage]);

    const commitPageInput = () => {
        const parsed = Number.parseInt(pageInput.trim(), 10);
        if (Number.isNaN(parsed)) {
            setPageInput(String(currentPage));
            return;
        }
        const clamped = Math.min(safePageCount, Math.max(1, parsed));
        setPageInput(String(clamped));
        if (clamped - 1 !== pagination.pageIndex) {
            onPaginationChange({ ...pagination, pageIndex: clamped - 1 });
        }
    };

    const startItem = totalItems === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
    const endItem = Math.min(totalItems, (pagination.pageIndex + 1) * pagination.pageSize);
    const showEmpty = !isLoading && !error && data.length === 0;

    return (
        <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
            {toolbar ? (
                <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
                    {toolbar}
                </div>
            ) : null}

            {error ? (
                <div className="p-4">
                    <Alert variant="destructive">
                        <AlertTitle>Could not load products</AlertTitle>
                        <AlertDescription>
                            <p>{error}</p>
                            {onRefresh ? (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="mt-2 h-8 gap-1.5 text-xs"
                                    onClick={onRefresh}
                                >
                                    <RefreshCw className="size-3.5" aria-hidden />
                                    Retry
                                </Button>
                            ) : null}
                        </AlertDescription>
                    </Alert>
                </div>
            ) : null}

            {/* Desktop table */}
            <div className="hidden md:block">
                <Table className="[&_th:first-child]:pl-4 [&_td:first-child]:pl-4 [&_th:last-child]:pr-4 [&_td:last-child]:pr-4">
                    <TableHeader>
                        <TableRow className="bg-muted/35 hover:bg-muted/35">
                            {columns.map((column) => (
                                <TableHead
                                    key={column.id}
                                    className={cn(
                                        "h-auto py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground",
                                        column.headerClassName,
                                    )}
                                >
                                    {column.header}
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {isLoading && data.length === 0 ? (
                            Array.from({ length: 5 }).map((_, idx) => (
                                <TableRow key={idx} className="hover:bg-transparent">
                                    <TableCell colSpan={columns.length} className="py-3">
                                        <Skeleton className="h-5 w-full" />
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : showEmpty ? (
                            <TableRow className="hover:bg-transparent">
                                <TableCell colSpan={columns.length} className="py-10">
                                    <Empty>
                                        <EmptyHeader>
                                            {emptyIcon ? <EmptyMedia variant="icon">{emptyIcon}</EmptyMedia> : null}
                                            <EmptyTitle>{emptyTitle}</EmptyTitle>
                                            {emptyDescription ? (
                                                <EmptyDescription>{emptyDescription}</EmptyDescription>
                                            ) : null}
                                        </EmptyHeader>
                                        {emptyAction ? <EmptyContent>{emptyAction}</EmptyContent> : null}
                                    </Empty>
                                </TableCell>
                            </TableRow>
                        ) : (
                            data.map((row) => (
                                <TableRow
                                    key={getRowKey(row)}
                                    tabIndex={onRowClick ? 0 : undefined}
                                    role={onRowClick ? "button" : undefined}
                                    aria-label={onRowClick && getRowLabel ? getRowLabel(row) : undefined}
                                    onClick={
                                        onRowClick
                                            ? (event) => {
                                                  if (isRowClickIgnored(event.target)) return;
                                                  onRowClick(row);
                                              }
                                            : undefined
                                    }
                                    onKeyDown={
                                        onRowClick
                                            ? (event) => {
                                                  if (event.key !== "Enter" && event.key !== " ") return;
                                                  if (isRowClickIgnored(event.target)) return;
                                                  event.preventDefault();
                                                  onRowClick(row);
                                              }
                                            : undefined
                                    }
                                    className={cn(
                                        "transition-colors hover:bg-muted/30",
                                        onRowClick &&
                                            "cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                                    )}
                                >
                                    {columns.map((column) => (
                                        <TableCell key={column.id} className={cn("py-3", column.cellClassName)}>
                                            {column.cell(row)}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>

            {/* Mobile card fallback */}
            <div className="md:hidden">
                {isLoading && data.length === 0 ? (
                    <div className="space-y-2 p-3">
                        {Array.from({ length: 5 }).map((_, idx) => (
                            <Skeleton key={idx} className="h-24 w-full rounded-lg" />
                        ))}
                    </div>
                ) : showEmpty ? (
                    <div className="p-6">
                        <Empty>
                            <EmptyHeader>
                                {emptyIcon ? <EmptyMedia variant="icon">{emptyIcon}</EmptyMedia> : null}
                                <EmptyTitle>{emptyTitle}</EmptyTitle>
                                {emptyDescription ? (
                                    <EmptyDescription>{emptyDescription}</EmptyDescription>
                                ) : null}
                            </EmptyHeader>
                            {emptyAction ? <EmptyContent>{emptyAction}</EmptyContent> : null}
                        </Empty>
                    </div>
                ) : (
                    cards
                )}
            </div>

            {/* Uniform pagination footer */}
            {!error && totalItems > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-4 py-2.5">
                    <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
                        Showing {startItem}–{endItem} of {totalItems}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5">
                            <span className="text-xs text-muted-foreground">Rows per page</span>
                            <Select
                                value={String(pagination.pageSize)}
                                onValueChange={(next) => {
                                    const size = Number(next);
                                    if (!Number.isFinite(size)) return;
                                    onPaginationChange({ pageIndex: 0, pageSize: size });
                                }}
                            >
                                <SelectTrigger
                                    aria-label="Rows per page"
                                    className="h-8 w-[72px] px-2 text-xs tabular-nums"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="max-h-60">
                                    {pageSizeOptions.map((size) => (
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
                                disabled={pagination.pageIndex <= 0 || isLoading}
                                onClick={() =>
                                    onPaginationChange({
                                        ...pagination,
                                        pageIndex: Math.max(0, pagination.pageIndex - 1),
                                    })
                                }
                            >
                                <ChevronLeft className="size-3.5" aria-hidden />
                            </Button>
                            <Input
                                aria-label="Page number"
                                inputMode="numeric"
                                value={pageInput}
                                disabled={safePageCount <= 1 || isLoading}
                                onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ""))}
                                onBlur={commitPageInput}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        commitPageInput();
                                    }
                                }}
                                className="h-8 w-12 text-center text-xs tabular-nums"
                            />
                            <span className="text-xs tabular-nums text-muted-foreground">
                                of {safePageCount}
                            </span>
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="size-8"
                                aria-label="Next page"
                                disabled={pagination.pageIndex >= safePageCount - 1 || isLoading}
                                onClick={() =>
                                    onPaginationChange({
                                        ...pagination,
                                        pageIndex: Math.min(safePageCount - 1, pagination.pageIndex + 1),
                                    })
                                }
                            >
                                <ChevronRight className="size-3.5" aria-hidden />
                            </Button>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
