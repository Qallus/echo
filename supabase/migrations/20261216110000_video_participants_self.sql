-- Video step 2: a member keeps their own participant row current (name they
-- joined with, when they joined and left). Who runs the meeting still comes
-- from video_meetings.host_id and workspace roles, never from this row.
create policy video_participants_update_self on public.video_participants for update to authenticated
  using (user_id = (select auth.uid()) and (select private.video_meeting_member(meeting_id)))
  with check (user_id = (select auth.uid()) and role in ('host', 'member') and (select private.video_meeting_member(meeting_id)));
