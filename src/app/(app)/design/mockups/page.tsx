import { MonitorSmartphone } from "lucide-react";
import { ComingNext } from "@/components/creative/coming-next";

export const metadata = { title: "Design · Mockups · Redial" };

export default function Mockups() {
  return <ComingNext icon={MonitorSmartphone} title="Mockups" points={[
    "Show any design on phones, tablets, laptops and screens.",
    "Studio backgrounds, or photo-real scenes.",
    "Print in place: yard signs, banners, A-frames, business cards.",
  ]} />;
}
