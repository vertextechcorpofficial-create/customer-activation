"use client";

import { useId, useState } from "react";
import type { ReactNode } from "react";
import {
    AlignCenter,
    AlignCenterHorizontal,
    AlignCenterVertical,
    AlignEndHorizontal,
    AlignEndVertical,
    AlignHorizontalSpaceAround,
    AlignLeft,
    AlignRight,
    AlignStartHorizontal,
    AlignStartVertical,
    AlignVerticalSpaceAround,
    Bold,
    ChevronDown,
    ChevronUp,
    Italic,
    LockOpen,
    Strikethrough,
    Trash2,
    Underline,
    X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { CAMPAIGN_CANVAS, isCampaignTextHref, type CampaignNode } from "./schema";
import { activePageOf, type CampaignDocStore } from "./store";
import { CAMPAIGN_RASTER_MIMES, processCampaignImageFile } from "./image-utils";

const CAMPAIGN_FONT_CHOICES = ["Arial, Helvetica, sans-serif", "Arial Black, Arial, sans-serif", "Georgia, serif", "Times New Roman, serif", "Verdana, Geneva, sans-serif", "Courier New, monospace"];

const BRAND_SWATCHES = ["#064e3b", "#f59e0b", "#0f172a", "#1e1b4b", "#2563eb", "#10b981", "#ffffff", "#475569"] as const;

function collectPaletteSwatches(nodes: Readonly<Record<string, CampaignNode>>): string[] {
    const seen = new Set<string>();
    const list: string[] = [];
    const add = (raw: unknown) => {
        if (typeof raw !== "string") return;
        const hex = raw.trim().toLowerCase();
        if (!/^#[0-9a-f]{6}$/.test(hex) || seen.has(hex)) return;
        seen.add(hex);
        list.push(hex);
    };
    for (const item of Object.values(nodes)) {
        if (item.type === "shape") {
            add(item.props.fill);
            if (item.props.borderWidth > 0) add(item.props.borderColor);
        } else if (item.type === "text") {
            add(item.props.color);
        }
    }
    for (const brand of BRAND_SWATCHES) add(brand);
    return list.slice(0, 14);
}

function propString(node: CampaignNode, key: string, fallback = ""): string {
    const value = (node.props as unknown as Record<string, unknown>)[key];
    return typeof value === "string" ? value : fallback;
}

function propNumber(node: CampaignNode, key: string, fallback: number): number {
    const value = (node.props as unknown as Record<string, unknown>)[key];
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function propBool(node: CampaignNode, key: string): boolean {
    return (node.props as unknown as Record<string, unknown>)[key] === true;
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
    return (
        <section className="flex flex-col gap-2.5">
            <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{title}</h3>
            <div className="grid grid-cols-2 gap-2.5">{children}</div>
        </section>
    );
}

function NumericField({ label, value, step, min, max, onCommit }: { readonly label: string; readonly value: number; readonly step?: number; readonly min?: number; readonly max?: number; readonly onCommit: (next: number) => void }) {
    const id = useId();
    const [draft, setDraft] = useState(String(value));
    const [prev, setPrev] = useState(value);
    const [focused, setFocused] = useState(false);
    if (prev !== value) {
        setPrev(value);
        // Do not clobber text being typed; resync once the field is not focused.
        if (!focused) setDraft(String(value));
    }
    const commitDraft = (raw: string): void => {
        const trimmed = raw.trim();
        if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
            // Empty or non-numeric: restore the last committed value.
            setDraft(String(value));
            return;
        }
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) {
            setDraft(String(value));
            return;
        }
        const floored = min !== undefined ? Math.max(min, parsed) : parsed;
        const clamped = max !== undefined ? Math.min(max, floored) : floored;
        setDraft(String(clamped));
        if (clamped !== value) onCommit(clamped);
    };
    const stepValue = step ?? 1;
    const nudge = (direction: 1 | -1): void => {
        const trimmed = draft.trim();
        const base = trimmed === "" ? value : Number(trimmed);
        const current = Number.isFinite(base) ? base : value;
        const decimals = String(stepValue).split(".")[1]?.length ?? 0;
        const raw = current + direction * stepValue;
        const rounded = Number(raw.toFixed(decimals));
        const next = min !== undefined ? Math.max(min, rounded) : rounded;
        const clamped = max !== undefined ? Math.min(max, next) : next;
        setDraft(String(clamped));
        onCommit(clamped);
    };
    return (
        <div className="space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground" htmlFor={id}>{label}</Label>
            <div className="relative">
                <Input
                    className="h-8 pr-8 text-xs tabular-nums"
                    id={id}
                    inputMode="decimal"
                    max={max}
                    min={min}
                    step={step ?? "any"}
                    type="number"
                    value={draft}
                    onChange={(event) => {
                        // While focused accept any numeric sequence and the empty
                        // string verbatim; reject anything else without rewriting.
                        const next = event.target.value;
                        if (next === "" || /^-?\d*(\.\d*)?$/.test(next)) setDraft(next);
                    }}
                    onFocus={() => setFocused(true)}
                    onBlur={(event) => {
                        setFocused(false);
                        commitDraft(event.target.value);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur();
                    }}
                />
                <div className="absolute right-1 top-1/2 flex -translate-y-1/2 flex-col overflow-hidden rounded">
                    <button
                        aria-label={`Increase ${label}`}
                        className="flex h-3.5 w-5 items-center justify-center text-muted-foreground transition hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        type="button"
                        onClick={() => nudge(1)}
                    >
                        <ChevronUp aria-hidden="true" className="size-3" />
                    </button>
                    <button
                        aria-label={`Decrease ${label}`}
                        className="flex h-3.5 w-5 items-center justify-center text-muted-foreground transition hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        type="button"
                        onClick={() => nudge(-1)}
                    >
                        <ChevronDown aria-hidden="true" className="size-3" />
                    </button>
                </div>
            </div>
        </div>
    );
}

function TextField({ label, value, span, mono, required, error, onCommit }: { readonly label: string; readonly value: string; readonly span?: boolean; readonly mono?: boolean; readonly required?: boolean; readonly error?: string | null; readonly onCommit: (next: string) => void }) {
    const id = useId();
    return (
        <div className={cn("space-y-1.5", span && "col-span-2")}>
            <Label className="text-xs font-medium text-muted-foreground" htmlFor={id}>
                {label}{required ? " *" : ""}
            </Label>
            <Input
                aria-invalid={error != null}
                className={cn("h-8 text-xs", mono && "font-mono", error && "border-destructive")}
                id={id}
                value={value}
                onChange={(event) => onCommit(event.target.value)}
            />
            {error ? <p className="text-[11px] leading-snug text-destructive" role="alert">{error}</p> : null}
        </div>
    );
}

function ColorField({
    label,
    value,
    fallback,
    swatches,
    onCommit,
}: {
    readonly label: string;
    readonly value: string;
    readonly fallback: string;
    readonly swatches?: readonly string[];
    readonly onCommit: (next: string) => void;
}) {
    const id = useId();
    const swatch = /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
    return (
        <div className="col-span-2 space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground" htmlFor={id}>{label}</Label>
            <div className="flex items-center gap-2">
                <input
                    aria-label={`${label} swatch`}
                    className="h-8 w-10 shrink-0 cursor-pointer rounded-md border bg-card"
                    type="color"
                    value={swatch}
                    onChange={(event) => onCommit(event.target.value)}
                />
                <Input className="h-8 text-xs tabular-nums" id={id} spellCheck={false} value={value} onChange={(event) => onCommit(event.target.value)} />
            </div>
            {swatches && swatches.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {swatches.map((hex) => (
                        <button
                            key={hex}
                            type="button"
                            title={hex}
                            aria-label={`Set ${label.toLowerCase()} to ${hex}`}
                            onClick={() => onCommit(hex)}
                            className={cn(
                                "size-4 rounded-sm border border-border/80 transition-transform hover:scale-110",
                                value.toLowerCase() === hex.toLowerCase() && "ring-2 ring-primary ring-offset-1 ring-offset-card",
                            )}
                            style={{ backgroundColor: hex }}
                        />
                    ))}
                </div>
            ) : null}
        </div>
    );
}

