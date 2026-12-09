-- Memory Garden: 회의 (1:1 대화·단톡방에서 여는 회의)
-- · 회의 1개 = 제목 + 회의록(함께 고치는 글) + 안건·투표 목록
-- · 화상·음성 통화는 브라우저끼리 직접 연결(WebRTC)하고, 연결 신호만 'mg-m:<회의 id>' 실시간 채널로 주고받는다
--   (영상·음성은 서버에 저장하지 않음)
-- · 볼 수 있는 사람: 1:1 회의는 두 사람(차단한 사이면 안 보임), 단톡방 회의는 그 방에 있는 사람
-- · 쓰기는 모두 아래 함수로만 한다

create table if not exists public.mg_meetings (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.mg_groups(id) on delete cascade,
  a uuid references auth.users(id) on delete cascade,   -- 1:1 회의: 두 사람 (a < b)
  b uuid references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  minutes text not null default '' check (char_length(minutes) <= 10000),
  host uuid references auth.users(id) on delete set null,
  minutes_by uuid references auth.users(id) on delete set null,
  minutes_at timestamptz,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  check ((group_id is not null and a is null and b is null) or (group_id is null and a is not null and b is not null and a < b))
);
create index if not exists mg_meetings_group_idx on public.mg_meetings (group_id, started_at desc);
create index if not exists mg_meetings_pair_idx on public.mg_meetings (a, b, started_at desc);
-- 한 방에는 진행 중인 회의가 하나만
create unique index if not exists mg_meetings_live_group on public.mg_meetings (group_id) where ended_at is null and group_id is not null;
create unique index if not exists mg_meetings_live_pair on public.mg_meetings (a, b) where ended_at is null and group_id is null;

