-- Memory Garden 1.0.4: 올해의 정원 결산
-- 호출한 사람 본인의 한 해 기록만 센다 (security invoker: 기존 RLS 그대로 적용).
create or replace function public.mg_wrapped(p_year int)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with b as (
    select make_timestamptz(p_year, 1, 1, 0, 0, 0, 'Asia/Seoul') as s,
           make_timestamptz(p_year + 1, 1, 1, 0, 0, 0, 'Asia/Seoul') as e,
           auth.uid() as me
  ),
  l as (
    select x.kind, x.style, x.deliver_at, x.sender_id = b.me as mine,
           case when x.sender_id = b.me then x.recipient_id else x.sender_id end as partner
    from mg_letters x, b
    where b.me is not null and (x.sender_id = b.me or x.recipient_id = b.me)
      and x.delivered and x.deliver_at >= b.s and x.deliver_at < b.e
  ),
  m as (
    select x.created_at, x.image_path, x.sender_id = b.me as mine,
           case when x.sender_id = b.me then x.recipient_id else x.sender_id end as partner
    from mg_messages x, b
    where b.me is not null and (x.sender_id = b.me or x.recipient_id = b.me)
      and x.created_at >= b.s and x.created_at < b.e
  )
  select jsonb_build_object(
    'year', p_year,
    'got',  (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) n from l where not mine group by kind) t),
    'sent', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) n from l where mine group by kind) t),
    'flowers', (select coalesce(jsonb_agg(distinct x.style), '[]') from mg_letters x, b
                where x.recipient_id = b.me and x.kind = 'flower' and x.delivered and x.deliver_at < b.e),
    'messages', (select count(*) from m),
    'photos', (select count(*) from m where image_path is not null),
    'top', (select coalesce(jsonb_agg(t), '[]') from (select partner as id, count(*) as n from m group by partner order by n desc, max(created_at) desc limit 3) t),
    'friends', (select count(distinct p) from (select partner p from m union select partner from l) z),
    'months', (select jsonb_agg(coalesce(c.n, 0) order by g.mo) from generate_series(1, 12) g(mo)
               left join (select extract(month from (t at time zone 'Asia/Seoul'))::int mo, count(*) n
                          from (select deliver_at t from l union all select created_at from m) u group by 1) c on c.mo = g.mo)
  );
$$;
revoke execute on function public.mg_wrapped(int) from public, anon;
grant execute on function public.mg_wrapped(int) to authenticated;
