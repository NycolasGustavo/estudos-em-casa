-- Cópia (02/12/2026) das funções do banco usadas pelas Edge Functions de IA. Só para versionar: o banco é a fonte.
-- Todas são SECURITY DEFINER e só a service_role pode executar (anon/authenticated não).

CREATE OR REPLACE FUNCTION public.ia_contexto_conversa(p_dia text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 select jsonb_build_object(
  'dia', p_dia,
  'aulas_do_dia', app.aulas_do_dia(p_dia::date),
  'conversa', (select data - 'analise' from app.docs where col='conversas' and id=p_dia),
  'conversas_anteriores', (select coalesce(jsonb_agg(jsonb_build_object('dia', id, 'resumo', data->'analise'->>'resumo', 'duvida', data->'avaliacao'->>'duvida') order by id desc),'[]'::jsonb)
      from (select * from app.docs where col='conversas' and id < p_dia order by id desc limit 3) x),
  'deveres_em_aberto', (select coalesce(jsonb_agg(jsonb_build_object('dia', data->>'data', 'texto', data->>'texto', 'estado', data->>'estado')),'[]'::jsonb) from app.docs where col='deveres' and data->>'estado' in ('aberto','feito_aluna')),
  'estudo_no_app_hoje', (select coalesce(jsonb_agg(i->>'titulo'),'[]'::jsonb) from app.docs p, jsonb_array_elements(p.data->'itens') i where p.col='plano' and p.id=p_dia and i ? 'provaId'),
  'proximo_dia', app.proximo_dia_letivo(p_dia::date)::text,
  'aulas_proximo_dia', app.aulas_do_dia(app.proximo_dia_letivo(p_dia::date)),
  'estudo_no_app_proximo_dia', (select coalesce(jsonb_agg(i->>'titulo'),'[]'::jsonb) from app.docs p, jsonb_array_elements(p.data->'itens') i where p.col='plano' and p.id=app.proximo_dia_letivo(p_dia::date)::text and i ? 'provaId'),
  'habilidades_fracas', (select coalesce(jsonb_agg(h),'[]'::jsonb) from (select r.materia||': '||r.habilidade||' ('||round(100.0*count(*) filter (where r.pontos>=r.max)/count(*))||'%)' h
      from app.respostas r where r.status='corrigida' group by r.materia, r.habilidade having count(*)>=4 order by count(*) filter (where r.pontos>=r.max)::numeric/count(*) limit 8) z)
 ) $function$;

CREATE OR REPLACE FUNCTION public.ia_gravar_conversa(p_dia text, p_analise jsonb, p_prox text, p_perguntas jsonb, p_motivo text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
 update app.docs set data = data || jsonb_build_object('analise', coalesce(p_analise,'{}'::jsonb) || jsonb_build_object('geradoEm', now(), 'fonte', 'claude')), atualizado_em = now()
  where col='conversas' and id=p_dia;
 if not found then raise exception 'Conversa não encontrada.'; end if;
 if p_prox is not null and jsonb_typeof(p_perguntas)='array' and jsonb_array_length(p_perguntas) > 0 then
  insert into app.docs(col,id,data) values ('conversa_perguntas', p_prox, jsonb_build_object('perguntas', p_perguntas, 'motivo', p_motivo, 'geradoEm', now(), 'origem', p_dia))
  on conflict (col,id) do update set data = excluded.data, atualizado_em = now();
 end if;
 return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.ia_contexto_meensina(p_dia text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'dia', p_dia,
    'item', (select i->>'id' from app.docs p, jsonb_array_elements(p.data->'itens') i
             where p.col='plano' and p.id=p_dia and i->>'acao'='meensina' limit 1),
    'perguntas', coalesce((select jsonb_agg(jsonb_build_object('n', o-1, 'p', m->>'p', 'r', m->>'r') order by o)
             from app.docs p, jsonb_array_elements(p.data->'meEnsina') with ordinality as x(m, o)
             where p.col='plano' and p.id=p_dia), '[]'::jsonb),
    'feitas', coalesce((select data->'respostas' from app.docs where col='meensina' and id=p_dia), '{}'::jsonb)
  )
$function$;

CREATE OR REPLACE FUNCTION public.ia_gravar_meensina(p_dia text, p_n integer, p_reg jsonb, p_quem text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare v_item text; v_total int; v_resp jsonb; v_media numeric;
begin
  select i->>'id' into v_item from app.docs p, jsonb_array_elements(p.data->'itens') i
   where p.col='plano' and p.id=p_dia and i->>'acao'='meensina' limit 1;
  select coalesce(jsonb_array_length(p.data->'meEnsina'),0) into v_total from app.docs p where p.col='plano' and p.id=p_dia;
  if coalesce(v_total,0) = 0 or p_n < 0 or p_n >= v_total then raise exception 'Pergunta do Me ensina não encontrada.'; end if;

  insert into app.docs(col,id,data) values ('meensina', p_dia,
     jsonb_build_object('data', p_dia, 'item', v_item, 'respostas', jsonb_build_object(p_n::text, p_reg), 'quem', p_quem, 'atualizadoEm', now()))
  on conflict (col,id) do update
     set data = app.docs.data || jsonb_build_object('respostas', coalesce(app.docs.data->'respostas','{}'::jsonb) || jsonb_build_object(p_n::text, p_reg), 'quem', p_quem, 'atualizadoEm', now()),
         atualizado_em = now();

  select data->'respostas' into v_resp from app.docs where col='meensina' and id=p_dia;
  select round(avg((v->>'nota')::numeric),1) into v_media from jsonb_each(v_resp) e(k, v) where v ? 'nota';
  update app.docs set data = data || jsonb_build_object('nota', v_media, 'completo', (select count(*) from jsonb_object_keys(v_resp)) >= v_total)
   where col='meensina' and id=p_dia;

  if v_item is not null and (select count(*) from jsonb_object_keys(v_resp)) >= v_total then
    insert into app.docs(col,id,data) values ('feitos', v_item,
      jsonb_build_object('data', p_dia, 'item', v_item, 'explicou', v_media >= 6, 'nota', v_media, 'fonte', 'claude', 'quem', p_quem, 'em', now()))
    on conflict (col,id) do nothing;
  end if;
  return jsonb_build_object('ok', true, 'nota', v_media, 'completo', (select count(*) from jsonb_object_keys(v_resp)) >= v_total);
end $function$;

-- 08/12/2026: ia_contexto_meensina ganhou 'ferias', 'tipo' das perguntas, 'coracao_recente' e 'memoria_sentimentos';
-- nova ia_gravar_coracao; ia_contexto_lumi ganhou 'coracao'. Definições em supabase/migrations/20261208_coracao.sql.
