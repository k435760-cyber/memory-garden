-- Memory Garden: 게시물 · 숏폼 · 자세한 프로필 · 비공개 계정과 팔로우 요청 · 알림
-- 1) 프로필: 생일(월-일), 사는 곳, 하는 일, 링크, 비공개 계정
-- 2) 비공개 계정은 팔로우 요청을 받고 수락해야 팔로우된다 (게시물은 팔로워만)
-- 3) 게시물(사진 10장까지)·숏폼(60초·50MB 영상), 글마다 공개 범위: 전체 회원 / 팔로워만 / 친한 친구만
-- 4) 좋아요 · 댓글(답글) · 저장 · 해시태그
-- 5) 알림: 팔로우 · 팔로우 요청/수락 · 좋아요 · 댓글 · 답글 (실시간)

-- 1) 프로필 ------------------------------------------------------------------
alter table public.mg_profiles add column if not exists is_private boolean not null default false;
alter table public.mg_profiles add column if not exists birthday text;
alter table public.mg_profiles add column if not exists location text;
alter table public.mg_profiles add column if not exists job text;
alter table public.mg_profiles add column if not exists link text;
alter table public.mg_profiles drop constraint if exists mg_profiles_birthday_check;
alter table public.mg_profiles add constraint mg_profiles_birthday_check check (birthday is null or birthday ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');
alter table public.mg_profiles drop constraint if exists mg_profiles_location_check;
alter table public.mg_profiles add constraint mg_profiles_location_check check (location is null or char_length(location) between 1 and 30);
alter table public.mg_profiles drop constraint if exists mg_profiles_job_check;
alter table public.mg_profiles add constraint mg_profiles_job_check check (job is null or char_length(job) between 1 and 30);
alter table public.mg_profiles drop constraint if exists mg_profiles_link_check;
alter table public.mg_profiles add constraint mg_profiles_link_check check (link is null or link ~ '^https?://[^\s<>"''`]{3,200}$');
grant update (is_private, birthday, location, job, link) on public.mg_profiles to authenticated;

create or replace function public.mg_is_private(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_private from mg_profiles where id = p_id), false);
$$;
revoke execute on function public.mg_is_private(uuid) from public, anon;
grant execute on function public.mg_is_private(uuid) to authenticated;

drop function if exists public.mg_people();
create function public.mg_people()
returns table(id uuid, display_name text, avatar_url text, bio text, status text, last_seen_at timestamptz, created_at timestamptz,
              mood_icon text, mood_text text, mood_until timestamptz, fav_song text, hobbies text[], tastes jsonb, cover text,
              is_private boolean, birthday text, location text, job text, link text)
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
         case when mp.id is null then p.tastes else '{}' end,
         case when mp.id is null then p.cover end,
         p.is_private,
         case when mp.id is null then p.birthday end,
         case when mp.id is null then p.location end,
         case when mp.id is null then p.job end,
         case when mp.id is null then p.link end
  from mg_profiles p
  left join mg_multi_members mm on mm.owner_id = p.id and mm.viewer_id = auth.uid()
  left join mg_multi_profiles mp on mp.id = mm.profile_id
  where mg_is_member(auth.uid())
  order by 2;
$$;
revoke execute on function public.mg_people() from public, anon;
grant execute on function public.mg_people() to authenticated;

-- 2) 팔로우 요청 ----------------------------------------------------------------
-- 비공개 계정은 바로 팔로우할 수 없다 (요청 → 수락)
drop policy if exists mg_follows_insert on public.mg_follows;
create policy mg_follows_insert on public.mg_follows for insert to authenticated
  with check (follower = (select auth.uid()) and mg_is_active(follower) and mg_is_member(followee)
              and not mg_blocked_between(follower, followee) and not mg_is_private(followee));

create table if not exists public.mg_follow_requests (
  requester uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (requester, target),
  check (requester <> target)
);
comment on table public.mg_follow_requests is 'Memory Garden: 비공개 계정에 보낸 팔로우 요청. 보낸 사람과 받은 사람만 봄.';
create index if not exists mg_follow_requests_target_idx on public.mg_follow_requests(target);
alter table public.mg_follow_requests enable row level security;
revoke all on public.mg_follow_requests from anon, authenticated;
grant select, delete on public.mg_follow_requests to authenticated;
grant insert (target) on public.mg_follow_requests to authenticated;
create policy mg_freq_read on public.mg_follow_requests for select to authenticated
  using ((select auth.uid()) in (requester, target));
