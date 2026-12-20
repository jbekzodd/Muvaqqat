-- LIVO Chess Maktab — O'rganish bosqichlari
-- Har o'quvchiga ustoz ochgan bosqichlar ro'yxati (masalan ["b1","b2"]).
-- Supabase → SQL Editor → shu faylni ishga tushiring (qayta ishga tushirish xavfsiz).
alter table students add column if not exists open_chapters jsonb not null default '["b1"]'::jsonb;
