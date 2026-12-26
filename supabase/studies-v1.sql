-- LIVO Maktab: ustozning saqlangan studiyalari (dars mavzulari). Faqat yangi jadval, eski ma'lumotga tegmaydi.
create table if not exists public.studies (
  id uuid primary key default gen_random_uuid(),
  staff_id text not null,
  title text not null check (char_length(title) between 1 and 80),
  chapters int not null default 0,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studies_staff_idx on public.studies (staff_id, updated_at desc);
alter table public.studies enable row level security;
