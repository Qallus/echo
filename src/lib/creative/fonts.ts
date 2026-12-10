import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";

// Geist for every design picture (public/fonts/creative, OFL). Read once.
const dir = join(process.cwd(), "public", "fonts", "creative");
const files = Promise.all([
  readFile(join(dir, "Geist-Regular.ttf")), readFile(join(dir, "Geist-Bold.ttf")), readFile(join(dir, "Geist-Black.ttf")),
]);

export async function creativeFonts() {
  const [regular, bold, black] = await files;
  return [
    { name: "Geist", data: regular, weight: 400 as const, style: "normal" as const },
    { name: "Geist", data: bold, weight: 700 as const, style: "normal" as const },
    { name: "Geist", data: black, weight: 900 as const, style: "normal" as const },
  ];
}

type FontEntry = Awaited<ReturnType<typeof creativeFonts>>[number] | { name: string; data: Buffer; weight: 400 | 700 | 900; style: "normal" };
const FONT_FILE = /^(?:redial|ws\/[0-9a-f-]{36})\/kits\/[0-9a-f-]{36}\/font-[\w.-]+\.(ttf|otf|woff)$/;

/** A brand kit's font files, ready for ImageResponse, and the family name of
 *  each path (so a layout can ask for its heading or body font). Files that
 *  can't be read are skipped, and Geist is used instead. */
export async function kitFonts(db: SupabaseClient, paths: (string | null | undefined)[]): Promise<{ entries: FontEntry[]; family: Map<string, string> }> {
  const unique = [...new Set(paths.filter((p): p is string => !!p && FONT_FILE.test(p)))].slice(0, 4);
  const entries: FontEntry[] = [];
  const family = new Map<string, string>();
  await Promise.all(unique.map(async (path, i) => {
    const { data } = await db.storage.from("creatives").download(path);
    if (!data) return;
    const bytes = Buffer.from(await data.arrayBuffer());
    const name = `KitFont${i + 1}`;
    // One file, offered at every weight the layouts ask for.
    for (const weight of [400, 700, 900] as const) entries.push({ name, data: bytes, weight, style: "normal" });
    family.set(path, name);
  }));
  return { entries, family };
}
