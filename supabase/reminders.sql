-- Reminders that arrive even when Nibble is closed (Web Push), and quick logging from
-- Apple Watch / Siri / Home Screen widgets via Shortcuts.

-- One row per device that turned on notifications. "reminders" holds the reminder list
-- (time, title, weekdays) the app built from the person's schedule.
create table if not exists public.push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  sub jsonb not null,
  tz text not null default 'UTC',
  reminders jsonb not null default '[]',
  sent jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
drop policy if exists "own push subs" on public.push_subs;
create policy "own push subs" on public.push_subs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.push_subs to authenticated;

-- Personal quick-log link: only a hash of the secret is stored
create table if not exists public.quick_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.quick_tokens enable row level security;

create or replace function public.set_quick_token(token_hash text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.quick_tokens (user_id, token_hash) values (auth.uid(), token_hash)
    on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = now();
end $$;
revoke all on function public.set_quick_token(text) from public, anon;
grant execute on function public.set_quick_token(text) to authenticated;

-- Things logged from the watch/Siri/widgets, waiting for the app to add them to the (encrypted) diary
create table if not exists public.inbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.inbox enable row level security;
drop policy if exists "read own inbox" on public.inbox;
create policy "read own inbox" on public.inbox for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "clear own inbox" on public.inbox;
create policy "clear own inbox" on public.inbox for delete to authenticated using (user_id = (select auth.uid()));
grant select, delete on public.inbox to authenticated;

-- The server functions (service role) manage these tables
grant select, insert, update, delete on public.push_subs, public.quick_tokens, public.inbox to service_role;

-- Every 5 minutes: ask the "push" function to send any reminders that are due.
-- (The real secret is set when this is run; it's not stored in this file.)
create extension if not exists pg_net;
create extension if not exists pg_cron;
-- select cron.schedule('nibble-reminders', '*/5 * * * *', $$ select net.http_post(
--   url := 'https://vfkrewcfmoqeegirrsya.supabase.co/functions/v1/push',
--   headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
--   body := '{}'::jsonb) $$);
