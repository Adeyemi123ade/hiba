-- Starts Hiba's daily problem email (HPD-183): once a day the database calls the "daily-report"
-- Edge Function, which emails the admins only when something failed in the last 24 hours.
-- Run ONCE in the Supabase SQL Editor, after migration 0026, after deploying "daily-report", and
-- after publisher_cron.sql (it reuses the publisher's secret from Vault).
--
-- Before running, replace <PROJECT_REF> with your project's ref (Settings > General).
-- 06:00 UTC is 10:00 in Dubai. Running it again replaces the job.

select cron.unschedule('hiba-daily-report') where exists (select 1 from cron.job where jobname = 'hiba-daily-report');

select cron.schedule(
  'hiba-daily-report',
  '0 6 * * *',
  $job$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/daily-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-publisher-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'publisher_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $job$
);

-- To stop it:   select cron.unschedule('hiba-daily-report');
