import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { featureQuantity, isStaff } from "@/lib/billing/features";
import { DEFAULT_DESIGN_LIMITS, readDesignLimits, type DesignLimits } from "./limits-shared";

// Design's premium limits. Who can use it: staff (no picture limit), people
// with the Design bolt-on (pictures a month per bolt-on), and everyone else on
// a small free trial (a few designs and pictures, once). AI pictures are what
// count; re-layouts, resizes and vector mockups are free. A monthly spend cap
// on all Design AI protects the platform, staff included. Amounts are set in
// Admin -> Billing -> Design (platform_settings "design").

export { DEFAULT_DESIGN_LIMITS, type DesignLimits };

export async function loadDesignLimits(db: SupabaseClient): Promise<DesignLimits> {
  const { data } = await db.from("platform_settings").select("value").eq("key", "design").maybeSingle();
  return readDesignLimits(data?.value);
}

export type DesignAccess = {
  plan: "staff" | "bolt_on" | "trial";
  /** AI pictures left (this month for the bolt-on, ever for the trial); null = no limit. */
  picturesLeft: number | null;
  /** New designs left on the trial; null = no limit. */
  designsLeft: number | null;
  picturesAllowed: number | null;
  spentCents: number;
  capCents: number;
  capped: boolean;
};

type Usage = { month_spend_cents: number; my_pictures_month: number; my_pictures_total: number; my_designs_total: number };

export async function designAccess(db: SupabaseClient): Promise<DesignAccess> {
  const { data: { user } } = await db.auth.getUser();
  if (!user) throw new Error("Sign in first.");
  const [limits, staff, seats, usage] = await Promise.all([
    loadDesignLimits(db), isStaff(db), featureQuantity(db, user.id, "design"),
    db.rpc("design_usage").then((r) => (r.data ?? {}) as Partial<Usage>),
  ]);
  const spentCents = Math.round(Number(usage.month_spend_cents ?? 0) * 100) / 100;
  const base = { spentCents, capCents: limits.monthlyCapCents, capped: spentCents >= limits.monthlyCapCents };
  if (staff) return { plan: "staff", picturesLeft: null, designsLeft: null, picturesAllowed: null, ...base };
  if (seats > 0) {
    const allowed = limits.monthlyPictures * seats;
    return { plan: "bolt_on", picturesLeft: Math.max(allowed - (usage.my_pictures_month ?? 0), 0), designsLeft: null, picturesAllowed: allowed, ...base };
  }
  return {
    plan: "trial", picturesAllowed: limits.trialPictures,
    picturesLeft: Math.max(limits.trialPictures - (usage.my_pictures_total ?? 0), 0),
    designsLeft: Math.max(limits.trialDesigns - (usage.my_designs_total ?? 0), 0), ...base,
  };
}

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** Throws a sentence for the person when the next step isn't allowed.
 *  `pictures`: AI pictures about to be made; `newDesign`: a design is being started. */
export async function checkDesign(db: SupabaseClient, need: { pictures?: number; newDesign?: boolean } = {}): Promise<DesignAccess> {
  const a = await designAccess(db);
  if (a.capped) {
    throw new Error(a.plan === "staff"
      ? `Design reached this month's AI spend cap (${money(a.capCents)}). Raise it in Admin → Billing → Design, or wait for the 1st.`
      : "Design's AI is resting until the 1st of the month. Layouts, sizes and downloads still work.");
  }
  if (need.newDesign && a.designsLeft !== null && a.designsLeft <= 0) {
    throw new Error("You've used your free designs. Add the Design bolt-on to keep making them.");
  }
  const n = need.pictures ?? 0;
  if (n > 0 && a.picturesLeft !== null && a.picturesLeft < n) {
    if (a.plan === "trial") throw new Error(a.picturesLeft ? `Your free trial has ${a.picturesLeft} AI picture${a.picturesLeft === 1 ? "" : "s"} left.` : "You've used your free AI pictures. Add the Design bolt-on to keep making them.");
    throw new Error(a.picturesLeft ? `You have ${a.picturesLeft} AI picture${a.picturesLeft === 1 ? "" : "s"} left this month.` : "You've used this month's AI pictures. More on the 1st, or add another Design bolt-on.");
  }
  return a;
}
