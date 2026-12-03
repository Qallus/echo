import Link from "next/link";
import { ArrowRight, Building2, Hash, Laptop, PhoneCall, Smartphone, Workflow } from "lucide-react";

// Two ways in, on every landing page: add Redial to what you have, or start fresh.
const WAYS = [
  {
    title: "Bolt it onto what you have", desc: "Already running? Keep what works.", link: { href: "/compatibility", label: "See what it works with" },
    items: [
      { icon: Smartphone, text: "Your mobile phone, on the carrier you use now" },
      { icon: Building2, text: "Your office phone system or landline, if it can forward calls" },
      { icon: Workflow, text: "Your other software, through our API, webhooks and AI connector" },
    ],
  },
  {
    title: "Or start from the ground up", desc: "Brand new? Get everything in one place.", link: { href: "/numbers", label: "Find a number" },
    items: [
      { icon: Hash, text: "A new local or toll-free number, or bring yours" },
      { icon: PhoneCall, text: "Desk phones, cordless phones or a home phone" },
      { icon: Laptop, text: "Or no new hardware: call from your browser" },
    ],
  },
];

export function BoltOn() {
  return (
    <section className="border-t">
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Already set up or just starting? Redial fits.</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {WAYS.map((w) => (
            <div key={w.title} className="rounded-2xl border p-6">
              <h3 className="text-lg font-semibold">{w.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{w.desc}</p>
              <ul className="mt-4 space-y-3 text-sm">
                {w.items.map(({ icon: Icon, text }) => <li key={text} className="flex gap-3"><Icon className="mt-0.5 size-4 shrink-0" />{text}</li>)}
              </ul>
              <Link href={w.link.href} className="mt-5 inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline">{w.link.label} <ArrowRight className="size-4" /></Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
