-- Ota-onaga haftalik hisobot. HALI BAZADA YO'Q: egasining "ha"sidan keyin qo'llanadi.
-- Mavjud jadvallarga tegmaydi, faqat ikkita yangi jadval qo'shadi.

-- 1) Qaysi ota-ona qaysi o'quvchiga ulangan. Hisobot faqat ikkala belgi bo'lsa ketadi:
--    ota-ona "Roziman" bosgan VA ustoz/ega uni tasdiqlagan (havola begonaga tushib qolsa ham bola ma'lumoti chiqib ketmasin)
create table if not exists public.parent_links (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  parent_telegram_id bigint not null,
  parent_name text,
  consent_at timestamptz,          -- ota-ona "Roziman" bosgan vaqt
  approved_at timestamptz,         -- ustoz yoki ega bu odamni haqiqatan ota-ona deb tasdiqlagan vaqt
  approved_by uuid,
  stopped_at timestamptz,          -- ota-ona to'xtatgan bo'lsa
  created_at timestamptz not null default now(),
  unique (student_id, parent_telegram_id)
);

-- 2) Har hafta tuzilgan hisobot (keyingi hafta bilan solishtirish va qayta yubormaslik uchun)
create table if not exists public.parent_reports (
  id bigserial primary key,
  student_id uuid not null references public.students(id) on delete cascade,
  week date not null,              -- hafta oxiri (yakshanba)
  data jsonb not null,
  sent_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique (student_id, week)
);

alter table public.parent_links enable row level security;
alter table public.parent_reports enable row level security;
