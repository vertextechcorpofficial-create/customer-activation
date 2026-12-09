"use client";

import { useState } from "react";
import { GripVertical, Image as ImageIcon, Lock, LockOpen, Shapes, Trash2, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CampaignNode } from "./schema";
import type { CampaignDocStore } from "./store";
import { campaignNodeText } from "./CampaignCardNode";

function campaignLayerLabel(node: CampaignNode): string {
    if (node.type === "text") {
        const text = campaignNodeText(node).trim().slice(0, 28);
        if (text.length > 0) return text;
        return "Text";
    }
    if (node.type === "image") {
        const alt = typeof node.props.alt === "string" && node.props.alt.trim() !== "" ? node.props.alt.trim().slice(0, 24) : "no alt text";
        return `Image · ${alt}`;
    }
    const shape = typeof node.props.shape === "string" ? node.props.shape : "shape";
    return `Shape · ${shape}`;
}

function campaignLayerIcon(node: CampaignNode) {
    if (node.type === "text") return Type;
    if (node.type === "image") return ImageIcon;
    return Shapes;
}

export function CampaignLayersPanel({ store }: { readonly store: CampaignDocStore }) {
    const nodes = store((state) => state.nodes);
    const pages = store((state) => state.pages);
    const activePageId = store((state) => state.activePageId);
    const selection = store((state) => state.selection);
    const selectNodes = store((state) => state.selectNodes);
    const removeNode = store((state) => state.removeNode);
    const setLocked = store((state) => state.setLocked);
    const reorderNode = store((state) => state.reorderNode);
    const reorderNodeTo = store((state) => state.reorderNodeTo);
    const beginGesture = store((state) => state.beginGesture);
    const endGesture = store((state) => state.endGesture);
    const [filter, setFilter] = useState("");
    const [draggedId, setDraggedId] = useState<string | null>(null);
    const [dropTargetId, setDropTargetId] = useState<string | null>(null);
    const [dropAfter, setDropAfter] = useState(false);

    const page = pages.find((candidate) => candidate.id === activePageId) ?? null;
    const rootIds = page?.rootIds ?? [];
    const rows = rootIds
        .map((id) => nodes[id])
        .filter((node): node is CampaignNode => node !== undefined)
        .sort((a, b) => b.z - a.z);

    const query = filter.trim().toLowerCase();
    const visible = query === "" ? rows : rows.filter((node) => campaignLayerLabel(node).toLowerCase().includes(query) || node.type.includes(query));
    const selectedSet = new Set(selection);
    const dragEnabled = query === "";

    const moveKeyboard = (id: string, direction: "up" | "down"): void => {
        beginGesture();
        reorderNode(id, direction);
        endGesture();
    };

    const dropLayer = (sourceId: string | null, targetId: string, after: boolean): void => {
        if (!sourceId || sourceId === targetId) return;
        const order = visible.map((node) => node.id);
        if (!order.includes(sourceId) || !order.includes(targetId)) return;
        const without = order.filter((id) => id !== sourceId);
        let insertAt = without.indexOf(targetId);
        if (insertAt < 0) return;
        if (after) insertAt += 1;
        const nextVisual = [...without.slice(0, insertAt), sourceId, ...without.slice(insertAt)];
        const nextRoots = [...nextVisual].reverse();
        const toIndex = nextRoots.indexOf(sourceId);
        if (toIndex < 0) return;
        beginGesture();
        reorderNodeTo(sourceId, toIndex);
        endGesture();
    };

    const clearDrag = (): void => {
        setDraggedId(null);
        setDropTargetId(null);
        setDropAfter(false);
    };

    return (
        <aside aria-label="Layers" className="flex min-h-0 w-full flex-1 flex-col bg-card">
            <div className="flex h-11 shrink-0 items-center justify-between border-b px-4">
                <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Layers</span>
                <span aria-live="polite" className="text-[10px] font-medium tabular-nums text-muted-foreground">
                    {query === "" ? `${rows.length}` : `${visible.length} of ${rows.length}`}
                </span>
            </div>
            <div className="shrink-0 border-b p-2">
                <Input
                    aria-label="Filter layers"
                    className="h-8 text-xs"
                    placeholder="Filter layers…"
                    type="search"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
                {rows.length === 0 ? (
                    <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-muted-foreground">
                        No blocks on this page yet.
                    </p>
                ) : visible.length === 0 ? (
                    <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-muted-foreground">
                        No layers match the filter.
                    </p>
                ) : (
                    <ul className="flex flex-col gap-0.5">
                        {visible.map((node) => {
                            const Icon = campaignLayerIcon(node);
                            const isSelected = selectedSet.has(node.id);
                            const isLocked = node.locked === true;
                            const isDragging = draggedId === node.id;
                            const isDropTarget = dropTargetId === node.id && draggedId !== null && draggedId !== node.id;
                            return (
                                <li key={node.id}>
                                    {isDropTarget && !dropAfter ? (
                                        <div aria-hidden="true" className="mx-1 mb-0.5 h-0.5 rounded-full bg-primary" />
                                    ) : null}
                                    <div
                                        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                                        aria-pressed={isSelected}
                                        className={cn(
                                            "group relative flex h-8 items-center gap-1.5 rounded-md pr-1 transition-colors duration-150",
                                            isSelected ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                                            isDragging && "opacity-40",
                                            isLocked && "opacity-70",
                                        )}
                                        draggable={dragEnabled}
                                        role="button"
                                        tabIndex={0}
                                        title={dragEnabled ? "Drag to reorder, or press Alt plus arrow keys to move" : "Press Alt plus arrow keys to move"}
                                        onClick={(event) => {
                                            if (event.shiftKey && selection.length > 0) {
                                                const anchorId = selection[selection.length - 1];
                                                const anchorIdx = visible.findIndex((item) => item.id === anchorId);
                                                const targetIdx = visible.findIndex((item) => item.id === node.id);
                                                if (anchorIdx >= 0 && targetIdx >= 0) {
                                                    const [start, end] = anchorIdx < targetIdx ? [anchorIdx, targetIdx] : [targetIdx, anchorIdx];
                                                    const rangeIds = visible.slice(start, end + 1).filter((item) => !item.locked).map((item) => item.id);
                                                    selectNodes(rangeIds.length > 0 ? rangeIds : [node.id]);
                                                    return;
                                                }
                                            }
                                            if (event.ctrlKey || event.metaKey) {
                                                if (selectedSet.has(node.id)) {
                                                    selectNodes(selection.filter((id) => id !== node.id));
                                                } else if (!node.locked) {
                                                    selectNodes([...selection.filter((id) => !nodes[id]?.locked), node.id]);
                                                } else {
                                                    selectNodes([node.id]);
                                                }
                                                return;
                                            }
                                            selectNodes([node.id]);
                                        }}
                                        onDragEnd={clearDrag}
                                        onDragLeave={() => {
                                            if (dropTargetId === node.id) setDropTargetId(null);
                                        }}
                                        onDragOver={(event) => {
                                            if (!dragEnabled || draggedId === null || draggedId === node.id) return;
                                            event.preventDefault();
                                            event.dataTransfer.dropEffect = "move";
                                            const rect = event.currentTarget.getBoundingClientRect();
                                            setDropTargetId(node.id);
                                            setDropAfter(event.clientY - rect.top > rect.height / 2);
                                        }}
                                        onDragStart={(event) => {
                                            if (!dragEnabled) {
                                                event.preventDefault();
                                                return;
                                            }
                                            setDraggedId(node.id);
                                            setDropTargetId(null);
                                            setDropAfter(false);
                                            event.dataTransfer.effectAllowed = "move";
                                            event.dataTransfer.setData("text/plain", node.id);
                                        }}
                                        onDrop={(event) => {
                                            event.preventDefault();
                                            const source = event.dataTransfer.getData("text/plain") || draggedId;
                                            const rect = event.currentTarget.getBoundingClientRect();
                                            const after = event.clientY - rect.top > rect.height / 2;
                                            dropLayer(source, node.id, after);
                                            clearDrag();
                                        }}
                                        onKeyDown={(event) => {
                                            if (event.target !== event.currentTarget) return;
                                            if (event.altKey && event.key === "ArrowUp") {
                                                event.preventDefault();
                                                moveKeyboard(node.id, "up");
                                                return;
                                            }
                                            if (event.altKey && event.key === "ArrowDown") {
                                                event.preventDefault();
                                                moveKeyboard(node.id, "down");
                                                return;
                                            }
                                            if (event.key === "Enter" || event.key === " ") {
                                                event.preventDefault();
                                                selectNodes([node.id]);
                                            }
                                        }}
                                    >
                                        {isSelected ? (
                                            <span aria-hidden="true" className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-primary" />
                                        ) : null}
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                "flex shrink-0 cursor-grab active:cursor-grabbing",
                                                dragEnabled ? "text-muted-foreground/60 group-hover:text-muted-foreground" : "invisible",
                                            )}
                                            title="Drag to reorder"
                                        >
                                            <GripVertical className="size-3.5" />
                                        </span>
                                        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                                        <span className="min-w-0 flex-1 truncate text-xs font-medium">{campaignLayerLabel(node)}</span>
                                        <Button
                                            aria-label={isLocked ? "Unlock block" : "Lock block"}
                                            className={cn("size-6 shrink-0 opacity-100", !isLocked && "opacity-40 group-hover:opacity-100 focus-visible:opacity-100")}
                                            size="icon"
                                            variant="ghost"
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                setLocked(node.id, !isLocked);
                                            }}
                                        >
                                            {isLocked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                                        </Button>
                                        <Button
                                            aria-label="Delete block"
                                            className={cn("size-6 shrink-0 opacity-40 group-hover:opacity-100 focus-visible:opacity-100", isSelected && "opacity-100")}
                                            disabled={isLocked}
                                            size="icon"
                                            variant="ghost"
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                if (node.locked) return;
                                                removeNode(node.id);
                                            }}
                                        >
                                            <Trash2 className="size-3.5" />
                                        </Button>
                                    </div>
                                    {isDropTarget && dropAfter ? (
                                        <div aria-hidden="true" className="mx-1 mt-0.5 h-0.5 rounded-full bg-primary" />
                                    ) : null}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </aside>
    );
}
