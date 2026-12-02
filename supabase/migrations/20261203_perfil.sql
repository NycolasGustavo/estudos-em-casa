-- Lumi v2, fase 1: o perfil de aprendizagem da Isabella, calculado só com SQL (sem IA), e o estado do Lumi por questão.
--   app.revisoes            cada cartão do caderno de erros respondido (acertou? quantos segundos?)
--   app.perfil_habilidade   uma linha por matéria + habilidade: acerto recente x antigo, 1ª tentativa, conferências, tempo, chute, cartões
--   app.sinais_dia          uma linha por dia: plano feito, estudo, foco (Pare), tabuada, humor, conversa, Lumi, revisões
-- ia_contexto_lumi passa a mandar o perfil e o estado; ia_gravar_lumi grava o estado e o custo.

create table if not exists app.revisoes (
  id bigint generated always as identity primary key,
  erro_id bigint not null,
  em timestamptz not null default now(),
  dia date not null default (now() at time zone 'America/Sao_Paulo')::date,
  certo boolean not null,
  segundos int,
  resposta text
);
alter table app.revisoes enable row level security;
create index if not exists revisoes_dia on app.revisoes (dia);

-- responderErro: guarda cada revisão (só da aluna)
do $m$
declare def text; novo text;
begin
  def := pg_get_functiondef('public.api(text, jsonb)'::regprocedure);
  novo := replace(def,
    $a$  elsif acao = 'responderErro' then r := app.responder_erro((dados->>'id')::bigint, dados->>'resposta', dados->'var');$a$,
    $b$  elsif acao = 'responderErro' then r := app.responder_erro((dados->>'id')::bigint, dados->>'resposta', dados->'var');
    if not adulto then
      insert into app.revisoes (erro_id, certo, segundos, resposta)
      values ((dados->>'id')::bigint, coalesce((r->>'certo')::boolean, false), nullif(least(greatest(coalesce((dados->>'segundos')::int, 0), 0), 3600), 0), left(dados->>'resposta', 200));
    end if;$b$);
  if novo = def then raise exception 'trecho do responderErro não encontrado em public.api'; end if;
  execute novo;
end $m$;

create or replace view app.perfil_habilidade with (security_invoker = true) as
with hoje as (select (now() at time zone 'America/Sao_Paulo')::date d),
r as (
  select r.materia, coalesce(nullif(r.habilidade,''), 'Sem habilidade') habilidade, r.data, r.pontos >= r.max certo,
         (r.raciocinio->>'ok1')::boolean ok1, (r.raciocinio->>'conferiu')::int conferiu, (r.raciocinio->>'ate1')::int ate1
  from app.respostas r where r.status = 'corrigida' and r.max > 0),
agg as (
  select materia, habilidade, count(*) n,
    round(100.0 * avg(certo::int)) pct,
    round(100.0 * avg(certo::int) filter (where data >= (select d from hoje) - 14)) pct_14d,
    count(*) filter (where data >= (select d from hoje) - 14) n_14d,
    round(100.0 * avg(certo::int) filter (where data < (select d from hoje) - 14 and data >= (select d from hoje) - 45)) pct_antes,
    round(100.0 * avg(ok1::int) filter (where ok1 is not null)) pct_1a_tentativa,
    round(avg(conferiu) filter (where conferiu is not null), 1) conferiu_media,
    percentile_cont(0.5) within group (order by ate1) filter (where ate1 is not null) seg_ate_responder,
    count(*) filter (where ate1 is not null and ate1 < 8 and not certo) chutes,
    max(data) ultima
  from r group by 1, 2),
cart as (
  select e.materia, coalesce(nullif(e.habilidade,''), 'Sem habilidade') habilidade,
    count(*) filter (where not e.resolvido and not e.arquivado) cartoes,
    count(*) filter (where not e.resolvido and not e.arquivado and e.proxima <= (select d from hoje)) cartoes_vencidos,
    count(*) filter (where e.resolvido) cartoes_vencidos_ok
  from app.erros e group by 1, 2),
