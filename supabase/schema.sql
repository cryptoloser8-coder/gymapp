-- Dziennik siłowni: synchronizacja między urządzeniami.
-- Wklej całość w Supabase → SQL Editor → Run. Można uruchomić ponownie bez szkody.

create table if not exists public.records (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text    not null,               -- nazwa tabeli w aplikacji (exercises, plans, sets, ...)
  id         bigint  not null,               -- id wiersza w aplikacji
  data       jsonb,                          -- cały wiersz
  deleted    boolean not null default false, -- usunięty na którymś urządzeniu
  updated_at bigint  not null default 0,     -- czas zmiany na urządzeniu (ms)
  server_at  timestamptz not null default now(),
  primary key (user_id, tbl, id)
);

create index if not exists records_user_server_at on public.records (user_id, server_at);

-- Każdy zalogowany widzi i zmienia wyłącznie własne wiersze.
alter table public.records enable row level security;
drop policy if exists "own records" on public.records;
create policy "own records" on public.records
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Czas serwera przy każdym zapisie: po nim urządzenia pobierają nowe zmiany.
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.server_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();

-- Dostęp przez API tylko dla zalogowanych (projekt ma wyłączone automatyczne nadawanie uprawnień).
revoke all on table public.records from anon;
grant select, insert, update, delete on table public.records to authenticated;
