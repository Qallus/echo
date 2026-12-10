"use server";

import { createClient } from "@/lib/supabase/server";

// The lead form on a design's landing page (/d/<slug>). The database function
// accepts only live pages, limits repeats per email and per hour, adds the
// person to the CRM and tells the design's maker.

const SLUG = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;
const clip = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

export async function sendLead(input: { slug: string; variant?: "a" | "b"; name?: string; email?: string; phone?: string; message?: string; website?: string }): Promise<{ ok?: boolean; error?: string }> {
  if (input.website) return { ok: true }; // honeypot
  if (!SLUG.test(input.slug)) return { error: "Page not found." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("creative_page_lead", {
    p_slug: input.slug, p_name: clip(input.name, 200), p_email: clip(input.email, 320), p_phone: clip(input.phone, 40), p_message: clip(input.message, 2000),
    p_variant: input.variant === "b" ? "b" : "a",
  });
  if (error) return { error: ["22023", "54000"].includes(error.code ?? "") ? error.message : "Couldn't send that. Please try again." };
  return { ok: true };
}