rev as (
  select e.materia, coalesce(nullif(e.habilidade,''), 'Sem habilidade') habilidade,
    count(*) filter (where v.dia >= (select d from hoje) - 7) revisoes_7d,
    round(100.0 * avg(v.certo::int) filter (where v.dia >= (select d from hoje) - 7)) revisoes_acerto_7d,
    percentile_cont(0.5) within group (order by v.segundos) filter (where v.segundos is not null) revisao_seg
  from app.revisoes v join app.erros e on e.id = v.erro_id group by 1, 2)
select coalesce(a.materia, c.materia) materia, coalesce(a.habilidade, c.habilidade) habilidade,
  coalesce(a.n, 0) questoes, a.pct, a.pct_14d, coalesce(a.n_14d, 0) questoes_14d, a.pct_antes,
  case when a.pct_14d is not null and a.pct_antes is not null then a.pct_14d - a.pct_antes end tendencia,
  a.pct_1a_tentativa, a.conferiu_media, a.seg_ate_responder, coalesce(a.chutes, 0) chutes, a.ultima,
  coalesce(c.cartoes, 0) cartoes, coalesce(c.cartoes_vencidos, 0) cartoes_vencidos, coalesce(c.cartoes_vencidos_ok, 0) cartoes_dominados,
  coalesce(v.revisoes_7d, 0) revisoes_7d, v.revisoes_acerto_7d, v.revisao_seg
from agg a
full join cart c on c.materia = a.materia and c.habilidade = a.habilidade
left join rev v on v.materia = coalesce(a.materia, c.materia) and v.habilidade = coalesce(a.habilidade, c.habilidade);

create or replace view app.sinais_dia with (security_invoker = true) as
with dias as (
  select generate_series((select min(data) from app.respostas), (now() at time zone 'America/Sao_Paulo')::date, interval '1 day')::date dia),
plano as (
  select p.id::date dia, jsonb_array_length(coalesce(p.data->'itens','[]'::jsonb)) itens,
    (select count(*) from jsonb_array_elements(coalesce(p.data->'itens','[]'::jsonb)) i where exists (select 1 from app.docs f where f.col='feitos' and f.id = i->>'id')) feitos
  from app.docs p where p.col = 'plano' and p.id ~ '^\d{4}-\d{2}-\d{2}$'),
ativ as (
  select (fim at time zone 'America/Sao_Paulo')::date dia, count(*) n, round(avg(nota), 1) nota, sum(least(coalesce(minutos, 0), 90)) minutos
  from app.tentativas group by 1),
pare as (
  select (data->>'data')::date dia, max((data->>'nivel')::int) nivel, sum((data->>'omissoes')::int) omissoes, sum((data->>'falsos')::int) falsos,
    round(avg((data->>'rtMedio')::numeric)) rt
  from app.docs where col = 'jogos' and data->>'jogo' = 'pare' group by 1),
tab as (
  select (data->>'data')::date dia, min((data->>'tabuadaSeg')::numeric) tabuada_seg, max((data->>'tabuadaAcertos')::int) tabuada_acertos, max((data->>'tabuadaTotal')::int) tabuada_total
  from app.docs where col = 'medicoes' and data ? 'tabuadaSeg' group by 1),
rev as (select dia, count(*) n, count(*) filter (where certo) acertos, percentile_cont(0.5) within group (order by segundos) seg from app.revisoes group by 1),
lumi as (
  select id::date dia, coalesce((data->'uso'->>'turnos')::int, 0) falas, coalesce((data->>'ajudaNaProva')::int, 0) ajudas_prova,
    (select count(*) from jsonb_array_elements(coalesce(data->'turnos','[]'::jsonb)) t where t->>'sinal' = 'travou') travou
  from app.docs where col = 'lumi_conversas' and id ~ '^\d{4}-\d{2}-\d{2}$')
select d.dia, extract(isodow from d.dia)::int dia_semana,
  pl.itens plano_itens, pl.feitos plano_feitos,
  coalesce(a.n, 0) atividades, a.nota nota_media, coalesce(a.minutos, 0) minutos_atividades,
  pa.nivel pare_nivel, pa.omissoes pare_omissoes, pa.falsos pare_falsos, pa.rt pare_rt,
  t.tabuada_seg, t.tabuada_acertos, t.tabuada_total,
  h.data->>'humor' humor, h.data->>'energia' energia,
  (c.data->'avaliacao'->>'nota')::numeric conversa_nota, (c.data->'analise'->>'nota_conteudo')::numeric conversa_conteudo,
  coalesce(rv.n, 0) revisoes, coalesce(rv.acertos, 0) revisoes_acertos, rv.seg revisao_seg,
  coalesce(l.falas, 0) lumi_falas, coalesce(l.ajudas_prova, 0) lumi_ajudas_prova, coalesce(l.travou, 0) lumi_travou,
  dd.data->>'cor' cor_adulto
