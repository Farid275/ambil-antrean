-- Fungsi Ambil Antrean.
--
-- private.*  fungsi inti (security definer). Tidak terbuka lewat Data API.
-- public.*   pembungkus tipis (security invoker) yang boleh dipanggil dari luar.
--
-- Setiap perubahan mengunci baris sesi lebih dulu, jadi perubahan dalam satu
-- antrean selalu bergiliran dan `version` selalu naik berurutan.
--
-- Kesalahan yang bisa ditampilkan ke pengguna memakai SQLSTATE P0001 dengan kode
-- pendek sebagai pesan, misalnya `queue_full`.

-- ---------------------------------------------------------------- pembantu

create function private.fail(p_code text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_code;
end $$;

create function private.clean_text(p_value text, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text;
begin
  -- Penanda arah teks yang tak terlihat bisa membalik tulisan di layar pemilik.
  v := regexp_replace(p_value, U&'[\200E\200F\202A-\202E\2066-\2069]', '', 'g');
  v := nullif(btrim(regexp_replace(v, '[[:cntrl:][:space:]]+', ' ', 'g')), '');
  if char_length(v) > p_max then
    raise exception using errcode = 'P0001', message = 'text_too_long';
  end if;
  return v;
end $$;

create function private.parse_hash(p_hex text) returns bytea
language plpgsql immutable set search_path = '' as $$
begin
  if p_hex is null or p_hex !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'P0001', message = 'invalid_token';
  end if;
  return decode(p_hex, 'hex');
end $$;

-- Antrean milik orang lain dan antrean yang tidak ada memberi jawaban yang sama.
create function private.require_owner(p_queue uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.queues q
    where q.id = p_queue
      and q.owner_id = (select auth.uid())
      and (q.expires_at is null or q.expires_at > now())
  ) then
    perform private.fail('not_found');
  end if;
end $$;

create function private.lock_active_session(p_queue uuid) returns public.sessions
language plpgsql security definer set search_path = '' as $$
declare
  v public.sessions;
begin
  select * into v from public.sessions s
  where s.queue_id = p_queue and s.status <> 'closed'
  for update;
  if not found then
    perform private.fail('queue_closed');
  end if;
  return v;
end $$;

-- Mengunci sesi milik pemilik yang memanggil, lalu mengembalikan nomornya.
create function private.lock_owned_ticket(p_ticket uuid) returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  v_queue uuid;
  v_session public.sessions;
  v public.tickets;
begin
  select s.queue_id into v_queue
  from public.tickets t join public.sessions s on s.id = t.session_id
  where t.id = p_ticket;
  perform private.require_owner(v_queue);
  v_session := private.lock_active_session(v_queue);
  -- Dibaca setelah terkunci, supaya statusnya pasti yang terbaru.
  select * into v from public.tickets t where t.id = p_ticket and t.session_id = v_session.id;
  if not found then
    perform private.fail('queue_closed');
  end if;
  return v;
end $$;

-- Keadaan antrean yang aman dilihat siapa pun: tidak ada nama, token, atau id nomor.
create function private.snapshot(p_session uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'session', s.id,
    'version', s.version,
    'status', s.status,
    'name', q.name,
    'prefix', q.prefix,
    'called', coalesce((
      select jsonb_agg(jsonb_build_object('number', t.number, 'counter', c.name) order by t.called_at desc, t.number desc)
      from public.tickets t join public.counters c on c.id = t.counter_id
      where t.session_id = s.id and t.status = 'called'
    ), '[]'::jsonb),
    'waiting', coalesce((
      select jsonb_agg(t.number order by t.position, t.number)
      from public.tickets t
      where t.session_id = s.id and t.status = 'waiting'
    ), '[]'::jsonb),
    'minutes_per_person', (
      select case when count(*) >= 3
        then round((percentile_cont(0.5) within group (order by d.minutes))::numeric, 1)
        else q.est_minutes end
      from (
        select extract(epoch from t.finished_at - t.called_at) / 60 as minutes
        from public.tickets t
        where t.session_id = s.id and t.status = 'done' and t.called_at is not null
        order by t.finished_at desc
        limit 10
      ) d
    ),
    'active_counters', greatest(1, (
      select count(distinct t.counter_id)
      from public.tickets t
      where t.session_id = s.id and t.called_at > now() - interval '30 minutes'
    ))
  )
  from public.sessions s join public.queues q on q.id = s.queue_id
  where s.id = p_session
$$;

-- Dipanggil di akhir setiap perubahan, saat sesi masih terkunci.
create function private.publish(p_session uuid, p_event text default 'change', p_extra jsonb default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_queue uuid;
begin
  update public.sessions set version = version + 1 where id = p_session returning queue_id into v_queue;
  perform realtime.send(private.snapshot(p_session) || p_extra, p_event, 'queue:' || v_queue::text, true);
end $$;

-- Untuk perubahan pengaturan: layar yang terbuka ikut berubah kalau antrean buka.
create function private.publish_active(p_queue uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
begin
  select s.id into v_session from public.sessions s
  where s.queue_id = p_queue and s.status <> 'closed' for update;
  if found then perform private.publish(v_session); end if;
end $$;

create function private.end_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Loket harus bebas saat sesi berikutnya dibuka. Yang sedang dipanggil kembali
  -- menunggu di urutannya semula, supaya gilirannya tidak hangus kalau dilanjutkan.
  update public.tickets set status = 'waiting', counter_id = null, called_at = null
  where session_id = p_session and status = 'called';
  update public.sessions set status = 'closed', closed_at = now() where id = p_session;
  perform private.publish(p_session);
end $$;

create function private.issue_ticket(p_session uuid, p_name text, p_token bytea, p_network bytea) returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  v_number integer;
  v public.tickets;
begin
  update public.sessions set last_number = last_number + 1 where id = p_session returning last_number into v_number;
  insert into public.tickets (session_id, number, position, name, token_hash, network_hash)
  values (p_session, v_number, v_number, private.clean_text(p_name, 40), p_token, p_network)
  returning * into v;
  perform private.publish(p_session);
  return v;
end $$;

-- ---------------------------------------------------------------- pemilik

create function private.create_queue(p_name text, p_prefix text, p_counters integer, p_est_minutes integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_anonymous boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_name text := private.clean_text(p_name, 60);
  v_base text;
  v_queue public.queues;
begin
  if v_uid is null then perform private.fail('not_signed_in'); end if;
  if v_name is null or p_prefix is null or p_prefix !~ '^[A-Z]{1,2}$'
     or p_counters is null or p_counters not between 1 and 20
     or p_est_minutes is null or p_est_minutes not between 1 and 240 then
    perform private.fail('invalid_input');
  end if;

  -- Dua permintaan bersamaan tidak boleh melewati batas jumlah antrean.
  perform pg_advisory_xact_lock(hashtextextended('create_queue:' || v_uid::text, 0));
  if (select count(*) from public.queues q where q.owner_id = v_uid and (q.expires_at is null or q.expires_at > now())) >= (case when v_anonymous then 1 else 20 end) then
    perform private.fail('too_many_queues');
  end if;

  v_base := btrim(left(btrim(regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g'), '-'), 40), '-');
  insert into public.queues (owner_id, name, slug, prefix, est_minutes, expires_at)
  values (
    v_uid, v_name,
    coalesce(nullif(v_base, ''), 'antrean') || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8),
    p_prefix, p_est_minutes,
    case when v_anonymous then now() + interval '24 hours' end
  ) returning * into v_queue;

  insert into public.counters (queue_id, name)
  select v_queue.id, 'Loket ' || n from generate_series(1, p_counters) n;

  return jsonb_build_object('id', v_queue.id, 'slug', v_queue.slug);
end $$;

create function private.update_queue(p_queue uuid, p_name text, p_prefix text, p_est_minutes integer, p_max_waiting integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := private.clean_text(p_name, 60);
begin
  perform private.require_owner(p_queue);
  if v_name is null or p_prefix is null or p_prefix !~ '^[A-Z]{1,2}$'
     or p_est_minutes is null or p_est_minutes not between 1 and 240
     or p_max_waiting is null or p_max_waiting not between 1 and 500 then
    perform private.fail('invalid_input');
  end if;
  update public.queues
  set name = v_name, prefix = p_prefix, est_minutes = p_est_minutes, max_waiting = p_max_waiting
  where id = p_queue;
  perform private.publish_active(p_queue);
end $$;

create function private.delete_queue(p_queue uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
begin
  perform private.require_owner(p_queue);
  perform 1 from public.queues q where q.id = p_queue for update;
  select s.id into v_session from public.sessions s
  where s.queue_id = p_queue and s.status <> 'closed' for update;
  -- Beri tahu layar yang masih terbuka sebelum datanya hilang.
  if found then perform private.end_session(v_session); end if;
  delete from public.queues where id = p_queue;
end $$;

create function private.add_counter(p_queue uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := private.clean_text(p_name, 30);
  v_id uuid;
begin
  perform private.require_owner(p_queue);
  if v_name is null then perform private.fail('invalid_input'); end if;
  perform 1 from public.queues q where q.id = p_queue for update;
  if (select count(*) from public.counters c where c.queue_id = p_queue) >= 50 then
    perform private.fail('too_many_counters');
  end if;
  insert into public.counters (queue_id, name) values (p_queue, v_name) returning id into v_id;
  return v_id;
exception when unique_violation then
  perform private.fail('name_taken');
  return null;
end $$;

create function private.update_counter(p_counter uuid, p_name text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := private.clean_text(p_name, 30);
  v_queue uuid;
begin
  select c.queue_id into v_queue from public.counters c where c.id = p_counter;
  perform private.require_owner(v_queue);
  if v_name is null or p_active is null then perform private.fail('invalid_input'); end if;
  perform 1 from public.queues q where q.id = v_queue for update;
  -- Mengunci sesi supaya tidak bertabrakan dengan panggilan di loket ini.
  perform 1 from public.sessions s where s.queue_id = v_queue and s.status <> 'closed' for update;
  if not p_active then
    if exists (select 1 from public.tickets t where t.counter_id = p_counter and t.status = 'called') then
      perform private.fail('counter_busy');
    end if;
    if not exists (select 1 from public.counters c where c.queue_id = v_queue and c.is_active and c.id <> p_counter) then
      perform private.fail('last_counter');
    end if;
  end if;
  update public.counters set name = v_name, is_active = p_active where id = p_counter;
  perform private.publish_active(v_queue);
exception when unique_violation then
  perform private.fail('name_taken');
end $$;

-- p_resume: lanjutkan sesi terakhir, misalnya karena tidak sengaja ditutup.
create function private.open_queue(p_queue uuid, p_resume boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_owner(p_queue);
  if p_resume is null then perform private.fail('invalid_input'); end if;
  perform 1 from public.queues q where q.id = p_queue for update;
  if exists (select 1 from public.sessions s where s.queue_id = p_queue and s.status <> 'closed') then
    perform private.fail('already_open');
  end if;
  if p_resume then
    select s.id into v_id from public.sessions s
    where s.queue_id = p_queue and s.closed_at > now() - interval '12 hours'
    order by s.opened_at desc limit 1
    for update;
    if v_id is null then perform private.fail('nothing_to_resume'); end if;
    update public.sessions set status = 'open', closed_at = null where id = v_id;
  else
    insert into public.sessions (queue_id) values (p_queue) returning id into v_id;
  end if;
  perform private.publish(v_id);
  return v_id;
end $$;

create function private.pause_queue(p_queue uuid, p_paused boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.sessions;
begin
  perform private.require_owner(p_queue);
  if p_paused is null then perform private.fail('invalid_input'); end if;
  v := private.lock_active_session(p_queue);
  update public.sessions
  set status = case when p_paused then 'paused' else 'open' end::public.session_status
  where id = v.id;
  perform private.publish(v.id);
end $$;

create function private.close_queue(p_queue uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.sessions;
begin
  perform private.require_owner(p_queue);
  v := private.lock_active_session(p_queue);
  perform private.end_session(v.id);
end $$;

-- p_current: nomor yang sedang tampil di layar pemilik (null kalau kosong).
-- Kalau sudah berbeda, permintaan ditolak. Tanpa ini, ketukan ganda akan
-- langsung menyelesaikan orang yang baru saja dipanggil.
create function private.call_next(p_queue uuid, p_counter uuid, p_current uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.sessions;
  v_current uuid;
  v_next public.tickets;
begin
  perform private.require_owner(p_queue);
  v_session := private.lock_active_session(p_queue);
  if not exists (select 1 from public.counters c where c.id = p_counter and c.queue_id = p_queue and c.is_active) then
    perform private.fail('not_found');
  end if;

  select t.id into v_current from public.tickets t
  where t.counter_id = p_counter and t.session_id = v_session.id and t.status = 'called';
  if v_current is distinct from p_current then
    perform private.fail('stale');
  end if;

  update public.tickets set status = 'done', finished_at = clock_timestamp() where id = v_current;

  update public.tickets set status = 'called', counter_id = p_counter, called_at = clock_timestamp()
  where id = (
    select t.id from public.tickets t
    where t.session_id = v_session.id and t.status = 'waiting'
    order by t.position, t.number limit 1
  ) returning * into v_next;

  if v_current is not null or v_next.id is not null then
    perform private.publish(v_session.id);
  end if;
  return case when v_next.id is null then null
    else jsonb_build_object('id', v_next.id, 'number', v_next.number, 'name', v_next.name) end;
end $$;

create function private.finish_ticket(p_ticket uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.tickets := private.lock_owned_ticket(p_ticket);
begin
  if v.status <> 'called' then perform private.fail('stale'); end if;
  update public.tickets set status = 'done', finished_at = clock_timestamp() where id = v.id;
  perform private.publish(v.session_id);
end $$;

create function private.skip_ticket(p_ticket uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.tickets := private.lock_owned_ticket(p_ticket);
begin
  if v.status <> 'called' then perform private.fail('stale'); end if;
  update public.tickets set status = 'skipped', finished_at = clock_timestamp() where id = v.id;
  perform private.publish(v.session_id);
end $$;

create function private.recall_ticket(p_ticket uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.tickets := private.lock_owned_ticket(p_ticket);
begin
  if v.status <> 'called' then perform private.fail('stale'); end if;
  perform private.publish(v.session_id, 'recall', jsonb_build_object('recalled', v.number));
end $$;

-- Yang dilewati masuk lagi setelah dua orang terdepan.
create function private.return_ticket(p_ticket uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.tickets := private.lock_owned_ticket(p_ticket);
  v_before numeric;
  v_after numeric;
begin
  if v.status <> 'skipped' then perform private.fail('stale'); end if;
  select max(w.position) into v_before from (
    select t.position from public.tickets t
    where t.session_id = v.session_id and t.status = 'waiting'
    order by t.position, t.number limit 2
  ) w;
  select t.position into v_after from public.tickets t
  where t.session_id = v.session_id and t.status = 'waiting'
  order by t.position, t.number offset 2 limit 1;
  if v_after is null then
    -- Tetap di depan nomor baru berikutnya.
    select s.last_number + 1 into v_after from public.sessions s where s.id = v.session_id;
  end if;
  update public.tickets
  set status = 'waiting', counter_id = null, called_at = null, finished_at = null,
      position = (coalesce(v_before, v_after - 1) + v_after) / 2
  where id = v.id;
  perform private.publish(v.session_id);
end $$;

create function private.cancel_ticket(p_ticket uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.tickets := private.lock_owned_ticket(p_ticket);
begin
  if v.status not in ('waiting', 'skipped') then perform private.fail('stale'); end if;
  update public.tickets set status = 'cancelled', finished_at = clock_timestamp() where id = v.id;
  perform private.publish(v.session_id);
end $$;

-- Untuk orang yang datang tanpa HP.
create function private.add_ticket(p_queue uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.sessions;
  v public.tickets;
begin
  perform private.require_owner(p_queue);
  v_session := private.lock_active_session(p_queue);
  if (select count(*) from public.tickets t where t.session_id = v_session.id and t.status = 'waiting') >= 500 then
    perform private.fail('queue_full');
  end if;
  v := private.issue_ticket(v_session.id, p_name, null, null);
  return jsonb_build_object('id', v.id, 'number', v.number);
end $$;

-- ---------------------------------------------------------------- pengunjung

create function private.visitor_queue(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.queues;
  v_session uuid;
begin
  select * into v from public.queues q
  where q.slug = p_slug and (q.expires_at is null or q.expires_at > now());
  if not found then perform private.fail('not_found'); end if;
  select s.id into v_session from public.sessions s where s.queue_id = v.id and s.status <> 'closed';
  return jsonb_build_object(
    'id', v.id, 'name', v.name, 'slug', v.slug, 'prefix', v.prefix, 'max_waiting', v.max_waiting,
    'state', private.snapshot(v_session)
  );
end $$;

create function private.visitor_ticket(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hash bytea := private.parse_hash(p_token_hash);
  v jsonb;
begin
  select jsonb_build_object(
    'number', t.number, 'status', t.status, 'name', t.name, 'counter', c.name,
    'queue', jsonb_build_object('id', q.id, 'name', q.name, 'slug', q.slug, 'prefix', q.prefix),
    'state', private.snapshot(s.id)
  ) into v
  from public.tickets t
  join public.sessions s on s.id = t.session_id
  join public.queues q on q.id = s.queue_id
  left join public.counters c on c.id = t.counter_id
  where t.token_hash = v_hash and (q.expires_at is null or q.expires_at > now());
  if v is null then perform private.fail('not_found'); end if;
  return v;
end $$;

-- Aman dikirim ulang: token yang sama selalu mendapat nomor yang sama.
create function private.visitor_take(p_slug text, p_token_hash text, p_name text, p_network_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hash bytea := private.parse_hash(p_token_hash);
  v_network bytea := private.parse_hash(p_network_hash);
  v_queue public.queues;
  v_session public.sessions;
  v_owner_queue uuid;
begin
  select * into v_queue from public.queues q
  where q.slug = p_slug and (q.expires_at is null or q.expires_at > now());
  if not found then perform private.fail('not_found'); end if;

  -- Diperiksa dua kali: sebelum mengunci (sesi bisa saja sudah ditutup) dan
  -- sesudahnya (kiriman kembar yang datang bersamaan).
  for i in 1..2 loop
    select s.queue_id into v_owner_queue
    from public.tickets t join public.sessions s on s.id = t.session_id
    where t.token_hash = v_hash;
    if found then
      if v_owner_queue <> v_queue.id then perform private.fail('invalid_token'); end if;
      return private.visitor_ticket(p_token_hash);
    end if;
    if i = 1 then v_session := private.lock_active_session(v_queue.id); end if;
  end loop;

  if v_session.status <> 'open' then perform private.fail('queue_paused'); end if;
  if (select count(*) from public.tickets t where t.session_id = v_session.id and t.status = 'waiting') >= v_queue.max_waiting then
    perform private.fail('queue_full');
  end if;
  -- Longgar, karena satu tempat bisa berbagi satu Wi-Fi.
  if (select count(*) from public.tickets t
      where t.session_id = v_session.id and t.network_hash = v_network
        and t.created_at > now() - interval '1 minute') >= 10 then
    perform private.fail('too_fast');
  end if;

  perform private.issue_ticket(v_session.id, p_name, v_hash, v_network);
  return private.visitor_ticket(p_token_hash);
end $$;

create function private.visitor_cancel(p_token_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_hash bytea := private.parse_hash(p_token_hash);
  v_session uuid;
  v_status public.session_status;
begin
  select t.session_id into v_session from public.tickets t where t.token_hash = v_hash;
  if not found then perform private.fail('not_found'); end if;
  select s.status into v_status from public.sessions s where s.id = v_session for update;
  if v_status = 'closed' then perform private.fail('queue_closed'); end if;
  update public.tickets set status = 'cancelled', finished_at = clock_timestamp()
  where token_hash = v_hash and status = 'waiting';
  if not found then perform private.fail('stale'); end if;
  perform private.publish(v_session);
end $$;

-- ---------------------------------------------------------------- tugas harian

create function private.run_cleanup() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid;
  v_closed integer := 0;
  v_demo integer;
  v_users integer;
  v_names integer;
begin
  delete from public.queues where expires_at <= now();
  get diagnostics v_demo = row_count;

  delete from auth.users where is_anonymous and created_at < now() - interval '2 days';
  get diagnostics v_users = row_count;

  for v_session in
    select s.id from public.sessions s
    where s.status <> 'closed' and s.opened_at < now() - interval '24 hours'
      -- Jangan menutup antrean yang masih dipakai.
      and not exists (
        select 1 from public.tickets t
        where t.session_id = s.id
          and greatest(t.created_at, t.called_at, t.finished_at) > now() - interval '6 hours'
      )
    order by s.id for update skip locked
  loop
    perform private.end_session(v_session);
    v_closed := v_closed + 1;
  end loop;

  update public.tickets set network_hash = null
  where network_hash is not null and created_at < now() - interval '1 day';

  update public.tickets t set name = null
  from public.sessions s
  where s.id = t.session_id and t.name is not null and s.closed_at < now() - interval '7 days';
  get diagnostics v_names = row_count;

  return jsonb_build_object('demo_queues', v_demo, 'anonymous_users', v_users, 'sessions_closed', v_closed, 'names_removed', v_names);
end $$;

-- ---------------------------------------------------------------- pintu masuk

create function public.create_queue(p_name text, p_prefix text, p_counters integer, p_est_minutes integer) returns jsonb
language sql set search_path = '' as $$ select private.create_queue(p_name, p_prefix, p_counters, p_est_minutes) $$;
create function public.update_queue(p_queue uuid, p_name text, p_prefix text, p_est_minutes integer, p_max_waiting integer) returns void
language sql set search_path = '' as $$ select private.update_queue(p_queue, p_name, p_prefix, p_est_minutes, p_max_waiting) $$;
create function public.delete_queue(p_queue uuid) returns void
language sql set search_path = '' as $$ select private.delete_queue(p_queue) $$;
create function public.add_counter(p_queue uuid, p_name text) returns uuid
language sql set search_path = '' as $$ select private.add_counter(p_queue, p_name) $$;
create function public.update_counter(p_counter uuid, p_name text, p_active boolean) returns void
language sql set search_path = '' as $$ select private.update_counter(p_counter, p_name, p_active) $$;
create function public.open_queue(p_queue uuid, p_resume boolean default false) returns uuid
language sql set search_path = '' as $$ select private.open_queue(p_queue, p_resume) $$;
create function public.pause_queue(p_queue uuid, p_paused boolean) returns void
language sql set search_path = '' as $$ select private.pause_queue(p_queue, p_paused) $$;
create function public.close_queue(p_queue uuid) returns void
language sql set search_path = '' as $$ select private.close_queue(p_queue) $$;
create function public.call_next(p_queue uuid, p_counter uuid, p_current uuid) returns jsonb
language sql set search_path = '' as $$ select private.call_next(p_queue, p_counter, p_current) $$;
create function public.finish_ticket(p_ticket uuid) returns void
language sql set search_path = '' as $$ select private.finish_ticket(p_ticket) $$;
create function public.skip_ticket(p_ticket uuid) returns void
language sql set search_path = '' as $$ select private.skip_ticket(p_ticket) $$;
create function public.recall_ticket(p_ticket uuid) returns void
language sql set search_path = '' as $$ select private.recall_ticket(p_ticket) $$;
create function public.return_ticket(p_ticket uuid) returns void
language sql set search_path = '' as $$ select private.return_ticket(p_ticket) $$;
create function public.cancel_ticket(p_ticket uuid) returns void
language sql set search_path = '' as $$ select private.cancel_ticket(p_ticket) $$;
create function public.add_ticket(p_queue uuid, p_name text) returns jsonb
language sql set search_path = '' as $$ select private.add_ticket(p_queue, p_name) $$;

create function public.visitor_queue(p_slug text) returns jsonb
language sql set search_path = '' as $$ select private.visitor_queue(p_slug) $$;
create function public.visitor_ticket(p_token_hash text) returns jsonb
language sql set search_path = '' as $$ select private.visitor_ticket(p_token_hash) $$;
create function public.visitor_take(p_slug text, p_token_hash text, p_name text, p_network_hash text) returns jsonb
language sql set search_path = '' as $$ select private.visitor_take(p_slug, p_token_hash, p_name, p_network_hash) $$;
create function public.visitor_cancel(p_token_hash text) returns void
language sql set search_path = '' as $$ select private.visitor_cancel(p_token_hash) $$;
create function public.run_cleanup() returns jsonb
language sql set search_path = '' as $$ select private.run_cleanup() $$;

-- Cabut semuanya, lalu beri izin sesuai daftar.
revoke all on all functions in schema private from public, anon, authenticated, service_role;
revoke all on function
  public.create_queue, public.update_queue, public.delete_queue, public.add_counter, public.update_counter,
  public.open_queue, public.pause_queue, public.close_queue, public.call_next,
  public.finish_ticket, public.skip_ticket, public.recall_ticket, public.return_ticket,
  public.cancel_ticket, public.add_ticket,
  public.visitor_queue, public.visitor_ticket, public.visitor_take, public.visitor_cancel, public.run_cleanup
from public, anon, authenticated, service_role;

grant usage on schema private to authenticated, service_role;

grant execute on function
  public.create_queue, public.update_queue, public.delete_queue, public.add_counter, public.update_counter,
  public.open_queue, public.pause_queue, public.close_queue, public.call_next,
  public.finish_ticket, public.skip_ticket, public.recall_ticket, public.return_ticket,
  public.cancel_ticket, public.add_ticket,
  private.create_queue, private.update_queue, private.delete_queue, private.add_counter, private.update_counter,
  private.open_queue, private.pause_queue, private.close_queue, private.call_next,
  private.finish_ticket, private.skip_ticket, private.recall_ticket, private.return_ticket,
  private.cancel_ticket, private.add_ticket
to authenticated;

-- Hanya server Next.js yang memegang kunci service_role.
grant execute on function
  public.visitor_queue, public.visitor_ticket, public.visitor_take, public.visitor_cancel, public.run_cleanup,
  private.visitor_queue, private.visitor_ticket, private.visitor_take, private.visitor_cancel, private.run_cleanup
to service_role;
