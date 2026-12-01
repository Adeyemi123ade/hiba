-- Admin area, account suspension, error log, publisher heartbeat and audit log (HPD-183, HPD-184).
-- Owner decisions, 2 Dec 2026:
--   * The only admin is techpath411@gmail.com. Admin is set here, in the database, never from the browser.
--   * A suspended person is signed out and sees "This account is paused. Contact support." on the sign-in
--     page. Their scheduled posts and comments stop. Nothing is deleted; reactivating restores everything.
--   * Problems are listed on the admin page and emailed to admins once a day. Users never see them.
-- Nothing here stores post text, tokens or passwords.
-- Run in the Supabase SQL Editor after 0025 (staging first). Safe to run again.

-- ---------- 1. who is an admin ----------
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;
-- No policies: the browser can neither read nor write this table. Only is_admin() looks at it.
revoke all on public.admin_users from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------- 2. suspended accounts ----------
-- A separate table, not a profile column: people can edit their own profile, never this.
create table if not exists public.account_suspensions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  suspended_at timestamptz not null default now(),
  suspended_by uuid references auth.users (id) on delete set null,
  reason text check (char_length(reason) <= 300)
);
alter table public.account_suspensions enable row level security;
revoke all on public.account_suspensions from anon, authenticated;

create or replace function public.is_suspended(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_suspensions where user_id = p_user_id);
$$;
revoke all on function public.is_suspended(uuid) from public, anon, authenticated;
grant execute on function public.is_suspended(uuid) to service_role;

-- The signed-in person may ask about their own account only.
create or replace function public.my_account_paused() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_suspensions where user_id = (select auth.uid()));
$$;
revoke all on function public.my_account_paused() from public, anon;
grant execute on function public.my_account_paused() to authenticated;

-- ---------- 3. audit log ----------
create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event text not null check (event in (
    'user_signed_up', 'linkedin_connected', 'linkedin_disconnected', 'publish_failed',
    'account_suspended', 'account_reactivated', 'admin_added', 'admin_removed')),
  actor_id uuid,            -- who did it (null when the system did)
  subject_user_id uuid,     -- whose account it concerns
  detail jsonb not null default '{}'::jsonb check (pg_column_size(detail) <= 2000)
);
create index if not exists audit_events_created_idx on public.audit_events (created_at desc);
alter table public.audit_events enable row level security;
revoke all on public.audit_events from anon, authenticated;

