-- Reviews of houses and suggestions of new ones.
--
-- Visitors read and write these tables straight from the browser through PostgREST, as the
-- database role "anon". There is no application server in between, so the rules in this file
-- ARE the API: what "anon" may see, what it may send, and how much of it.

do $$
begin
  -- Supabase ships this role; a plain Postgres (local development, tests) does not.
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
end
$$;

create table reviews (
  id bigint generated always as identity primary key,
  -- The id of a house in src/data/places.json.
  place_id text not null
    check (char_length(place_id) <= 120 and place_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  author text not null check (char_length(btrim(author)) between 2 and 40),
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(btrim(body)) between 10 and 1000),
  moto_parking boolean not null default false,
  good_for_groups boolean not null default false,
  -- Nothing is public until someone has read it and set this to 'approved'.
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create index reviews_approved_by_place on reviews (place_id, created_at desc)
  where status = 'approved';
create index reviews_created_at on reviews (created_at);

create table suggestions (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  town text not null check (char_length(btrim(town)) between 2 and 80),
  why text not null check (char_length(btrim(why)) between 10 and 1000),
  dishes text check (char_length(dishes) <= 200),
  link text check (char_length(link) <= 300 and link ~ '^https?://'),
  -- Email or phone, only so we can answer. Never readable through the API.
  contact text check (char_length(contact) <= 120),
  status text not null default 'new' check (status in ('new', 'added', 'declined')),
  created_at timestamptz not null default now()
);

create index suggestions_created_at on suggestions (created_at);

-- A ceiling on how much can arrive in an hour, so a script cannot fill the database.
-- SQLSTATE PT429 makes PostgREST answer "429 Too Many Requests".
create function enforce_hourly_cap() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cap constant integer := tg_argv[0]::integer;
  recent integer;
begin
  execute format(
    'select count(*) from %I.%I where created_at > now() - interval ''1 hour''',
    tg_table_schema, tg_table_name
  ) into recent;
  if recent >= cap then
    raise sqlstate 'PT429' using
      message = 'Too many submissions in the last hour',
      hint = 'Try again later';
  end if;
  return new;
end
$$;

create trigger reviews_hourly_cap before insert on reviews
  for each row execute function enforce_hourly_cap('40');
create trigger suggestions_hourly_cap before insert on suggestions
  for each row execute function enforce_hourly_cap('20');

-- Start from nothing: Supabase grants its API roles everything on new tables by default.
revoke all on table reviews, suggestions from public;
do $$
declare
  api_role text;
begin
  foreach api_role in array array['anon', 'authenticated'] loop
    if exists (select from pg_roles where rolname = api_role) then
      execute format('revoke all on table reviews, suggestions from %I', api_role);
    end if;
  end loop;
end
$$;

-- The migration runner's bookkeeping table sits in the same schema, so the API would expose it
-- too. Lock it: no grants, and row-level security with no policy lets nobody but the owner in.
do $$
declare
  api_role text;
begin
  if to_regclass('public.schema_migrations') is not null then
    alter table public.schema_migrations enable row level security;
    revoke all on table public.schema_migrations from public;
    foreach api_role in array array['anon', 'authenticated'] loop
      if exists (select from pg_roles where rolname = api_role) then
        execute format('revoke all on table public.schema_migrations from %I', api_role);
      end if;
    end loop;
  end if;
end
$$;

grant usage on schema public to anon;

-- Column by column: "status" cannot be set and "contact" cannot be read by a visitor.
grant select (id, place_id, author, rating, body, moto_parking, good_for_groups, created_at)
  on reviews to anon;
grant insert (place_id, author, rating, body, moto_parking, good_for_groups)
  on reviews to anon;
grant insert (name, town, why, dishes, link, contact)
  on suggestions to anon;

alter table reviews enable row level security;
alter table suggestions enable row level security;

create policy reviews_read_approved on reviews
  for select to anon using (status = 'approved');
create policy reviews_send_pending on reviews
  for insert to anon with check (status = 'pending');
create policy suggestions_send_new on suggestions
  for insert to anon with check (status = 'new');

-- Tell PostgREST the tables exist now, instead of waiting for its next schema reload.
notify pgrst, 'reload schema';
