"use client";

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

/** "Last 7 days" / "Last 30 days" / … — one wording across every telemarketing surface. */
export function rollingPeriodOptions(periods: readonly number[]): PeriodSelectOption[] {
  return periods.map((days) => ({ value: String(days), label: `Last ${days} days` }));
}

export function PeriodSelect({
  value,
  options,
  onChange,
  label = "Report period",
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
        className={cn("h-8 w-full bg-background px-2.5 text-xs sm:w-40", className)}
        aria-label={label}
      >
        <SelectValue placeholder="Period" />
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
