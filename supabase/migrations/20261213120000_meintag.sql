-- MeinTag: Datenbank, Rechte (Row Level Security), Einladungen, Flammen und Benachrichtigungen.
-- Wird von GitHub Actions mit "supabase db push" eingespielt (siehe docs/EINRICHTUNG.md).

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
create schema if not exists private;

-- ---------- Tabellen ----------
create table public.members (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '' check (char_length(name) <= 30),
  email text not null default '',
  admin boolean not null default false,
  code text not null unique,                       -- Familien-Code zum Verbinden
  invite text,                                     -- mit welcher Einladung beigetreten
  settings jsonb not null default '{}'::jsonb,     -- Benachrichtigungen, Nachtruhe
  streak_count int not null default 0,
  streak_last date,
  created_at timestamptz not null default now()
);
create unique index members_one_admin on public.members (admin) where admin;

create table public.app_invites (
  code text primary key,
  by_id uuid not null references public.members on delete cascade,
  by_name text not null default '',
  name text not null default '' check (char_length(name) <= 30),
  used boolean not null default false,
  used_by uuid references auth.users on delete set null,
  used_name text,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);

create table public.contacts (
  owner_id uuid not null references public.members on delete cascade,
  other_id uuid not null references public.members on delete cascade,
  name text not null default '',
  rel text not null default '' check (char_length(rel) <= 30),
  created_at timestamptz not null default now(),
  primary key (owner_id, other_id)
);

create table public.pages (
  id text primary key,                             -- <owner_id>_<YYYY-MM-DD>
  owner_id uuid not null default auth.uid() references public.members on delete cascade,
  owner_name text not null default '',
  day date not null,
  look text not null default 'klassik',
  slots jsonb not null default '[]'::jsonb,
  media jsonb not null default '{}'::jsonb,        -- Medien-ID -> Pfad im Speicher
  updated_at timestamptz not null default now(),
  check (id = owner_id::text || '_' || to_char(day, 'YYYY-MM-DD'))
);
create index pages_owner_day on public.pages (owner_id, day);

create table public.reactions (
  page_id text not null references public.pages on delete cascade,
  author uuid not null default auth.uid() references public.members on delete cascade,
  name text not null default '',
  emoji text not null check (char_length(emoji) <= 16),
  at timestamptz not null default now(),
  primary key (page_id, author)
);
create table public.comments (
  id bigint generated always as identity primary key,
  page_id text not null references public.pages on delete cascade,
  author uuid not null default auth.uid() references public.members on delete cascade,
  name text not null default '',
  text text not null check (char_length(text) between 1 and 500),
  at timestamptz not null default now()
);
create table public.videos (
  id bigint generated always as identity primary key,
  page_id text not null references public.pages on delete cascade,
  author uuid not null default auth.uid() references public.members on delete cascade,
  name text not null default '',
  path text not null,
  thumb_path text not null default '',
  dur numeric not null check (dur >= 0 and dur <= 24),   -- Video-Antworten: höchstens 23 Sekunden
  at timestamptz not null default now()
);
create index comments_page on public.comments (page_id, at);
create index videos_page on public.videos (page_id, at);

create table public.flames (
  pair text primary key,                           -- <uuid>_<uuid>, sortiert
  a uuid not null, b uuid not null,
  count int not null default 0,
  last_day date
);

create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references public.members on delete cascade,
  sub jsonb not null,
  ua text not null default '',
  created_at timestamptz not null default now()
);

create table private.settings (key text primary key, value text not null);

-- Zugriff über die Daten-Schnittstelle (die Feinheiten regeln die Rechte weiter unten)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.members, public.app_invites, public.contacts, public.pages, public.reactions,
  public.comments, public.videos, public.flames, public.push_subscriptions to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on schema private from anon, authenticated, public;

-- ---------- Hilfsfunktionen ----------
create or replace function public.meintag_today() returns date language sql stable
as $$ select (now() at time zone 'Europe/Berlin')::date $$;