create policy mg_freq_insert on public.mg_follow_requests for insert to authenticated
  with check (requester = (select auth.uid()) and mg_is_active(requester) and mg_is_member(target)
              and not mg_blocked_between(requester, target) and mg_is_private(target)
              and not exists (select 1 from mg_follows f where f.follower = requester and f.followee = target));
create policy mg_freq_delete on public.mg_follow_requests for delete to authenticated
  using ((select auth.uid()) in (requester, target));
create policy mg_not_suspended on public.mg_follow_requests as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));

-- 3) 게시물 ------------------------------------------------------------------
create table if not exists public.mg_posts (
  id uuid primary key default gen_random_uuid(),
  author uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null default 'post' check (kind in ('post', 'short')),
  body text not null default '' check (char_length(body) <= 2200),
  media text[] not null default '{}',
  poster text,
  duration real check (duration is null or (duration > 0 and duration <= 61)),
  visibility text not null default 'all' check (visibility in ('all', 'followers', 'close')),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  check (cardinality(media) <= 10),
  check (kind <> 'short' or cardinality(media) = 1),
  check (cardinality(media) > 0 or char_length(btrim(body)) > 0)
);
comment on table public.mg_posts is 'Memory Garden: 게시물과 숏폼. 공개 범위(전체 회원/팔로워/친한 친구)와 비공개 계정·차단에 따라 보임.';
create index if not exists mg_posts_author_idx on public.mg_posts(author, created_at desc);
create index if not exists mg_posts_created_idx on public.mg_posts(created_at desc);
create index if not exists mg_posts_tags_idx on public.mg_posts using gin(tags);
create index if not exists mg_posts_media_idx on public.mg_posts using gin(media);
create index if not exists mg_posts_poster_idx on public.mg_posts(poster) where poster is not null;

-- 이 게시물을 지금 사람이 볼 수 있는가
create or replace function public.mg_can_see_post(p_author uuid, p_vis text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then false
    when auth.uid() = p_author then true
    when not mg_is_member(auth.uid()) or mg_is_suspended() or not mg_is_active(p_author) or mg_blocked_between(auth.uid(), p_author) then false
    when p_vis = 'close' then exists (select 1 from mg_close_friends c where c.owner = p_author and c.friend = auth.uid())
    when p_vis = 'followers' or mg_is_private(p_author) then exists (select 1 from mg_follows f where f.follower = auth.uid() and f.followee = p_author)
    else true end;
$$;
revoke execute on function public.mg_can_see_post(uuid, text) from public, anon;
grant execute on function public.mg_can_see_post(uuid, text) to authenticated;

-- 글 확인: 파일 경로는 '작성자/이름.확장자', 해시태그는 본문에서 뽑는다
create or replace function public.mg_posts_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare m text; img text := '^' || new.author::text || '/[a-z0-9-]{6,60}\.(jpg|webp|png)$';
begin
  if tg_op = 'UPDATE' then
    new.id := old.id; new.author := old.author; new.kind := old.kind; new.media := old.media;
    new.poster := old.poster; new.duration := old.duration; new.created_at := old.created_at;
    if new.body is distinct from old.body then new.edited_at := now(); end if;
  else
    if not mg_is_active(new.author) then raise exception '이용이 허락된 뒤에 올릴 수 있어요'; end if;
    if (select count(*) from mg_posts where author = new.author and created_at > now() - interval '1 day') >= 30 then
      raise exception '오늘은 게시물을 더 올릴 수 없어요';
    end if;
    foreach m in array new.media loop
      if new.kind = 'short' then
        if m !~ ('^' || new.author::text || '/[a-z0-9-]{6,60}\.(mp4|webm|mov)$') then raise exception '올릴 수 없는 영상 경로예요'; end if;
      elsif m !~ img then raise exception '올릴 수 없는 사진 경로예요';
      end if;
    end loop;
    if new.poster is not null and (new.kind <> 'short' or new.poster !~ img) then raise exception '올릴 수 없는 표지 경로예요'; end if;
    if new.kind = 'post' then new.duration := null; end if;
  end if;
  new.body := btrim(new.body);
  new.tags := coalesce((select array_agg(t) from (
      select distinct lower(x[1]) t from regexp_matches(new.body, '#([0-9A-Za-z가-힣_]{1,30})', 'g') x limit 20) s), '{}');
  return new;
end $$;
revoke execute on function public.mg_posts_check() from public, anon, authenticated;
drop trigger if exists mg_posts_check on public.mg_posts;
create trigger mg_posts_check before insert or update on public.mg_posts for each row execute function public.mg_posts_check();

alter table public.mg_posts enable row level security;
revoke all on public.mg_posts from anon, authenticated;
grant select, delete on public.mg_posts to authenticated;
grant insert (kind, body, media, poster, duration, visibility) on public.mg_posts to authenticated;
grant update (body, visibility) on public.mg_posts to authenticated;
create policy mg_posts_read on public.mg_posts for select to authenticated using (mg_can_see_post(author, visibility));
create policy mg_posts_insert on public.mg_posts for insert to authenticated with check (author = (select auth.uid()));
create policy mg_posts_update on public.mg_posts for update to authenticated
  using (author = (select auth.uid())) with check (author = (select auth.uid()));
create policy mg_posts_delete on public.mg_posts for delete to authenticated
  using (author = (select auth.uid()) or (select public.mg_is_admin()));
create policy mg_not_suspended on public.mg_posts as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));

