// Text invitations to a video meeting: the words, and reading the numbers
// someone types or pastes. Plain functions, shared by the Invite sheet and
// the server (and the tests).

/** "+16025550100" from "(602) 555-0100", "602.555.0100", "1 602 555 0100" or "+44 20 7946 0958"; null if it isn't a number. */
export function toPhone(raw: string): string | null {
  const s = raw.trim();
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+")) return digits.length >= 8 && digits.length <= 15 && digits[0] !== "0" ? `+${digits}` : null;
  if (digits.length === 10 && /^[2-9]/.test(digits)) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1") && /^[2-9]/.test(digits.slice(1))) return `+${digits}`;
  return null;
}

/** Every number in a typed or pasted list (commas, semicolons, spaces or new lines between them). */
export function phonesIn(text: string): { ok: string[]; bad: string[] } {
  // Split on separators that can't be inside a number: commas, semicolons, new lines, or 2+ spaces.
  const parts = text.split(/[,;\n\r\t]+|\s{2,}/).map((p) => p.trim()).filter(Boolean);
  const ok: string[] = [], bad: string[] = [];
  for (const p of parts) {
    const n = toPhone(p);
    if (n) { if (!ok.includes(n)) ok.push(n); } else bad.push(p);
  }
  return { ok, bad };
}

/** "(602) 555-0100" for US numbers, otherwise the number as stored. */
export function prettyPhone(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

/** The invitation text: who, what, when, their own short link, and how to stop texts. Plain and personal, so carriers don't read it as marketing. */
export function inviteText(o: { host: string; title: string; url: string; when?: string | null }): string {
  const what = o.title.trim() && o.title.trim() !== "Video call" ? ` (${o.title.trim()})` : "";
  const lead = o.when ? `${o.host} set up a video call with you${what} for ${o.when}.` : `${o.host} is starting a video call with you now${what}.`;
  return `${lead} Your link: ${o.url} Reply STOP to opt out.`;
}

/** Short codes in texted links: no 0/1/i/l/o, so they read and type cleanly. */
export const INVITE_CODE = /^[2-9a-hjkmnp-z]{12}$/;
