"use client";

import { useState } from "react";
import {
    ArrowRight,
    Circle,
    Diamond,
    Hexagon,
    Image as ImageIcon,
    LayoutGrid,
    Minus,
    MousePointerClick,
    Pentagon,
    Sparkles,
    Square,
    Star,
    Triangle,
    Type,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CampaignDocStore, CampaignNodeDraft } from "./store";
import { CAMPAIGN_PIXEL_DATA_URL } from "./campaignSample";

export type CampaignPaletteKind =
    | "text"
    | "text-heading"
    | "text-subheading"
    | "image"
    | "shape-rect"
    | "shape-ellipse"
    | "shape-line"
    | "shape-triangle"
    | "shape-diamond"
    | "shape-pentagon"
    | "shape-hexagon"
    | "shape-star"
    | "shape-arrow"
    | "preset-cta"
    | "preset-stat"
    | "preset-card";

export interface CampaignPaletteDnD {
    readonly kind: CampaignPaletteKind;
}

export const CAMPAIGN_PALETTE_MIME = "application/x-campaign-palette";

const CAMPAIGN_TEXT_FONT = "Arial, Helvetica, sans-serif";

let campaignPaletteSequence = 0;

function nextPaletteId(): string {
    campaignPaletteSequence += 1;
    return `campaign-node-${Date.now().toString(36)}-${campaignPaletteSequence}`;
}

export function buildCampaignDraft(kind: CampaignPaletteKind): CampaignNodeDraft {
    if (kind === "text-heading") {
        return {
            parentId: "stage",
            type: "text",
            x: 24,
            y: 24,
            w: 420,
            h: 56,
            rotation: 0,
            z: 0,
            opacity: 1,
            props: {
                text: "Add a heading",
                fontFamily: CAMPAIGN_TEXT_FONT,
                fontSize: 36,
                fontWeight: "bold",
                italic: false,
                underline: false,
                strikethrough: false,
                color: "#111111",
                align: "left",
                letterSpacing: -0.5,
                lineHeight: 1.2,
            },
        };
    }
    if (kind === "text-subheading") {
        return {
            parentId: "stage",
            type: "text",
            x: 24,
            y: 24,
            w: 340,
            h: 44,
            rotation: 0,
            z: 0,
            opacity: 1,
            props: {
                text: "Add a subheading",
                fontFamily: CAMPAIGN_TEXT_FONT,
                fontSize: 22,
                fontWeight: "bold",
                italic: false,
                underline: false,
                strikethrough: false,
                color: "#27272a",
                align: "left",
                letterSpacing: 0,
                lineHeight: 1.3,
            },
        };
    }
    if (kind === "text") {
        return {
            parentId: "stage",
            type: "text",
            x: 24,
            y: 24,
            w: 280,
            h: 44,
            rotation: 0,
            z: 0,
            opacity: 1,
            props: {
                text: "Add body text",
                fontFamily: CAMPAIGN_TEXT_FONT,
                fontSize: 16,
                fontWeight: "normal",
                italic: false,
                underline: false,
                strikethrough: false,
                color: "#111111",
                align: "left",
                letterSpacing: 0,
                lineHeight: 1.4,
            },
        };
    }
    if (kind === "image") {
        return {
            parentId: "stage",
            type: "image",
            x: 24,
            y: 24,
            w: 280,
            h: 180,
            rotation: 0,
            z: 0,
            opacity: 1,
            props: { src: CAMPAIGN_PIXEL_DATA_URL, alt: "", fit: "cover", radius: 8, mask: "none", opacity: 1 },
        };
    }
    const shape = kind.replace(/^shape-/, "") as
        | "rect"
        | "ellipse"
        | "line"
        | "triangle"
        | "diamond"
        | "pentagon"
        | "hexagon"
        | "star"
        | "arrow";
    return {
        parentId: "stage",
        type: "shape",
        x: 24,
        y: 24,
        w: shape === "line" ? 260 : shape === "arrow" ? 180 : 120,
        h: shape === "line" ? 8 : shape === "arrow" ? 64 : 100,
        rotation: 0,
        z: 0,
        opacity: 1,
        props: {
            shape,
            fill: "#2563eb",
            borderColor: "#1e40af",
            borderWidth: 0,
            radius: shape === "rect" ? 8 : 0,
            opacity: 1,
        },
    };
}

