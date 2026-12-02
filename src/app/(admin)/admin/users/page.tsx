import Link from "next/link";
import { AdminPage } from "@/components/admin/admin-ui";
import { LocalDate } from "@/components/local-date";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { can, requireStaff } from "@/lib/admin/guard";
import { requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { StaffManager, type StaffMember } from "./staff-manager";
import { UsersTable, type UserRow } from "./users-table";
import { WorkspacesList, type WorkspaceRow } from "./workspaces-list";

export const metadata = { title: "User Management · Admin · Redial" };


// Users (search, filters, invite; each opens a Customer 360), workspaces and,
// for owners, staff.
export default async function AdminUsersPage() {
  const staff = await requireStaff("users.view");
  const me = await requireUser();
  const supabase = await createClient();
  const showWorkspaces = can(staff, "workspaces.view");
  const showStaff = can(staff, "staff.manage");
  const [users, workspaces, staffList, deletions] = await Promise.all([
    supabase.rpc("admin_list_users"),
    showWorkspaces ? supabase.rpc("admin_list_workspaces") : Promise.resolve({ data: [], error: null }),
    showStaff ? supabase.rpc("admin_list_staff") : Promise.resolve({ data: [], error: null }),
    supabase.from("account_deletion_requests").select("user_id, requested_at").is("cancelled_at", null).order("requested_at"),
  ]);
  if (users.error) throw new Error(users.error.message);
  const u = users.data as UserRow[];
  const w = (workspaces.data ?? []) as WorkspaceRow[];

  return (
    <AdminPage title="User Management" description={`${u.length} users · ${w.filter((x) => !x.is_personal).length} business workspaces`}>
      {/* Account deletion requests: finish each within 30 days (Google Play and App Store rule; privacy policy). */}
      {(deletions?.data?.length ?? 0) > 0 && (
        <div className="mb-6 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium">{deletions!.data!.length === 1 ? "1 person asked" : `${deletions!.data!.length} people asked`} to delete their account</p>
          <ul className="mt-2 space-y-1">
            {deletions!.data!.map((d) => (
              <li key={d.user_id}>
                <Link href={`/admin/users/${d.user_id}`} className="underline">{u.find((x) => x.user_id === d.user_id)?.email ?? d.user_id}</Link>
                <span className="text-muted-foreground"> · asked <LocalDate iso={d.requested_at} short /></span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Tabs defaultValue="users">
        <TabsList variant="line">
          <TabsTrigger value="users">Users</TabsTrigger>
          {showWorkspaces && <TabsTrigger value="workspaces">Workspaces</TabsTrigger>}
          {showStaff && <TabsTrigger value="staff">Staff</TabsTrigger>}
        </TabsList>

        <TabsContent value="users" className="pt-6">
          <UsersTable users={u} canInvite={can(staff, "users.manage")} />
        </TabsContent>

        {showWorkspaces && (
          <TabsContent value="workspaces" className="pt-6">
            <WorkspacesList workspaces={w} />
          </TabsContent>
        )}

        {showStaff && (
          <TabsContent value="staff" className="pt-6">
            <StaffManager staff={(staffList.data ?? []) as StaffMember[]} meId={me.id} />
          </TabsContent>
        )}
      </Tabs>
    </AdminPage>
  );
}