from dias d
left join plano pl on pl.dia = d.dia
left join ativ a on a.dia = d.dia
left join pare pa on pa.dia = d.dia
left join tab t on t.dia = d.dia
left join rev rv on rv.dia = d.dia
left join lumi l on l.dia = d.dia
left join app.docs h on h.col = 'humor' and h.id = to_char(d.dia, 'YYYY-MM-DD')
left join app.docs c on c.col = 'conversas' and c.id = to_char(d.dia, 'YYYY-MM-DD')
left join app.docs dd on dd.col = 'dias' and dd.id = to_char(d.dia, 'YYYY-MM-DD');

-- o Lumi recebe o perfil (as habilidades que mais precisam de ajuda e as que melhoraram), o estado da conversa e o custo do dia
create or replace function public.ia_perfil_lumi(p_materia text default null)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select jsonb_build_object(
    'precisam_de_ajuda', coalesce((select jsonb_agg(x) from (
        select jsonb_strip_nulls(jsonb_build_object('materia', materia, 'habilidade', habilidade, 'acerto', pct, 'acerto_14d', pct_14d, 'tendencia', tendencia,
               'acerto_1a_tentativa', pct_1a_tentativa, 'chutes', nullif(chutes, 0), 'cartoes_vencidos', nullif(cartoes_vencidos, 0))) x
        from app.perfil_habilidade where questoes >= 4 and (p_materia is null or materia = p_materia)
        order by coalesce(pct_14d, pct) asc nulls last, questoes desc limit 6) z), '[]'::jsonb),
    'melhoraram', coalesce((select jsonb_agg(materia || ': ' || habilidade) from (
        select materia, habilidade from app.perfil_habilidade where tendencia >= 15 and questoes_14d >= 3 order by tendencia desc limit 4) z), '[]'::jsonb),
    'como_aprende', coalesce((select jsonb_agg(data->>'fato') from (select data from app.docs where col = 'lumi_memoria' and data->>'categoria' = 'como_aprende' order by atualizado_em desc limit 8) z), '[]'::jsonb)
  )
$function$;

