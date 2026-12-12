-- Ega/ustozning ilovadagi shaxsiy sozlamalari (Lichess, Chess.com, masala darajasi)
-- Avval faqat xotirada turardi va server qayta ishga tushganda o'chib ketardi.
alter table staff add column if not exists profile jsonb not null default '{}'::jsonb;
