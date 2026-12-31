-- Coração da Isa: registro emocional do dia a dia e o "segundo cérebro" que a Lumi lê e cuida.
-- Fontes: termômetro (col humor: humor, energia e agora motivos/motivoTexto), pergunta 💛 do Me ensina e
-- registro dos adultos (col emocional, id = dia: {coracao, adulto, eventos, lumi}). Ver FORMATO-PROVA.md, "Coração".
-- Regras: responder é sempre opcional, não vale estrela, nunca vira bronca, ela sabe que os adultos leem.

-- 0) nova coleção 'emocional'
alter table app.docs drop constraint docs_col_check;
alter table app.docs add constraint docs_col_check check (col = any (array['avaliacoes','notas','leitura','medicoes','metas','dias','agenda','plano','feitos','gravacoes','videos','assistidos','estrelas','humor','jogos','conversas','conversa_perguntas','rotina','vitrine','resgates','conferencia','notas_pend','deveres','meensina','lumi_conversas','lumi_memoria','lumi_alertas','lumi_config','ferias','emocional']));

-- 1) motivo do termômetro (ela escolhe 0+ chips e pode escrever; "agora não" grava só motivoVisto)
create or replace function app.humor_motivo(d jsonb)
 returns jsonb language plpgsql set search_path to '' as $f$
declare hoje text := to_char((now() at time zone 'America/Sao_Paulo')::date,'YYYY-MM-DD');
  ok text[] := array['familia','amigos','brincar','sono','corpo','saudade','medo','estudos','escola','lua','outra'];
  ms jsonb;
begin
  select coalesce(jsonb_agg(m), '[]'::jsonb) into ms
    from (select distinct m from jsonb_array_elements_text(case when jsonb_typeof(d->'motivos') = 'array' then d->'motivos' else '[]'::jsonb end) m where m = any(ok) limit 6) x;
  update app.docs set data = data || jsonb_build_object('motivos', ms, 'motivoTexto', left(coalesce(trim(d->>'texto'),''), 400),
      'motivoVisto', true, 'agoraNao', coalesce((d->>'agoraNao')::boolean, false), 'motivoEm', now()), atualizado_em = now()
   where col = 'humor' and id = hoje;
  if not found then raise exception 'Marque primeiro como você está.'; end if;
  return jsonb_build_object('id', hoje);
end $f$;

do $m$
declare def text; novo text;
begin
  def := pg_get_functiondef('public.api(text,jsonb)'::regprocedure);
  novo := replace(def, $a$elsif not adulto then raise exception 'Só para adultos.';$a$,
    $b$elsif acao = 'humorMotivo' then r := case when adulto then '{}'::jsonb else app.humor_motivo(dados) end;
  elsif not adulto then raise exception 'Só para adultos.';$b$);
  if novo = def then raise exception 'trecho "not adulto" não encontrado em public.api'; end if;
  execute novo;
end $m$;

-- 2) adultos veem a coleção emocional (a aluna não recebe: inicio_aluna não muda)
do $m$
declare def text; novo text;
begin
  def := pg_get_functiondef('app.docs_json()'::regprocedure);
  novo := replace(def, $a$'lumi_config','ferias']$a$, $b$'lumi_config','ferias','emocional']$b$);
  if novo = def then raise exception 'lista de coleções não encontrada em app.docs_json'; end if;
  execute novo;
end $m$;

-- 3) Me ensina: tipo da pergunta (💛 = coração, sem nota) e se é férias (usa as perguntas do plano, não a da aula)
create or replace function public.ia_contexto_meensina(p_dia text)
 returns jsonb language sql stable security definer set search_path to '' as $f$
  select jsonb_build_object(
    'dia', p_dia,
    'item', (select i->>'id' from app.docs p, jsonb_array_elements(p.data->'itens') i
             where p.col='plano' and p.id=p_dia and i->>'acao'='meensina' limit 1),
    'ferias', exists (select 1 from app.docs f where f.col='ferias' and p_dia between f.data->>'inicio' and f.data->>'fim'),
    'perguntas', coalesce((select jsonb_agg(jsonb_build_object('n', o-1, 'p', m->>'p', 'r', m->>'r',
               'tipo', case when m->>'tipo' = 'coracao' or m->>'p' like '💛%' then 'coracao' else 'explicar' end) order by o)
             from app.docs p, jsonb_array_elements(p.data->'meEnsina') with ordinality as x(m, o)
             where p.col='plano' and p.id=p_dia), '[]'::jsonb),
    'feitas', coalesce((select data->'respostas' from app.docs where col='meensina' and id=p_dia), '{}'::jsonb),
    'coracao_recente', coalesce((select jsonb_agg(jsonb_build_object('dia', id, 'tom', data->'coracao'->>'tom', 'temas', data->'coracao'->'temas',
               'fala', left(coalesce(data->'coracao'->>'fala',''), 200)) order by id desc)
             from (select * from app.docs where col='emocional' and id < p_dia and data ? 'coracao' order by id desc limit 5) e), '[]'::jsonb),
    'memoria_sentimentos', coalesce((select jsonb_agg(data->>'fato' order by atualizado_em desc)
             from (select * from app.docs where col='lumi_memoria' and data->>'categoria' = 'sentimentos' order by atualizado_em desc limit 12) m), '[]'::jsonb)
  )
