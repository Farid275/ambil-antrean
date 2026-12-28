-- Data untuk halaman pengaturan, termasuk loket yang dinonaktifkan. Berjalan dengan
-- hak pemanggil, jadi Row Level Security tetap berlaku. Null kalau bukan miliknya.
create function public.owner_settings(p_queue uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', q.id, 'name', q.name, 'slug', q.slug, 'prefix', q.prefix,
    'est_minutes', q.est_minutes, 'max_waiting', q.max_waiting, 'expires_at', q.expires_at,
    'in_line', (
      select count(*) from public.tickets t join public.sessions s on s.id = t.session_id
      where s.queue_id = q.id and s.status <> 'closed' and t.status in ('waiting', 'called')
    ),
    'counters', (
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'is_active', c.is_active)
        order by c.is_active desc, char_length(c.name), c.name)
      from public.counters c where c.queue_id = q.id
    )
  )
  from public.queues q
  where q.id = p_queue and (q.expires_at is null or q.expires_at > now())
$$;

revoke all on function public.owner_settings from public, anon, authenticated, service_role;
grant execute on function public.owner_settings to authenticated;
