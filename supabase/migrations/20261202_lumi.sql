-- Lumi copiloto: o robô conversa com a Isabella em todas as telas, lembra das conversas e avisa os adultos.
-- Coleções novas em app.docs:
--   lumi_conversas (id = dia): turnos da conversa do dia, resumo, uso de tokens e marcas (ajuda na prova)
--   lumi_memoria   (id = uuid): o que o Lumi lembra dela (fato, categoria)
--   lumi_alertas   (id = uuid): avisos para os adultos (motivo, gravidade, visto)
--   lumi_config    (id = 'geral'): liga/desliga, proatividade, limite diário, horário de silêncio
-- Funções novas (só a service_role executa): public.ia_contexto_lumi e public.ia_gravar_lumi.
-- O painel lê memória, alertas e config por 'docs' (docs_json) e as conversas pela ação nova 'lumiConversas'.

alter table app.docs drop constraint docs_col_check;
alter table app.docs add constraint docs_col_check check (col = any (array[
  'avaliacoes','notas','leitura','medicoes','metas','dias','agenda','plano','feitos','gravacoes',
  'videos','assistidos','estrelas','humor','jogos','conversas','conversa_perguntas','rotina',
  'vitrine','resgates','conferencia','notas_pend','deveres','meensina',
  'lumi_conversas','lumi_memoria','lumi_alertas','lumi_config'
]::text[]));

insert into app.docs (col, id, data) values ('lumi_config', 'geral',
  '{"ligado": true, "proativo": true, "eiLumi": false, "limiteTurnos": 120, "silencioDe": "21:30", "silencioAte": "07:00"}'::jsonb)
on conflict (col, id) do nothing;

-- o painel recebe memória, alertas e config junto com os outros docs (as conversas, que são grandes, vêm por 'lumiConversas')
create or replace function app.docs_json()
 returns jsonb language sql stable set search_path to ''
as $function$
  select coalesce(jsonb_object_agg(c, coalesce((select jsonb_agg(d.data || jsonb_build_object('_id', d.id)) from app.docs d where d.col = c), '[]'::jsonb)), '{}'::jsonb)
  from unnest(array['avaliacoes','notas','leitura','medicoes','metas','dias','agenda','plano','feitos','gravacoes','videos','assistidos','estrelas','humor','jogos','conversas','conversa_perguntas','rotina','vitrine','resgates','conferencia','notas_pend','deveres','meensina','lumi_memoria','lumi_alertas','lumi_config']) c
$function$;

