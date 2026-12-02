import { SOCIAL } from "@/lib/company";

const NAMES: Record<keyof typeof SOCIAL, string> = {
  facebook: "Facebook", linkedin: "LinkedIn", instagram: "Instagram", x: "X", youtube: "YouTube", tiktok: "TikTok", pinterest: "Pinterest",
};

// Redial's social pages in the website footer. Shows only the ones set in
// lib/company.ts (SOCIAL); nothing until the first page exists.
export function SocialLinks() {
  const links = (Object.keys(SOCIAL) as (keyof typeof SOCIAL)[]).filter((k) => SOCIAL[k]);
  if (!links.length) return null;
  return (
    <nav aria-label="Redial on social media" className="flex flex-wrap gap-1.5">
      {links.map((k) => (
        <a key={k} href={SOCIAL[k]!} target="_blank" rel="noopener noreferrer me" className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
          {NAMES[k]}
        </a>
      ))}
    </nav>
  );
}
