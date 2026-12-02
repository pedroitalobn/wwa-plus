-- 0029 · Identificadores públicos em inglês (ADR 101, WWA+ multi-país): o Batedor (spec 149) vira `scout` na API e no banco. O nome que a
-- pessoa vê continua nos catálogos de idioma.

alter table skills drop constraint skills_source_kind_check;
alter table skills drop constraint skills_badge_check;
update skills set source_kind = 'scout' where source_kind = 'batedor';
update skills set badge = 'scout' where badge = 'batedor';
alter table skills add constraint skills_source_kind_check check (source_kind in ('link', 'file', 'scout'));
alter table skills add constraint skills_badge_check check (badge in ('verified', 'scout', 'community', 'company'));
alter table skills rename column batedor_query to scout_query;
alter table skills rename constraint skills_batedor_query_check to skills_scout_query_check;