create table if not exists public.mg_meeting_items (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.mg_meetings(id) on delete cascade,
  kind text not null check (kind in ('agenda', 'vote')),
  body text not null check (char_length(body) between 1 and 200),
  options text[] check (options is null or (array_length(options, 1) between 2 and 6)),
  done boolean not null default false,       -- 안건: 끝남 / 투표: 마감
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists mg_meeting_items_idx on public.mg_meeting_items (meeting_id, created_at);

create table if not exists public.mg_meeting_votes (
  item_id uuid not null references public.mg_meeting_items(id) on delete cascade,
  meeting_id uuid not null references public.mg_meetings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  choice smallint not null check (choice between 0 and 5),
  voted_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
create index if not exists mg_meeting_votes_meeting_idx on public.mg_meeting_votes (meeting_id);

alter table public.mg_meetings enable row level security;
alter table public.mg_meeting_items enable row level security;
alter table public.mg_meeting_votes enable row level security;
revoke all on public.mg_meetings, public.mg_meeting_items, public.mg_meeting_votes from anon, authenticated;
grant select on public.mg_meetings, public.mg_meeting_items, public.mg_meeting_votes to authenticated;

-- 이 회의에 들어갈 수 있는지
create or replace function public.mg_meeting_ok(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from mg_meetings m
    where m.id = p_id and mg_is_active((select auth.uid()))
      and ((m.group_id is not null and mg_in_group(m.group_id))
        or (m.group_id is null and (select auth.uid()) in (m.a, m.b) and not mg_blocked_between(m.a, m.b))));
$$;
-- 'mg-m:<회의 id>' 꼴의 실시간 채널 이름이 내 회의인지
create or replace function public.mg_meeting_key_ok(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then mg_meeting_ok(p_key::uuid) else false end;
$$;

create policy mg_meetings_read on public.mg_meetings for select to authenticated using (mg_meeting_ok(id));
create policy mg_meeting_items_read on public.mg_meeting_items for select to authenticated using (mg_meeting_ok(meeting_id));
create policy mg_meeting_votes_read on public.mg_meeting_votes for select to authenticated using (mg_meeting_ok(meeting_id));

-- 회의 시작 (이미 진행 중이면 그 회의를 돌려준다)
create or replace function public.mg_meeting_start(p_group uuid, p_partner uuid, p_title text)
returns mg_meetings
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r mg_meetings; t text := trim(coalesce(p_title, ''));
  lo uuid; hi uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not mg_is_active(uid) then raise exception '지금은 회의를 열 수 없어요'; end if;
  if t = '' then t := '회의'; end if;
  if char_length(t) > 60 then raise exception '회의 제목은 60자까지 쓸 수 있어요'; end if;
  if (p_group is null) = (p_partner is null) then raise exception 'bad target'; end if;
  if (select count(*) from mg_meetings where host = uid and started_at > now() - interval '1 hour') >= 20 then
    raise exception '회의를 너무 자주 열었어요. 잠시 후 다시 해 주세요';
  end if;
  if p_group is not null then
    if not mg_in_group(p_group) then raise exception '이 단톡방에 있지 않아요'; end if;
    select * into r from mg_meetings where group_id = p_group and ended_at is null;
    if found then return r; end if;
    insert into mg_meetings(group_id, title, host) values (p_group, t, uid) returning * into r;
  else
    if p_partner = uid then raise exception 'bad target'; end if;
    if not exists (select 1 from mg_profiles where id = p_partner and status = 'active') then raise exception '회의를 열 수 없는 친구예요'; end if;
    if mg_blocked_between(uid, p_partner) then raise exception '차단한 사이에서는 회의를 열 수 없어요'; end if;
    lo := least(uid, p_partner); hi := greatest(uid, p_partner);
    select * into r from mg_meetings where a = lo and b = hi and group_id is null and ended_at is null;
    if found then return r; end if;
    insert into mg_meetings(a, b, title, host) values (lo, hi, t, uid) returning * into r;
  end if;
  return r;
end $$;

-- 방의 회의 목록 (진행 중 먼저, 최근 30개)
create or replace function public.mg_meetings_of(p_group uuid, p_partner uuid)
returns setof mg_meetings
language sql stable security invoker set search_path = public as $$
  select * from mg_meetings
  where (p_group is not null and group_id = p_group)
     or (p_group is null and group_id is null and a = least((select auth.uid()), p_partner) and b = greatest((select auth.uid()), p_partner))
  order by (ended_at is null) desc, started_at desc limit 30;
$$;

-- 회의 끝내기: 연 사람, 단톡방 방장, 1:1 은 두 사람 모두
create or replace function public.mg_meeting_end(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m mg_meetings;
begin
  select * into m from mg_meetings where id = p_id;
  if not found or not mg_meeting_ok(p_id) then raise exception '회의를 찾을 수 없어요'; end if;
  if m.ended_at is not null then return; end if;
  if not (m.host = uid or m.group_id is null
    or exists (select 1 from mg_groups g where g.id = m.group_id and g.owner_id = uid)) then
    raise exception '회의를 연 사람이나 방장만 끝낼 수 있어요';
  end if;
  update mg_meetings set ended_at = now() where id = p_id;
end $$;

-- 회의록 저장 (끝난 회의도 고칠 수 있음)
create or replace function public.mg_meeting_minutes(p_id uuid, p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not mg_meeting_ok(p_id) then raise exception '회의를 찾을 수 없어요'; end if;
  if char_length(coalesce(p_text, '')) > 10000 then raise exception '회의록은 10000자까지 쓸 수 있어요'; end if;
  update mg_meetings set minutes = coalesce(p_text, ''), minutes_by = auth.uid(), minutes_at = now() where id = p_id;
end $$;

-- 회의 제목 바꾸기
create or replace function public.mg_meeting_title(p_id uuid, p_title text) returns void
language plpgsql security definer set search_path = public as $$
declare t text := trim(coalesce(p_title, ''));
begin
  if not mg_meeting_ok(p_id) then raise exception '회의를 찾을 수 없어요'; end if;
  if t = '' or char_length(t) > 60 then raise exception '회의 제목은 1~60자로 써 주세요'; end if;
  update mg_meetings set title = t where id = p_id;
end $$;

-- 안건·투표 추가
create or replace function public.mg_meeting_item_add(p_id uuid, p_kind text, p_body text, p_options text[] default null)
returns mg_meeting_items
language plpgsql security definer set search_path = public as $$
declare r mg_meeting_items; b text := trim(coalesce(p_body, '')); opts text[];
begin
  if not mg_meeting_ok(p_id) then raise exception '회의를 찾을 수 없어요'; end if;
  if p_kind not in ('agenda', 'vote') then raise exception 'bad kind'; end if;
  if b = '' or char_length(b) > 200 then raise exception '내용은 1~200자로 써 주세요'; end if;
  if (select count(*) from mg_meeting_items where meeting_id = p_id) >= 60 then raise exception '안건과 투표는 회의 하나에 60개까지예요'; end if;
  if p_kind = 'vote' then
    select array_agg(left(trim(o), 40)) into opts from unnest(p_options) o where trim(o) <> '';
    if opts is null or array_length(opts, 1) < 2 or array_length(opts, 1) > 6 then raise exception '투표 선택지는 2~6개로 써 주세요'; end if;
  end if;
  insert into mg_meeting_items(meeting_id, kind, body, options, created_by)
  values (p_id, p_kind, b, opts, auth.uid()) returning * into r;
  return r;
end $$;

-- 안건 끝냄 표시 / 투표 마감 (투표 마감은 만든 사람·회의 연 사람만)
create or replace function public.mg_meeting_item_done(p_item uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare it mg_meeting_items; m mg_meetings;
begin
  select * into it from mg_meeting_items where id = p_item;
  if not found or not mg_meeting_ok(it.meeting_id) then raise exception '항목을 찾을 수 없어요'; end if;
  select * into m from mg_meetings where id = it.meeting_id;
  if it.kind = 'vote' and auth.uid() is distinct from it.created_by and auth.uid() is distinct from m.host then
    raise exception '투표를 만든 사람이나 회의를 연 사람만 마감할 수 있어요';
  end if;
  update mg_meeting_items set done = coalesce(p_done, false) where id = p_item;
end $$;

-- 안건·투표 지우기 (만든 사람·회의 연 사람)
create or replace function public.mg_meeting_item_del(p_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare it mg_meeting_items; m mg_meetings;
begin
  select * into it from mg_meeting_items where id = p_item;
  if not found or not mg_meeting_ok(it.meeting_id) then raise exception '항목을 찾을 수 없어요'; end if;
  select * into m from mg_meetings where id = it.meeting_id;
  if auth.uid() is distinct from it.created_by and auth.uid() is distinct from m.host then
    raise exception '만든 사람이나 회의를 연 사람만 지울 수 있어요';
  end if;
  delete from mg_meeting_items where id = p_item;
end $$;

-- 투표하기 (같은 사람은 한 표, 다시 고르면 바뀜, 같은 걸 다시 고르면 취소)
create or replace function public.mg_meeting_vote(p_item uuid, p_choice int) returns void
language plpgsql security definer set search_path = public as $$
declare it mg_meeting_items; uid uuid := auth.uid();
begin
  select * into it from mg_meeting_items where id = p_item;
  if not found or not mg_meeting_ok(it.meeting_id) then raise exception '투표를 찾을 수 없어요'; end if;
  if it.kind <> 'vote' then raise exception 'not a vote'; end if;
  if it.done then raise exception '마감된 투표예요'; end if;
  if p_choice is null or p_choice < 0 or p_choice >= array_length(it.options, 1) then raise exception 'bad choice'; end if;
  if exists (select 1 from mg_meeting_votes where item_id = p_item and user_id = uid and choice = p_choice) then
    delete from mg_meeting_votes where item_id = p_item and user_id = uid;
  else
    insert into mg_meeting_votes(item_id, meeting_id, user_id, choice) values (p_item, it.meeting_id, uid, p_choice)
    on conflict (item_id, user_id) do update set choice = excluded.choice, voted_at = now();
  end if;
end $$;

revoke execute on function public.mg_meeting_ok(uuid), public.mg_meeting_key_ok(text),
  public.mg_meeting_start(uuid, uuid, text), public.mg_meetings_of(uuid, uuid), public.mg_meeting_end(uuid),
  public.mg_meeting_minutes(uuid, text), public.mg_meeting_title(uuid, text),
  public.mg_meeting_item_add(uuid, text, text, text[]), public.mg_meeting_item_done(uuid, boolean),
  public.mg_meeting_item_del(uuid), public.mg_meeting_vote(uuid, int) from public, anon;
grant execute on function public.mg_meeting_ok(uuid), public.mg_meeting_key_ok(text),
  public.mg_meeting_start(uuid, uuid, text), public.mg_meetings_of(uuid, uuid), public.mg_meeting_end(uuid),
  public.mg_meeting_minutes(uuid, text), public.mg_meeting_title(uuid, text),
  public.mg_meeting_item_add(uuid, text, text, text[]), public.mg_meeting_item_done(uuid, boolean),
  public.mg_meeting_item_del(uuid), public.mg_meeting_vote(uuid, int) to authenticated;

-- 실시간: 회의 변경을 그 회의에 들어갈 수 있는 사람에게 (RLS 적용)
alter publication supabase_realtime add table public.mg_meetings;
alter publication supabase_realtime add table public.mg_meeting_items;
alter publication supabase_realtime add table public.mg_meeting_votes;

-- 실시간 채널 권한에 회의 채널('mg-m:<회의 id>') 추가: 통화 연결 신호와 참여자 표시
drop policy if exists mg_rt_read on realtime.messages;
create policy mg_rt_read on realtime.messages for select to authenticated using (
  exists (select 1 from public.mg_profiles where id = (select auth.uid()) and status <> 'suspended')
  and ((realtime.topic() = 'mg-garden')
    or (realtime.topic() like 'mg-dm:%' and (select auth.uid())::text = any (string_to_array(substr(realtime.topic(), 7), '_')))
    or (realtime.topic() like 'mg-g:%' and public.mg_group_key_ok('g-' || substr(realtime.topic(), 6)))
    or (realtime.topic() like 'mg-m:%' and public.mg_meeting_key_ok(substr(realtime.topic(), 6)))));
drop policy if exists mg_rt_write on realtime.messages;
create policy mg_rt_write on realtime.messages for insert to authenticated with check (
  exists (select 1 from public.mg_profiles where id = (select auth.uid()))
  and ((realtime.topic() = 'mg-garden')
    or (realtime.topic() like 'mg-dm:%' and (select auth.uid())::text = any (string_to_array(substr(realtime.topic(), 7), '_')))
    or (realtime.topic() like 'mg-g:%' and public.mg_group_key_ok('g-' || substr(realtime.topic(), 6)))
    or (realtime.topic() like 'mg-m:%' and public.mg_meeting_key_ok(substr(realtime.topic(), 6)))));

-- 진행 중인 채로 12시간 넘게 둔 회의는 자동으로 끝낸다
select cron.schedule('mg-meeting-autoend', '17 * * * *',
  $$update public.mg_meetings set ended_at = now() where ended_at is null and started_at < now() - interval '12 hours'$$);
