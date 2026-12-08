-- Modo Férias (09/12/2026 a 29/01/2027): ilhas, Revanche filtrada, missões e estrelas bônus.
-- Configuração em app.docs col 'ferias' id '2026-2027' (ver FORMATO-PROVA.md, seção "Modo Férias").
-- Para desfazer: apagar app.erros_hoje_f e app.erros_revanche, e trocar de volta os trechos marcados abaixo.


-- 0) nova coleção 'ferias' em app.docs
alter table app.docs drop constraint docs_col_check;
alter table app.docs add constraint docs_col_check check (col = any (array['avaliacoes','notas','leitura','medicoes','metas','dias','agenda','plano','feitos','gravacoes','videos','assistidos','estrelas','humor','jogos','conversas','conversa_perguntas','rotina','vitrine','resgates','conferencia','notas_pend','deveres','meensina','lumi_conversas','lumi_memoria','lumi_alertas','lumi_config','ferias']));

-- 1) Caderno de erros filtrado por habilidade (Revanche da ilha), mesmo critério de app.erros_hoje.
create or replace function app.erros_hoje_f(habs text[], lim int)
 returns jsonb language sql stable set search_path to '' as $f$
with h as (select (now() at time zone 'America/Sao_Paulo')::date d),
dev as (
  select e.*, row_number() over (partition by coalesce(e.habilidade,'') order by e.proxima, e.id) rn,
         min(e.proxima) over (partition by coalesce(e.habilidade,'')) hmin, sum(e.vezes_errou) over (partition by coalesce(e.habilidade,'')) hsum
  from app.erros e, h where not e.resolvido and not coalesce(e.arquivado, false) and e.proxima <= h.d
    and (habs is null or e.habilidade = any(habs))),
sel as (select * from dev where rn <= 3 order by hmin, hsum desc, habilidade, rn limit lim),
var as (
  select s.id, (
    select jsonb_build_object('prova', p.id, 'qid', qq->>'id', 'q', app.questao_completa(p.conteudo, qq->>'id'))
    from app.provas p, jsonb_array_elements(p.conteudo->'blocos') b, jsonb_array_elements(b->'questoes') qq, h
    where qq->>'habilidade' = s.habilidade and p.materia = s.materia
      and coalesce(p.liberar_em, '1900-01-01'::date) <= h.d
      and coalesce(qq->>'tipo','mc') in ('mc','numero','curta','ditado')
      and not (p.id = s.prova_id and qq->>'id' = s.questao_id)
      and not (s.etapa = 1 or (s.etapa = 0 and s.prova_id like '%-folha-%'))
      and ((qq ? 'apoio') or (b ? 'texto') or not (qq->>'enunciado' ~* '(figura|mapa|malha|relógio|pizza|barra|régua|desenho|imagem|fonte|\([A-E][0-9]\))'))
    order by md5(h.d::text || p.id || (qq->>'id')) offset (s.rn - 1) limit 1) v
  from sel s)
select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'materia', s.materia, 'habilidade', s.habilidade, 'etapa', s.etapa, 'vezes', s.vezes_errou,
   'var', case when v.v is not null then jsonb_build_object('prova', v.v->>'prova', 'qid', v.v->>'qid') end,
   'questao', coalesce(v.v->'q', s.questao) - 'correta' - 'aceitas' - 'criterio' - 'explicacao' - 'tolerancia' - 'pense')
  order by s.hmin, s.hsum desc, s.habilidade, s.rn), '[]'::jsonb)
from sel s left join var v on v.id = s.id;
$f$;

-- Revanche: só as habilidades da ilha; se não houver nenhuma para hoje, o caderno normal (até lim cartões).
create or replace function app.erros_revanche(habs text[], lim int)
 returns jsonb language plpgsql stable set search_path to '' as $f$
declare r jsonb;
begin
  r := app.erros_hoje_f(habs, lim);
  if jsonb_array_length(r) = 0 and habs is not null then r := app.erros_hoje_f(null, lim); end if;
  return r;
end $f$;

-- 2) api 'errosHoje' aceita {habilidades:[...], limite}
do $m$
declare def text; novo text;
begin
  def := pg_get_functiondef('public.api(text,jsonb)'::regprocedure);
  novo := replace(def,
    $a$elsif acao = 'errosHoje' then r := app.erros_hoje();$a$,
    $b$elsif acao = 'errosHoje' then r := case when jsonb_typeof(dados->'habilidades') = 'array'
      then app.erros_revanche(array(select jsonb_array_elements_text(dados->'habilidades')), least(greatest(coalesce((dados->>'limite')::int, 5), 1), 8))
      else app.erros_hoje() end;$b$);
  if novo = def then raise exception 'trecho errosHoje não encontrado em public.api'; end if;
  execute novo;
end $m$;

-- 3) docs dos adultos incluem a coleção 'ferias'
do $m$
declare def text; novo text;
begin
  def := pg_get_functiondef('app.docs_json()'::regprocedure);
  if position($a$'lumi_config']$a$ in def) = 0 then raise exception 'lista de coleções não encontrada em app.docs_json'; end if;
  if position($a$'ferias'$a$ in def) = 0 then
    novo := replace(def, $a$'lumi_config']$a$, $b$'lumi_config','ferias']$b$);
    execute novo;
  end if;
