-- Memory Garden: 사라지는 메시지 (1:1 대화)
-- 두 사람 중 누구나 대화방의 타이머를 켜고 끌 수 있다 (5분·1시간·24시간·7일).
-- 타이머가 켜진 뒤 보낸 메시지는 보낸 시각부터 그 시간이 지나면 서버에서 지워진다 (1분마다).
-- 첨부 사진·파일은 저장소에서 바로 지울 수 없으므로 '지울 파일' 목록에 넣고, 보낸 사람의 앱이 지운다.

create table if not exists public.mg_dm_timers (
  a uuid not null references auth.users(id) on delete cascade,
  b uuid not null references auth.users(id) on delete cascade,
  ttl int not null default 0 check (ttl in (0, 300, 3600, 86400, 604800)),
  set_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
create index if not exists mg_dm_timers_b_idx on public.mg_dm_timers(b);
create index if not exists mg_dm_timers_set_by_idx on public.mg_dm_timers(set_by);
alter table public.mg_dm_timers enable row level security;
revoke all on public.mg_dm_timers from anon, authenticated;
grant select on public.mg_dm_timers to authenticated;
create policy mg_dm_timers_read on public.mg_dm_timers for select to authenticated using ((select auth.uid()) in (a, b));
create policy mg_not_suspended on public.mg_dm_timers as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));
-- 끌 때도 행을 지우지 않고 ttl=0 으로 바꾼다 (삭제 알림은 모두에게 가므로)
do $$ begin
  alter publication supabase_realtime add table public.mg_dm_timers;
exception when duplicate_object then null; end $$;

create or replace function public.mg_dm_timer_set(p_partner uuid, p_ttl int) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if not mg_is_active(uid) then raise exception '이용이 허락된 뒤에 바꿀 수 있어요'; end if;
  if p_partner is null or p_partner = uid or not mg_is_member(p_partner) then raise exception '대화 상대를 찾을 수 없어요'; end if;
  if mg_blocked_between(uid, p_partner) then raise exception '지금은 이 친구와 대화할 수 없어요'; end if;
  if coalesce(p_ttl, 0) not in (0, 300, 3600, 86400, 604800) then raise exception '고를 수 없는 시간이에요'; end if;
  insert into mg_dm_timers (a, b, ttl, set_by, updated_at)
  values (least(uid, p_partner), greatest(uid, p_partner), coalesce(p_ttl, 0), uid, now())
  on conflict (a, b) do update set ttl = excluded.ttl, set_by = excluded.set_by, updated_at = now()
  where mg_dm_timers.ttl is distinct from excluded.ttl;
end $$;
revoke execute on function public.mg_dm_timer_set(uuid, int) from public, anon;
grant execute on function public.mg_dm_timer_set(uuid, int) to authenticated;

-- 메시지에 사라지는 시각 (보낼 때 서버가 정함, 클라이언트는 쓸 수 없음)
alter table public.mg_messages add column if not exists expires_at timestamptz;
create index if not exists mg_messages_expires_idx on public.mg_messages(expires_at) where expires_at is not null;

create or replace function public.mg_messages_expire() returns trigger
language plpgsql security definer set search_path = public as $$
declare t int;
begin
  select ttl into t from mg_dm_timers where a = least(new.sender_id, new.recipient_id) and b = greatest(new.sender_id, new.recipient_id);
  new.expires_at := case when coalesce(t, 0) > 0 then now() + make_interval(secs => t) end;
  return new;
end $$;
revoke execute on function public.mg_messages_expire() from public, anon, authenticated;
drop trigger if exists mg_messages_expire on public.mg_messages;
create trigger mg_messages_expire before insert on public.mg_messages for each row execute function public.mg_messages_expire();

-- 지울 첨부 파일 목록 (보낸 사람만 보고 지움)
create table if not exists public.mg_file_trash (
  path text primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists mg_file_trash_owner_idx on public.mg_file_trash(owner);
alter table public.mg_file_trash enable row level security;
revoke all on public.mg_file_trash from anon, authenticated;
grant select, delete on public.mg_file_trash to authenticated;
create policy mg_file_trash_own on public.mg_file_trash for select to authenticated using (owner = (select auth.uid()));
create policy mg_file_trash_del on public.mg_file_trash for delete to authenticated using (owner = (select auth.uid()));
create policy mg_not_suspended on public.mg_file_trash as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));

-- 매분: 시간이 된 메시지 지우기
create or replace function public.mg_dm_expire() returns void
language sql security definer set search_path = public as $$
  with d as (delete from mg_messages where expires_at <= now() returning sender_id, image_path, file_path)
  insert into mg_file_trash (path, owner)
  select p, d.sender_id from d, unnest(array[d.image_path, d.file_path]) p where p is not null
  on conflict (path) do nothing;
$$;
revoke execute on function public.mg_dm_expire() from public, anon, authenticated;
select cron.schedule('mg-dm-expire', '* * * * *', 'select public.mg_dm_expire()');

-- 탈퇴: 타이머와 지울 파일 목록도 삭제
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  update mg_groups g set owner_id = (select m.user_id from mg_group_members m where m.group_id = g.id and m.user_id <> uid order by m.joined_at, m.user_id limit 1)
  where g.owner_id = uid;
  delete from mg_dm_timers where a = uid or b = uid;
  delete from mg_file_trash where owner = uid;
  delete from mg_group_bots where created_by = uid;
  delete from mg_group_messages where sender_id = uid;
  delete from mg_group_members where user_id = uid;
  delete from mg_groups g where not exists (select 1 from mg_group_members m where m.group_id = g.id);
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
