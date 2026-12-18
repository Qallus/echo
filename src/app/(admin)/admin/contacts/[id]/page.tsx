import { notFound } from "next/navigation";
import { ContactRecord } from "@/components/admin/crm/contact-record";
import { can } from "@/lib/admin/guard";
import { crmGuard as requireStaff } from "@/lib/crm/scope";
import { crmStaff, getContact, listActivities, listCompanies, listDeals } from "@/lib/crm/data";
import { isStaff } from "@/lib/billing/features";
import { isUuid } from "@/lib/data";
import { cardImageUrl } from "@/lib/crm/card-image";
import { createClient } from "@/lib/supabase/server";
import { toE164 } from "@/lib/notify/senders";
import { consentsFor, doNotCallFor } from "@/lib/outbound/data";

export const metadata = { title: "Contact · Admin · Redial" };

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("crm.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const contact = await getContact(id);
  if (!contact) notFound();
  const supabase = await createClient();
  const [deals, companies, people, echoUserId, canVideo, cardUrl] = await Promise.all([
    listDeals({ contactId: id }), listCompanies(), crmStaff(),
    contact.email && can(staff, "users.view") ? supabase.rpc("admin_user_by_email", { p_email: contact.email }).then((r) => r.data as string | null) : null,
    isStaff(supabase), // video calls are staff-only while they're built
    cardImageUrl(supabase, contact.card_image),
  ]);
  // Every number on the contact, once, for the Call consent panel.
  const numbers = [{ raw: contact.phone, label: "Main" }, ...(contact.phones ?? []).map((p) => ({ raw: p.value, label: p.label || "Phone" }))]
    .flatMap((n) => { const phone = n.raw ? toE164(n.raw) : null; return phone ? [{ phone, label: n.label.charAt(0).toUpperCase() + n.label.slice(1) }] : []; })
    .filter((n, i, all) => all.findIndex((m) => m.phone === n.phone) === i);
  const phones = numbers.map((n) => n.phone);
  const [activities, consents, dnc] = await Promise.all([
    listActivities({ contactIds: [id], dealIds: deals.map((d) => d.id) }),
    consentsFor({ contactId: id, phones }), doNotCallFor(phones),
  ]);
  return (
    <ContactRecord contact={contact} companies={companies.map(({ id, name }) => ({ id, name }))} deals={deals} activities={activities}
      staff={people} echoUserId={echoUserId} readOnly={!can(staff, "crm.manage")} canVideo={canVideo} cardUrl={cardUrl} consent={{ numbers, consents, dnc }} />
  );
}