-- 지운 게시물의 파일은 '지울 파일' 목록으로 (작성자의 앱이 저장소에서 지움). 관리자가 지우면 기록
alter table public.mg_file_trash add column if not exists bucket text not null default 'mg-chat';
create or replace function public.mg_posts_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into mg_file_trash (path, owner, bucket)
  select p, old.author, 'mg-posts' from unnest(old.media || coalesce(array[old.poster], '{}')) p where p is not null
  on conflict (path) do nothing;
  if auth.uid() is not null and auth.uid() <> old.author and exists (select 1 from mg_admins where user_id = auth.uid()) then
    insert into mg_admin_actions (admin_id, target_id, action, note) values (auth.uid(), old.author, 'delete_post', old.id::text);
  end if;
  return old;
end $$;
revoke execute on function public.mg_posts_gone() from public, anon, authenticated;
drop trigger if exists mg_posts_gone on public.mg_posts;
create trigger mg_posts_gone after delete on public.mg_posts for each row execute function public.mg_posts_gone();

-- 4) 좋아요 · 댓글 · 저장 ------------------------------------------------------
create table if not exists public.mg_post_likes (
  post_id uuid not null references public.mg_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists mg_post_likes_user_idx on public.mg_post_likes(user_id);
alter table public.mg_post_likes enable row level security;
revoke all on public.mg_post_likes from anon, authenticated;
grant select, delete on public.mg_post_likes to authenticated;
grant insert (post_id) on public.mg_post_likes to authenticated;
create policy mg_likes_read on public.mg_post_likes for select to authenticated
  using (exists (select 1 from mg_posts p where p.id = post_id) and not mg_blocked_between((select auth.uid()), user_id));
create policy mg_likes_insert on public.mg_post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and mg_is_active(user_id) and exists (select 1 from mg_posts p where p.id = post_id));
create policy mg_likes_delete on public.mg_post_likes for delete to authenticated using (user_id = (select auth.uid()));
create policy mg_not_suspended on public.mg_post_likes as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));

