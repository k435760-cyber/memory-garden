-- Memory Garden: 상태 메시지 (기분 아이콘 + 30자 한마디 + 보여 줄 기한)
alter table public.mg_profiles
  add column if not exists mood_icon text,
  add column if not exists mood_text text,
  add column if not exists mood_until timestamptz;
alter table public.mg_profiles drop constraint if exists mg_profiles_mood_check;
alter table public.mg_profiles add constraint mg_profiles_mood_check check (
  (mood_icon is null or mood_icon in ('sparkle', 'heart', 'sun', 'cloud', 'rain', 'moon', 'book', 'party', 'snowflake', 'flower'))
  and (mood_text is null or char_length(btrim(mood_text)) between 1 and 30));
grant update (mood_icon, mood_text, mood_until) on public.mg_profiles to authenticated;

-- 기한은 최대 8일 뒤까지 (그보다 멀면 7일로)
create or replace function public.mg_profiles_clamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.last_seen_at > now() + interval '1 minute' then new.last_seen_at := now(); end if;
  if new.mood_until > now() + interval '8 days' then new.mood_until := now() + interval '7 days'; end if;
  if new.mood_text is not null then new.mood_text := nullif(btrim(new.mood_text), ''); end if;
  return new;
end $$;
revoke execute on function public.mg_profiles_clamp() from public, anon, authenticated;

-- 친구 목록에 상태 메시지 (기한이 지난 것은 비움)
drop function if exists public.mg_people();
create function public.mg_people()
returns table(id uuid, display_name text, avatar_url text, bio text, status text, last_seen_at timestamptz, created_at timestamptz,
              mood_icon text, mood_text text, mood_until timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id,
         coalesce(mp.display_name, p.display_name),
         case when mp.id is null then p.avatar_url else mp.avatar_url end,
         case when mp.id is null then p.bio else mp.bio end,
         p.status::text, p.last_seen_at, p.created_at,
         case when p.mood_until is null or p.mood_until > now() then p.mood_icon end,
         case when p.mood_until is null or p.mood_until > now() then p.mood_text end,
         p.mood_until
  from mg_profiles p
  left join mg_multi_members mm on mm.owner_id = p.id and mm.viewer_id = auth.uid()
  left join mg_multi_profiles mp on mp.id = mm.profile_id
  where mg_is_member(auth.uid())
  order by 2;
$$;
revoke execute on function public.mg_people() from public, anon;
grant execute on function public.mg_people() to authenticated;

-- 편지 테이블의 똑같은 색인 하나 정리 (mg_letters_sender_idx 와 같음)
drop index if exists public.mg_letters_sender_time_idx;
