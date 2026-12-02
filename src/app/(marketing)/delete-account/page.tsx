import Link from "next/link";
import { Button } from "@/components/ui/button";
import { COMPANY } from "@/lib/company";

export const metadata = {
  title: "Delete your Redial account",
  description: "How to delete your Redial account and data: in the app, on the web, or by email. What's deleted, what's kept, and how long it takes.",
  alternates: { canonical: "/delete-account" },
};

// The public account deletion page (Google Play asks for a web link where
// people can request deletion, even without the app).
export default function DeleteAccountPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
      <p className="text-sm font-medium text-muted-foreground">Your data</p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">Delete your Redial account</h1>
      <p className="mt-4 text-lg text-muted-foreground">You can ask us to delete your account and your data at any time. We finish within 30 days, and you can cancel until then.</p>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-semibold">How to ask</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li><span className="font-medium">In the Redial app:</span> Settings → Delete my account.</li>
          <li><span className="font-medium">On the web:</span> sign in, then Settings → Account → Delete account.</li>
          <li><span className="font-medium">By email:</span> write to <a className="underline" href={`mailto:support@redial.si?subject=${encodeURIComponent("Delete my account")}`}>support@redial.si</a> from the email address on your account.</li>
        </ol>
        <Button className="mt-2" nativeButton={false} render={<Link href="/login?next=/settings/account%23delete" />}>Sign in to delete your account</Button>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-semibold">What we delete</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>Your profile and sign-in.</li>
          <li>Your Personal workspace: recordings, transcripts, summaries, action items and files.</li>
          <li>Your Redial lines, calls, voicemail, call recordings, screening rules and settings.</li>
          <li>Connected accounts (such as Google Calendar), notification settings and devices.</li>
        </ul>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-semibold">What we keep</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>Business workspaces you share with other people stay with them. If you own one, transfer it on the Team page first.</li>
          <li>Billing records, for as long as tax and accounting laws require.</li>
          <li>Security logs for up to 12 months. Backups are overwritten on a regular schedule.</li>
        </ul>
        <p className="text-sm text-muted-foreground">Cancel any paid plan under Billing before you ask. Questions: {COMPANY.email}. See our <Link href="/privacy" className="underline">privacy policy</Link>.</p>
      </section>
    </div>
  );
}
