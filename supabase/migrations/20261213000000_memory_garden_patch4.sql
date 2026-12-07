-- Memory Garden 패치 4: 팔로우, 친한 친구, 방명록, 초대 링크

-- 이 서비스 가입자인지 (같은 Supabase 프로젝트의 다른 앱 사용자와 구분)
create or replace function public.mg_is_member(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mg_profiles where id = uid);
$$;
revoke execute on function public.mg_is_member(uuid) from public, anon;
grant execute on function public.mg_is_member(uuid) to authenticated;

-- 친구 목록도 가입자에게만
create or replace function public.mg_people()
returns table(id uuid, display_name text, avatar_url text, bio text, status text, last_seen_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id,
         coalesce(mp.display_name, p.display_name),
         case when mp.id is null then p.avatar_url else mp.avatar_url end,
         case when mp.id is null then p.bio else mp.bio end,
         p.status::text, p.last_seen_at, p.created_at
  from mg_profiles p
  left join mg_multi_members mm on mm.owner_id = p.id and mm.viewer_id = auth.uid()
  left join mg_multi_profiles mp on mp.id = mm.profile_id
  where mg_is_member(auth.uid())
  order by 2;
$$;

-- 도배 방지 공용 트리거: 1분에 N개까지
create or replace function public.mg_p4_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'mg_follows' then
    if (select count(*) from mg_follows where follower = new.follower and created_at > now() - interval '1 minute') >= 30 then
      raise exception '팔로우를 너무 빨리 하고 있어요. 잠시 후 다시 해 주세요';
    end if;
    if (select count(*) from mg_follows where follower = new.follower) >= 2000 then raise exception '더 팔로우할 수 없어요'; end if;
  elsif tg_table_name = 'mg_close_friends' then
    if (select count(*) from mg_close_friends where owner = new.owner) >= 300 then raise exception '친한 친구는 300명까지예요'; end if;
  elsif tg_table_name = 'mg_guestbook' then
    if (select count(*) from mg_guestbook where author = new.author and created_at > now() - interval '1 minute') >= 6 then
      raise exception '방명록을 너무 빨리 쓰고 있어요. 잠시 후 다시 써 주세요';
    end if;
    if (select count(*) from mg_guestbook where author = new.author and owner = new.owner and created_at > now() - interval '1 day') >= 30 then
      raise exception '오늘은 이 친구 방명록에 더 쓸 수 없어요';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.mg_p4_guard() from public, anon, authenticated;

-- 1) 팔로우 ------------------------------------------------------------------
-- 누가 누구를 팔로우하는지는 정원의 모든 가입자에게 보인다 (팔로워·팔로잉 목록)
create table if not exists public.mg_follows (
  follower uuid not null default auth.uid() references auth.users(id) on delete cascade,
  followee uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
comment on table public.mg_follows is 'Memory Garden: 팔로우. 가입자 모두에게 보임.';
create index if not exists mg_follows_followee_idx on public.mg_follows(followee);
alter table public.mg_follows enable row level security;
drop policy if exists mg_follows_read on public.mg_follows;
create policy mg_follows_read on public.mg_follows for select to authenticated using (mg_is_member((select auth.uid())));
drop policy if exists mg_follows_insert on public.mg_follows;
create policy mg_follows_insert on public.mg_follows for insert to authenticated
  with check (follower = (select auth.uid()) and mg_is_active(follower) and mg_is_member(followee) and not mg_blocked_between(follower, followee));
-- 언팔로우(내가 한 팔로우) 또는 팔로워 끊기(나를 팔로우한 것)
drop policy if exists mg_follows_delete on public.mg_follows;
create policy mg_follows_delete on public.mg_follows for delete to authenticated
  using (follower = (select auth.uid()) or followee = (select auth.uid()));
revoke all on public.mg_follows from anon, authenticated;
grant select, delete on public.mg_follows to authenticated;
grant insert (followee) on public.mg_follows to authenticated;
drop trigger if exists mg_follows_guard on public.mg_follows;
create trigger mg_follows_guard before insert on public.mg_follows for each row execute function public.mg_p4_guard();

-- 2) 친한 친구 (나만 보는 목록) ------------------------------------------------
create table if not exists public.mg_close_friends (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  friend uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner, friend),
  check (owner <> friend)
);
comment on table public.mg_close_friends is 'Memory Garden: 친한 친구. 표시한 본인만 볼 수 있음.';
alter table public.mg_close_friends enable row level security;
drop policy if exists mg_close_read on public.mg_close_friends;
create policy mg_close_read on public.mg_close_friends for select to authenticated using (owner = (select auth.uid()));
drop policy if exists mg_close_insert on public.mg_close_friends;
create policy mg_close_insert on public.mg_close_friends for insert to authenticated
  with check (owner = (select auth.uid()) and mg_is_member(owner) and mg_is_member(friend));
