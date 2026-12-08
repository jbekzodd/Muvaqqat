-- LIVO Chess Play — v2: botlar ("bot" belgisi bilan), Pro, belgilangan vaqtdagi o'yinlar,
-- turnirlarni platforma tomonidan tasdiqlash.
-- Supabase → SQL Editor → shu faylni ishga tushiring (qayta ishga tushirish xavfsiz).

alter table players add column if not exists is_bot       boolean not null default false;
alter table players add column if not exists pro_until    timestamptz;
alter table players add column if not exists bot_pro_given boolean not null default false;

-- Turnirni kim tasdiqladi (status: review → registration)
alter table tournaments add column if not exists approved_by bigint;

-- Kelishilgan vaqtdagi o'yin: ikkalasi tasdiqlaydi, vaqti kelganda doska ochiladi
create table if not exists matches (
  id             uuid primary key default gen_random_uuid(),
  challenger_id  uuid references players(id) on delete cascade,
  opponent_id    uuid references players(id) on delete cascade,
  time_base      integer not null,
  increment      integer not null default 0,
  start_at       timestamptz not null,
  status         text not null default 'proposed', -- proposed | accepted | playing | done | cancelled | missed
  game_id        text references games(id) on delete set null,
  reminded       boolean not null default false,
  chat_id        bigint,                            -- guruhda e'lon qilingan bo'lsa
  created_at     timestamptz default now()
);
create index if not exists idx_matches_status on matches(status, start_at);
alter table matches enable row level security;

-- Botlar: Telegram akkaunti yo'q (manfiy id), ismi yonida doim "bot" yoziladi
insert into players (telegram_id, name, rating, is_bot) values
  (-1001, 'Sardor', 800, true),  (-1002, 'Madina', 950, true),  (-1003, 'Jasur', 1100, true),
  (-1004, 'Nilufar', 1200, true), (-1005, 'Otabek', 1300, true), (-1006, 'Dilnoza', 1400, true),
  (-1007, 'Bobur', 1500, true),  (-1008, 'Kamola', 1600, true), (-1009, 'Aziz', 1700, true),
  (-1010, 'Shahzod', 1800, true), (-1011, 'Malika', 1900, true), (-1012, 'Javohir', 2000, true),
  (-1013, 'Ulug''bek', 2200, true), (-1014, 'Temur', 2400, true)
on conflict (telegram_id) do nothing;
