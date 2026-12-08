-- Memory Garden: 관리자는 차단할 수 없음, 관리자 추가·해제, 새 관리자에게 한 번 알림

-- 1) 관리자는 차단할 수 없다 (함수·직접 입력 모두 막도록 트리거로)
create or replace function public.mg_block_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from mg_admins where user_id = new.blocked) then
    raise exception '운영자(관리자)는 차단할 수 없어요. 문제가 있으면 신고해 주세요';
  end if;
  return new;
end $$;
revoke execute on function public.mg_block_guard() from public, anon, authenticated;
drop trigger if exists mg_blocks_guard on public.mg_blocks;
create trigger mg_blocks_guard before insert on public.mg_blocks for each row execute function public.mg_block_guard();

-- 관리자가 되면 그 사람을 차단해 둔 기록은 지운다 (지금은 없음)
create or replace function public.mg_admin_unblock_all(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from mg_blocks where blocked = p_user;
$$;
revoke execute on function public.mg_admin_unblock_all(uuid) from public, anon, authenticated;

-- 누가 관리자인지 (친구 카드에 '운영자' 표시, 차단 메뉴 숨김)
create or replace function public.mg_admin_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from mg_admins where mg_is_member(auth.uid());
$$;
revoke execute on function public.mg_admin_ids() from public, anon;
grant execute on function public.mg_admin_ids() to authenticated;

-- 2) 새 관리자 알림: 처음 들어왔을 때 한 번만
alter table public.mg_admins add column if not exists granted_by uuid references auth.users(id) on delete set null;
alter table public.mg_admins add column if not exists notified_at timestamptz;
update public.mg_admins set notified_at = now() where user_id = '6a0f1fa1-0178-4e89-ae05-b288763853de' and notified_at is null;

create or replace function public.mg_admin_welcome() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  update mg_admins a set notified_at = now() where a.user_id = auth.uid() and a.notified_at is null
  returning a.granted_by, a.created_at into r;
  if not found then return null; end if;
  return jsonb_build_object('by', (select display_name from mg_profiles where id = r.granted_by), 'at', r.created_at);
end $$;
revoke execute on function public.mg_admin_welcome() from public, anon;
grant execute on function public.mg_admin_welcome() to authenticated;

-- 3) 관리자 추가·해제 (관리자만, 기록 남김)
create or replace function public.mg_admin_grant(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform mg_admin_check();
  if not exists (select 1 from mg_profiles where id = p_user and status = 'active') then raise exception '이용 중인 회원만 관리자로 정할 수 있어요'; end if;
  insert into mg_admins (user_id, granted_by) values (p_user, auth.uid()) on conflict do nothing;
  if not found then raise exception '이미 관리자예요'; end if;
  perform mg_admin_unblock_all(p_user);
  insert into mg_admin_actions (admin_id, target_id, action) values (auth.uid(), p_user, 'grant_admin');
end $$;

create or replace function public.mg_admin_revoke(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform mg_admin_check();
  if p_user = auth.uid() then raise exception '내 관리자 권한은 다른 관리자만 해제할 수 있어요'; end if;
  if (select count(*) from mg_admins) <= 1 then raise exception '관리자는 한 명 이상 있어야 해요'; end if;
  delete from mg_admins where user_id = p_user;
  if not found then raise exception '관리자가 아니에요'; end if;
  insert into mg_admin_actions (admin_id, target_id, action) values (auth.uid(), p_user, 'revoke_admin');
end $$;
revoke execute on function public.mg_admin_grant(uuid), public.mg_admin_revoke(uuid) from public, anon;
grant execute on function public.mg_admin_grant(uuid), public.mg_admin_revoke(uuid) to authenticated;

-- 4) 두 번째 관리자
insert into public.mg_admins (user_id, granted_by) values ('9a7879e9-d8bc-488e-89b5-4d3caf656230', '6a0f1fa1-0178-4e89-ae05-b288763853de') on conflict do nothing;
insert into public.mg_admin_actions (admin_id, target_id, action) values ('6a0f1fa1-0178-4e89-ae05-b288763853de', '9a7879e9-d8bc-488e-89b5-4d3caf656230', 'grant_admin');
select public.mg_admin_unblock_all('9a7879e9-d8bc-488e-89b5-4d3caf656230');
