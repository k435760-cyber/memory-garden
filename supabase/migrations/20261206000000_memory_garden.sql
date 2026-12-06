-- Memory Garden (mg_) : 편지·선물·메시지
create table if not exists public.mg_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  avatar_url text,
  bio text check (char_length(bio) <= 80),
  garden_theme text not null default 'snow',
  status text not null default 'active' check (status in ('active','guardian_pending')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
comment on table public.mg_profiles is 'Memory Garden: 공개 프로필(이름, 사진). 로그인한 이용자에게 표시.';

create table if not exists public.mg_guardian_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  guardian_name text not null check (char_length(guardian_name) between 1 and 40),
  guardian_contact text not null check (char_length(guardian_contact) between 5 and 80),
  consent_agreed boolean not null default false,
  requested_at timestamptz not null default now(),
  verified_at timestamptz
);
comment on table public.mg_guardian_consents is 'Memory Garden: 만 14세 미만 법정대리인 동의. 본인만 조회, 운영자가 verified_at 기록.';

create table if not exists public.mg_letters (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('letter','flower','rainbow','heart')),
  body text check (char_length(body) <= 2000),
  style text not null default 'snow' check (char_length(style) <= 20),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  sender_hidden boolean not null default false,
  recipient_hidden boolean not null default false,
  check (sender_id <> recipient_id),
  check (kind <> 'letter' or char_length(coalesce(body,'')) >= 1)
);
create index if not exists mg_letters_recipient_idx on public.mg_letters(recipient_id, created_at desc);
create index if not exists mg_letters_sender_idx on public.mg_letters(sender_id, created_at desc);

create table if not exists public.mg_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender_id <> recipient_id)
);
create index if not exists mg_messages_pair_idx on public.mg_messages(least(sender_id,recipient_id), greatest(sender_id,recipient_id), created_at desc);
create index if not exists mg_messages_recipient_idx on public.mg_messages(recipient_id, read_at);

alter table public.mg_profiles enable row level security;
alter table public.mg_guardian_consents enable row level security;
alter table public.mg_letters enable row level security;
alter table public.mg_messages enable row level security;

-- 활성 회원인지 (보호자 동의 대기 중이면 보낼 수 없음)
create or replace function public.mg_is_active(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.mg_profiles where id = uid and status = 'active');
$$;

-- profiles
create policy mg_profiles_read on public.mg_profiles for select to authenticated using (true);
create policy mg_profiles_update on public.mg_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- 가입은 mg_join 으로만, status 는 이용자가 직접 바꾸지 못하게 컬럼 권한 제한
revoke insert, update, delete on public.mg_profiles from authenticated, anon;
grant update (display_name, avatar_url, bio, garden_theme, last_seen_at) on public.mg_profiles to authenticated;

-- guardian consents: 본인만
create policy mg_guardian_read on public.mg_guardian_consents for select to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update, delete on public.mg_guardian_consents from authenticated, anon;

-- letters
create policy mg_letters_read on public.mg_letters for select to authenticated
  using ((sender_id = (select auth.uid()) and not sender_hidden)
      or (recipient_id = (select auth.uid()) and not recipient_hidden));
create policy mg_letters_insert on public.mg_letters for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.mg_is_active(sender_id) and public.mg_is_active(recipient_id));
revoke insert, update, delete on public.mg_letters from authenticated, anon;
grant insert (sender_id, recipient_id, kind, body, style) on public.mg_letters to authenticated;

-- messages
create policy mg_messages_read on public.mg_messages for select to authenticated
  using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));
create policy mg_messages_insert on public.mg_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.mg_is_active(sender_id) and public.mg_is_active(recipient_id));
create policy mg_messages_delete on public.mg_messages for delete to authenticated
  using (sender_id = (select auth.uid()));
revoke insert, update on public.mg_messages from authenticated, anon;
grant insert (sender_id, recipient_id, body) on public.mg_messages to authenticated;

-- 가입 처리: 만 14세 이상이면 바로 활성, 미만이면 보호자 정보 저장 후 대기
create or replace function public.mg_join(p_name text, p_avatar text, p_over14 boolean,
  p_guardian_name text default null, p_guardian_contact text default null, p_guardian_agree boolean default false)
returns public.mg_profiles language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.mg_profiles;
begin
  if uid is null then raise exception 'not signed in'; end if;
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

-- 읽음 처리
create or replace function public.mg_mark_messages_read(p_partner uuid) returns integer
language sql security definer set search_path = public as $$
  with u as (update mg_messages set read_at = now()
    where recipient_id = auth.uid() and sender_id = p_partner and read_at is null returning 1)
  select count(*)::int from u;
