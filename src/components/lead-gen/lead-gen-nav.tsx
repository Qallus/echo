"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fingerprint, Inbox, Search } from "lucide-react";
import { cn } from "@/lib/utils";

// Lead Gen's three pages: the searches you run, the businesses they found,
// and the software they look for.
export function LeadGenNav({ newCount }: { newCount: number }) {
  const path = usePathname();
  const tabs = [
    { href: "/leads/lead-gen", label: "Searches", icon: Search },
    { href: "/leads/lead-gen/results", label: "New Leads", icon: Inbox, count: newCount },
    { href: "/leads/lead-gen/software", label: "Software", icon: Fingerprint },
  ];
  return (
    <nav aria-label="Lead Gen" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map(({ href, label, icon: Icon, count }) => {
        const on = path === href;
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors", on ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
            <Icon className="size-4" /> {label}
            {count ? <span className="rounded-full bg-emerald-500/15 px-1.5 text-xs font-medium text-emerald-700 tabular-nums dark:text-emerald-300">{count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
