import Link from "next/link";
import { Eye, KeyRound, Lock, PhoneOff, ScrollText, ShieldCheck, Trash2, UsersRound } from "lucide-react";
import { JsonLd } from "@/components/marketing/json-ld";
import { COMPANY } from "@/lib/company";
import { breadcrumbJsonLd } from "@/lib/seo";

export const metadata = {
  title: "Trust · How Redial keeps your calls and data safe",
  description: "How Redial protects your calls, recordings and messages: who can see them, how they're stored, how to delete them, and what we don't offer yet.",
  alternates: { canonical: "/trust" },
};

// Every line here is something the product does today. Check the code before
// adding a claim, and keep the "not yet" list honest.
const POINTS = [
  { icon: UsersRound, title: "You choose who sees your calls", desc: "Your Personal workspace is only yours. A shared workspace is seen only by its members, and on a shared line you choose what each person can do. The database checks this on every request." },
  { icon: Lock, title: "Encrypted", desc: "Data is encrypted on its way to us (HTTPS) and where our storage provider keeps it. Call recordings and voicemail are stored privately." },
  { icon: Eye, title: "We don't sell your data", desc: "We don't sell it, and we don't use your recordings or transcripts to train AI models. Ad networks never get your calls, messages or contacts." },
  { icon: ShieldCheck, title: "Scam checks on every plan", desc: "Redial can screen unknown callers, ask for your family code word and stop likely scams." },
  { icon: KeyRound, title: "Safe connections", desc: "Apps you connect sign in as you and can't see more than you can. We store only a scrambled copy of Redial API keys. You can cut off any app at any time." },
  { icon: ScrollText, title: "A record of what apps and staff do", desc: "You can see what connected apps did under Developer. Changes our staff make to accounts are logged." },
  { icon: PhoneOff, title: "Recording is your choice", desc: "Turn call recording on or off for your line. Redial can play a notice that the call may be recorded. Some places require you to tell people." },
  { icon: Trash2, title: "Delete it when you want", desc: "Delete recordings yourself, or ask us to delete your whole account. We finish within 30 days." },
];

const NOT_YET = [
  "Redial is not set up for HIPAA. Please don't use it for patient health information.",
  "We don't have a SOC 2 report.",
  "2-step sign-in for customer accounts isn't available yet.",
];

export default function TrustPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <JsonLd data={breadcrumbJsonLd("/trust", "Trust")} />
      <p className="text-sm font-medium text-muted-foreground">Trust</p>
      <h1 className="mt-2 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">How Redial keeps your calls and data safe</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">Your calls are personal. Here is what we do to protect them, in plain words, and what we don&apos;t offer yet.</p>

      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {POINTS.map(({ icon: Icon, title, desc }) => (
          <section key={title} className="rounded-2xl border p-6">
            <Icon className="size-5" />
            <h2 className="mt-4 font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
          </section>
        ))}
      </div>

      <section className="mt-14 max-w-3xl rounded-2xl border p-6">
        <h2 className="text-xl font-semibold">What we don&apos;t offer yet</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground">{NOT_YET.map((t) => <li key={t}>{t}</li>)}</ul>
      </section>

      <section className="mt-10 max-w-3xl space-y-3">
        <h2 className="text-xl font-semibold">Found a security problem?</h2>
        <p className="text-muted-foreground">Email <a className="underline" href={`mailto:${COMPANY.email}?subject=Security`}>{COMPANY.email}</a> and tell us what you saw. No system is perfectly secure. If a breach affects your personal information, we&apos;ll tell you as the law requires.</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href="/privacy" className="underline">Privacy policy and the companies we use</Link>
          <Link href="/delete-account" className="underline">Delete your account</Link>
          <Link href="/protect" className="underline">Fraud protection</Link>
        </p>
      </section>
    </div>
  );
}
