-- Memory Garden 1.2.0: 보안 패치 + 차단 + 눈뭉치 개선

-- 1) 프로필 사진 주소는 Google 프로필 사진 또는 이 서비스 저장소(본인 폴더)만
--    (외부 서버 이미지로 보는 사람의 IP 를 수집하는 것을 막는다)
alter table public.mg_profiles drop constraint if exists mg_profiles_avatar_https;
alter table public.mg_profiles drop constraint if exists mg_profiles_avatar_src;
alter table public.mg_profiles add constraint mg_profiles_avatar_src check (
  avatar_url is null
  or avatar_url ~ '^https://lh[3-6]\.googleusercontent\.com/[^\s"''<>]+$'
  or avatar_url like 'https://dbneonomwrqwlbitwdtr.supabase.co/storage/v1/object/public/mg-avatars/' || id::text || '/%');
alter table public.mg_multi_profiles drop constraint if exists mg_multi_profiles_avatar_url_check;
alter table public.mg_multi_profiles drop constraint if exists mg_multi_profiles_avatar_src;
alter table public.mg_multi_profiles add constraint mg_multi_profiles_avatar_src check (
  avatar_url is null
  or avatar_url ~ '^https://lh[3-6]\.googleusercontent\.com/[^\s"''<>]+$'
  or avatar_url like 'https://dbneonomwrqwlbitwdtr.supabase.co/storage/v1/object/public/mg-avatars/' || owner_id::text || '/%');

-- 2) 최근 접속 시각을 미래로 꾸며 '접속 중'처럼 보이게 하지 못하게
create or replace function public.mg_profiles_clamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.last_seen_at > now() + interval '1 minute' then new.last_seen_at := now(); end if;
  return new;
end $$;
drop trigger if exists mg_profiles_clamp on public.mg_profiles;
create trigger mg_profiles_clamp before update on public.mg_profiles for each row execute function public.mg_profiles_clamp();
revoke execute on function public.mg_profiles_clamp() from public, anon, authenticated;

