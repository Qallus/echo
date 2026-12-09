import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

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
