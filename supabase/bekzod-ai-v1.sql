-- Bekzod AI: shikoyatlar, ustozga izohlar va vazifa tekshiruvi yozuvlari (kechki hisobot uchun).
create table if not exists public.ai_notes (
  id bigserial primary key,
  student_id uuid references public.students(id) on delete cascade,
  kind text not null,              -- vazifa | shikoyat | ustozga
  text text not null,
  author_id bigint,                -- yozgan odamning Telegram ID'si
  chat_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists ai_notes_created_idx on public.ai_notes (created_at);
create index if not exists ai_notes_student_idx on public.ai_notes (student_id, created_at);
alter table public.ai_notes enable row level security;
