-- Profilbild: Pfad im Speicher und Format (q = Querformat, h = Hochformat)
alter table members add column avatar text;
alter table members add column avatar_shape text not null default 'q';
