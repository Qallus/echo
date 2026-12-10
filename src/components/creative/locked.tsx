import Link from "next/link";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

// New Design when the free trial is used up and there's no Design bolt-on.
// Their designs stay: they can still edit, resize, mock up and download them.
export function DesignLocked({ canBuy }: { canBuy: boolean }) {
  return (
    <section className="mx-auto max-w-lg space-y-4 rounded-2xl border p-6 text-center">
      <div className="mx-auto grid size-12 place-items-center rounded-full bg-muted"><Lock className="size-5" /></div>
      <h2 className="text-lg font-semibold">You&apos;ve used your free designs</h2>
      <p className="text-sm text-muted-foreground">
        Your designs are still yours: open any of them to change the words, add sizes, make mockups and download.
        {canBuy ? " Add the Design bolt-on to make new ones with AI every month." : " More AI designs are coming soon as an add-on."}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="outline" nativeButton={false} render={<Link href="/design" />}>Open my designs</Button>
        {canBuy && <Button nativeButton={false} render={<Link href="/pricing" />}>Add Design</Button>}
      </div>
    </section>
  );
}
