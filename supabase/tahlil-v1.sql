-- LIVO Chess Play: o'yin tahlili va g'irrom nazorati (v1)
-- QO'LLANMAGAN. Faqat ustozning "ha"sidan keyin Supabase SQL Editor'da ishga tushiriladi.
-- Qo'llanmaguncha server xotira + JSON fayl bilan ishlaydi (qayta deployda tarix o'chadi).
-- Qayta ishga tushirish xavfsiz (IF NOT EXISTS). Eski jadvallarga tegmaydi.

-- Har bir partiyaning to'liq tahlili (yurishlar, baholar, sinflar, vaqt)
create table if not exists play_analyses (
  game_id    text primary key,
  data       jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists play_analyses_created_idx on play_analyses (created_at desc);

-- O'yinchining har partiyadagi ko'rsatkichlari (aniqlik, Stockfish mosligi, ACPL, vaqt, fokus).
-- Keyinchalik o'yinchi kartalari (atributlar) shu jadvaldan hisoblanadi.
create table if not exists play_player_metrics (
  player_id  uuid not null,
  game_id    text not null,
  data       jsonb not null,
  created_at timestamptz not null default now(),
  primary key (player_id, game_id)
);
create index if not exists play_player_metrics_player_idx on play_player_metrics (player_id, created_at desc);

-- G'irrom shubhasi bayroqlari: status = open | clean | blocked (bloklash faqat admin tugmasi bilan)
create table if not exists play_flags (
  player_id  uuid primary key,
  data       jsonb not null,
  status     text not null default 'open' check (status in ('open', 'clean', 'blocked')),
  updated_at timestamptz not null default now()
);

-- Kichik yozuvlar: ns = 'abandon' (o'yindan chiqib ketish hisobi va 10 daqiqalik pauza),
-- ns = 'ext' (Max: ulangan Lichess / Chess.com hisoblari va oxirgi ko'rilgan partiya vaqti)
create table if not exists play_kv (
  ns         text not null,
  key        text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (ns, key)
);

-- Server service key bilan ishlaydi; ochiq (anon) kirish yopiq
alter table play_analyses enable row level security;
alter table play_player_metrics enable row level security;
alter table play_flags enable row level security;
alter table play_kv enable row level security;
