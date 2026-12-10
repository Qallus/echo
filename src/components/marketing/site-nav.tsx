"use client";

import Link from "next/link";
import {
  NavigationMenu, NavigationMenuContent, NavigationMenuItem, NavigationMenuLink, NavigationMenuList, NavigationMenuTrigger, navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import { ArrowRight, Hash } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_INDUSTRY_COLUMNS, NAV_INDUSTRY_LIMIT, NAV_MORE, NAV_PRODUCTS, type NavIndustryGroup } from "./nav-links";
import { industryAnchor } from "@/lib/marketing/landing";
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
            {/* Columns set inline so the layout never depends on a freshly generated class. */}
            <div className="grid gap-2 p-2" style={{ width: "min(1120px, calc(100vw - 2rem))", gridTemplateColumns: "repeat(4, minmax(0, 1fr)) 15rem" }}>
              {NAV_INDUSTRY_COLUMNS.map((groups) => (
                <div key={groups[0].name} className="flex min-w-0 flex-col divide-y divide-border/70 p-1">
                  {groups.map((g) => <IndustryGroupLinks key={g.name} g={g} />)}
                </div>
              ))}
              <IndustriesCard />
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

// One industry group in the Industries menu: a plain icon and name, then up
// to NAV_INDUSTRY_LIMIT links, and "View more" when the group has more.
function IndustryGroupLinks({ g }: { g: NavIndustryGroup }) {
  const more = g.links.length > NAV_INDUSTRY_LIMIT;
  return (
    <div className="flex flex-col pb-2 not-first:pt-3 last:flex-1">
      <p className="flex items-center gap-2 px-2 pt-1 pb-2 text-sm font-semibold"><g.icon className="size-3.5 text-muted-foreground" />{g.name}</p>
      <ul>
        {g.links.slice(0, NAV_INDUSTRY_LIMIT).map((l) => <li key={l.href}><NavigationMenuLink render={<Link href={l.href} />} className="px-2 py-2">{l.title}</NavigationMenuLink></li>)}
      </ul>
      {more && (
        <NavigationMenuLink render={<Link href={`/industries#${industryAnchor(g.group)}`} />} className="mt-auto gap-1 px-2 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
          View more <ArrowRight className="size-3" />
        </NavigationMenuLink>
      )}
    </div>
  );
}

// The Industries menu's call to action, at the far right.
function IndustriesCard() {
  return (
    <div className="flex flex-col rounded-xl bg-muted/60 p-4">
      <p className="text-[11px] font-medium tracking-[0.18em] text-muted-foreground uppercase">Industries</p>
      <p className="mt-2 text-base leading-snug font-semibold">Made for your kind of work</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Trades, real estate, auto, law, insurance and venues: see how your assistant answers for businesses like yours.</p>
      <NavigationMenuLink render={<Link href="/industries" />}
        className="mt-auto justify-center gap-1.5 rounded-lg bg-foreground px-3 py-2 text-sm font-semibold text-background hover:bg-foreground/90 hover:text-background focus:bg-foreground/90 focus:text-background">
        See all industries <ArrowRight className="size-4" />
      </NavigationMenuLink>
    </div>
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
