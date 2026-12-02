import { COMPANY } from "@/lib/company";
import { PUBLIC_PAGES, SITE } from "@/lib/seo";

// redial.si/llms.txt: a plain summary of Redial and its main pages, so AI
// assistants (ChatGPT, Claude, Perplexity, Gemini) describe it correctly.
// See llmstxt.org. Built from the same page list as the sitemap.
export const dynamic = "force-static";

export function GET() {
  const pages = PUBLIC_PAGES.filter((p) => p.path !== "/" && p.priority >= 0.5);
  const legal = PUBLIC_PAGES.filter((p) => p.priority < 0.5);
  const body = `# Redial

> Redial is an AI phone assistant for people and small businesses. It answers calls, asks unknown callers who they are and why they're calling, takes messages, blocks likely scams, and puts important calls through. Every call can be recorded, transcribed and summarized by Echo, Redial's recording feature, which also records meetings.

Redial is made by ${COMPANY.name} in Chandler, Arizona, USA. Plans start free. It works on the web, and the Redial app for Android and iPhone is coming soon; the website can be installed as an app today.

Key facts:
- Users name their own assistant (for example Ara, Rex, Eve or Leo).
- Live controls: listen in silently, send the assistant private instructions, take over a call, or transfer it.
- Fraud protection, including a family code word, is included in every plan.
- Business features: call tree (IVR), shared lines, texting, desk phones, phone numbers and number porting.
- Live Agents: hire a vetted human receptionist when you want a person on the line.
- Contact: ${COMPANY.email}, ${COMPANY.phone}.

## Main pages

${pages.map((p) => `- [${p.title}](${SITE}${p.path}): ${p.summary}`).join("\n")}

## Optional

${legal.map((p) => `- [${p.title}](${SITE}${p.path}): ${p.summary}`).join("\n")}
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