drop policy if exists mg_close_delete on public.mg_close_friends;
create policy mg_close_delete on public.mg_close_friends for delete to authenticated using (owner = (select auth.uid()));
revoke all on public.mg_close_friends from anon, authenticated;
grant select, delete on public.mg_close_friends to authenticated;
grant insert (friend) on public.mg_close_friends to authenticated;
drop trigger if exists mg_close_guard on public.mg_close_friends;
create trigger mg_close_guard before insert on public.mg_close_friends for each row execute function public.mg_p4_guard();

-- 3) 방명록 ------------------------------------------------------------------
-- 친구의 방명록에 짧은 글을 남긴다. 가입자 모두에게 보이고, 쓴 사람과 방명록 주인이 지울 수 있다.
create table if not exists public.mg_guestbook (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  author uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 200),
  created_at timestamptz not null default now(),
  check (owner <> author)
);
comment on table public.mg_guestbook is 'Memory Garden: 방명록. 가입자 모두에게 보임. 쓴 사람·주인이 삭제.';
create index if not exists mg_guestbook_owner_idx on public.mg_guestbook(owner, created_at desc);
create index if not exists mg_guestbook_author_idx on public.mg_guestbook(author, created_at desc);
alter table public.mg_guestbook enable row level security;
drop policy if exists mg_guestbook_read on public.mg_guestbook;
create policy mg_guestbook_read on public.mg_guestbook for select to authenticated
  using (mg_is_member((select auth.uid())) and (author = (select auth.uid()) or not mg_blocked_between((select auth.uid()), author)));
drop policy if exists mg_guestbook_insert on public.mg_guestbook;
create policy mg_guestbook_insert on public.mg_guestbook for insert to authenticated
  with check (author = (select auth.uid()) and mg_is_active(author) and mg_is_member(owner) and not mg_blocked_between(author, owner));
drop policy if exists mg_guestbook_delete on public.mg_guestbook;
create policy mg_guestbook_delete on public.mg_guestbook for delete to authenticated
  using (author = (select auth.uid()) or owner = (select auth.uid()));
revoke all on public.mg_guestbook from anon, authenticated;
grant select, delete on public.mg_guestbook to authenticated;
grant insert (owner, body) on public.mg_guestbook to authenticated;
drop trigger if exists mg_guestbook_guard on public.mg_guestbook;
create trigger mg_guestbook_guard before insert on public.mg_guestbook for each row execute function public.mg_p4_guard();

