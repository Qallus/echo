// A business's playbook for its Live Agents: what it holds and how it's
// cleaned. Shared by the editor, the Agent Desk and the server.

export type PlaybookStep = { id: string; name: string; say: string; tip: string };
export type PlaybookPerson = { id: string; name: string; job: string; ext: string; status: "available" | "away" };
export type PlaybookProduct = { id: string; name: string; price: string; note: string };
export type Playbook = { steps: PlaybookStep[]; people: PlaybookPerson[]; products: PlaybookProduct[] };
export type PlaybookPart = keyof Playbook;

export const EMPTY_PLAYBOOK: Playbook = { steps: [], people: [], products: [] };
export const PLAYBOOK_MAX: Record<PlaybookPart, number> = { steps: 12, people: 50, products: 100 };

export const STARTER_STEPS: Omit<PlaybookStep, "id">[] = [
  { name: "Greet", say: "Thanks for calling {business}, this is {agent}. How can I help?", tip: "Smile. Ask for their name." },
  { name: "Find out", say: "Tell me a little about what you need.", tip: "Write down the name, number and reason." },
  { name: "Offer", say: "Here's how we can help with that.", tip: "Use the products list. Don't guess a price." },
  { name: "Next step", say: "I'll pass this to our team, and they'll call you back.", tip: "Repeat the number back to them." },
  { name: "Wrap up", say: "Thanks for calling {business}. Is there anything else?", tip: "" },
];

// {business} and {agent} in the talk track become real names on the desk.
export const fillIn = (text: string, business: string, agent: string) =>
  text.replace(/\{(business|agent)\}/gi, (_, k: string) => (k.toLowerCase() === "business" ? business : agent));

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const rows = (v: unknown, max: number) => (Array.isArray(v) ? v : []).slice(0, max)
  .flatMap((r, i) => (r && typeof r === "object" ? [{ ...(r as Record<string, unknown>), id: text((r as Record<string, unknown>).id, 40) || `row-${i}` }] : []))
  .map((r) => r as Record<string, unknown> & { id: string });

export function cleanPlaybook(p: Partial<Record<PlaybookPart, unknown>> | null): Playbook {
  return {
    steps: rows(p?.steps, PLAYBOOK_MAX.steps).map((r) => ({ id: r.id, name: text(r.name, 40), say: text(r.say, 1000), tip: text(r.tip, 500) })).filter((r) => r.name && r.say),
    people: rows(p?.people, PLAYBOOK_MAX.people).map((r) => ({
      id: r.id, name: text(r.name, 60), job: text(r.job, 60), ext: text(r.ext, 10).replace(/\D/g, "").slice(0, 6),
      status: r.status === "away" ? "away" as const : "available" as const,
    })).filter((r) => r.name),
    products: rows(p?.products, PLAYBOOK_MAX.products).map((r) => ({ id: r.id, name: text(r.name, 80), price: text(r.price, 40), note: text(r.note, 300) })).filter((r) => r.name),
  };
}
