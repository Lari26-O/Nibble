-- Nibble database. Each person's data is encrypted on their device before it is uploaded,
-- so this table only ever holds locked blobs that need the person's password to open.
create table if not exists public.vaults (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enc_salt text not null,          -- salt for the password-derived encryption key
  enc_iter int not null default 310000,
  blob jsonb not null,             -- {v, iv, ct}: AES-GCM encrypted app data
  updated_at timestamptz not null default now()
);
alter table public.vaults enable row level security;
drop policy if exists "own vault" on public.vaults;
create policy "own vault" on public.vaults for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Fair-use counter for the shared free AI (per person, per day)
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  n int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
drop policy if exists "read own usage" on public.ai_usage;
create policy "read own usage" on public.ai_usage for select to authenticated using (user_id = (select auth.uid()));

-- Counts one AI request; returns false once today's limit is reached
create or replace function public.bump_ai_usage(max_per_day int default 150)
returns boolean language plpgsql security definer set search_path = '' as $$
declare cnt int;
begin
  if auth.uid() is null then return false; end if;
  insert into public.ai_usage (user_id, day, n) values (auth.uid(), current_date, 1)
    on conflict (user_id, day) do update set n = public.ai_usage.n + 1
    returning n into cnt;
  return cnt <= max_per_day;
end $$;
revoke all on function public.bump_ai_usage(int) from public, anon;
grant execute on function public.bump_ai_usage(int) to authenticated;

-- "Delete my account" from inside the app (removes the login and, via cascade, all data)
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Table access for signed-in users (row level security above still limits each person to their own rows)
grant select, insert, update, delete on public.vaults to authenticated;
grant select on public.ai_usage to authenticated;
