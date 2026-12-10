-- Owner, 10 Dec 2026: follow-up comments must not wait 24 hours. Generate comments 6 times in a row,
-- then a 30-minute pause, then 6 more. Each limit now has its own time window; every other action
-- keeps its 24-hour window and its numbers.

alter table public.usage_limits
  add column if not exists window_minutes int not null default 1440 check (window_minutes between 1 and 10080);

update public.usage_limits set per_day = 6, window_minutes = 30 where operation = 'comments';

-- Same answer as before (used, per_day = how many per window, next_at = when the next one frees up),
-- counted over each action's own window.
create or replace function public.my_allowances()
returns table (operation text, used int, per_day int, next_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with my_plan as (
    select coalesce((select p.plan from public.user_plans p where p.user_id = (select auth.uid())), 'free') as plan
  ), limits as (
    select l.operation, l.per_day, make_interval(mins => l.window_minutes) as win
      from public.usage_limits l join my_plan m on m.plan = l.plan
  ), recent as (
    select a.operation, a.created_at from public.ai_usage a
     where a.user_id = (select auth.uid()) and a.ok and a.created_at > now() - interval '7 days'
  )
  select l.operation,
         (select count(*)::int from recent r where r.operation = l.operation and r.created_at > now() - l.win),
         l.per_day,
         case when (select count(*) from recent r where r.operation = l.operation and r.created_at > now() - l.win) >= l.per_day then
           (select r.created_at + l.win from recent r where r.operation = l.operation and r.created_at > now() - l.win
             order by r.created_at desc offset greatest(l.per_day - 1, 0) limit 1)
         end
    from limits l;
$$;
revoke all on function public.my_allowances() from public, anon;
grant execute on function public.my_allowances() to authenticated;
