-- LIVO Chess Play: promo kodlar (Pro yoki tanga beradi)
create table if not exists public.promo_codes (
  code text primary key,
  kind text not null check (kind in ('pro', 'coins')),
  amount integer not null check (amount > 0),
  max_uses integer not null check (max_uses > 0),
  used integer not null default 0,
  channel text,
  disabled boolean not null default false,
  created_by bigint,
  created_at timestamptz not null default now()
);
create table if not exists public.promo_redemptions (
  code text not null references public.promo_codes(code) on delete cascade,
  player_id uuid not null,
  at timestamptz not null default now(),
  primary key (code, player_id)
);
alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