$$;
create or replace function public.mg_mark_letter_read(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update mg_letters set read_at = coalesce(read_at, now()) where id = p_id and recipient_id = auth.uid();
$$;
-- 내 편지함에서 지우기 (상대방 사본은 유지)
create or replace function public.mg_hide_letter(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update mg_letters set
    sender_hidden = sender_hidden or sender_id = auth.uid(),
    recipient_hidden = recipient_hidden or recipient_id = auth.uid()
  where id = p_id and (sender_id = auth.uid() or recipient_id = auth.uid());
  delete from mg_letters where id = p_id and sender_hidden and recipient_hidden;
$$;

-- 대화 목록 (상대별 마지막 메시지, 안 읽은 수)
create or replace function public.mg_conversations()
returns table(partner_id uuid, last_body text, last_at timestamptz, last_from_me boolean, unread int)
language sql stable security definer set search_path = public as $$
  with mine as (
    select case when sender_id = auth.uid() then recipient_id else sender_id end as partner,
           body, created_at, sender_id = auth.uid() as from_me,
           (recipient_id = auth.uid() and read_at is null) as is_unread
    from mg_messages where sender_id = auth.uid() or recipient_id = auth.uid()
  )
  select distinct on (partner) partner, body, created_at, from_me,
    (select count(*)::int from mine m2 where m2.partner = mine.partner and m2.is_unread)
  from mine order by partner, created_at desc;
$$;

-- 탈퇴: 이 서비스의 모든 데이터 삭제 (같은 Supabase 계정을 쓰는 다른 서비스 로그인은 유지)
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from mg_messages where sender_id = uid or recipient_id = uid;
  delete from mg_letters where sender_id = uid or recipient_id = uid;
  delete from mg_guardian_consents where user_id = uid;
  delete from mg_profiles where id = uid;
end $$;

-- 운영자용: 법정대리인 동의 확인 (SQL 에디터에서 실행)
create or replace function public.mg_verify_guardian(p_user uuid) returns void
language sql security definer set search_path = public as $$
  update mg_guardian_consents set verified_at = now() where user_id = p_user;
  update mg_profiles set status = 'active' where id = p_user;
$$;

revoke execute on function public.mg_is_active(uuid), public.mg_join(text,text,boolean,text,text,boolean),
  public.mg_mark_messages_read(uuid), public.mg_mark_letter_read(uuid), public.mg_hide_letter(uuid),
  public.mg_conversations(), public.mg_leave(), public.mg_verify_guardian(uuid) from public, anon;
revoke execute on function public.mg_verify_guardian(uuid) from authenticated;
grant execute on function public.mg_is_active(uuid), public.mg_join(text,text,boolean,text,text,boolean),
  public.mg_mark_messages_read(uuid), public.mg_mark_letter_read(uuid), public.mg_hide_letter(uuid),
  public.mg_conversations(), public.mg_leave() to authenticated;

-- 실시간
alter publication supabase_realtime add table public.mg_letters, public.mg_messages, public.mg_profiles;

-- Realtime 비공개 채널: 입력중 표시(mg-dm:<uuid>_<uuid>), 접속자 표시(mg-garden)
create policy mg_rt_read on realtime.messages for select to authenticated using (
  realtime.topic() = 'mg-garden'
  or (realtime.topic() like 'mg-dm:%' and (select auth.uid())::text = any(string_to_array(substr(realtime.topic(), 7), '_')))
);
create policy mg_rt_write on realtime.messages for insert to authenticated with check (
  realtime.topic() = 'mg-garden'
  or (realtime.topic() like 'mg-dm:%' and (select auth.uid())::text = any(string_to_array(substr(realtime.topic(), 7), '_')))
);

-- 보호자 동의 미확인 5일 경과 시 파기
select cron.schedule('mg-guardian-pending-purge', '17 3 * * *', $$
  delete from public.mg_letters where sender_id in (select user_id from public.mg_guardian_consents where verified_at is null and requested_at < now() - interval '5 days');
  delete from public.mg_messages where sender_id in (select user_id from public.mg_guardian_consents where verified_at is null and requested_at < now() - interval '5 days');
  delete from public.mg_profiles where id in (select user_id from public.mg_guardian_consents where verified_at is null and requested_at < now() - interval '5 days');
  delete from public.mg_guardian_consents where verified_at is null and requested_at < now() - interval '5 days';
$$);
