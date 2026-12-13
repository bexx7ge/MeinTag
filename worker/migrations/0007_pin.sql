-- Anmeldung mit kurzem Namen und vierstelliger PIN (ohne E-Mail)
alter table members add column login_name text;
alter table members add column pin_salt text;
alter table members add column pin_hash text;
alter table members add column pin_fails integer not null default 0;
alter table members add column pin_locked_until integer not null default 0;
create unique index members_login_name on members (lower(login_name)) where login_name is not null;
