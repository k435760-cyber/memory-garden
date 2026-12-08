-- Memory Garden: 이용 정지 계정은 로그인(이용) 자체를 막고, 같은 Google 계정으로 탈퇴 후 재가입도 막는다.
-- 관리자는 누구의 차단이든 풀 수 있다 (조치 기록에 남음).

-- 1) 재가입 막기: 정지할 때 이메일은 그대로 두지 않고 해시(sha256)만 남긴다
create table if not exists public.mg_banned (
  email_hash text primary key,
  user_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists mg_banned_user_idx on public.mg_banned(user_id);
alter table public.mg_banned enable row level security;
revoke all on public.mg_banned from anon, authenticated;

create or replace function public.mg_email_hash(p_email text) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(lower(btrim(p_email)), 'sha256'), 'hex');
$$;
revoke execute on function public.mg_email_hash(text) from public, anon, authenticated;

create or replace function public.mg_is_suspended() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mg_profiles where id = auth.uid() and status = 'suspended')
      or (not exists (select 1 from mg_profiles where id = auth.uid())
          and exists (select 1 from mg_banned b join auth.users u on b.email_hash = mg_email_hash(u.email) where u.id = auth.uid()));
$$;
revoke execute on function public.mg_is_suspended() from public, anon;
grant execute on function public.mg_is_suspended() to authenticated;

-- 로그인 직후 앱이 묻는다: 'active' / 'guardian_pending' / 'suspended' / 'banned'(탈퇴 후 재가입 막힘) / null(아직 가입 전)
create or replace function public.mg_my_status() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select status from mg_profiles where id = auth.uid()),
    case when exists (select 1 from mg_banned b join auth.users u on b.email_hash = mg_email_hash(u.email) where u.id = auth.uid()) then 'banned' end);
$$;
revoke execute on function public.mg_my_status() from public, anon;
grant execute on function public.mg_my_status() to authenticated;

-- 2) 서버에서도 막기: 모든 mg_ 테이블에 '정지 계정은 아무것도 못 함' 제한 정책 (다른 정책과 AND)
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'mg\_%' and c.relrowsecurity loop
    execute format('drop policy if exists mg_not_suspended on public.%I', t);
    execute format('create policy mg_not_suspended on public.%I as restrictive for all to authenticated using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()))', t);
  end loop;
end $$;

-- 친구 목록 등 함수에서 쓰는 회원 확인도 정지 계정은 제외
create or replace function public.mg_is_member(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mg_profiles where id = uid and status <> 'suspended');
$$;

-- 실시간 채널도 정지 계정은 못 들어온다
drop policy if exists mg_rt_read on realtime.messages;
create policy mg_rt_read on realtime.messages for select to authenticated using (
  exists (select 1 from public.mg_profiles where id = (select auth.uid()) and status <> 'suspended')
  and ((realtime.topic() = 'mg-garden')
    or (realtime.topic() like 'mg-dm:%' and (select auth.uid())::text = any (string_to_array(substr(realtime.topic(), 7), '_')))
    or (realtime.topic() like 'mg-g:%' and public.mg_group_key_ok('g-' || substr(realtime.topic(), 6)))));

-- 가입: 정지로 막힌 Google 계정이면 거절
create or replace function public.mg_join(p_name text, p_avatar text, p_over14 boolean, p_guardian_name text default null, p_guardian_contact text default null, p_guardian_agree boolean default false)
returns mg_profiles
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.mg_profiles;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from mg_banned b join auth.users u on b.email_hash = mg_email_hash(u.email) where u.id = uid) then
    raise exception '이용이 정지된 계정이라 가입할 수 없어요';
  end if;
  if not p_over14 then
    if coalesce(trim(p_guardian_name),'') = '' or coalesce(trim(p_guardian_contact),'') = '' or not p_guardian_agree then
      raise exception '법정대리인 정보와 동의가 필요합니다';
    end if;
    insert into mg_guardian_consents(user_id, guardian_name, guardian_contact, consent_agreed)
    values (uid, trim(p_guardian_name), trim(p_guardian_contact), true)
    on conflict (user_id) do update set guardian_name = excluded.guardian_name,
      guardian_contact = excluded.guardian_contact, consent_agreed = true, requested_at = now(), verified_at = null;
  end if;
  insert into mg_profiles(id, display_name, avatar_url, status)
  values (uid, left(trim(p_name),30), p_avatar, case when p_over14 then 'active' else 'guardian_pending' end)
  on conflict (id) do update set display_name = excluded.display_name, avatar_url = excluded.avatar_url
  returning * into r;
  return r;
end $$;

