-- Memory Garden: 기본 프로필 꾸미기
-- 1) 프로필 사진 대신 기본 캐릭터(또는 이름 첫 글자)를 고를 수 있다: avatar_url = 'mg:<캐릭터>:<색>'
-- 2) 프로필 카드 배경(커버)을 고를 수 있다: mg_profiles.cover (미리 정한 이름만)

alter table public.mg_profiles drop constraint if exists mg_profiles_avatar_src;
alter table public.mg_profiles add constraint mg_profiles_avatar_src check (
  avatar_url is null
  or avatar_url ~ '^https://lh[3-6]\.googleusercontent\.com/[^\s"''<>]+$'
  or avatar_url like 'https://dbneonomwrqwlbitwdtr.supabase.co/storage/v1/object/public/mg-avatars/' || id::text || '/%'
  or avatar_url ~ '^mg:[a-z]{2,10}:[a-z]{2,10}$');

alter table public.mg_multi_profiles drop constraint if exists mg_multi_profiles_avatar_src;
alter table public.mg_multi_profiles add constraint mg_multi_profiles_avatar_src check (
  avatar_url is null
  or avatar_url ~ '^https://lh[3-6]\.googleusercontent\.com/[^\s"''<>]+$'
  or avatar_url like 'https://dbneonomwrqwlbitwdtr.supabase.co/storage/v1/object/public/mg-avatars/' || owner_id::text || '/%'
  or avatar_url ~ '^mg:[a-z]{2,10}:[a-z]{2,10}$');

alter table public.mg_profiles add column if not exists cover text;
alter table public.mg_profiles drop constraint if exists mg_profiles_cover_check;
alter table public.mg_profiles add constraint mg_profiles_cover_check check (cover is null or cover ~ '^[a-z]{2,12}$');
grant update (cover) on public.mg_profiles to authenticated;

-- 친구 목록에 커버 (멀티프로필을 보여 주는 친구에게는 숨김)
drop function if exists public.mg_people();
create function public.mg_people()
returns table(id uuid, display_name text, avatar_url text, bio text, status text, last_seen_at timestamptz, created_at timestamptz,
              mood_icon text, mood_text text, mood_until timestamptz, fav_song text, hobbies text[], tastes jsonb, cover text)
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
         case when mp.id is null then p.cover end
  from mg_profiles p
  left join mg_multi_members mm on mm.owner_id = p.id and mm.viewer_id = auth.uid()
  left join mg_multi_profiles mp on mp.id = mm.profile_id
  where mg_is_member(auth.uid())
  order by 2;
$$;
revoke execute on function public.mg_people() from public, anon;
grant execute on function public.mg_people() to authenticated;
