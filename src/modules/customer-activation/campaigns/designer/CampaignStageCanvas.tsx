"use client";

import dynamic from "next/dynamic";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ClipboardPaste, Copy, Lock, LockOpen, MousePointerClick, Trash2 } from "lucide-react";
import { CAMPAIGN_CANVAS } from "./schema";
import type { CampaignNode } from "./schema";
import { CampaignNodeView } from "./CampaignNodeView";
import { processCampaignImageFile } from "./image-utils";
import { activePageOf, CAMPAIGN_ZOOM_STEP, clampCampaignZoom, type CampaignDocStore } from "./store";

const CampaignMoveable = dynamic(() => import("./CampaignMoveable").then((module) => module.CampaignMoveable), { ssr: false });

const CAMPAIGN_WORKSPACE_DOTS: CSSProperties = {
    backgroundImage: "radial-gradient(hsl(var(--border)) 1px, transparent 1px)",
    backgroundSize: "16px 16px",
};

const CAMPAIGN_PASTE_OFFSET = 16;

let campaignCloneSequence = 0;

function nextCampaignCloneId(): string {
    campaignCloneSequence += 1;
    return `campaign-paste-${Date.now().toString(36)}-${campaignCloneSequence}`;
}

let campaignClipboard: readonly CampaignNode[] | null = null;
let campaignPasteCount = 0;

function snapshotCampaignClipboard(nodes: Readonly<Record<string, CampaignNode>>, ids: readonly string[]): void {
    const picked: CampaignNode[] = [];
    for (const id of ids) {
        const node = nodes[id];
        if (node) picked.push({ ...node, props: { ...node.props } } as CampaignNode);
    }
    campaignClipboard = picked.length > 0 ? picked : null;
    campaignPasteCount = 0;
}

function pasteCampaignClipboard(store: CampaignDocStore): string[] {
    const clip = campaignClipboard;
    if (!clip || clip.length === 0) return [];
    const state = store.getState();
    const page = activePageOf(state);
    if (!page) return [];
    campaignPasteCount += 1;
    const offset = CAMPAIGN_PASTE_OFFSET * campaignPasteCount;
    const baseZ = page.rootIds.length;
    let rootOffset = 0;
    const created: string[] = [];
    state.beginGesture();
    for (const node of clip) {
        const createdId = state.addNode(
            {
                ...node,
                id: nextCampaignCloneId(),
                parentId: "stage",
                locked: false,
                x: Math.min(CAMPAIGN_CANVAS.width - Math.min(node.w, CAMPAIGN_CANVAS.width), node.x + offset),
                y: Math.min(state.canvasHeight - Math.min(node.h, state.canvasHeight), node.y + offset),
                z: baseZ + rootOffset,
                props: { ...node.props },
            },
            page.id,
        );
        if (createdId) {
            created.push(createdId);
            rootOffset += 1;
        }
    }
    store.getState().endGesture();
    return created;
}

function CampaignEmptyCanvasCta() {
    return (
        <div className="flex min-h-96 flex-col items-center pt-24 text-center">
            <div className="flex size-12 items-center justify-center rounded-xl border bg-muted text-muted-foreground">
                <MousePointerClick aria-hidden="true" className="size-5" />
            </div>
            <p className="mt-4 text-sm font-medium text-foreground">Start designing</p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                Add text, an image, or a shape to this campaign page.
            </p>
        </div>
    );
}

export interface CampaignStageCanvasProps {
    readonly store: CampaignDocStore;
}

