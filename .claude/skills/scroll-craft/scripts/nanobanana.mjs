#!/usr/bin/env node
/**
 * Still images for scroll-craft from Google's Nano Banana (Gemini image models),
 * called directly with a Gemini API key. Replaces the original kie.ai script:
 * this project makes video with its own tool outside scroll-craft, so there is
 * no video generation here.
 *
 *   node nanobanana.mjs probe
 *       Checks the key and the model (a free metadata call, no image made).
 *
 *   node nanobanana.mjs still "<prompt>" out/01-hero.png [options]
 *       --ar 16:9            aspect ratio (1:1, 3:4, 4:3, 9:16, 16:9, 5:4, 4:5, 21:9, ...)
 *       --size 2K            1K, 2K, 4K (8K on Nano Banana 3)
 *       --ref brand.png      a reference image (repeatable): edit it or keep its look
 *       --transparent        PNG with a real alpha channel (Nano Banana 3 only):
 *                            use it for hero planes (subject, foreground, atmosphere)
 *       --model <id>         default gemini-nano-banana-3, or set NANOBANANA_MODEL
 *
 * Key: GEMINI_API_KEY from the environment, or from the nearest .env / .env.local
 * walking up from the current folder. Never printed.
 *
 * API: POST https://generativelanguage.googleapis.com/v1beta/interactions
 *      (Gemini Interactions API, Api-Revision 2026-05-20). Every image is billed
 *      by Google to the key's project, so say how many you're about to make first.
 */
import fs from "node:fs";
import path from "node:path";

const API = "https://generativelanguage.googleapis.com/v1beta";
const REVISION = "2026-05-20";
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

// ---------------------------------------------------------------- key ----
function loadKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  let dir = process.cwd();
  for (let i = 0; i < 10; i++) {
    for (const name of [".env", ".env.local"]) {
      const p = path.join(dir, name);
      if (!fs.existsSync(p)) continue;
      for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*GEMINI_API_KEY\s*=\s*(.+?)\s*$/);
        if (m) return m[1].replace(/^["']|["']$/g, "");
      }
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  throw new Error("GEMINI_API_KEY not set, and not found in a .env or .env.local walking up from " + process.cwd());
}

// --------------------------------------------------------------- args ----
const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (name) => argv.includes(name);
const opt = (name, fallback) => { const i = argv.indexOf(name); return i > -1 && argv[i + 1] ? argv[i + 1] : fallback; };
const opts = (name) => argv.flatMap((a, i) => (a === name && argv[i + 1] ? [argv[i + 1]] : []));
const MODEL = opt("--model", process.env.NANOBANANA_MODEL || "gemini-nano-banana-3");

function headers(key) {
  return { "Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": REVISION };
}

async function fail(res, what) {
  const body = await res.text().catch(() => "");
  throw new Error(`${what}: HTTP ${res.status} ${body.slice(0, 600)}`);
}

// The image in a response: Interactions API steps first, with fallbacks for
// the convenience field and the generateContent shape.
function findImage(j) {
  for (const step of j.steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const c of step.content ?? []) if (c.type === "image" && c.data) return { data: c.data, mime: c.mime_type };
  }
  if (j.output_image?.data) return { data: j.output_image.data, mime: j.output_image.mime_type };
  for (const cand of j.candidates ?? []) {
    for (const p of cand.content?.parts ?? []) {
      const d = p.inlineData ?? p.inline_data;
      if (d?.data) return { data: d.data, mime: d.mimeType ?? d.mime_type };
    }
  }
  return null;
}

// ------------------------------------------------------------ commands ----
async function probe() {
  const key = loadKey();
  const res = await fetch(`${API}/models/${encodeURIComponent(MODEL)}`, { headers: { "x-goog-api-key": key } });
  if (!res.ok) await fail(res, `model ${MODEL}`);
  const m = await res.json();
  console.log(`ok: key works, model ${m.name ?? MODEL}${m.displayName ? ` (${m.displayName})` : ""}`);
}

async function still() {
  const prompt = argv[1];
  const out = argv[2];
  if (!prompt || !out) throw new Error('usage: still "<prompt>" out.png [--ar 16:9] [--size 2K] [--ref a.png] [--transparent]');
  const transparent = flag("--transparent");
  if (transparent && !/\.png$/i.test(out)) throw new Error("--transparent needs a .png output");

  const input = [{ type: "text", text: prompt }];
  for (const ref of opts("--ref")) {
    const abs = path.resolve(ref);
    if (!fs.existsSync(abs)) throw new Error("reference not found: " + abs);
    const mime = MIME[path.extname(abs).slice(1).toLowerCase()];
    if (!mime) throw new Error("reference must be png, jpg or webp: " + abs);
    input.push({ type: "image", mime_type: mime, data: fs.readFileSync(abs).toString("base64") });
  }
  const outMime = MIME[path.extname(out).slice(1).toLowerCase()] ?? "image/png";
  const response_format = {
    type: "image",
    aspect_ratio: opt("--ar", "16:9"),
    image_size: opt("--size", "2K"),
    mime_type: transparent ? "image/png" : outMime,
    ...(transparent ? { background: "transparent" } : {}),
  };

  const key = loadKey();
  const t0 = Date.now();
  const res = await fetch(`${API}/interactions`, {
    method: "POST", headers: headers(key), body: JSON.stringify({ model: MODEL, input, response_format }),
  });
  if (!res.ok) await fail(res, "generate");
  const img = findImage(await res.json());
  if (!img) throw new Error("no image in the response (the prompt may have been blocked; reword it)");
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(path.resolve(out), Buffer.from(img.data, "base64"));
  console.log(`saved ${out} (${img.mime ?? outMime}, ${response_format.aspect_ratio}, ${response_format.image_size}${transparent ? ", transparent" : ""}) in ${((Date.now() - t0) / 1000).toFixed(1)}s via ${MODEL}`);
}

try {
  if (cmd === "probe") await probe();
  else if (cmd === "still") await still();
  else {
    console.log("usage: node nanobanana.mjs probe | still \"<prompt>\" out.png [--ar 16:9] [--size 2K] [--ref a.png] [--transparent] [--model id]");
    process.exit(cmd ? 1 : 0);
  }
} catch (e) {
  console.error("nanobanana: " + (e instanceof Error ? e.message : String(e)));
  process.exit(1);
}
