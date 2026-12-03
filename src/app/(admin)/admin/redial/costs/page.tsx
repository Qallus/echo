import Link from "next/link";
import { AdminPage } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { can, requireStaff } from "@/lib/admin/guard";
import { isUuid } from "@/lib/data";
import { parseRates } from "@/lib/redial/costs";
import { getSmsBilling } from "@/lib/sms/server";
import { createClient } from "@/lib/supabase/server";
import { CostsView, type CostRow, type PlanRow } from "./costs-view";

export const metadata = { title: "Call costs · Redial · Admin · Redial" };

// What calls cost Redial, and what each plan earns. Staff with billing.view
// (the database checks again); no call content.
export default async function CallCostsPage({ searchParams }: { searchParams: Promise<{ call?: string; days?: string }> }) {
  const staff = await requireStaff("billing.view");
  const { call, days: d } = await searchParams;
  const days = [7, 30, 90, 365].includes(Number(d)) ? Number(d) : 30;
  const supabase = await createClient();
  const one = call && isUuid(call) ? call : null;
  const [list, single, setting, sms, products] = await Promise.all([
    supabase.rpc("admin_call_costs", { p_days: days }),
    one ? supabase.rpc("admin_call_costs", { p_call: one }) : Promise.resolve({ data: [], error: null }),
    supabase.from("platform_settings").select("value").eq("key", "call_rates").maybeSingle(),
    getSmsBilling(supabase),
    supabase.from("catalog_products").select("id, name, kind, minutes, catalog_prices(key, unit_amount, interval)").eq("meter", "redial").eq("active", true).in("kind", ["plan", "pack"]),
  ]);
  if (list.error) throw new Error(list.error.message);
  const calls = (list.data ?? []) as CostRow[];
  const opened = ((single.data ?? []) as CostRow[])[0];
  type Product = { id: string; name: string; kind: string; minutes: number | null; catalog_prices: { key: string; unit_amount: number | null; interval: string | null }[] };
  const plans: PlanRow[] = ((products.data ?? []) as Product[]).flatMap((p) => {
    const price = p.catalog_prices.find((x) => x.interval === "month") ?? p.catalog_prices.find((x) => !x.interval);
    return price?.unit_amount ? [{ id: p.id, name: p.name, pack: p.kind === "pack", minutes: p.minutes ?? 0, price: price.unit_amount }] : [];
  }).sort((a, b) => Number(a.pack) - Number(b.pack) || a.price - b.price);

  return (
    <AdminPage title="Call costs" description="What each call costs Redial, and what each plan earns."
      actions={<Button variant="outline" size="sm" nativeButton={false} render={<Link href="/admin/redial" />}>Redial lines</Button>}>
      <CostsView calls={opened && !calls.some((c) => c.id === opened.id) ? [opened, ...calls] : calls} days={days} open={one} plans={plans} initialRates={parseRates(setting.data?.value)}
        card={{ percent: sms.stripePercent, fixed: sms.stripeFixedCents }} readOnly={!can(staff, "billing.manage")} />
    </AdminPage>
  );
}
