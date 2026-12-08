-- Memory Garden: 짝사랑 (몰래 좋아하기)
-- 20261224000000_memory_garden_posts.sql 뒤에 실행 (mg_notifications 필요)
-- 내가 고른 사람은 나만 본다 (상대·운영자 화면 어디에도 나오지 않음).
-- 두 사람이 서로를 고른 경우에만 둘에게 '서로 좋아해요'가 보인다.
-- 떠보기 방지: 동시에 3명까지, 새로 고르기는 7일에 5번까지.

-- 알림 종류에 '서로 좋아해요'(crush) 추가
alter table public.mg_notifications drop constraint if exists mg_notifications_kind_check;
alter table public.mg_notifications add constraint mg_notifications_kind_check
  check (kind in ('follow', 'follow_request', 'follow_accept', 'like', 'comment', 'reply', 'crush'));

create table if not exists public.mg_crushes (
  owner uuid not null references auth.users(id) on delete cascade,
  target uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_match_at timestamptz,
  primary key (owner, target),
  check (owner <> target)
);
create index if not exists mg_crushes_target_idx on public.mg_crushes(target);
alter table public.mg_crushes enable row level security;
revoke all on public.mg_crushes from anon, authenticated;
grant select on public.mg_crushes to authenticated;
create policy mg_crushes_own on public.mg_crushes for select to authenticated using (owner = (select auth.uid()));
create policy mg_not_suspended on public.mg_crushes as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));

-- 새로 고른 기록 (횟수 제한용, 누구를 골랐는지는 남기지 않음)
create table if not exists public.mg_crush_adds (
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists mg_crush_adds_idx on public.mg_crush_adds(owner, created_at);
alter table public.mg_crush_adds enable row level security;
revoke all on public.mg_crush_adds from anon, authenticated;

-- 내 짝사랑 목록 + 서로 좋아하는지
create or replace function public.mg_crush_list()
returns table(target uuid, created_at timestamptz, mutual boolean, matched_at timestamptz, seen boolean)
language sql stable security definer set search_path = public as $$
  select c.target, c.created_at, o.owner is not null, case when o.owner is not null then greatest(c.created_at, o.created_at) end,
         c.seen_match_at is not null
  from mg_crushes c
  left join mg_crushes o on o.owner = c.target and o.target = c.owner
  where c.owner = auth.uid() and not mg_blocked_between(c.owner, c.target);
$$;

create or replace function public.mg_crush_add(p_target uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if not mg_is_active(uid) then raise exception '이용이 허락된 뒤에 할 수 있어요'; end if;
  if p_target is null or p_target = uid or not mg_is_active(p_target) then raise exception '고를 수 없는 친구예요'; end if;
  if mg_blocked_between(uid, p_target) then raise exception '고를 수 없는 친구예요'; end if;
  if exists (select 1 from mg_crushes where owner = uid and target = p_target) then
    return exists (select 1 from mg_crushes where owner = p_target and target = uid);
  end if;
  if (select count(*) from mg_crushes where owner = uid) >= 3 then raise exception '짝사랑은 3명까지 고를 수 있어요'; end if;
  if (select count(*) from mg_crush_adds where owner = uid and created_at > now() - interval '7 days') >= 5 then
    raise exception '이번 주에는 더 고를 수 없어요. 마음은 천천히!';
  end if;
  insert into mg_crush_adds (owner) values (uid);
  insert into mg_crushes (owner, target) values (uid, p_target);
  -- 서로 좋아하면 true (고른 사람은 바로 알게 되므로 본 것으로 표시)
  if exists (select 1 from mg_crushes where owner = p_target and target = uid) then
    update mg_crushes set seen_match_at = now() where owner = uid and target = p_target;
    -- 먼저 골라 둔 사람에게 알림 (서로일 때만 생기므로 짝사랑 사실이 새지 않는다)
    insert into mg_notifications (user_id, actor, kind) values (p_target, uid, 'crush');
    return true;
  end if;
  return false;
end $$;

create or replace function public.mg_crush_remove(p_target uuid) returns void
language sql security definer set search_path = public as $$
  delete from mg_notifications where kind = 'crush'
    and ((user_id = auth.uid() and actor = p_target) or (user_id = p_target and actor = auth.uid()));
  delete from mg_crushes where owner = auth.uid() and target = p_target;
$$;

-- 서로 좋아하게 된 걸 확인함
create or replace function public.mg_crush_seen() returns void
language sql security definer set search_path = public as $$
  update mg_crushes c set seen_match_at = now()
  where c.owner = auth.uid() and c.seen_match_at is null
    and exists (select 1 from mg_crushes o where o.owner = c.target and o.target = c.owner);
$$;

revoke execute on function public.mg_crush_list(), public.mg_crush_add(uuid), public.mg_crush_remove(uuid), public.mg_crush_seen() from public, anon;
grant execute on function public.mg_crush_list(), public.mg_crush_add(uuid), public.mg_crush_remove(uuid), public.mg_crush_seen() to authenticated;

-- 차단하면 서로의 짝사랑 표시도 지운다 (mg_block 은 그대로 두고 트리거로)
create or replace function public.mg_crush_block_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from mg_crushes where (owner = new.blocker and target = new.blocked) or (owner = new.blocked and target = new.blocker);
  return null;
end $$;
revoke execute on function public.mg_crush_block_cleanup() from public, anon, authenticated;
drop trigger if exists mg_crush_block_cleanup on public.mg_blocks;
create trigger mg_crush_block_cleanup after insert on public.mg_blocks for each row execute function public.mg_crush_block_cleanup();

-- 탈퇴(mg_leave 가 프로필을 지울 때) 짝사랑 기록도 지운다 (mg_leave 는 그대로 두고 트리거로)
create or replace function public.mg_crush_leave_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from mg_crushes where owner = old.id or target = old.id;
  delete from mg_crush_adds where owner = old.id;
  return old;
end $$;
revoke execute on function public.mg_crush_leave_cleanup() from public, anon, authenticated;
drop trigger if exists mg_crush_leave_cleanup on public.mg_profiles;
create trigger mg_crush_leave_cleanup before delete on public.mg_profiles for each row execute function public.mg_crush_leave_cleanup();

-- 7일 지난 횟수 기록은 지운다
select cron.schedule('mg-crush-adds-purge', '23 4 * * *', $$delete from public.mg_crush_adds where created_at < now() - interval '8 days'$$);
