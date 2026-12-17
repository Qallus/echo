// When a meeting that's still marked live was really over: the room has had
// nobody in it for IDLE_MS. Pure, so it's unit-tested (abandoned.test.ts).

export const IDLE_MS = 10 * 60_000;

type Meeting = { started_at: string | null; created_at: string };
type Person = { joined_at: string | null; left_at: string | null };

const t = (s: string | null) => (s ? Date.parse(s) : NaN);
const latest = (xs: number[]) => xs.filter(Number.isFinite).reduce((a, b) => Math.max(a, b), -Infinity);

/** The end time to record, or null if the meeting may still be going. */
export function abandonedEnd(m: Meeting, people: Person[], now: number): string | null {
  const start = Number.isFinite(t(m.started_at)) ? t(m.started_at) : t(m.created_at);
  const lastLeft = latest(people.map((p) => t(p.left_at)));
  const lastActive = Math.max(start, lastLeft, latest(people.map((p) => t(p.joined_at))));
  if (now - lastActive < IDLE_MS) return null;
  const end = Number.isFinite(lastLeft) ? Math.max(lastLeft, start) : lastActive;
  return new Date(end).toISOString();
}
