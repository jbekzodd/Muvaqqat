-- LIVO Play v3: Telegram guruh a'zolari (guruh reytingi uchun). Akademiya guruhlaridagi group_members jadvalidan alohida.
-- Bot guruhda kimni ko'rsa (buyruq yozgan, tugma bosgan), shu yerga yoziladi.
create table if not exists tg_group_members (
  chat_id      bigint not null,
  telegram_id  bigint not null,
  seen_at      timestamptz not null default now(),
  primary key (chat_id, telegram_id)
);
create index if not exists tg_group_members_chat_idx on tg_group_members (chat_id);
alter table tg_group_members enable row level security;
create index if not exists games_finished_idx on games (finished_at) where finished_at is not null;

-- Botlar: qizlar va o'g'il bolalar teng (7 va 7)
update players set name = 'Zarina' where is_bot and telegram_id = -1003;
update players set name = 'Gulnoza' where is_bot and telegram_id = -1010;
