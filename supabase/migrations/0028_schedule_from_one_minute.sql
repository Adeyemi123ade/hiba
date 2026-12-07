-- HPD-206 (owner, 7 Dec 2026): posts can be scheduled from 1 minute ahead (was 5 in the app, 2 here).
-- The publisher runs every 15 seconds. The app asks for at least 30 seconds once the time is rounded
-- to the minute; 10 seconds here only refuses times that are already gone, with room for a slow connection.
-- Same rules as 0017 otherwise.
create or replace function public.posts_schedule_rules() returns trigger
language plpgsql set search_path = '' as $$
declare
  is_person boolean := coalesce((select auth.role()), '') = 'authenticated';
begin
  if is_person then
    -- Only the publisher sets these.
    new.publish_lock := case when tg_op = 'UPDATE' then old.publish_lock else null end;
    new.publish_attempts := case when tg_op = 'UPDATE' then old.publish_attempts else 0 end;
    -- While Hiba is posting it, the person cannot move or cancel it.
    if tg_op = 'UPDATE' and old.publish_lock is not null and old.status = 'scheduled'
       and (new.status is distinct from old.status or new.scheduled_for is distinct from old.scheduled_for) then
      raise exception 'Hiba is posting this right now' using errcode = 'check_violation';
    end if;
  end if;

  if new.status = 'scheduled' and new.scheduled_for is not null then
    if new.platform <> 'linkedin' then
      raise exception 'Only LinkedIn posts can be scheduled' using errcode = 'check_violation';
    end if;
    if is_person and (tg_op = 'INSERT' or new.scheduled_for is distinct from old.scheduled_for
                      or old.status <> 'scheduled') then
      if new.scheduled_for < now() + interval '10 seconds' then
        raise exception 'Choose a time a few minutes from now' using errcode = 'check_violation';
      end if;
      if new.scheduled_for > now() + interval '365 days' then
        raise exception 'Choose a time within the next year' using errcode = 'check_violation';
      end if;
      -- A new time is a fresh start.
      new.publish_attempts := 0;
    end if;
  end if;

  -- Leaving 'scheduled' releases the claim. Back to approved or draft clears the time.
  if new.status <> 'scheduled' then
    new.publish_lock := null;
    if new.status in ('draft', 'needs_review', 'approved') then
      new.scheduled_for := null;
    end if;
  end if;
  return new;
end $$;
