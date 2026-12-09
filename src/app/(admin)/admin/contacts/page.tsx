import { AdminPage } from "@/components/admin/admin-ui";
import { ContactsPage } from "@/components/admin/crm/contacts-page";
import { can } from "@/lib/admin/guard";
import { crmGuard as requireStaff } from "@/lib/crm/scope";
import { crmStaff, listCompanies, listContacts } from "@/lib/crm/data";

export const metadata = { title: "Contacts · Admin · Redial" };

// Everyone Qallus works with: leads, prospects, clients and partners.
export default async function Contacts({ searchParams }: { searchParams: Promise<{ import?: string; error?: string }> }) {
  const staff = await requireStaff("crm.view");
  const [contacts, companies, people, sp] = await Promise.all([listContacts(), listCompanies(), crmStaff(), searchParams]);
  return (
    <AdminPage title="Contacts" description="Everyone you work with, from first lead to paying client.">
      <ContactsPage contacts={contacts} companies={companies.map(({ id, name }) => ({ id, name }))} staff={people} readOnly={!can(staff, "crm.manage")} phoneImport={sp.import === "phone" || sp.import === "google"}
        googleImport={sp.import === "google" ? (sp.error ? "error" : "connected") : undefined} />
    </AdminPage>
  );
}
