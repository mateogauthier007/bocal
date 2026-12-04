-- Bocal : à exécuter une fois dans Supabase (SQL Editor > New query > Run).
-- Une seule table : une ligne par journée, par aliment, et une pour les réglages.

create table if not exists public.records (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text    not null check (kind in ('day', 'food', 'settings')),
  id         text    not null,
  data       jsonb,
  deleted    boolean not null default false,
  updated_at bigint  not null,           -- horodatage de la modification sur l'appareil (ms)
  server_at  timestamptz not null default now(), -- horodatage serveur, pour ne récupérer que les nouveautés
  primary key (user_id, kind, id)
);

create index if not exists records_user_server_at on public.records (user_id, server_at);

-- Le serveur date lui-même chaque écriture (indépendant de l'horloge des appareils).
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.server_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.records_touch();

-- Sécurité : chaque compte ne peut lire et écrire que ses propres lignes.
alter table public.records enable row level security;

drop policy if exists "records: propriétaire uniquement" on public.records;
create policy "records: propriétaire uniquement" on public.records
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Accès à la table pour les comptes connectés (les nouveaux projets Supabase ne l'accordent plus
-- automatiquement). Les visiteurs non connectés (rôle anon) n'ont aucun accès.
grant select, insert, update, delete on public.records to authenticated;
