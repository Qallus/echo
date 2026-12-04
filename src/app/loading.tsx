import { BootLoader } from "@/components/shell/boot-loader";

// Shown while a section of the site opens, e.g. the app after tapping its
// icon, while the dashboard loads your workspaces and recordings.
export default function Loading() {
  return <BootLoader />;
}