-- 4) 초대 링크 ----------------------------------------------------------------
-- 내 초대 코드로 들어온 친구와는 서로 팔로우된다.
create table if not exists public.mg_invite_codes (
  owner uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9]{8}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.mg_invited (
  invitee uuid primary key references auth.users(id) on delete cascade,
  inviter uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (invitee <> inviter)
);
comment on table public.mg_invite_codes is 'Memory Garden: 초대 코드. 본인만 조회.';
comment on table public.mg_invited is 'Memory Garden: 누가 누구를 초대했는지. 두 사람만 조회.';
create index if not exists mg_invited_inviter_idx on public.mg_invited(inviter);
alter table public.mg_invite_codes enable row level security;
alter table public.mg_invited enable row level security;
drop policy if exists mg_invite_codes_read on public.mg_invite_codes;
create policy mg_invite_codes_read on public.mg_invite_codes for select to authenticated using (owner = (select auth.uid()));
drop policy if exists mg_invited_read on public.mg_invited;
create policy mg_invited_read on public.mg_invited for select to authenticated using ((select auth.uid()) in (invitee, inviter));
revoke all on public.mg_invite_codes, public.mg_invited from anon, authenticated;
grant select on public.mg_invite_codes, public.mg_invited to authenticated;

create or replace function public.mg_my_invite() returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c text;
begin
  if not mg_is_member(uid) then raise exception '가입 후에 초대할 수 있어요'; end if;
  select code into c from mg_invite_codes where owner = uid;
  if c is not null then return c; end if;
  loop
    c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    begin
      insert into mg_invite_codes (owner, code) values (uid, c);
      return c;
    exception when unique_violation then
      select code into c from mg_invite_codes where owner = uid;
      if c is not null then return c; end if;
    end;
  end loop;
end $$;

-- 초대 코드를 쓰면: 초대한 사람 기록(처음 한 번), 서로 팔로우. 초대한 사람의 이름을 돌려준다.
create or replace function public.mg_use_invite(p_code text) returns table(r_id uuid, r_name text, r_new boolean)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); who uuid; n int := 0;
begin
  if not mg_is_member(uid) then raise exception '가입 후에 사용할 수 있어요'; end if;
  select owner into who from mg_invite_codes where code = lower(btrim(p_code));
  if who is null then raise exception '초대 링크가 올바르지 않아요'; end if;
  if who = uid then raise exception '내 초대 링크예요'; end if;
  if mg_blocked_between(uid, who) then raise exception '초대 링크가 올바르지 않아요'; end if;
  insert into mg_invited (invitee, inviter) values (uid, who) on conflict do nothing;
  get diagnostics n = row_count;
  insert into mg_follows (follower, followee) values (uid, who), (who, uid) on conflict do nothing;
  return query select who, (select p.display_name from mg_profiles p where p.id = who), n > 0;
end $$;
revoke execute on function public.mg_my_invite(), public.mg_use_invite(text) from public, anon;
grant execute on function public.mg_my_invite(), public.mg_use_invite(text) to authenticated;

-- 5) 실시간 알림 (팔로우·방명록)
do $$ begin
  alter publication supabase_realtime add table public.mg_follows;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.mg_guestbook;
exception when duplicate_object then null; end $$;

-- 6) 차단하면 서로의 팔로우, 내 친한 친구 표시, 서로 남긴 방명록도 정리
create or replace function public.mg_block(p_target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or p_target is null or p_target = uid then raise exception '차단할 수 없는 상대예요'; end if;
  if (select count(*) from mg_blocks where blocker = uid) >= 200 then raise exception '차단은 200명까지 할 수 있어요'; end if;
  insert into mg_blocks (blocker, blocked) values (uid, p_target) on conflict do nothing;
  delete from mg_couples where least(a, b) = least(uid, p_target) and greatest(a, b) = greatest(uid, p_target);
  delete from mg_follows where (follower = uid and followee = p_target) or (follower = p_target and followee = uid);
  delete from mg_close_friends where owner = uid and friend = p_target;
  delete from mg_guestbook where (owner = uid and author = p_target) or (owner = p_target and author = uid);
end $$;

-- 7) 탈퇴 시 새 기록도 모두 삭제
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from mg_guestbook where owner = uid or author = uid;
  delete from mg_follows where follower = uid or followee = uid;
  delete from mg_close_friends where owner = uid or friend = uid;
  delete from mg_invited where invitee = uid or inviter = uid;
  delete from mg_invite_codes where owner = uid;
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
