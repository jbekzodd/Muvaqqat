-- Musobaqa e'lonlari (jonli va onlayn), LIVO Chess Play ichida.
-- Ustozlar e'lon beradi, ega tasdiqlaydi (bir martalik yoki doimiy ishonch).
create table if not exists event_posts (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null default 'live' check (kind in ('live', 'online')),
  title           text not null,
  region          text,
  place           text,
  starts_on       date,
  ends_on         date,
  age_cat         text not null default 'all',
  system          text,
  rounds          int,
  time_control    text,
  organizer       text,
  link            text,
  channel         text,
  results_link    text,
  note            text,
  round_photos    jsonb not null default '[]'::jsonb,
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_by      bigint,
  created_by_name text,
  approved_by     bigint,
  approved_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists event_posts_status_idx on event_posts (status, starts_on);
alter table event_posts enable row level security;

-- Ega doimiy ishonch bergan e'lon beruvchilar: ularning e'loni darhol chiqadi
create table if not exists event_trust (
  telegram_id bigint primary key,
  name        text,
  created_at  timestamptz not null default now()
);
alter table event_trust enable row level security;

-- Kurs sahifasidagi ariza formasi: ism, yosh, telefon, onlayn/oflayn (narx yo'q)
create table if not exists course_applications (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  age        int,
  phone      text not null,
  format     text,
  lang       text,
  page       text,
  created_at timestamptz not null default now()
);
alter table course_applications enable row level security;
