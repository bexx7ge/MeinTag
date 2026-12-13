-- Chat: private Nachrichten zwischen Personen, die sich gegenseitig sehen dürfen
create table chat_msgs (
  id integer primary key autoincrement,
  from_id text not null references members (id) on delete cascade,
  to_id text not null references members (id) on delete cascade,
  kind text not null default 'text',          -- text | voice | photo
  body text not null default '',
  media text,                                  -- R2-Pfad (Sprachnachricht oder Foto)
  dur integer not null default 0,              -- Sekunden (Sprachnachricht)
  created_at integer not null,
  read_at integer,
  expired integer not null default 0           -- Medium wurde nach der Aufbewahrungszeit gelöscht
);
create index chat_to_unread on chat_msgs (to_id, read_at);
create index chat_pair on chat_msgs (from_id, to_id, id);
create index chat_media on chat_msgs (media);
create table chat_prefs (
  owner_id text not null references members (id) on delete cascade,
  other_id text not null references members (id) on delete cascade,
  muted integer not null default 0,            -- keine Benachrichtigung
  blocked integer not null default 0,          -- Nachrichten von dieser Person werden nicht angenommen
  primary key (owner_id, other_id)
);
