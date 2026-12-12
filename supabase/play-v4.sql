-- LIVO Play v4: tangalar va skinlar do'koni (faqat o'yin tangalari, haqiqiy pul yo'q)
-- Har bir o'yinchiga boshlanishiga 100 tanga sovg'a. (Qo'llangan: 12-dekabr 05:05 UTC, egasi ruxsati bilan)
alter table players add column if not exists coins integer not null default 100;
alter table players add column if not exists owned text[] not null default '{}';
alter table players add column if not exists equip jsonb not null default '{}'::jsonb;
alter table players add column if not exists coins_day date;
alter table players add column if not exists coins_today integer not null default 0;
