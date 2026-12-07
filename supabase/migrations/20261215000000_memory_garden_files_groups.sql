-- Memory Garden: 대화방 파일 보내기 + 단톡방
-- 파일은 비공개 저장소(mg-chat)에 올리고, 볼 때는 1시간짜리 서명 주소로 내려받는다.
-- 사진·소리·영상이 아닌 파일은 모두 application/octet-stream 으로만 올릴 수 있어서
-- 저장소 주소에서 웹페이지(HTML 등)로 열리지 않고 항상 내려받기만 된다.

-- 1) 저장소: 25MB 까지, 정해진 종류만 ------------------------------------------
update storage.buckets set file_size_limit = 26214400,
  allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png', 'image/gif',
    'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/webm',
    'video/mp4', 'video/webm', 'video/quicktime', 'application/octet-stream']
where id = 'mg-chat';

-- 2) 1:1 대화에 파일 칸 ---------------------------------------------------------
alter table public.mg_messages
  add column if not exists file_path text,
  add column if not exists file_name text,
  add column if not exists file_size bigint,
  add column if not exists file_type text;
alter table public.mg_messages drop constraint if exists mg_messages_body_check;
alter table public.mg_messages add constraint mg_messages_body_check
  check (char_length(body) <= 1000 and (char_length(body) >= 1 or image_path is not null or file_path is not null));
alter table public.mg_messages drop constraint if exists mg_messages_file_check;
alter table public.mg_messages add constraint mg_messages_file_check check (file_path is null or (
  file_path like sender_id::text || '/' || recipient_id::text || '/%' and file_path ~ '^[0-9a-f-]+/[0-9a-f-]+/[A-Za-z0-9._-]+$'
  and char_length(file_name) between 1 and 200 and file_size between 1 and 26214400 and char_length(coalesce(file_type, '')) <= 100));
grant insert (file_path, file_name, file_size, file_type) on public.mg_messages to authenticated;

