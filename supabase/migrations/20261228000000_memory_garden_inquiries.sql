-- Memory Garden: 문의하기. 로그인한 회원이 앱 안에서 보낸 문의를 저장하고 관리자 화면에서 본다.
-- 이용 정지된 회원도 이의 제기를 할 수 있도록 활동 여부는 묻지 않는다. 처리 완료 후 1년 보관.
create table if not exists public.mg_inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('bug', 'idea', 'account', 'safety', 'etc')),
  body text not null check (char_length(body) between 5 and 1500),
  meta jsonb check (meta is null or pg_column_size(meta) <= 2000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'closed')),
  answer text check (char_length(answer) <= 1000),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
comment on table public.mg_inquiries is 'Memory Garden: 문의하기. 본인과 관리자만 열람. 처리 완료 후 1년 보관.';
create index if not exists mg_inquiries_user_idx on public.mg_inquiries(user_id, created_at desc);
create index if not exists mg_inquiries_status_idx on public.mg_inquiries(status, created_at desc);
alter table public.mg_inquiries enable row level security;
-- 표를 직접 읽고 쓰지 않고 아래 함수로만 다룬다
revoke all on public.mg_inquiries from anon, authenticated;

-- 문의 보내기: 한 시간에 5건, 하루 20건까지
create or replace function public.mg_inquiry_send(p_kind text, p_body text, p_meta jsonb default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_body text := btrim(coalesce(p_body, ''));
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if p_kind not in ('bug', 'idea', 'account', 'safety', 'etc') then raise exception '문의 종류를 골라 주세요'; end if;
  if char_length(v_body) < 5 then raise exception '내용을 조금 더 적어 주세요'; end if;
  if char_length(v_body) > 1500 then raise exception '내용은 1500자까지 쓸 수 있어요'; end if;
  if p_meta is not null and (jsonb_typeof(p_meta) <> 'object' or pg_column_size(p_meta) > 2000) then p_meta := null; end if;
  if (select count(*) from mg_inquiries where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from mg_inquiries where user_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception '문의를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요';
  end if;
  insert into mg_inquiries (user_id, kind, body, meta) values (auth.uid(), p_kind, v_body, p_meta) returning id into v_id;
  return v_id;
end $$;

-- 내 문의 목록 (답변 포함)
create or replace function public.mg_my_inquiries() returns table(id uuid, kind text, body text, status text, answer text, created_at timestamptz, closed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, i.kind, i.body, i.status, i.answer, i.created_at, i.closed_at from mg_inquiries i
  where i.user_id = auth.uid() order by i.created_at desc limit 50;
$$;

-- 관리자: 문의 목록, 상태·답변 바꾸기
create or replace function public.mg_admin_inquiries(p_all boolean default false)
returns table(id uuid, user_id uuid, user_name text, user_status text, kind text, body text, meta jsonb, status text, answer text, created_at timestamptz, closed_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform mg_admin_check();
  return query
  select i.id, i.user_id, p.display_name, p.status, i.kind, i.body, i.meta, i.status, i.answer, i.created_at, i.closed_at
  from mg_inquiries i left join mg_profiles p on p.id = i.user_id
  where p_all or i.status <> 'closed'
  order by (i.status = 'closed'), i.created_at desc
  limit 200;
end $$;

create or replace function public.mg_admin_inquiry_set(p_id uuid, p_status text, p_answer text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform mg_admin_check();
  if p_status not in ('open', 'reviewing', 'closed') then raise exception '바꿀 수 없는 상태예요'; end if;
  update mg_inquiries set status = p_status,
    answer = coalesce(nullif(btrim(left(p_answer, 1000)), ''), answer),
    closed_at = case when p_status = 'closed' then now() end
  where id = p_id;
  if not found then raise exception '문의를 찾을 수 없어요'; end if;
  insert into mg_admin_actions (admin_id, target_id, action, note) values (auth.uid(), p_id, 'inquiry_' || p_status, null);
end $$;

revoke execute on function public.mg_inquiry_send(text, text, jsonb), public.mg_my_inquiries(),
  public.mg_admin_inquiries(boolean), public.mg_admin_inquiry_set(uuid, text, text) from public, anon;
grant execute on function public.mg_inquiry_send(text, text, jsonb), public.mg_my_inquiries(),
  public.mg_admin_inquiries(boolean), public.mg_admin_inquiry_set(uuid, text, text) to authenticated;

-- 처리 완료 1년 뒤 지운다
select cron.schedule('mg-inquiry-purge', '23 4 * * *', $$delete from public.mg_inquiries where status = 'closed' and closed_at < now() - interval '1 year'$$);
