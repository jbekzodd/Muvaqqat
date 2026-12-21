-- LIVO: tarif darajalari (bepul / Pro / Max) va "do'st taklif qilish" (tiers-v1)
-- HALI BAZADA YO'Q: egasining "ha"sidan keyin Supabase → SQL Editor'da bir marta ishga tushiriladi.
-- Qayta ishga tushirish xavfsiz. Mavjud o'quvchilar va premium_until muddatlariga TEGILMAYDI:
-- hamma eski o'quvchi tier='free' bo'lib qoladi, daraja esa kod tomonidan hisoblanadi
-- (tasdiqlangan o'quvchi = Pro, premium_until bor = Pro, max_until bor = Max).

-- 1) O'quvchi darajasi
--    tier      — ustoz qo'lda qo'yadigan DOIMIY daraja: 'free' (hisoblanadi) | 'pro' | 'max'
--    max_until — taklif orqali olingan Max muddati (premium_until Pro uchun shundayligicha qoladi)
alter table students add column if not exists tier      text not null default 'free';
alter table students add column if not exists max_until timestamptz;

do $$ begin
  alter table students add constraint students_tier_chk check (tier in ('free', 'pro', 'max'));
exception when duplicate_object then null; end $$;

-- 2) Takliflar: kim kimni taklif qildi. Max kunlari faqat ustoz tasdiqlaganda beriladi
--    (do'st diagnostika darsiga kelgan VA birinchi oyni to'lagan bo'lsa), jami 90 kundan oshmaydi — buni kod nazorat qiladi.
create table if not exists referrals (
  id            uuid primary key default gen_random_uuid(),
  inviter_id    uuid not null references students(id) on delete cascade,
  friend_id     uuid not null references students(id) on delete cascade,
  status        text not null default 'registered',   -- registered | confirmed | rejected
  diagnostic_at timestamptz,                          -- do'st diagnostika darsiga kelgan
  paid_at       timestamptz,                          -- do'st birinchi oyni to'lagan
  confirmed_at  timestamptz,
  confirmed_by  uuid,                                 -- tasdiqlagan xodim (staff.id)
  reward_days   integer not null default 0,           -- taklif qilganga berilgan Max kunlari (0 — chegara to'lgan)
  created_at    timestamptz not null default now(),
  constraint referrals_status_chk check (status in ('registered', 'confirmed', 'rejected')),
  constraint referrals_self_chk   check (inviter_id <> friend_id),
  unique (friend_id)                                  -- bitta do'st faqat bir marta taklif qilinadi
);

create index if not exists referrals_inviter_idx on referrals (inviter_id);
create index if not exists referrals_status_idx  on referrals (status);

-- 3) RLS: jadvalga faqat server (service key) kiradi, brauzer to'g'ridan-to'g'ri kira olmaydi
alter table referrals enable row level security;
