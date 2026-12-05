-- An idea can be up to 3000 characters (owner, 5 Dec 2026, HPD-202). It was 2000 (0004).
-- Only raises the upper limit: every idea already saved still fits.
--
-- Run in the Supabase SQL Editor after 0026. Safe to run more than once.

alter table public.ideas drop constraint if exists ideas_body_check;
alter table public.ideas add constraint ideas_body_check check (char_length(body) between 1 and 3000);
