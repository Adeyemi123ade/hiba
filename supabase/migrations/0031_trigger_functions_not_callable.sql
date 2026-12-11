-- HPD-212 (security audit, 12 Dec 2026): the notification trigger functions only ever run as
-- triggers, but anyone could still call them by name over the API (the database advisor flagged
-- them). Calling them that way fails today, so nothing changes for anyone; this simply closes
-- the door. Triggers do not need EXECUTE to fire, so notifications keep working.
revoke execute on function public.notify_new_drafts() from public, anon, authenticated;
revoke execute on function public.notify_post_outcome() from public, anon, authenticated;
