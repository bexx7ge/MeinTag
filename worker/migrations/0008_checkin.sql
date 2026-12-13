-- Tägliche Frage "Wie geht es Ihnen?": Antworten (30 Tage) und frei gewählte Empfänger
create table checkins (
  owner_id text not null references members (id) on delete cascade,
  day text not null,
  mood integer not null,                  -- 1 gut, 2 geht so, 3 nicht so gut
  created_at integer not null,
  primary key (owner_id, day)
);
create table checkin_recipients (
  owner_id text not null references members (id) on delete cascade,
  other_id text not null references members (id) on delete cascade,
  primary key (owner_id, other_id)
);
create index checkin_rec_other on checkin_recipients (other_id);
alter table app_invites add column ci_hour integer;