end $m$;

-- 4) tela da Isabella: configuração das férias e contagem das missões do dia
create or replace function app.inicio_aluna()
 returns jsonb language sql stable set search_path to '' as $f$
  select app.inicio_aluna_base() || jsonb_build_object(
    'recompensa', (select data from app.docs where col = 'metas' and id = 'recompensa'),
    'videos', coalesce((select jsonb_agg(data || jsonb_build_object('yt', id) order by coalesce((data->>'ordem')::int, 999), id)
       from app.docs where col = 'videos' and not coalesce((data->>'oculto')::boolean, false)), '[]'::jsonb),
    'assistidos', coalesce((select jsonb_object_agg(id, data) from app.docs where col = 'assistidos'), '{}'::jsonb),
    'ferias', (select data from app.docs where col = 'ferias' and id = '2026-2027'),
    'feriasHoje', (select jsonb_build_object(
        'acertos1', count(*) filter (where r.pontos >= r.max),
        'pense', count(*) filter (where r.raciocinio->>'pense' is not null and r.raciocinio->>'pense' not in ('sim','nao')))
      from app.respostas r join app.tentativas t on t.id = r.tentativa_id
      where (t.fim at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date))
$f$;

-- 5) estrelas bônus das férias (dadas só pelo servidor, como créditos do banco de estrelas)
--    fase perfeita: 1ª tentativa de uma atividade com conteudo.ferias = true e nota 10
--    baú do dia: todos os itens do plano de férias (data.ilha) feitos até o dia, menos Me ensina
--    chefão: atividade com conteudo.chefao ('ilha' ou 'grande') com nota >= domínio (padrão 8)
--    Valores em ferias.estrelas; só valem com ferias.estrelasLigadas = true.
do $m$
declare def text; novo text;
  fim_antigo text := $a$select * from a union all select * from e union all select * from pa union all select * from c$a$;
begin
  def := pg_get_functiondef('app.banco_creditos()'::regprocedure);
  if position(fim_antigo in def) = 0 then raise exception 'final de app.banco_creditos não encontrado'; end if;
  novo := replace(def, fim_antigo, $b$, fcfg as (
  select coalesce((data->'estrelas'->>'fasePerfeita')::int, 0) fp, coalesce((data->'estrelas'->>'bau')::int, 0) bau,
         coalesce((data->'estrelas'->>'chefao')::int, 0) ch, coalesce((data->'estrelas'->>'grandeChefao')::int, 0) gch
  from app.docs where col = 'ferias' and id = '2026-2027' and coalesce((data->>'estrelasLigadas')::boolean, false)
), fp as (
  select 'fp:'||x.prova_id, x.d, 'estudos'::text, 'Fase perfeita: '||x.titulo, fcfg.fp, 'confirmada'::text
  from (select distinct on (t.prova_id) t.prova_id, t.titulo, t.nota, (t.fim at time zone 'America/Sao_Paulo')::date d
        from app.tentativas t join app.provas p on p.id = t.prova_id
        where coalesce((p.conteudo->>'ferias')::boolean, false) and t.status = 'corrigida'
        order by t.prova_id, t.fim) x, fcfg
  where x.nota >= 10 and fcfg.fp > 0
), chf as (
  select 'ch:'||p.id, min((t.fim at time zone 'America/Sao_Paulo')::date), 'estudos'::text,
    case when p.conteudo->>'chefao' = 'grande' then 'Grande Chefão vencido!' else 'Chefão vencido: '||p.titulo end,
    max(case when p.conteudo->>'chefao' = 'grande' then fcfg.gch else fcfg.ch end)::int, 'confirmada'::text
  from app.provas p join app.tentativas t on t.prova_id = p.id and t.status = 'corrigida'
    and t.nota >= coalesce((p.conteudo->>'dominio')::numeric, 8), fcfg
  where p.conteudo ? 'chefao'
  group by p.id, p.titulo, p.conteudo->>'chefao'
), bau as (
  select 'bau:'||pl.id, pl.id::date, 'estudos'::text, 'Baú do dia', fcfg.bau, 'confirmada'::text
  from app.docs pl, fcfg
  where pl.col = 'plano' and pl.data ? 'ilha' and fcfg.bau > 0 and jsonb_array_length(coalesce(pl.data->'itens', '[]'::jsonb)) > 0
    and not exists (
      select 1 from jsonb_array_elements(pl.data->'itens') it
      where coalesce(it->>'acao', '') not in ('meensina', 'conversa', 'bau')
        and case when it ? 'provaId'
          then not exists (select 1 from app.tentativas t where t.prova_id = it->>'provaId' and (t.fim at time zone 'America/Sao_Paulo')::date <= pl.id::date)
          else not exists (select 1 from app.docs f where f.col = 'feitos' and f.id = it->>'id' and f.data->>'data' <= pl.id) end)
)
select * from a union all select * from e union all select * from pa union all select * from c
union all select * from fp union all select * from chf union all select * from bau$b$);
  execute novo;
end $m$;
