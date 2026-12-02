import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { MarketingTags } from "@/components/analytics/marketing-tags";
import { googleAuthEnabled } from "@/lib/auth-providers";
import { safeNext } from "@/lib/safe-next";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · Redial" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const safe = safeNext(next);
  const google = await googleAuthEnabled();
  return (
    <AuthShell
      tags={<MarketingTags />}
      title="Sign in to Redial"
      subtitle="Your calls, assistant and recordings"
      footer={<>New to Redial? <Link href={`/signup${safe !== "/" ? `?next=${encodeURIComponent(safe)}` : ""}`} className="font-medium text-foreground hover:underline">Create an account</Link></>}
    >
      <LoginForm next={safe} initialError={error ? "That sign-in link didn't work. Try again." : undefined} google={google} />
    </AuthShell>
  );
}
