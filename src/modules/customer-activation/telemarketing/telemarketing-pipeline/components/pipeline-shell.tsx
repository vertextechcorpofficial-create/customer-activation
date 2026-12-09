import Link from "next/link";
import type { ReactNode } from "react";
import { Inbox, Kanban, SlidersHorizontal, type LucideIcon } from "lucide-react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { NavUser } from "@/components/shared/app-sidebar/nav-user";
import { cn } from "@/lib/utils";

export type PipelineActiveTab = "board" | "pool" | "settings";

export type PipelineShellUser = {
  name: string;
  email: string;
};

export type PipelineShellProps = {
  user: PipelineShellUser;
  crumb: string;
  active?: PipelineActiveTab;
  /** Lock `<main>` to the viewport height (used by Board so columns own Y-scroll). */
  fullHeight?: boolean;
  children: ReactNode;
};

const BOARD_HREF = "/customer-activation/telemarketing/telemarketing-pipeline";
const POOL_HREF = "/customer-activation/telemarketing/telemarketing-pipeline/pool";
const SETTINGS_HREF = "/customer-activation/telemarketing/telemarketing-pipeline/settings";

const TABS: Array<{ key: PipelineActiveTab; label: string; href: string; icon: LucideIcon }> = [
  { key: "board", label: "Board", href: BOARD_HREF, icon: Kanban },
  { key: "pool", label: "Pool", href: POOL_HREF, icon: Inbox },
  { key: "settings", label: "Settings", href: SETTINGS_HREF, icon: SlidersHorizontal },
];

function pickString(obj: Record<string, unknown> | null | undefined, keys: string[]): string {
  for (const k of keys) {
    const v = obj ? obj[k] : undefined;
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

/** The signed-in user, for the topbar avatar menu. Shared by all pipeline pages. */
export function headerUser(payload: Record<string, unknown> | null): PipelineShellUser {
  const first = pickString(payload, ["Firstname", "FirstName", "firstName", "firstname", "first_name"]);
  const last = pickString(payload, ["LastName", "Lastname", "lastName", "lastname", "last_name"]);
  const email = pickString(payload, ["email", "Email"]);
  return {
    name: [first, last].filter(Boolean).join(" ") || email || "User",
    email: email || "",
  };
}

function SectionSwitcher({
  active,
  className,
}: {
  active?: PipelineActiveTab;
  className?: string;
}) {
  return (
    <nav
      aria-label="Pipeline sections"
      className={cn(
        "inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/60 p-0.5",
        className,
      )}
    >
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors md:min-h-0 md:h-7",
              isActive
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Slim unified shell for all pipeline routes:
 * integrates the Board / Pool / Settings switcher directly into the topbar on md+
 * so the workspace starts immediately below a single 56px header.
 */
export function PipelineShell({
  user,
  crumb,
  active,
  fullHeight = false,
  children,
}: PipelineShellProps) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <header className="relative z-10 flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background px-3 sm:px-4">
        <div className="flex h-full min-w-0 items-center gap-2">
          <SidebarTrigger className="-ml-1 shrink-0" />
          <Separator
            orientation="vertical"
            className="mr-1 hidden shrink-0 data-[orientation=vertical]:h-4 sm:block"
          />
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
              <BreadcrumbItem className="hidden shrink-0 lg:block">
                <BreadcrumbLink href="/customer-activation">Customer Activation</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="hidden shrink-0 lg:block" />
              <BreadcrumbItem className="hidden shrink-0 sm:block">
                <BreadcrumbLink href="/customer-activation/telemarketing">Telemarketing</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="hidden shrink-0 sm:block" />
              <BreadcrumbItem className="min-w-0">
                <span className="truncate font-medium text-foreground">{crumb}</span>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </div>

        <SectionSwitcher active={active} className="hidden md:inline-flex shrink-0" />

        <div className="flex h-full shrink-0 items-center">
          <NavUser user={user} />
        </div>
      </header>

      {/* Compact mobile section switcher */}
      <div className="flex shrink-0 items-center justify-center border-b bg-background px-3 py-1.5 md:hidden">
        <SectionSwitcher active={active} className="w-full justify-between" />
      </div>

      <main
        tabIndex={0}
        className={cn(
          "min-h-0 min-w-0 flex-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          fullHeight
            ? "flex flex-col overflow-hidden px-3 py-2.5 sm:px-4"
            : "overflow-y-auto p-3 sm:p-4",
        )}
      >
        {children}
      </main>
    </div>
  );
}
