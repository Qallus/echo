import { anyTag } from "@/lib/settings/tracking";
import { loadPublicTags } from "@/lib/settings/tracking-server";
import { ConsentTags, CookieSettingsLink } from "./consent-tags";

// The cookie banner and tracking tags, on the public site and sign-up pages.
// Renders nothing until a tag is set in Admin -> Settings -> Tracking tags.
export async function MarketingTags() {
  const tags = await loadPublicTags();
  return anyTag(tags) ? <ConsentTags tags={tags} /> : null;
}

// "Cookie settings" in the footer, shown once any tag is on.
export async function CookieSettings({ className }: { className?: string }) {
  return anyTag(await loadPublicTags()) ? <CookieSettingsLink className={className} /> : null;
}
