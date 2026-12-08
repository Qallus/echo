import { SettingsNav } from "./settings-nav";
import { PageTitle } from "@/components/shell/page-title";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full space-y-6 pt-4 pb-8 sm:pb-10 px-4 sm:px-6 lg:px-8 2xl:px-10">
      <PageTitle title="Settings">
        <p>Your profile, account, notifications, AI models and connected accounts.</p>
      </PageTitle>
      <SettingsNav />
      {children}
    </div>
  );
}
