// Mockup choices, shared by the Mockups tab and the server that draws them.

export const FRAMES = [
  { id: "phone", label: "Phone story", hint: "A phone showing the story, with the story bar", size: "story" },
  { id: "phones", label: "Three phones", hint: "A campaign: three versions side by side", size: "story" },
  { id: "laptop", label: "Laptop", hint: "The hero size on a laptop", size: "hero" },
  { id: "desktop", label: "Desktop", hint: "The hero size on a monitor", size: "hero" },
  { id: "tablet", label: "Tablet", hint: "The post size on a tablet", size: "post" },
  { id: "tv", label: "TV / signage", hint: "A wall screen in a shop or lobby", size: "hero" },
  { id: "poster", label: "Poster", hint: "A framed flyer on a wall", size: "flyer" },
  { id: "yard", label: "Yard sign", hint: "A 24×18 yard sign on wire stakes", size: "yard", print: true },
  { id: "aframe", label: "A-frame", hint: "A 24×36 sidewalk A-frame", size: "aframe", print: true },
  { id: "banner", label: "Banner", hint: "A 3×6 ft vinyl banner with grommets", size: "banner-3x6", print: true },
  { id: "retract", label: "Retractable stand", hint: "A 33×78 trade-show stand", size: "retract", print: true },
  { id: "cards", label: "Business cards", hint: "A pair of 3.5×2 cards", size: "card", print: true },
  { id: "framed", label: "Framed print", hint: "An 18×24 framed print on a wall", size: "wall-18x24", print: true },
] as const;
export type FrameId = (typeof FRAMES)[number]["id"];

export const BACKGROUNDS = [
  { id: "plum", label: "Plum studio", css: "radial-gradient(circle at 50% 35%, #7b3fc4 0%, #3a1766 45%, #0e0618 100%)" },
  { id: "night", label: "Night", css: "radial-gradient(circle at 50% 30%, #3b4252 0%, #161a22 55%, #050608 100%)" },
  { id: "warm", label: "Warm", css: "radial-gradient(circle at 50% 30%, #fff3d6 0%, #fbbf73 55%, #e2722f 100%)" },
  { id: "light", label: "Light", css: "radial-gradient(circle at 50% 30%, #ffffff 0%, #eceef1 55%, #cfd3d9 100%)" },
  { id: "brand", label: "Brand color", css: "" },
  { id: "clear", label: "Transparent", css: "" },
  { id: "scene", label: "AI scene", css: "" },
] as const;
export type BackgroundId = (typeof BACKGROUNDS)[number]["id"];

export const CANVASES = [
  { id: "wide", label: "Wide 1920×1080", w: 1920, h: 1080 },
  { id: "square", label: "Square 1080×1080", w: 1080, h: 1080 },
  { id: "portrait", label: "Portrait 1080×1350", w: 1080, h: 1350 },
  { id: "story", label: "Story 1080×1920", w: 1080, h: 1920 },
] as const;
export type CanvasId = (typeof CANVASES)[number]["id"];

export type MockupSpec = {
  creativeId: string; frame: FrameId; bg: BackgroundId; canvas: CanvasId;
  /** Storage path of a painted scene when bg is "scene". */
  scene?: string | null;
  /** Story bar on phones (progress, name, reply box). */
  ui?: boolean;
};

export const frameById = (id: string) => FRAMES.find((f) => f.id === id);
export const canvasById = (id: string) => CANVASES.find((c) => c.id === id);
export const backgroundById = (id: string) => BACKGROUNDS.find((b) => b.id === id);

export const SCENE_IDEAS = [
  "A white marble desk by a sunny window, soft shadows, plants blurred in the background",
  "A cozy café table with a latte, warm morning light, shallow depth of field",
  "A modern office lobby with polished concrete and warm wood, evening light",
  "A storefront window on a city street at golden hour, bokeh lights",
  "A green front lawn by a suburban street, soft afternoon sun",
  "A city sidewalk in front of a café, morning light, people blurred",
  "A busy trade show hall with carpet and booth lights, blurred",
];

/** The spec as query parameters for /api/creative/mockup. */
export function mockupQuery(s: MockupSpec, max?: number) {
  const q = new URLSearchParams({ d: s.creativeId, frame: s.frame, bg: s.bg, canvas: s.canvas, ui: s.ui === false ? "0" : "1" });
  if (s.scene) q.set("scene", s.scene);
  if (max) q.set("max", String(max));
  return q.toString();
}
