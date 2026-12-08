-- Memory Garden: 관리자 (신고 처리, 이용 정지·해제, 법정대리인 동의 승인, 신고된 메시지 삭제, 조치 기록)
-- 관리자 목록은 클라이언트에서 읽거나 쓸 수 없다. 모든 관리 기능은 mg_is_admin() 을 확인하는 함수로만.

create table if not exists public.mg_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.mg_admins enable row level security;
revoke all on public.mg_admins from anon, authenticated;
insert into public.mg_admins (user_id) values ('6a0f1fa1-0178-4e89-ae05-b288763853de') on conflict do nothing;

-- 관리자 조치 기록 (운영자만 열람)
create table if not exists public.mg_admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references auth.users(id) on delete set null,
  target_id uuid,
  action text not null,
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists mg_admin_actions_created_idx on public.mg_admin_actions(created_at desc);
create index if not exists mg_admin_actions_admin_idx on public.mg_admin_actions(admin_id);
alter table public.mg_admin_actions enable row level security;
revoke all on public.mg_admin_actions from anon, authenticated;

-- 이용 정지 상태 추가 (정지되면 mg_is_active 가 거짓 → 메시지·편지·단톡방 보내기와 받기가 막힌다)
alter table public.mg_profiles drop constraint if exists mg_profiles_status_check;
alter table public.mg_profiles add constraint mg_profiles_status_check check (status in ('active', 'guardian_pending', 'suspended'));

create or replace function public.mg_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mg_admins where user_id = auth.uid());
$$;

create or replace function public.mg_admin_check() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from mg_admins where user_id = auth.uid()) then raise exception '관리자만 할 수 있어요'; end if;
end $$;

create or replace function public.mg_admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform mg_admin_check();
  return jsonb_build_object(
    'members', (select count(*) from mg_profiles),
    'active', (select count(*) from mg_profiles where status = 'active'),
    'pending', (select count(*) from mg_profiles where status = 'guardian_pending'),
    'suspended', (select count(*) from mg_profiles where status = 'suspended'),
    'seen_today', (select count(*) from mg_profiles where last_seen_at > now() - interval '1 day'),
    'reports_open', (select count(*) from mg_reports where status <> 'closed'),
    'letters', (select count(*) from mg_letters),
    'messages', (select count(*) from mg_messages) + (select count(*) from mg_group_messages where kind = 'msg'),
    'groups', (select count(*) from mg_groups));
end $$;

