-- Faol daqiqalar (ilovada necha soat faol). Bir odam, bir daqiqa, bir manba = bitta qator.
-- 2026-12-13 da "movaqqat" bazasida egasining ruxsati bilan qo'llandi.
create table if not exists public.activity_minutes (
  telegram_id bigint not null,
  minute timestamptz not null,
  source text not null check (source in ('app','play','class','bot')),
  primary key (telegram_id, minute, source)
);
create index if not exists activity_minutes_minute_idx on public.activity_minutes (minute);
alter table public.activity_minutes enable row level security;
