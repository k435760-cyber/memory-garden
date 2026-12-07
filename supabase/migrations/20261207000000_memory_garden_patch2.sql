-- Memory Garden 1.0.1 (패치 2): 예약 편지, 손글씨, 정원 꾸미기, 추억앨범

-- 1) 예약 편지 + 손글씨
alter table public.mg_letters
  add column if not exists deliver_at timestamptz not null default now(),
  add column if not exists delivered boolean not null default true,
  add column if not exists ink jsonb;
alter table public.mg_letters
  add constraint mg_letters_ink_size check (ink is null or octet_length(ink::text) <= 150000);
alter table public.mg_letters drop constraint if exists mg_letters_check1;
alter table public.mg_letters
  add constraint mg_letters_letter_content check (kind <> 'letter' or char_length(coalesce(body, '')) >= 1 or ink is not null);
create index if not exists mg_letters_pending_idx on public.mg_letters(deliver_at) where not delivered;

-- 보낼 때 도착 시각을 정리하고, 지금 도착인지 예약인지 정한다
create or replace function public.mg_letters_before_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.deliver_at is null or new.deliver_at < now() then new.deliver_at := now(); end if;
  if new.deliver_at > now() + interval '366 days' then raise exception '예약은 1년 안으로만 할 수 있어요'; end if;
  new.delivered := new.deliver_at <= now() + interval '5 seconds';
  new.created_at := now();
  new.read_at := null;
  return new;
end $$;
drop trigger if exists mg_letters_before_insert on public.mg_letters;
create trigger mg_letters_before_insert before insert on public.mg_letters
  for each row execute function public.mg_letters_before_insert();

-- 받는 사람은 도착한 편지만 볼 수 있다
drop policy if exists mg_letters_read on public.mg_letters;
create policy mg_letters_read on public.mg_letters for select to authenticated
  using ((sender_id = (select auth.uid()) and not sender_hidden)
      or (recipient_id = (select auth.uid()) and not recipient_hidden and delivered));
grant insert (deliver_at, ink) on public.mg_letters to authenticated;

create or replace function public.mg_mark_letter_read(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update mg_letters set read_at = coalesce(read_at, now())
  where id = p_id and recipient_id = auth.uid() and delivered;
$$;

-- 아직 도착하지 않은 예약 편지는 보낸 사람이 취소할 수 있다
create or replace function public.mg_cancel_letter(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from mg_letters where id = p_id and sender_id = auth.uid() and not delivered;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.mg_cancel_letter(uuid) from public, anon;
grant execute on function public.mg_cancel_letter(uuid) to authenticated;

-- 매분 도착 시각이 된 예약 편지를 배달 (UPDATE 가 받는 사람에게 실시간으로 전달됨)
select cron.schedule('mg-deliver-scheduled-letters', '* * * * *', $$
  update public.mg_letters set delivered = true where not delivered and deliver_at <= now();
$$);

-- 2) 나만의 정원 꾸미기 (본인만)
create table if not exists public.mg_gardens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (octet_length(data::text) <= 20000),
  updated_at timestamptz not null default now()
);
comment on table public.mg_gardens is 'Memory Garden: 정원 테마·장식·배치. 본인만 접근.';
alter table public.mg_gardens enable row level security;
create policy mg_gardens_own on public.mg_gardens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 3) 추억앨범: 내가 담아둔 편지와 메모 (본인만)
create table if not exists public.mg_album (
  owner_id uuid not null references auth.users(id) on delete cascade,
  letter_id uuid not null references public.mg_letters(id) on delete cascade,
  note text check (char_length(note) <= 120),
  created_at timestamptz not null default now(),
  primary key (owner_id, letter_id)
);
comment on table public.mg_album is 'Memory Garden: 추억앨범에 담은 편지. 본인만 접근.';
create index if not exists mg_album_letter_idx on public.mg_album(letter_id);
alter table public.mg_album enable row level security;
create policy mg_album_read on public.mg_album for select to authenticated
  using (owner_id = (select auth.uid()));
create policy mg_album_insert on public.mg_album for insert to authenticated
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.mg_letters l where l.id = letter_id
      and (l.sender_id = (select auth.uid()) or (l.recipient_id = (select auth.uid()) and l.delivered))));
create policy mg_album_update on public.mg_album for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy mg_album_delete on public.mg_album for delete to authenticated
  using (owner_id = (select auth.uid()));

-- 탈퇴 시 새 데이터도 함께 삭제
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from mg_album where owner_id = uid;
  delete from mg_gardens where user_id = uid;
  delete from mg_messages where sender_id = uid or recipient_id = uid;
  delete from mg_letters where sender_id = uid or recipient_id = uid;
  delete from mg_guardian_consents where user_id = uid;
  delete from mg_profiles where id = uid;
end $$;
