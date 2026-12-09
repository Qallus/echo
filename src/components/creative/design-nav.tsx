"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Library, MonitorSmartphone, Palette, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

// Design's tabs: the Library of everything made, New Design (the steps to
// make one), Brand Kits (each business's look) and Mockups (devices, signs).
const TABS = [
  { href: "/design", label: "Library", icon: Library },
  { href: "/design/new", label: "New Design", icon: Sparkles },
  { href: "/design/brand-kits", label: "Brand Kits", icon: Palette },
  { href: "/design/mockups", label: "Mockups", icon: MonitorSmartphone },
];

export function DesignNav() {
  const path = usePathname();
  return (
    <nav aria-label="Design" className="flex flex-wrap gap-x-1 border-b">
      {TABS.map(({ href, label, icon: Icon }) => {
        const on = href === "/design" ? path === href : path === href || path.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined}
            className={cn("-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors", on ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
            <Icon className="size-4" /> {label}
          </Link>
        );
      })}
    </nav>
  );
}
