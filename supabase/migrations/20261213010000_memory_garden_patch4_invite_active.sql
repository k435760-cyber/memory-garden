-- Memory Garden 패치 4 보완: 초대 링크는 이용이 허락된(active) 계정만 만들고 쓸 수 있다.
-- 법정대리인 동의를 기다리는 계정이 초대 링크로 팔로우를 만들지 못하게 한다 (팔로우 직접 추가와 같은 기준).

create or replace function public.mg_my_invite() returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c text;
begin
  if not mg_is_active(uid) then raise exception '이용이 허락된 뒤에 초대할 수 있어요'; end if;
  select code into c from mg_invite_codes where owner = uid;
  if c is not null then return c; end if;
  loop
    c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    begin
      insert into mg_invite_codes (owner, code) values (uid, c);
      return c;
    exception when unique_violation then
      select code into c from mg_invite_codes where owner = uid;
      if c is not null then return c; end if;
    end;
  end loop;
end $$;

create or replace function public.mg_use_invite(p_code text) returns table(r_id uuid, r_name text, r_new boolean)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); who uuid; n int := 0;
begin
  if not mg_is_active(uid) then raise exception '이용이 허락된 뒤에 사용할 수 있어요'; end if;
  select owner into who from mg_invite_codes where code = lower(btrim(p_code));
  if who is null or not mg_is_active(who) then raise exception '초대 링크가 올바르지 않아요'; end if;
  if who = uid then raise exception '내 초대 링크예요'; end if;
  if mg_blocked_between(uid, who) then raise exception '초대 링크가 올바르지 않아요'; end if;
  insert into mg_invited (invitee, inviter) values (uid, who) on conflict do nothing;
  get diagnostics n = row_count;
  insert into mg_follows (follower, followee) values (uid, who), (who, uid) on conflict do nothing;
  return query select who, (select p.display_name from mg_profiles p where p.id = who), n > 0;
end $$;

revoke execute on function public.mg_my_invite(), public.mg_use_invite(text) from public, anon;
grant execute on function public.mg_my_invite(), public.mg_use_invite(text) to authenticated;
