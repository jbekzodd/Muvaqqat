-- LIVO Play v2: yangiliklar (akademiya va o'yin ilovasida ko'rinadi)
create table if not exists news (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  body        text,
  emoji       text,
  link        text,
  pinned      boolean not null default false,
  created_by  text,
  created_at  timestamptz not null default now()
);
create index if not exists news_created_idx on news (pinned desc, created_at desc);
alter table news enable row level security;

-- Do'st bilan o'yin: 8 xonali lobbi kodi
alter table games add column if not exists code text;
create index if not exists games_code_idx on games (code) where code is not null;

-- O'yinchining 8 xonali LIVO ID raqami (do'st qo'shish uchun)
alter table players add column if not exists livo_id text;
create unique index if not exists players_livo_id_idx on players (livo_id) where livo_id is not null;

-- Do'stlar: a < b, requested_by — kim so'rov yuborgan
create table if not exists friends (
  a            uuid not null references players(id) on delete cascade,
  b            uuid not null references players(id) on delete cascade,
  requested_by uuid not null,
  status       text not null default 'pending',   -- pending / accepted
  created_at   timestamptz not null default now(),
  primary key (a, b)
);
alter table friends enable row level security;

-- Xabarlar: faqat do'stlar orasida
create table if not exists dms (
  id         bigserial primary key,
  from_id    uuid not null references players(id) on delete cascade,
  to_id      uuid not null references players(id) on delete cascade,
  text       text not null,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index if not exists dms_pair_idx on dms (from_id, to_id, created_at desc);
create index if not exists dms_to_idx on dms (to_id, read_at);
alter table dms enable row level security;
