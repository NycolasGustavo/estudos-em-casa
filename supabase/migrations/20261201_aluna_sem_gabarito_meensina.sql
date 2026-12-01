-- Me ensina: a tela da Isabella recebe o plano sem as respostas (data.meEnsina traz p e r).
-- Só muda app.inicio_aluna_base; o painel dos adultos continua vendo as respostas (api 'docs').
-- Para desfazer: trocar (data - 'meEnsina') de volta por data no trecho do plano.
do $m$
declare def text; novo text;
begin
  def := pg_get_functiondef('app.inicio_aluna_base()'::regprocedure);
  novo := replace(def,
    $a$'plano', coalesce((select jsonb_agg(data || jsonb_build_object('_id', id) order by id) from app.docs where col = 'plano'$a$,
    $b$'plano', coalesce((select jsonb_agg((data - 'meEnsina') || jsonb_build_object('_id', id) order by id) from app.docs where col = 'plano'$b$);
  if novo = def then raise exception 'trecho do plano não encontrado em app.inicio_aluna_base'; end if;
  execute novo;
end $m$;
