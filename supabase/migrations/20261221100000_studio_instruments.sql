-- Recorded instruments for the Recording Studio's beat maker: short MP3
-- note samples (tonejs-instruments, CC-BY 3.0), one folder per instrument.
-- Public so any browser can play them; there are no insert/update/delete
-- policies, so only the service role (an admin upload) can change them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-instruments', 'studio-instruments', true, 2097152, array['audio/mpeg'])
on conflict (id) do nothing;
