import Link from "next/link";
import { Search } from "lucide-react";
import { PageTitle } from "@/components/shell/page-title";
import { WorkspaceIndex } from "@/components/admin/workspace/workspace-index";
import { crmGuard as requireStaff } from "@/lib/crm/scope";
import { crmStaff } from "@/lib/crm/data";
import { listWorkspaceDocs } from "@/lib/workspace/data";
import { TEMPLATES } from "@/lib/workspace/templates";
import { TemplateButton } from "./template-button";

export const metadata = { title: "Workspace · Admin · Redial" };

const editedThisWeek = (docs: { updated_at: string }[]) => {
  const since = Date.now() - 7 * 86400000;
  return docs.filter((d) => Date.parse(d.updated_at) >= since).length;
};

// Workspace home: start from a template, then every page in the shared list
// layout (stats, filters, views), with a search inside the pages' text.
export default async function Workspace({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireStaff("crm.view");
  const { q } = await searchParams;
  const [docs, staff] = await Promise.all([listWorkspaceDocs(q), crmStaff()]);
  return (
    <div className="space-y-8">
      <PageTitle title="Workspace">
        <p>Shared notes, processes and proposals for the team. Private pages are only visible to you.</p>
      </PageTitle>

      {!q && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">Start from a template</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {TEMPLATES.map((t) => <TemplateButton key={t.id} id={t.id} icon={t.icon} label={t.label} />)}
          </div>
        </section>
      )}

      {/* Searches inside every page's text (the list's own search matches titles). */}
      <form className="relative max-w-md" action="">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <input name="q" defaultValue={q ?? ""} placeholder="Search inside pages…" aria-label="Search inside pages"
          className="h-9 w-full rounded-lg border border-input bg-transparent pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30" />
      </form>
      {q && <p className="text-sm text-muted-foreground">Pages containing “{q}”. <Link href="?" className="underline">Show all pages</Link></p>}

      <WorkspaceIndex docs={docs} staff={staff} searching={Boolean(q)}
        editedThisWeek={editedThisWeek(docs)} />
    </div>
  );
}