create or replace function public.mg_admin_users(p_q text default null)
returns table(id uuid, display_name text, avatar_url text, status text, created_at timestamptz, last_seen_at timestamptz,
              reported int, is_admin boolean, guardian_name text, guardian_contact text, guardian_requested_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  perform mg_admin_check();
  return query
  select p.id, p.display_name, p.avatar_url, p.status, p.created_at, p.last_seen_at,
         (select count(*)::int from mg_reports r where r.target_id = p.id),
         exists (select 1 from mg_admins a where a.user_id = p.id),
         gc.guardian_name, gc.guardian_contact, gc.requested_at
  from mg_profiles p
  left join mg_guardian_consents gc on gc.user_id = p.id and p.status = 'guardian_pending'
  where q is null or p.display_name ilike '%' || q || '%' or p.id::text = lower(q)
  order by (p.status = 'guardian_pending') desc, (p.status = 'suspended') desc, p.last_seen_at desc nulls last
  limit 200;
end $$;

create or replace function public.mg_admin_set_status(p_user uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare old text;
begin
  perform mg_admin_check();
  if p_status not in ('active', 'suspended') then raise exception '바꿀 수 없는 상태예요'; end if;
  if p_user = auth.uid() then raise exception '내 계정은 바꿀 수 없어요'; end if;
  if exists (select 1 from mg_admins where user_id = p_user) then raise exception '관리자 계정은 바꿀 수 없어요'; end if;
  select status into old from mg_profiles where id = p_user;
  if old is null then raise exception '회원을 찾을 수 없어요'; end if;
  if old = p_status then return; end if;
  update mg_profiles set status = p_status where id = p_user;
  if old = 'guardian_pending' and p_status = 'active' then
    update mg_guardian_consents set verified_at = now() where user_id = p_user;
  end if;
  insert into mg_admin_actions (admin_id, target_id, action, note)
  values (auth.uid(), p_user, case when p_status = 'suspended' then 'suspend' when old = 'guardian_pending' then 'approve_guardian' else 'restore' end, left(p_note, 300));
end $$;

create or replace function public.mg_admin_reports(p_all boolean default false)
returns table(id uuid, reporter_id uuid, reporter_name text, target_id uuid, target_name text, target_status text, reason text, detail text,
              evidence jsonb, status text, created_at timestamptz, closed_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform mg_admin_check();
  return query
  select r.id, r.reporter_id, rp.display_name, r.target_id, tp.display_name, tp.status, r.reason, r.detail, r.evidence, r.status, r.created_at, r.closed_at
  from mg_reports r
  left join mg_profiles rp on rp.id = r.reporter_id
  left join mg_profiles tp on tp.id = r.target_id
  where p_all or r.status <> 'closed'
  order by (r.status = 'closed'), r.created_at desc
  limit 200;
end $$;

create or replace function public.mg_admin_report_set(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform mg_admin_check();
  if p_status not in ('open', 'reviewing', 'closed') then raise exception '바꿀 수 없는 상태예요'; end if;
  update mg_reports set status = p_status, closed_at = case when p_status = 'closed' then now() end where id = p_id;
  if not found then raise exception '신고를 찾을 수 없어요'; end if;
  insert into mg_admin_actions (admin_id, target_id, action, note) values (auth.uid(), p_id, 'report_' || p_status, null);
end $$;

-- 신고된 메시지 지우기 (첨부 파일 경로를 돌려준다. 파일은 따로 지움)
create or replace function public.mg_admin_delete_message(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare who uuid; f text;
begin
  perform mg_admin_check();
  delete from mg_messages where id = p_id returning sender_id, coalesce(image_path, file_path) into who, f;
  if who is null then
    delete from mg_group_messages where id = p_id returning sender_id, coalesce(image_path, file_path) into who, f;
  end if;
  if who is null then raise exception '이미 지워졌거나 없는 메시지예요'; end if;
  insert into mg_admin_actions (admin_id, target_id, action, note) values (auth.uid(), who, 'delete_message', p_id::text);
  return f;
end $$;

create or replace function public.mg_admin_log()
returns table(id uuid, admin_name text, target_id uuid, target_name text, action text, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform mg_admin_check();
  return query
  select a.id, ap.display_name, a.target_id, tp.display_name, a.action, a.note, a.created_at
  from mg_admin_actions a left join mg_profiles ap on ap.id = a.admin_id left join mg_profiles tp on tp.id = a.target_id
  order by a.created_at desc limit 100;
end $$;

revoke execute on function public.mg_is_admin(), public.mg_admin_check(), public.mg_admin_stats(), public.mg_admin_users(text),
  public.mg_admin_set_status(uuid, text, text), public.mg_admin_reports(boolean), public.mg_admin_report_set(uuid, text),
  public.mg_admin_delete_message(uuid), public.mg_admin_log() from public, anon;
grant execute on function public.mg_is_admin(), public.mg_admin_stats(), public.mg_admin_users(text),
  public.mg_admin_set_status(uuid, text, text), public.mg_admin_reports(boolean), public.mg_admin_report_set(uuid, text),
  public.mg_admin_delete_message(uuid), public.mg_admin_log() to authenticated;
revoke execute on function public.mg_admin_check() from authenticated;

-- 조치 기록은 1년 뒤 지운다 (처리방침: 조치 후 1년)
select cron.schedule('mg-admin-log-purge', '17 4 * * *', $$delete from public.mg_admin_actions where created_at < now() - interval '1 year'$$);
