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
