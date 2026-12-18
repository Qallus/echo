-- The photo of a scanned business card, kept on the contact. Files live in
-- the private contact-cards bucket at <workspace id or "staff">/<contact id>.jpg;
-- the contact's card_image holds that path. Storage access follows the
-- contact's CRM: staff permissions for Redial's CRM, membership for a
-- workspace's CRM (the same rule as private.crm_access).

alter table public.crm_contacts add column card_image text check (char_length(card_image) <= 300);
grant insert (card_image), update (card_image) on public.crm_contacts to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contact-cards', 'contact-cards', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function private.contact_card_access(folder text, permission text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when folder = 'staff' then private.staff_can(permission)
    when folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then private.is_member(folder::uuid)
    else false end;
$$;
revoke execute on function private.contact_card_access(text, text) from public, anon;
grant execute on function private.contact_card_access(text, text) to authenticated;

create policy "contact_cards_select" on storage.objects for select to authenticated
  using (bucket_id = 'contact-cards' and (select private.contact_card_access((storage.foldername(name))[1], 'crm.view')));
create policy "contact_cards_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'contact-cards' and (select private.contact_card_access((storage.foldername(name))[1], 'crm.manage')));
create policy "contact_cards_update" on storage.objects for update to authenticated
  using (bucket_id = 'contact-cards' and (select private.contact_card_access((storage.foldername(name))[1], 'crm.manage')));
create policy "contact_cards_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'contact-cards' and (select private.contact_card_access((storage.foldername(name))[1], 'crm.manage')));
