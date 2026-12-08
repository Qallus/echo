-- File Manager -> Cloud: remember the person's "Redial" folder in Google Drive
-- once it's found or made, instead of searching for it by name each time
-- (Drive's search can lag behind a folder just made, which made a second one).
-- RLS on account_connections (owner only) is unchanged.

alter table public.account_connections add column if not exists root_folder_id text
  check (root_folder_id is null or char_length(root_folder_id) between 1 and 200);
comment on column public.account_connections.root_folder_id is 'google_drive: the Redial folder in the person''s Drive, found or made once.';