create or replace function public.is_member() returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.members where id = auth.uid()) $$;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.members where id = auth.uid() and admin) $$;

-- darf der angemeldete Mensch Inhalte von "owner" sehen? (selbst oder verbunden)
create or replace function public.is_contact(owner uuid) returns boolean language sql stable security definer set search_path = ''
as $$ select auth.uid() is not null and (auth.uid() = owner
       or exists (select 1 from public.contacts where owner_id = owner and other_id = auth.uid())) $$;

create or replace function public.page_owner(page_id text) returns uuid language sql immutable
as $$ select split_part(page_id, '_', 1)::uuid $$;

create or replace function private.new_code(n int) returns text language sql volatile
as $$ select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      from generate_series(1, n) $$;

-- ---------- Rechte (Row Level Security) ----------
alter table public.members enable row level security;
alter table public.app_invites enable row level security;
alter table public.contacts enable row level security;
alter table public.pages enable row level security;
alter table public.reactions enable row level security;
alter table public.comments enable row level security;
alter table public.videos enable row level security;
alter table public.flames enable row level security;
alter table public.push_subscriptions enable row level security;

create policy members_read on public.members for select to authenticated using (id = auth.uid() or public.is_contact(id) or public.is_admin());
create policy members_update on public.members for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on public.members from anon, authenticated;
grant update (name, settings) on public.members to authenticated;

create policy invites_read on public.app_invites for select to authenticated using (by_id = auth.uid() and public.is_admin());
create policy invites_delete on public.app_invites for delete to authenticated using (by_id = auth.uid() and public.is_admin());
revoke insert, update on public.app_invites from anon, authenticated;

create policy contacts_read on public.contacts for select to authenticated using (owner_id = auth.uid());
create policy contacts_update on public.contacts for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke insert, delete on public.contacts from anon, authenticated;
revoke update on public.contacts from anon, authenticated;
grant update (rel) on public.contacts to authenticated;

create policy pages_read on public.pages for select to authenticated using (public.is_member() and public.is_contact(owner_id));
create policy pages_insert on public.pages for insert to authenticated with check (owner_id = auth.uid() and public.is_member());
create policy pages_update on public.pages for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy pages_delete on public.pages for delete to authenticated using (owner_id = auth.uid());

create policy rx_read on public.reactions for select to authenticated using (public.is_contact(public.page_owner(page_id)));
create policy rx_insert on public.reactions for insert to authenticated with check (author = auth.uid() and public.is_member() and public.is_contact(public.page_owner(page_id)));
create policy rx_update on public.reactions for update to authenticated using (author = auth.uid()) with check (author = auth.uid());
create policy rx_delete on public.reactions for delete to authenticated using (author = auth.uid());

create policy cm_read on public.comments for select to authenticated using (public.is_contact(public.page_owner(page_id)));
create policy cm_insert on public.comments for insert to authenticated with check (author = auth.uid() and public.is_member() and public.is_contact(public.page_owner(page_id)));
create policy cm_delete on public.comments for delete to authenticated using (author = auth.uid() or public.page_owner(page_id) = auth.uid());

create policy vd_read on public.videos for select to authenticated using (public.is_contact(public.page_owner(page_id)));
create policy vd_insert on public.videos for insert to authenticated with check (author = auth.uid() and public.is_member() and public.is_contact(public.page_owner(page_id))
  and split_part(path, '/', 1) = auth.uid()::text);
create policy vd_delete on public.videos for delete to authenticated using (author = auth.uid() or public.page_owner(page_id) = auth.uid());

create policy fl_read on public.flames for select to authenticated using (auth.uid() in (a, b));
revoke insert, update, delete on public.flames from anon, authenticated;

create policy push_own on public.push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());

