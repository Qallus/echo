import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { findPrice } from "./catalog";
import { loadCatalog } from "./catalog-server";

// Premium features sold as bolt-ons. A feature is on when the person has an
// active subscription with that bolt-on (its catalog product id below); the
// quantity counts (two of a bolt-on, twice the allowance). Staff always have
// every feature. Reads with the caller's client, so RLS decides what it sees.

export const FEATURE_PRODUCT = { design: "design", video: "video" } as const;
export type Feature = keyof typeof FEATURE_PRODUCT;

/** How many of the feature's bolt-on the person has (0 = none). */
export async function featureQuantity(db: SupabaseClient, userId: string, feature: Feature): Promise<number> {
  await loadCatalog();
  const { data } = await db.from("subscriptions").select("items").eq("user_id", userId).in("status", ["active", "trialing", "past_due"]);
  let n = 0;
  for (const s of data ?? []) {
    for (const item of (s.items ?? []) as { price_key: string; quantity?: number }[]) {
      if (findPrice(item.price_key)?.product.id === FEATURE_PRODUCT[feature]) n += Math.max(item.quantity ?? 1, 1);
    }
  }
  return n;
}

/** Whether the caller is Redial staff (any role). */
export async function isStaff(db: SupabaseClient): Promise<boolean> {
  const { data } = await db.rpc("my_staff").maybeSingle<{ role: string | null }>();
  return Boolean(data?.role);
}

export async function hasFeature(db: SupabaseClient, userId: string, feature: Feature): Promise<boolean> {
  return (await isStaff(db)) || (await featureQuantity(db, userId, feature)) > 0;
}
