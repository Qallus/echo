import { Sparkles } from "lucide-react";
import { ComingNext } from "@/components/creative/coming-next";

export const metadata = { title: "Design · New Design · Redial" };

export default function NewDesign() {
  return <ComingNext icon={Sparkles} title="New Design" points={[
    "Pick what to make and every size it needs, digital and print.",
    "Pick a business from your CRM, or Redial itself.",
    "Add screenshots, PDFs or images for inspiration.",
    "Type or say your idea, or use an Echo recording.",
    "Get three variations to choose from.",
  ]} />;
}
