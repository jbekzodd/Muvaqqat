-- LIVO Chess — Lichess partiyasini chuqur tahlil qilish limiti (akkaunt boshiga kuniga 2 ta)
-- Supabase → SQL Editor → shu faylni ishga tushiring (qayta ishga tushirish xavfsiz).

create table if not exists review_usage (
  account  text not null,               -- lichess foydalanuvchi nomi (kichik harflarda)
  day      date not null,               -- Toshkent sanasi
  game_ids text[] not null default '{}', -- shu kuni tahlil qilingan partiyalar
  primary key (account, day)
);
alter table review_usage enable row level security;