create table if not exists public.mg_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.mg_posts(id) on delete cascade,
  author uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parent_id uuid references public.mg_post_comments(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists mg_post_comments_post_idx on public.mg_post_comments(post_id, created_at);
create index if not exists mg_post_comments_author_idx on public.mg_post_comments(author);
create index if not exists mg_post_comments_parent_idx on public.mg_post_comments(parent_id);
alter table public.mg_post_comments enable row level security;
revoke all on public.mg_post_comments from anon, authenticated;
grant select, delete on public.mg_post_comments to authenticated;
grant insert (post_id, parent_id, body) on public.mg_post_comments to authenticated;
create policy mg_comments_read on public.mg_post_comments for select to authenticated
  using (exists (select 1 from mg_posts p where p.id = post_id) and not mg_blocked_between((select auth.uid()), author));
create policy mg_comments_insert on public.mg_post_comments for insert to authenticated
  with check (author = (select auth.uid()) and mg_is_active(author) and exists (select 1 from mg_posts p where p.id = post_id));
-- 댓글 쓴 사람, 게시물 주인, 관리자가 지울 수 있다
create policy mg_comments_delete on public.mg_post_comments for delete to authenticated
  using (author = (select auth.uid()) or (select public.mg_is_admin())
         or exists (select 1 from mg_posts p where p.id = post_id and p.author = (select auth.uid())));
create policy mg_not_suspended on public.mg_post_comments as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));

create table if not exists public.mg_post_saves (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  post_id uuid not null references public.mg_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists mg_post_saves_post_idx on public.mg_post_saves(post_id);
alter table public.mg_post_saves enable row level security;
revoke all on public.mg_post_saves from anon, authenticated;
grant select, delete on public.mg_post_saves to authenticated;
grant insert (post_id) on public.mg_post_saves to authenticated;
create policy mg_saves_read on public.mg_post_saves for select to authenticated using (user_id = (select auth.uid()));
create policy mg_saves_insert on public.mg_post_saves for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from mg_posts p where p.id = post_id));
create policy mg_saves_delete on public.mg_post_saves for delete to authenticated using (user_id = (select auth.uid()));
create policy mg_not_suspended on public.mg_post_saves as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));

-- 도배 방지 + 답글 확인
create or replace function public.mg_p5_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare par record;
begin
  if tg_table_name = 'mg_post_comments' then
    if (select count(*) from mg_post_comments where author = new.author and created_at > now() - interval '1 minute') >= 15 then
      raise exception '댓글을 너무 빨리 쓰고 있어요. 잠시 후 다시 써 주세요';
    end if;
    if new.parent_id is not null then
      select post_id, parent_id into par from mg_post_comments where id = new.parent_id;
      if par.post_id is distinct from new.post_id or par.parent_id is not null then raise exception '답글을 달 수 없는 댓글이에요'; end if;
    end if;
    new.body := btrim(new.body);
  elsif tg_table_name = 'mg_post_likes' then
    if (select count(*) from mg_post_likes where user_id = new.user_id and created_at > now() - interval '1 minute') >= 60 then
      raise exception '좋아요를 너무 빨리 누르고 있어요';
    end if;
  elsif tg_table_name = 'mg_follow_requests' then
    if (select count(*) from mg_follow_requests where requester = new.requester and created_at > now() - interval '1 minute') >= 20 then
      raise exception '팔로우 요청을 너무 빨리 보내고 있어요';
    end if;
    if (select count(*) from mg_follow_requests where requester = new.requester) >= 300 then raise exception '보낸 팔로우 요청이 너무 많아요'; end if;
  elsif tg_table_name = 'mg_post_saves' then
    if (select count(*) from mg_post_saves where user_id = new.user_id) >= 2000 then raise exception '더 저장할 수 없어요'; end if;
  end if;
  return new;
end $$;
revoke execute on function public.mg_p5_guard() from public, anon, authenticated;
drop trigger if exists mg_p5_guard on public.mg_post_comments;
create trigger mg_p5_guard before insert on public.mg_post_comments for each row execute function public.mg_p5_guard();
drop trigger if exists mg_p5_guard on public.mg_post_likes;
create trigger mg_p5_guard before insert on public.mg_post_likes for each row execute function public.mg_p5_guard();
drop trigger if exists mg_p5_guard on public.mg_follow_requests;
create trigger mg_p5_guard before insert on public.mg_follow_requests for each row execute function public.mg_p5_guard();
drop trigger if exists mg_p5_guard on public.mg_post_saves;
create trigger mg_p5_guard before insert on public.mg_post_saves for each row execute function public.mg_p5_guard();

-- 피드: 내가 볼 수 있는 글만 (호출한 사람 권한으로 실행 → 위 규칙이 그대로 적용)
create or replace function public.mg_feed(p_mode text default 'all', p_before timestamptz default null, p_author uuid default null,
                                          p_tag text default null, p_limit int default 18)
