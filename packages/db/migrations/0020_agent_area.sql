-- 0020 · Área do agente (spec 119, fase E5-008): uma área, uma forma, uma cor. As 18 áreas do time base; quem já existia fica em
-- Atendimento.

alter table agents add column area text not null default 'atendimento'
  check (area in ('chefe', 'atendimento', 'vendas', 'comercial', 'financas', 'inteligencia', 'marketing', 'logistica', 'rh', 'juridico', 'ti', 'compras', 'administrativo', 'sucesso', 'producao', 'contabil', 'projetos', 'qualidade'));
