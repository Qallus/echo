-- Design (step 9b): open Design to users. Staff keep making Redial's own
-- designs (workspace_id null, files under redial/). Everyone else makes their
-- own in their Personal workspace (workspace_id set, files under
-- ws/<workspace id>/), seen and changed only by that workspace's members.
-- Landing pages (creative_pages) stay Redial's only for now.
-- The app only lets users in once staff switch Design on in Admin -> Billing
-- -> Design; these rules make sure each person sees only their own.

alter table public.creatives drop constraint if exists creatives_workspace_id_check;
alter table public.creative_brand_kits drop constraint if exists creative_brand_kits_workspace_id_check;

-- One house-style kit per workspace (Redial's own has its own index).
create unique index if not exists creative_brand_kits_one_default_ws
  on public.creative_brand_kits (workspace_id)
  where is_default and archived_at is null and workspace_id is not null;

-- Designs and kits in a workspace: its members.
create policy "creatives_ws_select" on public.creatives for select to authenticated
  using (workspace_id is not null and (select private.is_member(workspace_id)));
create policy "creatives_ws_insert" on public.creatives for insert to authenticated
  with check (workspace_id is not null and (select private.has_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])));
create policy "creatives_ws_update" on public.creatives for update to authenticated
  using (workspace_id is not null and (select private.has_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])))
  with check (workspace_id is not null and (select private.has_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])));
create policy "creatives_ws_delete" on public.creatives for delete to authenticated
  using (workspace_id is not null and (select private.has_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])));

create policy "creative_brand_kits_ws_select" on public.creative_brand_kits for select to authenticated
  using (workspace_id is not null and (select private.is_member(workspace_id)));
create policy "creative_brand_kits_ws_insert" on public.creative_brand_kits for insert to authenticated
  with check (workspace_id is not null and (select private.has_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])));
create policy "creative_brand_kits_ws_update" on public.creative_brand_kits for update to authenticated
  using (workspace_id is not null and (select private.has_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])))
  with check (workspace_id is not null and (select private.has_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])));
create policy "creative_brand_kits_ws_delete" on public.creative_brand_kits for delete to authenticated
  using (workspace_id is not null and (select private.has_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])));

-- Versions, files and kit history follow their design or kit. (Reading
-- already follows it: the existing select policies check the parent row.)
create policy "creative_versions_ws_insert" on public.creative_versions for insert to authenticated
  with check (exists (select 1 from public.creatives c where c.id = creative_id and c.workspace_id is not null));
create policy "creative_versions_ws_update" on public.creative_versions for update to authenticated
  using (exists (select 1 from public.creatives c where c.id = creative_id and c.workspace_id is not null))
  with check (exists (select 1 from public.creatives c where c.id = creative_id and c.workspace_id is not null));
create policy "creative_versions_ws_delete" on public.creative_versions for delete to authenticated
  using (exists (select 1 from public.creatives c where c.id = creative_id and c.workspace_id is not null));

create policy "creative_assets_ws_insert" on public.creative_assets for insert to authenticated
  with check (exists (select 1 from public.creatives c where c.id = creative_id and c.workspace_id is not null));
create policy "creative_assets_ws_update" on public.creative_assets for update to authenticated
  using (exists (select 1 from public.creatives c where c.id = creative_id and c.workspace_id is not null))
  with check (exists (select 1 from public.creatives c where c.id = creative_id and c.workspace_id is not null));
create policy "creative_assets_ws_delete" on public.creative_assets for delete to authenticated
  using (exists (select 1 from public.creatives c where c.id = creative_id and c.workspace_id is not null));

create policy "creative_brand_kit_versions_ws_insert" on public.creative_brand_kit_versions for insert to authenticated
  with check (exists (select 1 from public.creative_brand_kits k where k.id = kit_id and k.workspace_id is not null));
create policy "creative_brand_kit_versions_ws_delete" on public.creative_brand_kit_versions for delete to authenticated
  using (exists (select 1 from public.creative_brand_kits k where k.id = kit_id and k.workspace_id is not null));

-- Files under ws/<workspace id>/: that workspace's members.
create or replace function private.design_files_member(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (storage.foldername(path))[1] = 'ws'
    and private.is_active_user()
    and exists (
      select 1 from public.workspace_members m
      where m.workspace_id::text = (storage.foldername(path))[2] and m.user_id = (select auth.uid())
    );
$$;
revoke all on function private.design_files_member(text) from public;
grant execute on function private.design_files_member(text) to authenticated;

create policy "creatives_files_ws_select" on storage.objects for select to authenticated
  using (bucket_id = 'creatives' and (select private.design_files_member(name)));
create policy "creatives_files_ws_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'creatives' and (select private.design_files_member(name)));
create policy "creatives_files_ws_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'creatives' and (select private.design_files_member(name)));

-- Public copies (shared links) of their own designs.
create policy "creative_share_ws_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'creative-share' and (select private.design_files_member(name)));
create policy "creative_share_ws_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'creative-share' and (select private.design_files_member(name)));

notify pgrst, 'reload schema';
