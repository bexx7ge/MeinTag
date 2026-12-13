-- Eine gemeinsame Gruppe: jedes Mitglied ist mit jedem verbunden. Bisher nicht verbundene Paare starten mit NEIN (hidden = 1).
insert or ignore into contacts (owner_id, other_id, name, rel, created_at, hidden)
  select a.id, b.id, b.name, '', cast(strftime('%s','now') as integer) * 1000, 1 from members a join members b on a.id <> b.id;
