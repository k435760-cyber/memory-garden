-- Memory Garden 1.0.2: 프로필 사진 변경 + 멀티프로필
-- 멀티프로필: 지정한 친구에게는 기본 프로필 대신 멀티프로필이 보인다.
-- 지정된 친구는 원래 프로필을 읽을 수 없고, 멀티프로필이라는 표시도 받지 않는다.

-- 1) 프로필 사진 저장소 (공개 읽기, 본인 폴더에만 쓰기)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mg-avatars', 'mg-avatars', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = excluded.allowed_mime_types;

create policy mg_avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'mg-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy mg_avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'mg-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy mg_avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'mg-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 프로필 사진은 https 주소만
alter table public.mg_profiles drop constraint if exists mg_profiles_avatar_https;
alter table public.mg_profiles add constraint mg_profiles_avatar_https
  check (avatar_url is null or avatar_url like 'https://%') not valid;

-- 2) 멀티프로필
create table if not exists public.mg_multi_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 30),
  avatar_url text check (avatar_url is null or avatar_url like 'https://%'),
  bio text check (char_length(bio) <= 80),
  created_at timestamptz not null default now()
);
comment on table public.mg_multi_profiles is 'Memory Garden: 멀티프로필. 소유자만 접근.';
create index if not exists mg_multi_profiles_owner_idx on public.mg_multi_profiles(owner_id);

create table if not exists public.mg_multi_members (
  owner_id uuid not null references auth.users(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null references public.mg_multi_profiles(id) on delete cascade,
  primary key (owner_id, viewer_id),
  check (owner_id <> viewer_id)
);
comment on table public.mg_multi_members is 'Memory Garden: 멀티프로필을 볼 친구. 소유자만 접근.';
create index if not exists mg_multi_members_viewer_idx on public.mg_multi_members(viewer_id);
create index if not exists mg_multi_members_profile_idx on public.mg_multi_members(profile_id);

alter table public.mg_multi_profiles enable row level security;
alter table public.mg_multi_members enable row level security;
create policy mg_multi_profiles_own on public.mg_multi_profiles for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy mg_multi_members_own on public.mg_multi_members for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.mg_multi_profiles p where p.id = profile_id and p.owner_id = (select auth.uid())));

-- 멀티프로필은 1인당 3개까지
create or replace function public.mg_multi_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from mg_multi_profiles where owner_id = new.owner_id) >= 3 then
    raise exception '멀티프로필은 3개까지 만들 수 있어요';
  end if;
  return new;
end $$;
drop trigger if exists mg_multi_limit on public.mg_multi_profiles;
create trigger mg_multi_limit before insert on public.mg_multi_profiles for each row execute function public.mg_multi_limit();

revoke all on public.mg_multi_profiles, public.mg_multi_members from anon;

-- 3) 지정된 친구는 원래 프로필 행을 읽을 수 없다 (실시간 변경도 같은 규칙으로 걸러짐)
create or replace function public.mg_hidden_from_me(p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mg_multi_members where owner_id = p_owner and viewer_id = auth.uid());
$$;
revoke execute on function public.mg_hidden_from_me(uuid) from public, anon;
grant execute on function public.mg_hidden_from_me(uuid) to authenticated;

drop policy if exists mg_profiles_read on public.mg_profiles;
create policy mg_profiles_read on public.mg_profiles for select to authenticated
  using (id = (select auth.uid()) or not public.mg_hidden_from_me(id));

-- 4) 내가 보는 친구 목록: 나에게 지정된 멀티프로필이 있으면 그것으로 바꿔서 돌려준다
create or replace function public.mg_people()
returns table (id uuid, display_name text, avatar_url text, bio text, status text, last_seen_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id,
         coalesce(mp.display_name, p.display_name),
         case when mp.id is null then p.avatar_url else mp.avatar_url end,
         case when mp.id is null then p.bio else mp.bio end,
         p.status::text, p.last_seen_at, p.created_at
  from mg_profiles p
  left join mg_multi_members mm on mm.owner_id = p.id and mm.viewer_id = auth.uid()
  left join mg_multi_profiles mp on mp.id = mm.profile_id
  where auth.uid() is not null
  order by 2;
$$;
revoke execute on function public.mg_people() from public, anon;
grant execute on function public.mg_people() to authenticated;

-- 5) 탈퇴 시 멀티프로필도 삭제 (사진 파일은 앱이 먼저 지운다)
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from mg_multi_members where owner_id = uid or viewer_id = uid;
  delete from mg_multi_profiles where owner_id = uid;
  delete from mg_album where owner_id = uid;
  delete from mg_gardens where user_id = uid;
  delete from mg_messages where sender_id = uid or recipient_id = uid;
  delete from mg_letters where sender_id = uid or recipient_id = uid;
  delete from mg_guardian_consents where user_id = uid;
  delete from mg_profiles where id = uid;
end $$;
