-- LIVO Play: partiyalarga izohlar (komment). Faqat yangi jadval, eski ma'lumotga tegmaydi.
create table if not exists public.game_comments (
  id bigserial primary key,
  game_id text not null,
  player_id uuid not null,
  text text not null check (char_length(text) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists game_comments_game_idx on public.game_comments (game_id, created_at desc);
alter table public.game_comments enable row level security;
