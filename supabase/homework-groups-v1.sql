-- Guruhdagi uy vazifalari va guruh mavzusi (faqat yangi jadvallar, eski ma'lumotga tegmaydi)
create table if not exists tg_groups (
  chat_id bigint primary key,
  title text,
  topic text,
  updated_at timestamptz default now()
);
create table if not exists hw_submissions (
  id bigserial primary key,
  student_id uuid,
  homework_id uuid,
  chat_id bigint,
  chat_title text,
  topic text,
  file_id text,
  ai_feedback text,
  created_at timestamptz default now()
);
create index if not exists hw_submissions_student_idx on hw_submissions (student_id, created_at desc);
alter table tg_groups enable row level security;
alter table hw_submissions enable row level security;
