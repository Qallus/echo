import Link from "next/link";
import { AudioLines } from "lucide-react";
import { SiteAnalytics } from "@/components/analytics/site-analytics";
import { CookieSettings, MarketingTags } from "@/components/analytics/marketing-tags";
import { Button } from "@/components/ui/button";
import { COMPANY } from "@/lib/company";

// Ad landing pages (/lp/*): the logo and one button, no site menu, so the
// visitor stays on the offer. Same analytics, tags and cookie banner as the
// public site.
export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2" aria-label="Redial home">
            <AudioLines className="size-5" />
            <span className="font-semibold tracking-[0.2em]">REDIAL</span>
          </Link>
          <Button size="sm" variant="outline" nativeButton={false} render={<a href={COMPANY.phoneHref} />}>Call {COMPANY.phone}</Button>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-x-4 gap-y-2 px-4 py-6 text-xs text-muted-foreground sm:px-6">
          <p>© {new Date().getFullYear()} {COMPANY.name}. Redial is a product of {COMPANY.name}.</p>
          <Link href="/terms" className="hover:text-foreground">Terms</Link>
          <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
          <CookieSettings className="hover:text-foreground" />
        </div>
      </footer>
      <SiteAnalytics />
      <MarketingTags />
    </div>
  );
}