function AlignField({ node, store }: { readonly node: CampaignNode; readonly store: CampaignDocStore }) {
    const updateProps = store((state) => state.updateProps);
    const current = propString(node, "align", "left");
    const options = [
        { value: "left", label: "Align left", Icon: AlignLeft },
        { value: "center", label: "Align center", Icon: AlignCenter },
        { value: "right", label: "Align right", Icon: AlignRight },
    ];
    return (
        <div className="col-span-2 space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground" id={`campaign-align-${node.id}`}>Alignment</span>
            <div aria-labelledby={`campaign-align-${node.id}`} className="flex items-center gap-1" role="group">
                {options.map(({ value, label, Icon }) => (
                    <Button aria-label={label} aria-pressed={current === value} key={value} size="icon-sm" variant={current === value ? "secondary" : "ghost"} onClick={() => updateProps(node.id, { align: value })}>
                        <Icon />
                    </Button>
                ))}
            </div>
        </div>
    );
}

function TextStyleToggles({ node, store }: { readonly node: CampaignNode; readonly store: CampaignDocStore }) {
    const updateProps = store((state) => state.updateProps);
    const bold = propString(node, "fontWeight", "normal") === "bold";
    const italic = propBool(node, "italic");
    const underline = propBool(node, "underline");
    const strikethrough = propBool(node, "strikethrough");
    const toggles = [
        { label: "Bold", pressed: bold, Icon: Bold, onClick: () => updateProps(node.id, { fontWeight: bold ? "normal" : "bold" }) },
        { label: "Italic", pressed: italic, Icon: Italic, onClick: () => updateProps(node.id, { italic: !italic }) },
        { label: "Underline", pressed: underline, Icon: Underline, onClick: () => updateProps(node.id, { underline: !underline }) },
        { label: "Strikethrough", pressed: strikethrough, Icon: Strikethrough, onClick: () => updateProps(node.id, { strikethrough: !strikethrough }) },
    ];
    return (
        <div className="col-span-2 space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Style</span>
            <div aria-label="Text style" className="flex items-center gap-1" role="group">
                {toggles.map(({ label, pressed, Icon, onClick }) => (
                    <Button aria-label={label} aria-pressed={pressed} key={label} size="icon-sm" variant={pressed ? "secondary" : "ghost"} onClick={onClick}>
                        <Icon />
                    </Button>
                ))}
            </div>
        </div>
    );
}

