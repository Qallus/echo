"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Building2, ChevronLeft, ChevronRight, Code, Mail, Menu, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { NAV_INDUSTRIES, NAV_MORE, NAV_PRODUCTS, type NavProduct } from "./nav-links";
import { InstallAppButton } from "@/components/shell/install-app";
import { AppCard } from "./site-nav";

const SECTIONS: NavProduct[] = [
  ...NAV_PRODUCTS,
  { name: "Industries", tagline: "Made for your kind of work", icon: Building2, links: [
    { href: "/industries", title: "See all industries", desc: "Every kind of business Redial is set up for", icon: ArrowRight },
    ...NAV_INDUSTRIES.flatMap((g) => g.links.map((l) => ({ ...l, desc: g.name, icon: g.icon }))),
  ] },
];
const MORE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = { "/pricing": Tag, "/developers": Code, "/contact": Mail };

// Phone and tablet menu for the public site header (the desktop navigation is
// hidden below lg). Full width: the first panel lists the sections; tapping
// one slides its links in from the right, with Back to return.
export function MarketingMobileMenu({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<string | null>(null);
  // The last section stays drawn while it slides back out.
  const [shown, setShown] = useState<string | null>(null);
  const close = () => setOpen(false);
  const pick = (name: string) => { setShown(name); setSection(name); };
  const current = SECTIONS.find((p) => p.name === section);
  const drawn = SECTIONS.find((p) => p.name === shown);
  const panel = "absolute inset-0 flex flex-col transition-transform duration-300 ease-out motion-reduce:transition-none";

  return (
    <Sheet open={open} onOpenChange={(o) => { setOpen(o); if (!o) setSection(null); }}>
      <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" />}>
        <Menu className="size-5" />
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 p-0 pt-[env(safe-area-inset-top)] data-[side=right]:w-full data-[side=right]:sm:max-w-none">
        <SheetTitle className="flex h-14 shrink-0 items-center border-b px-5 text-sm font-semibold tracking-[0.2em]">REDIAL</SheetTitle>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          {/* Sections */}
          <div className={cn(panel, current ? "-translate-x-full" : "translate-x-0")} inert={Boolean(current)}>
            <ScrollArea className="min-h-0 flex-1" scrollbarClassName="w-2 py-2 pr-0.5" thumbClassName="bg-foreground/15 hover:bg-foreground/30">
              <nav aria-label="Site sections" className="px-3 py-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                <ul className="divide-y">
                  {SECTIONS.map(({ name, tagline, icon: Icon }) => (
                    <li key={name}>
                      <button type="button" onClick={() => pick(name)} aria-haspopup="true"
                        className="flex w-full items-center gap-4 rounded-lg px-2 py-4 text-left hover:bg-muted active:bg-muted">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted"><Icon className="size-5" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-base font-semibold">{name}</span>
                          <span className="block text-sm text-muted-foreground">{tagline}</span>
                        </span>
                        <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  ))}
                  {NAV_MORE.filter((l) => !SECTIONS.some((p) => p.name === l.label)).map((l) => {
                    const Icon = MORE_ICONS[l.href] ?? ArrowRight;
                    return (
                      <li key={l.href}>
                        <Link href={l.href} onClick={close} className="flex w-full items-center gap-4 rounded-lg px-2 py-3 hover:bg-muted active:bg-muted">
                          <span className="grid size-10 shrink-0 place-items-center rounded-xl border"><Icon className="size-5" /></span>
                          <span className="min-w-0 flex-1 text-base font-medium">{l.label}</span>
                          <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {signedIn ? (
                    <Button size="lg" className="w-full" nativeButton={false} render={<Link href="/home" onClick={close} />}>Dashboard</Button>
                  ) : (
                    <>
                      <Button size="lg" className="w-full" nativeButton={false} render={<Link href="/signup" onClick={close} />}>Get started</Button>
                      <Button size="lg" variant="outline" className="w-full" nativeButton={false} render={<Link href="/login" onClick={close} />}>Sign in</Button>
                    </>
                  )}
                </div>
                <InstallAppButton hideWhenInstalled label="Install web app" size="default" className="mt-2 [&_button]:h-9" />
                <AppCard onNavigate={close} className="mt-4" />
              </nav>
            </ScrollArea>
          </div>

          {/* One section's links */}
          <div className={cn(panel, "bg-popover", current ? "translate-x-0" : "translate-x-full")} inert={!current}>
            {drawn && (
              <>
                <div className="flex shrink-0 items-center gap-2 border-b px-2 py-2">
                  <Button variant="ghost" size="sm" onClick={() => setSection(null)}><ChevronLeft /> Back</Button>
                </div>
                <ScrollArea className="min-h-0 flex-1" scrollbarClassName="w-2 py-2 pr-0.5" thumbClassName="bg-foreground/15 hover:bg-foreground/30">
                <nav aria-label={drawn.name} className="px-3 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                  <div className="flex items-center gap-3 px-2 pb-4">
                    <span className="grid size-11 place-items-center rounded-xl bg-foreground text-background"><drawn.icon className="size-5" /></span>
                    <div>
                      <p className="text-xl font-semibold tracking-tight">{drawn.name}</p>
                      <p className="text-sm text-muted-foreground">{drawn.tagline}</p>
                    </div>
                  </div>
                  <ul className="space-y-1">
                    {drawn.links.map((l) => (
                      <li key={l.href}>
                        <Link href={l.href} onClick={close} className="flex items-start gap-3 rounded-lg px-2 py-3 hover:bg-muted active:bg-muted">
                          <l.icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                          <span className="min-w-0">
                            <span className="block font-medium">{l.title}</span>
                            <span className="block text-sm text-muted-foreground">{l.desc}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
                </ScrollArea>
              </>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