function buildPresetGroup(kind: "preset-cta" | "preset-stat" | "preset-card", baseX: number, baseY: number): CampaignNodeDraft[] {
    if (kind === "preset-cta") {
        const w = 220;
        const h = 48;
        const x = Math.max(0, Math.min(800 - w, baseX));
        const y = Math.max(0, baseY);
        return [
            {
                parentId: "stage",
                type: "shape",
                x,
                y,
                w,
                h,
                rotation: 0,
                z: 0,
                opacity: 1,
                props: { shape: "rect", fill: "#2563eb", borderColor: "#2563eb", borderWidth: 0, radius: 10, opacity: 1 },
            },
            {
                parentId: "stage",
                type: "text",
                x,
                y: y + 16,
                w,
                h: 20,
                rotation: 0,
                z: 0,
                opacity: 1,
                props: {
                    text: "Get Started",
                    fontFamily: CAMPAIGN_TEXT_FONT,
                    fontSize: 14,
                    fontWeight: "bold",
                    italic: false,
                    underline: false,
                    strikethrough: false,
                    color: "#ffffff",
                    align: "center",
                    letterSpacing: 0.2,
                    lineHeight: 1,
                    href: "/register",
                },
            },
        ];
    }
    if (kind === "preset-stat") {
        const w = 220;
        const h = 112;
        const x = Math.max(0, Math.min(800 - w, baseX));
        const y = Math.max(0, baseY);
        return [
            {
                parentId: "stage",
                type: "shape",
                x,
                y,
                w,
                h,
                rotation: 0,
                z: 0,
                opacity: 1,
                props: { shape: "rect", fill: "#0f172a", borderColor: "#334155", borderWidth: 1, radius: 14, opacity: 1 },
            },
            {
                parentId: "stage",
                type: "text",
                x: x + 20,
                y: y + 18,
                w: w - 40,
                h: 36,
                rotation: 0,
                z: 0,
                opacity: 1,
                props: {
                    text: "Up to 65%",
                    fontFamily: CAMPAIGN_TEXT_FONT,
                    fontSize: 26,
                    fontWeight: "bold",
                    italic: false,
                    underline: false,
                    strikethrough: false,
                    color: "#fbbf24",
                    align: "left",
                    letterSpacing: -0.4,
                    lineHeight: 1.15,
                },
            },
            {
                parentId: "stage",
                type: "text",
                x: x + 20,
                y: y + 60,
                w: w - 40,
                h: 36,
                rotation: 0,
                z: 0,
                opacity: 1,
                props: {
                    text: "Key outcome or savings highlight.",
                    fontFamily: CAMPAIGN_TEXT_FONT,
                    fontSize: 12,
                    fontWeight: "normal",
                    italic: false,
                    underline: false,
                    strikethrough: false,
                    color: "#cbd5e1",
                    align: "left",
                    letterSpacing: 0,
                    lineHeight: 1.4,
                },
            },
        ];
    }
    const w = 240;
    const h = 168;
    const x = Math.max(0, Math.min(800 - w, baseX));
    const y = Math.max(0, baseY);
    return [
        {
            parentId: "stage",
            type: "shape",
            x,
            y,
            w,
            h,
            rotation: 0,
            z: 0,
            opacity: 1,
            props: { shape: "rect", fill: "#ffffff", borderColor: "#e2e8f0", borderWidth: 1, radius: 14, opacity: 1 },
        },
        {
            parentId: "stage",
            type: "shape",
            x: x + 20,
            y: y + 20,
            w: 36,
            h: 4,
            rotation: 0,
            z: 0,
            opacity: 1,
            props: { shape: "rect", fill: "#2563eb", borderColor: "#2563eb", borderWidth: 0, radius: 2, opacity: 1 },
        },
        {
            parentId: "stage",
            type: "text",
            x: x + 20,
            y: y + 36,
            w: w - 40,
            h: 26,
            rotation: 0,
            z: 0,
            opacity: 1,
            props: {
                text: "Feature title",
                fontFamily: CAMPAIGN_TEXT_FONT,
                fontSize: 16,
                fontWeight: "bold",
                italic: false,
                underline: false,
                strikethrough: false,
                color: "#0f172a",
                align: "left",
                letterSpacing: 0,
                lineHeight: 1.25,
            },
        },
        {
            parentId: "stage",
            type: "text",
            x: x + 20,
            y: y + 68,
            w: w - 40,
            h: 80,
            rotation: 0,
            z: 0,
            opacity: 1,
            props: {
                text: "Short benefit description explaining why referrals convert quickly.",
                fontFamily: CAMPAIGN_TEXT_FONT,
                fontSize: 13,
                fontWeight: "normal",
                italic: false,
                underline: false,
                strikethrough: false,
                color: "#475569",
                align: "left",
                letterSpacing: 0,
                lineHeight: 1.5,
            },
        },
    ];
}

