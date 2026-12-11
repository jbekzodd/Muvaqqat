-- LIVO: o'quvchini ustoz tasdiqlashi (access-v1)
-- Mavjud o'quvchilar "approved" bo'lib qoladi. Botda o'zi ro'yxatdan
-- o'tgan yangi o'quvchini kod "pending" qilib yozadi.
alter table students add column if not exists status      text not null default 'approved';
alter table students add column if not exists approved_at timestamptz;

do $$ begin
  alter table students add constraint students_status_chk
    check (status in ('pending', 'approved', 'rejected'));
exception when duplicate_object then null; end $$;

create index if not exists students_status_idx on students (status);
