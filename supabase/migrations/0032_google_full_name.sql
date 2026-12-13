-- HPD-213 (owner, 12 Dec 2026): the name from sign-up is the name across Hiba. Nobody types it again.
-- Google sign-ups only send a full name ("full_name" or "name"), never "given_name", so their first
-- name and surname stayed empty. Now the full name is split: the first word is the first name and the
-- rest is the surname. Email sign-up is unchanged.

-- First word of a full name, and everything after it.
create or replace function public.first_of_full_name(whole_name text) returns text
language sql immutable set search_path = '' as $$
  select public.clean_person_name(split_part(public.clean_person_name(whole_name), ' ', 1))
$$;

create or replace function public.rest_of_full_name(whole_name text) returns text
language sql immutable set search_path = '' as $$
  select public.clean_person_name(nullif(substr(public.clean_person_name(whole_name),
    length(split_part(public.clean_person_name(whole_name), ' ', 1)) + 2), ''))
$$;

revoke execute on function public.first_of_full_name(text) from public, anon, authenticated;
revoke execute on function public.rest_of_full_name(text) from public, anon, authenticated;

-- New account: keep the terms record (0003) and the names (0012), with Google's full name as the fallback.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := new.raw_user_meta_data;
  full_n text := coalesce(meta->>'full_name', meta->>'name');
  first_n text := coalesce(public.clean_person_name(coalesce(meta->>'first_name', meta->>'given_name')), public.first_of_full_name(full_n));
  last_n  text := coalesce(public.clean_person_name(coalesce(meta->>'last_name', meta->>'family_name')), public.rest_of_full_name(full_n));
begin
  insert into public.profiles (id, terms_accepted_at, terms_version, first_name, last_name, preferred_name)
  values (
    new.id,
    case when meta ? 'terms_version' then now() end,
    left(meta->>'terms_version', 20),
    first_n,
    last_n,
    first_n
  )
  on conflict (id) do nothing;
  return new;
end $$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- People who already signed up with Google: fill in what is missing. Never overwrite a name.
update public.profiles p
set first_name = coalesce(p.first_name, public.first_of_full_name(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'))),
    last_name  = coalesce(p.last_name,  public.rest_of_full_name(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name')))
from auth.users u
where u.id = p.id and (p.first_name is null or p.last_name is null);

-- Anyone with no name to be called by yet gets their first name.
update public.profiles set preferred_name = first_name where preferred_name is null and first_name is not null;