export function CampaignStageCanvas({ store }: CampaignStageCanvasProps) {
    const nodes = store((state) => state.nodes);
    const pages = store((state) => state.pages);
    const selection = store((state) => state.selection);
    const selectNodes = store((state) => state.selectNodes);
    const editingId = store((state) => state.editingId);
    const zoom = store((state) => state.viewport.zoom);
    const canvasHeight = store((state) => state.canvasHeight);

    const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const [spaceHeld, setSpaceHeld] = useState(false);
    const [panning, setPanning] = useState(false);
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
    const spaceRef = useRef(false);
    const panRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);

    const page = pages[0] ?? null;
    const rootIds = page?.rootIds ?? [];
    const targetId = selection.find((id) => rootIds.includes(id)) ?? null;

    useEffect(() => {
        const onWheel = (event: WheelEvent): void => {
            if (!(event.ctrlKey || event.metaKey)) return;
            const scope = scrollRef.current;
            const target = event.target;
            if (!scope || !(target instanceof HTMLElement) || !scope.contains(target)) return;
            event.preventDefault();
            const current = store.getState();
            current.setViewport({
                zoom: clampCampaignZoom(current.viewport.zoom * Math.exp(-event.deltaY * 0.002)),
            });
        };
        window.addEventListener("wheel", onWheel, { passive: false, capture: true });
        return () => window.removeEventListener("wheel", onWheel, { capture: true });
    }, [store]);

    useEffect(() => {
        const isSpaceKey = (event: KeyboardEvent): boolean => {
            return event.code === "Space" || event.key === " " || event.key === "Spacebar";
        };
        const shouldIgnoreSpace = (event: KeyboardEvent): boolean => {
            const element = event.target as HTMLElement | null;
            if (!element) return false;
            if (
                element.tagName === "INPUT" ||
                element.tagName === "TEXTAREA" ||
                element.tagName === "SELECT" ||
                element.isContentEditable
            ) {
                return true;
            }
            if (typeof element.closest === "function") {
                const overlay = element.closest(
                    "[role=\"dialog\"],[role=\"alertdialog\"],[role=\"menu\"],[role=\"listbox\"],[data-slot=\"popover-content\"],[data-radix-popper-content-wrapper]",
                );
                if (overlay) return true;
            }
            return false;
        };
        const releaseSpacePan = (): void => {
            const active = panRef.current;
            const scope = scrollRef.current;
            if (active && scope && typeof scope.hasPointerCapture === "function" && scope.hasPointerCapture(active.pointerId)) {
                scope.releasePointerCapture(active.pointerId);
            }
            panRef.current = null;
            spaceRef.current = false;
            setPanning(false);
            setSpaceHeld(false);
        };
        const onSpaceDown = (event: KeyboardEvent): void => {
            if (!isSpaceKey(event)) return;
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (shouldIgnoreSpace(event)) return;
            event.preventDefault();
            if (event.repeat || spaceRef.current) return;
            spaceRef.current = true;
            setSpaceHeld(true);
        };
        const onSpaceUp = (event: KeyboardEvent): void => {
            if (!isSpaceKey(event)) return;
            if (spaceRef.current) event.preventDefault();
            releaseSpacePan();
        };
        window.addEventListener("keydown", onSpaceDown, true);
        window.addEventListener("keyup", onSpaceUp, true);
        window.addEventListener("blur", releaseSpacePan);
        return () => {
            window.removeEventListener("keydown", onSpaceDown, true);
            window.removeEventListener("keyup", onSpaceUp, true);
            window.removeEventListener("blur", releaseSpacePan);
        };
    }, []);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const element = event.target as HTMLElement | null;
            if (
                element &&
                (element.tagName === "INPUT" ||
                    element.tagName === "TEXTAREA" ||
                    element.tagName === "SELECT" ||
                    element.isContentEditable)
            ) {
                return;
            }

            const current = store.getState();
            const commandKey = event.ctrlKey || event.metaKey;
            const key = event.key.toLowerCase();

            if (commandKey && key === "z") {
                event.preventDefault();
                if (event.shiftKey) current.redo();
                else current.undo();
                return;
            }
            if (commandKey && key === "y") {
                event.preventDefault();
                current.redo();
                return;
            }

            if (commandKey && key === "a") {
                const ids = (activePageOf(current)?.rootIds ?? []).filter((id) => !current.nodes[id]?.locked);
                if (ids.length === 0) return;
                event.preventDefault();
                current.selectNodes([...ids]);
                return;
            }

            if (commandKey && key === "c") {
                if (current.selection.length === 0) return;
                event.preventDefault();
                snapshotCampaignClipboard(current.nodes, current.selection);
                return;
            }

            if (commandKey && key === "v") {
                event.preventDefault();
                const created = pasteCampaignClipboard(store);
                if (created.length > 0) current.selectNodes(created);
                return;
            }

            if (commandKey && key === "0") {
                event.preventDefault();
                current.setViewport({ zoom: 1 });
                return;
            }
            if (commandKey && (event.key === "=" || event.key === "+")) {
                event.preventDefault();
                current.setViewport({ zoom: clampCampaignZoom(current.viewport.zoom + CAMPAIGN_ZOOM_STEP) });
                return;
            }
            if (commandKey && event.key === "-") {
                event.preventDefault();
                current.setViewport({ zoom: clampCampaignZoom(current.viewport.zoom - CAMPAIGN_ZOOM_STEP) });
                return;
            }

            if (commandKey && key === "d") {
                if (current.selection.length === 0) return;
                event.preventDefault();
                snapshotCampaignClipboard(current.nodes, current.selection);
                const created = pasteCampaignClipboard(store);
                if (created.length > 0) current.selectNodes(created);
                return;
            }

            if (commandKey && (event.key === "]" || event.key === "[") && current.selection.length === 1) {
                const onlyId = current.selection[0];
                const only = onlyId ? current.nodes[onlyId] : undefined;
                const active = activePageOf(current);
                if (only && !only.locked && active && active.rootIds.length > 1) {
                    event.preventDefault();
                    current.beginGesture();
                    if (event.shiftKey) {
                        current.reorderNodeTo(only.id, event.key === "]" ? active.rootIds.length - 1 : 0);
                    } else {
                        current.reorderNode(only.id, event.key === "]" ? "up" : "down");
                    }
                    current.endGesture();
                    return;
                }
            }

            if (event.key === "Enter" && current.selection.length === 1 && current.editingId === null) {
                const only = current.nodes[current.selection[0]];
                if (only && only.type === "text" && !only.locked) {
                    event.preventDefault();
                    current.endGesture();
                    current.setEditingId(only.id);
                    return;
                }
            }

            if (event.key === "Escape") {
                setContextMenu(null);
                if (current.selection.length === 0) return;
                event.preventDefault();
                current.selectNodes([]);
                return;
            }

            if (event.key === "Delete" || event.key === "Backspace") {
                if (current.selection.length === 0) return;
                event.preventDefault();
                current.beginGesture();
                for (const id of [...current.selection]) current.removeNode(id);
                current.endGesture();
                return;
            }

            if (event.key.startsWith("Arrow") && current.selection.length > 0) {
                event.preventDefault();
                const step = event.shiftKey ? 10 : 1;
                const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
                const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
                current.beginGesture();
                for (const id of current.selection) {
                    const node = current.nodes[id];
                    if (node) current.moveNode(id, node.x + dx, node.y + dy);
                }
                current.endGesture();
            }
        };

        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [store]);

    useEffect(() => {
        const onPaste = (event: ClipboardEvent): void => {
            const element = event.target as HTMLElement | null;
            if (
                element &&
                (element.tagName === "INPUT" ||
                    element.tagName === "TEXTAREA" ||
                    element.tagName === "SELECT" ||
                    element.isContentEditable)
            ) {
                return;
            }
            const items = event.clipboardData?.items;
            if (!items) return;
            for (const item of Array.from(items)) {
                if (!item.type.startsWith("image/")) continue;
                const file = item.getAsFile();
                if (!file) continue;
                event.preventDefault();
                void processCampaignImageFile(file)
                    .then((processed) => {
                        const current = store.getState();
                        const active = activePageOf(current);
                        if (!active) return;
                        const maxW = 420;
                        const scale = Math.min(1, maxW / Math.max(1, processed.width));
                        const w = Math.max(60, Math.round(processed.width * scale));
                        const h = Math.max(40, Math.round(processed.height * scale));
                        const x = Math.max(0, Math.round((CAMPAIGN_CANVAS.width - w) / 2));
                        const y = Math.max(0, Math.min(current.canvasHeight - h, 64));
                        const id = nextCampaignCloneId();
                        current.addNode(
                            {
                                id,
                                parentId: "stage",
                                type: "image",
                                x,
                                y,
                                w,
                                h,
                                rotation: 0,
                                z: 0,
                                opacity: 1,
                                props: {
                                    src: processed.dataUrl,
                                    alt: processed.alt,
                                    fit: "cover",
                                    radius: 12,
                                    mask: "none",
                                    opacity: 1,
                                },
                            },
                            active.id,
                        );
                        current.selectNodes([id]);
                        toast.success(processed.compressed ? "Pasted and optimized image." : "Pasted image.");
                    })
                    .catch((err) => {
                        toast.error(err instanceof Error ? err.message : "Could not paste image.");
                    });
                return;
            }
        };
        window.addEventListener("paste", onPaste);
        return () => window.removeEventListener("paste", onPaste);
    }, [store]);

    useEffect(() => {
        if (!contextMenu) return;
        const close = () => setContextMenu(null);
        window.addEventListener("pointerdown", close);
        window.addEventListener("scroll", close, true);
        return () => {
            window.removeEventListener("pointerdown", close);
            window.removeEventListener("scroll", close, true);
        };
    }, [contextMenu]);

    return (
        <div
            className="relative flex min-w-0 flex-1 flex-col overflow-auto"
            data-campaign-studio-scroll
            style={{ ...CAMPAIGN_WORKSPACE_DOTS, cursor: spaceHeld ? (panning ? "grabbing" : "grab") : undefined, touchAction: spaceHeld ? "none" : undefined }}
            ref={scrollRef}
            onPointerDownCapture={(event) => {
                if (!spaceRef.current) return;
                if (event.button !== 0) return;
                event.stopPropagation();
                event.preventDefault();
                const scope = scrollRef.current;
                if (!scope) return;
                panRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
                setPanning(true);
                scope.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
                const active = panRef.current;
                if (!active || active.pointerId !== event.pointerId) return;
                const scope = scrollRef.current;
                if (!scope) return;
                const dx = event.clientX - active.x;
                const dy = event.clientY - active.y;
                if (dx === 0 && dy === 0) return;
                scope.scrollLeft -= dx;
                scope.scrollTop -= dy;
                panRef.current = { pointerId: active.pointerId, x: event.clientX, y: event.clientY };
            }}
            onPointerDown={(event) => {
                if (spaceRef.current) return;
                const target = event.target as HTMLElement | null;
                if (target?.closest?.("[data-campaign-block='page']")) return;
                if (target?.closest?.("[data-campaign-quickbar]")) return;
                const current = store.getState();
                if (current.editingId !== null) {
                    current.endGesture();
                    current.setEditingId(null);
                }
                if (current.selection.length > 0) selectNodes([]);
            }}
            onPointerUp={(event) => {
                const active = panRef.current;
                if (!active || active.pointerId !== event.pointerId) return;
                panRef.current = null;
                setPanning(false);
            }}
            onPointerCancel={(event) => {
                const active = panRef.current;
                if (!active || active.pointerId !== event.pointerId) return;
                panRef.current = null;
                setPanning(false);
            }}
        >
            <div className="mx-auto flex w-max min-w-full flex-col items-center px-4 py-8">
                <div className="mb-3 shrink-0" style={{ width: CAMPAIGN_CANVAS.width * zoom }}>
                    <span className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                        Campaign page · {CAMPAIGN_CANVAS.width} × {canvasHeight}
                    </span>
                </div>
                <div
                    className="shrink-0"
                    style={{ width: CAMPAIGN_CANVAS.width * zoom, height: canvasHeight * zoom }}
                >
                    <div
                        className="relative origin-top-left"
                        style={{
                            width: CAMPAIGN_CANVAS.width,
                            height: canvasHeight,
                            transform: `scale(${zoom})`,
                            transformOrigin: "top left",
                        }}
                        onPointerDown={(event) => {
                            if (event.target === event.currentTarget) selectNodes([]);
                        }}
                    >
                        <div
                            className="relative shrink-0 rounded-xl border bg-white text-black shadow-xl"
                            data-campaign-block="page"
                            style={{ width: CAMPAIGN_CANVAS.width, height: canvasHeight }}
                            onPointerDown={(event) => {
                                setContextMenu(null);
                                const current = store.getState();
                                if (current.editingId !== null) {
                                    current.endGesture();
                                    current.setEditingId(null);
                                    return;
                                }
                                const target = event.target as HTMLElement | null;
                                const onNode = target?.closest?.("[data-campaign-node]") != null;
                                const onMoveable = target?.closest?.("[class*='moveable-']") != null;
                                if (!event.shiftKey && !onNode && !onMoveable) {
                                    selectNodes([]);
                                }
                            }}
                            onContextMenu={(event) => {
                                const target = event.target as HTMLElement | null;
                                const block = target?.closest?.<HTMLElement>("[data-campaign-node]");
                                const nodeId = block?.dataset.campaignNode;
                                if (!nodeId) return;
                                event.preventDefault();
                                const current = store.getState();
                                if (!current.selection.includes(nodeId)) {
                                    current.selectNodes([nodeId]);
                                }
                                setContextMenu({
                                    x: Math.min(window.innerWidth - 208, event.clientX),
                                    y: Math.min(window.innerHeight - 280, event.clientY),
                                });
                            }}
                            ref={setStageEl}
                        >
                            <div className="absolute inset-0 overflow-hidden rounded-[inherit]">
                                {page === null || rootIds.length === 0 ? (
                                    <CampaignEmptyCanvasCta />
                                ) : (
                                    rootIds.map((id) => {
                                        const node = nodes[id];
                                        if (!node) return null;
                                        return <CampaignNodeView key={id} node={node} store={store} />;
                                    })
                                )}
                            </div>
                            <CampaignMoveable
                                store={store}
                                stageEl={stageEl}
                                targetId={targetId}
                                editing={editingId !== null}
                                pageId={page?.id ?? null}
                                panning={spaceHeld}
                                canvasWidth={CAMPAIGN_CANVAS.width}
                                canvasHeight={canvasHeight}
                            />
                            {/* Canva-style floating quick-action bar above the selected block(s) */}
                            {(() => {
                                if (editingId !== null || spaceHeld || selection.length === 0) return null;
                                const selectedNodes = selection
                                    .map((id) => nodes[id])
                                    .filter((n): n is CampaignNode => n !== undefined && rootIds.includes(n.id));
                                if (selectedNodes.length === 0) return null;
                                const minX = Math.min(...selectedNodes.map((n) => n.x));
                                const maxX = Math.max(...selectedNodes.map((n) => n.x + n.w));
                                const minY = Math.min(...selectedNodes.map((n) => n.y));
                                const maxY = Math.max(...selectedNodes.map((n) => n.y + n.h));
                                const centerX = Math.max(96, Math.min(CAMPAIGN_CANVAS.width - 96, (minX + maxX) / 2));
                                const placeBelow = minY < 48;
                                const top = placeBelow ? Math.min(canvasHeight - 8, maxY + 10) : Math.max(6, minY - 42);
                                const single = selectedNodes.length === 1 ? selectedNodes[0] : null;
                                const singleLocked = single?.locked === true;

                                const duplicateSelected = () => {
                                    const current = store.getState();
                                    snapshotCampaignClipboard(current.nodes, current.selection);
                                    const created = pasteCampaignClipboard(store);
                                    if (created.length > 0) current.selectNodes(created);
                                };
                                const deleteSelected = () => {
                                    const current = store.getState();
                                    current.beginGesture();
                                    for (const id of [...current.selection]) current.removeNode(id);
                                    current.endGesture();
                                };

                                return (
                                    <div
                                        data-campaign-quickbar=""
                                        onPointerDown={(e) => e.stopPropagation()}
                                        style={{
                                            left: centerX,
                                            top,
                                            transform: `translateX(-50%) scale(${zoom > 0 ? 1 / zoom : 1})`,
                                            transformOrigin: placeBelow ? "top center" : "bottom center",
                                        }}
                                        className="absolute z-50 flex items-center gap-0.5 rounded-lg border border-border/80 bg-popover px-1 py-1 text-popover-foreground shadow-lg"
                                    >
                                        {singleLocked && single ? (
                                            <button
                                                type="button"
                                                onClick={() => store.getState().setLocked(single.id, false)}
                                                className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                                            >
                                                <LockOpen className="size-3.5" aria-hidden="true" />
                                                Unlock
                                            </button>
                                        ) : (
                                            <>
                                                {selectedNodes.length > 1 ? (
                                                    <span className="px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                                                        {selectedNodes.length}
                                                    </span>
                                                ) : null}
                                                <button
                                                    type="button"
                                                    title="Duplicate (Ctrl+D)"
                                                    aria-label="Duplicate selected"
                                                    onClick={duplicateSelected}
                                                    className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                                                >
                                                    <Copy className="size-3.5" aria-hidden="true" />
                                                </button>
                                                {single ? (
                                                    <>
                                                        <button
                                                            type="button"
                                                            title="Bring forward"
                                                            aria-label="Bring forward"
                                                            onClick={() => {
                                                                const s = store.getState();
                                                                s.beginGesture();
                                                                s.reorderNode(single.id, "up");
                                                                s.endGesture();
                                                            }}
                                                            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                                                        >
                                                            <ArrowUp className="size-3.5" aria-hidden="true" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            title="Send backward"
                                                            aria-label="Send backward"
                                                            onClick={() => {
                                                                const s = store.getState();
                                                                s.beginGesture();
                                                                s.reorderNode(single.id, "down");
                                                                s.endGesture();
                                                            }}
                                                            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                                                        >
                                                            <ArrowDown className="size-3.5" aria-hidden="true" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            title="Lock block"
                                                            aria-label="Lock block"
                                                            onClick={() => store.getState().setLocked(single.id, true)}
                                                            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                                                        >
                                                            <Lock className="size-3.5" aria-hidden="true" />
                                                        </button>
                                                    </>
                                                ) : null}
                                                <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
                                                <button
                                                    type="button"
                                                    title="Delete (Del)"
                                                    aria-label="Delete selected"
                                                    onClick={deleteSelected}
                                                    className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                                >
                                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                                </button>
                                            </>
                                        )}
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                </div>
            </div>
            {contextMenu && selection.length > 0 ? (() => {
                const single = selection.length === 1 ? nodes[selection[0]] : null;
                const singleLocked = single?.locked === true;
                const close = () => setContextMenu(null);
                const runDuplicate = () => {
                    const current = store.getState();
                    snapshotCampaignClipboard(current.nodes, current.selection);
                    const created = pasteCampaignClipboard(store);
                    if (created.length > 0) current.selectNodes(created);
                    close();
                };
                const runDelete = () => {
                    const current = store.getState();
                    current.beginGesture();
                    for (const id of [...current.selection]) current.removeNode(id);
                    current.endGesture();
                    close();
                };
                const menuBtn =
                    "flex w-full items-center justify-between gap-4 rounded-md px-2.5 py-1.5 text-left text-xs text-popover-foreground hover:bg-accent";
                return (
                    <div
                        role="menu"
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{ left: contextMenu.x, top: contextMenu.y }}
                        className="fixed z-50 w-48 rounded-lg border bg-popover p-1 shadow-xl"
                    >
                        {singleLocked && single ? (
                            <button
                                type="button"
                                role="menuitem"
                                className={menuBtn}
                                onClick={() => {
                                    store.getState().setLocked(single.id, false);
                                    close();
                                }}
                            >
                                <span className="inline-flex items-center gap-2">
                                    <LockOpen className="size-3.5 text-amber-600" aria-hidden />
                                    Unlock block
                                </span>
                            </button>
                        ) : (
                            <>
                                <button type="button" role="menuitem" className={menuBtn} onClick={runDuplicate}>
                                    <span className="inline-flex items-center gap-2"><Copy className="size-3.5 text-muted-foreground" aria-hidden />Duplicate</span>
                                    <span className="text-[10px] text-muted-foreground">Ctrl+D</span>
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    className={menuBtn}
                                    onClick={() => {
                                        const current = store.getState();
                                        snapshotCampaignClipboard(current.nodes, current.selection);
                                        close();
                                    }}
                                >
                                    <span className="inline-flex items-center gap-2"><Copy className="size-3.5 text-muted-foreground" aria-hidden />Copy</span>
                                    <span className="text-[10px] text-muted-foreground">Ctrl+C</span>
                                </button>
                                {campaignClipboard && campaignClipboard.length > 0 ? (
                                    <button
                                        type="button"
                                        role="menuitem"
                                        className={menuBtn}
                                        onClick={() => {
                                            const created = pasteCampaignClipboard(store);
                                            if (created.length > 0) store.getState().selectNodes(created);
                                            close();
                                        }}
                                    >
                                        <span className="inline-flex items-center gap-2"><ClipboardPaste className="size-3.5 text-muted-foreground" aria-hidden />Paste</span>
                                        <span className="text-[10px] text-muted-foreground">Ctrl+V</span>
                                    </button>
                                ) : null}
                                {single && page ? (
                                    <>
                                        <div className="my-1 h-px bg-border" />
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className={menuBtn}
                                            onClick={() => {
                                                const s = store.getState();
                                                s.beginGesture();
                                                s.reorderNode(single.id, "up");
                                                s.endGesture();
                                                close();
                                            }}
                                        >
                                            <span className="inline-flex items-center gap-2"><ArrowUp className="size-3.5 text-muted-foreground" aria-hidden />Bring forward</span>
                                            <span className="text-[10px] text-muted-foreground">Ctrl+]</span>
                                        </button>
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className={menuBtn}
                                            onClick={() => {
                                                const s = store.getState();
                                                s.beginGesture();
                                                s.reorderNodeTo(single.id, page.rootIds.length - 1);
                                                s.endGesture();
                                                close();
                                            }}
                                        >
                                            <span className="inline-flex items-center gap-2"><ArrowUp className="size-3.5 text-muted-foreground" aria-hidden />Bring to front</span>
                                        </button>
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className={menuBtn}
                                            onClick={() => {
                                                const s = store.getState();
                                                s.beginGesture();
                                                s.reorderNode(single.id, "down");
                                                s.endGesture();
                                                close();
                                            }}
                                        >
                                            <span className="inline-flex items-center gap-2"><ArrowDown className="size-3.5 text-muted-foreground" aria-hidden />Send backward</span>
                                            <span className="text-[10px] text-muted-foreground">Ctrl+[</span>
                                        </button>
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className={menuBtn}
                                            onClick={() => {
                                                const s = store.getState();
                                                s.beginGesture();
                                                s.reorderNodeTo(single.id, 0);
                                                s.endGesture();
                                                close();
                                            }}
                                        >
                                            <span className="inline-flex items-center gap-2"><ArrowDown className="size-3.5 text-muted-foreground" aria-hidden />Send to back</span>
                                        </button>
                                        <div className="my-1 h-px bg-border" />
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className={menuBtn}
                                            onClick={() => {
                                                store.getState().setLocked(single.id, true);
                                                close();
                                            }}
                                        >
                                            <span className="inline-flex items-center gap-2"><Lock className="size-3.5 text-muted-foreground" aria-hidden />Lock block</span>
                                        </button>
                                    </>
                                ) : null}
                                <div className="my-1 h-px bg-border" />
                                <button
                                    type="button"
                                    role="menuitem"
                                    className="flex w-full items-center justify-between gap-4 rounded-md px-2.5 py-1.5 text-left text-xs text-destructive hover:bg-destructive/10"
                                    onClick={runDelete}
                                >
                                    <span className="inline-flex items-center gap-2"><Trash2 className="size-3.5" aria-hidden />Delete</span>
                                    <span className="text-[10px]">Del</span>
                                </button>
                            </>
                        )}
                    </div>
                );
            })() : null}
        </div>
    );
}