export function insertPaletteNode(
    store: CampaignDocStore,
    payload: CampaignPaletteDnD,
    at?: { x: number; y: number },
    pageId?: string,
): string | null {
    const state = store.getState();
    const targetId = pageId ?? state.activePageId;
    const target = state.pages.find((page) => page.id === targetId) ?? null;
    if (!target) return null;
    const count = target.rootIds.length;
    const x = at ? Math.max(0, Math.round(at.x)) : 48 + (count % 5) * 20;
    const y = at ? Math.max(0, Math.round(at.y)) : 48 + (count % 5) * 20;

    if (payload.kind === "preset-cta" || payload.kind === "preset-stat" || payload.kind === "preset-card") {
        const drafts = buildPresetGroup(payload.kind, x, y);
        const created: string[] = [];
        state.beginGesture();
        for (const draft of drafts) {
            const id = store.getState().addNode({ ...draft, id: nextPaletteId() }, target.id);
            if (id) created.push(id);
        }
        store.getState().endGesture();
        if (created.length > 0) {
            store.getState().setActivePage(target.id);
            store.getState().selectNodes(created);
        }
        return created[0] ?? null;
    }

    const draft = buildCampaignDraft(payload.kind);
    const id = state.addNode({ ...draft, id: nextPaletteId(), x, y }, target.id);
    if (id) {
        state.setActivePage(target.id);
        state.selectNodes([id]);
    }
    return id;
}

function dragPayload(event: React.DragEvent, payload: CampaignPaletteDnD): void {
    event.dataTransfer.setData(CAMPAIGN_PALETTE_MIME, JSON.stringify(payload));
    event.dataTransfer.effectAllowed = "copy";
}

const TEXT_PRESETS: ReadonlyArray<{
    kind: CampaignPaletteKind;
    label: string;
    sampleClass: string;
    keywords: string;
}> = [
    { kind: "text-heading", label: "Heading", sampleClass: "text-base font-bold", keywords: "text heading title h1" },
    { kind: "text-subheading", label: "Subheading", sampleClass: "text-sm font-semibold", keywords: "text subheading subtitle h2" },
    { kind: "text", label: "Body text", sampleClass: "text-xs font-normal", keywords: "text body paragraph copy" },
];

const SHAPE_PRESETS = [
    { kind: "shape-rect" as const, label: "Rectangle", Icon: Square },
    { kind: "shape-ellipse" as const, label: "Ellipse", Icon: Circle },
    { kind: "shape-line" as const, label: "Line", Icon: Minus },
    { kind: "shape-triangle" as const, label: "Triangle", Icon: Triangle },
    { kind: "shape-diamond" as const, label: "Diamond", Icon: Diamond },
    { kind: "shape-pentagon" as const, label: "Pentagon", Icon: Pentagon },
    { kind: "shape-hexagon" as const, label: "Hexagon", Icon: Hexagon },
    { kind: "shape-star" as const, label: "Star", Icon: Star },
    { kind: "shape-arrow" as const, label: "Arrow", Icon: ArrowRight },
];

const STARTER_PRESETS = [
    { kind: "preset-cta" as const, label: "CTA Button", Icon: MousePointerClick, keywords: "button cta link pill" },
    { kind: "preset-stat" as const, label: "Stat Card", Icon: Sparkles, keywords: "stat metric kpi number card" },
    { kind: "preset-card" as const, label: "Feature Card", Icon: LayoutGrid, keywords: "feature card box section" },
];

