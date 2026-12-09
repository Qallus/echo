import { notFound } from "next/navigation";
import { crmGuard as requireStaff } from "@/lib/crm/scope";
import { crmStaff } from "@/lib/crm/data";
import { formatDay, ownerName } from "@/lib/crm/types";
import { getPlan, listPlans } from "@/lib/plans/data";
import { TASK_STATUSES, type PlanTask } from "@/lib/plans/types";
import { isUuid } from "@/lib/data";
import { PrintBar } from "./print-bar";

export const metadata = { title: "Plans · Print · Redial", robots: { index: false, follow: false } };

// Plans as a printable checklist (Print, or Save as PDF from the print
// window). ?ids=a,b picks plans (default: every active plan); ?open=1 leaves
// out finished tasks. Its own route group under /admin (staff CRM scope)
// without the admin layout, so the page prints clean.
export default async function PrintPlans({ searchParams }: { searchParams: Promise<{ ids?: string; open?: string }> }) {
  await requireStaff("crm.view");
  const sp = await searchParams;
  const openOnly = sp.open === "1";
  const wanted = (sp.ids ?? "").split(",").filter(isUuid);
  const all = await listPlans();
  const ids = wanted.length ? wanted : all.filter((p) => p.status === "active").map((p) => p.id);
  const [plans, staff] = await Promise.all([Promise.all(ids.map((id) => getPlan(id))), crmStaff()]);
  const found = plans.filter((p): p is NonNullable<typeof p> => Boolean(p));
  if (!found.length) notFound();

  const status = (t: PlanTask) => TASK_STATUSES.find((s) => s.id === t.status)?.label ?? t.status;
  const total = found.reduce((n, p) => n + p.tasks.length, 0);
  const done = found.reduce((n, p) => n + p.tasks.filter((t) => t.status === "complete").length, 0);
  const today = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  return (
    <main className="mx-auto max-w-3xl bg-white px-6 py-8 text-[13px] leading-snug text-neutral-900 print:max-w-none print:p-0">
      <PrintBar />
      <header className="mb-6 border-b border-neutral-300 pb-4">
        <p className="text-xs tracking-widest text-neutral-500 uppercase">Redial · Plans</p>
        <h1 className="mt-1 text-2xl font-semibold">{found.length === 1 ? found[0].plan.name : "Launch to-do list"}</h1>
        <p className="mt-1 text-neutral-600">{today} · {done} of {total} tasks done{openOnly ? " · open tasks only" : ""}</p>
      </header>

      {found.map(({ plan, groups, tasks }) => {
        const shown = openOnly ? tasks.filter((t) => t.status !== "complete") : tasks;
        if (!shown.length && openOnly) return null;
        const finished = tasks.filter((t) => t.status === "complete").length;
        const columns = [...groups.map((g) => ({ id: g.id as string | null, name: g.name })), { id: null, name: "Other" }];
        return (
          <section key={plan.id} className="mb-8 break-inside-avoid-page">
            <div className="flex items-baseline justify-between gap-4 border-b border-neutral-200 pb-1">
              <h2 className="text-base font-semibold">{plan.name}</h2>
              <span className="shrink-0 text-xs text-neutral-500">{finished}/{tasks.length} done{plan.due_date ? ` · due ${formatDay(plan.due_date)}` : ""}</span>
            </div>
            {plan.description && <p className="mt-1 text-neutral-600">{plan.description}</p>}
            {columns.map((g) => {
              const list = shown.filter((t) => (t.group_id ?? null) === g.id || (g.id === null && !groups.some((x) => x.id === t.group_id)));
              if (!list.length) return null;
              return (
                <div key={g.id ?? "other"} className="mt-3">
                  {groups.length > 0 && <h3 className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">{g.name}</h3>}
                  <ul className="mt-1 space-y-1.5">
                    {list.map((t) => {
                      const isDone = t.status === "complete";
                      const meta = [
                        !isDone && t.status !== "not_started" && status(t),
                        t.labels.join(", "),
                        ownerName(staff, t.assignee_id),
                        t.due_date && `due ${formatDay(t.due_date)}`,
                      ].filter(Boolean).join(" · ");
                      return (
                        <li key={t.id} className="break-inside-avoid">
                          <div className="flex gap-2">
                            <span className="mt-px font-mono">{isDone ? "☑" : "☐"}</span>
                            <div className="min-w-0">
                              <span className={isDone ? "text-neutral-500 line-through" : "font-medium"}>{t.title}</span>
                              {meta && <span className="ml-2 text-xs text-neutral-500">{meta}</span>}
                              {t.checklist.length > 0 && (
                                <ul className="mt-0.5 space-y-0.5 pl-1">
                                  {t.checklist.map((c) => (
                                    <li key={c.id} className="flex gap-2 text-neutral-700">
                                      <span className="font-mono">{c.done ? "☑" : "☐"}</span>
                                      <span className={c.done ? "text-neutral-500 line-through" : undefined}>{c.title}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        );
      })}
    </main>
  );
}
