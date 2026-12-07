-- Memory Garden 1.0.3: 채팅 사진 보내기
-- 사진은 비공개 저장소(mg-chat)에 "보낸사람/받는사람/파일" 경로로 저장하고, 대화한 두 사람만 열 수 있다.

alter table public.mg_messages
  add column if not exists image_path text,
  add column if not exists image_w int check (image_w between 1 and 4096),
  add column if not exists image_h int check (image_h between 1 and 4096);
alter table public.mg_messages alter column body set default '';
alter table public.mg_messages drop constraint if exists mg_messages_body_check;
alter table public.mg_messages add constraint mg_messages_body_check
  check (char_length(body) <= 1000 and (char_length(body) >= 1 or image_path is not null));
-- 사진 경로는 반드시 보낸사람/받는사람/ 으로 시작 (남의 사진 경로를 끼워 넣지 못하게)
alter table public.mg_messages add constraint mg_messages_image_path_check
  check (image_path is null or (image_path like sender_id::text || '/' || recipient_id::text || '/%' and image_path ~ '^[0-9a-f-]+/[0-9a-f-]+/[A-Za-z0-9._-]+$'));
grant insert (image_path, image_w, image_h) on public.mg_messages to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mg-chat', 'mg-chat', false, 3145728, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = excluded.allowed_mime_types;

create policy mg_chat_select on storage.objects for select to authenticated
  using (bucket_id = 'mg-chat' and (select auth.uid())::text in ((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy mg_chat_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'mg-chat' and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] <> (select auth.uid())::text);
create policy mg_chat_delete on storage.objects for delete to authenticated
  using (bucket_id = 'mg-chat' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 대화 목록 미리보기: 사진만 보낸 메시지는 "사진"
create or replace function public.mg_conversations()
returns table(partner_id uuid, last_body text, last_at timestamptz, last_from_me boolean, unread integer)
language sql stable security definer set search_path = public as $$
  with mine as (
    select case when sender_id = auth.uid() then recipient_id else sender_id end as partner,
           case when body = '' and image_path is not null then '사진' else body end as body,
           created_at, sender_id = auth.uid() as from_me,
           (recipient_id = auth.uid() and read_at is null) as is_unread
    from mg_messages where sender_id = auth.uid() or recipient_id = auth.uid()
  )
  select distinct on (partner) partner, body, created_at, from_me,
    (select count(*)::int from mine m2 where m2.partner = mine.partner and m2.is_unread)
  from mine order by partner, created_at desc;
$$;
