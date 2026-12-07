"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Eye, Loader2, Redo2, Save, Undo2, ZoomIn, ZoomOut } from "lucide-react";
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
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { CAMPAIGN_CANVAS, CAMPAIGN_MAX_BYTES, campaignByteLength, campaignDocSchema, clampCanvasHeight } from "./schema";
import { clampCampaignZoom, createCampaignDocStore, CAMPAIGN_ZOOM_MAX, CAMPAIGN_ZOOM_MIN, CAMPAIGN_ZOOM_STEP } from "./store";
import { CampaignCardNode } from "./CampaignCardNode";
import { CampaignStageCanvas } from "./CampaignStageCanvas";
import { blankCampaignDoc, parseCampaignContentJson } from "./campaignSample";
import { CampaignPalette, CAMPAIGN_PALETTE_MIME, insertPaletteNode } from "./CampaignPalette";
import type { CampaignPaletteDnD } from "./CampaignPalette";
import { CampaignLayersPanel } from "./CampaignLayersPanel";
import { CampaignPropertyPanel } from "./CampaignPropertyPanel";
import { processCampaignImageFile } from "./image-utils";
import {
    ContentSaveError,
    getCampaign,
    updateCampaignContent,
} from "../providers/campaign-provider";

type CampaignInspectorTab = "props" | "layers";
type CampaignMobileTab = "components" | "canvas" | "inspector";

function normaliseContentJson(value: unknown): string {
    try {
        return JSON.stringify(typeof value === "string" ? JSON.parse(value) : value);
    } catch {
        return "";
    }
}

function CanvasHeightField({ value, onCommit }: { readonly value: number; readonly onCommit: (next: number) => void }) {
    // Draft-value pattern: while focused the field renders exactly what was
    // typed (digits or empty) and only parses/clamps on blur or Enter.
    const [draft, setDraft] = useState<string | null>(null);
    const commit = (raw: string): void => {
        const trimmed = raw.trim();
        if (/^\d+$/.test(trimmed)) {
            onCommit(clampCanvasHeight(Number(trimmed)));
        }
        setDraft(null);
    };
    return (
        <Input
            aria-describedby="campaign-canvas-height-hint"
            className="h-8 w-24 text-xs tabular-nums"
            id="campaign-canvas-height"
            inputMode="numeric"
            max={CAMPAIGN_CANVAS.maxHeight}
            min={CAMPAIGN_CANVAS.minHeight}
            step={100}
            type="number"
            value={draft ?? String(value)}
            onChange={(event) => {
                // Reject non-numeric characters without rewriting the draft.
                if (/^\d*$/.test(event.target.value)) setDraft(event.target.value);
            }}
            onFocus={(event) => setDraft(event.target.value)}
            onBlur={(event) => commit(event.target.value)}
            onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
            }}
        />
    );
}

