import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { JsonLd } from "@/components/marketing/json-ld";
import { Button } from "@/components/ui/button";
import { breadcrumbJsonLd } from "@/lib/seo";

export const metadata = {
  title: "Integrations · What Redial connects to",
  description: "Connect Redial to your phone carrier, desk phones, Claude, ChatGPT, and your own apps with the REST API and webhooks.",
  alternates: { canonical: "/integrations" },
};

// Only what customers can use today. Anything else goes in SOON.
const GROUPS: { title: string; items: { name: string; desc: string; href: string; link: string }[] }[] = [
  {
    title: "Phones",
    items: [
      { name: "Your current phone and number", desc: "Forward calls from your carrier to Redial and keep your number.", href: "/compatibility", link: "See forwarding codes" },
      { name: "Desk and cordless phones", desc: "Grandstream, Yealink and Poly phones that download their own settings.", href: "/phones", link: "See phones" },
    ],
  },
  {
    title: "Calendar",
    items: [{ name: "Google Calendar", desc: "Two-way sync between Redial and your Google Calendar. In early access: contact us to have your Google account added.", href: "/contact", link: "Ask for access" }],
  },
  {
    title: "AI assistants",
    items: [
      { name: "Claude", desc: "Ask Claude about your calls and recordings, on the web, your phone or in Claude Code.", href: "/developers#mcp", link: "How to connect" },
      { name: "ChatGPT", desc: "Connect in ChatGPT's developer mode.", href: "/developers#mcp", link: "How to connect" },
      { name: "Your own AI keys", desc: "Use your own AI provider account for Ask Echo.", href: "/settings/ai", link: "Add a key" },
    ],
  },
  {
    title: "Your own apps",
    items: [
      { name: "REST API", desc: "Read calls, recordings, transcripts and action items from your own app.", href: "/developers#api", link: "API guide" },
      { name: "Webhooks", desc: "Get a message when a call ends, a recording is ready or a text arrives.", href: "/developers#webhooks", link: "Webhook guide" },
      { name: "Call tree web requests", desc: "Send details from a call to another system while the call is happening.", href: "/features/call-tree", link: "About call trees" },
    ],
  },
];

const SOON = "Gmail, Google Contacts, Google Drive, Outlook Calendar, and iCloud Calendar on iPhone";

export default function IntegrationsPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <JsonLd data={breadcrumbJsonLd("/integrations", "Integrations")} />
      <p className="text-sm font-medium text-muted-foreground">Integrations</p>
      <h1 className="mt-2 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Connect Redial to what you already use</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">Everything here works today, unless it says early access or coming soon.</p>

      {GROUPS.map((g) => (
        <section key={g.title} className="mt-12">
          <h2 className="text-2xl font-semibold tracking-tight">{g.title}</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((i) => (
              <div key={i.name} className="flex flex-col rounded-2xl border p-6">
                <h3 className="font-semibold">{i.name}</h3>
                <p className="mt-1 flex-1 text-sm text-muted-foreground">{i.desc}</p>
                <Link href={i.href} className="mt-4 inline-flex items-center gap-1 text-sm font-medium hover:underline">{i.link}<span className="sr-only">: {i.name}</span> <ArrowRight className="size-4" /></Link>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="mt-12 rounded-2xl border p-6">
        <h2 className="text-xl font-semibold">Coming soon</h2>
        <p className="mt-1 text-muted-foreground">{SOON}. Need something else? Tell us.</p>
        <Button className="mt-4" variant="outline" nativeButton={false} render={<Link href="/contact" />}>Ask for an integration</Button>
      </section>
    </div>
  );
}
