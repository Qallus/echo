// Pure, so it can be unit tested (speaker-match.test.ts).

/**
 * For each transcript speaker label, the identity whose talking overlapped
 * its lines the most (at least a second). Lines run until the next line
 * starts; turns are seconds into the recording.
 */
export function matchSpeakers(segs: { speaker: string; start: number }[], turns: { who: string; a: number; b: number }[]): Map<string, string> {
  const score = new Map<string, Map<string, number>>();
  segs.forEach((s, i) => {
    const a = s.start, b = i + 1 < segs.length ? segs[i + 1].start : a + 10;
    for (const t of turns) {
      const overlap = Math.min(b, t.b) - Math.max(a, t.a);
      if (overlap <= 0) continue;
      const row = score.get(s.speaker) ?? new Map<string, number>();
      row.set(t.who, (row.get(t.who) ?? 0) + overlap);
      score.set(s.speaker, row);
    }
  });
  const out = new Map<string, string>();
  for (const [label, row] of score) {
    const top = [...row.entries()].sort((x, y) => y[1] - x[1])[0];
    if (top && top[1] >= 1) out.set(label, top[0]);
  }
  return out;
}
