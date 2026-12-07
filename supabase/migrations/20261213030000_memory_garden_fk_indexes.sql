-- Memory Garden 성능: 외래 키에 색인 추가 (Supabase 성능 점검 권고)
-- 탈퇴·삭제로 프로필이 지워질 때 연결된 행을 찾는 속도를 높인다.
create index if not exists mg_close_friends_friend_idx on public.mg_close_friends(friend);
create index if not exists mg_couples_a_idx on public.mg_couples(a);
create index if not exists mg_pokes_to_idx on public.mg_pokes(to_id);
