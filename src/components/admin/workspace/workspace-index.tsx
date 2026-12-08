"use client";

import { useRouter } from "next/navigation";
import { ExternalLink, Lock } from "lucide-react";
import { CollectionView } from "@/components/collection/collection-view";
import { StatRow, StatTile } from "@/components/admin/crm/crm-kit";
import { NewPageMenu } from "@/components/admin/workspace/workspace-nav";
import { formatDay, ownerName, type StaffOption } from "@/lib/crm/types";
import type { WorkspaceDocMeta } from "@/lib/workspace/data";

// Workspace pages in the same layout as every other list: stat cards (hide or
// show them from the top bar), search, filters, sort, and list, table, cards
// and calendar (by last edit). A click opens the page.
export function WorkspaceIndex({ docs, staff, searching, editedThisWeek }: { docs: WorkspaceDocMeta[]; staff: StaffOption[]; searching: boolean; editedThisWeek: number }) {
  const router = useRouter();
  const href = (d: WorkspaceDocMeta) => `/admin/workspace/${d.id}`;
  const who = (id: string | null) => (id ? ownerName(staff, id) : null);

  return (
    <div className="space-y-5">
      {!searching && (
        <StatRow>
          <StatTile label="Pages" value={docs.length} />
          <StatTile label="Pinned" value={docs.filter((d) => d.pinned).length} />
          <StatTile label="Private" value={docs.filter((d) => d.visibility === "private").length} />
          <StatTile label="Edited this week" value={editedThisWeek} accent />
        </StatRow>
      )}
      <CollectionView<WorkspaceDocMeta>
        items={docs} getId={(d) => d.id} title={(d) => d.title || "Untitled"} noun={["page", "pages"]} storageKey="workspace-pages" defaultView="cards"
        empty={searching ? "No pages match that search." : "No pages yet. Start from a template above."}
        media={(d) => <span aria-hidden className="text-xl leading-none">{d.icon ?? "📄"}</span>}
        badge={(d) => d.visibility === "private" ? <Lock className="size-3 text-muted-foreground" aria-label="Private" /> : null}
        subtitle={(d) => [formatDay(d.updated_at.slice(0, 10)), who(d.updated_by)].filter(Boolean).join(" · ")}
        searchText={(d) => `${d.title} ${who(d.updated_by) ?? ""}`}
        filters={[
          { id: "all", label: "All", test: () => true },
          { id: "pinned", label: "Pinned", test: (d) => d.pinned },
          { id: "team", label: "Team", test: (d) => d.visibility === "team" },
          { id: "private", label: "Private", test: (d) => d.visibility === "private" },
        ]}
        date={(d) => d.updated_at}
        columns={[
          { id: "title", label: "Page", sort: (d) => d.title.toLowerCase(), cell: (d) => <span className="flex items-center gap-2 font-medium"><span aria-hidden>{d.icon ?? "📄"}</span>{d.title || "Untitled"}</span> },
          { id: "visibility", label: "Shared with", sort: (d) => d.visibility, cell: (d) => <span className="text-muted-foreground">{d.visibility === "private" ? "Only you" : "Team"}</span> },
          { id: "editor", label: "Last edited by", sort: (d) => who(d.updated_by), cell: (d) => <span className="text-muted-foreground">{who(d.updated_by) ?? "—"}</span> },
          { id: "updated", label: "Updated", sort: (d) => d.updated_at, cell: (d) => <span className="text-muted-foreground">{formatDay(d.updated_at.slice(0, 10))}</span> },
          { id: "created", label: "Created", sort: (d) => d.created_at, cell: (d) => <span className="text-muted-foreground">{formatDay(d.created_at.slice(0, 10))}</span> },
        ]}
        toolbar={<NewPageMenu size="default" />}
        actions={[{ label: "Open", icon: ExternalLink, single: true, run: ([d]) => router.push(href(d)) }]}
        onOpen={(d) => router.push(href(d))}
      />
    </div>
  );
}
