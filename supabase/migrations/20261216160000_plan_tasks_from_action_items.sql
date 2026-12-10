-- Action items from a recording (a call or video meeting) can be sent to a
-- plan as tasks. The source item is remembered so the same item never lands
-- on the same plan twice.

alter table public.plan_tasks
  add column if not exists source_action_item_id uuid references public.action_items(id) on delete set null;

create unique index if not exists plan_tasks_source_action_item_key
  on public.plan_tasks (plan_id, source_action_item_id);

grant select (source_action_item_id), insert (source_action_item_id) on public.plan_tasks to authenticated;
