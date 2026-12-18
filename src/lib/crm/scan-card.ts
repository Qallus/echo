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
});

const SYSTEM = `You read photos of business cards and copy their details into contact fields.
Copy exactly what is printed: never guess or invent details. Use an empty string for anything not on the card.
Format US phone numbers as (602) 555-0100. Websites keep their domain; add https:// if missing.
If the photo isn't a business card, return every field empty.`;

const MAX_IMAGE = 1_500_000; // a data URL; the browser shrinks the photo first

export type ScanResult = { contact?: Partial<Contact>; error?: string };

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
      return contact ? { contact } : { error: "No contact details found. Try a sharper photo, flat and in good light." };
    } catch (e) {
      void logUsage(db, { ...log, ok: false, error: e instanceof Error ? e.message : String(e), latencyMs: Date.now() - started });
    }
  }
  return { error: "The card couldn't be read just now. Try again, or add the contact by hand." };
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
