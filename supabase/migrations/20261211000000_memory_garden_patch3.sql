-- Memory Garden 1.1.0 (패치 III): 대화 신고, 커플 공개

-- 1) 대화 신고 --------------------------------------------------------------
-- 신고하면 두 사람의 최근 대화 20개 사본을 함께 남긴다 (운영자 확인용, 신고자도 사본은 볼 수 없음).
create table if not exists public.mg_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  target_id uuid references auth.users(id) on delete set null,
  reason text not null check (reason in ('abuse', 'sexual', 'spam', 'impersonation', 'privacy', 'other')),
  detail text check (char_length(detail) <= 500),
  evidence jsonb not null default '[]',
  status text not null default 'open' check (status in ('open', 'reviewing', 'closed')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
comment on table public.mg_reports is 'Memory Garden: 대화 신고. 운영자만 열람(대시보드). 처리 완료 후 1년 보관.';
create index if not exists mg_reports_reporter_idx on public.mg_reports(reporter_id, created_at desc);
create index if not exists mg_reports_target_idx on public.mg_reports(target_id);
alter table public.mg_reports enable row level security;
-- 이용자는 직접 읽거나 쓰지 못하고, 아래 함수로만 신고한다
revoke all on public.mg_reports from anon, authenticated;

create or replace function public.mg_report(p_target uuid, p_reason text, p_detail text)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_target is null or p_target = uid then raise exception '신고할 수 없는 상대예요'; end if;
  if not exists (select 1 from mg_profiles where id = p_target) then raise exception '없는 사용자예요'; end if;
  if (select count(*) from mg_reports where reporter_id = uid and created_at > now() - interval '1 day') >= 10 then
    raise exception '오늘은 더 신고할 수 없어요. 내일 다시 시도해 주세요';
  end if;
  if exists (select 1 from mg_reports where reporter_id = uid and target_id = p_target and status <> 'closed' and created_at > now() - interval '1 hour') then
    raise exception '이미 신고했어요. 확인 중이에요';
  end if;
  insert into mg_reports (reporter_id, target_id, reason, detail, evidence)
  select uid, p_target, p_reason, nullif(btrim(left(p_detail, 500)), ''),
    coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from', m.sender_id, 'body', m.body, 'image', m.image_path, 'at', m.created_at) order by m.created_at)
      from (select * from mg_messages
            where (sender_id = uid and recipient_id = p_target) or (sender_id = p_target and recipient_id = uid)
            order by created_at desc limit 20) m), '[]');
end $$;
revoke execute on function public.mg_report(uuid, text, text) from public, anon;
grant execute on function public.mg_report(uuid, text, text) to authenticated;

-- 2) 커플 공개 --------------------------------------------------------------
-- 신청 → 상대가 수락하면 모든 이용자에게 "A와 B님이 커플이에요"가 보인다. 둘 중 누구나 언제든 해제.
create table if not exists public.mg_couples (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references auth.users(id) on delete cascade,  -- 신청한 사람
  b uuid not null references auth.users(id) on delete cascade,  -- 신청받은 사람
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  check (a <> b)
);
comment on table public.mg_couples is 'Memory Garden: 커플 공개. 수락된 행은 로그인한 모든 이용자에게 보임.';
create unique index if not exists mg_couples_pair_uq on public.mg_couples (least(a, b), greatest(a, b));
create index if not exists mg_couples_b_idx on public.mg_couples(b);
alter table public.mg_couples enable row level security;
create policy mg_couples_read on public.mg_couples for select to authenticated
  using (status = 'accepted' or a = (select auth.uid()) or b = (select auth.uid()));
revoke all on public.mg_couples from anon, authenticated;
grant select on public.mg_couples to authenticated;

create or replace function public.mg_couple_request(p_partner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if (select status from mg_profiles where id = uid) is distinct from 'active' then raise exception '보호자 동의 확인 뒤에 신청할 수 있어요'; end if;
  if p_partner is null or p_partner = uid or not exists (select 1 from mg_profiles where id = p_partner) then raise exception '신청할 수 없는 상대예요'; end if;
  perform pg_advisory_xact_lock(hashtext('mg_couple'));
  if exists (select 1 from mg_couples where status = 'accepted' and uid in (a, b)) then raise exception '이미 커플로 공개되어 있어요'; end if;
  if exists (select 1 from mg_couples where status = 'accepted' and p_partner in (a, b)) then raise exception '상대가 이미 다른 사람과 커플로 공개되어 있어요'; end if;
  if exists (select 1 from mg_couples where least(a, b) = least(uid, p_partner) and greatest(a, b) = greatest(uid, p_partner)) then raise exception '이미 신청이 오가고 있어요'; end if;
  delete from mg_couples where a = uid and status = 'pending';  -- 보내는 신청은 한 번에 하나
  insert into mg_couples (a, b) values (uid, p_partner);
end $$;

create or replace function public.mg_couple_respond(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r mg_couples;
begin
  perform pg_advisory_xact_lock(hashtext('mg_couple'));
  select * into r from mg_couples where id = p_id and b = uid and status = 'pending';
  if not found then raise exception '이미 처리된 신청이에요'; end if;
  if not p_accept then delete from mg_couples where id = p_id; return; end if;
  if exists (select 1 from mg_couples where status = 'accepted' and (r.a in (a, b) or r.b in (a, b))) then
    raise exception '둘 중 한 사람이 이미 커플로 공개되어 있어요';
  end if;
  update mg_couples set status = 'accepted', accepted_at = now() where id = p_id;
  delete from mg_couples where status = 'pending' and id <> p_id and (r.a in (a, b) or r.b in (a, b));
end $$;

-- 신청 취소·거절·커플 해제 모두 이것으로 (둘 중 누구나)
create or replace function public.mg_couple_end(p_id uuid)
returns void language sql security definer set search_path = public as $$
  delete from mg_couples where id = p_id and auth.uid() in (a, b);
$$;

revoke execute on function public.mg_couple_request(uuid), public.mg_couple_respond(uuid, boolean), public.mg_couple_end(uuid) from public, anon;
grant execute on function public.mg_couple_request(uuid), public.mg_couple_respond(uuid, boolean), public.mg_couple_end(uuid) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.mg_couples;
exception when duplicate_object then null; end $$;

-- 3) 탈퇴 시 커플 공개도 삭제 (신고 기록은 처리 완료 후 1년 보관)
create or replace function public.mg_leave() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from mg_couples where a = uid or b = uid;
  delete from mg_multi_members where owner_id = uid or viewer_id = uid;
  delete from mg_multi_profiles where owner_id = uid;
  delete from mg_album where owner_id = uid;
  delete from mg_gardens where user_id = uid;
  delete from mg_messages where sender_id = uid or recipient_id = uid;
  delete from mg_letters where sender_id = uid or recipient_id = uid;
  delete from mg_guardian_consents where user_id = uid;
  delete from mg_profiles where id = uid;
end $$;
