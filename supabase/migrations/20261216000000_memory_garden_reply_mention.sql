-- Memory Garden: 답장(1:1·단톡방) + 단톡방 태그(@멘션)
-- 답장은 원래 메시지 id 만 남긴다. 원래 메시지가 지워지면 인용도 '삭제된 메시지'로 보인다 (내용 사본을 남기지 않음).

alter table public.mg_messages add column if not exists reply_to uuid;
alter table public.mg_group_messages add column if not exists reply_to uuid;
alter table public.mg_group_messages add column if not exists mentions uuid[] not null default '{}';
grant insert (reply_to) on public.mg_messages to authenticated;
grant insert (reply_to, mentions) on public.mg_group_messages to authenticated;

-- 답장 대상은 같은 대화(같은 두 사람 / 같은 단톡방)의 메시지여야 한다. 아니면 비운다.
-- 태그는 지금 그 방에 있는 사람(보낸 사람 제외)만, 30명까지 남긴다.
create or replace function public.mg_msg_links() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'mg_messages' then
    if new.reply_to is not null and not exists (select 1 from mg_messages o where o.id = new.reply_to
        and ((o.sender_id = new.sender_id and o.recipient_id = new.recipient_id) or (o.sender_id = new.recipient_id and o.recipient_id = new.sender_id))) then
      new.reply_to := null;
    end if;
  else
    if new.reply_to is not null and not exists (select 1 from mg_group_messages o where o.id = new.reply_to and o.group_id = new.group_id and o.kind = 'msg') then
      new.reply_to := null;
    end if;
    new.mentions := coalesce((select array_agg(distinct m) from (
        select m from unnest(coalesce(new.mentions, '{}')) m
        where m <> new.sender_id and exists (select 1 from mg_group_members g where g.group_id = new.group_id and g.user_id = m)
        limit 30) t), '{}');
  end if;
  return new;
end $$;
revoke execute on function public.mg_msg_links() from public, anon, authenticated;
drop trigger if exists mg_messages_links on public.mg_messages;
create trigger mg_messages_links before insert on public.mg_messages for each row execute function public.mg_msg_links();
drop trigger if exists mg_group_messages_links on public.mg_group_messages;
create trigger mg_group_messages_links before insert on public.mg_group_messages for each row execute function public.mg_msg_links();

-- 단톡방 목록: 안 읽은 메시지 중 나를 태그한 것이 있으면 mentioned
drop function if exists public.mg_groups_list();
create function public.mg_groups_list()
returns table(id uuid, name text, members uuid[], last_body text, last_at timestamptz, last_from uuid, last_kind text, unread int, mentioned boolean)
language sql stable security definer set search_path = public as $$
  select g.id, g.name,
    (select array_agg(m.user_id order by m.joined_at) from mg_group_members m where m.group_id = g.id),
    case when l.body <> '' then l.body when l.image_path is not null then '사진' when l.file_path is not null then '파일: ' || l.file_name end,
    coalesce(l.created_at, me.joined_at), l.sender_id, l.kind,
    (select count(*)::int from mg_group_messages x where x.group_id = g.id and x.kind = 'msg'
       and x.sender_id <> me.user_id and x.created_at > me.last_read_at and x.created_at >= me.joined_at),
    exists (select 1 from mg_group_messages x where x.group_id = g.id and x.kind = 'msg' and me.user_id = any(x.mentions)
       and x.created_at > me.last_read_at and x.created_at >= me.joined_at)
  from mg_group_members me
  join mg_groups g on g.id = me.group_id
  left join lateral (select * from mg_group_messages x where x.group_id = g.id and x.created_at >= me.joined_at
                     order by x.created_at desc limit 1) l on true
  where me.user_id = auth.uid();
$$;
revoke execute on function public.mg_groups_list() from public, anon;
grant execute on function public.mg_groups_list() to authenticated;
