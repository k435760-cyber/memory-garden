-- Memory Garden 보안 보완: 차단 여부 확인 함수는 "나와 상대" 사이만 알려 준다.
-- 이 함수는 RLS 정책에서 쓰려고 로그인한 사용자에게 실행 권한이 있어 /rpc 로도 부를 수 있다.
-- 그대로 두면 남들끼리(A와 B 사이)의 차단 여부를 알아낼 수 있으므로, 내가 낀 쌍이 아니면 항상 false.
-- (모든 정책·함수는 보내는 사람 = 나 로 부르므로 동작은 같다)
create or replace function public.mg_blocked_between(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select auth.uid()) in (p_a, p_b), false)
     and exists (select 1 from mg_blocks where (blocker = p_a and blocked = p_b) or (blocker = p_b and blocked = p_a));
$$;
revoke execute on function public.mg_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.mg_blocked_between(uuid, uuid) to authenticated;