-- 3) 도배 방지: 1분에 메시지 40개, 편지·선물 20개, 아직 배달 안 된 예약 편지 50통까지
create index if not exists mg_messages_sender_time_idx on public.mg_messages(sender_id, created_at desc);
create index if not exists mg_letters_sender_time_idx on public.mg_letters(sender_id, created_at desc);
create or replace function public.mg_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'mg_messages' then
    if (select count(*) from mg_messages where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 40 then
      raise exception '메시지를 너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요';
    end if;
  elsif tg_table_name = 'mg_letters' then
    if (select count(*) from mg_letters where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 20 then
      raise exception '마음을 너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요';
    end if;
    if new.deliver_at > now() + interval '1 minute'
       and (select count(*) from mg_letters where sender_id = new.sender_id and not delivered) >= 50 then
      raise exception '예약 편지는 50통까지 걸어 둘 수 있어요';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.mg_rate_limit() from public, anon, authenticated;
drop trigger if exists mg_messages_rate on public.mg_messages;
create trigger mg_messages_rate before insert on public.mg_messages for each row execute function public.mg_rate_limit();
drop trigger if exists mg_letters_rate on public.mg_letters;
create trigger mg_letters_rate before insert on public.mg_letters for each row execute function public.mg_rate_limit();

-- 4) 차단 -----------------------------------------------------------------
-- 차단하면 서로 메시지·편지·선물·눈뭉치·커플 신청을 보낼 수 없다. 상대에게는 알리지 않는다.
create table if not exists public.mg_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
comment on table public.mg_blocks is 'Memory Garden: 차단 목록. 차단한 사람만 볼 수 있음.';
create index if not exists mg_blocks_blocked_idx on public.mg_blocks(blocked);
alter table public.mg_blocks enable row level security;
drop policy if exists mg_blocks_read on public.mg_blocks;
create policy mg_blocks_read on public.mg_blocks for select to authenticated using (blocker = (select auth.uid()));
revoke all on public.mg_blocks from anon, authenticated;
grant select on public.mg_blocks to authenticated;

create or replace function public.mg_blocked_between(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mg_blocks where (blocker = p_a and blocked = p_b) or (blocker = p_b and blocked = p_a));
$$;
revoke execute on function public.mg_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.mg_blocked_between(uuid, uuid) to authenticated;

create or replace function public.mg_block(p_target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or p_target is null or p_target = uid then raise exception '차단할 수 없는 상대예요'; end if;
  if (select count(*) from mg_blocks where blocker = uid) >= 200 then raise exception '차단은 200명까지 할 수 있어요'; end if;
  insert into mg_blocks (blocker, blocked) values (uid, p_target) on conflict do nothing;
  delete from mg_couples where least(a, b) = least(uid, p_target) and greatest(a, b) = greatest(uid, p_target);
end $$;
create or replace function public.mg_unblock(p_target uuid) returns void
language sql security definer set search_path = public as $$
  delete from mg_blocks where blocker = auth.uid() and blocked = p_target;
$$;
revoke execute on function public.mg_block(uuid), public.mg_unblock(uuid) from public, anon;
grant execute on function public.mg_block(uuid), public.mg_unblock(uuid) to authenticated;

drop policy if exists mg_messages_insert on public.mg_messages;
create policy mg_messages_insert on public.mg_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and mg_is_active(sender_id) and mg_is_active(recipient_id)
    and not mg_blocked_between(sender_id, recipient_id));
drop policy if exists mg_letters_insert on public.mg_letters;
create policy mg_letters_insert on public.mg_letters for insert to authenticated
  with check (sender_id = (select auth.uid()) and mg_is_active(sender_id) and mg_is_active(recipient_id)
    and not mg_blocked_between(sender_id, recipient_id));

create or replace function public.mg_couple_request(p_partner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if (select status from mg_profiles where id = uid) is distinct from 'active' then raise exception '보호자 동의 확인 뒤에 신청할 수 있어요'; end if;
  if p_partner is null or p_partner = uid or not exists (select 1 from mg_profiles where id = p_partner) then raise exception '신청할 수 없는 상대예요'; end if;
  if mg_blocked_between(uid, p_partner) then raise exception '신청할 수 없는 상대예요'; end if;
  perform pg_advisory_xact_lock(hashtext('mg_couple'));
  if exists (select 1 from mg_couples where status = 'accepted' and uid in (a, b)) then raise exception '이미 커플로 공개되어 있어요'; end if;
  if exists (select 1 from mg_couples where status = 'accepted' and p_partner in (a, b)) then raise exception '상대가 이미 다른 사람과 커플로 공개되어 있어요'; end if;
  if exists (select 1 from mg_couples where least(a, b) = least(uid, p_partner) and greatest(a, b) = greatest(uid, p_partner)) then raise exception '이미 신청이 오가고 있어요'; end if;
  delete from mg_couples where a = uid and status = 'pending';
  insert into mg_couples (a, b) values (uid, p_partner);
end $$;

-- 5) 눈뭉치: 모두에게 퍼지던 방송 대신, 받는 사람에게만 가는 기록으로 (보낸 사람을 꾸밀 수 없음)
create table if not exists public.mg_pokes (
  id bigint generated always as identity primary key,
  from_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  to_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create index if not exists mg_pokes_from_idx on public.mg_pokes(from_id, created_at desc);
alter table public.mg_pokes enable row level security;
drop policy if exists mg_pokes_insert on public.mg_pokes;
create policy mg_pokes_insert on public.mg_pokes for insert to authenticated
  with check (from_id = (select auth.uid()) and mg_is_active(from_id) and mg_is_active(to_id) and not mg_blocked_between(from_id, to_id));
drop policy if exists mg_pokes_read on public.mg_pokes;
create policy mg_pokes_read on public.mg_pokes for select to authenticated
  using (to_id = (select auth.uid()) or from_id = (select auth.uid()));
revoke all on public.mg_pokes from anon, authenticated;
grant select on public.mg_pokes to authenticated;
grant insert (to_id) on public.mg_pokes to authenticated;
create or replace function public.mg_pokes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from mg_pokes where from_id = new.from_id and created_at > now() - interval '1 minute') >= 10 then
    raise exception '눈뭉치를 너무 많이 던졌어요. 잠시 쉬었다 던져 주세요';
  end if;
  delete from mg_pokes where created_at < now() - interval '1 day';  -- 하루 지난 기록은 지운다
  return new;
end $$;
revoke execute on function public.mg_pokes_guard() from public, anon, authenticated;
drop trigger if exists mg_pokes_guard on public.mg_pokes;
create trigger mg_pokes_guard before insert on public.mg_pokes for each row execute function public.mg_pokes_guard();
do $$ begin
  alter publication supabase_realtime add table public.mg_pokes;
exception when duplicate_object then null; end $$;

-- 6) 실시간 채널은 이 서비스 가입자만 (같은 프로젝트의 다른 앱 사용자는 접속 상태를 볼 수 없게)
drop policy if exists mg_rt_read on realtime.messages;
create policy mg_rt_read on realtime.messages for select to authenticated using (
  exists (select 1 from public.mg_profiles where id = (select auth.uid()))
  and ((realtime.topic() = 'mg-garden')
    or (realtime.topic() like 'mg-dm:%' and (select auth.uid())::text = any (string_to_array(substr(realtime.topic(), 7), '_')))));
drop policy if exists mg_rt_write on realtime.messages;
create policy mg_rt_write on realtime.messages for insert to authenticated with check (
  exists (select 1 from public.mg_profiles where id = (select auth.uid()))
  and ((realtime.topic() = 'mg-garden')
    or (realtime.topic() like 'mg-dm:%' and (select auth.uid())::text = any (string_to_array(substr(realtime.topic(), 7), '_')))));

-- 7) 트리거 함수는 직접 호출할 수 없게
revoke execute on function public.mg_multi_limit(), public.mg_letters_before_insert() from public, anon, authenticated;

-- 8) 탈퇴 시 차단·눈뭉치 기록도 삭제
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from mg_blocks where blocker = uid or blocked = uid;
  delete from mg_pokes where from_id = uid or to_id = uid;
  delete from mg_couples where a = uid or b = uid;
  delete from mg_multi_members where owner_id = uid or viewer_id = uid;
  delete from mg_multi_profiles where owner_id = uid;
  delete from mg_album where owner_id = uid;
  delete from mg_gardens where user_id = uid;
  delete from mg_messages where sender_id = uid or recipient_id = uid;
  delete from mg_letters where sender_id = uid or recipient_id = uid;
  delete from mg_guardian_consents where user_id = uid;
  delete from mg_profiles where id = uid;
end $$;
