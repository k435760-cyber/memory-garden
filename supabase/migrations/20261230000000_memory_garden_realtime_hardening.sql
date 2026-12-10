-- 1.4.3 보안 마무리: 실시간 채널 보내기 권한 정리
--  · 정지된 계정은 실시간 신호(입력 중 표시·통화 신호)를 보낼 수 없어요 (읽기 쪽과 똑같이).
--  · 1:1 채널은 서로 차단한 사이면 주고받을 수 없어요.
drop policy if exists mg_rt_write on realtime.messages;
create policy mg_rt_write on realtime.messages for insert to authenticated with check (
  exists (select 1 from public.mg_profiles where id = (select auth.uid()) and status <> 'suspended')
  and (
    realtime.topic() = 'mg-garden'
    or (case when realtime.topic() ~ '^mg-dm:[0-9a-f-]{36}_[0-9a-f-]{36}$'
          and (select auth.uid())::text = any (string_to_array(substr(realtime.topic(), 7), '_'))
        then not public.mg_blocked_between(split_part(substr(realtime.topic(), 7), '_', 1)::uuid, split_part(substr(realtime.topic(), 7), '_', 2)::uuid)
        else false end)
    or (realtime.topic() like 'mg-g:%' and public.mg_group_key_ok('g-' || substr(realtime.topic(), 6)))
    or (realtime.topic() like 'mg-m:%' and public.mg_meeting_key_ok(substr(realtime.topic(), 6)))
  )
);