returns table(id uuid, author uuid, kind text, body text, media text[], poster text, duration real, visibility text, tags text[],
              created_at timestamptz, edited_at timestamptz, likes int, comments int, liked boolean, saved boolean)
language sql stable security invoker set search_path = public as $$
  select p.id, p.author, p.kind, p.body, p.media, p.poster, p.duration, p.visibility, p.tags, p.created_at, p.edited_at,
         (select count(*) from mg_post_likes l where l.post_id = p.id)::int,
         (select count(*) from mg_post_comments c where c.post_id = p.id)::int,
         exists (select 1 from mg_post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
         exists (select 1 from mg_post_saves s where s.post_id = p.id and s.user_id = auth.uid())
  from mg_posts p
  where (p_before is null or p.created_at < p_before)
    and (p_author is null or p.author = p_author)
    and case coalesce(p_mode, 'all')
      when 'following' then p.author = auth.uid() or exists (select 1 from mg_follows f where f.follower = auth.uid() and f.followee = p.author)
      when 'shorts' then p.kind = 'short'
      when 'posts' then p.kind = 'post'
      when 'tag' then p.tags @> array[lower(coalesce(p_tag, ''))]
      when 'saved' then exists (select 1 from mg_post_saves s where s.user_id = auth.uid() and s.post_id = p.id)
      when 'one' then true
      else true end
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 18), 1), 60);
$$;
revoke execute on function public.mg_feed(text, timestamptz, uuid, text, int) from public, anon;
grant execute on function public.mg_feed(text, timestamptz, uuid, text, int) to authenticated;

create or replace function public.mg_post_one(p_id uuid)
returns table(id uuid, author uuid, kind text, body text, media text[], poster text, duration real, visibility text, tags text[],
              created_at timestamptz, edited_at timestamptz, likes int, comments int, liked boolean, saved boolean)
language sql stable security invoker set search_path = public as $$
  select p.id, p.author, p.kind, p.body, p.media, p.poster, p.duration, p.visibility, p.tags, p.created_at, p.edited_at,
         (select count(*) from mg_post_likes l where l.post_id = p.id)::int,
         (select count(*) from mg_post_comments c where c.post_id = p.id)::int,
         exists (select 1 from mg_post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
         exists (select 1 from mg_post_saves s where s.post_id = p.id and s.user_id = auth.uid())
  from mg_posts p where p.id = p_id;
$$;
revoke execute on function public.mg_post_one(uuid) from public, anon;
grant execute on function public.mg_post_one(uuid) to authenticated;

-- 프로필의 게시물 수 (비공개 계정도 수는 보임)
create or replace function public.mg_post_counts(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not mg_is_member(auth.uid()) then null else jsonb_build_object(
    'posts', (select count(*) from mg_posts where author = p_id and kind = 'post'),
    'shorts', (select count(*) from mg_posts where author = p_id and kind = 'short')) end;
$$;
revoke execute on function public.mg_post_counts(uuid) from public, anon;
grant execute on function public.mg_post_counts(uuid) to authenticated;

-- 5) 저장소: 게시물 사진·영상 (비공개, 글을 볼 수 있는 사람만 서명된 주소로) -----------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mg-posts', 'mg-posts', false, 52428800, array['image/webp', 'image/jpeg', 'image/png', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.mg_post_file_ok(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mg_posts p where (p.media @> array[p_name] or p.poster = p_name) and mg_can_see_post(p.author, p.visibility));
$$;
revoke execute on function public.mg_post_file_ok(text) from public, anon;
grant execute on function public.mg_post_file_ok(text) to authenticated;

drop policy if exists mg_posts_obj_select on storage.objects;
create policy mg_posts_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'mg-posts' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.mg_post_file_ok(name)));
drop policy if exists mg_posts_obj_insert on storage.objects;
create policy mg_posts_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'mg-posts' and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.mg_is_active((select auth.uid())) and not public.mg_is_suspended());
drop policy if exists mg_posts_obj_delete on storage.objects;
create policy mg_posts_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'mg-posts' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 6) 알림 ---------------------------------------------------------------------
create table if not exists public.mg_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('follow', 'follow_request', 'follow_accept', 'like', 'comment', 'reply')),
  post_id uuid references public.mg_posts(id) on delete cascade,
  comment_id uuid references public.mg_post_comments(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
comment on table public.mg_notifications is 'Memory Garden: 받은 알림 (받은 사람만 봄, 90일 뒤 삭제)';
create index if not exists mg_notifications_user_idx on public.mg_notifications(user_id, created_at desc);
create index if not exists mg_notifications_actor_idx on public.mg_notifications(actor);
create index if not exists mg_notifications_post_idx on public.mg_notifications(post_id);
create index if not exists mg_notifications_comment_idx on public.mg_notifications(comment_id);
alter table public.mg_notifications enable row level security;
revoke all on public.mg_notifications from anon, authenticated;
grant select, delete on public.mg_notifications to authenticated;
grant update (read_at) on public.mg_notifications to authenticated;
create policy mg_notif_read on public.mg_notifications for select to authenticated
  using (user_id = (select auth.uid()) and not mg_blocked_between(user_id, actor));
create policy mg_notif_update on public.mg_notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy mg_notif_delete on public.mg_notifications for delete to authenticated using (user_id = (select auth.uid()));
create policy mg_not_suspended on public.mg_notifications as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));
do $$ begin
  alter publication supabase_realtime add table public.mg_notifications;
