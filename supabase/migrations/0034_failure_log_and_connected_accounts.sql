-- Failure log, connected accounts and clearer AI records (HPD-219, owner 19 Dec 2026).
--
-- What was wrong: the admin page counted "AI failures" without saying what failed. The two
-- recorded on 18 and 19 Dec were the AI asking the person a clarifying question (a working
-- feature), saved as "status 422". Failures before the AI was called were not recorded at all,
-- and "Publish now" failures were not tied to a person or post.
--
-- Owner decisions, 19 Dec 2026:
--   * A clarifying question is recorded as 'clarification': not a failure, not in the failure
--     count or the daily email, and (as before) not counted toward the daily limits.
--   * People see which account they connected; admins see every user's connected accounts.
--     No LinkedIn email is requested: Settings shows the Hiba sign-in email, labelled as such.
--   * Tokens are never returned by any function here.
-- Run in the Supabase SQL Editor after 0033 (staging first). Safe to run again.

-- ---------- 1. AI records say what happened ----------
alter table public.ai_usage add column if not exists status text;
alter table public.ai_usage drop constraint if exists ai_usage_status_check;
alter table public.ai_usage add constraint ai_usage_status_check
  check (status in ('succeeded', 'failed', 'clarification'));
-- The short code the server answered with (ai_failed, ai_busy, not_configured, server_error ...).
alter table public.ai_usage add column if not exists error_code text check (char_length(error_code) <= 60);
-- Which platform(s) the request was for, e.g. 'linkedin' or 'linkedin,x'. Empty for voice.
alter table public.ai_usage add column if not exists platform text check (char_length(platform) <= 60);

-- A server that has not been updated yet still writes sensible rows.
create or replace function public.ai_usage_default_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.status := coalesce(new.status, case when new.ok then 'succeeded' else 'failed' end);
  -- Only a successful request may say it succeeded (the daily limits count ok rows).
  if new.status = 'succeeded' and not new.ok then new.status := 'failed'; end if;
  if new.ok then new.status := 'succeeded'; end if;
  return new;
end $$;
revoke all on function public.ai_usage_default_status() from public, anon, authenticated;
drop trigger if exists ai_usage_default_status on public.ai_usage;
create trigger ai_usage_default_status before insert on public.ai_usage
  for each row execute function public.ai_usage_default_status();

-- Earlier rows. A draft that answered 422 was always a clarifying question (the only 422 the
-- draft function sends).
update public.ai_usage
   set status = 'clarification', error_code = 'needs_clarification',
       error = 'The idea was unclear, so the AI asked the person a question instead of writing.'
 where status is null and not ok and operation = 'draft' and error = 'status 422';
update public.ai_usage set status = case when ok then 'succeeded' else 'failed' end where status is null;
update public.ai_usage set platform = 'linkedin'
 where platform is null and operation in ('comments', 'comment_rewrite');
create index if not exists ai_usage_problems_idx on public.ai_usage (created_at desc) where not ok;

-- ---------- 2. connections remember when they last worked, and their last refusal ----------
alter table public.linkedin_connections add column if not exists last_verified_at timestamptz;
alter table public.linkedin_connections add column if not exists last_error text check (char_length(last_error) <= 300);
alter table public.linkedin_connections add column if not exists last_error_at timestamptz;
update public.linkedin_connections lc
   set last_verified_at = greatest(lc.connected_at, (select max(p.published_at) from public.posts p
                                                      where p.user_id = lc.user_id and p.platform = 'linkedin'))
 where lc.last_verified_at is null;

-- ---------- 3. every publishing failure is recorded, also "Publish now" ----------
alter table public.publish_attempts add column if not exists via text not null default 'schedule';
alter table public.publish_attempts drop constraint if exists publish_attempts_via_check;
alter table public.publish_attempts add constraint publish_attempts_via_check check (via in ('schedule', 'manual'));
alter table public.publish_attempts add column if not exists error_code text check (char_length(error_code) <= 60);
create index if not exists publish_attempts_problems_idx on public.publish_attempts (started_at desc)
  where outcome in ('retry', 'failed', 'unconfirmed');

