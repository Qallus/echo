import { Palette } from "lucide-react";
import { ComingNext } from "@/components/creative/coming-next";

export const metadata = { title: "Design · Brand Kits · Redial" };

export default function BrandKits() {
  return <ComingNext icon={Palette} title="Brand Kits" points={[
    "Each business's logo, colors, fonts and voice, filled in from their website.",
    "Import design tokens or a brand guide for exact results.",
    "Reused every time you design for that business.",
  ]} />;
}
