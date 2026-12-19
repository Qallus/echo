"use server";

import { generateText, Output } from "ai";
import { z } from "zod";
import { logUsage, resolveCandidates, type ModelChoice, type Resolved } from "@/lib/ai/providers";
import { getAiSettings } from "@/lib/ai/settings";
import { crmGuard, crmScope } from "@/lib/crm/scope";
import type { Contact } from "@/lib/crm/types";
import { createClient } from "@/lib/supabase/server";

// Scan a business card: the AI reads a photo of the card and returns the
// fields of a new contact. Nothing is saved here; the New contact form opens
// filled in so the person checks it and saves it themselves.

const card = z.object({
  first_name: z.string().describe("Person's first name, or empty if the card has no person"),
  last_name: z.string(),
  title: z.string().describe("Job title"),
  company_name: z.string(),
  email: z.string().describe("The person's email"),
  phone: z.string().describe("The person's direct or mobile number"),
  phone_ext: z.string().describe("Extension, digits only"),
  office_phone: z.string().describe("The company's main or office number, if different from the person's"),
  website: z.string(),
  address: z.string().describe("Street number and name"),
  address2: z.string().describe("Suite, unit or floor"),
  city: z.string(),
  state: z.string().describe("Two-letter code for US states"),
  zip: z.string(),
  country: z.string(),
  other: z.string().describe("Anything else useful on the card (fax, social handles, services, licence numbers), one item per line"),
  logo: z.object({
    found: z.boolean().describe("True only if the card shows a company logo or brand mark (not just the name in plain text)"),
    x: z.number().describe("Left edge of the logo, as a fraction of the photo's width (0 to 1)"),
    y: z.number().describe("Top edge, as a fraction of the photo's height (0 to 1)"),
    width: z.number().describe("Width, as a fraction of the photo's width"),
    height: z.number().describe("Height, as a fraction of the photo's height"),
  }).describe("Where the logo is in the photo, tight around the mark itself"),
});

const SYSTEM = `You read photos of business cards and copy their details into contact fields.
Copy exactly what is printed: never guess or invent details. Use an empty string for anything not on the card.
Format US phone numbers as (602) 555-0100. Websites keep their domain; add https:// if missing.
If the card has a logo, give its box tight around the mark (include the brand name only if it's part of the logo).
If the photo isn't a business card, return every field empty and logo.found false.`;

const MAX_IMAGE = 1_500_000; // a data URL; the browser shrinks the photo first

/** Where the logo sits in the photo, as fractions of its width and height (0 to 1). */
export type LogoBox = { x: number; y: number; width: number; height: number };
export type ScanResult = { contact?: Partial<Contact>; logoBox?: LogoBox | null; error?: string };

export async function scanBusinessCard(image: string): Promise<ScanResult> {
  await crmGuard("crm.manage");
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image ?? "");
  if (!m || image.length > MAX_IMAGE) return { error: "That photo couldn't be read. Try a JPEG or PNG under a few megabytes." };

  const db = await createClient();
  const scope = await crmScope();
  const settings = await getAiSettings(db);
  // Claude first (reads cards best), then the summary order; first two that resolve.
  const attempts: Resolved[] = [];
  for (const choice of ["claude", ...settings.summaryOrder].filter((c, i, a) => !!c && a.indexOf(c) === i) as ModelChoice[]) {
    attempts.push(...(await resolveCandidates(db, choice, { settings, keys: [] })));
    if (attempts.length >= 2) break;
  }
  if (!attempts.length) return { error: "No AI model is set up. Add a key in Admin → Settings → Integrations." };

  for (const [i, picked] of attempts.entries()) {
    const started = Date.now();
    const log = { feature: "card_scan" as const, workspaceId: scope.workspaceId, resolved: picked, fallback: i > 0, settings };
    try {
      const { output, usage } = await generateText({
        model: picked.model, system: SYSTEM, output: Output.object({ schema: card }),
        messages: [{ role: "user", content: [
          { type: "image", image: m[2], mediaType: m[1] },
          { type: "text", text: "Read this business card." },
        ] }],
      });
      void logUsage(db, { ...log, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, latencyMs: Date.now() - started });
      const contact = toContact(output);
      return contact ? { contact, logoBox: logoBox(output.logo) } : { error: "No contact details found. Try a sharper photo, flat and in good light." };
    } catch (e) {
      void logUsage(db, { ...log, ok: false, error: e instanceof Error ? e.message : String(e), latencyMs: Date.now() - started });
    }
  }
  return { error: "The card couldn't be read just now. Try again, or add the contact by hand." };
}

// A sane box inside the photo, or null (no logo, or nonsense numbers).
function logoBox(l: z.infer<typeof card>["logo"]): LogoBox | null {
  if (!l.found) return null;
  const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
  const x = clamp(l.x), y = clamp(l.y);
  const width = Math.min(clamp(l.width), 1 - x), height = Math.min(clamp(l.height), 1 - y);
  return width > 0.02 && height > 0.02 ? { x, y, width, height } : null;
}

function toContact(c: z.infer<typeof card>): Partial<Contact> | null {
  const t = (s: string) => s.trim() || null;
  const person = Boolean(t(c.first_name) || t(c.last_name));
  const company = t(c.company_name);
  if (!person && !company && !t(c.email) && !t(c.phone)) return null;
  const kind = person ? (company ? "both" : "person") : "business";
  const office = t(c.office_phone);
  return {
    kind, first_name: t(c.first_name) ?? company ?? "", last_name: t(c.last_name), title: t(c.title), company_name: company,
    email: t(c.email), phone: t(c.phone) ?? (kind === "business" ? office : null), phone_ext: t(c.phone_ext),
    // "Both" keeps the business's own number apart from the person's.
    phones: office && kind === "both" && office !== t(c.phone) ? [{ label: "business", value: office }] : [],
    website: t(c.website), address: t(c.address), address2: t(c.address2), city: t(c.city), state: t(c.state), zip: t(c.zip),
    country: t(c.country), notes: t(c.other), source: "In person", tags: [], details: {},
  };
}