export function CampaignEditor({ campaignId }: { readonly campaignId: number }) {
    const router = useRouter();
    const [store] = useState(() => createCampaignDocStore());
    const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
    const [loadError, setLoadError] = useState<string | null>(null);
    const [campaignTitle, setCampaignTitle] = useState("");
    const [campaignCode, setCampaignCode] = useState("");
    const [storedInvalid, setStoredInvalid] = useState<string[]>([]);
    const [savedVersion, setSavedVersion] = useState<number | null>(null);
    const [saving, setSaving] = useState(false);
    const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [inspectorTab, setInspectorTab] = useState<CampaignInspectorTab>("props");
    const [mobileTab, setMobileTab] = useState<CampaignMobileTab>("canvas");

    const nodes = store((state) => state.nodes);
    const pages = store((state) => state.pages);
    const version = store((state) => state.version);
    const zoom = store((state) => state.viewport.zoom);
    const setViewport = store((state) => state.setViewport);
    const canvasHeight = store((state) => state.canvasHeight);
    const setCanvasHeight = store((state) => state.setCanvasHeight);
    const snapEnabled = store((state) => state.snapEnabled);
    const setSnapEnabled = store((state) => state.setSnapEnabled);
    const undo = store((state) => state.undo);
    const redo = store((state) => state.redo);
    const pastCount = store((state) => state.past.length);
    const futureCount = store((state) => state.future.length);

    const load = useCallback(async (): Promise<void> => {
        setStatus("loading");
        setLoadError(null);
        try {
            const row = await getCampaign(campaignId);
            if (!row) {
                setLoadError("No campaign found for this id.");
                setStatus("error");
                return;
            }
            setCampaignTitle(row.title);
            setCampaignCode(row.campaign_code);
            const raw = parseCampaignContentJson(row.content_json);
            if (raw === null) {
                store.getState().loadDoc(blankCampaignDoc());
                setStoredInvalid([]);
            } else {
                const result = campaignDocSchema.safeParse(raw);
                if (!result.success) {
                    setStoredInvalid(result.error.issues.map((issue) => `${String(issue.path.join(".") || "(document)")}: ${issue.message}`));
                    toast.error("Saved content failed validation — starting from a blank page.");
                    store.getState().loadDoc(blankCampaignDoc());
                } else {
                    setStoredInvalid([]);
                    store.getState().loadDoc(result.data);
                }
            }
            setSavedVersion(store.getState().version);
            setStatus("ready");
        } catch (cause) {
            setLoadError(cause instanceof Error ? cause.message : "Failed to load the campaign.");
            setStatus("error");
        }
    }, [store, campaignId]);

    useEffect(() => {
        void load();
    }, [load]);

    const dirty = savedVersion !== null && version !== savedVersion;

    // Warn before discarding unsaved changes via browser chrome.
    useEffect(() => {
        if (!dirty || status !== "ready") return;
        const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [dirty, status]);

    const handleBackClick = useCallback(() => {
        if (dirty) {
            setConfirmLeaveOpen(true);
            return;
        }
        router.push("/customer-activation/campaigns");
    }, [dirty, router]);

    const overflowIds = Object.values(nodes)
        .filter((node) => node.x < 0 || node.y < 0 || node.x + node.w > CAMPAIGN_CANVAS.width || node.y + node.h > canvasHeight)
        .map((node) => node.id);

    const altMissingIds = Object.values(nodes)
        .filter((node) => node.type === "image" && (typeof node.props.alt !== "string" || node.props.alt.trim() === ""))
        .map((node) => node.id);

    const payloadBytes = useMemo(
        () =>
            campaignByteLength({
                version: 2,
                canvas: { width: CAMPAIGN_CANVAS.width, height: canvasHeight },
                pages,
                nodes,
            }),
        [canvasHeight, pages, nodes],
    );
    const payloadPct = Math.round((payloadBytes / CAMPAIGN_MAX_BYTES) * 100);
    const payloadOver = payloadBytes > CAMPAIGN_MAX_BYTES;
    const payloadWarn = !payloadOver && payloadPct >= 80;

    const handleSave = useCallback(async (): Promise<void> => {
        const state = store.getState();
        const doc = {
            version: 2 as const,
            canvas: { width: CAMPAIGN_CANVAS.width as 800, height: state.canvasHeight },
            pages: state.pages,
            nodes: state.nodes,
        };
        const parsed = campaignDocSchema.safeParse(doc);
        if (!parsed.success) {
            toast.error(parsed.error.issues[0]?.message ?? "Canvas failed validation.");
            return;
        }
        setSaving(true);
        try {
            const row = await updateCampaignContent(campaignId, parsed.data);
            const verify = await getCampaign(campaignId);
            const verified =
                verify !== null &&
                normaliseContentJson(verify.content_json) ===
                    normaliseContentJson(row.content_json ?? parsed.data);
            if (!verified) {
                toast.error("Save verification failed — please reload and try again.");
                return;
            }
            setSavedVersion(store.getState().version);
            toast.success("Canvas saved.");
        } catch (cause) {
            if (cause instanceof ContentSaveError && cause.errors.length > 0) {
                toast.error(cause.errors[0]?.message ?? "The server refused this canvas.");
            } else {
                toast.error(cause instanceof Error ? cause.message : "Save failed.");
            }
        } finally {
            setSaving(false);
        }
    }, [store, campaignId]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
                event.preventDefault();
                void handleSave();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [handleSave]);

    const handleDrop = useCallback(
        (event: React.DragEvent<HTMLDivElement>): void => {
            const state = store.getState();
            const currentZoom = state.viewport.zoom || 1;
            const host = event.currentTarget;
            let at: { x: number; y: number } | undefined;
            let dropPageId: string | undefined;
            const blocks = host.querySelectorAll("[data-campaign-block]");
            for (const block of Array.from(blocks)) {
                if (!(block instanceof HTMLElement)) continue;
                const rect = block.getBoundingClientRect();
                if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
                    continue;
                }
                dropPageId = state.pages[0]?.id;
                at = {
                    x: Math.max(0, (event.clientX - rect.left) / currentZoom - 60),
                    y: Math.max(0, (event.clientY - rect.top) / currentZoom - 20),
                };
                break;
            }

            const raw = event.dataTransfer.getData(CAMPAIGN_PALETTE_MIME);
            if (raw) {
                event.preventDefault();
                let payload: CampaignPaletteDnD;
                try {
                    payload = JSON.parse(raw) as CampaignPaletteDnD;
                } catch {
                    return;
                }
                if (!payload || typeof payload.kind !== "string") return;
                insertPaletteNode(store, payload, at, dropPageId);
                return;
            }

            const file = event.dataTransfer.files?.[0];
            if (!file || !file.type.startsWith("image/")) return;
            event.preventDefault();
            void processCampaignImageFile(file)
                .then((processed) => {
                    const current = store.getState();
                    const page = current.pages[0];
                    if (!page) return;
                    const maxW = 420;
                    const scale = Math.min(1, maxW / Math.max(1, processed.width));
                    const w = Math.max(60, Math.round(processed.width * scale));
                    const h = Math.max(40, Math.round(processed.height * scale));
                    const x = Math.max(0, Math.min(CAMPAIGN_CANVAS.width - w, Math.round(at ? at.x : 48)));
                    const y = Math.max(0, Math.min(current.canvasHeight - h, Math.round(at ? at.y : 48)));
                    const id = `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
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
                        page.id,
                    );
                    current.selectNodes([id]);
                    if (processed.compressed) {
                        toast.success("Image optimized and added to canvas.");
                    }
                })
                .catch((err) => {
                    toast.error(err instanceof Error ? err.message : "Could not add dropped image.");
                });
        },
        [store],
    );

    const dropHandlers = {
        onDragOver: (event: React.DragEvent<HTMLDivElement>): void => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
        },
        onDrop: handleDrop,
    };

    const zoomPercent = Math.round(zoom * 100);

    const handleZoomFit = useCallback((): void => {
        const scroll = document.querySelector("[data-campaign-studio-scroll]");
        const avail = (scroll instanceof HTMLElement ? scroll.clientWidth : CAMPAIGN_CANVAS.width) - 32;
        setViewport({ zoom: clampCampaignZoom(avail / CAMPAIGN_CANVAS.width) });
    }, [setViewport]);

    if (status === "loading") {
        return (
            <div className="flex h-full min-h-0 w-full flex-1 flex-col items-center justify-center gap-3" role="status" aria-label="Loading campaign">
                <Loader2 aria-hidden="true" className="size-8 animate-spin text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Loading campaign…</p>
            </div>
        );
    }

    if (status === "error") {
        return (
            <div className="flex h-full min-h-0 w-full flex-1 flex-col items-center justify-center">
                <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-lg border bg-card px-4 py-16 text-center">
                    <p className="text-sm text-muted-foreground">{loadError ?? "Could not load that campaign."}</p>
                    <div className="flex items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>
                        <Button size="sm" asChild>
                            <Link href="/customer-activation/campaigns">Back to campaigns</Link>
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    const inspector = (
        <div className="flex min-h-0 w-full flex-1 flex-col">
            <div className="shrink-0 border-b p-2">
                <div
                    aria-label="Inspector"
                    role="tablist"
                    className="grid grid-cols-2 gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={inspectorTab === "props"}
                        onClick={() => setInspectorTab("props")}
                        className={cn(
                            "h-7 rounded-md text-xs font-medium transition-colors",
                            inspectorTab === "props"
                                ? "bg-background text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        Properties
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={inspectorTab === "layers"}
                        onClick={() => setInspectorTab("layers")}
                        className={cn(
                            "h-7 rounded-md text-xs font-medium transition-colors",
                            inspectorTab === "layers"
                                ? "bg-background text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        Layers
                    </button>
                </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {inspectorTab === "props" ? <CampaignPropertyPanel store={store} /> : <CampaignLayersPanel store={store} />}
            </div>
        </div>
    );

    const workspace = (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden" {...dropHandlers}>
            <CampaignStageCanvas store={store} />
        </div>
    );

    return (
        <div className="flex h-full min-h-0 w-full flex-1 flex-col bg-background">
            <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-card px-3">
                <Button
                    type="button"
                    aria-label="Back to campaigns"
                    size="sm"
                    variant="ghost"
                    className="-ml-1 h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                    onClick={handleBackClick}
                >
                    <ArrowLeft className="size-3.5" aria-hidden />
                    <span className="hidden sm:inline">Back</span>
                </Button>
                <span className="h-4 w-px bg-border" aria-hidden />
                <span className="max-w-36 truncate text-sm font-semibold sm:max-w-60" title={campaignTitle}>
                    {campaignTitle}
                </span>
                <span className="hidden shrink-0 font-mono text-[11px] text-muted-foreground sm:inline" title={campaignCode}>
                    {campaignCode}
                </span>
                <span
                    aria-live="polite"
                    className={cn(
                        "hidden shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium sm:inline-flex",
                        dirty
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            : "border-border/70 bg-muted/40 text-muted-foreground",
                    )}
                >
                    <span
                        aria-hidden
                        className={cn(
                            "size-1.5 rounded-full",
                            saving
                                ? "animate-pulse bg-primary"
                                : dirty
                                  ? "bg-amber-500"
                                  : "bg-emerald-500",
                        )}
                    />
                    {saving ? "Saving…" : dirty ? "Unsaved" : "Saved"}
                </span>
                <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                    <div className="inline-flex items-center rounded-lg border border-border/60 bg-muted/40 p-0.5">
                        <Button aria-label="Undo" title="Undo" disabled={pastCount === 0} size="icon-sm" variant="ghost" className="size-7" onClick={() => undo()}>
                            <Undo2 className="size-3.5" aria-hidden />
                        </Button>
                        <Button aria-label="Redo" title="Redo" disabled={futureCount === 0} size="icon-sm" variant="ghost" className="size-7" onClick={() => redo()}>
                            <Redo2 className="size-3.5" aria-hidden />
                        </Button>
                    </div>
                    <div className="inline-flex items-center rounded-lg border border-border/60 bg-muted/40 p-0.5">
                        <Button aria-label="Zoom out" title="Zoom out" disabled={zoom <= CAMPAIGN_ZOOM_MIN} size="icon-sm" variant="ghost" className="size-7" onClick={() => setViewport({ zoom: clampCampaignZoom(zoom - CAMPAIGN_ZOOM_STEP) })}>
                            <ZoomOut className="size-3.5" aria-hidden />
                        </Button>
                        <Button
                            aria-label={`${zoomPercent}%, activate to reset to 100 percent`}
                            aria-live="polite"
                            className="hidden h-7 w-11 px-1 text-xs tabular-nums sm:inline-flex"
                            size="sm"
                            title="Reset zoom to 100%"
                            type="button"
                            variant="ghost"
                            onClick={() => setViewport({ zoom: 1 })}
                        >
                            {zoomPercent}%
                        </Button>
                        <Button aria-label="Zoom in" title="Zoom in" disabled={zoom >= CAMPAIGN_ZOOM_MAX} size="icon-sm" variant="ghost" className="size-7" onClick={() => setViewport({ zoom: clampCampaignZoom(zoom + CAMPAIGN_ZOOM_STEP) })}>
                            <ZoomIn className="size-3.5" aria-hidden />
                        </Button>
                        <Button
                            aria-label="Fit canvas width"
                            className="h-7 px-2 text-xs"
                            size="sm"
                            type="button"
                            variant="ghost"
                            onClick={handleZoomFit}
                        >
                            Fit
                        </Button>
                    </div>
                    <Button
                        aria-label="Preview campaign page"
                        title="Preview visitor view"
                        className="h-8 shrink-0 gap-1.5 px-2.5 text-xs"
                        size="sm"
                        type="button"
                        variant="outline"
                        onClick={() => setPreviewOpen(true)}
                    >
                        <Eye className="size-3.5" aria-hidden />
                        <span className="hidden sm:inline">Preview</span>
                    </Button>
                    <Button
                        aria-label="Save campaign canvas"
                        title="Save (Ctrl+S)"
                        className="h-8 shrink-0 gap-1.5 px-3 text-xs"
                        disabled={saving}
                        size="sm"
                        onClick={() => void handleSave()}
                    >
                        {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Save className="size-3.5" aria-hidden />}
                        <span className="hidden min-[400px]:inline">{saving ? "Saving…" : "Save"}</span>
                    </Button>
                </div>
            </header>
            <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b bg-card px-3 py-2">
                <div className="flex items-center gap-2">
                    <Label className="text-xs font-medium text-muted-foreground" htmlFor="campaign-canvas-height">Page height</Label>
                    <CanvasHeightField value={canvasHeight} onCommit={setCanvasHeight} />
                </div>
                <p id="campaign-canvas-height-hint" className="text-[11px] text-muted-foreground">
                    {CAMPAIGN_CANVAS.minHeight}–{CAMPAIGN_CANVAS.maxHeight}px, width fixed at {CAMPAIGN_CANVAS.width}px.
                </p>
                <div className="flex items-center gap-2">
                    <Label className="text-xs font-medium text-muted-foreground" htmlFor="campaign-canvas-snap">Snapping</Label>
                    <Switch checked={snapEnabled} id="campaign-canvas-snap" size="sm" onCheckedChange={setSnapEnabled} />
                </div>
                <span
                    className={cn(
                        "ml-auto rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums",
                        payloadOver
                            ? "border-destructive/40 bg-destructive/10 text-destructive"
                            : payloadWarn
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                              : "border-border/60 bg-muted/40 text-muted-foreground",
                    )}
                    title="Serialized JSON payload size vs. Directus 1 MB limit"
                >
                    {Math.max(1, Math.round(payloadBytes / 1024))} KB / {Math.round(CAMPAIGN_MAX_BYTES / 1024)} KB
                </span>
                {altMissingIds.length > 0 ? (
                    <p className="text-[11px] font-medium text-destructive" role="alert">
                        {altMissingIds.length} image{altMissingIds.length === 1 ? "" : "s"} missing alt text — saving is blocked.
                    </p>
                ) : null}
                {overflowIds.length > 0 ? (
                    <p className="text-[11px] font-medium text-destructive" role="alert">
                        {overflowIds.length} block{overflowIds.length === 1 ? "" : "s"} past the page edge: {overflowIds.slice(0, 6).join(", ")}{overflowIds.length > 6 ? ` +${overflowIds.length - 6} more` : ""}
                    </p>
                ) : null}
                {storedInvalid.length > 0 ? (
                    <p className="text-[11px] font-medium text-destructive" role="alert">
                        Saved content was invalid, so the editor started blank. Saving overwrites it.
                    </p>
                ) : null}
            </div>
            <div className="flex min-h-0 flex-1 overflow-hidden">
                <div className="hidden shrink-0 lg:block">
                    <CampaignPalette store={store} />
                </div>
                <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                    <div aria-label="Editor view" className="flex shrink-0 items-center gap-1 border-b bg-card p-2 lg:hidden" role="tablist">
                        {([
                            { value: "components", label: "Components" },
                            { value: "canvas", label: "Canvas" },
                            { value: "inspector", label: "Inspector" },
                        ] as const).map((tab) => (
                            <Button aria-selected={mobileTab === tab.value} role="tab" className={cn("flex-1")} key={tab.value} size="sm" variant={mobileTab === tab.value ? "secondary" : "ghost"} onClick={() => setMobileTab(tab.value)}>{tab.label}</Button>
                        ))}
                    </div>
                    <div className={mobileTab === "components" ? "min-h-0 flex-1 overflow-y-auto lg:hidden" : "hidden"}>
                        <CampaignPalette store={store} />
                    </div>
                    <div className={mobileTab === "inspector" ? "flex min-h-0 flex-1 flex-col overflow-hidden lg:hidden" : "hidden"}>
                        {inspector}
                    </div>
                    <div className={mobileTab === "canvas" ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "hidden min-h-0 flex-1 flex-col overflow-hidden lg:flex"}>
                        {workspace}
                    </div>
                </div>
                <div className="hidden w-[280px] shrink-0 flex-col border-l bg-card lg:flex">
                    {inspector}
                </div>
            </div>

            <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
                <DialogContent className="flex max-h-[92dvh] max-w-[880px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[880px]">
                    <DialogHeader className="shrink-0 border-b px-5 py-3.5">
                        <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
                            <span>Preview — {campaignTitle || "Campaign"}</span>
                            <span className="font-mono text-[11px] font-normal text-muted-foreground">
                                {CAMPAIGN_CANVAS.width} × {canvasHeight}px
                            </span>
                        </DialogTitle>
                    </DialogHeader>
                    <div className="flex-1 overflow-auto bg-muted/50 p-6">
                        <div
                            className="relative mx-auto overflow-hidden rounded-xl border bg-white text-black shadow-lg"
                            style={{ width: CAMPAIGN_CANVAS.width, height: canvasHeight }}
                        >
                            {(pages[0]?.rootIds ?? []).map((id) => {
                                const node = nodes[id];
                                if (!node) return null;
                                return <CampaignCardNode key={id} node={node} />;
                            })}
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            <AlertDialog open={confirmLeaveOpen} onOpenChange={setConfirmLeaveOpen}>
                <AlertDialogContent size="sm" className="w-[95vw] rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
                        <AlertDialogDescription>
                            You have unsaved canvas edits on &ldquo;{campaignTitle}&rdquo;. Leaving
                            now will discard them.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Stay</AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            onClick={() => router.push("/customer-activation/campaigns")}
                        >
                            Discard &amp; leave
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
