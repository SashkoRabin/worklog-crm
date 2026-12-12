create table if not exists public.hourly_rate_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  hourly_rate numeric not null check (hourly_rate >= 0),
  effective_from date not null,
  created_at timestamptz not null default now(),
  unique (user_id, effective_from)
);

create index if not exists hourly_rate_history_user_effective_idx
  on public.hourly_rate_history (user_id, effective_from desc);

alter table public.hourly_rate_history enable row level security;

drop policy if exists "Own hourly rate history" on public.hourly_rate_history;
create policy "Own hourly rate history"
  on public.hourly_rate_history
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