-- ---------- Beitreten, Einladen, Verbinden ----------
-- Öffentlich: was steht in einer Einladung? (vor dem Anmelden)
create or replace function public.invite_info(invite_code text) returns json language sql stable security definer set search_path = ''
as $$ select json_build_object('by_name', by_name, 'name', name) from public.app_invites
      where code = upper(invite_code) and not used and expires_at > now() $$;

-- Erstes Konto: wird Ersteller (nur solange es noch keinen gibt)
create or replace function public.become_admin(member_name text) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.members where admin) then raise exception 'admin_exists'; end if;
  insert into public.members (id, name, email, admin, code)
  values (auth.uid(), left(coalesce(member_name, ''), 30), coalesce(auth.jwt() ->> 'email', ''), true, private.new_code(6));
end $$;

-- Mit Einladung beitreten: Mitglied werden und gleich mit dem Einladenden verbunden sein
create or replace function public.join_app(invite_code text, member_name text) returns json language plpgsql security definer set search_path = ''
as $$
declare inv public.app_invites; nm text := left(coalesce(nullif(trim(member_name), ''), 'Neu'), 30); my_code text;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.members where id = auth.uid()) then return json_build_object('already', true); end if;
  select * into inv from public.app_invites where code = upper(invite_code) for update;
  if not found or inv.used or inv.expires_at <= now() then raise exception 'invite_invalid'; end if;
  my_code := private.new_code(6);
  insert into public.members (id, name, email, code, invite) values (auth.uid(), nm, coalesce(auth.jwt() ->> 'email', ''), my_code, inv.code);
  update public.app_invites set used = true, used_by = auth.uid(), used_name = nm, used_at = now() where code = inv.code;
  insert into public.contacts (owner_id, other_id, name) values
    (auth.uid(), inv.by_id, inv.by_name), (inv.by_id, auth.uid(), nm) on conflict do nothing;
  perform private.notify('invite', json_build_object('to', inv.by_id, 'name', nm));
  return json_build_object('by_name', inv.by_name);
end $$;

create or replace function public.create_invite(for_name text) returns text language plpgsql security definer set search_path = ''
as $$
declare c text; me public.members;
begin
  select * into me from public.members where id = auth.uid() and admin;
  if not found then raise exception 'not_admin'; end if;
  loop c := private.new_code(8); exit when not exists (select 1 from public.app_invites where code = c); end loop;
  insert into public.app_invites (code, by_id, by_name, name) values (c, me.id, me.name, left(coalesce(for_name, ''), 30));
  return c;
end $$;

create or replace function public.add_contact(contact_code text, relation text) returns text language plpgsql security definer set search_path = ''
as $$
declare other public.members; me public.members;
begin
  select * into me from public.members where id = auth.uid();
  if not found then raise exception 'not_member'; end if;
  select * into other from public.members where code = upper(regexp_replace(contact_code, '[^A-Za-z0-9]', '', 'g'));
  if not found then raise exception 'code_unknown'; end if;
  if other.id = me.id then raise exception 'own_code'; end if;
  insert into public.contacts (owner_id, other_id, name, rel) values (me.id, other.id, other.name, left(coalesce(relation, ''), 30))
    on conflict (owner_id, other_id) do update set rel = excluded.rel;
  insert into public.contacts (owner_id, other_id, name) values (other.id, me.id, me.name) on conflict do nothing;
  return other.name;
end $$;

create or replace function public.remove_contact(other uuid) returns void language sql security definer set search_path = ''
as $$ delete from public.contacts where (owner_id = auth.uid() and other_id = other) or (owner_id = other and other_id = auth.uid()) $$;

-- Name geändert: auch bei der Familie anzeigen
create or replace function private.name_changed() returns trigger language plpgsql security definer set search_path = ''
as $$ begin
  if new.name is distinct from old.name then update public.contacts set name = new.name where other_id = new.id; end if;
  return new; end $$;
create trigger members_name after update of name on public.members for each row execute function private.name_changed();