-- o contexto do dia agora leva também o estado do Lumi (nível de ajuda por questão, avisos já dados, orçamento)
do $m$
declare def text; novo text;
begin
  def := pg_get_functiondef('public.ia_contexto_lumi(text)'::regprocedure);
  novo := replace(def,
    $a$'hoje', coalesce((select jsonb_build_object('turnos',$a$,
    $b$'perfil', public.ia_perfil_lumi(null),
    'estado', coalesce((select data->'estado' from app.docs where col='lumi_conversas' and id=p_dia), '{}'::jsonb),
    'hoje', coalesce((select jsonb_build_object('turnos',$b$);
  novo := replace(novo,
    $a$'uso', coalesce(data->'uso', '{}'::jsonb))$a$,
    $b$'uso', coalesce(data->'uso', '{}'::jsonb), 'alertas_hoje', (select count(*) from app.docs a where a.col='lumi_alertas' and a.data->>'dia'=p_dia))$b$);
  if novo = def then raise exception 'trechos não encontrados em ia_contexto_lumi'; end if;
  execute novo;
end $m$;

-- gravar: além das falas, guarda o estado da conversa e o custo estimado em dólares
drop function if exists public.ia_gravar_lumi(text, jsonb, jsonb, jsonb, jsonb, text);
create or replace function public.ia_gravar_lumi(p_dia text, p_turnos jsonb, p_memorias jsonb, p_alertas jsonb, p_uso jsonb, p_resumo text, p_estado jsonb default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare m jsonb; a jsonb; v_ajuda int; v_turno int := case when coalesce(jsonb_array_length(p_turnos), 0) > 0 then 1 else 0 end;
begin
  v_ajuda := (select count(*) from jsonb_array_elements(coalesce(p_turnos, '[]'::jsonb)) t where coalesce((t->>'ajudaNaProva')::boolean, false));
  insert into app.docs (col, id, data) values ('lumi_conversas', p_dia, jsonb_build_object('data', p_dia, 'turnos', coalesce(p_turnos, '[]'::jsonb),
      'uso', jsonb_build_object('turnos', v_turno, 'entrada', coalesce((p_uso->>'entrada')::int, 0), 'saida', coalesce((p_uso->>'saida')::int, 0),
                                'usd', coalesce((p_uso->>'usd')::numeric, 0), 'locais', coalesce((p_uso->>'locais')::int, 0)),
      'ajudaNaProva', v_ajuda, 'resumo', coalesce(p_resumo, ''), 'estado', coalesce(p_estado, '{}'::jsonb)))
  on conflict (col, id) do update set data = app.docs.data || jsonb_build_object(
      'turnos', coalesce(app.docs.data->'turnos', '[]'::jsonb) || coalesce(p_turnos, '[]'::jsonb),
      'uso', jsonb_build_object('turnos', coalesce((app.docs.data->'uso'->>'turnos')::int, 0) + v_turno,
                                'entrada', coalesce((app.docs.data->'uso'->>'entrada')::int, 0) + coalesce((p_uso->>'entrada')::int, 0),
                                'saida', coalesce((app.docs.data->'uso'->>'saida')::int, 0) + coalesce((p_uso->>'saida')::int, 0),
                                'usd', round(coalesce((app.docs.data->'uso'->>'usd')::numeric, 0) + coalesce((p_uso->>'usd')::numeric, 0), 5),
                                'locais', coalesce((app.docs.data->'uso'->>'locais')::int, 0) + coalesce((p_uso->>'locais')::int, 0)),
      'ajudaNaProva', coalesce((app.docs.data->>'ajudaNaProva')::int, 0) + v_ajuda,
      'resumo', case when coalesce(p_resumo, '') <> '' then p_resumo else coalesce(app.docs.data->>'resumo', '') end,
      'estado', coalesce(p_estado, app.docs.data->'estado', '{}'::jsonb)),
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

revoke all on function public.ia_gravar_lumi(text, jsonb, jsonb, jsonb, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.ia_gravar_lumi(text, jsonb, jsonb, jsonb, jsonb, text, jsonb) to service_role;
revoke all on function public.ia_perfil_lumi(text) from public, anon, authenticated;
grant execute on function public.ia_perfil_lumi(text) to service_role;

-- novos ajustes do Lumi (o painel muda): modelo da tutoria, curiosidades por dia e orçamento diário em dólares
update app.docs set data = jsonb_build_object('modeloTutor', 'haiku', 'curiosidadesDia', 5, 'orcamentoDiaUSD', 1) || data, atualizado_em = now()
 where col = 'lumi_config' and id = 'geral';

-- avaliação do Lumi (painel): guarda o último resultado de cada combinação prompt x modelo em lumi_config/avaliacao
create or replace function public.ia_gravar_lumi_avaliacao(p_resultado jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare x jsonb; novo jsonb := coalesce((select data from app.docs where col = 'lumi_config' and id = 'avaliacao'), '{}'::jsonb);
begin
  for x in select * from jsonb_array_elements(coalesce(p_resultado->'resultados', '[]'::jsonb)) loop
    novo := novo || jsonb_build_object((x->>'prompt') || '-' || (x->>'modelo'), x);
  end loop;
  insert into app.docs (col, id, data) values ('lumi_config', 'avaliacao', novo)
  on conflict (col, id) do update set data = excluded.data, atualizado_em = now();
  return jsonb_build_object('ok', true);
end $function$;
revoke all on function public.ia_gravar_lumi_avaliacao(jsonb) from public, anon, authenticated;
grant execute on function public.ia_gravar_lumi_avaliacao(jsonb) to service_role;

-- pg_net: o banco consegue chamar as Edge Functions (teste de fumaça agora; agenda do diagnóstico na fase 2)
create extension if not exists pg_net;
