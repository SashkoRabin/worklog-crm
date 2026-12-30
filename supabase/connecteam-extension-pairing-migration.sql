-- One-time pairing codes for the WorkLog Connecteam browser extension.
create table if not exists public.connecteam_session_pairings (
  id text primary key check (id = 'active'),
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.connecteam_session_pairings enable row level security;
revoke all on public.connecteam_session_pairings from anon, authenticated;