function ToggleRow({ label, checked, onChange }: { readonly label: string; readonly checked: boolean; readonly onChange: (next: boolean) => void }) {
    const id = useId();
    return (
        <div className="col-span-2 flex items-center justify-between gap-2">
            <Label className="text-xs font-medium text-muted-foreground" htmlFor={id}>{label}</Label>
            <Switch checked={checked} id={id} size="sm" onCheckedChange={onChange} />
        </div>
    );
}

function SelectRow({ label, value, options, onChange }: { readonly label: string; readonly value: string; readonly options: readonly { readonly value: string; readonly label: string }[]; readonly onChange: (next: string) => void }) {
    return (
        <div className="col-span-2 space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">{label}</span>
            <Select value={value} onValueChange={onChange}>
                <SelectTrigger aria-label={label} className="h-8 w-full text-xs" size="sm">
                    <SelectValue placeholder={label} />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                    {options.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}

function TextHrefField({ node, store }: { readonly node: CampaignNode; readonly store: CampaignDocStore }) {
    const id = useId();
    const updateProps = store((state) => state.updateProps);
    const raw = propString(node, "href", "");
    const trimmed = raw.trim();
    const error = trimmed === "" || isCampaignTextHref(trimmed)
        ? null
        : "Use a site-relative path starting with / or an https:// URL.";
    return (
        <div className="col-span-2 space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground" htmlFor={id}>Link (optional)</Label>
            <div className="flex items-center gap-1.5">
                <Input
                    aria-invalid={error !== null}
                    className={cn("h-8 text-xs", error && "border-destructive")}
                    id={id}
                    inputMode="url"
                    placeholder="/offers/summer or https://…"
                    spellCheck={false}
                    value={raw}
                    onChange={(event) => updateProps(node.id, { href: event.target.value })}
                />
                {raw !== "" ? (
                    <Button
                        aria-label="Clear link"
                        className="shrink-0"
                        size="icon-sm"
                        type="button"
                        variant="ghost"
                        onClick={() => updateProps(node.id, { href: undefined })}
                    >
                        <X />
                    </Button>
                ) : null}
            </div>
            {error !== null ? <p className="text-[11px] leading-snug text-destructive" role="alert">{error}</p> : null}
        </div>
    );
}

function ImageAssetField({ node, store }: { readonly node: CampaignNode; readonly store: CampaignDocStore }) {
    const pickerId = useId();
    const updateProps = store((state) => state.updateProps);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    return (
        <div className="col-span-2 space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground" htmlFor={pickerId}>Upload raster image</Label>
            <Input
                accept={CAMPAIGN_RASTER_MIMES.join(",")}
                aria-invalid={error !== null}
                className={cn("h-8 text-xs", error && "border-destructive")}
                disabled={uploading}
                id={pickerId}
                type="file"
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    setUploading(true);
                    setError(null);
                    void processCampaignImageFile(file)
                        .then((processed) => {
                            const currentAlt = propString(node, "alt", "").trim();
                            updateProps(node.id, {
                                src: processed.dataUrl,
                                ...(currentAlt === "" && processed.alt !== "" ? { alt: processed.alt } : {}),
                            });
                        })
                        .catch((err) => {
                            setError(err instanceof Error ? err.message : "Image upload failed");
                        })
                        .finally(() => {
                            setUploading(false);
                        });
                }}
            />
            {uploading ? <p aria-live="polite" className="text-[11px] text-muted-foreground">Reading file…</p> : null}
            {error !== null ? <p className="text-[11px] leading-snug text-destructive" role="alert">{error}</p> : null}
        </div>
    );
}

