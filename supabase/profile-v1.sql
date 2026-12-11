-- LIVO profil v1: tangalar tarixi va boshlang'ich daraja
create table if not exists coin_log (
  id          bigserial primary key,
  student_id  uuid not null references students(id) on delete cascade,
  amount      int  not null,                 -- +5, +10 ...
  reason      text not null,                 -- 'puzzle', 'streak', 'daily' ...
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists coin_log_student_idx on coin_log (student_id, created_at desc);
alter table coin_log enable row level security;

alter table students add column if not exists start_level int;  -- 400 / 800 / 1200 / 1600
