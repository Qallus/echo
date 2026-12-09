"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

// The buttons above the printout (hidden when printing). "Save as PDF" is
// the browser's print window with "Save as PDF" as the printer.
export function PrintBar() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const openOnly = params.get("open") === "1";
  const toggle = () => {
    const next = new URLSearchParams(params);
    if (openOnly) next.delete("open"); else next.set("open", "1");
    router.replace(`${path}?${next}`);
  };
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 print:hidden">
      <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/admin/plans" />}><ArrowLeft /> Plans</Button>
      <label className="ml-auto flex items-center gap-2 text-sm">
        <input type="checkbox" checked={openOnly} onChange={toggle} /> Open tasks only
      </label>
      <Button size="sm" onClick={() => window.print()}><Printer /> Print or save as PDF</Button>
    </div>
  );
}
