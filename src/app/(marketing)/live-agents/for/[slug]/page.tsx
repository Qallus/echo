import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AgentLandingPage } from "@/components/marketing/agent-landing";
import { getUser } from "@/lib/data";
import { getFees } from "@/lib/live-agents/data";
import { feeSplit, money } from "@/lib/live-agents/types";
import { AGENT_LANDINGS, agentLandingPath } from "@/lib/marketing/agent-landings";

// /live-agents/for/<slug>: content in lib/marketing/agent-landings.ts.
type Props = { params: Promise<{ slug: string }> };
const find = async ({ params }: Props) => { const { slug } = await params; return AGENT_LANDINGS.find((p) => p.slug === slug); };

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await find(props);
  if (!page) return {};
  return { title: page.metaTitle, description: page.metaDescription, alternates: { canonical: agentLandingPath(page) } };
}

export default async function Page(props: Props) {
  const page = await find(props);
  if (!page) notFound();
  const [fees, user] = await Promise.all([getFees(), getUser()]);
  return <AgentLandingPage page={page} start={user ? "/agent-desk/setup" : "/signup?type=live_agent"} takeHome={{ rate: money(3000), agent: money(feeSplit(3000, fees).agent, { exact: true }), percent: fees.agentFeePercent }} />;
}
