-- LIVO Chess Maktab: O'rganish testlari natijasi (har urinish bitta qator).
-- Faqat YANGI jadval ochadi, eski jadval va ma'lumotlarga tegmaydi. Qayta ishga tushirish xavfsiz.
create table if not exists public.organish_results (
  id bigserial primary key,
  student_id uuid not null references public.students(id) on delete cascade,
  topic text not null check (topic ~ '^[a-z0-9_]{2,40}$'),
  score smallint not null check (score >= 0 and score <= total),
  total smallint not null check (total between 1 and 60),
  imported boolean not null default false, -- true: ilgari telefonda saqlangan eng yaxshi natija
  created_at timestamptz not null default now()
);
create index if not exists organish_results_student_idx on public.organish_results (student_id, created_at desc);
-- Telefondagi eski natija bir mavzuga faqat bir marta ko'chiriladi
create unique index if not exists organish_results_import_idx on public.organish_results (student_id, topic) where imported;
-- Faqat server o'qiydi va yozadi
alter table public.organish_results enable row level security;