-- Contexto que o Lumi recebe a cada conversa. Nada de gabarito: o plano vai sem 'meEnsina' e sem respostas,
-- as provas só com título e matéria, os erros só com contagens e habilidades.
create or replace function public.ia_contexto_lumi(p_dia text)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select jsonb_build_object(
    'dia', p_dia,
    'aluna', coalesce(app.cfg('aluna_nome'), 'Isabella'),
    'config', coalesce((select data from app.docs where col='lumi_config' and id='geral'), '{}'::jsonb),
    'plano_hoje', (select jsonb_build_object('tema', p.data->>'tema',
        'itens', coalesce((select jsonb_agg(jsonb_build_object('id', i->>'id', 'titulo', i->>'titulo', 'acao', coalesce(i->>'acao', case when i ? 'provaId' then 'prova' end),
            'materia', i->>'materia', 'minutos', i->'minutos', 'momento', i->>'momento', 'provaId', i->>'provaId',
            'feito', exists (select 1 from app.docs f where f.col='feitos' and f.id = i->>'id')) order by o)
          from jsonb_array_elements(p.data->'itens') with ordinality as x(i, o)), '[]'::jsonb))
      from app.docs p where p.col='plano' and p.id=p_dia),
    'aulas_hoje', app.aulas_do_dia(p_dia::date),
    'proximo_dia_letivo', app.proximo_dia_letivo(p_dia::date)::text,
    'agenda_escola', coalesce((select jsonb_agg(jsonb_build_object('data', data->>'data', 'tipo', data->>'tipo', 'materia', data->>'materia', 'conteudo', left(coalesce(data->>'conteudo',''), 160)) order by data->>'data')
       from app.docs where col='agenda' and (data->>'data') between p_dia and to_char(p_dia::date + 10, 'YYYY-MM-DD')), '[]'::jsonb),
    'deveres_abertos', app.deveres_abertos(),
    'humor', coalesce((select jsonb_agg(jsonb_build_object('dia', id, 'humor', data->>'humor', 'energia', data->>'energia') order by id desc)
       from (select * from app.docs where col='humor' order by id desc limit 3) h), '[]'::jsonb),
    'erros', (select jsonb_build_object('vencidos', e->'vencidos', 'devidos', e->'devidos',
        'habilidades_para_revisar', (select coalesce(jsonb_agg(x.n), '[]'::jsonb) from (select h->>'materia' || ': ' || (h->>'habilidade') n
           from jsonb_array_elements(e->'porHabilidade') h where (h->>'vencidos')::int + (h->>'devidos')::int > 0
           order by (h->>'vencidos')::int desc, (h->>'devidos')::int desc limit 8) x))
      from (select app.erros_resumo() e) z),
    'resultados_recentes', coalesce((select jsonb_agg(jsonb_build_object('dia', t->>'data', 'titulo', t->>'titulo', 'materia', t->>'materia', 'nota', t->'nota'))
       from (select app.resumo_tentativa(t) t from app.tentativas t order by t.fim desc limit 6) x), '[]'::jsonb),
    'habilidades_fracas', (select coalesce(jsonb_agg(h), '[]'::jsonb) from (select r.materia||': '||r.habilidade||' ('||round(100.0*count(*) filter (where r.pontos>=r.max)/count(*))||'% de acerto)' h
       from app.respostas r where r.status='corrigida' group by r.materia, r.habilidade having count(*)>=4
       order by count(*) filter (where r.pontos>=r.max)::numeric/count(*) limit 6) z),
    'conversas_fim_do_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', id, 'resumo', data->'analise'->>'resumo', 'duvida', left(coalesce(data->'avaliacao'->>'duvida',''), 200)) order by id desc)
       from (select * from app.docs where col='conversas' and id <= p_dia order by id desc limit 2) c), '[]'::jsonb),
    'memoria', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'fato', data->>'fato', 'categoria', data->>'categoria') order by atualizado_em desc)
       from (select * from app.docs where col='lumi_memoria' order by atualizado_em desc limit 60) m), '[]'::jsonb),
    'conversas_anteriores', coalesce((select jsonb_agg(jsonb_build_object('dia', id, 'resumo', data->>'resumo') order by id desc)
       from (select * from app.docs where col='lumi_conversas' and id < p_dia and coalesce(data->>'resumo','') <> '' order by id desc limit 3) c), '[]'::jsonb),
    'hoje', coalesce((select jsonb_build_object('turnos', coalesce((select jsonb_agg(t order by o) from jsonb_array_elements(data->'turnos') with ordinality as x(t, o)
                                                              where o > jsonb_array_length(data->'turnos') - 30), '[]'::jsonb),
                                         'uso', coalesce(data->'uso', '{}'::jsonb))
       from app.docs where col='lumi_conversas' and id=p_dia), jsonb_build_object('turnos', '[]'::jsonb, 'uso', '{}'::jsonb))
  )
$function$;