-- Admin: Mitglieder-Liste
create or replace function public.member_list() returns table (id uuid, name text, email text, created_at timestamptz) language sql stable security definer set search_path = ''
as $$ select m.id, m.name, m.email, m.created_at from public.members m where public.is_admin() order by m.created_at $$;

revoke execute on function public.become_admin, public.join_app, public.create_invite, public.add_contact, public.remove_contact, public.member_list from anon, public;
grant execute on function public.become_admin, public.join_app, public.create_invite, public.add_contact, public.remove_contact, public.member_list to authenticated;
grant execute on function public.invite_info to anon, authenticated;

-- ---------- Flammen: wer täglich liked oder kommentiert, hält sie am Brennen ----------
create or replace function private.bump(cnt int, last date, today date) returns int language sql immutable
as $$ select case when last = today then cnt when last = today - 1 then cnt + 1 else 1 end $$;

create or replace function private.on_activity() returns trigger language plpgsql security definer set search_path = ''
as $$
declare owner uuid := public.page_owner(new.page_id); t date := public.meintag_today(); p text;
begin
  update public.members set streak_count = private.bump(streak_count, streak_last, t), streak_last = t where id = new.author;
  if owner <> new.author then
    p := least(owner::text, new.author::text) || '_' || greatest(owner::text, new.author::text);
    insert into public.flames (pair, a, b, count, last_day) values (p, least(owner, new.author), greatest(owner, new.author), 1, t)
      on conflict (pair) do update set count = private.bump(public.flames.count, public.flames.last_day, t), last_day = t;
    perform private.notify(tg_argv[0], json_build_object('page_id', new.page_id, 'author', new.author, 'name', new.name,
      'emoji', case when tg_argv[0] = 'reaction' then to_jsonb(new) ->> 'emoji' end,
      'text', case when tg_argv[0] = 'comment' then left(to_jsonb(new) ->> 'text', 80) end));
  end if;
  return new;
end $$;
create trigger rx_activity after insert on public.reactions for each row execute function private.on_activity('reaction');
create trigger cm_activity after insert on public.comments for each row execute function private.on_activity('comment');
create trigger vd_activity after insert on public.videos for each row execute function private.on_activity('video');

create or replace function private.on_page() returns trigger language plpgsql security definer set search_path = ''
as $$ begin perform private.notify('page', json_build_object('owner', new.owner_id, 'name', new.owner_name, 'day', new.day)); return new; end $$;
create trigger pages_new after insert on public.pages for each row execute function private.on_page();

-- ---------- Benachrichtigungen: ruft die Edge Function "push" auf ----------
-- Adresse und Schlüssel trägt GitHub Actions bei jeder Veröffentlichung ein (private.set_push_target).
create or replace function private.notify(kind text, payload json) returns void language plpgsql security definer set search_path = ''
as $$
declare url text; secret text;
begin
  select value into url from private.settings where key = 'push_url';
  select value into secret from private.settings where key = 'push_secret';
  if url is null or secret is null then return; end if;
  perform net.http_post(url := url, body := jsonb_build_object('type', kind, 'data', payload),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-meintag-secret', secret), timeout_milliseconds := 10000);
exception when others then raise warning 'notify failed: %', sqlerrm;
end $$;

create or replace function private.set_push_target(url text, secret text) returns void language sql security definer set search_path = ''
as $$ insert into private.settings values ('push_url', url), ('push_secret', secret)
      on conflict (key) do update set value = excluded.value $$;

-- stündlich: um 9 Uhr Erinnerung, um 18 Uhr Flammen-Warnung (die Edge Function prüft die Uhrzeit)
select cron.schedule('meintag-hourly', '0 * * * *', $$ select private.notify('tick', '{}'::json) $$);

-- ---------- Speicher für Fotos und Videos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 52428800, array['image/*', 'video/*'])
on conflict (id) do nothing;

create policy media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text and public.is_member());
create policy media_read on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.is_contact(((storage.foldername(name))[1])::uuid));
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
