-- LIVO Chess — video darslar, Premium va ilova statistikasi
-- Supabase → SQL Editor → shu faylni ishga tushiring (qayta ishga tushirish xavfsiz).

-- O'quvchi: Premium muddati va ilovadagi natijalar (serverda saqlanadi)
alter table students add column if not exists premium_until   timestamptz;
alter table students add column if not exists puzzle_rating   integer not null default 1500;
alter table students add column if not exists puzzles_solved  integer not null default 0;
alter table students add column if not exists puzzle_day      date;
alter table students add column if not exists puzzles_today   integer not null default 0;
alter table students add column if not exists coins           integer not null default 0;
alter table students add column if not exists streak          integer not null default 0;
alter table students add column if not exists last_active_day date;

-- Video darslar: video Telegram'da saqlanadi (file_id), o'quvchiga
-- "himoyalangan" holda yuboriladi — forward, saqlash va ekran yozish taqiqlangan
create table if not exists video_lessons (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text,
  file_id      text not null,
  duration_sec integer,
  position     integer not null default 0,
  is_free      boolean not null default false,  -- hammaga bepul
  access_all   boolean not null default true,   -- false bo'lsa faqat tanlangan o'quvchilar ko'radi
  student_ids  jsonb not null default '[]'::jsonb, -- alohida ruxsat berilganlar (Premium'siz ham ochiladi)
  published    boolean not null default false,
  created_at   timestamptz default now()
);

-- Yuborilgan videolar — 24 soatdan keyin chatdan o'chiriladi
create table if not exists video_deliveries (
  id          uuid primary key default gen_random_uuid(),
  lesson_id   uuid references video_lessons(id) on delete cascade,
  student_id  uuid references students(id) on delete cascade,
  chat_id     bigint not null,
  message_id  bigint not null,
  deleted     boolean not null default false,
  sent_at     timestamptz default now()
);

create index if not exists idx_video_lessons_pos on video_lessons(position);
create index if not exists idx_video_deliveries on video_deliveries(deleted, sent_at);

alter table video_lessons    enable row level security;
alter table video_deliveries enable row level security;