export function CampaignPropertyPanel({ store }: { readonly store: CampaignDocStore }) {
    const nodes = store((state) => state.nodes);
    const selection = store((state) => state.selection);
    const canvasHeight = store((state) => state.canvasHeight);
    const updateProps = store((state) => state.updateProps);
    const moveNode = store((state) => state.moveNode);
    const resizeNode = store((state) => state.resizeNode);
    const rotateNode = store((state) => state.rotateNode);
    const setOpacity = store((state) => state.setOpacity);
    const reorderNode = store((state) => state.reorderNode);
    const reorderNodeTo = store((state) => state.reorderNodeTo);
    const removeNode = store((state) => state.removeNode);
    const setLocked = store((state) => state.setLocked);
    const beginGesture = store((state) => state.beginGesture);
    const endGesture = store((state) => state.endGesture);

    const node = selection.length === 1 && selection[0] !== undefined ? nodes[selection[0]] : undefined;
    const paletteSwatches = collectPaletteSwatches(nodes);

    if (!node) {
        const multiNodes = selection
            .map((id) => nodes[id])
            .filter((n): n is CampaignNode => n !== undefined && !n.locked);

        const alignGroup = (edge: "left" | "centerH" | "right" | "top" | "centerV" | "bottom"): void => {
            if (multiNodes.length < 2) return;
            const minX = Math.min(...multiNodes.map((n) => n.x));
            const maxX = Math.max(...multiNodes.map((n) => n.x + n.w));
            const minY = Math.min(...multiNodes.map((n) => n.y));
            const maxY = Math.max(...multiNodes.map((n) => n.y + n.h));
            const midX = (minX + maxX) / 2;
            const midY = (minY + maxY) / 2;
            beginGesture();
            for (const item of multiNodes) {
                if (edge === "left") moveNode(item.id, minX, item.y);
                else if (edge === "centerH") moveNode(item.id, Math.round(midX - item.w / 2), item.y);
                else if (edge === "right") moveNode(item.id, maxX - item.w, item.y);
                else if (edge === "top") moveNode(item.id, item.x, minY);
                else if (edge === "centerV") moveNode(item.id, item.x, Math.round(midY - item.h / 2));
                else moveNode(item.id, item.x, maxY - item.h);
            }
            endGesture();
        };

        const distributeGroup = (axis: "h" | "v"): void => {
            if (multiNodes.length < 3) return;
            const sorted = [...multiNodes].sort((a, b) => (axis === "h" ? a.x - b.x : a.y - b.y));
            const first = sorted[0];
            const last = sorted[sorted.length - 1];
            if (!first || !last) return;
            const totalSpan = axis === "h" ? last.x + last.w - first.x : last.y + last.h - first.y;
            const sumSizes = sorted.reduce((acc, item) => acc + (axis === "h" ? item.w : item.h), 0);
            const gap = (totalSpan - sumSizes) / (sorted.length - 1);
            let cursor = axis === "h" ? first.x + first.w : first.y + first.h;
            beginGesture();
            for (let i = 1; i < sorted.length - 1; i += 1) {
                const item = sorted[i];
                if (!item) continue;
                cursor += gap;
                if (axis === "h") {
                    moveNode(item.id, Math.round(cursor), item.y);
                    cursor += item.w;
                } else {
                    moveNode(item.id, item.x, Math.round(cursor));
                    cursor += item.h;
                }
            }
            endGesture();
        };

        return (
            <aside aria-label="Properties" className="flex min-h-0 w-full flex-1 flex-col bg-card">
                <div className="flex h-11 shrink-0 items-center justify-between border-b px-4">
                    <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                        Properties
                    </span>
                    {selection.length > 1 ? (
                        <span className="rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums">
                            {selection.length} selected
                        </span>
                    ) : null}
                </div>
                {selection.length > 1 ? (
                    <div className="flex flex-col gap-5 p-4">
                        <Section title="Align selection">
                            <div className="col-span-2 grid grid-cols-6 gap-1">
                                <Button aria-label="Align left" title="Align left" size="icon-sm" variant="outline" onClick={() => alignGroup("left")}>
                                    <AlignStartVertical className="size-3.5" aria-hidden />
                                </Button>
                                <Button aria-label="Align horizontal center" title="Align center" size="icon-sm" variant="outline" onClick={() => alignGroup("centerH")}>
                                    <AlignCenterVertical className="size-3.5" aria-hidden />
                                </Button>
                                <Button aria-label="Align right" title="Align right" size="icon-sm" variant="outline" onClick={() => alignGroup("right")}>
                                    <AlignEndVertical className="size-3.5" aria-hidden />
                                </Button>
                                <Button aria-label="Align top" title="Align top" size="icon-sm" variant="outline" onClick={() => alignGroup("top")}>
                                    <AlignStartHorizontal className="size-3.5" aria-hidden />
                                </Button>
                                <Button aria-label="Align vertical middle" title="Align middle" size="icon-sm" variant="outline" onClick={() => alignGroup("centerV")}>
                                    <AlignCenterHorizontal className="size-3.5" aria-hidden />
                                </Button>
                                <Button aria-label="Align bottom" title="Align bottom" size="icon-sm" variant="outline" onClick={() => alignGroup("bottom")}>
                                    <AlignEndHorizontal className="size-3.5" aria-hidden />
                                </Button>
                            </div>
                        </Section>
                        {multiNodes.length >= 3 ? (
                            <Section title="Distribute">
                                <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => distributeGroup("h")}>
                                    <AlignHorizontalSpaceAround className="size-3.5" aria-hidden />
                                    Horizontal
                                </Button>
                                <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => distributeGroup("v")}>
                                    <AlignVerticalSpaceAround className="size-3.5" aria-hidden />
                                    Vertical
                                </Button>
                            </Section>
                        ) : null}
                        <Section title="Actions">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="col-span-2 gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                                onClick={() => {
                                    beginGesture();
                                    for (const id of [...selection]) removeNode(id);
                                    endGesture();
                                }}
                            >
                                <Trash2 className="size-3.5" aria-hidden />
                                Delete {selection.length} blocks
                            </Button>
                        </Section>
                    </div>
                ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
                        <p className="text-xs font-medium">No block selected</p>
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                            Click a block on the canvas or in Layers to edit its properties here.
                        </p>
                    </div>
                )}
            </aside>
        );
    }

    const reorder = (direction: "up" | "down"): void => {
        beginGesture();
        reorderNode(node.id, direction);
        endGesture();
    };

    const reorderExtreme = (to: "front" | "back"): void => {
        const page = activePageOf(store.getState());
        if (!page || page.rootIds.length === 0) return;
        beginGesture();
        reorderNodeTo(node.id, to === "front" ? page.rootIds.length - 1 : 0);
        endGesture();
    };

    const alignToPage = (edge: "left" | "centerH" | "right" | "top" | "centerV" | "bottom"): void => {
        if (node.locked) return;
        beginGesture();
        if (edge === "left") moveNode(node.id, 0, node.y);
        else if (edge === "centerH") moveNode(node.id, Math.round((CAMPAIGN_CANVAS.width - node.w) / 2), node.y);
        else if (edge === "right") moveNode(node.id, Math.max(0, CAMPAIGN_CANVAS.width - node.w), node.y);
        else if (edge === "top") moveNode(node.id, node.x, 0);
        else if (edge === "centerV") moveNode(node.id, node.x, Math.round((canvasHeight - node.h) / 2));
        else moveNode(node.id, node.x, Math.max(0, canvasHeight - node.h));
        endGesture();
    };

    const isLocked = node.locked === true;
    const altMissing = node.type === "image" && propString(node, "alt", "").trim() === "";

    return (
        <aside aria-label="Properties" className="flex min-h-0 w-full flex-1 flex-col bg-card">
            <div className="flex h-11 shrink-0 items-center justify-between border-b px-4">
                <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Properties</span>
                <span className="rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize">{node.type}</span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
                {isLocked ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                        <span className="font-medium">Block is locked</span>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() => setLocked(node.id, false)}
                        >
                            <LockOpen className="size-3" aria-hidden />
                            Unlock
                        </Button>
                    </div>
                ) : (
                    <Section title="Lock">
                        <ToggleRow label="Locked" checked={false} onChange={(next) => setLocked(node.id, next)} />
                    </Section>
                )}
                <div className={cn("flex flex-col gap-5", isLocked && "pointer-events-none opacity-50")}>
                {node.type === "image" ? (
                    <Section title="Image">
                        <ImageAssetField node={node} store={store} />
                        <TextField
                            label="Alt text"
                            span
                            value={propString(node, "alt", "")}
                            required
                            error={altMissing ? "Describe the image for screen readers — saving is blocked until this is set." : null}
                            onCommit={(next) => updateProps(node.id, { alt: next })}
                        />
                        <SelectRow
                            label="Fit"
                            value={propString(node, "fit", "cover")}
                            options={[{ value: "cover", label: "Cover" }, { value: "contain", label: "Contain" }, { value: "fill", label: "Fill" }]}
                            onChange={(next) => updateProps(node.id, { fit: next })}
                        />
                        <NumericField label="Corner radius" value={propNumber(node, "radius", 0)} min={0} onCommit={(next) => updateProps(node.id, { radius: Math.max(0, next) })} />
                        <SelectRow
                            label="Mask"
                            value={propString(node, "mask", "none")}
                            options={[{ value: "none", label: "None" }, { value: "circle", label: "Circle" }, { value: "ellipse", label: "Ellipse" }, { value: "rounded", label: "Rounded" }, { value: "diamond", label: "Diamond" }, { value: "hexagon", label: "Hexagon" }, { value: "star", label: "Star" }]}
                            onChange={(next) => updateProps(node.id, { mask: next })}
                        />
                    </Section>
                ) : null}
                {node.type === "text" ? (
                    <Section title="Content">
                        <div className="col-span-2 rounded-md border bg-muted/50 p-2">
                            <p className="text-[11px] leading-relaxed text-muted-foreground">Double-click the text on the canvas to edit its content.</p>
                        </div>
                        <TextHrefField node={node} store={store} />
                    </Section>
                ) : null}
                {node.type === "text" ? (
                    <Section title="Typography">
                        <div className="col-span-2 space-y-1.5">
                            <span className="text-xs font-medium text-muted-foreground">Font family</span>
                            <Select value={propString(node, "fontFamily", CAMPAIGN_FONT_CHOICES[0] ?? "")} onValueChange={(next) => updateProps(node.id, { fontFamily: next })}>
                                <SelectTrigger aria-label="Font family" className="h-8 w-full text-xs" size="sm">
                                    <SelectValue placeholder="Font family" />
                                </SelectTrigger>
                                <SelectContent className="max-h-60">
                                    {CAMPAIGN_FONT_CHOICES.map((font) => (
                                        <SelectItem key={font} value={font}>{font.split(",")[0]}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <NumericField label="Font size" value={propNumber(node, "fontSize", 16)} min={1} onCommit={(next) => updateProps(node.id, { fontSize: Math.max(1, next) })} />
                        <TextStyleToggles node={node} store={store} />
                        <ColorField label="Text color" value={propString(node, "color", "#111111")} fallback="#111111" swatches={paletteSwatches} onCommit={(next) => updateProps(node.id, { color: next })} />
                        <AlignField node={node} store={store} />
                        <NumericField label="Letter spacing" value={propNumber(node, "letterSpacing", 0)} onCommit={(next) => updateProps(node.id, { letterSpacing: next })} />
                        <NumericField label="Line height" value={propNumber(node, "lineHeight", 1.4)} min={0.5} onCommit={(next) => updateProps(node.id, { lineHeight: Math.max(0.5, next) })} />
                        <NumericField label="Stroke width" value={propNumber(node, "strokeWidth", 0)} min={0} onCommit={(next) => updateProps(node.id, { strokeWidth: Math.max(0, next) })} />
                        <ColorField label="Stroke color" value={propString(node, "strokeColor", "#000000")} fallback="#000000" swatches={paletteSwatches} onCommit={(next) => updateProps(node.id, { strokeColor: next })} />
                    </Section>
                ) : null}
                {node.type === "shape" ? (() => {
                    const shapeKind = propString(node, "shape", "rect");
                    const supportsBorder = shapeKind === "rect" || shapeKind === "ellipse";
                    const supportsRadius = shapeKind === "rect";
                    return (
                        <Section title={supportsBorder ? "Fill and border" : "Fill and shape"}>
                            <ColorField label="Fill" value={propString(node, "fill", "#2563eb")} fallback="#2563eb" swatches={paletteSwatches} onCommit={(next) => updateProps(node.id, { fill: next })} />
                            {supportsBorder ? (
                                <>
                                    <ColorField label="Border color" value={propString(node, "borderColor", "#1e40af")} fallback="#1e40af" swatches={paletteSwatches} onCommit={(next) => updateProps(node.id, { borderColor: next })} />
                                    <NumericField label="Border width" value={propNumber(node, "borderWidth", 0)} min={0} onCommit={(next) => updateProps(node.id, { borderWidth: Math.max(0, next) })} />
                                </>
                            ) : null}
                            {supportsRadius ? (
                                <NumericField label="Corner radius" value={propNumber(node, "radius", 8)} min={0} onCommit={(next) => updateProps(node.id, { radius: Math.max(0, next) })} />
                            ) : null}
                            <div className="col-span-2 space-y-1.5">
                                <span className="text-xs font-medium text-muted-foreground">Shape</span>
                                <Select value={shapeKind} onValueChange={(next) => updateProps(node.id, { shape: next })}>
                                    <SelectTrigger aria-label="Shape" className="h-8 w-full text-xs" size="sm">
                                        <SelectValue placeholder="Shape" />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-60">
                                        <SelectItem value="rect">Rectangle</SelectItem>
                                        <SelectItem value="ellipse">Ellipse</SelectItem>
                                        <SelectItem value="line">Line</SelectItem>
                                        <SelectItem value="triangle">Triangle</SelectItem>
                                        <SelectItem value="diamond">Diamond</SelectItem>
                                        <SelectItem value="pentagon">Pentagon</SelectItem>
                                        <SelectItem value="hexagon">Hexagon</SelectItem>
                                        <SelectItem value="star">Star</SelectItem>
                                        <SelectItem value="arrow">Arrow</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </Section>
                    );
                })() : null}
                <Section title="Align to page">
                    <div className="col-span-2 grid grid-cols-6 gap-1">
                        <Button aria-label="Align left edge" title="Align left" size="icon-sm" variant="outline" onClick={() => alignToPage("left")}>
                            <AlignStartVertical className="size-3.5" aria-hidden />
                        </Button>
                        <Button aria-label="Center horizontally" title="Center horizontally" size="icon-sm" variant="outline" onClick={() => alignToPage("centerH")}>
                            <AlignCenterVertical className="size-3.5" aria-hidden />
                        </Button>
                        <Button aria-label="Align right edge" title="Align right" size="icon-sm" variant="outline" onClick={() => alignToPage("right")}>
                            <AlignEndVertical className="size-3.5" aria-hidden />
                        </Button>
                        <Button aria-label="Align top edge" title="Align top" size="icon-sm" variant="outline" onClick={() => alignToPage("top")}>
                            <AlignStartHorizontal className="size-3.5" aria-hidden />
                        </Button>
                        <Button aria-label="Center vertically" title="Center vertically" size="icon-sm" variant="outline" onClick={() => alignToPage("centerV")}>
                            <AlignCenterHorizontal className="size-3.5" aria-hidden />
                        </Button>
                        <Button aria-label="Align bottom edge" title="Align bottom" size="icon-sm" variant="outline" onClick={() => alignToPage("bottom")}>
                            <AlignEndHorizontal className="size-3.5" aria-hidden />
                        </Button>
                    </div>
                </Section>
                <Section title="Position">
                    <NumericField label="X" value={node.x} onCommit={(next) => moveNode(node.id, Math.round(next), node.y)} />
                    <NumericField label="Y" value={node.y} onCommit={(next) => moveNode(node.id, node.x, Math.round(next))} />
                    <NumericField label="W" value={node.w} onCommit={(next) => resizeNode(node.id, Math.max(1, Math.round(next)), node.h)} />
                    <NumericField label="H" value={node.h} onCommit={(next) => resizeNode(node.id, node.w, Math.max(1, Math.round(next)))} />
                    <NumericField label="Rotation" value={node.rotation} onCommit={(next) => rotateNode(node.id, Math.round(next))} />
                    <NumericField label="Opacity" value={node.opacity} min={0} max={1} step={0.05} onCommit={(next) => setOpacity(node.id, Math.min(1, Math.max(0, next)))} />
                </Section>
                <Section title="Stacking">
                    <div className="col-span-2 grid grid-cols-2 gap-1.5">
                        <Button aria-label="Bring to front" size="sm" variant="outline" className="h-7 text-xs" onClick={() => reorderExtreme("front")}>To front</Button>
                        <Button aria-label="Send to back" size="sm" variant="outline" className="h-7 text-xs" onClick={() => reorderExtreme("back")}>To back</Button>
                        <Button aria-label="Bring forward" size="sm" variant="outline" className="h-7 text-xs" onClick={() => reorder("up")}>Forward</Button>
                        <Button aria-label="Send backward" size="sm" variant="outline" className="h-7 text-xs" onClick={() => reorder("down")}>Backward</Button>
                    </div>
                </Section>
                </div>
            </div>
        </aside>
    );
}
