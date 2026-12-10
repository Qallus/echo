"use client";

import Link from "next/link";
import {
  NavigationMenu, NavigationMenuContent, NavigationMenuItem, NavigationMenuLink, NavigationMenuList, NavigationMenuTrigger, navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import { Hash } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_INDUSTRIES, NAV_MORE, NAV_PRODUCTS } from "./nav-links";
import { Named } from "@/components/marketing/agent-name";

// Desktop header navigation (lg up): a Features mega menu with a column each
// for Redial, phone service, Live Agents and Echo plus a get-a-number card
// (wide screens), then the other pages.
export function SiteNav() {
  const plain = cn(navigationMenuTriggerStyle(), "bg-transparent font-normal text-muted-foreground hover:text-foreground");
  return (
    <NavigationMenu align="center" className="hidden lg:flex">
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuTrigger className="bg-transparent font-normal text-muted-foreground hover:text-foreground data-popup-open:text-foreground">Features</NavigationMenuTrigger>
          <NavigationMenuContent>
            <div className="grid w-[min(1280px,calc(100vw-2rem))] grid-cols-4 gap-2 p-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_13rem]">
              {NAV_PRODUCTS.map(({ name, tagline, icon: Icon, links }) => (
                <div key={name} className="min-w-0 p-1">
                  <div className="flex items-center gap-2.5 px-2 pt-1 pb-3">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-foreground text-background"><Icon className="size-4" /></span>
                    <div className="leading-tight">
                      <p className="text-sm font-semibold">{name}</p>
                      <p className="text-xs text-muted-foreground">{tagline}</p>
                    </div>
                  </div>
                  <ul className="space-y-0.5">
                    {links.map(({ href, title, desc, icon: LinkIcon }) => (
                      <li key={href}>
                        <NavigationMenuLink render={<Link href={href} />} className="items-start gap-3 px-2 py-2">
                          <LinkIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0">
                            <span className="block font-medium">{title}</span>
                            <span className="block truncate text-xs text-muted-foreground"><Named text={desc} /></span>
                          </span>
                        </NavigationMenuLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <AppCard className="hidden xl:flex" />
            </div>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuTrigger className="bg-transparent font-normal text-muted-foreground hover:text-foreground data-popup-open:text-foreground">Industries</NavigationMenuTrigger>
          <NavigationMenuContent>
            <div className="grid w-[min(1040px,calc(100vw-2rem))] grid-cols-5 gap-2 p-2">
              {NAV_INDUSTRIES.map(({ name, icon: Icon, links }) => (
                <div key={name} className="min-w-0 p-1">
                  <p className="flex items-center gap-2.5 px-2 pt-1 pb-2 text-sm font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-foreground text-background"><Icon className="size-4" /></span>{name}</p>
                  <ul>
                    {links.map((l) => <li key={l.href}><NavigationMenuLink render={<Link href={l.href} />} className="px-2 py-2">{l.title}</NavigationMenuLink></li>)}
                  </ul>
                </div>
              ))}
            </div>
          </NavigationMenuContent>
        </NavigationMenuItem>
        {NAV_MORE.map((l) => (
          <NavigationMenuItem key={l.href}>
            <NavigationMenuLink render={<Link href={l.href} />} className={plain}>{l.label}</NavigationMenuLink>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
}

// The get-the-app call to action: the Redial app, with Echo inside. The store
// buttons go to the app section on the home page until the listings are live.
export function AppCard({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  return (
    <div className={cn("relative flex flex-col overflow-hidden rounded-xl bg-[radial-gradient(120%_90%_at_0%_0%,#3f3f46_0%,#18181b_55%,#09090b_100%)] p-4 text-white", className)}>
      <span className="pointer-events-none absolute -top-10 -right-10 size-32 rounded-full bg-white/10 blur-2xl" />
      <p className="text-[11px] font-medium tracking-[0.18em] text-white/60 uppercase">Phone numbers</p>
      <p className="mt-2 text-lg leading-snug font-semibold">Search and purchase a new number</p>
      <p className="mt-1 text-xs leading-relaxed text-white/70">Local, toll-free, or one that spells your name. Ready in minutes, answered by your assistant. $5/mo, or $2.50/mo with any plan.</p>
      <div className="mt-3 mb-4 flex flex-wrap gap-1.5">
        {["Seattle 206", "Phoenix 602", "Austin 512", "Toll-free 888"].map((t) => (
          <Link key={t} href="/numbers" onClick={onNavigate} className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] tabular-nums ring-1 ring-white/15 hover:bg-white/20">{t}</Link>
        ))}
      </div>
      <Link href="/numbers" onClick={onNavigate}
        className="mt-auto flex items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-zinc-900 transition-colors hover:bg-white/90">
        <Hash className="size-4" /> Find my number
      </Link>
    </div>
  );
}
