import { redirect } from "next/navigation";

// Outbound moved to Communications -> AI Voice Agents.
export default function Outbound() {
  redirect("/admin/communications?tab=agents");
}
