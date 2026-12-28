-- Tabel dan hak akses Ambil Antrean.
--
-- Prinsipnya: semua tertutup, lalu dibuka satu per satu.
--   * Pengunjung (anon) tidak punya akses ke tabel atau fungsi apa pun.
--   * Pemilik (authenticated) hanya bisa MEMBACA antreannya sendiri.
--   * Semua perubahan lewat fungsi di migrasi berikutnya.

-- Supabase dan PostgreSQL bisa memberi akses otomatis ke objek baru. Matikan,
-- supaya fungsi atau tabel yang ditambahkan nanti tidak terbuka tanpa sengaja.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;

-- Tempat fungsi inti. Skema ini tidak dibuka lewat Data API.
create schema private;
revoke all on schema private from public;

create type public.session_status as enum ('open', 'paused', 'closed');
create type public.ticket_status as enum ('waiting', 'called', 'done', 'skipped', 'cancelled');

create table public.queues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60 and name = btrim(name) and name !~ '[[:cntrl:]]'),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  prefix text not null check (prefix ~ '^[A-Z]{1,2}$'),
  est_minutes smallint not null check (est_minutes between 1 and 240),
  max_waiting smallint not null default 100 check (max_waiting between 1 and 500),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index queues_owner_id_idx on public.queues (owner_id);

create table public.counters (
  id uuid primary key default gen_random_uuid(),
  queue_id uuid not null references public.queues (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30 and name = btrim(name) and name !~ '[[:cntrl:]]'),
  is_active boolean not null default true,
  unique (queue_id, name)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  queue_id uuid not null references public.queues (id) on delete cascade,
  status public.session_status not null default 'open',
  last_number integer not null default 0 check (last_number >= 0),
  version bigint not null default 0,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  check ((status = 'closed') = (closed_at is not null))
);
create index sessions_queue_id_idx on public.sessions (queue_id, opened_at desc);
-- Hanya satu sesi berjalan per antrean.
create unique index sessions_one_active_idx on public.sessions (queue_id) where status <> 'closed';

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  number integer not null check (number > 0),
  position numeric not null,
  -- SHA-256 dari token pengunjung. Kosong kalau nomor ditambahkan oleh pemilik.
  token_hash bytea unique check (octet_length(token_hash) = 32),
  -- HMAC alamat IP, hanya untuk membatasi kecepatan. Dihapus setelah sehari.
  network_hash bytea check (octet_length(network_hash) = 32),
  name text check (char_length(name) between 1 and 40 and name = btrim(name) and name !~ '[[:cntrl:]]'),
  status public.ticket_status not null default 'waiting',
  counter_id uuid references public.counters (id) on delete cascade,
  created_at timestamptz not null default now(),
  called_at timestamptz,
  finished_at timestamptz,
  unique (session_id, number),
  check (status <> 'called' or (counter_id is not null and called_at is not null))
);
create index tickets_waiting_idx on public.tickets (session_id, position, number) where status = 'waiting';
create index tickets_counter_id_idx on public.tickets (counter_id);
-- Satu loket hanya memanggil satu nomor.
create unique index tickets_one_called_idx on public.tickets (counter_id) where status = 'called';

alter table public.queues enable row level security;
alter table public.counters enable row level security;
alter table public.sessions enable row level security;
alter table public.tickets enable row level security;

revoke all on public.queues, public.counters, public.sessions, public.tickets
  from public, anon, authenticated, service_role;

grant select on public.queues, public.counters, public.sessions to authenticated;
-- token_hash dan network_hash sengaja tidak bisa dibaca, bahkan oleh pemilik.
grant select (id, session_id, number, position, name, status, counter_id, created_at, called_at, finished_at)
  on public.tickets to authenticated;

create policy "pemilik membaca antreannya" on public.queues
  for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "pemilik membaca loketnya" on public.counters
  for select to authenticated
  using (queue_id in (select q.id from public.queues q where q.owner_id = (select auth.uid())));

create policy "pemilik membaca sesinya" on public.sessions
  for select to authenticated
  using (queue_id in (select q.id from public.queues q where q.owner_id = (select auth.uid())));

create policy "pemilik membaca nomornya" on public.tickets
  for select to authenticated
  using (session_id in (
    select s.id from public.sessions s
    join public.queues q on q.id = s.queue_id
    where q.owner_id = (select auth.uid())
  ));

-- Siaran Realtime: siapa pun boleh MENERIMA, isinya tidak memuat nama atau token.
-- Tidak ada aturan insert, jadi tidak ada klien yang bisa mengirim siaran palsu.
create policy "menerima siaran antrean" on realtime.messages
  for select to anon, authenticated
  using (
    extension = 'broadcast'
    and (select realtime.topic()) ~ '^queue:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );
