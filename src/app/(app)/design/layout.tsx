import { AdminPage } from "@/components/admin/admin-ui";
import { DesignNav } from "@/components/creative/design-nav";
import { DesignFolderProvider } from "@/components/creative/scope-context";
import { requireDesign } from "@/lib/creative/scope";

// Marketing -> Design: make ads, social posts, email and SMS images, landing
// heroes and print with AI. Staff make Redial's own designs; once it's opened
// in Admin -> Billing -> Design, everyone makes their own (private to them),
// on the free trial or the Design bolt-on.
export default async function DesignLayout({ children }: { children: React.ReactNode }) {
  const scope = await requireDesign("crm.view");
  const description = scope.staff
    ? "Make ads, social posts and stories, email and SMS images, landing page heroes and print with AI. Start from a prompt, your voice, screenshots or an Echo recording, for Redial or for a business in your CRM."
    : "Make ads, social posts and stories, email and text pictures, website heroes and print for your business with AI. Start from a prompt, your voice, screenshots or an Echo recording. Your designs are private to you.";
  return (
    <AdminPage title="Design" description={description}>
      <DesignNav />
      <DesignFolderProvider prefix={scope.prefix}>{children}</DesignFolderProvider>
    </AdminPage>
  );
}
