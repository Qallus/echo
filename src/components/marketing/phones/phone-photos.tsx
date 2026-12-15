import Image from "next/image";
import { cn } from "@/lib/utils";

// Product photos of the Redial phones (docs/Business-Home-Phones), cut out of
// their studio backdrop so they sit on the page in light and dark mode.
// "front" is the straight-on shot; the desk phone also has a three-quarter
// "angle" view.
const PHOTOS = {
  home: {
    front: { src: "/marketing/phones/home-1.webp", width: 890, height: 2042 },
    alt: "Redial cordless home phone in its charging stand, showing an incoming call from an unknown number",
  },
  business: {
    front: { src: "/marketing/phones/business-1.webp", width: 1600, height: 1218 },
    angle: { src: "/marketing/phones/business-2.webp", width: 1600, height: 1179 },
    alt: "Redial desk phone showing a call the assistant is transferring to Sales",
  },
} as const;

export function PhonePhoto({ kind, view = "front", className, priority, sizes }: {
  kind: "home" | "business";
  view?: "front" | "angle";
  className?: string;
  priority?: boolean;
  sizes?: string;
}) {
  const p = PHOTOS[kind];
  const img = view === "angle" && "angle" in p ? p.angle : p.front;
  return (
    <Image
      src={img.src} width={img.width} height={img.height} alt={p.alt} priority={priority}
      sizes={sizes ?? "(min-width: 1024px) 40vw, 90vw"}
      className={cn("h-auto w-full drop-shadow-[0_24px_30px_rgba(0,0,0,0.22)] select-none dark:drop-shadow-[0_24px_30px_rgba(0,0,0,0.6)]", className)}
    />
  );
}

// Full photos of each phone (docs/Business-Home-Phones): on a desk or table
// by day and at night, and in the studio on white and on black. Each comes
// as a light/dark pair, so a scene can follow the site's light or dark mode.
const SCENES = {
  business: {
    size: { width: 1600, height: 1200 },
    env: { light: "/marketing/phones/business-env-day.webp", dark: "/marketing/phones/business-env-night.webp" },
    studio: { light: "/marketing/phones/business-studio-light.webp", dark: "/marketing/phones/business-studio-dark.webp" },
    alt: {
      env: { light: "Redial desk phone on an office desk by a window in daylight, showing a call transferred to Sales", dark: "Redial desk phone on an office desk at night with the city lights behind it" },
      studio: { light: "Redial desk phone on a white studio backdrop", dark: "Redial desk phone on a black studio backdrop" },
    },
  },
  home: {
    size: { width: 1200, height: 1600 },
    env: { light: "/marketing/phones/home-env-day.webp", dark: "/marketing/phones/home-env-night.webp" },
    studio: { light: "/marketing/phones/home-studio-light.webp", dark: "/marketing/phones/home-studio-dark.webp" },
    alt: {
      env: { light: "Redial cordless home phone in its charging stand on a living room table in daylight", dark: "Redial cordless home phone in its charging stand on a wooden desk by lamplight in the evening" },
      studio: { light: "Redial cordless home phone in its charging stand on a white studio backdrop", dark: "Redial cordless home phone in its charging stand on a black studio backdrop" },
    },
  },
} as const;

export type PhoneKind = keyof typeof SCENES;
export type PhoneScene = "env" | "studio";

/** One photo that follows light and dark mode (day or white studio in light mode, night or black studio in dark). */
export function PhoneScenePhoto({ kind, scene, className, imgClassName, priority, sizes }: {
  kind: PhoneKind; scene: PhoneScene; className?: string; imgClassName?: string; priority?: boolean; sizes?: string;
}) {
  const s = SCENES[kind];
  const props = { ...s.size, priority, sizes: sizes ?? "(min-width: 1024px) 50vw, 92vw", className: cn("h-full w-full object-cover", imgClassName) };
  return (
    <div className={cn("overflow-hidden rounded-3xl border bg-muted", className)}>
      <Image src={s[scene].light} alt={s.alt[scene].light} {...props} className={cn(props.className, "dark:hidden")} />
      <Image src={s[scene].dark} alt={s.alt[scene].dark} {...props} className={cn(props.className, "hidden dark:block")} />
    </div>
  );
}

/** All four views of a phone, side by side: day, night, and the two studio shots. */
export function PhoneGallery({ kind, className }: { kind: PhoneKind; className?: string }) {
  const s = SCENES[kind];
  const tall = kind === "home";
  const shots = [
    { src: s.env.light, alt: s.alt.env.light, label: tall ? "In the living room" : "At the office" },
    { src: s.env.dark, alt: s.alt.env.dark, label: tall ? "In the evening" : "After hours" },
    { src: s.studio.light, alt: s.alt.studio.light, label: "Studio, white" },
    { src: s.studio.dark, alt: s.alt.studio.dark, label: "Studio, black" },
  ];
  return (
    <div className={cn("grid gap-3", tall ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-1 sm:grid-cols-2", className)}>
      {shots.map((p) => (
        <figure key={p.src} className="space-y-2">
          <div className={cn("overflow-hidden rounded-2xl border bg-muted", tall ? "aspect-[3/4]" : "aspect-[4/3]")}>
            <Image src={p.src} alt={p.alt} {...s.size} sizes={tall ? "(min-width: 1024px) 270px, 46vw" : "(min-width: 640px) 560px, 92vw"}
              className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]" />
          </div>
          <figcaption className="text-xs text-muted-foreground">{p.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}
