-- Memory Garden: 캘린더 (정원 탭)
-- 나만 보는 일정, 또는 1:1 대화 상대와 함께 보는 일정(대화방에서 /일정추가).
-- 함께 보는 일정은 두 사람 모두 보고 지울 수 있다. 차단한 사이에서는 상대 쪽에 보이지 않는다.

create table if not exists public.mg_events (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  partner uuid references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  day date not null check (day between date '2000-01-01' and date '2100-12-31'),
  at time,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  check (partner is null or partner <> owner)
);
comment on table public.mg_events is 'Memory Garden: 캘린더 일정 (나만 또는 1:1 대화 상대와 함께)';
create index if not exists mg_events_owner_idx on public.mg_events(owner, day);
create index if not exists mg_events_partner_idx on public.mg_events(partner, day);
alter table public.mg_events enable row level security;
revoke all on public.mg_events from anon, authenticated;
grant select, delete on public.mg_events to authenticated;
grant insert (partner, title, day, at, note) on public.mg_events to authenticated;
grant update (title, day, at, note) on public.mg_events to authenticated;

create policy mg_events_read on public.mg_events for select to authenticated
  using (owner = (select auth.uid()) or (partner = (select auth.uid()) and not public.mg_blocked_between(owner, partner)));
create policy mg_events_add on public.mg_events for insert to authenticated
  with check (owner = (select auth.uid()) and public.mg_is_active((select auth.uid()))
    and (partner is null or (public.mg_is_active(partner) and not public.mg_blocked_between(owner, partner))));
create policy mg_events_edit on public.mg_events for update to authenticated
  using (owner = (select auth.uid()) or (partner = (select auth.uid()) and not public.mg_blocked_between(owner, partner)))
  with check (owner = (select auth.uid()) or (partner = (select auth.uid()) and not public.mg_blocked_between(owner, partner)));
create policy mg_events_del on public.mg_events for delete to authenticated
  using (owner = (select auth.uid()) or partner = (select auth.uid()));
create policy mg_not_suspended on public.mg_events as restrictive for all to authenticated
  using (not (select public.mg_is_suspended())) with check (not (select public.mg_is_suspended()));

-- 너무 많이 만들지 않게 (1시간에 60개, 앞으로의 일정 500개까지)
create or replace function public.mg_events_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from mg_events where owner = new.owner and created_at > now() - interval '1 hour') >= 60 then
    raise exception '일정을 너무 빨리 만들고 있어요. 잠시 후 다시 해 주세요';
  end if;
  if (select count(*) from mg_events where owner = new.owner and day >= current_date) >= 500 then
    raise exception '앞으로의 일정은 500개까지 만들 수 있어요';
  end if;
  new.title := btrim(new.title);
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  return new;
end $$;
revoke execute on function public.mg_events_guard() from public, anon, authenticated;
drop trigger if exists mg_events_guard on public.mg_events;
create trigger mg_events_guard before insert on public.mg_events for each row execute function public.mg_events_guard();

-- 함께 보는 일정이 바뀌면 상대 화면도 바로 바뀌게
do $$ begin
  alter publication supabase_realtime add table public.mg_events;
exception when duplicate_object then null; end $$;

-- 탈퇴(mg_leave 가 프로필을 지울 때) 일정도 지운다
create or replace function public.mg_events_leave_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from mg_events where owner = old.id or partner = old.id;
  return old;
end $$;
revoke execute on function public.mg_events_leave_cleanup() from public, anon, authenticated;
drop trigger if exists mg_events_leave_cleanup on public.mg_profiles;
create trigger mg_events_leave_cleanup before delete on public.mg_profiles for each row execute function public.mg_events_leave_cleanup();

-- 1년 넘게 지난 일정은 지운다
select cron.schedule('mg-events-purge', '41 4 * * *', $$delete from public.mg_events where day < current_date - 400$$);
