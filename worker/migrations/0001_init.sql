-- MeinTag: Datenbank (Cloudflare D1)
create table members (
  id text primary key,
  email text not null unique,
  name text not null default '',
  admin integer not null default 0,
  code text not null unique,                 -- Familien-Code zum Verbinden
  invite text,
  pw_salt text not null,
  pw_hash text not null,
  settings text not null default '{}',       -- Benachrichtigungen, Nachtruhe (JSON)
  streak_count integer not null default 0,
  streak_last text,
  created_at integer not null
);
create unique index members_one_admin on members (admin) where admin = 1;

create table sessions (
  token_hash text primary key,
  user_id text not null references members (id) on delete cascade,
  expires_at integer not null
);
create index sessions_user on sessions (user_id);

create table app_invites (
  code text primary key,
  by_id text not null references members (id) on delete cascade,
  by_name text not null default '',
  name text not null default '',
  used integer not null default 0,
  used_by text,
  used_name text,
  used_at integer,
  created_at integer not null,
  expires_at integer not null
);

create table contacts (
  owner_id text not null references members (id) on delete cascade,
  other_id text not null references members (id) on delete cascade,
  name text not null default '',
  rel text not null default '',
  created_at integer not null,
  primary key (owner_id, other_id)
);

create table pages (
  id text primary key,                       -- <owner_id>_<YYYY-MM-DD>
  owner_id text not null references members (id) on delete cascade,
  owner_name text not null default '',
  day text not null,
  look text not null default 'klassik',
  slots text not null default '[]',
  media text not null default '{}',
  updated_at integer not null
);
create index pages_owner_day on pages (owner_id, day);

create table reactions (
  page_id text not null references pages (id) on delete cascade,
  author text not null references members (id) on delete cascade,
  name text not null default '',
  emoji text not null,
  at integer not null,
  primary key (page_id, author)
);
create table comments (
  id integer primary key autoincrement,
  page_id text not null references pages (id) on delete cascade,
  author text not null references members (id) on delete cascade,
  name text not null default '',
  text text not null,
  at integer not null
);
create index comments_page on comments (page_id, at);
create table videos (
  id integer primary key autoincrement,
  page_id text not null references pages (id) on delete cascade,
  author text not null references members (id) on delete cascade,
  name text not null default '',
  path text not null,
  thumb_path text not null default '',
  dur real not null,
  at integer not null
);
create index videos_page on videos (page_id, at);

create table flames (
  pair text primary key,
  count integer not null default 0,
  last_day text
);

create table push_subscriptions (
  endpoint text primary key,
  user_id text not null references members (id) on delete cascade,
  sub text not null,
  created_at integer not null
);
create index push_user on push_subscriptions (user_id);

create table kv (key text primary key, value text not null);
