"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { BANNER_COOKIE, bannerDismissKey, bannerLive, bannerOnPage, type SiteBanner } from "@/lib/banners";

// The announcement bar above the public site's header: the newest live
// banner for this page that the visitor hasn't closed. Closing hides that
// version (a cookie, read by the layout) until the banner is edited.
export function AnnouncementBar({ banners, closed: initial }: { banners: SiteBanner[]; closed: string[] }) {
  const path = usePathname();
  const [closed, setClosed] = useState(initial);
  const b = banners.find((x) => bannerLive(x) && bannerOnPage(x, path) && !(x.dismissible && closed.includes(bannerDismissKey(x))));
  if (!b) return null;
  const external = b.link_url?.startsWith("https://");
  const close = () => {
    const next = [...closed, bannerDismissKey(b)].slice(-20);
    document.cookie = `${BANNER_COOKIE}=${next.join(",")}; path=/; max-age=31536000; samesite=lax`;
    setClosed(next);
  };

  return (
    <div role="region" aria-label="Announcement" style={{ backgroundColor: b.bg_color, color: b.text_color }} className="relative">
      <div className="mx-auto flex min-h-10 w-full max-w-6xl items-center justify-center px-10 py-2 text-center text-sm sm:px-12">
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span>{b.message}</span>
          {b.link_url && b.link_text && (
            <Link href={b.link_url} {...(external ? { target: "_blank", rel: "noopener" } : {})}
              className="inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline">
              {b.link_text} <ArrowRight className="size-3.5" />
            </Link>
          )}
        </p>
        {b.dismissible && (
          <button type="button" onClick={close} aria-label="Close announcement"
            className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md opacity-80 hover:bg-current/10 hover:opacity-100 sm:right-4">
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}
