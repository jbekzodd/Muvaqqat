-- LIVO Chess — o'yin boti: onlayn o'yinlar va guruh turnirlari
-- Supabase → SQL Editor → shu faylni ishga tushiring (qayta ishga tushirish xavfsiz).

-- Telegram orqali o'ynaydigan har bir odam
create table if not exists players (
  id          uuid primary key default gen_random_uuid(),
  telegram_id bigint unique not null,
  name        text not null,
  username    text,
  rating      integer not null default 1500,
  games       integer not null default 0,
  created_at  timestamptz default now()
);

-- Turnirlar (guruhda o'tkaziladi)
create table if not exists tournaments (
  id               uuid primary key default gen_random_uuid(),
  chat_id          bigint not null,            -- guruh
  chat_title       text,
  organizer_id     uuid references players(id),
  organizer_tg     bigint not null,
  title            text not null,
  system           text not null,              -- swiss | knockout
  rounds           integer not null default 5, -- knockout'da avtomatik
  time_base        integer not null,           -- soniya
  increment        integer not null default 0,
  round_minutes    integer not null default 60, -- turni o'ynash uchun muddat
  status           text not null default 'registration', -- registration | pending | running | finished | cancelled
  current_round    integer not null default 0,
  round_started_at timestamptz,
  message_id       bigint,
  created_at       timestamptz default now()
);

create table if not exists tournament_players (
  tournament_id uuid references tournaments(id) on delete cascade,
  player_id     uuid references players(id) on delete cascade,
  score         numeric not null default 0,
  withdrawn     boolean not null default false,  -- hakam chetlatgan
  eliminated    boolean not null default false,  -- olimpiya tizimida chiqib ketgan
  joined_at     timestamptz default now(),
  primary key (tournament_id, player_id)
);

-- O'yinlar (do'stlar o'rtasida yoki turnirda)
create table if not exists games (
  id              text primary key,             -- qisqa id, havolada ishlatiladi
  white_id        uuid references players(id),
  black_id        uuid references players(id),
  creator_id      uuid references players(id),
  status          text not null default 'waiting', -- waiting | active | finished | aborted
  time_base       integer not null,
  increment       integer not null default 0,
  start_fen       text,
  moves           jsonb not null default '[]'::jsonb,   -- SAN ro'yxati
  white_ms        integer not null,
  black_ms        integer not null,
  turn_started_at timestamptz,
  result          text,                          -- 1-0 | 0-1 | 1/2-1/2 | 0-0
  reason          text,                          -- mate | resign | timeout | draw | stalemate | repetition | material | forfeit | arbiter | abort
  rated           boolean not null default true,
  white_delta     integer,
  black_delta     integer,
  chat            jsonb not null default '[]'::jsonb,
  tournament_id   uuid references tournaments(id) on delete cascade,
  created_at      timestamptz default now(),
  finished_at     timestamptz
);

-- Turnir juftliklari
create table if not exists pairings (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid references tournaments(id) on delete cascade,
  round         integer not null,
  board         integer not null,
  white_id      uuid references players(id),
  black_id      uuid references players(id),       -- null = bay (raqibsiz, 1 ochko)
  game_id       text references games(id) on delete set null,
  result        text,                              -- 1-0 | 0-1 | 1/2-1/2 | 0-0 | bye
  status        text not null default 'proposed',  -- proposed | playing | done
  created_at    timestamptz default now()
);

-- Hakam qarorlari: kim, nima qildi va nega (sabab majburiy)
create table if not exists tournament_actions (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid references tournaments(id) on delete cascade,
  round         integer,
  action        text not null,      -- result | disqualify
  player_id     uuid references players(id),
  pairing_id    uuid references pairings(id) on delete set null,
  detail        text,
  reason        text not null check (length(trim(reason)) >= 3),
  created_at    timestamptz default now()
);

create index if not exists idx_games_status   on games(status);
create index if not exists idx_games_white    on games(white_id);
create index if not exists idx_games_black    on games(black_id);
create index if not exists idx_pairings_t     on pairings(tournament_id, round);
create index if not exists idx_tournaments_ch on tournaments(chat_id, status);

alter table players            enable row level security;
alter table tournaments        enable row level security;
alter table tournament_players enable row level security;
alter table games              enable row level security;
alter table pairings           enable row level security;
alter table tournament_actions enable row level security;
