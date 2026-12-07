-- LIVO Chess v1 — xodimlar va ruxsatlar, guruhlar va jadval, davomat,
-- bot orqali xabarlar, eslatmalar jurnali.
-- Supabase → SQL Editor → shu faylni ishga tushiring (qayta ishga tushirish xavfsiz).

-- Xodimlar: ega, admin, ustoz, qo'shimcha xodim. Ruxsatlarni ega belgilaydi.
create table if not exists staff (
  id          uuid primary key default gen_random_uuid(),
  telegram_id bigint unique,
  name        text not null,
  phone       text unique,
  role        text not null default 'teacher',     -- owner | admin | teacher | staff
  permissions jsonb not null default '[]'::jsonb,  -- ["students","groups",...]
  active      boolean not null default true,
  created_at  timestamptz default now()
);

-- Guruhlar: doimiy haftalik jadval (masalan, toq kunlar 18:00)
create table if not exists groups (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  teacher_id       uuid references staff(id) on delete set null,
  days             jsonb not null default '[]'::jsonb, -- 1=Dushanba … 7=Yakshanba
  start_time       text not null default '18:00',      -- Toshkent vaqti, SS:DD
  duration_minutes integer not null default 90,
  meeting_link     text,                               -- bo'lsa — onlayn dars
  games_required   integer not null default 2,         -- darsgacha nechta rapid partiya
  active           boolean not null default true,
  created_at       timestamptz default now()
);

create table if not exists group_members (
  group_id   uuid references groups(id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  joined_at  timestamptz default now(),
  primary key (group_id, student_id)
);

-- Guruh darslari davomati (har kun uchun bitta yozuv)
create table if not exists group_attendance (
  group_id   uuid references groups(id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  day        date not null,
  status     text not null,  -- present | absent | late
  marked_by  uuid references staff(id) on delete set null,
  created_at timestamptz default now(),
  primary key (group_id, student_id, day)
);

-- Bot orqali yozishmalar (ustoz ↔ o'quvchi), hammasi saqlanadi
create table if not exists messages (
  id           uuid primary key default gen_random_uuid(),
  direction    text not null,              -- to_student | to_staff
  staff_id     uuid references staff(id) on delete set null,
  student_id   uuid references students(id) on delete cascade,
  group_id     uuid references groups(id) on delete set null,
  kind         text not null default 'text', -- text | photo | video | voice | document | audio | video_note
  text         text,
  delivered    boolean not null default true,
  created_at   timestamptz default now()
);

-- Eslatma ikki marta yuborilmasligi uchun
create table if not exists reminder_log (
  key        text primary key,
  created_at timestamptz default now()
);

create index if not exists idx_messages_student on messages(student_id, created_at desc);
create index if not exists idx_group_members_s on group_members(student_id);

alter table staff            enable row level security;
alter table groups           enable row level security;
alter table group_members    enable row level security;
alter table group_attendance enable row level security;
alter table messages         enable row level security;
alter table reminder_log     enable row level security;

-- Ega: mavjud birinchi admin (botni birinchi sozlagan ustoz)
insert into staff (telegram_id, name, role, permissions)
select u.telegram_id, u.name, 'owner', '[]'::jsonb
from users u
where u.is_admin and u.telegram_id is not null
  and not exists (select 1 from staff where role = 'owner')
order by u.created_at
limit 1;

-- Lichess: darslar orasida o'ynalgan rapid partiyalarni sanash uchun (dars boshida eslab qolinadi)
alter table students add column if not exists lichess_rapid_snapshot integer;
alter table students add column if not exists lichess_snapshot_at timestamptz;
