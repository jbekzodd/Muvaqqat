-- MOVAQQAT — Supabase jadvallari
-- Supabase → SQL Editor → New query → shu faylni to'liq joylab, "Run" bosing.
-- Qayta ishga tushirish xavfsiz: mavjud jadvallarga tegmaydi.

create extension if not exists "pgcrypto";

-- Ustozlar, adminlar va bot foydalanuvchilari
create table if not exists users (
  id              uuid primary key default gen_random_uuid(),
  telegram_id     bigint unique,
  name            text,
  email           text unique,
  password        text,
  phone           text,
  bio             text,
  chess_rating    integer default 0,
  average_rating  numeric default 0,
  student_count   integer default 0,
  is_admin        boolean default false,
  is_teacher      boolean default false,
  is_premium      boolean default false,
  premium_expires timestamptz,
  created_at      timestamptz default now()
);

-- O'quvchilar
create table if not exists students (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  email            text,
  telegram_id      bigint unique,
  teacher_id       uuid references users(id) on delete set null,
  chess_com_id     text,
  lichess_id       text,
  current_rating   integer default 0,
  rating_history   jsonb default '[]'::jsonb,
  weak_areas       jsonb default '{"tactics":0,"openings":0,"endgame":0,"timeManagement":0,"blunders":0}'::jsonb,
  progress_history jsonb default '[]'::jsonb,
  created_at       timestamptz default now()
);

-- Darslar (oflayn va onlayn)
create table if not exists lessons (
  id               uuid primary key default gen_random_uuid(),
  teacher_id       uuid references users(id) on delete set null,
  student_ids      jsonb default '[]'::jsonb,
  title            text not null,
  description      text,
  type             text,
  scheduled_time   timestamptz,
  duration_minutes integer default 60,
  status           text default 'scheduled',  -- scheduled | in_progress | completed | cancelled
  materials        jsonb default '[]'::jsonb,
  notes            text,
  is_online        boolean default false,      -- onlayn dars uchun (keyingi bosqich)
  meeting_link     text,                       -- Zoom / Google Meet havolasi
  created_at       timestamptz default now()
);

-- Davomat
create table if not exists attendance (
  id             uuid primary key default gen_random_uuid(),
  lesson_id      uuid references lessons(id) on delete cascade,
  student_id     uuid references students(id) on delete cascade,
  is_present     boolean default false,
  arrival_time   timestamptz,
  departure_time timestamptz,
  rating         integer,
  feedback       text,
  notes          text,
  created_at     timestamptz default now(),
  unique (lesson_id, student_id)
);

-- Uy vazifalari
create table if not exists homeworks (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid references students(id) on delete cascade,
  lesson_id      uuid references lessons(id) on delete set null,
  title          text not null,
  description    text,
  type           text,
  tasks          jsonb default '[]'::jsonb,
  due_date       timestamptz,
  status         text default 'assigned',    -- assigned | in_progress | completed
  score          integer,
  feedback       text,
  completed_date timestamptz,
  created_at     timestamptz default now()
);

create index if not exists idx_students_teacher on students(teacher_id);
create index if not exists idx_lessons_time     on lessons(scheduled_time);
create index if not exists idx_homeworks_due    on homeworks(due_date, status);

-- 1-bosqich: ustoz saytda o'quvchini telefon raqami bilan qo'shadi,
-- o'quvchi botda raqamini yuborganda shu yozuvga ulanadi.
alter table students add column if not exists phone text;  -- +998901234567 ko'rinishida
create unique index if not exists idx_students_phone on students(phone) where phone is not null;

-- Xavfsizlik: jadvallarga faqat server (secret kalit) kira oladi.
-- Siyosat (policy) yo'q = ochiq "anon" kalit bilan hech narsa o'qib/yozib bo'lmaydi.
alter table users      enable row level security;
alter table students   enable row level security;
alter table lessons    enable row level security;
alter table attendance enable row level security;
alter table homeworks  enable row level security;
