-- Memory Garden: 캘린더 일정 알림
-- 일정마다 알림 시각(몇 분 전)을 고른다. 매분 pg_cron 이 때가 된 일정을 찾아 알림함(mg_notifications)에 넣고,
-- 앱이 열려 있으면 실시간으로 뜬다 (기기 알림은 브라우저 알림을 켠 경우).
-- 시간은 한국 시간 기준. 하루 종일 일정은 그날 오전 9시를 기준으로 계산한다.

alter table public.mg_events add column if not exists remind int check (remind in (0, 10, 30, 60, 180, 1440));
alter table public.mg_events add column if not exists reminded_at timestamptz;
comment on column public.mg_events.remind is '알림: 시작 몇 분 전 (null 이면 알림 없음, 하루 종일이면 그날 오전 9시 기준)';
grant insert (partner, title, day, at, note, remind) on public.mg_events to authenticated;
grant update (title, day, at, note, remind) on public.mg_events to authenticated;
create index if not exists mg_events_remind_idx on public.mg_events(day) where remind is not null and reminded_at is null;

-- 날짜·시간·알림을 바꾸면 다시 알린다
create or replace function public.mg_events_reset_remind() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.day is distinct from old.day or new.at is distinct from old.at or new.remind is distinct from old.remind then
    new.reminded_at := null;
  end if;
  return new;
end $$;
revoke execute on function public.mg_events_reset_remind() from public, anon, authenticated;
drop trigger if exists mg_events_reset_remind on public.mg_events;
create trigger mg_events_reset_remind before update on public.mg_events for each row execute function public.mg_events_reset_remind();

-- 알림 종류에 일정(event) 추가
alter table public.mg_notifications add column if not exists event_id uuid references public.mg_events(id) on delete cascade;
create index if not exists mg_notifications_event_idx on public.mg_notifications(event_id);
alter table public.mg_notifications drop constraint if exists mg_notifications_kind_check;
alter table public.mg_notifications add constraint mg_notifications_kind_check
  check (kind in ('follow', 'follow_request', 'follow_accept', 'like', 'comment', 'reply', 'crush', 'event'));

-- 매분: 알릴 때가 된 일정 (30분 넘게 지난 것은 건너뜀)
create or replace function public.mg_event_remind_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  with due as (
    update mg_events e set reminded_at = now()
    where e.remind is not null and e.reminded_at is null
      and e.day between current_date - 2 and current_date + 2
      and ((e.day + coalesce(e.at, time '09:00')) at time zone 'Asia/Seoul') - make_interval(mins => e.remind) <= now()
      and ((e.day + coalesce(e.at, time '09:00')) at time zone 'Asia/Seoul') - make_interval(mins => e.remind) > now() - interval '30 minutes'
    returning e.id, e.owner, e.partner
  )
  insert into mg_notifications (user_id, actor, kind, event_id)
  select d.owner, d.owner, 'event', d.id from due d where mg_is_active(d.owner)
  union all
  select d.partner, d.owner, 'event', d.id from due d
  where d.partner is not null and mg_is_active(d.partner)
    and not exists (select 1 from mg_blocks b where (b.blocker = d.owner and b.blocked = d.partner) or (b.blocker = d.partner and b.blocked = d.owner));
end $$;
revoke execute on function public.mg_event_remind_tick() from public, anon, authenticated;
select cron.schedule('mg-event-remind', '* * * * *', 'select public.mg_event_remind_tick()');
