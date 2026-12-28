-- Bacaan untuk halaman pemilik. Berjalan dengan hak pemanggil (security invoker),
-- jadi Row Level Security tetap menyaring barisnya.

create function public.owner_queues() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id, 'name', q.name, 'prefix', q.prefix, 'expires_at', q.expires_at,
    'status', coalesce(s.status, 'closed'),
    'waiting', (select count(*) from public.tickets t where t.session_id = s.id and t.status = 'waiting')
  ) order by q.created_at desc), '[]'::jsonb)
  from public.queues q
  left join public.sessions s on s.queue_id = q.id and s.status <> 'closed'
  where q.expires_at is null or q.expires_at > now()
$$;

-- Null kalau antreannya tidak ada atau milik orang lain.
create function public.owner_queue(p_queue uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', q.id, 'name', q.name, 'slug', q.slug, 'prefix', q.prefix, 'expires_at', q.expires_at,
    'status', coalesce(s.status, 'closed'),
    'counters', (
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by char_length(c.name), c.name)
      from public.counters c where c.queue_id = q.id and c.is_active
    ),
    'tickets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'number', t.number, 'name', t.name, 'status', t.status, 'counter_id', t.counter_id
      ) order by t.position, t.number)
      from public.tickets t
      where t.session_id = s.id and t.status in ('waiting', 'called', 'skipped')
    ), '[]'::jsonb),
    'can_resume', s.id is null and exists (
      select 1 from public.sessions o where o.queue_id = q.id and o.closed_at > now() - interval '12 hours'
    )
  )
  from public.queues q
  left join public.sessions s on s.queue_id = q.id and s.status <> 'closed'
  where q.id = p_queue and (q.expires_at is null or q.expires_at > now())
$$;

revoke all on function public.owner_queues, public.owner_queue from public, anon, authenticated, service_role;
grant execute on function public.owner_queues, public.owner_queue to authenticated;
