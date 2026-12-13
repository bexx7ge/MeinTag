-- Jede Person kann einzelnen Verbundenen verbieten, ihre Seiten zu sehen.
-- Die Zeile (owner_id = ich, other_id = X) gilt für "X darf MEINE Seiten sehen".
alter table contacts add column hidden integer not null default 0;
