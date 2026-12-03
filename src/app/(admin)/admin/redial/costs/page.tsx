import { redirect } from "next/navigation";

// Moved to Billing.
export default async function Page({ searchParams }: { searchParams: Promise<{ call?: string }> }) {
  const { call } = await searchParams;
  redirect(`/admin/billing?tab=costs${call ? `&call=${encodeURIComponent(call)}` : ""}`);
}
