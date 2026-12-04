/**
 * Explicit Philippine wall-clock (Asia/Manila, UTC+8) timestamp helpers.
 * Stored as given and read back as stored — never converted to UTC.
 */

export function phtStamp(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: "Asia/Manila" });
}

export function formatPhtDisplay(value: string | null | undefined): string {
  if (!value) return "—";
  const iso = value.includes("T") ? value : value.replace(" ", "T");
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(iso);
  const date = new Date(hasZone ? iso : `${iso}+08:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