export function CampaignPalette({ store }: { readonly store: CampaignDocStore }) {
    const [query, setQuery] = useState("");

    const q = query.trim().toLowerCase();
    const match = (label: string): boolean => q === "" || label.toLowerCase().includes(q);

    const visibleTexts = TEXT_PRESETS.filter((item) => match(`${item.label} ${item.keywords}`));
    const visibleStarters = STARTER_PRESETS.filter((item) => match(`${item.label} ${item.keywords}`));
    const showImage = match("photo image upload picture");
    const visibleShapes = SHAPE_PRESETS.filter((item) => match(`${item.label} shape`));
    const hasAny = visibleTexts.length > 0 || visibleStarters.length > 0 || showImage || visibleShapes.length > 0;

    const chipClass =
        "group flex w-full items-center gap-2 rounded-lg border bg-card p-2.5 text-left transition duration-150 hover:-translate-y-0.5 hover:border-primary/40";

    return (
        <aside aria-label="Components" className="flex h-full w-full flex-col bg-card md:w-60 md:border-r">
            <div className="flex h-11 shrink-0 items-center border-b px-4">
                <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    Components
                </span>
            </div>
            <div className="shrink-0 border-b p-2">
                <Input
                    aria-label="Search components"
                    className="h-8 text-xs"
                    placeholder="Search components…"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                />
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
                {!hasAny ? (
                    <p className="px-2 py-8 text-center text-xs text-muted-foreground">
                        No components match &ldquo;{query.trim()}&rdquo;.
                    </p>
                ) : null}

                {visibleTexts.length > 0 ? (
                    <section className="flex flex-col gap-2">
                        <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                            Text
                        </h3>
                        {visibleTexts.map((item) => (
                            <button
                                key={item.kind}
                                className={chipClass}
                                draggable
                                type="button"
                                onClick={() => insertPaletteNode(store, { kind: item.kind })}
                                onDragStart={(event) => dragPayload(event, { kind: item.kind })}
                            >
                                <Type
                                    aria-hidden="true"
                                    className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
                                />
                                <span className={cn("truncate leading-tight", item.sampleClass)}>
                                    {item.label}
                                </span>
                            </button>
                        ))}
                    </section>
                ) : null}

                {visibleStarters.length > 0 ? (
                    <section className="flex flex-col gap-2">
                        <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                            Starter blocks
                        </h3>
                        {visibleStarters.map((item) => (
                            <button
                                key={item.kind}
                                className={chipClass}
                                draggable
                                type="button"
                                onClick={() => insertPaletteNode(store, { kind: item.kind })}
                                onDragStart={(event) => dragPayload(event, { kind: item.kind })}
                            >
                                <item.Icon
                                    aria-hidden="true"
                                    className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
                                />
                                <span className="truncate text-xs font-medium">{item.label}</span>
                            </button>
                        ))}
                    </section>
                ) : null}

                {showImage ? (
                    <section className="flex flex-col gap-2">
                        <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                            Image
                        </h3>
                        <button
                            className={chipClass}
                            draggable
                            type="button"
                            onClick={() => insertPaletteNode(store, { kind: "image" })}
                            onDragStart={(event) => dragPayload(event, { kind: "image" })}
                        >
                            <ImageIcon
                                aria-hidden="true"
                                className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
                            />
                            <span className="text-xs font-medium">Image</span>
                        </button>
                    </section>
                ) : null}

                {visibleShapes.length > 0 ? (
                    <section className="flex flex-col gap-2">
                        <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                            Shapes
                        </h3>
                        <div className="grid grid-cols-2 gap-2">
                            {visibleShapes.map((item) => (
                                <button
                                    className={cn(chipClass, "flex-col items-center gap-1.5 p-2.5 text-center")}
                                    draggable
                                    key={item.kind}
                                    type="button"
                                    onClick={() => insertPaletteNode(store, { kind: item.kind })}
                                    onDragStart={(event) => dragPayload(event, { kind: item.kind })}
                                >
                                    <item.Icon
                                        aria-hidden="true"
                                        className="size-4 text-muted-foreground group-hover:text-primary"
                                    />
                                    <span className="text-[11px] font-medium">{item.label}</span>
                                </button>
                            ))}
                        </div>
                    </section>
                ) : null}
            </div>
            <div className="shrink-0 border-t p-3">
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Drag onto the page or click to insert. Hold <kbd className="rounded border px-1 font-mono text-[10px]">Shift</kbd> to keep ratio while resizing.
                </p>
            </div>
        </aside>
    );
}
