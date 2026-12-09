"use client";

import { useRef, useState, type ReactNode } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface TagOption {
  tag_id: number;
  tag_code: string;
  tag_name: string;
  color: string | null;
  is_active: number | boolean;
}

// ponytail: hard ceiling of 100 active tags — never the full collection; the
// list is filtered client-side by the Command input below.
const TAGS_URL = "/api/customer-activation/telemarketing/telemarketing-tags?limit=100";

function TagChip({ children, color }: { children: ReactNode; color?: string | null }) {
  return (
    <span
      className="inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent bg-secondary px-2 py-0.5 text-xs font-medium whitespace-nowrap text-secondary-foreground"
      style={color ? { backgroundColor: color + "1f" } : undefined}
    >
      {children}
    </span>
  );
}

/**
 * Searchable multi-select over `telemarketing_tag` using canonical Popover + Command.
 * Defaults to `modal={true}` so wheel scroll and clicks stay responsive inside dialogs.
 */
export function TagMultiCombobox({
  value,
  onChange,
  disabled,
  modal = true,
}: {
  value: number[];
  onChange: (ids: number[]) => void;
  disabled?: boolean;
  modal?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState<TagOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  // Lazy: fetch on first open, never on mount — the dialog may never need
  // tags. The re-entry guard is a ref so the request cannot cancel itself
  // the way a `loading` dependency did.
  async function loadTags() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(TAGS_URL);
      const body = (await res.json().catch(() => null)) as
        | { success: boolean; data?: TagOption[]; message?: string }
        | null;
      if (!res.ok || !body?.success) throw new Error(body?.message ?? "Could not load tags");
      setTags((body.data ?? []).filter((t) => Number(t.is_active) === 1));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load tags");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next && tags === null) void loadTags();
  };

  const selected = (tags ?? []).filter((t) => value.includes(t.tag_id));
  const toggle = (id: number) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  const triggerLabel = selected.length
    ? `${selected.length} tag${selected.length === 1 ? "" : "s"} selected`
    : "Select tags";

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={handleOpenChange} modal={modal}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-label="Select tags"
            aria-expanded={open}
            disabled={disabled}
            className="h-9 w-full justify-between px-3 text-sm font-normal"
          >
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-left",
                selected.length === 0 && "text-muted-foreground",
              )}
              title={triggerLabel}
            >
              {triggerLabel}
            </span>
            <ChevronsUpDown className="ml-1.5 size-3.5 shrink-0 opacity-50" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) min-w-[260px] p-0"
        >
          <Command label="Search tags">
            <CommandInput placeholder="Search tags…" />
            <CommandList
              className="max-h-64 overflow-y-auto overscroll-contain"
              onWheel={(e) => e.stopPropagation()}
            >
              <CommandEmpty>
                {loading ? (
                  "Loading tags…"
                ) : error ? (
                  <span className="grid justify-items-center gap-2 py-2">
                    <span>{error}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void loadTags()}
                    >
                      Retry
                    </Button>
                  </span>
                ) : (
                  "No tags found."
                )}
              </CommandEmpty>
              <CommandGroup>
                {(tags ?? []).map((tag) => {
                  const isSelected = value.includes(tag.tag_id);
                  return (
                    <CommandItem
                      key={tag.tag_id}
                      value={`${tag.tag_name} ${tag.tag_code}`}
                      onSelect={() => toggle(tag.tag_id)}
                    >
                      <Check
                        className={cn(
                          "mr-2 size-4 shrink-0",
                          isSelected ? "opacity-100" : "opacity-0",
                        )}
                        aria-hidden
                      />
                      <span
                        aria-hidden="true"
                        className="mr-2 size-2.5 shrink-0 rounded-full border border-border/60"
                        style={{ backgroundColor: tag.color ?? "transparent" }}
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate" title={tag.tag_name}>
                          {tag.tag_name}
                        </span>
                        {tag.tag_code ? (
                          <span
                            className="block truncate font-mono text-xs text-muted-foreground"
                            title={tag.tag_code}
                          >
                            {tag.tag_code}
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

      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {selected.map((tag) => (
            <TagChip key={tag.tag_id} color={tag.color}>
              <span className="max-w-40 truncate" title={tag.tag_name}>
                {tag.tag_name}
              </span>
              <button
                type="button"
                onClick={() => toggle(tag.tag_id)}
                aria-label={`Remove ${tag.tag_name}`}
                className="rounded-sm opacity-70 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              >
                <X className="size-3" aria-hidden />
              </button>
            </TagChip>
          ))}
        </div>
      ) : null}
    </div>
  );
}
