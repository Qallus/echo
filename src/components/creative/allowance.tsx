import { Sparkles } from "lucide-react";
import type { DesignAccess } from "@/lib/creative/limits";

const dollars = (c: number) => `$${(c / 100).toFixed(2)}`;
const many = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// What the person can still make with AI (New Design). Server component.
export function DesignAllowance({ access }: { access: DesignAccess }) {
  const parts: string[] = [];
  if (access.plan === "staff") parts.push("Staff: no picture limit", `Design AI this month ${dollars(access.spentCents)} of ${dollars(access.capCents)}`);
  else if (access.plan === "bolt_on") parts.push(`${many(access.picturesLeft ?? 0, "AI picture")} left this month (of ${access.picturesAllowed})`);
  else parts.push(`Free trial: ${many(access.designsLeft ?? 0, "design")} and ${many(access.picturesLeft ?? 0, "AI picture")} left`);
  return (
    <p className={access.capped ? "flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm" : "flex items-center gap-2 text-sm text-muted-foreground"}>
      <Sparkles className="size-4 shrink-0" />
      {access.capped
        ? (access.plan === "staff" ? `Design reached this month's AI spend cap (${dollars(access.capCents)}). Raise it in Admin → Billing → Design.` : "Design's AI is resting until the 1st of the month. Layouts, sizes and downloads still work.")
        : parts.join(" · ")}
    </p>
  );
}
