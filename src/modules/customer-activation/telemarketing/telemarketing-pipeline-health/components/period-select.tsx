"use client";

import { Clock } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface PeriodSelectOption {
  value: string;
  label: string;
}

/** Inactivity threshold options — labels reflect that the control sets when a lead is considered stuck. */
export function stuckThresholdOptions(periods: readonly number[]): PeriodSelectOption[] {
  return periods.map((days) => ({ value: String(days), label: `Stuck after ${days}d` }));
}

export function PeriodSelect({
  value,
  options,
  onChange,
  label = "Inactivity threshold",
  disabled,
  className,
}: {
  value: string;
  options: readonly PeriodSelectOption[];
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        className={cn("h-8 w-full gap-1.5 bg-background px-2.5 text-xs sm:w-44", className)}
        aria-label={label}
      >
        <Clock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <SelectValue placeholder="Threshold" />
      </SelectTrigger>
      <SelectContent className="max-h-60">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} className="text-xs">
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