create or replace function public.log_audit(p_event text, p_actor uuid, p_subject uuid, p_detail jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_events (event, actor_id, subject_user_id, detail)
  values (p_event, p_actor, p_subject, coalesce(p_detail, '{}'::jsonb));
$$;
revoke all on function public.log_audit(text, uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function public.audit_user_signed_up() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_audit('user_signed_up', new.id, new.id,
    jsonb_build_object('provider', coalesce(new.raw_app_meta_data ->> 'provider', 'email')));
  return new;
end $$;
revoke all on function public.audit_user_signed_up() from public, anon, authenticated;
drop trigger if exists audit_user_signed_up on auth.users;
create trigger audit_user_signed_up after insert on auth.users
  for each row execute function public.audit_user_signed_up();

create or replace function public.audit_linkedin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_audit('linkedin_connected', new.user_id, new.user_id);
  elsif tg_op = 'DELETE' then
    perform public.log_audit('linkedin_disconnected', (select auth.uid()), old.user_id);
  end if;
  return null;
end $$;
revoke all on function public.audit_linkedin() from public, anon, authenticated;
drop trigger if exists audit_linkedin on public.linkedin_connections;
create trigger audit_linkedin after insert or delete on public.linkedin_connections
  for each row execute function public.audit_linkedin();

create or replace function public.audit_publish_failed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.outcome in ('failed', 'unconfirmed') then
    perform public.log_audit('publish_failed', null, new.user_id,
      jsonb_build_object('post_id', new.post_id, 'comment_id', new.comment_id, 'outcome', new.outcome,
                         'reason', left(coalesce(new.detail, ''), 300)));
  end if;
  return null;
end $$;
revoke all on function public.audit_publish_failed() from public, anon, authenticated;
drop trigger if exists audit_publish_failed on public.publish_attempts;
create trigger audit_publish_failed after insert or update of outcome on public.publish_attempts
  for each row execute function public.audit_publish_failed();

create or replace function public.audit_admin_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_audit('admin_added', (select auth.uid()), new.user_id);
  else
    perform public.log_audit('admin_removed', (select auth.uid()), old.user_id);
  end if;
  return null;
end $$;
revoke all on function public.audit_admin_change() from public, anon, authenticated;
drop trigger if exists audit_admin_change on public.admin_users;
create trigger audit_admin_change after insert or delete on public.admin_users
  for each row execute function public.audit_admin_change();

-- ---------- 4. error log ----------
create table if not exists public.app_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  source text not null check (source in ('browser', 'function', 'publisher')),
  area text not null check (char_length(area) <= 80),       -- e.g. "linkedin:publish", "page"
  message text not null check (char_length(message) <= 500),
  path text check (char_length(path) <= 200),               -- the app page, never a full address with codes
  user_id uuid
);
create index if not exists app_errors_created_idx on public.app_errors (created_at desc);
alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;

-- The app and the functions report problems here. At most 30 per person (or 300 signed-out) an hour,
-- so a broken page cannot flood the table.
create or replace function public.report_app_error(p_source text, p_area text, p_message text, p_path text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  recent int;
begin
  if p_source not in ('browser', 'function') then return; end if;
  select count(*) into recent from public.app_errors
   where created_at > now() - interval '1 hour'
     and (case when uid is null then user_id is null else user_id = uid end);
  if recent >= (case when uid is null then 300 else 30 end) then return; end if;
  insert into public.app_errors (source, area, message, path, user_id)
  values (p_source, left(coalesce(p_area, 'unknown'), 80), left(coalesce(p_message, ''), 500),
          left(split_part(split_part(coalesce(p_path, ''), '?', 1), '#', 1), 200), uid);
end $$;
revoke all on function public.report_app_error(text, text, text, text) from public;
grant execute on function public.report_app_error(text, text, text, text) to anon, authenticated, service_role;

-- ---------- 5. publisher heartbeat ----------
create table if not exists public.system_heartbeats (
  name text primary key check (char_length(name) <= 40),
  last_run_at timestamptz not null,
  detail jsonb not null default '{}'::jsonb check (pg_column_size(detail) <= 1000)
);
alter table public.system_heartbeats enable row level security;
revoke all on public.system_heartbeats from anon, authenticated;

create or replace function public.record_heartbeat(p_name text, p_detail jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.system_heartbeats (name, last_run_at, detail) values (p_name, now(), coalesce(p_detail, '{}'::jsonb))
  on conflict (name) do update set last_run_at = excluded.last_run_at, detail = excluded.detail;
$$;
revoke all on function public.record_heartbeat(text, jsonb) from public, anon, authenticated;
grant execute on function public.record_heartbeat(text, jsonb) to service_role;

-- ---------- 6. suspended people's posts and comments wait ----------
create or replace function public.claim_due_posts(max_posts int default 5)
returns setof public.posts
language sql security definer set search_path = '' as $$
  update public.posts p
     set publish_lock = now(), publish_attempts = p.publish_attempts + 1
   where p.id in (
     select id from public.posts
      where status = 'scheduled' and scheduled_for is not null and scheduled_for <= now() and publish_lock is null
        and not exists (select 1 from public.account_suspensions s where s.user_id = posts.user_id)
      order by scheduled_for
      limit greatest(1, least(max_posts, 60))
      for update skip locked)
  returning p.*;
$$;

create or replace function public.claim_due_comments(max_comments int default 10)
returns setof public.post_comments
language sql security definer set search_path = '' as $$
  update public.post_comments c
     set status = 'publishing'
   where c.id in (
     select c1.id from public.post_comments c1
      where c1.status = 'approved' and c1.included and c1.due_at is not null and c1.due_at <= now()
        and not exists (select 1 from public.account_suspensions s where s.user_id = c1.user_id)
        and not exists (
          select 1 from public.post_comments c2
           where c2.post_id = c1.post_id and c2.id <> c1.id and c2.included
             and (c2.status = 'publishing' or (c2.status = 'approved' and c2.position < c1.position)))
      order by c1.due_at
      limit greatest(1, least(max_comments, 120))
      for update skip locked)
  returning c.*;
$$;
revoke all on function public.claim_due_posts(int) from public, anon, authenticated;
revoke all on function public.claim_due_comments(int) from public, anon, authenticated;
grant execute on function public.claim_due_posts(int) to service_role;
grant execute on function public.claim_due_comments(int) to service_role;

-- ---------- 7. what the admin page reads ----------
-- "Active" means: in the last 7 days the person captured an idea, used the AI, or had a post published.
-- Signing in alone does not count.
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
      'ai_failures_24h', (select count(*) from public.ai_usage where not ok and created_at > now() - interval '24 hours'),
      'publish_failures_24h', (select count(*) from public.publish_attempts
                                where outcome in ('failed', 'unconfirmed') and started_at > now() - interval '24 hours'))
  ) into result;
  return result;
end $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- The user list: account facts and counts only. No post text, no tokens.
create or replace function public.admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (
  id uuid, email text, name text, created_at timestamptz, verified boolean, last_sign_in_at timestamptz,
  last_activity_at timestamptz, onboarded boolean, plan text, linkedin text, posts int, published int,
  suspended boolean, is_admin boolean, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  with matches as (
    select u.* from auth.users u
     left join public.profiles pr on pr.id = u.id
     where p_search is null or btrim(p_search) = ''
        or u.email ilike '%' || btrim(p_search) || '%'
        or coalesce(pr.preferred_name, '') ilike '%' || btrim(p_search) || '%'
        or btrim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')) ilike '%' || btrim(p_search) || '%'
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
         count(*) over ()
    from matches u
    left join public.profiles pr on pr.id = u.id
    left join public.linkedin_connections lc on lc.user_id = u.id
   order by u.created_at desc
   limit greatest(1, least(p_limit, 200)) offset greatest(0, p_offset);
end $$;
revoke all on function public.admin_list_users(text, int, int) from public, anon;
grant execute on function public.admin_list_users(text, int, int) to authenticated;

create or replace function public.admin_recent_errors(p_limit int default 50)
returns setof public.app_errors
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query select * from public.app_errors order by created_at desc limit greatest(1, least(p_limit, 200));
end $$;
revoke all on function public.admin_recent_errors(int) from public, anon;
grant execute on function public.admin_recent_errors(int) to authenticated;

create or replace function public.admin_audit_log(p_limit int default 50)
returns table (id bigint, created_at timestamptz, event text, actor_email text, subject_email text, detail jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  select e.id, e.created_at, e.event, a.email::text, s.email::text, e.detail
    from public.audit_events e
    left join auth.users a on a.id = e.actor_id
    left join auth.users s on s.id = e.subject_user_id
   order by e.created_at desc limit greatest(1, least(p_limit, 200));
end $$;
revoke all on function public.admin_audit_log(int) from public, anon;
grant execute on function public.admin_audit_log(int) to authenticated;

-- Suspend or reactivate. The "admin" Edge Function calls this as the admin, and also stops or allows
-- sign-in. An admin cannot suspend themselves or another admin.
create or replace function public.admin_set_suspended(p_user_id uuid, p_suspend boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_user_id = me or exists (select 1 from public.admin_users where user_id = p_user_id) then
    raise exception 'admins cannot be suspended' using errcode = '42501';
  end if;
  if p_suspend then
    insert into public.account_suspensions (user_id, suspended_by, reason)
    values (p_user_id, me, left(p_reason, 300)) on conflict (user_id) do nothing;
    if found then perform public.log_audit('account_suspended', me, p_user_id, jsonb_build_object('reason', left(coalesce(p_reason, ''), 300))); end if;
  else
    delete from public.account_suspensions where user_id = p_user_id;
    if found then perform public.log_audit('account_reactivated', me, p_user_id); end if;
  end if;
end $$;
revoke all on function public.admin_set_suspended(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_suspended(uuid, boolean, text) to authenticated;

-- What the daily email needs (service role only).
create or replace function public.daily_problem_summary() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'errors', (select count(*) from public.app_errors where created_at > now() - interval '24 hours'),
    'top_errors', coalesce((select jsonb_agg(x) from (
        select area, left(message, 160) as message, count(*) as n from public.app_errors
         where created_at > now() - interval '24 hours' group by 1, 2 order by 3 desc limit 5) x), '[]'::jsonb),
    'publish_failures', (select count(*) from public.publish_attempts
                          where outcome in ('failed', 'unconfirmed') and started_at > now() - interval '24 hours'),
    'ai_failures', (select count(*) from public.ai_usage where not ok and created_at > now() - interval '24 hours'),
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

-- ---------- 8. the first admin ----------
-- Adds the owner's chosen admin if that account exists. If it does not exist yet, sign up with that
-- address and run this line again.
insert into public.admin_users (user_id)
select id from auth.users where lower(email) = 'techpath411@gmail.com'
on conflict (user_id) do nothing;
