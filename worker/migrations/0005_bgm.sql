-- Hintergrundmusik einer Seite (Nummer des Stücks, 0 = keine)
alter table pages add column bgm integer not null default 0;
