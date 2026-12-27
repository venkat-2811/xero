-- Starts the file cleanup every 30 minutes (Vercel's free plan only allows once a day).
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule('xero-tidy', '*/30 * * * *', $$ select net.http_post(url := 'https://xero.fndora.com/api/cron/tidy', timeout_milliseconds := 60000) $$);