-- 3) 단톡방 ----------------------------------------------------------------------
create table if not exists public.mg_groups (
  id uuid primary key default gen_random_uuid(),
  name text check (name is null or char_length(name) between 1 and 30),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.mg_group_members (
  group_id uuid not null references public.mg_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create table if not exists public.mg_group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.mg_groups(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'msg' check (kind in ('msg', 'system')),
  body text not null default '',
  image_path text, image_w int check (image_w between 1 and 4096), image_h int check (image_h between 1 and 4096),
  file_path text, file_name text, file_size bigint, file_type text,
  created_at timestamptz not null default now(),
  check (char_length(body) <= 1000 and (kind = 'system' or char_length(body) >= 1 or image_path is not null or file_path is not null)),
  -- 사진·파일 경로는 반드시 보낸사람/g-단톡방/ 으로 시작
  check (image_path is null or (image_path like sender_id::text || '/g-' || group_id::text || '/%' and image_path ~ '^[0-9a-f-]+/g-[0-9a-f-]+/[A-Za-z0-9._-]+$')),
  check (file_path is null or (file_path like sender_id::text || '/g-' || group_id::text || '/%' and file_path ~ '^[0-9a-f-]+/g-[0-9a-f-]+/[A-Za-z0-9._-]+$'
    and char_length(file_name) between 1 and 200 and file_size between 1 and 26214400 and char_length(coalesce(file_type, '')) <= 100))
);
create index if not exists mg_group_members_user_idx on public.mg_group_members(user_id);
create index if not exists mg_groups_created_by_idx on public.mg_groups(created_by);
create index if not exists mg_group_messages_group_idx on public.mg_group_messages(group_id, created_at desc);
create index if not exists mg_group_messages_sender_idx on public.mg_group_messages(sender_id, created_at desc);

alter table public.mg_groups enable row level security;
alter table public.mg_group_members enable row level security;
alter table public.mg_group_messages enable row level security;
revoke all on public.mg_groups, public.mg_group_members, public.mg_group_messages from anon, authenticated;
grant select on public.mg_groups, public.mg_group_members to authenticated;
grant select, delete on public.mg_group_messages to authenticated;
grant insert (group_id, sender_id, body, image_path, image_w, image_h, file_path, file_name, file_size, file_type) on public.mg_group_messages to authenticated;

-- 내가 이 단톡방에 있는지 / 언제 들어왔는지 (들어오기 전 대화는 보이지 않는다)
create or replace function public.mg_in_group(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mg_group_members where group_id = p_group and user_id = (select auth.uid()));
$$;
create or replace function public.mg_group_since(p_group uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select joined_at from mg_group_members where group_id = p_group and user_id = (select auth.uid());
$$;
-- 'g-<단톡방 id>' 꼴의 이름(저장소 폴더, 실시간 채널)이 내 단톡방인지
create or replace function public.mg_group_key_ok(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_key ~ '^g-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then mg_in_group(substr(p_key, 3)::uuid) else false end;
$$;
revoke execute on function public.mg_in_group(uuid), public.mg_group_since(uuid), public.mg_group_key_ok(text) from public, anon;
grant execute on function public.mg_in_group(uuid), public.mg_group_since(uuid), public.mg_group_key_ok(text) to authenticated;

create policy mg_groups_read on public.mg_groups for select to authenticated using (mg_in_group(id));
create policy mg_group_members_read on public.mg_group_members for select to authenticated using (mg_in_group(group_id));
create policy mg_group_messages_read on public.mg_group_messages for select to authenticated
  using (created_at >= mg_group_since(group_id));
create policy mg_group_messages_insert on public.mg_group_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and kind = 'msg' and mg_in_group(group_id) and mg_is_active(sender_id));
create policy mg_group_messages_delete on public.mg_group_messages for delete to authenticated
  using (sender_id = (select auth.uid()) and kind = 'msg');

-- 도배 방지에 단톡방도 넣는다
create or replace function public.mg_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'mg_messages' then
    if (select count(*) from mg_messages where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 40 then
      raise exception '메시지를 너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요';
    end if;
  elsif tg_table_name = 'mg_group_messages' then
    if new.kind = 'msg' and (select count(*) from mg_group_messages where sender_id = new.sender_id and kind = 'msg' and created_at > now() - interval '1 minute') >= 40 then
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
drop trigger if exists mg_group_messages_rate on public.mg_group_messages;
create trigger mg_group_messages_rate before insert on public.mg_group_messages for each row execute function public.mg_rate_limit();

-- 단톡방 함수 -------------------------------------------------------------------
create or replace function public.mg_group_say(p_group uuid, p_uid uuid, p_body text) returns void
language sql security definer set search_path = public as $$
  insert into mg_group_messages (group_id, sender_id, kind, body) values (p_group, p_uid, 'system', left(p_body, 1000));
$$;
create or replace function public.mg_group_names(p_ids uuid[]) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(display_name || '님', ', ' order by display_name) from mg_profiles where id = any(p_ids);
$$;
-- 초대할 수 있는 사람인지 (이용 중인 계정, 나와 차단 관계가 아님)
create or replace function public.mg_group_check(p_uid uuid, p_ids uuid[]) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if exists (select 1 from unnest(p_ids) m where not mg_is_active(m)
      or exists (select 1 from mg_blocks where (blocker = p_uid and blocked = m) or (blocker = m and blocked = p_uid))) then
    raise exception '초대할 수 없는 친구가 있어요';
  end if;
end $$;
revoke execute on function public.mg_group_say(uuid, uuid, text), public.mg_group_names(uuid[]), public.mg_group_check(uuid, uuid[]) from public, anon, authenticated;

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
  insert into mg_groups (name, created_by) values (nullif(left(btrim(coalesce(p_name, '')), 30), ''), uid) returning id into gid;
  insert into mg_group_members (group_id, user_id) select gid, x from unnest(ids || uid) x;
  perform mg_group_say(gid, uid, mg_group_names(array[uid]) || '이 ' || mg_group_names(ids) || '을 초대했어요');
  return gid;
end $$;

create or replace function public.mg_group_invite(p_group uuid, p_members uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ids uuid[];
begin
  if not mg_is_active(uid) then raise exception '이용이 허락된 뒤에 초대할 수 있어요'; end if;
  if not mg_in_group(p_group) then raise exception '단톡방을 찾을 수 없어요'; end if;
  select coalesce(array_agg(distinct m), '{}') into ids from unnest(p_members) m
    where m is not null and not exists (select 1 from mg_group_members g where g.group_id = p_group and g.user_id = m);
  if cardinality(ids) = 0 then return; end if;
  if (select count(*) from mg_group_members where group_id = p_group) + cardinality(ids) > 30 then
    raise exception '단톡방에는 30명까지 들어올 수 있어요';
  end if;
  perform mg_group_check(uid, ids);
  insert into mg_group_members (group_id, user_id) select p_group, x from unnest(ids) x;
  perform mg_group_say(p_group, uid, mg_group_names(array[uid]) || '이 ' || mg_group_names(ids) || '을 초대했어요');
end $$;

create or replace function public.mg_group_leave(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  delete from mg_group_members where group_id = p_group and user_id = uid;
  if not found then return; end if;
  if exists (select 1 from mg_group_members where group_id = p_group) then
    perform mg_group_say(p_group, uid, mg_group_names(array[uid]) || '이 나갔어요');
  else
    delete from mg_groups where id = p_group;
  end if;
end $$;

create or replace function public.mg_group_rename(p_group uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n text := nullif(left(btrim(coalesce(p_name, '')), 30), '');
begin
  if not mg_is_active(uid) then raise exception '이용이 허락된 뒤에 바꿀 수 있어요'; end if;
  if not mg_in_group(p_group) then raise exception '단톡방을 찾을 수 없어요'; end if;
  update mg_groups set name = n where id = p_group;
  perform mg_group_say(p_group, uid, mg_group_names(array[uid]) || case when n is null then '이 방 이름을 지웠어요' else '이 방 이름을 ''' || n || '''(으)로 바꿨어요' end);
end $$;

create or replace function public.mg_group_read(p_group uuid) returns void
language sql security definer set search_path = public as $$
  update mg_group_members set last_read_at = now() where group_id = p_group and user_id = auth.uid();
$$;

-- 내 단톡방 목록: 멤버, 마지막 메시지, 안 읽은 수
create or replace function public.mg_groups_list()
returns table(id uuid, name text, members uuid[], last_body text, last_at timestamptz, last_from uuid, last_kind text, unread int)
language sql stable security definer set search_path = public as $$
  select g.id, g.name,
    (select array_agg(m.user_id order by m.joined_at) from mg_group_members m where m.group_id = g.id),
    case when l.body <> '' then l.body when l.image_path is not null then '사진' when l.file_path is not null then '파일: ' || l.file_name end,
    coalesce(l.created_at, me.joined_at), l.sender_id, l.kind,
    (select count(*)::int from mg_group_messages x where x.group_id = g.id and x.kind = 'msg'
       and x.sender_id <> me.user_id and x.created_at > me.last_read_at and x.created_at >= me.joined_at)
  from mg_group_members me
  join mg_groups g on g.id = me.group_id
  left join lateral (select * from mg_group_messages x where x.group_id = g.id and x.created_at >= me.joined_at
                     order by x.created_at desc limit 1) l on true
  where me.user_id = auth.uid();
$$;

revoke execute on function public.mg_group_create(text, uuid[]), public.mg_group_invite(uuid, uuid[]), public.mg_group_leave(uuid),
  public.mg_group_rename(uuid, text), public.mg_group_read(uuid), public.mg_groups_list() from public, anon;
grant execute on function public.mg_group_create(text, uuid[]), public.mg_group_invite(uuid, uuid[]), public.mg_group_leave(uuid),
  public.mg_group_rename(uuid, text), public.mg_group_read(uuid), public.mg_groups_list() to authenticated;

-- 4) 저장소 권한: 단톡방 폴더(보낸사람/g-단톡방/파일)는 그 방 사람만 ------------------
drop policy if exists mg_chat_select on storage.objects;
create policy mg_chat_select on storage.objects for select to authenticated
  using (bucket_id = 'mg-chat' and ((select auth.uid())::text in ((storage.foldername(name))[1], (storage.foldername(name))[2])
    or public.mg_group_key_ok((storage.foldername(name))[2])));
drop policy if exists mg_chat_insert on storage.objects;
create policy mg_chat_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'mg-chat' and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] <> (select auth.uid())::text
    and ((storage.foldername(name))[2] not like 'g-%' or public.mg_group_key_ok((storage.foldername(name))[2])));

-- 5) 실시간: 단톡방 채널 'mg-g:<id>' (입력 중·읽음 표시) ---------------------------
drop policy if exists mg_rt_read on realtime.messages;
create policy mg_rt_read on realtime.messages for select to authenticated using (
  exists (select 1 from public.mg_profiles where id = (select auth.uid()))
  and ((realtime.topic() = 'mg-garden')
    or (realtime.topic() like 'mg-dm:%' and (select auth.uid())::text = any (string_to_array(substr(realtime.topic(), 7), '_')))
    or (realtime.topic() like 'mg-g:%' and public.mg_group_key_ok('g-' || substr(realtime.topic(), 6)))));
drop policy if exists mg_rt_write on realtime.messages;
create policy mg_rt_write on realtime.messages for insert to authenticated with check (
  exists (select 1 from public.mg_profiles where id = (select auth.uid()))
  and ((realtime.topic() = 'mg-garden')
    or (realtime.topic() like 'mg-dm:%' and (select auth.uid())::text = any (string_to_array(substr(realtime.topic(), 7), '_')))
    or (realtime.topic() like 'mg-g:%' and public.mg_group_key_ok('g-' || substr(realtime.topic(), 6)))));
alter publication supabase_realtime add table public.mg_group_messages;

-- 6) 대화 목록 미리보기·신고 증거에 파일 -----------------------------------------
create or replace function public.mg_conversations()
returns table(partner_id uuid, last_body text, last_at timestamptz, last_from_me boolean, unread integer)
language sql stable security definer set search_path = public as $$
  with mine as (
    select case when sender_id = auth.uid() then recipient_id else sender_id end as partner,
           case when body <> '' then body when image_path is not null then '사진' else '파일: ' || file_name end as body,
           created_at, sender_id = auth.uid() as from_me,
           (recipient_id = auth.uid() and read_at is null) as is_unread
    from mg_messages where sender_id = auth.uid() or recipient_id = auth.uid()
  )
  select distinct on (partner) partner, body, created_at, from_me,
    (select count(*)::int from mine m2 where m2.partner = mine.partner and m2.is_unread)
  from mine order by partner, created_at desc;
$$;

create or replace function public.mg_report(p_target uuid, p_reason text, p_detail text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_target is null or p_target = uid then raise exception '신고할 수 없는 상대예요'; end if;
  if not exists (select 1 from mg_profiles where id = p_target) then raise exception '없는 사용자예요'; end if;
  if (select count(*) from mg_reports where reporter_id = uid and created_at > now() - interval '1 day') >= 10 then
    raise exception '오늘은 더 신고할 수 없어요. 내일 다시 시도해 주세요';
  end if;
  if exists (select 1 from mg_reports where reporter_id = uid and target_id = p_target and status <> 'closed' and created_at > now() - interval '1 hour') then
    raise exception '이미 신고했어요. 확인 중이에요';
  end if;
  insert into mg_reports (reporter_id, target_id, reason, detail, evidence)
  select uid, p_target, p_reason, nullif(btrim(left(p_detail, 500)), ''),
    coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from', m.sender_id, 'body', m.body, 'image', m.image_path, 'file', m.file_name, 'group', m.grp, 'at', m.created_at) order by m.created_at)
      from ((select id, sender_id, body, image_path, file_name, null::uuid as grp, created_at from mg_messages
             where (sender_id = uid and recipient_id = p_target) or (sender_id = p_target and recipient_id = uid)
             order by created_at desc limit 20)
            union all
            -- 함께 있는 단톡방에서 상대가 보낸 메시지 (내가 볼 수 있었던 것만)
            (select x.id, x.sender_id, x.body, x.image_path, x.file_name, x.group_id, x.created_at from mg_group_messages x
             join mg_group_members me on me.group_id = x.group_id and me.user_id = uid
             where x.sender_id = p_target and x.kind = 'msg' and x.created_at >= me.joined_at
             order by x.created_at desc limit 20)) m), '[]');
end $$;

-- 7) 탈퇴: 단톡방에서 나가고 보낸 메시지를 지운다 -----------------------------------
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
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
