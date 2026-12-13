-- HPD-215 (owner, 13 Dec 2026): "Publish automatically" no longer waits for Approve. After the
-- automatic draft is written, the app claims the next free posting slot here. Run in the Supabase
-- SQL Editor after 0032. Safe to run more than once.

-- 1. Claiming a slot safely.
-- The app sends the candidate times in order (the person's preferred days and time, in their time
-- zone). The first one whose day has no other scheduled post is taken, and the post goes from
-- Draft (or Approved) to Scheduled at that time in one step. A lock per person means two posts
-- scheduled at the same moment (two tabs, two devices) can never take the same day.
-- Returns the time taken, or null if no candidate was free (nothing is changed then).
create or replace function public.schedule_post_auto(p_post uuid, p_slots timestamptz[], p_zone text)
returns timestamptz
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  zone text := coalesce(nullif(p_zone, ''), 'UTC');
  current_status text;
  slot timestamptz;
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  -- An unknown time zone counts days in UTC instead of failing.
  begin
    perform now() at time zone zone;
  exception when others then
    zone := 'UTC';
  end;
  perform pg_advisory_xact_lock(hashtextextended('schedule:' || uid::text, 0));

  select status into current_status from public.posts
   where id = p_post and user_id = uid and platform = 'linkedin'
   for update;
  if current_status is null or current_status not in ('draft', 'approved') then
    return null;
  end if;

  foreach slot in array coalesce(p_slots, '{}'::timestamptz[]) loop
    continue when slot < now() + interval '1 minute' or slot > now() + interval '365 days';
    continue when exists (
      select 1 from public.posts o
       where o.user_id = uid and o.id <> p_post
         and o.status in ('scheduled', 'publishing') and o.scheduled_for is not null
         and (o.scheduled_for at time zone zone)::date = (slot at time zone zone)::date
    );
    if current_status = 'draft' then
      update public.posts set status = 'approved' where id = p_post;
    end if;
    update public.posts set status = 'scheduled', scheduled_for = slot where id = p_post;
    return slot;
  end loop;
  return null;
end $$;
revoke all on function public.schedule_post_auto(uuid, timestamptz[], text) from public, anon;
grant execute on function public.schedule_post_auto(uuid, timestamptz[], text) to authenticated;

-- 2. Notifications for automatic mode.
-- A post Hiba schedules by itself is not "ready for review", so that message is skipped there.
-- A post the AI held back (saved as Needs review) gets its own message instead.
create or replace function public.notify_new_drafts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  automatic boolean;
begin
  select coalesce(onboarding ->> 'approval', '') = 'publish-automatically' into automatic
    from public.profiles where id = new.user_id;
  if coalesce(automatic, false) then
    if new.status = 'needs_review' then
      perform public.add_notification(new.user_id, 'review', new.idea_id, new.id,
        'Hiba held a post for you to check before it goes out.', 'held:' || new.id);
    end if;
  elsif new.status in ('draft', 'needs_review') then
    perform public.add_notification(new.user_id, 'review', new.idea_id, null,
      'Your new drafts are ready for review.', 'review:' || new.idea_id);
  end if;
  return null;
end $$;
revoke execute on function public.notify_new_drafts() from public, anon, authenticated;