exception when duplicate_object then null; end $$;

create or replace function public.mg_notify(p_user uuid, p_actor uuid, p_kind text, p_post uuid default null, p_comment uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_actor is null or p_user = p_actor or mg_blocked_between(p_user, p_actor) then return; end if;
  -- 같은 알림이 여러 번 쌓이지 않게 (팔로우·좋아요를 껐다 켜도 하나)
  if p_kind in ('follow', 'follow_request', 'follow_accept', 'like') then
    delete from mg_notifications where user_id = p_user and actor = p_actor and kind = p_kind and post_id is not distinct from p_post;
  end if;
  insert into mg_notifications (user_id, actor, kind, post_id, comment_id) values (p_user, p_actor, p_kind, p_post, p_comment);
end $$;
revoke execute on function public.mg_notify(uuid, uuid, text, uuid, uuid) from public, anon, authenticated;

create or replace function public.mg_notify_trg() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid; pauthor uuid;
begin
  if tg_table_name = 'mg_follows' then
    if tg_op = 'INSERT' then
      -- 요청을 수락해서 생긴 팔로우는 수락 알림으로 대신한다
      if not exists (select 1 from mg_follow_requests where requester = new.follower and target = new.followee) then
        perform mg_notify(new.followee, new.follower, 'follow');
      end if;
    else
      delete from mg_notifications where user_id = old.followee and actor = old.follower and kind = 'follow';
    end if;
  elsif tg_table_name = 'mg_follow_requests' then
    if tg_op = 'INSERT' then perform mg_notify(new.target, new.requester, 'follow_request');
    else delete from mg_notifications where user_id = old.target and actor = old.requester and kind = 'follow_request';
    end if;
  elsif tg_table_name = 'mg_post_likes' then
    if tg_op = 'INSERT' then
      select author into owner from mg_posts where id = new.post_id;
      perform mg_notify(owner, new.user_id, 'like', new.post_id);
    else
      delete from mg_notifications where actor = old.user_id and kind = 'like' and post_id = old.post_id;
    end if;
  elsif tg_table_name = 'mg_post_comments' then
    select author into owner from mg_posts where id = new.post_id;
    if new.parent_id is not null then
      select author into pauthor from mg_post_comments where id = new.parent_id;
      perform mg_notify(pauthor, new.author, 'reply', new.post_id, new.id);
    end if;
    if pauthor is distinct from owner then perform mg_notify(owner, new.author, 'comment', new.post_id, new.id); end if;
  end if;
  return null;
end $$;
revoke execute on function public.mg_notify_trg() from public, anon, authenticated;
drop trigger if exists mg_notify_trg on public.mg_follows;
create trigger mg_notify_trg after insert or delete on public.mg_follows for each row execute function public.mg_notify_trg();
drop trigger if exists mg_notify_trg on public.mg_follow_requests;
create trigger mg_notify_trg after insert or delete on public.mg_follow_requests for each row execute function public.mg_notify_trg();
drop trigger if exists mg_notify_trg on public.mg_post_likes;
create trigger mg_notify_trg after insert or delete on public.mg_post_likes for each row execute function public.mg_notify_trg();
drop trigger if exists mg_notify_trg on public.mg_post_comments;
create trigger mg_notify_trg after insert on public.mg_post_comments for each row execute function public.mg_notify_trg();

-- 팔로우 요청 수락 (받은 사람만)
create or replace function public.mg_follow_accept(p_requester uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if not mg_is_active(uid) then raise exception '이용이 허락된 뒤에 수락할 수 있어요'; end if;
  if not exists (select 1 from mg_follow_requests where requester = p_requester and target = uid) then raise exception '이미 처리된 요청이에요'; end if;
  insert into mg_follows (follower, followee) values (p_requester, uid) on conflict do nothing;
  delete from mg_follow_requests where requester = p_requester and target = uid;
  perform mg_notify(p_requester, uid, 'follow_accept');
end $$;
revoke execute on function public.mg_follow_accept(uuid) from public, anon;
grant execute on function public.mg_follow_accept(uuid) to authenticated;

-- 비공개 계정을 풀면 대기 중인 요청은 모두 수락
create or replace function public.mg_profiles_unprivate() returns trigger
language plpgsql security definer set search_path = public as $$
declare reqs uuid[];
begin
  if old.is_private and not new.is_private then
    select array_agg(requester) into reqs from mg_follow_requests where target = new.id;
    delete from mg_follow_requests where target = new.id;
    insert into mg_follows (follower, followee) select r, new.id from unnest(coalesce(reqs, '{}')) r on conflict do nothing;
  end if;
  return null;
end $$;
revoke execute on function public.mg_profiles_unprivate() from public, anon, authenticated;
drop trigger if exists mg_profiles_unprivate on public.mg_profiles;
create trigger mg_profiles_unprivate after update of is_private on public.mg_profiles for each row execute function public.mg_profiles_unprivate();

-- 차단하면 팔로우 요청과 서로의 알림도 정리
create or replace function public.mg_blocks_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from mg_follow_requests where (requester = new.blocker and target = new.blocked) or (requester = new.blocked and target = new.blocker);
  delete from mg_notifications where (user_id = new.blocker and actor = new.blocked) or (user_id = new.blocked and actor = new.blocker);
  delete from mg_post_saves s using mg_posts p where p.id = s.post_id and s.user_id = new.blocker and p.author = new.blocked;
  return null;
end $$;
revoke execute on function public.mg_blocks_cleanup() from public, anon, authenticated;
drop trigger if exists mg_blocks_cleanup on public.mg_blocks;
create trigger mg_blocks_cleanup after insert on public.mg_blocks for each row execute function public.mg_blocks_cleanup();

-- 오래된 알림 정리 (90일)
select cron.schedule('mg-notif-purge', '17 4 * * *', $$delete from public.mg_notifications where created_at < now() - interval '90 days'$$);

-- 지금까지의 팔로우 중 최근 2주 것은 알림함에 읽음으로 넣어 둔다
insert into public.mg_notifications (user_id, actor, kind, created_at, read_at)
select f.followee, f.follower, 'follow', f.created_at, now() from public.mg_follows f
where f.created_at > now() - interval '14 days'
  and not exists (select 1 from public.mg_notifications n where n.user_id = f.followee and n.actor = f.follower and n.kind = 'follow');

-- 7) 탈퇴: 게시물·댓글·좋아요·저장·요청·알림도 삭제 (게시물 파일은 앱이 먼저 지움)
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  update mg_groups g set owner_id = (select m.user_id from mg_group_members m where m.group_id = g.id and m.user_id <> uid order by m.joined_at, m.user_id limit 1)
  where g.owner_id = uid;
  delete from mg_notifications where user_id = uid or actor = uid;
  delete from mg_post_saves where user_id = uid;
  delete from mg_post_likes where user_id = uid;
  delete from mg_post_comments where author = uid;
  delete from mg_posts where author = uid;
  delete from mg_follow_requests where requester = uid or target = uid;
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
