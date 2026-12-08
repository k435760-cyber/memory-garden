-- Memory Garden: 단톡방 방장(내보내기·넘기기) + 채팅봇(정해진 시간에 보내는 메시지) + 취향 카드(좋아하는 노래·취미·취향)

-- 1) 취향 카드 ------------------------------------------------------------------
alter table public.mg_profiles
  add column if not exists fav_song text,
  add column if not exists hobbies text[] not null default '{}',
  add column if not exists tastes jsonb not null default '{}';
create or replace function public.mg_hobbies_ok(h text[]) returns boolean
language sql immutable set search_path = public as $$
  select cardinality(h) <= 8 and not exists (select 1 from unnest(h) x where x is null or char_length(btrim(x)) not between 1 and 12);
$$;
create or replace function public.mg_tastes_ok(t jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(t) = 'object' and not exists (select 1 from jsonb_each(t) e
    where e.key not in ('food', 'drink', 'season', 'color', 'place', 'movie', 'book', 'mbti')
       or jsonb_typeof(e.value) <> 'string' or char_length(btrim(e.value #>> '{}')) not between 1 and 20);
$$;
revoke execute on function public.mg_hobbies_ok(text[]), public.mg_tastes_ok(jsonb) from public, anon;
grant execute on function public.mg_hobbies_ok(text[]), public.mg_tastes_ok(jsonb) to authenticated;
alter table public.mg_profiles drop constraint if exists mg_profiles_taste_check;
alter table public.mg_profiles add constraint mg_profiles_taste_check check (
  (fav_song is null or char_length(btrim(fav_song)) between 1 and 80) and mg_hobbies_ok(hobbies) and mg_tastes_ok(tastes));
grant update (fav_song, hobbies, tastes) on public.mg_profiles to authenticated;

-- 친구 목록에 취향 카드 (멀티프로필을 보여 주는 친구에게는 기본 프로필의 취향을 숨긴다)
drop function if exists public.mg_people();
create function public.mg_people()
returns table(id uuid, display_name text, avatar_url text, bio text, status text, last_seen_at timestamptz, created_at timestamptz,
              mood_icon text, mood_text text, mood_until timestamptz, fav_song text, hobbies text[], tastes jsonb)
language sql stable security definer set search_path = public as $$
  select p.id,
         coalesce(mp.display_name, p.display_name),
         case when mp.id is null then p.avatar_url else mp.avatar_url end,
         case when mp.id is null then p.bio else mp.bio end,
         p.status::text, p.last_seen_at, p.created_at,
         case when p.mood_until is null or p.mood_until > now() then p.mood_icon end,
         case when p.mood_until is null or p.mood_until > now() then p.mood_text end,
         p.mood_until,
         case when mp.id is null then p.fav_song end,
         case when mp.id is null then p.hobbies else '{}' end,
         case when mp.id is null then p.tastes else '{}' end
  from mg_profiles p
  left join mg_multi_members mm on mm.owner_id = p.id and mm.viewer_id = auth.uid()
  left join mg_multi_profiles mp on mp.id = mm.profile_id
  where mg_is_member(auth.uid())
  order by 2;
$$;
revoke execute on function public.mg_people() from public, anon;
grant execute on function public.mg_people() to authenticated;

-- 2) 방장 ------------------------------------------------------------------------
alter table public.mg_groups add column if not exists owner_id uuid references auth.users(id) on delete set null;
update public.mg_groups set owner_id = created_by where owner_id is null;
create index if not exists mg_groups_owner_idx on public.mg_groups(owner_id);
-- 봇 메시지 종류 추가
alter table public.mg_group_messages drop constraint if exists mg_group_messages_kind_check;
alter table public.mg_group_messages add constraint mg_group_messages_kind_check check (kind in ('msg', 'system', 'bot'));

create or replace function public.mg_group_create(p_name text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); gid uuid; ids uuid[];
begin
  if not mg_is_active(uid) then raise exception '이용이 허락된 뒤에 만들 수 있어요'; end if;
  select coalesce(array_agg(distinct m), '{}') into ids from unnest(p_members) m where m is not null and m <> uid;
  if cardinality(ids) < 2 then raise exception '나를 빼고 2명 이상 골라 주세요'; end if;
  if cardinality(ids) > 29 then raise exception '단톡방에는 30명까지 들어올 수 있어요'; end if;
  perform mg_group_check(uid, ids);
  if (select count(*) from mg_groups where created_by = uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception '단톡방을 너무 많이 만들고 있어요. 잠시 후 다시 해 주세요';
  end if;
  insert into mg_groups (name, created_by, owner_id) values (nullif(left(btrim(coalesce(p_name, '')), 30), ''), uid, uid) returning id into gid;
  insert into mg_group_members (group_id, user_id) select gid, x from unnest(ids || uid) x;
  perform mg_group_say(gid, uid, mg_group_names(array[uid]) || '이 ' || mg_group_names(ids) || '을 초대했어요');
  return gid;
end $$;

-- 방장이 나가면 가장 먼저 들어온 친구가 방장이 된다
create or replace function public.mg_group_leave(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); nxt uuid;
begin
  delete from mg_group_members where group_id = p_group and user_id = uid;
  if not found then return; end if;
  if not exists (select 1 from mg_group_members where group_id = p_group) then
    delete from mg_groups where id = p_group; return;
  end if;
  perform mg_group_say(p_group, uid, mg_group_names(array[uid]) || '이 나갔어요');
  if exists (select 1 from mg_groups where id = p_group and owner_id is not null and owner_id <> uid) then return; end if;
  select user_id into nxt from mg_group_members where group_id = p_group order by joined_at, user_id limit 1;
  update mg_groups set owner_id = nxt where id = p_group;
  perform mg_group_say(p_group, nxt, mg_group_names(array[nxt]) || '이 방장이 되었어요');
end $$;

create or replace function public.mg_group_kick(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if not exists (select 1 from mg_groups where id = p_group and owner_id = uid) then raise exception '방장만 내보낼 수 있어요'; end if;
  if p_user = uid then raise exception '나 자신은 내보낼 수 없어요. 나가기를 눌러 주세요'; end if;
  delete from mg_group_members where group_id = p_group and user_id = p_user;
  if not found then return; end if;
  perform mg_group_say(p_group, uid, '방장 ' || mg_group_names(array[uid]) || '이 ' || mg_group_names(array[p_user]) || '을 내보냈어요');
end $$;

create or replace function public.mg_group_owner(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if not exists (select 1 from mg_groups where id = p_group and owner_id = uid) then raise exception '방장만 넘길 수 있어요'; end if;
  if p_user = uid then return; end if;
  if not exists (select 1 from mg_group_members where group_id = p_group and user_id = p_user) then raise exception '단톡방에 있는 친구에게만 넘길 수 있어요'; end if;
  update mg_groups set owner_id = p_user where id = p_group;
  perform mg_group_say(p_group, uid, mg_group_names(array[uid]) || '이 ' || mg_group_names(array[p_user]) || '에게 방장을 넘겼어요');
end $$;

-- 목록에 방장과 봇 메시지(안 읽은 수에 포함)
drop function if exists public.mg_groups_list();
create function public.mg_groups_list()
returns table(id uuid, name text, members uuid[], last_body text, last_at timestamptz, last_from uuid, last_kind text, unread int, mentioned boolean, owner_id uuid)
language sql stable security definer set search_path = public as $$
  select g.id, g.name,
    (select array_agg(m.user_id order by m.joined_at) from mg_group_members m where m.group_id = g.id),
    case when l.body <> '' then l.body when l.image_path is not null then '사진' when l.file_path is not null then '파일: ' || l.file_name end,
    coalesce(l.created_at, me.joined_at), l.sender_id, l.kind,
    (select count(*)::int from mg_group_messages x where x.group_id = g.id and x.kind <> 'system'
       and (x.sender_id <> me.user_id or x.kind = 'bot') and x.created_at > me.last_read_at and x.created_at >= me.joined_at),
    exists (select 1 from mg_group_messages x where x.group_id = g.id and x.kind = 'msg' and me.user_id = any(x.mentions)
       and x.created_at > me.last_read_at and x.created_at >= me.joined_at),
    g.owner_id
  from mg_group_members me
  join mg_groups g on g.id = me.group_id
  left join lateral (select * from mg_group_messages x where x.group_id = g.id and x.created_at >= me.joined_at
                     order by x.created_at desc limit 1) l on true
  where me.user_id = auth.uid();
$$;

-- 3) 채팅봇 ----------------------------------------------------------------------
create table if not exists public.mg_group_bots (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.mg_groups(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 300),
  next_at timestamptz not null,
  repeat text not null default 'once' check (repeat in ('once', 'daily', 'weekly')),
  created_at timestamptz not null default now()
);
create index if not exists mg_group_bots_next_idx on public.mg_group_bots(next_at);
create index if not exists mg_group_bots_group_idx on public.mg_group_bots(group_id);
create index if not exists mg_group_bots_created_by_idx on public.mg_group_bots(created_by);
alter table public.mg_group_bots enable row level security;
revoke all on public.mg_group_bots from anon, authenticated;
grant select on public.mg_group_bots to authenticated;
create policy mg_group_bots_read on public.mg_group_bots for select to authenticated using (mg_in_group(group_id));

create or replace function public.mg_group_bot_add(p_group uuid, p_body text, p_at timestamptz, p_repeat text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); bid uuid;
begin
  if not mg_is_active(uid) then raise exception '이용이 허락된 뒤에 만들 수 있어요'; end if;
  if not exists (select 1 from mg_groups where id = p_group and owner_id = uid) then raise exception '방장만 채팅봇을 만들 수 있어요'; end if;
  if p_at is null or p_at < now() or p_at > now() + interval '366 days' then raise exception '지금부터 1년 안의 시각을 골라 주세요'; end if;
  if (select count(*) from mg_group_bots where group_id = p_group) >= 10 then raise exception '채팅봇은 한 방에 10개까지 만들 수 있어요'; end if;
  insert into mg_group_bots (group_id, created_by, body, next_at, repeat)
  values (p_group, uid, left(btrim(p_body), 300), p_at, coalesce(p_repeat, 'once')) returning id into bid;
  return bid;
end $$;
create or replace function public.mg_group_bot_del(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from mg_group_bots b using mg_groups g
  where b.id = p_id and g.id = b.group_id and g.owner_id = auth.uid();
  if not found then raise exception '방장만 지울 수 있어요'; end if;
end $$;
revoke execute on function public.mg_group_kick(uuid, uuid), public.mg_group_owner(uuid, uuid), public.mg_group_bot_add(uuid, text, timestamptz, text), public.mg_group_bot_del(uuid),
  public.mg_groups_list() from public, anon;
grant execute on function public.mg_group_kick(uuid, uuid), public.mg_group_owner(uuid, uuid), public.mg_group_bot_add(uuid, text, timestamptz, text), public.mg_group_bot_del(uuid),
  public.mg_groups_list() to authenticated;

-- 매분: 시간이 된 채팅봇 메시지를 보낸다 (보낸 사람 칸은 지금 방장, 화면에는 '정원 봇'으로 보임)
create or replace function public.mg_group_bot_tick() returns void
language plpgsql security definer set search_path = public as $$
declare r record; n timestamptz; who uuid;
begin
  for r in select * from mg_group_bots where next_at <= now() order by next_at limit 200 for update skip locked loop
    select coalesce(g.owner_id, r.created_by) into who from mg_groups g where g.id = r.group_id;
    insert into mg_group_messages (group_id, sender_id, kind, body) values (r.group_id, who, 'bot', r.body);
    if r.repeat = 'once' then
      delete from mg_group_bots where id = r.id;
    else
      n := r.next_at;
      while n <= now() loop n := n + case r.repeat when 'daily' then interval '1 day' else interval '7 days' end; end loop;
      update mg_group_bots set next_at = n where id = r.id;
    end if;
  end loop;
end $$;
revoke execute on function public.mg_group_bot_tick() from public, anon, authenticated;
select cron.schedule('mg-group-bots', '* * * * *', 'select public.mg_group_bot_tick()');

-- 4) 탈퇴: 방장 넘기기, 만든 채팅봇 삭제 --------------------------------------------
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  update mg_groups g set owner_id = (select m.user_id from mg_group_members m where m.group_id = g.id and m.user_id <> uid order by m.joined_at, m.user_id limit 1)
  where g.owner_id = uid;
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
