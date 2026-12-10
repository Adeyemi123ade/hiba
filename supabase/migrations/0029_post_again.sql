-- HPD-209 (owner, 9 Dec 2026): "Post again" for a LinkedIn post that is already published, for when the
-- person deleted it on LinkedIn. prepare_repost() puts the post back to Approved and forgets the old
-- LinkedIn link (owner: replace it); the app then publishes it as usual, so the same text, pictures and
-- attachment go out as a new LinkedIn post. Its approved comments go back to Approved too, so they are
-- posted again under the new post.
-- Only this function may move published -> approved: it sets hiba.reposting for its own transaction.
-- Take it back (owner, 10 Dec 2026): until it is posted again, undo_repost() puts it back to Posted with
-- its old LinkedIn link and its posted comments. The old details are kept in posts.repost_backup.

alter table public.posts add column if not exists repost_backup jsonb;

create or replace function public.posts_check_status_change() returns trigger
language plpgsql set search_path = '' as $$
declare
  allowed boolean;
begin
  if new.status = old.status then
    return new;
  end if;

  -- Restore: the database decides the status, so nobody can "restore" a draft as published.
  if old.status = 'archived' then
    new.status := coalesce(old.archived_from, 'draft');
    new.archived_from := null;
    new.archived_at := null;
    return new;
  end if;

  allowed := case old.status
    when 'draft'        then new.status in ('needs_review', 'approved', 'archived')
    when 'needs_review' then new.status in ('draft', 'approved', 'archived')
    when 'approved'     then new.status in ('draft', 'scheduled', 'published', 'archived')
    when 'scheduled'    then new.status in ('approved', 'published', 'failed', 'archived')
    when 'failed'       then new.status in ('approved', 'scheduled', 'archived')
    when 'published'    then new.status = 'archived'
                          or (new.status = 'approved' and coalesce(current_setting('hiba.reposting', true), '') = 'on')
    else false
  end;
  if not allowed then
    raise exception 'A post cannot move from % to %', old.status, new.status
      using errcode = 'check_violation';
  end if;

  if new.status = 'archived' then
    new.archived_from := case old.status when 'scheduled' then 'approved' else old.status end;
    new.archived_at := now();
    new.scheduled_for := null;
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  -- Posted again: nothing left to take back.
  if new.status = 'published' and coalesce(current_setting('hiba.undoing_repost', true), '') <> 'on' then
    new.repost_backup := null;
  end if;
  if new.status not in ('failed', 'archived') then
    new.failure_reason := null;
  end if;
  return new;
end $$;

create or replace function public.post_comments_check_status() returns trigger
language plpgsql set search_path = '' as $$
declare
  reposting boolean := coalesce(current_setting('hiba.reposting', true), '') = 'on';
  undoing boolean := coalesce(current_setting('hiba.undoing_repost', true), '') = 'on';
begin
  if new.status <> old.status and not (
       (old.status = 'draft' and new.status = 'approved')
    or (old.status = 'approved' and new.status in ('draft', 'publishing'))
    or (old.status = 'publishing' and new.status in ('published', 'failed', 'approved'))
    or (old.status = 'failed' and new.status in ('approved', 'draft'))
    or (reposting and old.status = 'published' and new.status = 'approved')
    or (undoing and new.status = 'published')
  ) then
    raise exception 'A comment cannot move from % to %', old.status, new.status using errcode = 'check_violation';
  end if;
  if old.status in ('publishing', 'published') and new.body <> old.body then
    raise exception 'A posted comment cannot be changed' using errcode = 'check_violation';
  end if;
  if old.status = 'approved' and new.status = 'approved' and new.body <> old.body then
    new.status := 'draft';
  end if;
  if undoing then
    -- Take it back: the comment's old LinkedIn details are restored as given.
    null;
  elsif new.status = 'published' and old.status <> 'published' then
    new.published_at := now();
    new.failure_reason := null;
  elsif reposting then
    -- Posting again: the comment starts fresh under the new LinkedIn post.
    new.external_id := null;
    new.published_at := null;
  else
    new.external_id := old.external_id;
    new.published_at := old.published_at;
  end if;
  if new.status <> 'failed' and new.status <> 'published' then
    new.failure_reason := null;
  end if;
  return new;
end $$;

create or replace function public.prepare_repost(p_post_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  p record;
begin
  select id, user_id, platform, status into p from public.posts where id = p_post_id for update;
  if p.id is null or p.user_id is distinct from (select auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p.platform <> 'linkedin' or p.status <> 'published' then
    raise exception 'Only a published LinkedIn post can be posted again' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.post_comments where post_id = p_post_id and status = 'publishing') then
    raise exception 'Hiba is posting a comment right now' using errcode = 'check_violation';
  end if;

  perform set_config('hiba.reposting', 'on', true);
  perform set_config('hiba.queueing_comments', 'on', true); -- lets due_at be cleared below
  update public.posts
     set status = 'approved', external_id = null, external_url = null, published_at = null, scheduled_for = null,
         repost_backup = jsonb_build_object(
           'external_id', external_id, 'external_url', external_url, 'published_at', published_at,
           'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'external_id', c.external_id, 'published_at', c.published_at))
                                   from public.post_comments c where c.post_id = p_post_id and c.status = 'published'), '[]'::jsonb))
   where id = p_post_id;
  update public.post_comments
     set status = 'approved', due_at = null
   where post_id = p_post_id and included and status in ('published', 'failed', 'approved');
  perform set_config('hiba.reposting', '', true);
  perform set_config('hiba.queueing_comments', '', true);
end $$;

revoke all on function public.prepare_repost(uuid) from public, anon;
grant execute on function public.prepare_repost(uuid) to authenticated;

-- Take it back: the post is Posted again with its old LinkedIn link, as if Post again was never pressed.
create or replace function public.undo_repost(p_post_id uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  p record;
  c jsonb;
begin
  select id, user_id, status, publish_lock, repost_backup into p from public.posts where id = p_post_id for update;
  if p.id is null or p.user_id is distinct from (select auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p.repost_backup is null or p.status not in ('approved', 'scheduled') then
    raise exception 'There is nothing to take back' using errcode = 'check_violation';
  end if;
  if p.publish_lock is not null then
    raise exception 'Hiba is posting this right now' using errcode = 'check_violation';
  end if;

  perform set_config('hiba.undoing_repost', 'on', true);
  perform set_config('hiba.queueing_comments', 'on', true);
  update public.posts
     set status = 'published', scheduled_for = null,
         external_id = p.repost_backup->>'external_id',
         external_url = p.repost_backup->>'external_url',
         published_at = coalesce((p.repost_backup->>'published_at')::timestamptz, now()),
         repost_backup = null
   where id = p_post_id;
  for c in select * from jsonb_array_elements(coalesce(p.repost_backup->'comments', '[]'::jsonb)) loop
    update public.post_comments
       set status = 'published', due_at = null,
           external_id = c->>'external_id',
           published_at = coalesce((c->>'published_at')::timestamptz, now())
     where id = (c->>'id')::uuid and post_id = p_post_id;
  end loop;
  perform set_config('hiba.undoing_repost', '', true);
  perform set_config('hiba.queueing_comments', '', true);
  return p.repost_backup->>'external_url'; -- the old link, for View on LinkedIn
end $$;

revoke all on function public.undo_repost(uuid) from public, anon;
grant execute on function public.undo_repost(uuid) to authenticated;