-- Grava o que aconteceu num turno: falas (dela e do Lumi), memórias novas, alertas e o uso de tokens.
create or replace function public.ia_gravar_lumi(p_dia text, p_turnos jsonb, p_memorias jsonb, p_alertas jsonb, p_uso jsonb, p_resumo text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare m jsonb; a jsonb; v_ajuda int;
begin
  v_ajuda := (select count(*) from jsonb_array_elements(coalesce(p_turnos, '[]'::jsonb)) t where coalesce((t->>'ajudaNaProva')::boolean, false));
  insert into app.docs (col, id, data) values ('lumi_conversas', p_dia, jsonb_build_object('data', p_dia, 'turnos', coalesce(p_turnos, '[]'::jsonb),
      'uso', jsonb_build_object('turnos', 1, 'entrada', coalesce((p_uso->>'entrada')::int, 0), 'saida', coalesce((p_uso->>'saida')::int, 0)),
      'ajudaNaProva', v_ajuda, 'resumo', coalesce(p_resumo, '')))
  on conflict (col, id) do update set data = app.docs.data || jsonb_build_object(
      'turnos', coalesce(app.docs.data->'turnos', '[]'::jsonb) || coalesce(p_turnos, '[]'::jsonb),
      'uso', jsonb_build_object('turnos', coalesce((app.docs.data->'uso'->>'turnos')::int, 0) + 1,
                                'entrada', coalesce((app.docs.data->'uso'->>'entrada')::int, 0) + coalesce((p_uso->>'entrada')::int, 0),
                                'saida', coalesce((app.docs.data->'uso'->>'saida')::int, 0) + coalesce((p_uso->>'saida')::int, 0)),
      'ajudaNaProva', coalesce((app.docs.data->>'ajudaNaProva')::int, 0) + v_ajuda,
      'resumo', case when coalesce(p_resumo, '') <> '' then p_resumo else coalesce(app.docs.data->>'resumo', '') end),
    atualizado_em = now();

  for m in select * from jsonb_array_elements(coalesce(p_memorias, '[]'::jsonb)) loop
    if coalesce(m->>'fato', '') <> '' then
      insert into app.docs (col, id, data) values ('lumi_memoria', coalesce(nullif(m->>'id', ''), replace(gen_random_uuid()::text, '-', '')),
        jsonb_build_object('fato', left(m->>'fato', 300), 'categoria', coalesce(m->>'categoria', 'outro'), 'dia', p_dia, 'em', now()))
      on conflict (col, id) do update set data = excluded.data, atualizado_em = now();
    end if;
  end loop;

  for a in select * from jsonb_array_elements(coalesce(p_alertas, '[]'::jsonb)) loop
    if coalesce(a->>'motivo', '') <> '' then
      insert into app.docs (col, id, data) values ('lumi_alertas', replace(gen_random_uuid()::text, '-', ''),
        jsonb_build_object('motivo', left(a->>'motivo', 500), 'gravidade', coalesce(a->>'gravidade', 'media'), 'fala', left(coalesce(a->>'fala', ''), 500),
                           'dia', p_dia, 'em', now(), 'visto', false));
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end $function$;

revoke all on function public.ia_contexto_lumi(text) from public, anon, authenticated;
revoke all on function public.ia_gravar_lumi(text, jsonb, jsonb, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.ia_contexto_lumi(text) to service_role;
grant execute on function public.ia_gravar_lumi(text, jsonb, jsonb, jsonb, jsonb, text) to service_role;

-- Ação nova do painel (só adultos): as conversas do Lumi dos últimos dias.
do $m$
declare def text; novo text;
begin
  def := pg_get_functiondef('public.api(text, jsonb)'::regprocedure);
  novo := replace(def,
    $a$  elsif acao = 'docs' then r := app.docs_json();$a$,
    $b$  elsif acao = 'docs' then r := app.docs_json();
  elsif acao = 'lumiConversas' then
    r := coalesce((select jsonb_agg(data || jsonb_build_object('_id', id) order by id desc) from (select * from app.docs where col = 'lumi_conversas'
          order by id desc limit least(greatest(coalesce((dados->>'dias')::int, 14), 1), 60)) x), '[]'::jsonb);$b$);
  if novo = def then raise exception 'trecho da ação docs não encontrado em public.api'; end if;
  execute novo;
end $m$;

-- Fim da apresentação (onboarding): grava o que ela contou como memória e marca a apresentação como feita.
-- O painel pode refazer a apresentação apagando config.apresentacao (gravarDoc com merge).
create or replace function public.ia_lumi_apresentacao(p_dia text, p_memorias jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
begin
  insert into app.docs (col, id, data)
  select 'lumi_memoria', replace(gen_random_uuid()::text, '-', ''),
         jsonb_build_object('fato', left(m->>'fato', 300), 'categoria', coalesce(m->>'categoria', 'outro'), 'dia', p_dia, 'em', now(), 'origem', 'apresentacao')
    from jsonb_array_elements(coalesce(p_memorias, '[]'::jsonb)) m where coalesce(m->>'fato', '') <> '';
  insert into app.docs (col, id, data) values ('lumi_config', 'geral', jsonb_build_object('apresentacao', jsonb_build_object('feita', true, 'em', now())))
  on conflict (col, id) do update set data = app.docs.data || jsonb_build_object('apresentacao', jsonb_build_object('feita', true, 'em', now())), atualizado_em = now();
  return jsonb_build_object('ok', true);
end $function$;
revoke all on function public.ia_lumi_apresentacao(text, jsonb) from public, anon, authenticated;
grant execute on function public.ia_lumi_apresentacao(text, jsonb) to service_role;
