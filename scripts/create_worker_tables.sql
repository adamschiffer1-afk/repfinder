-- Worker link tracking: who (logged in through Discord) copied / opened which agent link.
-- Run once in Supabase → SQL Editor.

create table if not exists workers (
  discord_id  text primary key,
  name        text,
  image       text,
  active      boolean not null default true,
  added_at    timestamptz not null default now()
);

create table if not exists worker_link_events (
  id            bigserial primary key,
  discord_id    text not null,
  action        text not null check (action in ('copy', 'open')),
  product_id    text,
  product_name  text,
  source_link   text,          -- original Weidian / Taobao / 1688 link
  item_id       text,          -- item id from that link, to match with Weidian orders
  agent         text,
  agent_link    text,
  path          text,
  created_at    timestamptz not null default now()
);

create index if not exists worker_link_events_worker_time on worker_link_events (discord_id, created_at desc);
create index if not exists worker_link_events_time on worker_link_events (created_at desc);

-- Only the server (service role) reads and writes these tables.
alter table workers enable row level security;
alter table worker_link_events enable row level security;

-- Step 2: what the person wants to do (form on /pracownik before the Discord login).
-- role: 'clients' = pozyskiwanie klientów na strony internetowe
--       'kakobuy' = załatwianie osób, które zamawiają na KakoBuy
--       'links'   = wysyłanie linków
create table if not exists worker_requests (
  discord_id  text primary key,
  role        text not null check (role in ('clients', 'kakobuy', 'links')),
  name        text,
  image       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table workers add column if not exists role text;
alter table worker_requests enable row level security;

-- Step 3: several roles can be picked; role holds a comma-separated list ("clients,links"),
-- validated by the server (src/lib/workerRoles.js).
alter table worker_requests drop constraint if exists worker_requests_role_check;