$f$;
revoke all on function public.ia_contexto_meensina(text) from public, anon, authenticated;

-- 4) grava a resposta 💛: doc emocional do dia + memórias (segundo cérebro) + alertas para os adultos
create or replace function public.ia_gravar_coracao(p_dia text, p_reg jsonb, p_memorias jsonb, p_alertas jsonb)
 returns jsonb language plpgsql security definer set search_path to '' as $f$
declare m jsonb; a jsonb;
begin
  insert into app.docs (col, id, data) values ('emocional', p_dia, jsonb_build_object('data', p_dia, 'coracao', p_reg))
  on conflict (col, id) do update set data = app.docs.data || jsonb_build_object('data', p_dia, 'coracao', p_reg), atualizado_em = now();
  for m in select * from jsonb_array_elements(coalesce(p_memorias, '[]'::jsonb)) loop
    if coalesce(m->>'fato', '') <> '' then
      insert into app.docs (col, id, data) values ('lumi_memoria', replace(gen_random_uuid()::text, '-', ''),
        jsonb_build_object('fato', left(m->>'fato', 300), 'categoria', 'sentimentos', 'dia', p_dia, 'em', now(), 'fonte', 'coracao'));
    end if;
  end loop;
  for a in select * from jsonb_array_elements(coalesce(p_alertas, '[]'::jsonb)) loop
    if coalesce(a->>'motivo', '') <> '' then
      insert into app.docs (col, id, data) values ('lumi_alertas', replace(gen_random_uuid()::text, '-', ''),
        jsonb_build_object('motivo', left(a->>'motivo', 500), 'gravidade', coalesce(a->>'gravidade', 'media'), 'fala', left(coalesce(a->>'fala', ''), 500),
                           'dia', p_dia, 'em', now(), 'visto', false, 'fonte', 'coracao'));
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end $f$;
revoke all on function public.ia_gravar_coracao(text, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.ia_gravar_coracao(text, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.ia_contexto_meensina(text) to service_role;

-- 5) Lumi lê o coração dos últimos 14 dias (termômetro com motivos, resposta 💛, o que os adultos anotaram, acontecimentos)
do $m$
declare def text; novo text;
begin
  def := pg_get_functiondef('public.ia_contexto_lumi(text)'::regprocedure);
  novo := replace(def, $a$    'humor', coalesce($a$, $b$    'coracao', coalesce((select jsonb_agg(x order by x->>'dia' desc) from (
        select jsonb_strip_nulls(jsonb_build_object('dia', d.dia,
          'humor', h.data->>'humor', 'energia', h.data->>'energia', 'motivos', h.data->'motivos', 'contou_no_termometro', nullif(h.data->>'motivoTexto',''),
          'resposta_coracao', nullif(left(coalesce(e.data->'coracao'->>'fala',''), 240), ''), 'tom', e.data->'coracao'->>'tom', 'temas', e.data->'coracao'->'temas',
          'adultos_anotaram', nullif(left(coalesce(e.data->'adulto'->>'contou',''), 240), ''), 'marcas_dos_adultos', e.data->'adulto'->'tags',
          'acontecimentos', e.data->'eventos')) x
        from (select id dia from app.docs where col in ('humor','emocional') and id between to_char(p_dia::date - 14, 'YYYY-MM-DD') and p_dia group by id) d
        left join app.docs h on h.col='humor' and h.id=d.dia
        left join app.docs e on e.col='emocional' and e.id=d.dia) y), '[]'::jsonb),
    'humor', coalesce($b$);
  if novo = def then raise exception 'trecho humor não encontrado em ia_contexto_lumi'; end if;
  execute novo;
end $m$;
