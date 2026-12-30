-- Server-only encrypted Connecteam API session used by staff schedule sync.
create table if not exists public.connecteam_api_sessions (
  id text primary key check (id = 'staff-sync'),
  session_encrypted text not null,
  updated_at timestamptz not null default now()
);

alter table public.connecteam_api_sessions enable row level security;
revoke all on public.connecteam_api_sessions from anon, authenticated;
