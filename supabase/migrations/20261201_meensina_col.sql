-- O registro do Me ensina (col 'meensina') não estava na lista de coleções permitidas,
-- então ia_gravar_meensina falhava e a avaliação final dava erro ("Tentar de novo").
alter table app.docs drop constraint docs_col_check;
alter table app.docs add constraint docs_col_check check (col = any (array[
  'avaliacoes','notas','leitura','medicoes','metas','dias','agenda','plano','feitos','gravacoes',
  'videos','assistidos','estrelas','humor','jogos','conversas','conversa_perguntas','rotina',
  'vitrine','resgates','conferencia','notas_pend','deveres','meensina'
]::text[]));