-- 정지·해제 때 재가입 막기 목록도 함께
create or replace function public.mg_admin_set_status(p_user uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare old text; em text;
begin
  perform mg_admin_check();
  if p_status not in ('active', 'suspended') then raise exception '바꿀 수 없는 상태예요'; end if;
  if p_user = auth.uid() then raise exception '내 계정은 바꿀 수 없어요'; end if;
  if exists (select 1 from mg_admins where user_id = p_user) then raise exception '관리자 계정은 바꿀 수 없어요'; end if;
  select status into old from mg_profiles where id = p_user;
  if old is null then raise exception '회원을 찾을 수 없어요'; end if;
  if old = p_status then return; end if;
  update mg_profiles set status = p_status where id = p_user;
  if p_status = 'suspended' then
    select email into em from auth.users where id = p_user;
    if em is not null then
      insert into mg_banned (email_hash, user_id) values (mg_email_hash(em), p_user) on conflict (email_hash) do update set user_id = excluded.user_id;
    end if;
  else
    delete from mg_banned where user_id = p_user;
  end if;
  if old = 'guardian_pending' and p_status = 'active' then
    update mg_guardian_consents set verified_at = now() where user_id = p_user;
  end if;
  insert into mg_admin_actions (admin_id, target_id, action, note)
  values (auth.uid(), p_user, case when p_status = 'suspended' then 'suspend' when old = 'guardian_pending' then 'approve_guardian' else 'restore' end, left(p_note, 300));
end $$;

-- 탈퇴한 뒤 재가입이 막힌 계정 목록 (해제용)
create or replace function public.mg_admin_banned()
returns table(user_id uuid, created_at timestamptz, has_profile boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform mg_admin_check();
  return query select b.user_id, b.created_at, exists (select 1 from mg_profiles p where p.id = b.user_id)
  from mg_banned b order by b.created_at desc limit 200;
end $$;
create or replace function public.mg_admin_unban(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform mg_admin_check();
  delete from mg_banned where user_id = p_user;
  if not found then raise exception '재가입이 막힌 계정이 아니에요'; end if;
  insert into mg_admin_actions (admin_id, target_id, action, note) values (auth.uid(), p_user, 'unban', null);
end $$;

-- 3) 관리자 차단 관리
drop function if exists public.mg_admin_users(text);
create function public.mg_admin_users(p_q text default null)
returns table(id uuid, display_name text, avatar_url text, status text, created_at timestamptz, last_seen_at timestamptz,
              reported int, is_admin boolean, guardian_name text, guardian_contact text, guardian_requested_at timestamptz, blocks int)
language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  perform mg_admin_check();
  return query
  select p.id, p.display_name, p.avatar_url, p.status, p.created_at, p.last_seen_at,
         (select count(*)::int from mg_reports r where r.target_id = p.id),
         exists (select 1 from mg_admins a where a.user_id = p.id),
         gc.guardian_name, gc.guardian_contact, gc.requested_at,
         (select count(*)::int from mg_blocks b where b.blocker = p.id or b.blocked = p.id)
  from mg_profiles p
  left join mg_guardian_consents gc on gc.user_id = p.id and p.status = 'guardian_pending'
  where q is null or p.display_name ilike '%' || q || '%' or p.id::text = lower(q)
  order by (p.status = 'guardian_pending') desc, (p.status = 'suspended') desc, p.last_seen_at desc nulls last
  limit 200;
end $$;

create or replace function public.mg_admin_blocks(p_user uuid default null)
returns table(blocker uuid, blocker_name text, blocked uuid, blocked_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform mg_admin_check();
  return query
  select b.blocker, coalesce(p1.display_name, '탈퇴한 회원'), b.blocked, coalesce(p2.display_name, '탈퇴한 회원'), b.created_at
  from mg_blocks b left join mg_profiles p1 on p1.id = b.blocker left join mg_profiles p2 on p2.id = b.blocked
  where p_user is null or b.blocker = p_user or b.blocked = p_user
  order by b.created_at desc limit 200;
end $$;

create or replace function public.mg_admin_unblock(p_blocker uuid, p_blocked uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform mg_admin_check();
  delete from mg_blocks where blocker = p_blocker and blocked = p_blocked;
  if not found then raise exception '이미 풀린 차단이에요'; end if;
  insert into mg_admin_actions (admin_id, target_id, action, note) values (auth.uid(), p_blocker, 'unblock', p_blocked::text);
end $$;

revoke execute on function public.mg_admin_users(text), public.mg_admin_blocks(uuid), public.mg_admin_unblock(uuid, uuid),
  public.mg_admin_banned(), public.mg_admin_unban(uuid) from public, anon;
grant execute on function public.mg_admin_users(text), public.mg_admin_blocks(uuid), public.mg_admin_unblock(uuid, uuid),
  public.mg_admin_banned(), public.mg_admin_unban(uuid) to authenticated;