-- The linkedin function calls this as the person when "Publish now" (or posting a comment) fails.
-- Only for their own post; at most 60 an hour so it cannot flood the log.
create or replace function public.record_publish_failure(
  p_post_id uuid, p_comment_id uuid, p_outcome text, p_error_code text, p_detail text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null or p_outcome not in ('failed', 'unconfirmed') then return; end if;
  if not exists (select 1 from public.posts where id = p_post_id and user_id = uid) then return; end if;
  if p_comment_id is not null and not exists (
    select 1 from public.post_comments where id = p_comment_id and post_id = p_post_id) then return; end if;
  if (select count(*) from public.publish_attempts
       where user_id = uid and started_at > now() - interval '1 hour') >= 60 then return; end if;
  insert into public.publish_attempts (user_id, post_id, comment_id, outcome, finished_at, detail, via, error_code)
  values (uid, p_post_id, p_comment_id, p_outcome, now(), left(p_detail, 500), 'manual', left(p_error_code, 60));
end $$;
revoke all on function public.record_publish_failure(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.record_publish_failure(uuid, uuid, text, text, text) to authenticated;

-- ---------- 4. connected accounts, for any platform ----------
-- One list for every platform. Today only LinkedIn can be connected; a new platform adds a
-- "union all" branch here, and Settings and the admin page show it without other changes.
-- p_admin adds what only admins see (the last refusal). Tokens are never included.
create or replace function public.connected_accounts_of(p_user uuid, p_admin boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(a order by a ->> 'platform', a ->> 'connected_at'), '[]'::jsonb) from (
    select jsonb_build_object(
      'platform', 'linkedin',
      'account_id', lc.member_id,
      'display_name', lc.name,
      'username', null,             -- LinkedIn's sign-in does not provide a handle
      'email', null,                -- not requested from LinkedIn (owner, 19 Dec 2026)
      'picture', lc.picture,
      'status', case when lc.expires_at <= now() then 'expired' else 'connected' end,
      'connected_at', lc.connected_at,
      'expires_at', lc.expires_at,
      'last_verified_at', lc.last_verified_at)
      || case when p_admin then jsonb_build_object('last_error', lc.last_error, 'last_error_at', lc.last_error_at)
              else '{}'::jsonb end as a
      from public.linkedin_connections lc where lc.user_id = p_user
  ) x;
$$;
revoke all on function public.connected_accounts_of(uuid, boolean) from public, anon, authenticated;

create or replace function public.my_connected_accounts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.connected_accounts_of((select auth.uid()), false);
$$;
revoke all on function public.my_connected_accounts() from public, anon;
grant execute on function public.my_connected_accounts() to authenticated;

-- ---------- 5. the admin user list shows each person's connected accounts ----------
drop function if exists public.admin_list_users(text, int, int);
create function public.admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (
  id uuid, email text, name text, created_at timestamptz, verified boolean, last_sign_in_at timestamptz,
  last_activity_at timestamptz, onboarded boolean, plan text, linkedin text, posts int, published int,
  suspended boolean, is_admin boolean, accounts jsonb, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  with matches as (
    select u.* from auth.users u
     left join public.profiles pr on pr.id = u.id
     where p_search is null or btrim(p_search) = ''
        or u.email ilike '%' || btrim(p_search) || '%'
        or u.id::text = btrim(p_search)
        or coalesce(pr.preferred_name, '') ilike '%' || btrim(p_search) || '%'
        or btrim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')) ilike '%' || btrim(p_search) || '%'
        -- also find people by the name of the account they connected
        or exists (select 1 from public.linkedin_connections c where c.user_id = u.id
                    and (coalesce(c.name, '') ilike '%' || btrim(p_search) || '%' or c.member_id = btrim(p_search)))
  )
  select u.id, u.email::text,
         nullif(btrim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')), '')::text,
         u.created_at, u.email_confirmed_at is not null, u.last_sign_in_at,
         greatest(
           (select max(i.created_at) from public.ideas i where i.user_id = u.id),
           (select max(a.created_at) from public.ai_usage a where a.user_id = u.id),
           (select max(p.updated_at) from public.posts p where p.user_id = u.id)),
         coalesce(pr.onboarding_completed, false),
         coalesce((select up.plan from public.user_plans up where up.user_id = u.id), 'free'),
         case when lc.user_id is null then 'none' when lc.expires_at <= now() then 'expired' else 'connected' end,
         (select count(*)::int from public.posts p where p.user_id = u.id),
         (select count(*)::int from public.posts p where p.user_id = u.id and p.status = 'published'),
         exists (select 1 from public.account_suspensions s where s.user_id = u.id),
         exists (select 1 from public.admin_users a where a.user_id = u.id),
         public.connected_accounts_of(u.id, true),
         count(*) over ()
    from matches u
    left join public.profiles pr on pr.id = u.id
    left join public.linkedin_connections lc on lc.user_id = u.id
   order by u.created_at desc
   limit greatest(1, least(p_limit, 200)) offset greatest(0, p_offset);
end $$;
revoke all on function public.admin_list_users(text, int, int) from public, anon;
grant execute on function public.admin_list_users(text, int, int) to authenticated;

-- ---------- 6. the failure log ----------
-- AI requests that did not succeed, and publishing attempts that did not go out, in one list.
-- p_status: 'failures' (default: real failures only), 'clarification', 'retry' or 'all'.
-- Never returns post text, idea text or tokens: only what failed, for whom, and why.
create or replace function public.admin_failures(
  p_search text default null, p_platform text default null, p_operation text default null,
  p_status text default 'failures', p_from timestamptz default null, p_to timestamptz default null,
  p_limit int default 50, p_offset int default 0)
returns table (
  ref text, kind text, created_at timestamptz, user_id uuid, email text, user_name text,
  operation text, via text, platform text, account_name text, account_id text, status text,
  error_code text, message text, attempts int, later_status text, later_at timestamptz,
  model text, idea_id uuid, post_id uuid, comment_id uuid, total bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  wanted text := coalesce(nullif(btrim(p_status), ''), 'failures');
  q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  with ai as (
    select 'ai-' || a.id as ref, 'ai'::text as kind, a.created_at, a.user_id, a.operation, null::text as via,
           a.platform, a.status, a.error_code, a.error as message, a.calls as attempts,
           nxt.status as later_status, nxt.created_at as later_at, a.model, a.idea_id, a.post_id, null::uuid as comment_id
      from public.ai_usage a
      -- What happened when the same thing was asked again within a day.
      left join lateral (
        select b.status, b.created_at from public.ai_usage b
         where b.user_id = a.user_id and b.operation = a.operation
           and b.idea_id is not distinct from a.idea_id and b.created_at > a.created_at
           and b.created_at < a.created_at + interval '24 hours'
         order by b.created_at limit 1) nxt on true
     where not a.ok
  ),
  pub as (
    select 'publish-' || p.id as ref, 'publish'::text, coalesce(p.finished_at, p.started_at), p.user_id,
           case when p.comment_id is null then 'publish_post' else 'publish_comment' end, p.via,
           coalesce(po.platform, 'linkedin'), p.outcome, p.error_code, p.detail,
           (select count(*)::int from public.publish_attempts p2
             where p2.post_id = p.post_id and p2.comment_id is not distinct from p.comment_id
               and p2.started_at <= p.started_at),
           nxt.outcome, nxt.started_at, null::text, po.idea_id, p.post_id, p.comment_id
      from public.publish_attempts p
      left join public.posts po on po.id = p.post_id
      left join lateral (
        select p3.outcome, p3.started_at from public.publish_attempts p3
         where p3.post_id = p.post_id and p3.comment_id is not distinct from p.comment_id
           and p3.started_at > p.started_at
         order by p3.started_at desc limit 1) nxt on true
     where p.outcome in ('retry', 'failed', 'unconfirmed')
  ),
  everything as (select * from ai union all select * from pub)
  select e.ref, e.kind, e.created_at, e.user_id, u.email::text,
         nullif(btrim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')), '')::text,
         e.operation, e.via, e.platform,
         case when e.platform like '%linkedin%' then lc.name end,
         case when e.platform like '%linkedin%' then lc.member_id end,
         e.status, e.error_code, e.message, e.attempts, e.later_status, e.later_at, e.model,
         e.idea_id, e.post_id, e.comment_id, count(*) over ()
    from everything e
    left join auth.users u on u.id = e.user_id
    left join public.profiles pr on pr.id = e.user_id
    left join public.linkedin_connections lc on lc.user_id = e.user_id
   where (wanted = 'all'
          or (wanted = 'failures' and e.status in ('failed', 'unconfirmed'))
          or e.status = wanted)
     and (q is null or u.email ilike '%' || q || '%' or e.user_id::text = q
          or btrim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')) ilike '%' || q || '%')
     and (nullif(p_platform, '') is null or e.platform like '%' || p_platform || '%')
     and (nullif(p_operation, '') is null or e.operation = p_operation)
     and (p_from is null or e.created_at >= p_from)
     and (p_to is null or e.created_at < p_to)
   order by e.created_at desc
   limit greatest(1, least(p_limit, 200)) offset greatest(0, p_offset);
end $$;
revoke all on function public.admin_failures(text, text, text, text, timestamptz, timestamptz, int, int) from public, anon;
grant execute on function public.admin_failures(text, text, text, text, timestamptz, timestamptz, int, int) to authenticated;

-- Recurring problems: the same reason, grouped, so a pattern stands out.
create or replace function public.admin_failure_patterns(p_days int default 30)
returns table (kind text, operation text, status text, error_code text, reason text,
               occurrences bigint, people bigint, first_at timestamptz, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  with rows as (
    select 'ai'::text as kind, a.operation, a.status, a.error_code,
           left(coalesce(a.error, a.error_code, 'No reason recorded'), 160) as reason, a.user_id, a.created_at
      from public.ai_usage a where not a.ok and a.created_at > since
    union all
    select 'publish', case when p.comment_id is null then 'publish_post' else 'publish_comment' end, p.outcome, p.error_code,
           -- "Trying again in 5 minutes." and "Hiba tried 3 times." differ per row; the reason does not.
           left(btrim(regexp_replace(coalesce(p.detail, p.error_code, 'No reason recorded'),
                '\s*(Trying again in \d+ minutes\.|Hiba tried \d+ times\.)', '', 'g')), 160),
           p.user_id, coalesce(p.finished_at, p.started_at)
      from public.publish_attempts p
     where p.outcome in ('retry', 'failed', 'unconfirmed') and p.started_at > since
  )
  select r.kind, r.operation, r.status, r.error_code, r.reason, count(*), count(distinct r.user_id),
         min(r.created_at), max(r.created_at)
    from rows r group by 1, 2, 3, 4, 5
   order by count(*) desc, max(r.created_at) desc
   limit 20;
end $$;
revoke all on function public.admin_failure_patterns(int) from public, anon;
grant execute on function public.admin_failure_patterns(int) to authenticated;

-- ---------- 7. counts leave clarifying questions out ----------
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  with active as (
    select user_id from public.ideas where created_at > now() - interval '7 days'
    union select user_id from public.ai_usage where created_at > now() - interval '7 days'
    union select user_id from public.posts where published_at > now() - interval '7 days'
  ),
  attempts as (
    select outcome from public.publish_attempts where started_at > now() - interval '30 days' and outcome is not null
  )
  select jsonb_build_object(
    'users', jsonb_build_object(
      'total', (select count(*) from auth.users),
      'verified', (select count(*) from auth.users where email_confirmed_at is not null),
      'active_7d', (select count(distinct user_id) from active),
      'new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
      'suspended', (select count(*) from public.account_suspensions),
      'signups_by_day', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'count', n) order by d)
        from (select created_at::date d, count(*) n from auth.users
               where created_at > now() - interval '30 days' group by 1) x), '[]'::jsonb)),
    'content', jsonb_build_object(
      'ideas', (select count(*) from public.ideas),
      'by_status', coalesce((select jsonb_object_agg(status, n) from
        (select status, count(*) n from public.posts group by status) x), '{}'::jsonb)),
    'linkedin', jsonb_build_object(
      'connected', (select count(*) from public.linkedin_connections where expires_at > now()),
      'expired', (select count(*) from public.linkedin_connections where expires_at <= now()),
      'expiring_7d', (select count(*) from public.linkedin_connections
                       where expires_at > now() and expires_at <= now() + interval '7 days'),
      'attempts_30d', (select count(*) from attempts),
      'published_30d', (select count(*) from attempts where outcome = 'published'),
      'failed_30d', (select count(*) from attempts where outcome in ('failed', 'unconfirmed')),
      'retried_30d', (select count(*) from attempts where outcome = 'retry')),
    'health', jsonb_build_object(
      'publisher_last_run', (select last_run_at from public.system_heartbeats where name = 'publisher'),
      'overdue_posts', (select count(*) from public.posts p where p.status = 'scheduled'
                         and p.scheduled_for < now() - interval '10 minutes'
                         and not exists (select 1 from public.account_suspensions s where s.user_id = p.user_id)),
      'errors_24h', (select count(*) from public.app_errors where created_at > now() - interval '24 hours'),
      'ai_failures_24h', (select count(*) from public.ai_usage
                           where not ok and status = 'failed' and created_at > now() - interval '24 hours'),
      'ai_failures_30d', (select count(*) from public.ai_usage
                           where not ok and status = 'failed' and created_at > now() - interval '30 days'),
      'ai_clarifications_24h', (select count(*) from public.ai_usage
                                 where status = 'clarification' and created_at > now() - interval '24 hours'),
      'publish_failures_24h', (select count(*) from public.publish_attempts
                                where outcome in ('failed', 'unconfirmed') and started_at > now() - interval '24 hours'))
  ) into result;
  return result;
end $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

create or replace function public.daily_problem_summary() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'errors', (select count(*) from public.app_errors where created_at > now() - interval '24 hours'),
    'top_errors', coalesce((select jsonb_agg(x) from (
        select area, left(message, 160) as message, count(*) as n from public.app_errors
         where created_at > now() - interval '24 hours' group by 1, 2 order by 3 desc limit 5) x), '[]'::jsonb),
    'publish_failures', (select count(*) from public.publish_attempts
                          where outcome in ('failed', 'unconfirmed') and started_at > now() - interval '24 hours'),
    'ai_failures', (select count(*) from public.ai_usage
                     where not ok and status = 'failed' and created_at > now() - interval '24 hours'),
    'publisher_last_run', (select last_run_at from public.system_heartbeats where name = 'publisher'),
    'overdue_posts', (select count(*) from public.posts p where p.status = 'scheduled'
                       and p.scheduled_for < now() - interval '10 minutes'
                       and not exists (select 1 from public.account_suspensions s where s.user_id = p.user_id)),
    'expired_linkedin', (select count(*) from public.linkedin_connections where expires_at <= now()),
    'new_users', (select count(*) from auth.users where created_at > now() - interval '24 hours'),
    'admin_emails', coalesce((select jsonb_agg(u.email) from public.admin_users a join auth.users u on u.id = a.user_id), '[]'::jsonb)
  );
$$;
revoke all on function public.daily_problem_summary() from public, anon, authenticated;
grant execute on function public.daily_problem_summary() to service_role;
