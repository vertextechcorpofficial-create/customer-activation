import * as React from "react";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "info" | "primary" | "success" | "warning" | "destructive";

const PILL_BASE =
  "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap";

const TONE_CLASS: Record<Tone, string> = {
  neutral: "border-border bg-muted text-muted-foreground",
  info: "border-transparent bg-info/15 text-info",
  primary: "border-transparent bg-primary/15 text-primary",
  success: "border-transparent bg-success/15 text-success",
  warning: "border-transparent bg-warning/15 text-warning",
  destructive: "border-transparent bg-destructive/15 text-destructive",
};

export function StatusPill({
  tone = "neutral",
  className,
  children,
  ...rest
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cn(PILL_BASE, TONE_CLASS[tone], className)} {...rest}>
      {children}
    </span>
  );
}
